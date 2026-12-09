'use strict';
// Development-only real WebGL2 qualification. Playback never imports this file.
const fs = require('node:fs');
const path = require('node:path');
const { withBrowser, percentiles, canvasPng } = require('./browser-support.js');

const root = path.resolve(process.env.LINEIMATION_REPO || path.join(__dirname, '..'));
const output = path.resolve(process.env.LINEIMATION_RENDERER_OUTPUT || path.join(root, 'artifacts', 'renderer'));
const width = Math.max(128, Math.min(1920, Number(process.env.LINEIMATION_CAPTURE_WIDTH) || 640));
const height = Math.round(width * 9 / 16);
const benchmarkFrames = Math.max(0, Math.min(240, Number(process.env.LINEIMATION_BENCH_FRAMES) || 0));
const cadenceFrames = Math.max(3, Math.min(240, Math.trunc(Number(process.env.LINEIMATION_CADENCE_FRAMES) || 48)));
const cadenceWidth = Math.max(128, Math.min(1920, Math.trunc(Number(process.env.LINEIMATION_CADENCE_WIDTH) || 640)));
fs.mkdirSync(output, { recursive: true });
const report = {
  schema: 2, sourceCommit: require('node:child_process').execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(), startedAt: new Date().toISOString(), width, height,
  purpose: 'Real WebGL2 compilation, deterministic rendered pixels and resource lifecycle; software browser evidence is separate from owner GPU qualification.',
  cases: [], console: [], pageErrors: [], complete: false
};
const writeReport = () => fs.writeFileSync(path.join(output, 'renderer-results.json'), JSON.stringify(report, null, 2) + '\n');

async function qualify() {
  await withBrowser(async (browser, metadata) => {
    report.browser = metadata;
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on('console', message => {
      if (report.console.length < 80 && ['error', 'warning'].includes(message.type())) report.console.push({ type: message.type(), text: message.text() });
    });
    page.on('pageerror', error => report.pageErrors.push(String(error)));
    page.on('crash', () => { report.pageErrors.push('Browser page crashed.'); writeReport(); });
    await context.route('**/*', route => route.abort());
    await page.setContent('<!doctype html><html><body style="margin:0;background:#080b10"><canvas id="canvas" width="' + width + '" height="' + height + '"></canvas></body></html>');
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const scripts = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map(match => match[1]).filter(file => file !== 'src/app.js');
    for (const file of scripts) {
      if (!/^src\/[a-z0-9-]+\.js$/i.test(file)) throw new Error('Qualification refuses a nonlocal runtime script: ' + file);
      await page.addScriptTag({ content: fs.readFileSync(path.join(root, file), 'utf8') });
    }

    await page.evaluate(() => {
      const canvas = document.getElementById('canvas');
      const renderer = new LineimationRenderer.Renderer(canvas, { quality: { mode: 'stable', samples: 1, material: 'luminous', resolutionScale: 1 } });
      const geometryFixtures = {
        6: { params: { fold: 1.8, lacunarity: 2.7, power: 3.2, shapeThreshold: 0.26, iterations: 12 }, depth: 0.17 },
        7: { params: { fold: 0.6, power: 2, shapeThreshold: 0.34, iterations: 14 }, depth: -0.3 },
        8: { params: { fold: 1.25, lacunarity: 2.7, power: 2.4, shapeThreshold: 0.28, iterations: 12 }, depth: 0.17 },
        9: { params: { fold: 1.5, power: 2, shapeThreshold: 0.4, iterations: 24 }, depth: -1 }
      };
      const fixtures = [];
      for (let mode = 0; mode < LineimationGeometry.FAMILIES.length; mode += 1) {
        const presetIndex = LineimationExplorer.PRESETS.findIndex(preset => preset.fractalMode === mode);
        const state = new LineimationExplorer.ExplorerState(Math.max(0, presetIndex));
        state.fractalMode = mode;
        state.setParameter('recoveredMix', 0);
        state.setParameter('grain', 0);
        const extra = geometryFixtures[mode];
        if (extra) for (const [key, value] of Object.entries(extra.params)) state.setParameter(key, value);
        const pose = extra ? { x: 0, y: 0, logZoom: extra.depth }
          : { x: state.params.centerX, y: state.params.centerY, logZoom: state.params.zoomBase };
        fixtures.push({ state, pose });
      }
      const texture = LineimationCore.makeTestPattern(64, 36);
      renderer.uploadPixels(64, 36, texture);

      function difference(a, b) {
        let sum = 0, max = 0, changed = 0, greaterThan4 = 0;
        for (let i = 0; i < a.length; i += 4) {
          let pixelMax = 0;
          for (let channel = 0; channel < 3; channel += 1) {
            const delta = Math.abs(a[i + channel] - b[i + channel]);
            sum += delta; max = Math.max(max, delta); pixelMax = Math.max(pixelMax, delta);
          }
          if (pixelMax) changed += 1;
          if (pixelMax > 4) greaterThan4 += 1;
        }
        return { meanAbsoluteError: sum / (a.length / 4 * 3), maxChannelError: max, changedPixels: changed,
          fractionOver4: greaterThan4 / (a.length / 4) };
      }
      function stats(pixels) {
        let min = 255, max = 0, sum = 0, checksum = 2166136261;
        const colours = new Set();
        for (let i = 0; i < pixels.length; i += 4) {
          for (let c = 0; c < 3; c += 1) { const v = pixels[i + c]; min = Math.min(min, v); max = Math.max(max, v); sum += v; checksum = Math.imul(checksum ^ v, 16777619); }
          if (colours.size < 4096) colours.add(pixels[i] << 16 | pixels[i + 1] << 8 | pixels[i + 2]);
        }
        return { min, max, mean: sum / (pixels.length / 4 * 3), uniqueColoursUpTo4096: colours.size, checksum: (checksum >>> 0).toString(16) };
      }
      function frame(mode, time = 0, options = {}) {
        const fixture = fixtures[mode];
        renderer.render(fixture.state, options.pose || fixture.pose, time, { debug: options.debug || 0, finish: true });
        return renderer.pixels();
      }
      function originalProgram() {
        const reference = document.createElement('canvas'); reference.width = canvas.width; reference.height = canvas.height;
        const gl = reference.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
        if (!gl) throw new Error('Second WebGL2 context unavailable for exact-source comparison.');
        function shader(type, source) {
          const handle = gl.createShader(type); gl.shaderSource(handle, source); gl.compileShader(handle);
          if (!gl.getShaderParameter(handle, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(handle));
          return handle;
        }
        const vertex = shader(gl.VERTEX_SHADER, LineimationShaders.VERTEX);
        const fragment = shader(gl.FRAGMENT_SHADER, LineimationShaders.REFERENCE_FRAGMENT);
        const program = gl.createProgram(); gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
        gl.detachShader(program, vertex); gl.detachShader(program, fragment); gl.deleteShader(vertex); gl.deleteShader(fragment);
        const locations = {};
        for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i += 1) {
          const uniform = gl.getActiveUniform(program, i); locations[uniform.name] = gl.getUniformLocation(program, uniform.name);
        }
        const image = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, image);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 64, 36, 0, gl.RGBA, gl.UNSIGNED_BYTE, texture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        return {
          render(fixture, time) {
            gl.useProgram(program); gl.viewport(0, 0, reference.width, reference.height);
            gl.uniform2f(locations.uResolution, reference.width, reference.height);
            gl.uniform2f(locations.uCenter, fixture.pose.x, fixture.pose.y);
            gl.uniform1f(locations.uTime, time); gl.uniform1f(locations.uLogZoom, fixture.pose.logZoom);
            gl.uniform1i(locations.uFractalMode, fixture.state.fractalMode); gl.uniform1i(locations.uIterations, fixture.state.params.iterations);
            gl.uniform1i(locations.uDetail, 0);
            for (const [key, value] of Object.entries(fixture.state.params)) {
              if (key === 'iterations') continue;
              const name = 'u' + key[0].toUpperCase() + key.slice(1);
              if (locations[name] != null) gl.uniform1f(locations[name], value);
            }
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            const pixels = new Uint8Array(reference.width * reference.height * 4);
            gl.readPixels(0, 0, reference.width, reference.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
            return pixels;
          },
          dispose() { gl.deleteProgram(program); gl.deleteTexture(image); gl.getExtension('WEBGL_lose_context')?.loseContext(); }
        };
      }
      async function benchmark({ mode, rendererMode, material, frames, scheduling, specialized = true }) {
        const gl = renderer.gl, fixture = fixtures[mode], probe = new Uint8Array(4);
        const durations = [], completedAt = [], rafTimestamps = [], pixelSamples = [], errors = [];
        let checksum = 2166136261, opaqueReadbacks = 0, successfulDraws = 0;
        renderer.setSpecialization(specialized);
        renderer.setQuality({ mode: rendererMode, samples: 1, material, resolutionScale: 1 });
        // A browser may return from finish() before its rendering backend has
        // completed the draw. Reading pixels demands an actual rendered result.
        function readback(index) {
          const x = (Math.imul(index + 1, 137) >>> 0) % canvas.width;
          const y = (Math.imul(index + 1, 73) >>> 0) % canvas.height;
          gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, probe);
          return { x, y };
        }
        for (let i = 0; i < 8; i += 1) {
          renderer.render(fixture.state, fixture.pose, 0, { finish: true }); readback(i);
          await new Promise(resolve => setTimeout(resolve, 0));
        }
        // Keep warm-up GPU queries outside this measurement window.
        renderer.resetTimings();
        const initialError = gl.getError();
        if (initialError) errors.push({ frame: 'warmup', error: initialError });
        const startedAt = performance.now();
        for (let i = 0; i < frames; i += 1) {
          if (scheduling === 'raf') {
            const timestamp = await new Promise(resolve => requestAnimationFrame(resolve));
            renderer.markFrame(timestamp); rafTimestamps.push(timestamp);
          }
          const start = performance.now();
          if (renderer.render(fixture.state, fixture.pose, i / 60, { finish: true })) successfulDraws += 1;
          const coordinate = readback(i), completed = performance.now();
          durations.push(completed - start); completedAt.push(completed);
          if (probe[3] === 255) opaqueReadbacks += 1;
          for (const value of probe) checksum = Math.imul(checksum ^ value, 16777619);
          pixelSamples.push({ frame: i, ...coordinate, rgba: Array.from(probe) });
          const error = gl.getError();
          if (error) errors.push({ frame: i, error });
          if (scheduling !== 'raf') await new Promise(resolve => setTimeout(resolve, 0));
        }
        const endedAt = completedAt[completedAt.length - 1];
        // Query availability requires event-loop turns even after readPixels.
        // A bounded drain reports any remaining unavailable results explicitly.
        let diagnostics;
        for (let poll = 0; poll < 12; poll += 1) {
          await new Promise(resolve => setTimeout(resolve, 0));
          diagnostics = renderer.diagnostics();
          if (!diagnostics.resources.pendingQueries) break;
        }
        const interval = values => values.slice(1).map((value, i) => value - values[i]);
        const elapsedMs = endedAt - completedAt[0], totalWallMs = endedAt - startedAt;
        const lastFrame = stats(renderer.pixels()), finalError = gl.getError();
        if (finalError) errors.push({ frame: 'final-proof', error: finalError });
        return {
          pass: successfulDraws === frames && opaqueReadbacks === frames && errors.length === 0,
          scheduling, frames, durations, completedIntervals: interval(completedAt), rafIntervals: interval(rafTimestamps),
          elapsedMs, totalWallMs, achievedCompletedFPS: elapsedMs > 0 ? (frames - 1) * 1000 / elapsedMs : null,
          successfulDraws, opaqueReadbacks, pixelChecksum: (checksum >>> 0).toString(16), pixelSamples, lastFrame,
          glErrors: errors, diagnostics,
          gpuQueryStatus: diagnostics.gpuDraw.count ? 'available' : diagnostics.device.gpuTimer ? 'supported-but-no-available-results' : 'unsupported'
        };
      }
      window.qualification = { renderer, fixtures, frame, difference, stats, originalProgram, benchmark };
    });

    async function check(name, work) {
      try {
        const details = await work();
        if (details && details.pass === false) throw Object.assign(new Error(details.reason || 'Rendered assertion failed.'), { details });
        report.cases.push({ name, status: details?.unsupported ? 'unsupported' : 'pass', ...details });
      } catch (error) {
        report.cases.push({ name, status: 'fail', error: String(error.message || error), ...(error.details || {}) });
      }
      writeReport();
    }
    report.device = await page.evaluate(() => qualification.renderer.diagnostics().device);

    for (let mode = 0; mode < 10; mode += 1) {
      await check('family-' + mode + '-compiles-renders-finite', async () => {
        const result = await page.evaluate(mode => {
          const q = qualification;
          q.renderer.setQuality({ mode: 'stable', samples: 1, material: 'luminous' });
          const pixels = q.frame(mode, 3.25), visible = q.stats(pixels);
          const guard = q.stats(q.frame(mode, 3.25, { debug: 4 }));
          q.frame(mode, 3.25);
          return { pass: guard.max === 0 && visible.uniqueColoursUpTo4096 > 8,
            visible, finiteGuard: guard, configuration: { explorer: q.fixtures[mode].state.snapshot(), pose: q.fixtures[mode].pose, time: 3.25 },
            glError: q.renderer.gl.getError() };
        }, mode);
        await canvasPng(page, path.join(output, 'family-' + String(mode).padStart(2, '0') + '.png'));
        result.pass &&= result.glError === 0;
        return result;
      });
    }

    await check('original-six-reference-agrees-with-exact-original-shader', async () => page.evaluate(() => {
      const q = qualification, baseline = q.originalProgram(), comparisons = [];
      try {
        q.renderer.setQuality({ mode: 'reference' });
        for (let mode = 0; mode < 6; mode += 1) {
          const result = q.difference(q.frame(mode, 1.25), baseline.render(q.fixtures[mode], 1.25));
          comparisons.push({ mode, ...result });
        }
      } finally { baseline.dispose(); q.renderer.setQuality({ mode: 'stable' }); }
      return { pass: comparisons.every(item => item.meanAbsoluteError <= 0.05 && item.maxChannelError <= 4), comparisons };
    }));

    for (const mode of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      await check('family-' + mode + '-specialization-equivalence', async () => page.evaluate(mode => {
        const q = qualification;
        q.renderer.setQuality({ mode: 'stable', samples: 1, material: 'luminous' });
        q.renderer.setSpecialization(false); const generic = q.frame(mode, 7.5);
        q.renderer.setSpecialization(true); const specialized = q.frame(mode, 7.5);
        const comparison = q.difference(generic, specialized);
        q.renderer.setSpecialization(true);
        return { pass: comparison.meanAbsoluteError <= 0.25 && comparison.fractionOver4 <= 0.005, comparison };
      }, mode));
    }

    for (const mode of [6, 7, 8, 9]) {
      await check('family-' + mode + '-locked-mask-and-visible-background', async () => page.evaluate(mode => {
        const q = qualification, fixture = q.fixtures[mode], old = fixture.state.params.silhouetteLock;
        fixture.state.setParameter('silhouetteLock', 1);
        const mask0 = q.frame(mode, 0, { debug: 1 }), mask1 = q.frame(mode, 17, { debug: 1 });
        const colour0 = q.frame(mode, 0), colour1 = q.frame(mode, 17), maskDifference = q.difference(mask0, mask1);
        let outside = 0, outsideMaximumError = 0, inside = 0;
        for (let i = 0; i < mask0.length; i += 4) {
          if (mask0[i] === 0) {
            outside += 1;
            for (let c = 0; c < 3; c += 1) outsideMaximumError = Math.max(outsideMaximumError, Math.abs(colour0[i + c] - colour1[i + c]));
          }
          if (mask0[i] > 128) inside += 1;
        }
        fixture.state.setParameter('silhouetteLock', old);
        const interiorEvolution = q.difference(colour0, colour1);
        return { pass: maskDifference.changedPixels === 0 && outside > 20 && inside > 20 && outsideMaximumError <= 1 && interiorEvolution.changedPixels > 20,
          maskDifference, outside, inside, outsideMaximumError, interiorEvolution };
      }, mode));
    }

    for (const mode of [6, 8]) {
      for (const ratio of [1.15, 2.7]) {
        await check('family-' + mode + '-scale-seam-ratio-' + ratio, async () => page.evaluate(({ mode, ratio }) => {
          const q = qualification, fixture = q.fixtures[mode], previous = fixture.state.params.lacunarity;
          fixture.state.setParameter('lacunarity', ratio);
          const period = Math.log2(ratio), pose = { ...fixture.pose };
          pose.logZoom = 0.37 * period; const initial = q.frame(mode, 37, { pose });
          pose.logZoom = 7.37 * period; const reindexed = q.frame(mode, 37, { pose });
          pose.logZoom = 2 * period - 1e-6; const before = q.frame(mode, 37, { pose });
          pose.logZoom = 2 * period + 1e-6; const after = q.frame(mode, 37, { pose });
          fixture.state.setParameter('lacunarity', previous);
          const exactPeriod = q.difference(initial, reindexed), seam = q.difference(before, after);
          return { pass: exactPeriod.meanAbsoluteError < 0.05 && seam.meanAbsoluteError < 2,
            exactPeriod, seam, period, epsilon: 1e-6 };
        }, { mode, ratio }));
      }
    }

    await check('negative-control-original-modulo-scale-reset-is-visible', async () => page.evaluate(() => {
      const q = qualification, fixture = q.fixtures[0], period = Math.max(0.22, Math.log2(Math.max(1.16, fixture.state.params.lacunarity)));
      q.renderer.setQuality({ mode: 'reference' });
      const before = q.frame(0, 0, { pose: { x: 0, y: 0, logZoom: period - 1e-6 } });
      const after = q.frame(0, 0, { pose: { x: 0, y: 0, logZoom: period + 1e-6 } });
      q.renderer.setQuality({ mode: 'stable' });
      const jump = q.difference(before, after);
      return { pass: jump.meanAbsoluteError > 2, expectedFailureMode: 'Original modulo zoom remaps the entire viewport at a period boundary.', jump };
    }));

    for (const samples of [2, 4]) {
      await check('antialiasing-' + samples + '-samples-compiles', async () => page.evaluate(samples => {
        const q = qualification; q.renderer.setQuality({ samples });
        const pixels = q.stats(q.frame(8, 5)); const error = q.renderer.gl.getError();
        q.renderer.setQuality({ samples: 1 });
        return { pass: pixels.uniqueColoursUpTo4096 > 8 && error === 0, pixels, error };
      }, samples));
    }

    await check('odd-sized-exact-center-pixels-and-resize-roundtrip', async () => page.evaluate(() => {
      const q = qualification, canvas = document.getElementById('canvas');
      const width = canvas.width, height = canvas.height;
      const before = q.frame(6, 0);
      canvas.width = 321; canvas.height = 181; q.renderer.gl.viewport(0, 0, 321, 181);
      const guards = [];
      for (const mode of [6, 7, 8, 9]) {
        const pixels = q.stats(q.frame(mode, 0, { debug: 4, pose: { x: 0, y: 0, logZoom: 0 } }));
        guards.push({ mode, maximumInvalidSignal: pixels.max });
      }
      canvas.width = width; canvas.height = height; q.renderer.gl.viewport(0, 0, width, height);
      const roundtrip = q.difference(before, q.frame(6, 0));
      return { pass: guards.every(item => item.maximumInvalidSignal === 0) && roundtrip.changedPixels === 0,
        guards, roundtrip, note: 'Odd dimensions place one fragment exactly at the chart origin.' };
    }));

    await check('escape-families-zero-origin-and-fractional-powers-stay-finite', async () => page.evaluate(() => {
      const q = qualification, canvas = document.getElementById('canvas'), cases = [];
      const width = canvas.width, height = canvas.height;
      canvas.width = 321; canvas.height = 181; q.renderer.gl.viewport(0, 0, 321, 181);
      try {
        for (const mode of [1, 2, 3, 4]) {
          const fixture = q.fixtures[mode], snapshot = fixture.state.snapshot();
          try {
            for (const key of ['evolveSpeed','internalRotation','writheAmount','sliceSpeed','parameterOrbit','breathe']) fixture.state.setParameter(key, 0);
            for (const power of [1.2, 2, 2.01, 12]) {
              fixture.state.setParameter('power', power);
              const signal = q.stats(q.frame(mode, 0, { debug: 4, pose: { x: 0, y: 0, logZoom: 0 } }));
              cases.push({ mode, power, maximumInvalidSignal: signal.max, glError: q.renderer.gl.getError() });
            }
          } finally { fixture.state.restore(snapshot); }
        }
      } finally {
        canvas.width = width; canvas.height = height; q.renderer.gl.viewport(0, 0, width, height);
      }
      return { pass: cases.every(item => item.maximumInvalidSignal === 0 && item.glError === 0), cases,
        interpretation: 'Escape recurrences begin at exactly zero. Positive fractional powers must not depend on undefined atan(0,0) behavior.' };
    }));

    for (const mode of [6, 8]) {
      await check('family-' + mode + '-slow-flight-continuity', async () => {
        const result = await page.evaluate(mode => {
          const q = qualification, fixture = q.fixtures[mode], frames = [], changes = [];
          const rate = 0.012, count = 32, step = 1 / 60;
          let first = null, previous = null;
          for (let i = 0; i < count; i += 1) {
            const pose = { ...fixture.pose, logZoom: fixture.pose.logZoom + i * step * rate };
            const pixels = q.frame(mode, 0, { pose });
            if (previous) changes.push(q.difference(previous, pixels));
            else first = pixels;
            previous = pixels;
            frames.push({ sample: i, cameraTime: i * step, worldTime: 0, pose, checksum: q.stats(pixels).checksum });
          }
          const total = q.difference(first, previous);
          return { pass: changes.every(item => item.meanAbsoluteError < 3) && total.changedPixels > 20,
            changes, total, rateOctavesPerSecond: rate, frames, configuration: fixture.state.snapshot(),
            interpretation: 'World evolution held fixed; only a 0.012-octave/second camera path advances.' };
        }, mode);
        fs.writeFileSync(path.join(output, 'slow-flight-family-' + mode + '.json'), JSON.stringify(result, null, 2) + '\n');
        for (const sample of [0, 8, 16, 31]) {
          const frame = result.frames[sample];
          await page.evaluate(({ mode, pose }) => { qualification.frame(mode, 0, { pose }); }, { mode, pose: frame.pose });
          await canvasPng(page, path.join(output, 'slow-family-' + mode + '-' + String(sample).padStart(2, '0') + '.png'));
        }
        return result;
      });
    }

    await check('extreme-parameter-corners-stay-finite', async () => page.evaluate(() => {
      const q = qualification, cases = [];
      for (const mode of [0, 1, 5, 6, 7, 8, 9]) {
        const fixture = q.fixtures[mode], snapshot = fixture.state.snapshot();
        for (const corner of ['min', 'max']) {
          for (const [key, spec] of Object.entries(LineimationExplorer.PARAMETER_SPECS)) fixture.state.setParameter(key, spec[corner]);
          const pixels = q.stats(q.frame(mode, 1e7, { debug: 4, pose: { x: 1e6, y: -1e6, logZoom: corner === 'min' ? -1e9 : 1e9 } }));
          cases.push({ mode, corner, maximumInvalidSignal: pixels.max });
        }
        fixture.state.restore(snapshot);
      }
      return { pass: cases.every(item => item.maximumInvalidSignal === 0), cases };
    }));

    await check('tracked-resources-remain-bounded-after-switching-and-texture-upload', async () => page.evaluate(() => {
      const q = qualification, before = q.renderer.diagnostics().resources;
      const image = new Uint8Array(64 * 36 * 4).fill(160);
      for (let i = 0; i < 30; i += 1) {
        q.renderer.uploadPixels(64, 36, image);
        q.frame(i % 10, i / 60);
      }
      const after = q.renderer.diagnostics().resources;
      return { pass: after.textures === 1 && after.programs <= 4 && after.timerQueries <= 6 && after.pendingQueries <= 6 && after.textureAllocations === before.textureAllocations,
        before, after, interpretation: 'Counts describe owned WebGL objects and retained texture bytes; not total driver/GPU memory.' };
    }));

    await check('context-loss-rebuilds-identical-frame', async () => {
      const available = await page.evaluate(() => Boolean(qualification.renderer.gl.getExtension('WEBGL_lose_context')));
      if (!available) return { unsupported: true, reason: 'WEBGL_lose_context unavailable.' };
      await page.evaluate(() => {
        const q = qualification;
        q.beforeContextLoss = q.frame(6, 8);
        q.lossExtension = q.renderer.gl.getExtension('WEBGL_lose_context');
        q.lossExtension.loseContext();
      });
      await page.waitForFunction(() => qualification.renderer.lost, null, { timeout: 10000 });
      await page.waitForTimeout(150);
      await page.evaluate(() => qualification.lossExtension.restoreContext());
      await page.waitForFunction(() => !qualification.renderer.lost, null, { timeout: 10000 });
      return page.evaluate(() => {
        const q = qualification, after = q.frame(6, 8), difference = q.difference(q.beforeContextLoss, after);
        return { pass: difference.meanAbsoluteError < 0.01, difference, diagnostics: q.renderer.diagnostics() };
      });
    });

    await check('deliberate-invalid-shader-is-rejected-and-log-retained', async () => page.evaluate(() => {
      const q = qualification; let rejected = false;
      try { q.renderer._compile(q.renderer.gl.FRAGMENT_SHADER, '#version 300 es\nthis is deliberately invalid GLSL;'); }
      catch { rejected = true; }
      const errors = q.renderer.diagnostics().shaderErrors;
      return { pass: rejected && errors.length > 0 && errors[errors.length - 1].log.length > 0,
        expected: true, errors };
    }));

    const sequences = [];
    for (const mode of [6, 8]) {
      for (const time of [0, 15, 30, 60]) {
        const filename = 'sequence-family-' + mode + '-t' + String(time).padStart(3, '0') + '.png';
        await page.evaluate(({ mode, time }) => { qualification.frame(mode, time); }, { mode, time });
        await canvasPng(page, path.join(output, filename));
        sequences.push({ mode, time, file: filename });
      }
    }
    report.sequences = sequences;

    if (benchmarkFrames) {
      report.benchmarks = [];
      await page.evaluate(() => { const c = document.getElementById('canvas'); c.width = 1920; c.height = 1080; qualification.renderer.gl.viewport(0, 0, 1920, 1080); });
      report.matchedBenchmarkImageError = await page.evaluate(() => {
        const q = qualification, fixture = q.fixtures[0];
        fixture.state.setParameter('contourDensity', 0);
        fixture.pose = { x: 0, y: 0, logZoom: 0 };
        q.renderer.setQuality({ mode: 'reference', material: 'legacy', samples: 1 });
        const reference = q.frame(0, 2);
        q.renderer.setSpecialization(true);
        q.renderer.setQuality({ mode: 'stable', material: 'legacy', samples: 1 });
        const candidate = q.frame(0, 2);
        return { comparison: q.difference(reference, candidate), configuration: fixture.state.snapshot(), pose: fixture.pose,
          specializedCandidate: true,
          note: 'Matched scene, 1920×1080 and one sample; zero contours/grain/texture remove intentional material differences. Candidate uses production family specialization. This comparison covers the renderer, not the entire application.' };
      });
      for (const setup of [
        { mode: 0, rendererMode: 'reference', material: 'legacy', role: 'matched-reference', specialized: false },
        { mode: 0, rendererMode: 'stable', material: 'legacy', role: 'matched-candidate', specialized: true },
        { mode: 0, rendererMode: 'stable', material: 'legacy', role: 'matched-generic-baseline', specialized: false, frames: Math.min(32, benchmarkFrames) },
        { mode: 6, rendererMode: 'stable', material: 'luminous', role: 'new-family', specialized: true },
        { mode: 8, rendererMode: 'stable', material: 'luminous', role: 'new-family', specialized: true }
      ]) {
        const samples = await page.evaluate(options => qualification.benchmark(options), { ...setup, frames: setup.frames || benchmarkFrames, scheduling: 'serial' });
        report.benchmarks.push({ ...setup, width: 1920, height: 1080, quality: { mode: setup.rendererMode, samples: 1, resolutionScale: 1, material: setup.material },
          completedSubmitAndReadbackMs: percentiles(samples.durations), completedFrameIntervalsMs: percentiles(samples.completedIntervals), ...samples,
          interpretation: 'Completion requires one opaque RGBA pixel readback per draw. Wall time includes CPU submission, finish call and synchronous readback; only gpuDraw can represent GPU timer results. Serial throughput includes event-loop yields and is not RAF or physical display FPS.' });
        report.cases.push({ name: 'readback-benchmark-' + setup.role + '-family-' + setup.mode, status: samples.pass ? 'pass' : 'fail',
          successfulDraws: samples.successfulDraws, opaqueReadbacks: samples.opaqueReadbacks, glErrors: samples.glErrors });
        writeReport();
      }

      const cadenceHeight = Math.round(cadenceWidth * 9 / 16);
      await page.evaluate(({ width, height }) => {
        const c = document.getElementById('canvas'); c.width = width; c.height = height;
        qualification.renderer.gl.viewport(0, 0, width, height);
      }, { width: cadenceWidth, height: cadenceHeight });
      report.rafBenchmarks = [];
      for (const rendererMode of ['reference', 'stable']) {
        const setup = { mode: 0, rendererMode, material: 'legacy', scheduling: 'raf', frames: cadenceFrames };
        const samples = await page.evaluate(options => qualification.benchmark(options), setup);
        report.rafBenchmarks.push({ ...setup, width: cadenceWidth, height: cadenceHeight,
          quality: { mode: rendererMode, samples: 1, resolutionScale: 1, material: 'legacy' },
          completedSubmitAndReadbackMs: percentiles(samples.durations), completedFrameIntervalsMs: percentiles(samples.completedIntervals),
          rafCallbackIntervalsMs: percentiles(samples.rafIntervals), ...samples,
          interpretation: 'Matched camera/state and i/60 world samples. One completed draw per actual requestAnimationFrame callback. Achieved FPS uses completion-to-completion elapsed time and includes mandatory readback overhead; physical presentation is not observed.' });
        report.cases.push({ name: 'raf-readback-cadence-' + rendererMode, status: samples.pass ? 'pass' : 'fail',
          successfulDraws: samples.successfulDraws, opaqueReadbacks: samples.opaqueReadbacks, glErrors: samples.glErrors });
        writeReport();
      }

      await page.evaluate(() => { const c = document.getElementById('canvas'); c.width = 1920; c.height = 1080; qualification.renderer.gl.viewport(0, 0, 1920, 1080); });
      report.gallery1080 = [];
      for (const mode of [6, 7, 8, 9]) {
        const filename = 'family-' + String(mode).padStart(2, '0') + '-1920x1080.png';
        const configuration = await page.evaluate(mode => {
          const q = qualification;
          q.renderer.setQuality({ mode: 'stable', samples: 1, material: 'luminous', resolutionScale: 1 });
          q.frame(mode, 3.25);
          return { explorer: q.fixtures[mode].state.snapshot(), pose: q.fixtures[mode].pose, time: 3.25,
            quality: q.renderer.quality, width: 1920, height: 1080 };
        }, mode);
        await canvasPng(page, path.join(output, filename));
        report.gallery1080.push({ mode, file: filename, configuration });
      }
    }

    report.finalDiagnostics = await page.evaluate(() => qualification.renderer.diagnostics());
    await page.evaluate(() => qualification.renderer.dispose());
    report.disposedResources = await page.evaluate(() => qualification.renderer.diagnostics().resources);
    report.complete = true;
    await context.close();
  });
}

qualify().catch(error => {
  report.fatal = String(error.stack || error); process.exitCode = 1;
}).finally(() => {
  report.finishedAt = new Date().toISOString();
  report.passed = report.complete && !report.pageErrors.length && report.cases.every(item => item.status !== 'fail');
  if (!report.passed) process.exitCode = 1;
  writeReport();
  console.log(JSON.stringify({ output, passed: report.passed, complete: report.complete,
    cases: report.cases.length, failed: report.cases.filter(item => item.status === 'fail').map(item => item.name), fatal: report.fatal || null }));
});
