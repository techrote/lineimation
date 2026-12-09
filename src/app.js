(function () {
  'use strict';

  const Explorer = window.LineimationExplorer;
  const Geometry = window.LineimationGeometry;
  const Navigation = window.LineimationNavigation;
  const Rendering = window.LineimationRenderer;
  const Session = window.LineimationSession;
  const Recovered = window.LineimationCore;
  const canvas = document.getElementById('canvas');
  const fatal = document.getElementById('fatal');
  const STORAGE_KEY = Session.STORAGE_KEY;
  const testMode = new URLSearchParams(location.search).get('test') === '1';
  const DEFAULT_PRESET = 8;
  const clock = new Navigation.FrameClock();
  const playbackDraw = Object.freeze({ diagnostics: false });
  let state = new Explorer.ExplorerState(DEFAULT_PRESET);
  let rig = new Navigation.CameraRig(state);
  let authoring = { id: Navigation.EXPEDITIONS[0].id, duration: 240, intensity: 1 };
  let renderer;
  let dirty = true;
  let renderFailed = false;
  let hiddenUi = false;
  let customTexture = false;
  let calmMotion = false;
  let textureRequest = 0;
  let dragging = null;
  let uiTimestamp = -Infinity;
  let lastStatus = '';
  const pose = {};
  const parameterBindings = new Map();
  const macroBindings = new Map();
  const recoveredCache = new Map();
  const els = {};
  for (const id of ['preset','fractalMode','cameraMode','recoveredScene','textureFile','restoreRecoveredButton',
    'groupMacros','expertControls','pauseButton','stepButton','cameraLockButton','saveButton','recenterButton',
    'resetButton','frameFamilyButton','shotButton','fullscreenButton','fpsReadout','zoomReadout','modeReadout','status',
    'familyInfo','presetDescription','silhouetteReadout','renderMode','materialMode','renderSamples','scaleRange',
    'scaleNumber','reducedMotionButton','diagnosticsReadout','exportProfileButton','importProfileFile',
    'expeditionSelect','expeditionStartButton','expeditionStopButton','expeditionDuration','expeditionStrength',
    'expeditionSeek','expeditionSeekNumber','expeditionReadout']) els[id] = document.getElementById(id);

  function status(message) { lastStatus = message; els.status.textContent = message; }
  function changed() { dirty = true; renderFailed = false; fatal.classList.add('hidden'); }
  function fail(error) {
    renderFailed = true;
    fatal.textContent = 'Renderer stopped:\n\n' + error.message + '\n\nChoose another renderer or family to retry. Your current controls remain available.';
    fatal.classList.remove('hidden');
    status(error.message);
  }
  try {
    renderer = new Rendering.Renderer(canvas, {
      onContextLost() {
        clock.reset(); dirty = true;
        fatal.textContent = 'WebGL context lost. Waiting to rebuild the current view…';
        fatal.classList.remove('hidden');
        status('WebGL context lost · camera and world clocks held');
      },
      onContextRestored() {
        clock.reset(); renderer.resetFrameClock(); changed();
        status('WebGL context restored · profile and detail texture retained');
      },
      onError: fail
    });
  } catch (error) {
    fatal.textContent = 'WebGL2 is required for LINEIMATION.\n\n' + error.message;
    fatal.classList.remove('hidden');
    status('WebGL2 unavailable');
    return;
  }

  function addOption(select, label, value) {
    const option = document.createElement('option');
    option.value = String(value); option.textContent = label; select.appendChild(option);
  }
  for (const [label, indices] of [
    ['Infinite Fractal Expedition', Explorer.PRESETS.map((_,i)=>i).filter(i=>i>=8)],
    ['Original explorer collection', Explorer.PRESETS.map((_,i)=>i).filter(i=>i<8)]
  ]) {
    const group = document.createElement('optgroup'); group.label = label;
    for (const i of indices) addOption(group, Explorer.PRESETS[i].name, i);
    els.preset.appendChild(group);
  }
  Explorer.FRACTAL_MODES.forEach((label,i)=>addOption(els.fractalMode,label,i));
  Explorer.CAMERA_MODES.forEach((label,i)=>addOption(els.cameraMode,label,i));
  Recovered.RECOVERED_SCENES.forEach((scene,i)=>addOption(els.recoveredScene,scene.name,i));
  Navigation.EXPEDITIONS.forEach(route=>addOption(els.expeditionSelect,route.name,route.id));

  function recoveredPixels(sceneId) {
    if (recoveredCache.has(sceneId)) return recoveredCache.get(sceneId);
    const engine = new Recovered.LineimationEngine(256,144,{ringFrames:20,sceneId});
    engine.setSource(Recovered.makeTestPattern(256,144));
    const pixels = new Uint8Array(engine.sceneSource || engine.current);
    recoveredCache.set(sceneId,pixels);
    while (recoveredCache.size>4) recoveredCache.delete(recoveredCache.keys().next().value);
    return pixels;
  }
  function buildRecoveredTexture(sceneId) {
    textureRequest++;
    renderer.uploadPixels(256,144,recoveredPixels(sceneId));
    customTexture = false; changed();
  }
  function uploadImage(file) {
    if (!file) return;
    if (file.size>32*1024*1024) { status('Detail image exceeds the 32 MiB file limit.'); return; }
    const request = ++textureRequest, url = URL.createObjectURL(file), image = new Image();
    image.onload = () => {
      try {
        if (request!==textureRequest) return;
        renderer.uploadImage(image); customTexture = true; changed();
        status('detail image · ' + file.name);
      } catch (error) { status('Image was not loaded · ' + error.message); }
      finally { URL.revokeObjectURL(url); }
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      if (request===textureRequest) status('The selected image could not be decoded.');
    };
    image.src = url;
  }

  function formatParameter(key,value) {
    const spec = Explorer.PARAMETER_SPECS[key];
    // Preserve typed precision even when it is finer than the slider's step.
    return spec.integer ? String(Math.round(value)) : String(value);
  }
  function setNumberAttributes(input,spec,label) {
    input.type = 'number'; input.className = 'numeric-input';
    input.min = String(spec.min); input.max = String(spec.max); input.step = String(spec.step);
    input.setAttribute('aria-label',label);
  }
  function syncParameterGroup(group) {
    for (const [key,binding] of parameterBindings) {
      if (binding.group!==group) continue;
      binding.range.value = String(state.params[key]);
      binding.number.value = formatParameter(key,state.params[key]);
    }
  }
  function syncAllParameters() { for (const group of Object.keys(Explorer.GROUP_SPECS)) syncParameterGroup(group); }
  function syncMacros() {
    for (const [group,binding] of macroBindings) {
      binding.range.value = String(state.groupFactors[group]);
      binding.number.value = String(state.groupFactors[group]);
    }
  }
  function enterCommits(input,commit,restore) {
    // Escape cancels before blur; blur never commits a half-edited cancelled value.
    input.addEventListener('blur',()=>{
      if (input.dataset.cancelled==='1') { delete input.dataset.cancelled; restore(); }
      else commit(input.value);
    });
    input.addEventListener('keydown',event=>{
      if (event.key==='Enter') { event.preventDefault(); input.blur(); }
      else if (event.key==='Escape') {
        event.preventDefault(); input.dataset.cancelled='1'; restore(); input.blur();
      }
    });
  }
  function numeric(raw,fallback) {
    if (String(raw).trim()==='') return fallback;
    const value = Number(raw); return Number.isFinite(value) ? value : fallback;
  }
  function commitParameter(key,raw) {
    const group = Explorer.PARAMETER_SPECS[key].group;
    state.setParameter(key,numeric(raw,state.params[key]),true);
    if (group==='camera') rig.reconfigure(state);
    calmMotion = false; syncParameterGroup(group); syncMacros(); syncTransport(); changed();
  }
  function commitMacro(group,raw) {
    state.applyGroupMacro(group,numeric(raw,state.groupFactors[group]));
    if (group==='camera') rig.reconfigure(state);
    calmMotion = false; syncParameterGroup(group); syncMacros(); syncTransport(); changed();
  }
  function buildControls() {
    for (const [group,groupSpec] of Object.entries(Explorer.GROUP_SPECS)) {
      const row = document.createElement('label'); row.className='macro-row';
      const name = document.createElement('span'); name.textContent=groupSpec.label;
      const range=document.createElement('input'); range.type='range';
      range.min=groupSpec.min; range.max=groupSpec.max; range.step=groupSpec.step;
      range.dataset.macro=group; range.setAttribute('aria-label',groupSpec.label+' proportional macro');
      const number=document.createElement('input'); setNumberAttributes(number,groupSpec,groupSpec.label+' macro exact value');
      number.dataset.macro=group;
      range.addEventListener('input',()=>commitMacro(group,range.value));
      enterCommits(number,value=>commitMacro(group,value),syncMacros);
      range.addEventListener('dblclick',()=>commitMacro(group,1));
      number.addEventListener('dblclick',()=>commitMacro(group,1));
      row.append(name,range,number); els.groupMacros.appendChild(row);
      macroBindings.set(group,{range,number});
      const details=document.createElement('details'); details.className='parameter-group';
      details.open=group==='camera'||group==='evolution'||group==='geometry';
      const summary=document.createElement('summary'); summary.textContent=groupSpec.label+' parameters';
      const body=document.createElement('div'); body.className='parameter-body';
      for (const [key,spec] of Object.entries(Explorer.PARAMETER_SPECS)) {
        if (spec.group!==group) continue;
        const parameter=document.createElement('label'); parameter.className='parameter-row';
        const label=document.createElement('span'); label.textContent=spec.label; label.title=spec.label;
        const slider=document.createElement('input'); slider.type='range'; slider.min=spec.min;
        slider.max=spec.max; slider.step=spec.step; slider.dataset.parameter=key;
        slider.setAttribute('aria-label',spec.label);
        const exact=document.createElement('input'); setNumberAttributes(exact,spec,spec.label+' exact value');
        exact.dataset.parameter=key;
        slider.addEventListener('input',()=>commitParameter(key,slider.value));
        enterCommits(exact,value=>commitParameter(key,value),()=>syncParameterGroup(group));
        parameter.append(label,slider,exact); body.appendChild(parameter);
        parameterBindings.set(key,{range:slider,number:exact,group});
      }
      details.append(summary,body); els.expertControls.appendChild(details);
    }
  }
  function syncSelectors() {
    els.preset.value=String(state.presetIndex); els.fractalMode.value=String(state.fractalMode);
    els.cameraMode.value=String(state.cameraMode); els.recoveredScene.value=String(state.recoveredScene);
    els.familyInfo.textContent=Geometry.FAMILIES[state.fractalMode].scaleNotes+' Iteration cap: '+Geometry.FAMILIES[state.fractalMode].iterationCap+'.';
    if (els.presetDescription) els.presetDescription.textContent=Explorer.PRESETS[state.presetIndex].description || 'Original explorer configuration; remains selected until you choose another.';
  }
  function syncQuality() {
    const q=renderer.quality;
    els.renderMode.value=q.mode; els.materialMode.value=q.material; els.renderSamples.value=String(q.samples);
    els.materialMode.disabled=els.renderSamples.disabled=q.mode==='reference';
    els.scaleRange.value=String(q.resolutionScale); els.scaleNumber.value=String(q.resolutionScale);
  }
  function syncAuthoring() {
    if (![...els.expeditionSelect.options].some(option=>option.value===authoring.id)) addOption(els.expeditionSelect,'Legacy · '+Navigation.expeditionById(authoring.id).name,authoring.id);
    els.expeditionSelect.value=authoring.id; els.expeditionDuration.value=String(authoring.duration);
    els.expeditionStrength.value=String(authoring.intensity);
  }
  function syncTransport() {
    const cameraLocked=rig.locked;
    els.pauseButton.textContent=rig.paused?'RESUME':'PAUSE';
    els.pauseButton.setAttribute('aria-pressed',String(rig.paused));
    els.cameraLockButton.textContent=cameraLocked?'UNLOCK CAMERA':'LOCK CAMERA';
    els.cameraLockButton.classList.toggle('active',cameraLocked);
    els.cameraLockButton.setAttribute('aria-pressed',String(cameraLocked));
    els.reducedMotionButton.textContent=calmMotion?'CALM MOTION APPLIED':'APPLY CALM MOTION';
    els.reducedMotionButton.setAttribute('aria-pressed',String(calmMotion));
  }
  function syncAll() { syncSelectors(); syncMacros(); syncAllParameters(); syncQuality(); syncAuthoring(); syncTransport(); }

  function applyPreset(index) {
    const preset=state.applyPreset(index); rig.reset(state);
    authoring={id:preset.expeditionId||Navigation.EXPEDITIONS[0].id,duration:240,intensity:1};
    authoring.duration=Navigation.expeditionById(authoring.id).duration;
    calmMotion=false;
    if (state.fractalMode>=6&&renderer.quality.mode==='reference') renderer.setQuality({mode:'stable'});
    buildRecoveredTexture(state.recoveredScene); clock.reset(); renderer.resetFrameClock();
    syncAll(); changed(); status(preset.name);
  }
  function frameFamily() {
    rig=new Navigation.CameraRig(state,{simTime:rig.simTime,cameraTime:0,paused:rig.paused,locked:rig.locked,
      pose:{x:state.params.centerX,y:state.params.centerY,logZoom:state.params.zoomBase}});
    clock.reset(); renderer.resetFrameClock(); syncTransport(); changed();
    status('family framed · geometry and world time retained · route stopped');
  }
  function setQuality(update) {
    const quality=Rendering.normalizeQuality({...renderer.quality,...update});
    if (quality.mode==='reference'&&state.fractalMode>=6) {
      syncQuality();
      throw new RangeError('Reference supports the six original families. Select an original family first.');
    }
    renderer.setQuality(quality); renderer.resetFrameClock(); syncQuality(); changed();
    return {...renderer.quality};
  }
  function snapshot() {
    return Session.snapshot(state,rig,renderer.quality,{calmMotion,customTexture,authoring});
  }
  function restoreProfile(payload) {
    const decoded=Session.decode(payload);
    // All profile validation completes before replacing controls, clocks or material.
    const pixels=recoveredPixels(decoded.state.recoveredScene);
    renderer.uploadPixels(256,144,pixels);
    state=decoded.state; rig=decoded.rig; authoring=decoded.authoring;
    renderer.setQuality(decoded.quality); customTexture=false; textureRequest++;
    calmMotion=decoded.calmMotion; clock.reset(); renderer.resetTimings(); syncAll(); changed();
    status(decoded.customTextureWasOmitted?'restored profile · local image was not embedded; recovered material restored':'restored full explorer profile');
    return snapshot();
  }
  function saveState() {
    const active=document.activeElement;
    if (active instanceof HTMLInputElement && active.type==='number') active.blur();
    try {
      localStorage.setItem(STORAGE_KEY,JSON.stringify(snapshot()));
      status(customTexture?'saved · local image is not embedded; recovered material will restore':'saved controls, camera, clocks and expedition');
    } catch (error) { status('Save failed · '+error.message); }
  }
  function restoreSavedState() {
    try {
      const raw=localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      restoreProfile(raw); return true;
    } catch (error) { status('Saved state was not loaded · '+error.message); return false; }
  }
  function download(name,type,content) {
    const url=URL.createObjectURL(new Blob([content],{type})),link=document.createElement('a');
    link.href=url; link.download=name; link.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function togglePause() {
    rig.setPaused(!rig.paused); clock.reset(); renderer.resetFrameClock(); syncTransport(); changed();
    status(rig.paused?'paused · camera and world held exactly':'resumed');
  }
  function toggleCameraLock(force) {
    rig.setLocked(force===undefined?!rig.locked:force); syncTransport(); changed();
    status(rig.locked?'camera locked · internal evolution continues':'camera unlocked · gentle resume from the held viewpoint');
  }
  function applyCalmMotion() {
    if (calmMotion) return;
    Session.applyCalmMotion(state); rig.reconfigure(state);
    authoring.duration=Math.min(3600,authoring.duration/0.15); authoring.intensity*=0.15;
    if (['running','complete'].includes(rig.expedition.status)) {
      rig.configureExpedition({duration:Math.min(3600,rig.expedition.duration/0.15),intensity:rig.expedition.intensity*0.15});
      if (authoring.id===rig.expedition.id) authoring={id:rig.expedition.id,duration:rig.expedition.duration,intensity:rig.expedition.intensity};
    }
    syncAuthoring(); calmMotion=true;
    syncAllParameters(); syncMacros(); syncTransport(); changed();
    status('Calm motion applied to visible controls · RESET PRESET restores the authored rates');
  }
  function startExpedition() {
    rig.startExpedition(authoring.id,{duration:authoring.duration,intensity:authoring.intensity});
    changed(); status('route started · '+Navigation.expeditionById(authoring.id).name+(rig.paused?' · press RESUME to travel':''));
  }
  function updateAuthoring() {
    calmMotion=false; syncTransport();
    authoring.duration=Math.max(30,Math.min(3600,numeric(els.expeditionDuration.value,authoring.duration)));
    authoring.intensity=Math.max(0,Math.min(2,numeric(els.expeditionStrength.value,authoring.intensity)));
    if (rig.expedition.id===authoring.id&&['running','complete'].includes(rig.expedition.status)) {
      rig.configureExpedition({duration:authoring.duration,intensity:authoring.intensity});
    }
    syncAuthoring(); changed();
  }
  function seekExpedition(value) {
    if (!['running','complete'].includes(rig.expedition.status)) return;
    rig.seekExpedition(numeric(value,rig.expedition.elapsed)); changed();
  }
  function fullscreen() {
    const promise=document.fullscreenElement?document.exitFullscreen?.():document.documentElement.requestFullscreen?.();
    promise?.catch(error=>status('Fullscreen unavailable · '+error.message));
  }
  function resize() {
    renderer.resize(canvas.clientWidth,canvas.clientHeight,Math.min(window.devicePixelRatio||1,2));
  }
  function draw(options={}) {
    if (options.width!==undefined&&options.height!==undefined) renderer.resize(options.width,options.height,1,1);
    else resize();
    renderer.render(state,options.pose||rig.pose(pose),options.time===undefined?rig.simTime:options.time,
      {debug:options.debug||0,finish:options.finish===true});
    dirty=false;
    return options.diagnostics === false ? undefined : renderer.diagnostics();
  }
  function updateReadouts(now,force=false) {
    if (!force&&now-uiTimestamp<250) return; uiTimestamp=now;
    const current=rig.pose(pose),scale=Geometry.scaleInfo(state.fractalMode,current.logZoom,state.params.lacunarity,renderer.quality.mode==='reference');
    const d=renderer.diagnostics();
    els.fpsReadout.textContent=rig.paused?'paused':d.achievedFPS===null?'warming up':d.achievedFPS.toFixed(1)+' RAF draws/s';
    els.zoomReadout.textContent='depth 2^'+current.logZoom.toFixed(3)+(rig.locked?' · CAMERA LOCKED':'')+(scale.depthLimited?' · DEPTH LIMIT — FRAME FAMILY to return':'');
    els.modeReadout.textContent=Explorer.FRACTAL_MODES[state.fractalMode]+' · '+Explorer.CAMERA_MODES[state.cameraMode];
    els.silhouetteReadout.textContent='Boundary lock '+Math.round(state.params.silhouetteLock*100)+'% · '+(rig.locked?'camera held':'camera free')+' · '+scale.policy;
    const route=Navigation.expeditionById(rig.expedition.id);
    const t=rig.expedition;
    for (const element of [els.expeditionSeek,els.expeditionSeekNumber]) {
      element.max=String(t.duration); element.disabled=!['running','complete'].includes(t.status);
      if (document.activeElement!==element) element.value=String(Number(t.elapsed.toFixed(2)));
    }
    els.expeditionReadout.textContent=t.status==='idle'?'Choose a route and start it explicitly. Your preset remains selected.':
      route.name+' · '+t.status+' · '+t.elapsed.toFixed(1)+' / '+t.duration+' s'+(rig.locked?' · camera lock holds the route':'')+(rig.paused?' · paused':'');
    const ms=(window)=>window.count?window.p50.toFixed(2)+' / '+window.p95.toFixed(2)+' / '+window.p99.toFixed(2)+' ms':'no samples';
    els.diagnosticsReadout.textContent=[
      d.width+' × '+d.height+' · '+d.effectiveSamples+' sample(s) · scale '+d.quality.resolutionScale,
      'submission cadence p50/p95/p99: '+ms(d.frameIntervals),
      'CPU submission p50/p95/p99: '+ms(d.cpuSubmission),
      'GPU draw p50/p95/p99: '+(d.device.gpuTimer?ms(d.gpuDraw):'timer unavailable'),
      'compile/link: '+(d.compileHistory.at(-1)?.milliseconds.toFixed(2)||'—')+' ms',
      'programs '+d.resources.programs+' · textures '+d.resources.textures+' · query objects '+d.resources.timerQueries,
      'renderer: '+d.device.renderer,
      'world '+rig.simTime.toFixed(2)+' s · camera '+rig.cameraTime.toFixed(2)+' s',
      'suspension gaps ignored: '+clock.discontinuities,
      'scale: '+scale.policy+(scale.period?' · period '+scale.period.toFixed(4)+' octaves':' · limit ±'+scale.depthLimit),
      'geometry iteration cap: '+Geometry.FAMILIES[state.fractalMode].iterationCap,
      d.quality.mode==='reference'?'Original shader; original modulo seams and animated grain remain.':'Stable material; explicit sample count and resolution.'
    ].join('\n');
  }
  function frame(now) {
    const step=clock.tick(now,{hidden:document.hidden});
    if (renderer.lost||renderFailed||document.hidden) clock.reset();
    else {
      rig.advance(step.dt);
      if (!rig.paused||dirty) {
        try { renderer.markFrame(now); draw(playbackDraw); } catch (error) { fail(error); }
      }
      updateReadouts(now);
    }
    if (!testMode) requestAnimationFrame(frame);
  }
  function guarded(fn) { return event=>{try{fn(event);}catch(error){status(error.message);}}; }

  buildControls();
  els.preset.addEventListener('change',()=>applyPreset(Number(els.preset.value)));
  els.fractalMode.addEventListener('change',()=>{
    state.fractalMode=Number(els.fractalMode.value);
    if (state.fractalMode>=6&&renderer.quality.mode==='reference') renderer.setQuality({mode:'stable'});
    syncSelectors(); syncQuality(); changed(); status(Geometry.FAMILIES[state.fractalMode].label);
  });
  els.cameraMode.addEventListener('change',()=>{
    state.cameraMode=Number(els.cameraMode.value); rig.reconfigure(state); syncSelectors(); changed();
  });
  els.recoveredScene.addEventListener('change',()=>{
    state.recoveredScene=Number(els.recoveredScene.value); buildRecoveredTexture(state.recoveredScene); status('recovered material '+state.recoveredScene);
  });
  els.textureFile.addEventListener('change',event=>{const file=event.target.files?.[0];event.target.value='';uploadImage(file);});
  els.restoreRecoveredButton.addEventListener('click',()=>{buildRecoveredTexture(state.recoveredScene);status('recovered material restored');});
  els.pauseButton.addEventListener('click',togglePause);
  els.stepButton.addEventListener('click',()=>{rig.setPaused(true);rig.step(1/60);clock.reset();syncTransport();changed();status('advanced exactly 1/60 second');});
  els.cameraLockButton.addEventListener('click',()=>toggleCameraLock());
  els.saveButton.addEventListener('click',saveState);
  els.recenterButton.addEventListener('click',()=>{rig.recenter();changed();status('manual steering offsets cleared');});
  els.resetButton.addEventListener('click',()=>applyPreset(state.presetIndex));
  els.frameFamilyButton.addEventListener('click',frameFamily);
  els.shotButton.addEventListener('click',guarded(()=>{
    draw();
    const link=document.createElement('a'); link.download='lineimation-'+Explorer.PRESETS[state.presetIndex].id+'.png';
    link.href=canvas.toDataURL('image/png'); link.click(); status('PNG exported at '+canvas.width+' × '+canvas.height);
  }));
  els.fullscreenButton.addEventListener('click',fullscreen);
  els.renderMode.addEventListener('change',guarded(()=>setQuality({mode:els.renderMode.value})));
  els.materialMode.addEventListener('change',guarded(()=>setQuality({material:els.materialMode.value})));
  els.renderSamples.addEventListener('change',guarded(()=>setQuality({samples:Number(els.renderSamples.value)})));
  els.scaleRange.addEventListener('input',()=>setQuality({resolutionScale:Number(els.scaleRange.value)}));
  enterCommits(els.scaleNumber,value=>setQuality({resolutionScale:numeric(value,renderer.quality.resolutionScale)}),syncQuality);
  els.reducedMotionButton.addEventListener('click',applyCalmMotion);
  els.exportProfileButton.addEventListener('click',()=>download('lineimation-'+Explorer.PRESETS[state.presetIndex].id+'.json','application/json',JSON.stringify(snapshot(),null,2)));
  els.importProfileFile.addEventListener('change',async event=>{
    const file=event.target.files?.[0]; if (!file) return;
    try {
      if (file.size>Session.MAX_PROFILE_BYTES) throw new RangeError('Profile exceeds 512 KiB.');
      restoreProfile(await file.text());
    } catch (error) { status('Profile was not loaded · '+error.message); }
    finally { event.target.value=''; }
  });
  els.expeditionSelect.addEventListener('change',()=>{
    const route=Navigation.expeditionById(els.expeditionSelect.value);
    authoring={id:route.id,duration:route.duration,intensity:1}; calmMotion=false; syncAuthoring(); syncTransport();
    status('selected route · '+route.name+' · START ROUTE begins it');
  });
  enterCommits(els.expeditionDuration,updateAuthoring,syncAuthoring);
  enterCommits(els.expeditionStrength,updateAuthoring,syncAuthoring);
  els.expeditionStartButton.addEventListener('click',guarded(startExpedition));
  els.expeditionStopButton.addEventListener('click',()=>{rig.stopExpedition();changed();status('route stopped · gentle return to the selected camera behavior');});
  els.expeditionSeek.addEventListener('input',()=>seekExpedition(els.expeditionSeek.value));
  enterCommits(els.expeditionSeekNumber,seekExpedition,()=>{els.expeditionSeekNumber.value=String(rig.expedition.elapsed);});
  canvas.addEventListener('pointerdown',event=>{
    dragging={id:event.pointerId,x:event.clientX,y:event.clientY}; canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove',event=>{
    if (!dragging||dragging.id!==event.pointerId) return;
    const dx=event.clientX-dragging.x,dy=event.clientY-dragging.y;
    dragging.x=event.clientX;dragging.y=event.clientY;
    const current=rig.pose(pose),scale=Geometry.scaleInfo(state.fractalMode,current.logZoom,state.params.lacunarity,renderer.quality.mode==='reference');
    rig.panPixels(dx,dy,canvas.clientHeight,scale.worldPerScreen); changed();
  });
  function endDrag(event) {
    if (dragging?.id!==event.pointerId) return;
    dragging=null;
    if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  }
  canvas.addEventListener('pointerup',endDrag);
  canvas.addEventListener('pointercancel',endDrag);
  canvas.addEventListener('lostpointercapture',()=>{dragging=null;});
  canvas.addEventListener('wheel',event=>{
    event.preventDefault();
    const unit=event.deltaMode===1?16:event.deltaMode===2?canvas.clientHeight:1;
    rig.zoom(-event.deltaY*unit*.0025);changed();
  },{passive:false});
  window.addEventListener('keydown',event=>{
    const editing=['INPUT','SELECT','TEXTAREA'].includes(event.target?.tagName);
    if ((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s') {event.preventDefault();saveState();return;}
    if (editing||event.repeat||event.ctrlKey||event.metaKey||event.altKey) return;
    if (event.code==='Space') {event.preventDefault();togglePause();}
    else if (event.key.toLowerCase()==='l') toggleCameraLock();
    else if (event.key.toLowerCase()==='r') applyPreset(state.presetIndex);
    else if (event.key.toLowerCase()==='h') {hiddenUi=!hiddenUi;document.body.classList.toggle('uiHidden',hiddenUi);changed();}
    else if (event.key.toLowerCase()==='f') fullscreen();
    else if (event.key==='.') {rig.setPaused(true);rig.step(1/60);syncTransport();changed();}
  });
  window.addEventListener('resize',()=>{clock.reset();renderer.resetFrameClock();dirty=true;});
  document.addEventListener('visibilitychange',()=>{clock.reset();renderer.resetFrameClock();dragging=null;dirty=true;});
  document.addEventListener('fullscreenchange',()=>{clock.reset();dirty=true;});
  window.addEventListener('pagehide',event=>{clock.reset();if(!event.persisted)renderer.dispose();});
  window.addEventListener('pageshow',event=>{if(event.persisted){clock.reset();renderer.resetFrameClock();dirty=true;}});

  const restored=restoreSavedState();
  if (!restored) {
    const initialStatus=lastStatus;
    applyPreset(DEFAULT_PRESET);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) applyCalmMotion();
    if (initialStatus) status(initialStatus+' · loaded default expedition');
  }
  syncAll(); clock.reset();
  if (testMode) {
    window.LineimationTest=Object.freeze({
      get state(){return state;},get rig(){return rig;},get renderer(){return renderer;},get clock(){return clock;},
      applyPreset,frameFamily,draw,snapshot,restore:restoreProfile,setParameter:commitParameter,setQuality,
      advance(delta){rig.advance(delta);dirty=true;return rig.pose();},
      tick(now){frame(now);return {time:rig.simTime,pose:rig.pose()};},
      setCameraLock:toggleCameraLock,setPaused(value){rig.setPaused(value);syncTransport();dirty=true;},
      startExpedition,stopExpedition(){rig.stopExpedition();dirty=true;},save:saveState,
      recoveredCacheSize(){return recoveredCache.size;}
    });
    draw(); updateReadouts(performance.now(),true);
  } else requestAnimationFrame(frame);
})();
