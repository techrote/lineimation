'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const Explorer = require('../src/explorer-core.js');
const Shaders = require('../src/shaders.js');
const Renderer = require('../src/render-pipeline.js');

function fakeCanvas(options = {}) {
  let serial = 0;
  const live = { shaders:new Set(), programs:new Set(), textures:new Set(), queries:new Set() };
  const calls = { image:0, subImage:0, draw:0, finish:0, deletedQueries:0 };
  const values = new Map(), listeners = new Map();
  const gl = { live,calls,values,queryAvailable:false,disjoint:false,failShader:null,failLink:false };
  const constants = [
    'TEXTURE_2D','TEXTURE_MIN_FILTER','TEXTURE_MAG_FILTER','LINEAR','TEXTURE_WRAP_S','TEXTURE_WRAP_T','REPEAT',
    'MAX_TEXTURE_SIZE','MAX_RENDERBUFFER_SIZE','RENDERER','VENDOR','VERSION','SHADING_LANGUAGE_VERSION','FRAGMENT_SHADER',
    'VERTEX_SHADER','HIGH_FLOAT','COMPILE_STATUS','LINK_STATUS','UNPACK_FLIP_Y_WEBGL','RGBA','UNSIGNED_BYTE','TEXTURE0',
    'TRIANGLES','QUERY_RESULT_AVAILABLE','QUERY_RESULT'
  ];
  constants.forEach((key,index) => gl[key] = index+1);
  const timer = { TIME_ELAPSED_EXT:1001,GPU_DISJOINT_EXT:1002 };
  const create = (type,set) => { const handle={type,id:++serial};set.add(handle);return handle; };
  gl.createShader = type => { const s=create(type,live.shaders);return s; };
  gl.shaderSource = (shader,source) => shader.source=source;
  gl.compileShader = () => {};
  gl.getShaderParameter = shader => shader.type!==gl.failShader;
  gl.getShaderInfoLog = () => 'deliberate compile failure';
  gl.deleteShader = shader => live.shaders.delete(shader);
  gl.createProgram = () => create('program',live.programs);
  gl.attachShader = () => {};
  gl.detachShader = handle => assert.ok(live.programs.has(handle),'detach must precede program destruction');
  gl.linkProgram = () => {};
  gl.getProgramParameter = () => !gl.failLink;
  gl.getProgramInfoLog = () => 'deliberate link failure';
  gl.deleteProgram = handle => live.programs.delete(handle);
  gl.getUniformLocation = (handle,name) => ({name,program:handle.id});
  gl.useProgram = () => {};
  gl.createTexture = () => create('texture',live.textures);
  gl.deleteTexture = texture => live.textures.delete(texture);
  gl.bindTexture=gl.texParameteri=gl.pixelStorei=gl.viewport=gl.activeTexture=()=>{};
  gl.texImage2D = (...args) => { calls.image+=1;const data=args[args.length-1];if(ArrayBuffer.isView(data))gl.lastPixels=Array.from(data); };
  gl.texSubImage2D = (...args) => { calls.subImage+=1;gl.lastPixels=Array.from(args[args.length-1]); };
  gl.getExtension = name => name==='EXT_disjoint_timer_query_webgl2' && options.timer?timer:null;
  gl.getParameter = code => code===gl.MAX_TEXTURE_SIZE||code===gl.MAX_RENDERBUFFER_SIZE?8192:
    code===timer.GPU_DISJOINT_EXT?gl.disjoint:'fake-device';
  gl.getShaderPrecisionFormat = () => ({precision:23});
  const uniform = (loc,...input) => {
    if (loc===null) return;
    const list=input.length===1&&ArrayBuffer.isView(input[0])?Array.from(input[0]):input;
    assert.ok(list.every(Number.isFinite),'uniform values must be finite');
    values.set(loc.name,list);
  };
  gl.uniform1f=gl.uniform1i=gl.uniform2f=gl.uniform3fv=gl.uniform4fv=uniform;
  gl.drawArrays=()=>{calls.draw+=1;};
  gl.finish=()=>{calls.finish+=1;};
  gl.readPixels=(a,b,c,d,e,f,pixels)=>pixels.fill(0);
  gl.createQuery=()=>create('query',live.queries);
  gl.deleteQuery=query=>{live.queries.delete(query);calls.deletedQueries+=1;};
  gl.beginQuery=gl.endQuery=()=>{};
  gl.getQueryParameter=(query,what)=>what===gl.QUERY_RESULT_AVAILABLE?gl.queryAvailable:10000000;
  gl.lose=()=>{for(const set of Object.values(live))set.clear();};
  const canvas={
    width:320,height:180,clientWidth:320,clientHeight:180,getContext:()=>gl,
    addEventListener:(name,listener)=>listeners.set(name,listener),
    removeEventListener:(name)=>listeners.delete(name),
    dispatch:name=>listeners.get(name)?.({preventDefault(){}})
  };
  return {canvas,gl,listeners};
}

test('quality normalization is bounded, explicit and rejects unsupported modes', () => {
  assert.deepEqual(Renderer.normalizeQuality({mode:'webgpu',samples:64,resolutionScale:NaN,material:'random'}),
    {mode:'stable',samples:1,resolutionScale:1,material:'luminous'});
  assert.equal(Renderer.normalizeQuality({resolutionScale:-3}).resolutionScale,0.25);
  assert.equal(Renderer.normalizeQuality({resolutionScale:9}).resolutionScale,1);
  assert.equal(Renderer.normalizeQuality({samples:'4'}).samples,4);
  assert.deepEqual(Renderer.normalizeQuality(null),Renderer.normalizeQuality());
});

test('production family specialization retains an explicit generic compilation option', () => {
  const state=new Explorer.ExplorerState(0);
  const production=new Renderer.Renderer(fakeCanvas().canvas);
  production.render(state,{},0);
  assert.equal(production.diagnostics().specialized,true);
  assert.match(production.diagnostics().compileHistory[0].key,/family0$/);
  production.setSpecialization(false);production.render(state,{},0);
  assert.equal(production.diagnostics().specialized,false);
  production.dispose();
  const generic=new Renderer.Renderer(fakeCanvas().canvas,{specializeFamilies:false});
  generic.render(state,{},0);
  assert.equal(generic.diagnostics().specialized,false);
  assert.ok(!generic.diagnostics().compileHistory[0].key.includes('family'));
  generic.setQuality({mode:'reference'});generic.setSpecialization(true);generic.render(state,{},0);
  assert.equal(generic.diagnostics().specialized,false,'the original reference remains its original uniform family selector');
  generic.dispose();
});

test('original shader literals remain byte-identical to the resolved main source', () => {
  // Extracted independently from fe5c44c0acca8bd400584eb1e151eeb30512a822:src/app.js.
  const digest = source => crypto.createHash('sha256').update(source).digest('hex');
  assert.equal(digest(Shaders.VERTEX),'a3af2b77724813de81b9e97a919a922d9f5943deb6afda0d700c1f4f77ff092b');
  assert.equal(digest(Shaders.REFERENCE_FRAGMENT),'cfeff1c90b366a8f9b9bd8724807b82e2e6c11a63c7d46b8d08efd00adf33640');
});

test('bounded timing windows retain the newest samples and honest tail quantiles', () => {
  const window=new Renderer.SampleWindow(4);
  for(let value=1;value<=100;value+=1)window.push(value);
  window.push(NaN);window.push(-1);window.push(Infinity);
  assert.deepEqual(window.summary(),{count:4,p50:98,p95:100,p99:100,mean:98.5,max:100});
  assert.equal(window.values.length,4);
  window.clear();assert.equal(window.summary().count,0);
});

test('independent periodic phases agree with original trigonometry without resetting time', () => {
  const params=new Explorer.ExplorerState(3).params;
  const frequencies=[
    ['domain',0,params.internalRotation],['domain',1,params.evolveSpeed*.37],
    ['domain',2,params.writheSpeed],['domain',3,params.writheSpeed*.83],
    ['evolution',0,params.evolveSpeed],['evolution',1,params.sliceSpeed],
    ['evolution',2,params.sliceSpeed*.7],['evolution',3,params.evolveSpeed*.7],
    ['parameter',0,params.evolveSpeed*.71],['parameter',1,params.evolveSpeed*.83],
    ['parameter',2,params.sliceSpeed*.73],['parameter',3,.8],
    ['material',2,.17],['material',3,1],
    ['palette',0,params.paletteSpeed*.035*Math.PI*2],['palette',1,params.paletteSpeed*.035*Math.PI*2*.83],
    ['palette',2,params.paletteSpeed*.035*Math.PI*2*.61]
  ];
  for(const time of [-10000,-12.34,0,12.34,10000]){
    const phases=Renderer.phaseSignals(params,time);
    for(const [bank,index,speed] of frequencies)
      assert.ok(Math.abs(Math.sin(phases[bank][index])-Math.sin(time*speed))<3e-7,bank+' '+index+' '+time);
  }
});

test('phase buffers are reused and retain slow evolution after ten billion seconds', () => {
  const params=new Explorer.ExplorerState(0).params;
  const first=Renderer.phaseSignals(params,1e10), before=first.domain[0];
  assert.equal(Renderer.phaseSignals(params,1e10+1/60,first),first);
  assert.ok(Math.abs(Math.sin(first.domain[0])-Math.sin(before))>1e-5);
  for(const bank of Object.values(first))for(const value of bank)assert.ok(Number.isFinite(value));
  assert.equal(Math.fround(1e10+1/60),Math.fround(1e10),'negative control: raw float time has already frozen');
});

test('every declared shader quality assembles one WebGL2 fragment main and bounded samples', () => {
  for(const mode of ['reference','stable'])for(const material of ['legacy','luminous'])for(const samples of [1,2,4]){
    const source=Shaders.buildFragment({mode,material,samples});
    assert.ok(source.startsWith('#version 300 es'));
    assert.equal((source.match(/void main\(\)/g)||[]).length,1);
    const calls=(source.match(/shade\(gl_FragCoord/g)||[]).length;
    assert.equal(calls,mode==='reference'?1:samples);
    assert.ok(source.includes('uniform int uDebugMode'));
  }
});

test('uniforms reject nonfinite inputs before WebGL submission without changing source state', () => {
  const {canvas,gl}=fakeCanvas(), renderer=new Renderer.Renderer(canvas);
  const state=new Explorer.ExplorerState(0);
  state.params.power=NaN;state.params.bailout=Infinity;state.params.iterations=99999;
  renderer.render(state,{x:Infinity,y:NaN,logZoom:Infinity},NaN);
  assert.ok(Number.isNaN(state.params.power),'renderer must not mutate authoring state');
  assert.equal(gl.values.get('uPower')[0],Explorer.PRESETS[0].params.power);
  assert.equal(gl.values.get('uIterations')[0],Explorer.PARAMETER_SPECS.iterations.max);
  assert.equal(gl.values.get('uCenter')[0],0);
  assert.ok(renderer.diagnostics().inputCorrections>=3);
  renderer.dispose();
});

test('repeated frames and quality switching keep program, shader and texture resources bounded', () => {
  const {canvas,gl}=fakeCanvas(), renderer=new Renderer.Renderer(canvas), state=new Explorer.ExplorerState(0);
  const pose={x:0,y:0,logZoom:0};
  for(let i=0;i<60;i+=1){
    renderer.setQuality({mode:i%7===0?'reference':'stable',samples:[1,2,4][i%3],material:i%2?'legacy':'luminous'});
    renderer.render(state,pose,i/60);
    assert.ok(gl.live.programs.size<=4);
    assert.equal(gl.live.shaders.size,0);
    assert.equal(gl.live.textures.size,1);
  }
  assert.equal(renderer.diagnostics().resources.timingCapacity,600);
  assert.ok(renderer.diagnostics().compileHistory.length<=32);
  renderer.dispose();
  assert.equal(gl.live.programs.size,0);assert.equal(gl.live.textures.size,0);assert.equal(gl.live.shaders.size,0);
});

test('texture storage reuses dimensions and restores retained bytes after context loss', () => {
  const {canvas,gl}=fakeCanvas(), renderer=new Renderer.Renderer(canvas);
  const pixels=new Uint8Array(16).fill(17);
  renderer.uploadPixels(2,2,pixels);
  const allocations=gl.calls.image;
  renderer.uploadPixels(2,2,pixels);
  assert.equal(gl.calls.image,allocations);
  assert.ok(gl.calls.subImage>0);
  pixels.fill(99);
  gl.lose();canvas.dispatch('webglcontextlost');
  assert.equal(renderer.render(new Explorer.ExplorerState(),{x:0,y:0,logZoom:0},0),false);
  canvas.dispatch('webglcontextrestored');
  assert.deepEqual(gl.lastPixels,Array(16).fill(17));
  assert.equal(renderer.diagnostics().contextRestores,1);
  assert.equal(renderer.diagnostics().resources.textures,1);
  renderer.dispose();
});

test('compile and link failures release partially created shader/program resources', () => {
  for(const failure of ['compile','link']){
    const {canvas,gl}=fakeCanvas(), renderer=new Renderer.Renderer(canvas);
    if(failure==='compile')gl.failShader=gl.FRAGMENT_SHADER;else gl.failLink=true;
    assert.throws(()=>renderer.render(new Explorer.ExplorerState(),{},0),/failure/);
    assert.equal(gl.live.shaders.size,0);
    assert.equal(gl.live.programs.size,0);
    renderer.dispose();assert.equal(gl.live.textures.size,0);
  }
});

test('disjoint GPU timing discards outstanding unavailable samples', () => {
  const {canvas,gl}=fakeCanvas({timer:true}),renderer=new Renderer.Renderer(canvas),state=new Explorer.ExplorerState();
  renderer.render(state,{},0);
  assert.equal(renderer.diagnostics().resources.pendingQueries,1);
  gl.disjoint=true;
  const invalidated=renderer.diagnostics();
  assert.equal(invalidated.resources.pendingQueries,0);
  assert.equal(invalidated.gpuDraw.count,0);
  assert.equal(gl.live.queries.size,0);
  gl.disjoint=false;gl.queryAvailable=true;
  renderer.render(state,{},1);
  assert.equal(renderer.diagnostics().gpuDraw.p50,10);
  renderer.dispose();assert.equal(gl.live.queries.size,0);
});

test('RAF cadence, CPU submission and finish-call wall time stay separate', () => {
  const {canvas}=fakeCanvas(),renderer=new Renderer.Renderer(canvas),state=new Explorer.ExplorerState();
  renderer.markFrame(0);renderer.render(state,{},0);
  renderer.markFrame(20);renderer.render(state,{},.02,{finish:true});
  renderer.markFrame(40);renderer.render(state,{},.04);
  let d=renderer.diagnostics();
  assert.equal(d.achievedFPS,50);
  assert.equal(d.frameIntervals.count,2);
  assert.equal(d.cpuSubmission.count,3);
  assert.equal(d.submitAndFinishCall.count,1);
  assert.match(d.timingNotes.submitAndFinishCall,/not proof/);
  assert.equal(d.gpuDraw.count,0,'no timer extension cannot claim GPU timing');
  renderer.resetFrameClock();renderer.markFrame(100000);
  assert.equal(renderer.diagnostics().frameIntervals.count,2);
  renderer.resetTimings();d=renderer.diagnostics();
  assert.equal(d.achievedFPS,null);assert.equal(d.cpuSubmission.count,0);
  renderer.dispose();
});

test('optional family specialization preserves shared field and material sources', () => {
  for(let family=0;family<10;family+=1){
    const generic=Shaders.buildFragment({mode:'stable',samples:1});
    const specialized=Shaders.buildFragment({mode:'stable',samples:1,family});
    assert.equal(specialized,generic.replace('uniform int uFractalMode;','const int uFractalMode = '+family+';'));
  }
  const {canvas,gl}=fakeCanvas(),renderer=new Renderer.Renderer(canvas,{specializeFamilies:true});
  const state=new Explorer.ExplorerState();
  for(let family=0;family<6;family+=1){state.fractalMode=family;renderer.render(state,{},0);}
  assert.ok(renderer.diagnostics().specialized);
  assert.equal(gl.live.programs.size,4);
  renderer.setQuality({mode:'reference'});renderer.render(state,{},0);
  assert.equal(renderer.diagnostics().specialized,false);
  renderer.dispose();
});

test('reference mode refuses new families instead of changing their geometry', () => {
  const {canvas,gl}=fakeCanvas(),renderer=new Renderer.Renderer(canvas,{quality:{mode:'reference'}});
  const state=new Explorer.ExplorerState();state.fractalMode=6;
  assert.throws(()=>renderer.render(state,{},0),/six original families/);
  assert.equal(gl.calls.draw,0);assert.equal(state.fractalMode,6);
  renderer.dispose();
});

test('subnormal and signed tiny rates never poison a phase uniform', () => {
  const base=new Explorer.ExplorerState().params;
  for(const rate of [Number.MIN_VALUE,-Number.MIN_VALUE,1e-310,-1e-310,0]){
    const p={...base,internalRotation:rate,evolveSpeed:Math.abs(rate),writheSpeed:Math.abs(rate),sliceSpeed:rate,textureFlow:rate,paletteSpeed:rate};
    for(const time of [-1e12,0,1e12,Number.MAX_VALUE]){
      const phases=Renderer.phaseSignals(p,time);
      for(const bank of Object.values(phases))for(const value of bank)assert.ok(Number.isFinite(value),'nonfinite phase at rate '+rate);
    }
  }
});

test('resetting timing excludes asynchronous queries from the previous measurement window', () => {
  const {canvas,gl}=fakeCanvas({timer:true}),renderer=new Renderer.Renderer(canvas),state=new Explorer.ExplorerState();
  renderer.render(state,{},0);
  assert.equal(renderer.diagnostics().resources.pendingQueries,1);
  renderer.resetTimings();
  assert.equal(renderer.diagnostics().resources.pendingQueries,0);
  assert.equal(gl.live.queries.size,0);
  gl.queryAvailable=true;renderer.render(state,{},1);
  assert.equal(renderer.diagnostics().gpuDraw.count,1);
  renderer.dispose();
});
