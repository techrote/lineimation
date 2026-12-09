(function(root,factory){
  const api=typeof module==='object'&&module.exports?factory(require('./explorer-core.js'),require('./navigation.js'),require('./render-pipeline.js')):factory(root.LineimationExplorer,root.LineimationNavigation,root.LineimationRenderer);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.LineimationSession=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Explorer,Navigation,Rendering){
'use strict';
const VERSION=2, MAX_PROFILE_BYTES=524288, STORAGE_KEY='lineimation.explorer.state.v1';
function record(value){return value!==null&&typeof value==='object'&&!Array.isArray(value);}
function snapshot(state,rig,quality,options={}){
  return {kind:'lineimation-profile',version:VERSION,savedAt:options.savedAt||new Date().toISOString(),
    explorer:state.snapshot(),navigation:rig.snapshot(),quality:Rendering.normalizeQuality(quality),
    calmMotion:options.calmMotion===true,authoring:authoringSettings(options.authoring,rig),
    texture:{kind:options.customTexture?'custom':'recovered',recoveredScene:state.recoveredScene}};
}
function authoringSettings(input,rig){
  const value=record(input)?input:{};
  const id=value.id===undefined?rig.expedition.id:value.id;
  const route=Navigation.expeditionById(id);
  if(!route)throw new RangeError('Unknown selected expedition identifier.');
  const finite=(n,fallback,min,max)=>Number.isFinite(Number(n))?Math.max(min,Math.min(max,Number(n))):fallback;
  return{id,duration:finite(value.duration,rig.expedition.duration,30,3600),intensity:finite(value.intensity,rig.expedition.intensity,0,2)};
}
function decode(input){
  let payload=input;
  if(typeof input==='string'){
    if(input.length>MAX_PROFILE_BYTES)throw new RangeError('Profile exceeds the 512 KiB limit.');
    payload=JSON.parse(input);
  }
  if(!record(payload)||!record(payload.explorer))throw new TypeError('This is not a LINEIMATION explorer profile.');
  if(payload.kind!==undefined&&payload.kind!=='lineimation-profile')throw new RangeError('Unsupported profile kind.');
  if(payload.version!==1&&payload.version!==VERSION)throw new RangeError('Unsupported profile version.');
  const state=new Explorer.ExplorerState(0);
  state.restore(payload.explorer);
  const rig=new Navigation.CameraRig(state);
  let quality;
  if(payload.version===1){
    if(state.fractalMode>5)throw new RangeError('A legacy profile must use one of the six original geometry families.');
    rig.restoreLegacy(payload,state);
    quality=Rendering.normalizeQuality({mode:'reference',samples:1,material:'legacy',resolutionScale:1});
  }else{
    if(!record(payload.navigation))throw new TypeError('Profile is missing its navigation state.');
    rig.restore(payload.navigation,state);
    quality=Rendering.normalizeQuality(record(payload.quality)?payload.quality:{});
  }
  if(quality.mode==='reference'&&state.fractalMode>5)throw new RangeError('Reference mode supports the six original geometry families; this profile needs Stable.');
  return {state,rig,quality,authoring:authoringSettings(payload.authoring,rig),calmMotion:payload.calmMotion===true,customTextureWasOmitted:payload.texture?.kind==='custom'};
}
function applyCalmMotion(state){
  const next=new Explorer.ExplorerState();
  next.restore(state.snapshot());
  for(const key of ['zoomRate','panSpeed','orbitSpeed','evolveSpeed','internalRotation','writheSpeed','sliceSpeed','textureFlow']){
    next.setParameter(key,next.params[key]*0.15);
  }
  for(const [key,value]of Object.entries({paletteSpeed:0,grain:0,chromatic:0,banding:Math.min(.15,next.params.banding),
    glow:Math.min(.75,next.params.glow),contrast:Math.min(1.1,next.params.contrast),exposure:Math.min(1,next.params.exposure)})){
    next.setParameter(key,value);
  }
  next.captureAllBaselines();
  for(const key of Object.keys(Explorer.GROUP_SPECS))next.groupFactors[key]=1;
  state.restore(next.snapshot());
  return state.snapshot();
}
return Object.freeze({VERSION,MAX_PROFILE_BYTES,STORAGE_KEY,snapshot,decode,applyCalmMotion});
});
