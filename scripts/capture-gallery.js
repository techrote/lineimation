'use strict';

// Development-only capture of the actual offline application. No shader copies,
// CPU image synthesis, image editing, server or external gallery dependencies.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const COLLECTION = 'Infinite Fractal Expedition 001';
const SHOWCASES = Object.freeze(['stillwater-observatory-v1', 'long-quiet-flight-v1', 'mineral-cathedral-v1']);
const QUALITY = Object.freeze({ mode: 'stable', samples: 1, material: 'luminous', resolutionScale: 1 });
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const escaped = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);

function boundedInteger(value, fallback, min, max) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, Math.round(number))) : fallback;
}

function sourceManifest(root) {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/g)].map(match => match[1]);
  if (!scripts.length) throw new Error('No local runtime scripts found in index.html.');
  for (const script of scripts) {
    if (!/^src\/[a-z0-9-]+\.js$/i.test(script)) throw new Error('Gallery refuses a nonlocal runtime script: ' + script);
  }
  const files = ['index.html', 'style.css', ...new Set(scripts), 'recovered'].map(filename => {
    const bytes = fs.readFileSync(path.join(root, filename));
    return { path: filename, bytes: bytes.length, sha256: sha256(bytes) };
  });
  function git(args) {
    try { return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
    catch { return null; }
  }
  return {
    commit: git(['rev-parse', 'HEAD']), tree: git(['rev-parse', 'HEAD^{tree}']),
    trackedChanges: git(['status', '--porcelain', '--untracked-files=no']),
    workflowCommit: process.env.GITHUB_SHA || null,
    workflowRun: process.env.GITHUB_RUN_ID || null,
    runtimeFiles: files
  };
}

function imageCard(frame, options = {}) {
  const title = options.quality ? frame.quality.samples + ' spatial samples' : options.sequence ? 't = ' + frame.time + ' s' : frame.name;
  return `<article class="card"><a class="image-link" href="${escaped(frame.image)}"><img src="${escaped(frame.image)}" width="${frame.width}" height="${frame.height}" alt="${escaped(frame.name)} at simulation time ${frame.time} seconds" loading="lazy"></a>
<div class="caption"><h3>${escaped(title)}</h3><p>${escaped(options.sequence ? frame.name : frame.description)}</p>
<p class="meta">${escaped(frame.family.label)} · ${escaped(frame.scale.policy)} · ${frame.width} × ${frame.height} · ${frame.quality.samples} sample${frame.quality.samples === 1 ? '' : 's'}${options.sequence ? '' : ' · t = ' + frame.time + ' s'}</p>
<div class="links"><a href="${escaped(frame.image)}">Full PNG</a><a href="${escaped(frame.profile)}" download>Loadable profile</a><a href="${escaped(frame.metadata)}">Capture record</a></div></div></article>`;
}

function galleryHtml(report) {
  const primary = report.frames.filter(frame => frame.role === 'collection');
  const qualityFrame = report.frames.find(frame => frame.role === 'quality');
  const qualityBaseline = qualityFrame && primary.find(frame => frame.presetId === qualityFrame.presetId);
  const qualityComparison = qualityFrame && qualityBaseline
    ? `<section><h2>Crystal detail and sampling</h2><p class="section-copy">The same Mineral Cathedral state, camera pose and world time with one and four spatial samples. Four samples reduce fine speckling and require more rendering work. Both use the unchanged Luminous material; neither experimental material filter was adopted. Import either profile to judge the explicit quality choice on your own device.</p><div class="comparison">${[qualityBaseline, qualityFrame].map(frame => imageCard(frame, { quality: true })).join('\n')}</div></section>`
    : '';
  const sequences = SHOWCASES.map(id => {
    const frames = report.frames.filter(frame => frame.role === 'sequence' && frame.presetId === id);
    if (!frames.length) return '';
    return `<section><h2>${escaped(frames[0].name)} across time</h2><p class="section-copy">${id === SHOWCASES[0]
      ? 'The camera and static boundary stay fixed while the interior evolves.'
      : id === SHOWCASES[1]
        ? 'The camera advances slowly through the logarithmic chart. These widely spaced samples show its accumulated travel; they are not a frame-rate measurement.'
        : 'A bounded five-minute inspection moves from the complete crystal form into its rosette and star-like interior. These sparse views establish composition at the recorded times, not between-frame cadence.'}</p><div class="sequence">${frames.map(frame => imageCard(frame, { sequence: true })).join('\n')}</div></section>`;
  }).join('\n');
  const device = report.frames[0]?.renderer?.device;
  const failures = report.errors.length ? `<aside class="failure"><h2>Capture incomplete</h2><pre>${escaped(report.errors.join('\n'))}</pre></aside>` : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>LINEIMATION — Infinite Fractal Expedition gallery</title><style>
:root{color-scheme:dark;font:15px/1.55 system-ui,sans-serif;background:#080d15;color:#dce6ec}
*{box-sizing:border-box}body{margin:0}main{max-width:1680px;margin:auto;padding:3.5rem clamp(1rem,3vw,3rem)}
header{max-width:960px;margin-bottom:2.5rem}.eyebrow{letter-spacing:.2em;color:#88c7ce;font-size:.8rem}
h1{font-size:clamp(2rem,4vw,3.6rem);line-height:1.08;letter-spacing:-.035em;margin:.8rem 0 1.2rem}h2{font-size:1.6rem;margin:0 0 .5rem}h3{font-size:1.15rem;margin:0 0 .5rem}
p{margin:.5rem 0;color:#b6c6d1}a{color:#9cd9df;text-underline-offset:.18em}section{margin-top:3rem}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1.2rem}
.card{overflow:hidden;background:#0e1823;border:1px solid #223444;border-radius:8px}.image-link{display:block;background:#02060a}.card img{display:block;width:100%;height:auto;aspect-ratio:16/9;object-fit:contain}.caption{padding:1.15rem}.meta{font-size:.8rem;color:#8fa8b8}.links{display:flex;gap:1rem;flex-wrap:wrap;font-size:.8rem;margin-top:.9rem}.sequence{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1.2rem}.comparison{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1.2rem}.section-copy{max-width:850px;margin-bottom:1.2rem}
.guide{background:#101d29;border-left:3px solid #78b9c2;padding:1rem 1.3rem;margin:1.8rem 0}.guide p{margin:.3rem 0}.failure{border:1px solid #c48d61;padding:1rem;margin:1.5rem 0}pre{white-space:pre-wrap;overflow-wrap:anywhere}footer{margin-top:3rem;border-top:1px solid #223444;padding-top:1.3rem;font-size:.85rem}code{font-size:.85em;overflow-wrap:anywhere}
@media(max-width:1100px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:700px){main{padding-top:2rem}.grid,.sequence,.comparison{grid-template-columns:1fr}}
</style></head><body><main><header><div class="eyebrow">LINEIMATION / EXPEDITION 001</div><h1>Mathematical worlds, captured in flight.</h1>
<p>Twelve authored exploration states, rendered by the actual dependency-free WebGL2 application. Each full-size PNG has a complete, loadable profile and an exact capture record.</p>
<div class="guide"><p><strong>Reproduce a view:</strong> open the evaluator's index.html, choose IMPORT JSON, and select the linked JSON file. Profiles restore paused at the recorded camera pose and simulation time; press RESUME to continue.</p><p>These captures use ordinary preset camera behavior. Optional expedition routes were not started automatically. The gallery itself makes no network requests.</p></div>
<p class="meta">${primary.length} of 12 collection views · ${report.width} × ${report.height} · Stable / Luminous / 1 sample / resolution scale 1. The labelled sampling comparison also includes 4 samples.</p></header>
${failures}<section><h2>The collection</h2><div class="grid">${primary.map(frame => imageCard(frame)).join('\n')}</div></section>${sequences}${qualityComparison}
<footer><p>Source commit: <code>${escaped(report.source.commit || 'unavailable; use the file hashes')}</code>. <a href="manifest.json">Complete manifest and source hashes</a>.</p>
<p>Browser: ${escaped(report.browser?.kind || 'unavailable')} ${escaped(report.browser?.version || '')}. Renderer: ${escaped(device?.renderer || 'unavailable')}. ${report.browser?.softwareRequested ? 'Software rendering was requested. These images do not qualify TITAN RTX performance.' : 'Device performance acceptance is separate from the gallery.'}</p>
<p>All additions are planar fractal or pseudo-fractal fields. Periodic logarithmic families revisit a repeating scale chart; bounded families retain explicit finite-precision limits. Artistic acceptance remains Experimental / Draft / HOLD.</p></footer></main></body></html>`;
}

async function captureGallery(browser, browserMetadata = {}, options = {}) {
  const root = path.resolve(options.root || process.env.LINEIMATION_REPO || path.join(__dirname, '..'));
  const output = path.resolve(options.output || process.env.LINEIMATION_GALLERY_OUTPUT || path.join(root, 'artifacts', 'gallery'));
  const width = boundedInteger(options.width ?? process.env.LINEIMATION_GALLERY_WIDTH, 1280, 320, 3840);
  const height = boundedInteger(options.height ?? process.env.LINEIMATION_GALLERY_HEIGHT, Math.round(width * 9 / 16), 180, 2160);
  const timeout = boundedInteger(options.timeout ?? process.env.LINEIMATION_CAPTURE_TIMEOUT, 180000, 10000, 600000);
  fs.mkdirSync(path.join(output, 'images'), { recursive: true });
  fs.mkdirSync(path.join(output, 'profiles'), { recursive: true });
  fs.mkdirSync(path.join(output, 'captures'), { recursive: true });
  const report = {
    schema: 1, purpose: 'Actual offline WebGL2 canvas captures; no CPU synthesis or image postprocessing.',
    startedAt: new Date().toISOString(), complete: false, width, height,
    quality: { ...QUALITY }, browser: browserMetadata, source: sourceManifest(root),
    collection: COLLECTION, primaryTime: 12, sequenceTimes: [0, 30, 90], entrySequenceTimes: [0, 180, 300],
    frames: [], errors: [], console: [], externalRequestsBlocked: []
  };
  const save = () => {
    fs.writeFileSync(path.join(output, 'manifest.json'), JSON.stringify(report, null, 2) + '\n');
    fs.writeFileSync(path.join(output, 'index.html'), galleryHtml(report));
  };
  save();
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: 1,
    reducedMotion: 'no-preference', colorScheme: 'dark', locale: 'en-GB', timezoneId: 'UTC'
  });
  try {
    await context.route(/^https?:\/\//, route => {
      report.externalRequestsBlocked.push(route.request().url());
      return route.abort();
    });
    await context.addInitScript(() => { try { localStorage.clear(); } catch {} });
    const page = await context.newPage();
    page.setDefaultTimeout(timeout);
    page.on('pageerror', error => { report.errors.push(String(error)); save(); });
    page.on('crash', () => { report.errors.push('Browser page crashed during actual WebGL capture.'); save(); });
    page.on('console', message => {
      if (report.console.length < 100 && ['error', 'warning'].includes(message.type())) {
        report.console.push({ type: message.type(), text: message.text() });
      }
    });
    const url = pathToFileURL(path.join(root, 'index.html')); url.searchParams.set('test', '1');
    await page.goto(url.href, { waitUntil: 'load', timeout });
    await page.waitForFunction(() => Boolean(window.LineimationTest), undefined, { timeout });
    const presets = await page.evaluate(collection => window.LineimationExplorer.PRESETS
      .map((preset, index) => ({ ...preset, index }))
      .filter(preset => preset.collection === collection)
      .map(preset => ({ index: preset.index, id: preset.id, name: preset.name, description: preset.description })), COLLECTION);
    if (presets.length !== 12) throw new Error('Expected twelve curated presets, found ' + presets.length + '.');
    for (const id of SHOWCASES) if (!presets.some(preset => preset.id === id)) throw new Error('Missing showcase preset: ' + id);

    async function capture(preset, time, role, quality = QUALITY) {
      console.log('gallery:', preset.id, 't=' + time, role);
      const result = await page.evaluate(({ index, time, width, height, quality }) => {
        const api = window.LineimationTest;
        api.applyPreset(index);
        api.setQuality(quality);
        api.setPaused(false);
        api.advance(time);
        api.setPaused(true);
        const diagnostics = api.draw({ width, height, finish: true });
        if (diagnostics.shaderErrors.length) throw new Error('Shader compilation/link failure: ' + JSON.stringify(diagnostics.shaderErrors));
        if (diagnostics.lost) throw new Error('WebGL context was lost during capture.');
        if (diagnostics.width !== width || diagnostics.height !== height) throw new Error('Capture dimensions differ from the requested native resolution.');
        const pixels = api.renderer.pixels();
        let min = 255, max = 0, sum = 0, squares = 0;
        const colours = new Set();
        for (let i = 0; i < pixels.length; i += 4) {
          for (let c = 0; c < 3; c++) {
            const value = pixels[i + c]; min = Math.min(min, value); max = Math.max(max, value);
            sum += value; squares += value * value;
          }
          if (colours.size < 4096) colours.add(pixels[i] * 65536 + pixels[i + 1] * 256 + pixels[i + 2]);
        }
        const count = width * height * 3, mean = sum / count;
        const profile = api.snapshot();
        return {
          profile, pose: api.rig.pose(), simTime: api.rig.simTime, cameraTime: api.rig.cameraTime,
          family: { ...window.LineimationGeometry.FAMILIES[api.state.fractalMode] },
          renderer: diagnostics,
          pixels: { min, max, mean, variance: squares / count - mean * mean, uniqueColoursUpTo4096: colours.size },
          dataUrl: document.getElementById('canvas').toDataURL('image/png')
        };
      }, { index: preset.index, time, width, height, quality });
      if (result.simTime !== time) throw new Error('Simulation time did not match the authored capture time.');
      if (result.pixels.max === result.pixels.min || result.pixels.uniqueColoursUpTo4096 < 2) {
        throw new Error('The rendered view is constant; retain the error rather than substituting an image.');
      }
      if (!result.dataUrl.startsWith('data:image/png;base64,')) throw new Error('Canvas did not return a PNG.');
      const png = Buffer.from(result.dataUrl.slice('data:image/png;base64,'.length), 'base64');
      if (png.readUInt32BE(16) !== width || png.readUInt32BE(20) !== height) throw new Error('PNG dimensions do not match its capture record.');
      const stem = preset.id.replace(/[^a-z0-9-]/gi, '-') + '-t' + String(time).padStart(3, '0') + (role === 'quality' ? '-s' + quality.samples : '');
      const image = 'images/' + stem + '.png', profileFile = 'profiles/' + stem + '.json', metadata = 'captures/' + stem + '.json';
      const profileText = JSON.stringify(result.profile, null, 2) + '\n';
      fs.writeFileSync(path.join(output, image), png);
      fs.writeFileSync(path.join(output, profileFile), profileText);
      const frame = {
        role, presetId: preset.id, presetIndex: preset.index, name: preset.name, description: preset.description,
        time, simTime: result.simTime, cameraTime: result.cameraTime, pose: result.pose,
        width, height, image, profile: profileFile, metadata,
        imageSha256: sha256(png), profileSha256: sha256(profileText),
        family: result.family, scale: result.renderer.scale, quality: result.renderer.quality,
        pixels: result.pixels, renderer: result.renderer, sourceCommit: report.source.commit,
        capturedAt: new Date().toISOString()
      };
      fs.writeFileSync(path.join(output, metadata), JSON.stringify(frame, null, 2) + '\n');
      report.frames.push(frame); save();
    }

    for (const preset of presets) await capture(preset, 12, 'collection');
    for (const id of SHOWCASES) {
      const preset = presets.find(item => item.id === id);
      const times = id === SHOWCASES[2] ? report.entrySequenceTimes : report.sequenceTimes;
      for (const time of times) await capture(preset, time, 'sequence');
    }
    await capture(presets.find(preset => preset.id === 'mineral-cathedral-v1'), 12, 'quality', { ...QUALITY, samples: 4 });
    const samplingPair = report.frames.filter(frame => frame.presetId === 'mineral-cathedral-v1' && frame.time === 12);
    if (samplingPair.length !== 2 || JSON.stringify(samplingPair[0].pose) !== JSON.stringify(samplingPair[1].pose)
      || samplingPair[0].simTime !== samplingPair[1].simTime) {
      throw new Error('Sampling comparison did not retain the same camera pose and world time.');
    }
    const stationary = report.frames.filter(frame => frame.presetId === SHOWCASES[0]);
    if (!stationary.every(frame => JSON.stringify(frame.pose) === JSON.stringify(stationary[0].pose))) {
      throw new Error('Stationary showcase camera moved between capture times.');
    }
    if (new Set(stationary.map(frame => frame.imageSha256)).size < 3) throw new Error('Stationary showcase did not visibly evolve across its captured times.');
    const slow = report.frames.filter(frame => frame.role === 'sequence' && frame.presetId === SHOWCASES[1]);
    if (!(slow[0].pose.logZoom < slow[1].pose.logZoom && slow[1].pose.logZoom < slow[2].pose.logZoom)) {
      throw new Error('Slow-flight showcase did not advance continuously inward.');
    }
    const entry = report.frames.filter(frame => frame.role === 'sequence' && frame.presetId === SHOWCASES[2]);
    if (!(entry[0].pose.logZoom < entry[1].pose.logZoom && entry[1].pose.logZoom < entry[2].pose.logZoom)) {
      throw new Error('Bounded crystal entry did not advance inward at its authored rate.');
    }
    if (report.externalRequestsBlocked.length) throw new Error('The offline application attempted an external network request.');
    const after = sourceManifest(root);
    report.sourceRuntimeUnchanged = JSON.stringify(after.runtimeFiles) === JSON.stringify(report.source.runtimeFiles);
    if (!report.sourceRuntimeUnchanged) throw new Error('Runtime source changed during capture; output cannot be called source matched.');
    if (report.errors.length) throw new Error('Browser errors were recorded; inspect manifest.json.');
    report.complete = true;
    report.finishedAt = new Date().toISOString(); save();
    return report;
  } catch (error) {
    report.errors.push(String(error.stack || error)); report.finishedAt = new Date().toISOString(); save();
    throw error;
  } finally {
    await context.close().catch(() => {});
  }
}

if (require.main === module) {
  const { withBrowser } = require('./browser-support.js');
  withBrowser((browser, metadata) => captureGallery(browser, metadata)).then(report => {
    console.log('Actual WebGL gallery complete:', report.frames.length, 'PNGs at', report.width + '×' + report.height);
  }).catch(error => { console.error(error.stack || error); process.exitCode = 1; });
}

module.exports = { captureGallery, galleryHtml, sourceManifest };
