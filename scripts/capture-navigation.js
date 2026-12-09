'use strict';

// Development-only Playwright capture. The product itself needs no Node,
// Playwright, HTTP server, package installation or network access.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { execFileSync } = require('node:child_process');
const defaultFixture = require('../fixtures/browser-trajectories.json');

function writeSequenceViewer(outputDirectory, report) {
  const data = { status: report.status, failure: report.failure || null, sourceCommit: report.sourceCommit,
    width: report.width, height: report.height, quality: report.quality,
    cases: report.cases.map(entry => ({ id: entry.id, sampleStride: entry.sampleStride,
      frames: entry.frames.filter(frame => frame.image).map(frame => ({ image: frame.image, index: frame.index,
        time: frame.time, worldTime: frame.worldTime, width: frame.width, height: frame.height })) })) };
  const encoded = JSON.stringify(data).replaceAll('<', '\\u003c');
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>LINEIMATION — captured navigation sequences</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#080d16;color:#d5e5ec;font:15px system-ui,sans-serif}main{max-width:1400px;margin:auto;padding:22px}h1{font-size:23px;letter-spacing:.08em}p{line-height:1.5;color:#a6bac7}.controls{display:flex;flex-wrap:wrap;gap:12px;align-items:center;padding:14px 0}button,select,input{font:inherit}button,select{padding:8px 12px;border:1px solid #415a6b;border-radius:4px;background:#102332;color:#d5e5ec}label{display:flex;gap:9px;align-items:center}#seek{flex:1;min-width:200px}figure{margin:0;background:#03060b;min-height:180px;display:grid;place-items:center}img{max-width:100%;max-height:70vh;object-fit:contain}#meta{font-variant-numeric:tabular-nums;padding:12px 0;color:#9edbd9}a{color:#87d0d9}#failure{color:#ffc69b}small{overflow-wrap:anywhere}
</style></head><body><main>
<h1>LINEIMATION · CAPTURED JOURNEYS</h1>
<p>These are actual retained canvas frames at deterministic simulation times. Playback changes their timing only; it does not create or interpolate images. This viewer does not establish real-time rendering FPS.</p>
<div class="controls"><label>Sequence <select id="sequence"></select></label><button id="previous">Previous frame</button><button id="play">Play</button><button id="next">Next frame</button><label>Playback <select id="speed"><option value="1">1× simulation time</option><option value="4" selected>4× simulation time</option><option value="16">16× simulation time</option></select></label></div>
<div class="controls"><label for="seek">Retained frame</label><input id="seek" type="range" min="0" max="0" value="0" step="1"></div>
<figure><img id="frame" alt="Actual captured fractal frame"></figure><div id="meta"></div><p id="failure"></p>
<p><a href="navigation-report.json">Full numerical and device report</a></p><small id="source"></small>
</main><script>
'use strict';const data=${encoded};
const sequence=document.getElementById('sequence'),seek=document.getElementById('seek'),frame=document.getElementById('frame'),meta=document.getElementById('meta'),play=document.getElementById('play'),speed=document.getElementById('speed');
let selected=0,index=0,timer=null,playing=false;
data.cases.forEach((item,i)=>{const option=document.createElement('option');option.value=i;option.textContent=item.id+' · '+item.frames.length+' retained frames';sequence.appendChild(option);});
document.getElementById('source').textContent='Capture status: '+data.status+' · Source commit: '+(data.sourceCommit||'unavailable')+' · Quality: '+JSON.stringify(data.quality);
document.getElementById('failure').textContent=data.failure||'';
function stop(){playing=false;clearTimeout(timer);timer=null;play.textContent='Play';}
function show(){const item=data.cases[selected],frames=item?item.frames:[];seek.max=Math.max(0,frames.length-1);index=Math.max(0,Math.min(index,frames.length-1));seek.value=Math.max(0,index);const sample=frames[index];if(!sample){frame.removeAttribute('src');meta.textContent='No retained frames in this case.';return;}frame.src=sample.image;frame.alt=item.id+' at simulation time '+sample.time.toFixed(3)+' seconds';const previous=frames[Math.max(0,index-1)],gap=index?sample.time-previous.time:frames.length>1?frames[1].time-sample.time:0;meta.textContent='Frame '+(index+1)+' / '+frames.length+' · route time '+sample.time.toFixed(3)+' s · world time '+sample.worldTime.toFixed(3)+' s · '+sample.width+' × '+sample.height+' · retained sample interval '+gap.toFixed(6)+' s'+(gap>0?' ('+(1/gap).toFixed(3)+' samples/s; not measured FPS)':'');}
function schedule(){if(!playing)return;const frames=data.cases[selected]?.frames||[];if(index>=frames.length-1){stop();return;}const gap=frames[index+1].time-frames[index].time;timer=setTimeout(()=>{index++;show();schedule();},Math.max(8,gap*1000/Number(speed.value)));}
sequence.addEventListener('change',()=>{stop();selected=Number(sequence.value);index=0;show();});seek.addEventListener('input',()=>{stop();index=Number(seek.value);show();});
document.getElementById('previous').addEventListener('click',()=>{stop();index--;show();});document.getElementById('next').addEventListener('click',()=>{stop();index++;show();});
play.addEventListener('click',()=>{if(playing){stop();return;}const frames=data.cases[selected]?.frames||[];if(frames.length<2)return;if(index>=frames.length-1)index=0;playing=true;play.textContent='Pause';show();schedule();});speed.addEventListener('change',()=>{if(playing){clearTimeout(timer);schedule();}});show();
</script></body></html>`;
  fs.writeFileSync(path.join(outputDirectory, 'index.html'), html);
}

function sampleTimes(definition, stride = 1) {
  if (!Number.isFinite(definition.duration) || definition.duration <= 0 || definition.duration > 3600 ||
      !Number.isFinite(definition.sampleStep) || definition.sampleStep <= 0 || !Number.isFinite(stride)) {
    throw new RangeError('Invalid trajectory sample duration, step or stride.');
  }
  const count = Math.max(1, Math.round(definition.duration / definition.sampleStep));
  if (count > 100000) throw new RangeError('Trajectory exceeds the explicit 100,000 sample limit.');
  const times = [];
  for (let i = 0; i <= count; i += Math.max(1, stride)) times.push({ index: i, time: i * definition.duration / count });
  if (times[times.length - 1].index !== count) times.push({ index: count, time: definition.duration });
  return times;
}

async function captureNavigation(page, options = {}) {
  const fixture = options.fixture || defaultFixture;
  if (fixture.schema !== 'lineimation.browser-trajectories.v1') throw new Error('Unknown browser trajectory fixture.');
  const outputDirectory = path.resolve(options.outputDirectory || 'artifacts/navigation');
  const width = Math.max(64, Math.min(3840, Number(options.width || fixture.width)));
  const height = Math.max(64, Math.min(2160, Number(options.height || fixture.height)));
  if (!Number.isFinite(width) || !Number.isFinite(height)) throw new RangeError('Invalid capture dimensions.');
  const quality = options.quality || fixture.quality;
  const stride = options.quick ? 10 : 1;
  fs.mkdirSync(outputDirectory, { recursive: true });
  const errors = [];
  const onPageError = error => errors.push(String(error));
  page.on('pageerror', onPageError);
  let sourceCommit = null;
  let dirtyTrackedFiles = null;
  const repository = path.resolve(__dirname, '..');
  try {
    sourceCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repository, encoding: 'utf8' }).trim();
    dirtyTrackedFiles = execFileSync('git', ['diff', '--name-only', 'HEAD'], { cwd: repository, encoding: 'utf8' }).trim().split('\n').filter(Boolean);
  } catch {}
  const html = fs.readFileSync(path.join(repository, 'index.html'), 'utf8');
  const runtimePaths = new Set(['index.html', 'style.css', ...Array.from(html.matchAll(/<script[^>]+src=["']([^"']+)/g), match => match[1])]);
  const runtimeSourceHashes = {};
  for (const relative of runtimePaths) {
    const absolute = path.resolve(repository, relative);
    if (!absolute.startsWith(repository + path.sep)) throw new Error('Runtime source lies outside the repository: ' + relative);
    runtimeSourceHashes[relative] = crypto.createHash('sha256').update(fs.readFileSync(absolute)).digest('hex');
  }
  const report = { schema: fixture.schema, sourceCommit, dirtyTrackedFiles, runtimeSourceHashes,
    width, height, quality, sampleStride: stride,
    evidenceKind: 'Actual WebGL canvas renders at deterministic simulation times; not a real-time FPS benchmark.',
    description: fixture.description, cases: [], browserErrors: errors };
  let original = null;
  try {
    await page.waitForFunction(() => {
      const fatal = document.getElementById('fatal');
      return Boolean(window.LineimationTest || (fatal && !fatal.classList.contains('hidden') && fatal.textContent.trim()));
    }, undefined, { timeout: 60000 });
    const startup = await page.evaluate(() => ({
      ready: Boolean(window.LineimationTest), fatal: document.getElementById('fatal')?.textContent || '',
      userAgent: navigator.userAgent
    }));
    if (!startup.ready) { report.startup = startup; throw new Error('Browser startup failed: ' + startup.fatal); }
    original = await page.evaluate(() => window.LineimationTest.snapshot());
    report.device = await page.evaluate(() => {
      const gl = document.getElementById('canvas').getContext('webgl2');
      if (!gl) throw new Error('WebGL2 unavailable in capture browser.');
      const debug = gl.getExtension('WEBGL_debug_renderer_info');
      const precision = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
      return { userAgent: navigator.userAgent, version: gl.getParameter(gl.VERSION),
        shadingLanguage: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
        vendor: debug ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
        renderer: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        highp: { precision: precision.precision, rangeMin: precision.rangeMin, rangeMax: precision.rangeMax } };
    });
    for (const definition of fixture.cases) {
      if (options.caseIds && !options.caseIds.includes(definition.id)) continue;
      if (!/^[a-z0-9-]+$/.test(definition.id)) throw new Error('Unsafe fixture identifier.');
      const directory = path.join(outputDirectory, definition.id);
      fs.mkdirSync(directory, { recursive: true });
      const profile = await page.evaluate(({ definition, quality }) => {
        const api = window.LineimationTest;
        api.applyPreset(definition.preset);
        if (definition.family !== undefined) api.state.fractalMode = definition.family;
        if (definition.cameraMode !== undefined) api.state.cameraMode = definition.cameraMode;
        for (const [key, value] of Object.entries(definition.params || {})) api.setParameter(key, value);
        api.setQuality(quality);
        api.rig.reset(api.state); api.rig.setPaused(false); api.rig.setLocked(Boolean(definition.lockCamera));
        if (definition.expedition) api.rig.startExpedition(definition.expedition, { duration: definition.duration, intensity: 1 });
        window.__lineimationNavigationCapture = { previousColor: null, previousMask: null, lastTime: 0,
          initialPose: api.rig.pose(), period: Math.log2(Math.max(1.15, api.state.params.lacunarity)) };
        return api.snapshot();
      }, { definition, quality });
      fs.writeFileSync(path.join(directory, 'profile.json'), JSON.stringify(profile, null, 2));
      const caseStride = definition.forceDense ? 1 : stride;
      const entry = { id: definition.id, definition, sampleStride: caseStride, frames: [], status: 'running' };
      report.cases.push(entry);
      const times = sampleTimes(definition, caseStride);
      for (let order = 0; order < times.length; order += 1) {
        const sample = times[order];
        const save = order === 0 || order === times.length - 1 || sample.index % definition.saveEvery === 0;
        const frame = await page.evaluate(async ({ definition, sample, width, height, save }) => {
          const api = window.LineimationTest, capture = window.__lineimationNavigationCapture;
          if (!definition.scaleSeam) api.rig.advance(sample.time - capture.lastTime);
          capture.lastTime = sample.time;
          const pose = api.rig.pose();
          let worldTime = api.rig.simTime;
          if (definition.scaleSeam) {
            const amount = (sample.time / definition.duration * 2 - 1) * definition.scaleSeam.fractionalSpan;
            pose.x = capture.initialPose.x; pose.y = capture.initialPose.y;
            pose.logZoom = capture.period * (1 + amount);
            worldTime = definition.scaleSeam.worldTime;
          }
          const started = performance.now();
          await api.draw({ time: worldTime, pose, width, height, debug: 0, finish: true });
          const submitAndFinishCallMs = performance.now() - started;
          const canvas = document.getElementById('canvas'), gl = canvas.getContext('webgl2');
          if (gl.isContextLost()) throw new Error('Context lost during navigation capture.');
          const pixels = new Uint8Array(canvas.width * canvas.height * 4);
          gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          const completedReadbackMs = performance.now() - started;
          const previous = capture.previousColor, count = pixels.length / 4;
          let difference = 0, changed = 0, maximum = 0, luma = 0;
          for (let i = 0; i < pixels.length; i += 4) {
            luma += pixels[i] * 0.2126 + pixels[i + 1] * 0.7152 + pixels[i + 2] * 0.0722;
            if (previous && previous.length === pixels.length) {
              const dr = Math.abs(pixels[i] - previous[i]), dg = Math.abs(pixels[i + 1] - previous[i + 1]), db = Math.abs(pixels[i + 2] - previous[i + 2]);
              difference += dr + dg + db; maximum = Math.max(maximum, dr, dg, db);
              if (dr || dg || db) changed += 1;
            }
          }
          capture.previousColor = pixels;
          const png = save ? canvas.toDataURL('image/png').split(',')[1] : null;
          let maskChangedPixels = null;
          if (definition.compareMask) {
            await api.draw({ time: worldTime, pose, width, height, debug: 1, finish: true });
            const mask = new Uint8Array(pixels.length);
            gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, mask);
            if (capture.previousMask) {
              maskChangedPixels = 0;
              for (let i = 0; i < mask.length; i += 4) if (mask[i] !== capture.previousMask[i]) maskChangedPixels += 1;
            }
            capture.previousMask = mask;
          }
          const glErrors = [];
          for (let i = 0; i < 16; i += 1) { const error = gl.getError(); if (error === gl.NO_ERROR) break; glErrors.push(error); }
          return { index: sample.index, time: sample.time, worldTime, pose, width: canvas.width, height: canvas.height,
            submitAndFinishCallMs, completedReadbackMs, meanEncodedLuminance: luma / (count * 255),
            colorDifference: previous ? { meanAbsolute: difference / (count * 3 * 255), maximumChannel: maximum / 255,
              changedPixelFraction: changed / count } : null,
            maskChangedPixels, glErrors, png };
        }, { definition, sample, width, height, save });
        if (frame.png) {
          const name = 'frame-' + String(sample.index).padStart(5, '0') + '.png';
          const bytes = Buffer.from(frame.png, 'base64');
          fs.writeFileSync(path.join(directory, name), bytes);
          frame.image = definition.id + '/' + name;
          frame.pngSha256 = crypto.createHash('sha256').update(bytes).digest('hex');
          delete frame.png;
        } else delete frame.png;
        entry.frames.push(frame);
        if (frame.glErrors.length) throw new Error(definition.id + ': WebGL errors ' + frame.glErrors.join(', '));
        if (definition.expectFixedMask && frame.maskChangedPixels !== null && frame.maskChangedPixels !== 0) {
          throw new Error(definition.id + ': locked silhouette changed at ' + sample.time + 's (' + frame.maskChangedPixels + ' pixels).');
        }
      }
      if (definition.expectGeometryEvolution) {
        entry.geometryEvolutionObserved = entry.frames.some(frame => frame.colorDifference?.changedPixelFraction > 0);
        if (!entry.geometryEvolutionObserved) throw new Error(definition.id + ': interior remained static while its geometry clock should evolve.');
      }
      entry.status = 'captured';
      entry.finalProfile = await page.evaluate(() => window.LineimationTest.snapshot());
      fs.writeFileSync(path.join(directory, 'sequence.json'), JSON.stringify(entry, null, 2));
      if (options.onProgress) options.onProgress({ id: definition.id, renderedFrames: entry.frames.length,
        savedImages: entry.frames.filter(frame => frame.image).length });
    }
    report.status = errors.length ? 'browser-errors' : 'captured';
    if (errors.length) throw new Error('Browser reported errors: ' + errors.join('; '));
  } catch (error) {
    report.status = 'failed'; report.failure = String(error); throw error;
  } finally {
    fs.writeFileSync(path.join(outputDirectory, 'navigation-report.json'), JSON.stringify(report, null, 2));
    writeSequenceViewer(outputDirectory, report);
    if (original) await page.evaluate(payload => {
      delete window.__lineimationNavigationCapture; window.LineimationTest.restore(payload);
    }, original).catch(() => {});
    page.off('pageerror', onPageError);
  }
  return report;
}

module.exports = { sampleTimes, captureNavigation, writeSequenceViewer };

if (require.main === module) {
  (async () => {
    const { chromium } = require('playwright');
    const browser = await chromium.launch({ headless: true,
      executablePath: process.env.LINEIMATION_CHROMIUM_PATH || undefined,
      args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
    try {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      await page.route('**/*', route => /^(file:|data:|blob:)/.test(route.request().url()) ? route.continue() : route.abort());
      await page.goto(pathToFileURL(path.join(__dirname, '..', 'index.html')).href + '?test=1');
      const report = await captureNavigation(page, { outputDirectory: process.argv[2],
        width: process.env.LINEIMATION_CAPTURE_WIDTH, height: process.env.LINEIMATION_CAPTURE_HEIGHT,
        quick: process.env.LINEIMATION_CAPTURE_QUICK === '1', onProgress: result => process.stdout.write(JSON.stringify(result) + '\n') });
      process.stdout.write(JSON.stringify({ status: report.status, cases: report.cases.length }) + '\n');
    } finally { await browser.close(); }
  })().catch(error => { process.stderr.write(String(error) + '\n'); process.exitCode = 1; });
}
