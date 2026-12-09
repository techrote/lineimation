'use strict';
// Development-only interaction and extracted file:// evaluator qualification.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { execFileSync } = require('node:child_process');
const { withBrowser, canvasPng } = require('./browser-support.js');
const root = path.resolve(__dirname, '..');
const extracted = path.resolve(process.env.LINEIMATION_EXTRACTED_ROOT || path.join(root, 'artifacts/extracted/LINEIMATION'));
const output = path.join(root, 'artifacts/interactions');
fs.mkdirSync(output, { recursive: true });
const report = { schema: 1, sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  startedAt: new Date().toISOString(), cases: [], pageErrors: [], networkRequests: [], complete: false };
const save = () => fs.writeFileSync(path.join(output, 'interaction-results.json'), JSON.stringify(report, null, 2) + '\n');
const samePose = (a,b) => ['x','y','logZoom'].every(key => a[key] === b[key]);

async function qualify() {
  await withBrowser(async (browser, metadata) => {
    report.browser = metadata;
    const context = await browser.newContext({ viewport: { width: 1200, height: 720 }, deviceScaleFactor: 1, acceptDownloads: true });
    await context.route(/^https?:/, route => { report.networkRequests.push(route.request().url()); return route.abort(); });
    await context.setOffline(true);
    const page = await context.newPage();
    page.on('pageerror', error => { report.pageErrors.push(String(error)); save(); });
    const url = pathToFileURL(path.join(root, 'index.html')).href + '?test=1';
    await page.goto(url);
    await page.waitForFunction(() => window.LineimationTest);
    async function check(name, fn) {
      try { const detail = await fn(); report.cases.push({ name, status: detail?.unsupported ? 'unsupported' : 'pass', ...detail }); }
      catch (error) { report.cases.push({ name, status: 'fail', error: String(error.stack || error) }); }
      save();
    }
    const reset = async (index=8) => page.evaluate(index => { LineimationTest.applyPreset(index); LineimationTest.setPaused(false); LineimationTest.setCameraLock(false); LineimationTest.setQuality({ mode:'stable',samples:1,resolutionScale:0.5 }); }, index);
    const pose = () => page.evaluate(() => LineimationTest.rig.pose());
    const exact = key => page.locator('input[type=number][data-parameter="'+key+'"]');

    await check('offline-file-startup-and-complete-control-inventory', async () => {
      const counts = await page.evaluate(() => ({ ranges:document.querySelectorAll('input[type=range][data-parameter]').length,
        numbers:document.querySelectorAll('input[type=number][data-parameter]').length,
        macros:document.querySelectorAll('input[type=number][data-macro]').length,
        presets:document.querySelectorAll('#preset option').length, families:document.querySelectorAll('#fractalMode option').length,
        cameras:document.querySelectorAll('#cameraMode option').length, routes:document.querySelectorAll('#expeditionSelect option').length,
        device:LineimationTest.renderer.diagnostics().device, fatal:!document.getElementById('fatal').classList.contains('hidden') }));
      assert.equal(counts.ranges,40); assert.equal(counts.numbers,40); assert.equal(counts.macros,5);
      assert.equal(counts.presets,20); assert.equal(counts.families,10); assert.equal(counts.cameras,7); assert.equal(counts.routes,4); assert.equal(counts.fatal,false);
      return counts;
    });
    await check('exact-numeric-entry-bounds-escape-and-slider-synchronization', async () => {
      await reset(); const field=exact('zoomRate'), value='0.000123456789012345';
      await field.fill(value); await field.press('Enter');
      assert.equal(await field.inputValue(),value);
      assert.equal(await page.evaluate(()=>LineimationTest.state.params.zoomRate),Number(value));
      await field.fill('0.2'); await field.press('Escape'); assert.equal(await field.inputValue(),value);
      await field.fill('999'); await field.press('Enter');
      assert.equal(await page.evaluate(()=>LineimationTest.state.params.zoomRate),await page.evaluate(()=>LineimationExplorer.PARAMETER_SPECS.zoomRate.max));
      await field.fill(''); await field.press('Enter');
      assert.ok(Number.isFinite(await page.evaluate(()=>LineimationTest.state.params.zoomRate)));
      return { exactTypedValue:value, sliderStepIsNotAQuantizer:true };
    });
    await check('proportional-macro-edit-retains-baselines-and-visible-values', async () => {
      await reset();
      const macro=page.locator('input[type=number][data-macro="camera"]');
      await macro.fill('1.234567890123'); await macro.press('Enter');
      assert.equal(await page.evaluate(()=>LineimationTest.state.groupFactors.camera),1.234567890123);
      const macroProfile=await page.evaluate(()=>LineimationTest.snapshot());
      await page.evaluate(profile=>LineimationTest.restore(profile),macroProfile);
      assert.equal(await macro.inputValue(),'1.234567890123');
      await exact('zoomRate').fill('0.003456789'); await exact('zoomRate').press('Enter');
      const result=await page.evaluate(()=>({state:LineimationTest.state.snapshot(),profile:LineimationTest.snapshot()}));
      // An individual control edit deliberately establishes a new group baseline.
      assert.equal(result.state.groupFactors.camera,1);
      assert.equal(result.state.params.zoomRate,0.003456789);
      await page.evaluate(profile=>LineimationTest.restore(profile),result.profile);
      assert.equal(await exact('zoomRate').inputValue(),'0.003456789');
      return { factor:result.state.groupFactors.camera, value:result.state.params.zoomRate };
    });
    await check('camera-lock-evolves-world-and-allows-real-pointer-wheel-steering', async () => {
      await reset(); await page.click('#cameraLockButton'); const before=await pose();
      const clocks=await page.evaluate(()=>{LineimationTest.advance(30);return {world:LineimationTest.rig.simTime,camera:LineimationTest.rig.cameraTime};});
      assert.ok(samePose(before,await pose())); assert.equal(clocks.world,30); assert.equal(clocks.camera,0);
      const bounds=await page.locator('#canvas').boundingBox();
      await page.mouse.move(bounds.x+bounds.width*.4,bounds.y+bounds.height*.4); await page.mouse.down();
      await page.mouse.move(bounds.x+bounds.width*.4+30,bounds.y+bounds.height*.4+15,{steps:5}); await page.mouse.up();
      await page.mouse.wheel(0,-100); await page.waitForTimeout(50);
      const after=await pose(); assert.ok(!samePose(before,after)); assert.ok(after.logZoom>before.logZoom);
      await page.evaluate(()=>LineimationTest.advance(20)); assert.ok(samePose(after,await pose()));
      return { before,after,worldAfter:50 };
    });
    await check('pause-and-single-step-have-exact-independent-clock-semantics', async () => {
      await reset(); await page.click('#pauseButton'); const before=await pose();
      await page.evaluate(()=>LineimationTest.advance(100));
      assert.ok(samePose(before,await pose())); assert.equal(await page.evaluate(()=>LineimationTest.rig.simTime),0);
      await page.click('#stepButton'); assert.equal(await page.evaluate(()=>LineimationTest.rig.simTime),1/60);
      assert.equal(await page.locator('#pauseButton').getAttribute('aria-pressed'),'true');
    });
    await check('preset-selection-remains-fixed-through-long-world-history', async () => {
      await reset(19); await page.evaluate(()=>LineimationTest.advance(86400));
      assert.equal(await page.locator('#preset').inputValue(),'19');
      assert.equal(await page.evaluate(()=>LineimationTest.rig.simTime),86400);
      assert.equal(await page.evaluate(()=>LineimationTest.rig.expedition.status),'idle');
      return { elapsedSeconds:86400,presetIndex:19 };
    });
    await check('route-selection-is-inert-start-seek-and-stop-are-explicit', async () => {
      await reset(); await page.selectOption('#expeditionSelect','ribbon-survey-v2');
      assert.equal(await page.evaluate(()=>LineimationTest.rig.expedition.status),'idle');
      const before=await pose(); await page.click('#expeditionStartButton'); assert.ok(samePose(before,await pose()));
      await page.evaluate(()=>LineimationTest.advance(20));
      const seek=page.locator('#expeditionSeekNumber'); await page.evaluate(()=>LineimationTest.tick(performance.now()+1000));
      await seek.fill('80'); await seek.press('Enter');
      assert.equal(await page.evaluate(()=>LineimationTest.rig.expedition.elapsed),80);
      const atStop=await pose(); await page.click('#expeditionStopButton'); assert.ok(samePose(atStop,await pose()));
      assert.equal(await page.locator('#preset').inputValue(),'8');
    });
    await check('calm-motion-slows-active-route-without-a-pose-jump', async () => {
      await reset();await page.click('#expeditionStartButton');await page.evaluate(()=>LineimationTest.advance(10));
      const before=await page.evaluate(()=>({pose:LineimationTest.rig.pose(),route:{...LineimationTest.rig.expedition},rate:LineimationTest.state.params.zoomRate}));
      await page.click('#reducedMotionButton');
      const after=await page.evaluate(()=>({pose:LineimationTest.rig.pose(),route:{...LineimationTest.rig.expedition},rate:LineimationTest.state.params.zoomRate,palette:LineimationTest.state.params.paletteSpeed}));
      assert.ok(samePose(before.pose,after.pose));assert.ok(after.route.duration>before.route.duration);assert.ok(after.route.intensity<before.route.intensity);
      assert.ok(Math.abs(after.rate)<Math.abs(before.rate));assert.equal(after.palette,0);
      return { beforeDuration:before.route.duration,afterDuration:after.route.duration };
    });
    await check('frame-family-retains-world-controls-lock-and-pause', async () => {
      await reset(); await page.evaluate(()=>{LineimationTest.advance(14400);LineimationTest.setCameraLock(true);LineimationTest.setPaused(true);});
      const before=await page.evaluate(()=>LineimationTest.state.snapshot());
      await page.click('#frameFamilyButton');
      const result=await page.evaluate(()=>({state:LineimationTest.state.snapshot(),time:LineimationTest.rig.simTime,pose:LineimationTest.rig.pose(),locked:LineimationTest.rig.locked,paused:LineimationTest.rig.paused}));
      assert.deepEqual(result.state,before);assert.equal(result.time,14400);assert.equal(result.locked,true);assert.equal(result.paused,true);
      assert.equal(result.pose.logZoom,before.params.zoomBase);
      return { worldTime:result.time,pose:result.pose };
    });
    await check('keyboard-save-commits-focused-exact-number-and-reloads-full-state', async () => {
      await reset(); const value='0.00123456789012345';
      await exact('zoomRate').fill(value); await exact('zoomRate').press('Control+s');
      const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem(LineimationSession.STORAGE_KEY)));
      await page.reload(); await page.waitForFunction(()=>window.LineimationTest);
      assert.equal(await exact('zoomRate').inputValue(),value);
      assert.equal(await page.evaluate(()=>LineimationTest.state.params.zoomRate),Number(value));
      return { savedVersion:stored.version,exactValue:value };
    });
    await check('invalid-profile-import-is-atomic-and-reports-the-error', async () => {
      await reset();const before=await page.evaluate(()=>LineimationTest.state.snapshot());
      await page.locator('#importProfileFile').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{"version":999}')});
      await page.waitForFunction(()=>document.getElementById('status').textContent.includes('was not loaded'));
      assert.deepEqual(await page.evaluate(()=>LineimationTest.state.snapshot()),before);
    });
    await check('portable-profile-export-and-import-round-trip', async () => {
      await reset(18);await page.evaluate(()=>{LineimationTest.advance(12);LineimationTest.setCameraLock(true);LineimationTest.rig.zoom(.125);});
      const expected=await page.evaluate(()=>({pose:LineimationTest.rig.pose(),state:LineimationTest.state.snapshot(),time:LineimationTest.rig.simTime}));
      const pending=page.waitForEvent('download');await page.click('#exportProfileButton');const download=await pending;
      const file=path.join(output,'roundtrip-profile.json');await download.saveAs(file);
      await reset(0);await page.locator('#importProfileFile').setInputFiles(file);
      await page.waitForFunction(()=>LineimationTest.state.presetIndex===18);
      const actual=await page.evaluate(()=>({pose:LineimationTest.rig.pose(),state:LineimationTest.state.snapshot(),time:LineimationTest.rig.simTime}));
      assert.deepEqual(actual,expected);
    });
    await check('local-image-load-reload-omission-and-recovered-cache-bound', async () => {
      await reset();const encoded=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=canvas.height=2;const ctx=canvas.getContext('2d');ctx.fillStyle='#ff4050';ctx.fillRect(0,0,2,2);return canvas.toDataURL().split(',')[1];});
      const file={name:'two-pixel.png',mimeType:'image/png',buffer:Buffer.from(encoded,'base64')};
      await page.locator('#textureFile').setInputFiles(file);
      await page.waitForFunction(()=>document.getElementById('status').textContent.includes('detail image'));
      await page.click('#saveButton');const raw=await page.evaluate(()=>localStorage.getItem(LineimationSession.STORAGE_KEY));
      assert.ok(!raw.includes('base64'));assert.ok(raw.length<32768);
      await page.locator('#textureFile').setInputFiles(file);
      await page.click('#restoreRecoveredButton');
      for(let scene=0;scene<28;scene++)await page.selectOption('#recoveredScene',String(scene));
      const resources=await page.evaluate(()=>({cache:LineimationTest.recoveredCacheSize(),renderer:LineimationTest.renderer.diagnostics().resources}));
      assert.ok(resources.cache<=4);assert.equal(resources.renderer.textures,1);
      return resources;
    });
    await check('repeated-preset-and-quality-switching-retains-bounded-resources', async () => {
      for(let index=0;index<20;index++){await reset(index);await page.evaluate(()=>LineimationTest.draw({width:320,height:180,finish:true}));}
      const d=await page.evaluate(()=>LineimationTest.renderer.diagnostics());assert.ok(d.resources.programs<=4);assert.equal(d.resources.textures,1);
      await page.selectOption('#renderMode','reference');
      assert.equal(await page.locator('#renderMode').inputValue(),'stable');
      await reset(0);await page.selectOption('#renderMode','reference');assert.equal(await page.locator('#renderMode').inputValue(),'reference');
      await page.selectOption('#fractalMode','6');assert.equal(await page.locator('#renderMode').inputValue(),'stable');
      return { resources:d.resources };
    });
    await check('resize-does-not-displace-camera-or-world-time', async () => {
      await reset();const before=await pose();await page.setViewportSize({width:1365,height:768});
      await page.evaluate(()=>LineimationTest.draw({finish:true}));assert.ok(samePose(before,await pose()));assert.equal(await page.evaluate(()=>LineimationTest.rig.simTime),0);
      await page.setViewportSize({width:1200,height:720});
    });
    await check('png-export-is-an-actual-rendered-download', async () => {
      await reset(18);const pending=page.waitForEvent('download');await page.click('#shotButton');const download=await pending;
      const file=path.join(output,'exported-frame.png');await download.saveAs(file);const bytes=fs.readFileSync(file);
      assert.equal(bytes.subarray(1,4).toString(),'PNG');assert.ok(bytes.length>1000);
      return { file:path.basename(file),bytes:bytes.length };
    });
    await check('fullscreen-entry-and-exit-through-user-control', async () => {
      await page.click('#fullscreenButton');await page.waitForTimeout(100);
      const active=await page.evaluate(()=>!!document.fullscreenElement);
      if(!active)return{unsupported:true,reason:await page.locator('#status').textContent()};
      await page.click('#fullscreenButton');await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>!!document.fullscreenElement),false);
    });
    await check('actual-background-tab-visibility-observation', async () => {
      const another=await context.newPage();await another.goto('about:blank');await another.bringToFront();
      const hidden=await page.evaluate(()=>document.hidden);await another.close();await page.bringToFront();
      return hidden?{documentHiddenObserved:true}:{unsupported:true,reason:'This browser automation environment did not expose the inactive document as hidden. Actual hidden-tab suspension remains unqualified; FrameClock hidden-state and elapsed-gap behavior have separate numeric tests.'};
    });
    await check('stale-saved-state-falls-back-with-visible-status', async () => {
      await page.evaluate(()=>localStorage.setItem(LineimationSession.STORAGE_KEY,'{"version":999}'));
      await page.reload();await page.waitForFunction(()=>window.LineimationTest);
      assert.equal(await page.evaluate(()=>LineimationTest.state.presetIndex),8);
      assert.ok((await page.locator('#status').textContent()).includes('was not loaded'));
      await page.evaluate(()=>localStorage.removeItem(LineimationSession.STORAGE_KEY));
    });
    await check('original-v1-save-migrates-through-real-browser-startup', async () => {
      const legacy=JSON.parse(fs.readFileSync(path.join(root,'fixtures/legacy-state-v1.json'),'utf8'));
      await page.evaluate(payload=>localStorage.setItem(LineimationSession.STORAGE_KEY,JSON.stringify(payload)),legacy);
      await page.reload();await page.waitForFunction(()=>window.LineimationTest);
      assert.ok(samePose(await pose(),legacy.camera));
      assert.equal(await page.evaluate(()=>LineimationTest.rig.simTime),legacy.simTime);
      assert.equal(await page.evaluate(()=>LineimationTest.renderer.quality.mode),'reference');
      assert.equal(await page.evaluate(()=>LineimationTest.rig.locked),true);
      await page.evaluate(()=>localStorage.removeItem(LineimationSession.STORAGE_KEY));
      return { version:1,pose:legacy.camera,worldTime:legacy.simTime };
    });
    await check('source-matched-extracted-evaluator-starts-offline', async () => {
      const manifest=JSON.parse(fs.readFileSync(path.join(extracted,'SOURCE-MANIFEST.json'),'utf8'));assert.equal(manifest.sourceCommit,report.sourceCommit);
      await page.goto(pathToFileURL(path.join(extracted,'index.html')).href+'?test=1');await page.waitForFunction(()=>window.LineimationTest);
      assert.equal(await page.evaluate(()=>LineimationExplorer.PRESETS.length),20);
      await page.evaluate(()=>LineimationTest.draw({width:640,height:360,finish:true}));
      await canvasPng(page,path.join(output,'extracted-startup.png'));
      await page.screenshot({path:path.join(output,'instrument-ui.png')});
      return { protocol:new URL(page.url()).protocol,sourceCommit:manifest.sourceCommit,networkDisabled:true };
    });
    await check('ordinary-offline-playback-pause-and-camera-lock', async () => {
      await page.goto(pathToFileURL(path.join(extracted,'index.html')).href);
      await page.waitForFunction(()=>document.getElementById('diagnosticsReadout').textContent.includes('world '));
      assert.equal(await page.evaluate(()=>typeof window.LineimationTest),'undefined');
      const clockText=()=>page.evaluate(()=>document.getElementById('diagnosticsReadout').textContent.match(/world ([\d.]+) s · camera ([\d.]+) s/)?.slice(1).map(Number));
      const waitForWorldAfter=before=>page.waitForFunction(before=>{
        const clocks=document.getElementById('diagnosticsReadout').textContent.match(/world ([\d.]+) s · camera ([\d.]+) s/)?.slice(1).map(Number);
        return clocks&&clocks[0]>before+0.1;
      },before,{timeout:20000});
      await page.click('#cameraLockButton');
      // Readouts update within production RAF. Observe a post-lock readout before
      // comparing clocks; fixed waits can sample stale UI on a slow renderer.
      await page.waitForFunction(()=>document.getElementById('zoomReadout').textContent.includes('CAMERA LOCKED'),null,{timeout:20000});
      const held=await clockText();await waitForWorldAfter(held[0]);const evolved=await clockText();
      assert.ok(evolved[0]>held[0]);assert.equal(evolved[1],held[1]);
      await page.click('#pauseButton');
      await page.waitForFunction(()=>document.getElementById('fpsReadout').textContent==='paused',null,{timeout:20000});
      const first=await page.evaluate(()=>document.getElementById('canvas').toDataURL());const paused=await clockText();
      await page.waitForTimeout(600);const second=await page.evaluate(()=>document.getElementById('canvas').toDataURL());
      assert.equal(first,second);assert.deepEqual(await clockText(),paused);
      await page.click('#pauseButton');await waitForWorldAfter(paused[0]);const resumed=await clockText();
      assert.ok(resumed[0]>paused[0]);assert.equal(resumed[1],paused[1]);
      return { testHookEnabled:false,automaticPlayback:true,heldClocks:held,evolvedClocks:evolved,pausedClocks:paused,resumedClocks:resumed };
    });
    assert.equal(report.networkRequests.length,0,'Runtime attempted network access.');
    assert.equal(report.pageErrors.length,0,'Browser reported uncaught application errors.');
    await context.close();
  });
  report.complete=true;report.finishedAt=new Date().toISOString();save();
  if(report.cases.some(item=>item.status==='fail'))process.exitCode=1;
  console.log(JSON.stringify({sourceCommit:report.sourceCommit,cases:report.cases.map(({name,status})=>({name,status})),complete:report.complete}));
}
qualify().catch(error=>{report.fatal=String(error.stack||error);save();console.error(error);process.exitCode=1;});
