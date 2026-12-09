'use strict';
// Development-only experiment. It never changes the production renderer default.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { withBrowser, percentiles, canvasPng } = require('./browser-support.js');

const root = path.resolve(process.env.LINEIMATION_REPO || path.join(__dirname, '..'));
const output = path.resolve(process.env.LINEIMATION_EXPERIMENT_OUTPUT || path.join(root, 'artifacts', 'experiments'));
const width = 640, height = 360;
const frames = Math.max(8, Math.min(64, Math.trunc(Number(process.env.LINEIMATION_SPECIALIZATION_FRAMES) || 16)));
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const report = {
  schema: 1, startedAt: new Date().toISOString(), sourceCommit: git(['rev-parse', 'HEAD']),
  trackedChanges: git(['status', '--porcelain', '--untracked-files=no']), width, height, frames,
  purpose: 'Matched generic versus family-specialized shader study; explicit one-sample quality and pixel readback. Production default remains unchanged.',
  parity: [], benchmarks: [], comparisons: [], pageErrors: [], complete: false
};
fs.mkdirSync(output, { recursive: true });
const save = () => fs.writeFileSync(path.join(output, 'specialization-results.json'), JSON.stringify(report, null, 2) + '\n');
save();

async function study() {
  await withBrowser(async (browser, browserMetadata) => {
    report.browser = browserMetadata;
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on('pageerror', error => { report.pageErrors.push(String(error)); save(); });
    page.on('crash', () => { report.pageErrors.push('Browser page crashed.'); save(); });
    await context.route('**/*', route => route.abort());
    await page.setContent('<!doctype html><html><body style="margin:0"><canvas id="canvas" width="640" height="360"></canvas></body></html>');
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const files = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map(match => match[1]).filter(file => file !== 'src/app.js');
    report.runtimeSourceHashes = {};
    for (const file of files) {
      if (!/^src\/[a-z0-9-]+\.js$/i.test(file)) throw new Error('Nonlocal runtime script refused: ' + file);
      const source = fs.readFileSync(path.join(root, file), 'utf8');
      report.runtimeSourceHashes[file] = crypto.createHash('sha256').update(source).digest('hex');
      await page.addScriptTag({ content: source });
    }
    await page.evaluate(() => {
      const canvas = document.getElementById('canvas');
      const geometryFixtures = {
        6: { params: { fold: 1.8, lacunarity: 2.7, power: 3.2, shapeThreshold: 0.26, iterations: 12 }, depth: 0.17 },
        7: { params: { fold: 0.6, power: 2, shapeThreshold: 0.34, iterations: 14 }, depth: -0.3 },
        8: { params: { fold: 1.25, lacunarity: 2.7, power: 2.4, shapeThreshold: 0.28, iterations: 12 }, depth: 0.17 },
        9: { params: { fold: 1.5, power: 2, shapeThreshold: 0.4, iterations: 24 }, depth: -1 }
      };
      const fixtures = LineimationGeometry.FAMILIES.map((family, mode) => {
        const preset = LineimationExplorer.PRESETS.findIndex(item => item.fractalMode === mode);
        const state = new LineimationExplorer.ExplorerState(Math.max(0, preset)); state.fractalMode = mode;
        state.setParameter('recoveredMix', 0); state.setParameter('grain', 0);
        const extra = geometryFixtures[mode];
        if (extra) for (const [key, value] of Object.entries(extra.params)) state.setParameter(key, value);
        if (mode === 0) state.setParameter('contourDensity', 0);
        const pose = extra ? { x: 0, y: 0, logZoom: extra.depth } : mode === 0 ? { x: 0, y: 0, logZoom: 0 }
          : { x: state.params.centerX, y: state.params.centerY, logZoom: state.params.zoomBase };
        return { family, state, pose, quality: { mode: 'stable', material: mode === 0 ? 'legacy' : 'luminous', samples: 1, resolutionScale: 1 } };
      });
      function difference(a, b) {
        let sum = 0, max = 0, changed = 0, over4 = 0;
        for (let i = 0; i < a.length; i += 4) {
          let pixelMax = 0;
          for (let c = 0; c < 3; c += 1) { const d = Math.abs(a[i + c] - b[i + c]); sum += d; max = Math.max(max, d); pixelMax = Math.max(pixelMax, d); }
          if (pixelMax) changed += 1; if (pixelMax > 4) over4 += 1;
        }
        return { meanAbsoluteError: sum / (a.length / 4 * 3), maxChannelError: max, changedPixels: changed, fractionOver4: over4 / (a.length / 4) };
      }
      function checksum(pixels) { let hash = 2166136261; for (const value of pixels) hash = Math.imul(hash ^ value, 16777619); return (hash >>> 0).toString(16); }
      function create(specialized, quality) { return new LineimationRenderer.Renderer(canvas, { specializeFamilies: specialized, quality }); }
      window.specializationStudy = { canvas, fixtures, difference, checksum, create };
    });

    for (let mode = 0; mode < 10; mode += 1) {
      const parity = await page.evaluate(mode => {
        const q = specializationStudy, fixture = q.fixtures[mode], renderer = q.create(false, fixture.quality);
        try {
          renderer.render(fixture.state, fixture.pose, 3.25); const generic = renderer.pixels();
          renderer.setSpecialization(true); renderer.render(fixture.state, fixture.pose, 3.25); const specialized = renderer.pixels();
          const difference = q.difference(generic, specialized), error = renderer.gl.getError();
          return { mode, family: fixture.family.id, difference, glError: error,
            genericChecksum: q.checksum(generic), specializedChecksum: q.checksum(specialized),
            pass: difference.meanAbsoluteError <= 0.25 && difference.fractionOver4 <= 0.005 && error === 0 };
        } finally { renderer.dispose(); }
      }, mode);
      report.parity.push(parity); save();
      if (!parity.pass) console.error('Specialization pixel mismatch for family ' + mode);
    }

    for (const mode of [0, 6, 8]) {
      for (const specialized of [false, true]) {
        const result = await page.evaluate(async ({ mode, specialized, frames }) => {
          const q = specializationStudy, fixture = q.fixtures[mode];
          // Fresh owned resources: compile/link and first-draw work are retained
          // separately. Browser/driver caches outside this renderer may be warm.
          const renderer = q.create(specialized, fixture.quality), gl = renderer.gl, probe = new Uint8Array(4);
          const readback = index => {
            const x = ((index + 1) * 137) % q.canvas.width, y = ((index + 1) * 73) % q.canvas.height;
            gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, probe); return { x, y, rgba: Array.from(probe) };
          };
          let result;
          try {
            const coldStart = performance.now(); renderer.render(fixture.state, fixture.pose, 0);
            const coldPixels = renderer.pixels(), firstFrameCompletedMs = performance.now() - coldStart;
            const initial = renderer.diagnostics();
            for (let i = 0; i < 3; i += 1) { renderer.render(fixture.state, fixture.pose, 0); readback(i); await new Promise(resolve => setTimeout(resolve, 0)); }
            renderer.resetTimings();
            const durations = [], proofs = [], glErrors = [], start = performance.now();
            let completedDraws = 0;
            for (let i = 0; i < frames; i += 1) {
              const before = performance.now();
              const submitted = renderer.render(fixture.state, fixture.pose, i / 60, { finish: true });
              const proof = readback(i); durations.push(performance.now() - before); proofs.push(proof);
              if (submitted && proof.rgba[3] === 255) completedDraws += 1;
              const error = gl.getError(); if (error) glErrors.push({ frame: i, error });
              await new Promise(resolve => setTimeout(resolve, 0));
            }
            const elapsedMs = performance.now() - start;
            let diagnostics;
            for (let poll = 0; poll < 12; poll += 1) {
              await new Promise(resolve => setTimeout(resolve, 0)); diagnostics = renderer.diagnostics();
              if (!diagnostics.resources.pendingQueries) break;
            }
            // Retained stills are identical-time evidence, independent of throughput.
            renderer.render(fixture.state, fixture.pose, 3.25); const finalPixels = renderer.pixels();
            result = { mode, specialized, family: fixture.family.id, frames, width: q.canvas.width, height: q.canvas.height,
              quality: fixture.quality, configuration: { state: fixture.state.snapshot(), pose: fixture.pose, worldTimes: 'i / 60, i=0..frames-1' },
              firstFrameCompletedMs, firstFrameReadback: 'Full RGBA frame; includes renderer-owned uncached compilation and synchronous readback.',
              compileHistory: initial.compileHistory, coldPixelChecksum: q.checksum(coldPixels), retainedPixelChecksum: q.checksum(finalPixels),
              durations, elapsedMs, proofs, completedDraws, glErrors, diagnostics,
              pass: completedDraws === frames && glErrors.length === 0 };
          } finally { renderer.dispose(); }
          result.disposedResources = renderer.diagnostics().resources;
          result.pass &&= result.disposedResources.programs === 0 && result.disposedResources.textures === 0 && result.disposedResources.timerQueries === 0;
          return result;
        }, { mode, specialized, frames });
        result.completedSubmitAndReadbackMs = percentiles(result.durations);
        result.interpretation = 'One explicit RGBA pixel completes each measured draw; wall time includes readback. GPU draw timing is separately reported only when query results are available. Sixteen samples are a fast comparative experiment, not a long-run tail-latency qualification.';
        report.benchmarks.push(result); save();
        await canvasPng(page, path.join(output, 'specialization-family-' + mode + '-' + (specialized ? 'specialized' : 'generic') + '.png'));
        console.log(JSON.stringify({ experiment: 'specialization', mode, specialized, frames, p50: result.completedSubmitAndReadbackMs.p50,
          gpuP50: result.diagnostics.gpuDraw.p50, completedDraws: result.completedDraws }));
      }
      const pair = report.benchmarks.filter(item => item.mode === mode), generic = pair.find(item => !item.specialized), specialized = pair.find(item => item.specialized);
      report.comparisons.push({ mode, genericP50Ms: generic.completedSubmitAndReadbackMs.p50, specializedP50Ms: specialized.completedSubmitAndReadbackMs.p50,
        specializedOverGeneric: specialized.completedSubmitAndReadbackMs.p50 / generic.completedSubmitAndReadbackMs.p50,
        genericGpuP50Ms: generic.diagnostics.gpuDraw.p50, specializedGpuP50Ms: specialized.diagnostics.gpuDraw.p50,
        genericCompileMs: generic.compileHistory[0]?.milliseconds ?? null, specializedCompileMs: specialized.compileHistory[0]?.milliseconds ?? null });
      save();
    }
    report.complete = true; await context.close();
  });
}

study().catch(error => { report.fatal = String(error.stack || error); process.exitCode = 1; }).finally(() => {
  report.finishedAt = new Date().toISOString();
  report.passed = report.complete && report.pageErrors.length === 0 && report.parity.every(item => item.pass) && report.benchmarks.every(item => item.pass);
  if (!report.passed) process.exitCode = 1;
  save(); console.log(JSON.stringify({ output, experiment: 'specialization', passed: report.passed, complete: report.complete, fatal: report.fatal || null }));
});
