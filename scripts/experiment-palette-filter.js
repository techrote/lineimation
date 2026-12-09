'use strict';
// Development-only shader experiment. Production source and defaults are untouched.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { withBrowser, canvasPng, percentiles } = require('./browser-support.js');
const root = path.resolve(process.env.LINEIMATION_REPO || path.join(__dirname, '..'));
const output = path.resolve(process.env.LINEIMATION_EXPERIMENT_OUTPUT || path.join(root, 'artifacts', 'experiments'));
const presets = ['mineral-cathedral-v1', 'vault-of-tides-v1', 'filament-canopy-v1'];
const variants = [
  { id: 'unfiltered-1x', filtered: false, samples: 1 },
  { id: 'filtered-1x', filtered: true, samples: 1 },
  { id: 'unfiltered-4x', filtered: false, samples: 4 }
];
const anchor = 'return a + b * cos(TAU * (c * x + d) + uPaletteTime);';
const replacement = `// Gaussian approximation to a pixel box footprint, variance = |gradient|^2/12.
  // Each cosine harmonic is averaged analytically; resolved bands keep contrast.
  vec2 paletteGradient = vec2(dFdx(x), dFdy(x));
  vec3 paletteOmega = TAU * c;
  vec3 paletteAttenuation = exp(-min(vec3(80.0), paletteOmega * paletteOmega * dot(paletteGradient, paletteGradient) / 24.0));
  return a + b * paletteAttenuation * cos(TAU * (c * x + d) + uPaletteTime);`;
const report = {
  schema: 1, sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  startedAt: new Date().toISOString(), purpose: 'Experimental Luminous-only palette footprint averaging; no production adoption.',
  patch: { anchor, replacement, sha256: crypto.createHash('sha256').update(replacement).digest('hex') },
  variants, stills: [], sequences: [], errors: [], complete: false
};
fs.mkdirSync(output, { recursive: true });
const save = () => fs.writeFileSync(path.join(output, 'palette-filter-results.json'), JSON.stringify(report, null, 2) + '\n');
save();

async function experiment() {
  await withBrowser(async (browser, metadata) => {
    report.browser = metadata;
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on('pageerror', error => { report.errors.push(String(error)); save(); });
    await context.route('**/*', route => route.abort());
    await page.setContent('<!doctype html><html><body style="margin:0"><canvas id="canvas" width="1280" height="720"></canvas></body></html>');
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const files = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map(match => match[1]).filter(file => file !== 'src/app.js');
    report.runtimeSourceHashes = {};
    for (const file of files) {
      if (!/^src\/[a-z0-9-]+\.js$/i.test(file)) throw new Error('Nonlocal runtime script refused: ' + file);
      if (file === 'src/render-pipeline.js') {
        await page.evaluate(({ anchor, replacement }) => {
          const original = window.LineimationShaders;
          window.__originalPaletteShaders = original; window.__experimentalPaletteFilter = false;
          window.LineimationShaders = { ...original, buildFragment(options) {
            const source = original.buildFragment(options);
            if (!window.__experimentalPaletteFilter || options.mode === 'reference' || options.material === 'legacy') return source;
            if (!source.includes(anchor) || source.indexOf(anchor) !== source.lastIndexOf(anchor)) throw new Error('Palette experiment anchor must occur once.');
            return source.replace(anchor, replacement);
          } };
        }, { anchor, replacement });
      }
      const source = fs.readFileSync(path.join(root, file), 'utf8');
      report.runtimeSourceHashes[file] = crypto.createHash('sha256').update(source).digest('hex');
      await page.addScriptTag({ content: source });
    }
    await page.evaluate(() => {
      const canvas = document.getElementById('canvas');
      function fixture(id) {
        const index = LineimationExplorer.PRESETS.findIndex(item => item.id === id);
        if (index < 0) throw new Error('Missing experiment preset: ' + id);
        const state = new LineimationExplorer.ExplorerState(index), rig = new LineimationNavigation.CameraRig(state);
        rig.setPaused(false); rig.advance(12);
        return { state, pose: rig.pose(), time: rig.simTime };
      }
      function difference(a, b) {
        let sum = 0, max = 0, changed = 0;
        for (let i = 0; i < a.length; i += 4) {
          let pixel = 0;
          for (let c = 0; c < 3; c += 1) { const d = Math.abs(a[i + c] - b[i + c]); sum += d; max = Math.max(max, d); pixel = Math.max(pixel, d); }
          if (pixel) changed += 1;
        }
        return { meanAbsoluteError: sum / (a.length / 4 * 3), maxChannelError: max, changedPixels: changed };
      }
      function statistics(pixels) {
        let sum = 0, sum2 = 0, luminance = 0, gradient = 0, nGradient = 0, hash = 2166136261;
        for (let i = 0; i < pixels.length; i += 4) {
          for (let c = 0; c < 3; c += 1) {
            const value = pixels[i + c]; sum += value; sum2 += value * value; hash = Math.imul(hash ^ value, 16777619);
            if ((i / 4) % canvas.width) { gradient += Math.abs(value - pixels[i + c - 4]); nGradient += 1; }
          }
          luminance += .2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2];
        }
        const count = pixels.length / 4, mean = sum / (count * 3);
        return { mean, variance: sum2 / (count * 3) - mean * mean, meanEncodedLuminance: luminance / count / 255,
          meanHorizontalChannelGradient: gradient / nGradient, checksum: (hash >>> 0).toString(16) };
      }
      function create(variant) {
        window.__experimentalPaletteFilter = variant.filtered;
        return new LineimationRenderer.Renderer(canvas, { specializeFamilies: true,
          quality: { mode: 'stable', material: 'luminous', samples: variant.samples, resolutionScale: 1 } });
      }
      window.paletteStudy = { canvas, fixture, difference, statistics, create, stillPixels: {}, mask: null };
    });
    report.compatibility = await page.evaluate(() => {
      window.__experimentalPaletteFilter = true;
      const cases = [];
      for (const mode of ['reference', 'stable']) for (const samples of [1, 2, 4]) {
        const options = { mode, samples, material: 'legacy', geometry: mode === 'reference' ? null : LineimationGeometry };
        cases.push({ mode, samples, unchanged: LineimationShaders.buildFragment(options) === __originalPaletteShaders.buildFragment(options) });
      }
      window.__experimentalPaletteFilter = false;
      return { pass: cases.every(item => item.unchanged), cases };
    });

    for (const preset of presets) {
      await page.evaluate(() => { paletteStudy.stillPixels = {}; paletteStudy.mask = null; });
      for (const variant of variants) {
        const result = await page.evaluate(({ preset, variant }) => {
          const q = paletteStudy, f = q.fixture(preset), renderer = q.create(variant);
          try {
            renderer.render(f.state, f.pose, f.time, { debug: 1 }); const mask = renderer.pixels();
            const maskDifference = q.mask && variant.samples === 1 ? q.difference(q.mask, mask) : null;
            if (variant.id === 'unfiltered-1x') q.mask = mask;
            const start = performance.now(); renderer.render(f.state, f.pose, f.time); const pixels = renderer.pixels();
            q.stillPixels[variant.id] = pixels;
            return { preset, variant: variant.id, width: q.canvas.width, height: q.canvas.height, completedFullReadbackMs: performance.now() - start,
              configuration: { state: f.state.snapshot(), pose: f.pose, worldTime: f.time }, maskDifference,
              statistics: q.statistics(pixels), glError: renderer.gl.getError(), diagnostics: renderer.diagnostics() };
          } finally { renderer.dispose(); }
        }, { preset, variant });
        result.image = 'palette-' + preset + '-' + variant.id + '.png';
        await canvasPng(page, path.join(output, result.image));
        report.stills.push(result); save();
      }
      const comparison = await page.evaluate(() => {
        const q = paletteStudy, target = q.stillPixels['unfiltered-4x'];
        return { unfiltered1xTo4x: q.difference(q.stillPixels['unfiltered-1x'], target),
          filtered1xTo4x: q.difference(q.stillPixels['filtered-1x'], target),
          filteredToUnfiltered1x: q.difference(q.stillPixels['filtered-1x'], q.stillPixels['unfiltered-1x']) };
      });
      report.stills.find(item => item.preset === preset && item.variant === 'filtered-1x').referenceComparison = comparison;
      console.log(JSON.stringify({ experiment: 'palette', preset, comparison })); save();
    }

    await page.evaluate(() => { paletteStudy.stillPixels = {}; paletteStudy.mask = null; paletteStudy.canvas.width = 640; paletteStudy.canvas.height = 360; });
    for (const variant of variants) {
      await page.evaluate(variant => {
        const q = paletteStudy; q.sequenceFixture = q.fixture('mineral-cathedral-v1');
        q.renderer = q.create(variant); q.renderer.gl.viewport(0, 0, 640, 360); q.previous = null;
      }, variant);
      const entry = { variant: variant.id, preset: 'mineral-cathedral-v1', width: 640, height: 360,
        quality: { mode: 'stable', material: 'luminous', samples: variant.samples, resolutionScale: 1 },
        motion: 'Camera-only inward travel at 0.012 octaves/second; world held at 12 seconds.', frames: [] };
      for (let index = 0; index < 24; index += 1) {
        const frame = await page.evaluate(index => {
          const q = paletteStudy, f = q.sequenceFixture, pose = { ...f.pose, logZoom: f.pose.logZoom + index / 60 * .012 };
          const start = performance.now(); q.renderer.render(f.state, pose, f.time); const pixels = q.renderer.pixels();
          const completedFullReadbackMs = performance.now() - start;
          const difference = q.previous ? q.difference(q.previous, pixels) : null; q.previous = pixels;
          return { index, cameraTime: index / 60, worldTime: f.time, pose, completedFullReadbackMs,
            statistics: q.statistics(pixels), difference, glError: q.renderer.gl.getError() };
        }, index);
        if ([0, 6, 12, 18, 23].includes(index)) {
          frame.image = 'palette-motion-' + variant.id + '-' + String(index).padStart(2, '0') + '.png';
          await canvasPng(page, path.join(output, frame.image));
        }
        entry.frames.push(frame);
      }
      entry.completedFullReadbackMs = percentiles(entry.frames.map(item => item.completedFullReadbackMs));
      entry.adjacentImageError = percentiles(entry.frames.filter(item => item.difference).map(item => item.difference.meanAbsoluteError));
      entry.diagnostics = await page.evaluate(() => { const q = paletteStudy, d = q.renderer.diagnostics(); q.renderer.dispose(); q.previous = null; return d; });
      report.sequences.push(entry); save();
    }
    report.interpretation = 'Four spatial samples are an explicitly more expensive quality option and a limited supersampled comparison, not exact integration. All three variants follow the same 24-frame camera trajectory and world time. Lower temporal error alone cannot justify blurring: review retained resolved structures, color variation and unchanged masks before adoption. Timing includes full-frame readback and first-frame work; it is not FPS or pure GPU time.';
    report.complete = true; await context.close();
  });
}

experiment().catch(error => { report.errors.push(String(error.stack || error)); process.exitCode = 1; }).finally(() => {
  report.finishedAt = new Date().toISOString();
  report.passed = report.complete && !report.errors.length && report.compatibility?.pass
    && report.stills.every(item => item.glError === 0 && (!item.maskDifference || item.maskDifference.changedPixels === 0))
    && report.sequences.every(item => item.frames.every(frame => frame.glError === 0));
  if (!report.passed) process.exitCode = 1;
  save(); console.log(JSON.stringify({ output, experiment: 'palette', passed: report.passed, complete: report.complete, errors: report.errors }));
});
