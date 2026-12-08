'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Explorer=require('../src/explorer-core.js'),Navigation=require('../src/navigation.js'),Session=require('../src/session.js');
const legacy=require('../fixtures/legacy-state-v1.json');
test('twenty configurations retain original indices and stable family identifiers',()=>{
 assert.equal(Explorer.PRESETS.length,20);assert.equal(new Set(Explorer.PRESETS.map(p=>p.id)).size,20);
 assert.deepEqual(Explorer.PRESETS.slice(0,8).map(p=>p.name),['Fixed silhouette writher','Infinite descent','Reverse ascent','Julia gyroscope','Banded bloom horizon','Folded tunnel','Mandelbrot pilot','Burning-ship current']);
 for(let i=0;i<20;i++){const a=new Explorer.ExplorerState(i),b=new Explorer.ExplorerState();b.restore(JSON.parse(JSON.stringify(a.snapshot())));assert.deepEqual(a.snapshot(),b.snapshot());}
 for(const p of Explorer.PRESETS.slice(8))assert.equal(Object.keys(p.params).length,Object.keys(Explorer.PARAMETER_SPECS).length);
});
test('invalid edits cannot poison state, macro factors or prototype keys',()=>{
 const s=new Explorer.ExplorerState(8);
 for(const key of Object.keys(Explorer.PARAMETER_SPECS)){const v=s.params[key];for(const bad of [NaN,Infinity,-Infinity,null,undefined,'','invalid']){s.setParameter(key,bad);assert.equal(s.params[key],v,key);}}
 s.applyGroupMacro('camera',1.25);const before=s.snapshot();
 for(const bad of [NaN,Infinity,-Infinity,null,undefined,'invalid'])s.applyGroupMacro('camera',bad);
 assert.deepEqual(s.snapshot(),before);assert.throws(()=>s.setParameter('__proto__',1),RangeError);assert.throws(()=>s.applyGroupMacro('toString',1),RangeError);
});
test('partial legacy macro baselines regain all controls and preserve visible values',()=>{
 const s=new Explorer.ExplorerState();s.restore({presetIndex:0,params:{zoomRate:.25,orbitRadius:.4},groupFactors:{camera:1.25},groupBaselines:{camera:{zoomRate:.2}}});
 const before={...s.params};assert.equal(Object.keys(s.groupBaselines.camera).length,8);s.applyGroupMacro('camera',1.25);
 for(const key of Object.keys(s.groupBaselines.camera))assert.ok(Math.abs(s.params[key]-before[key])<1e-12,key);
});
test('unsupported versions and identifiers fail without partially replacing live state',()=>{
 const s=new Explorer.ExplorerState(11),before=s.snapshot();
 for(const bad of [null,[],{version:44},{presetId:'future-world'},{familyId:'unregistered-v1'}]){assert.throws(()=>s.restore(bad));assert.deepEqual(s.snapshot(),before);}
});
test('portable profile retains independent clocks, locked manual pose, macro state and authoring choice',()=>{
 const state=new Explorer.ExplorerState(8);state.applyGroupMacro('camera',1.15);
 const rig=new Navigation.CameraRig(state);rig.startExpedition('tidal-return-v1',{duration:420,intensity:.7});rig.advance(33.25);rig.setLocked(true);rig.advance(17);rig.panPixels(12,-3,540,2.2);rig.zoom(.125);rig.setPaused(true);
 const options={customTexture:true,authoring:{id:'slow-observatory-v1',duration:555,intensity:.25},savedAt:'2026-12-08T00:00:00.000Z'};
 const payload=Session.snapshot(state,rig,{mode:'stable',samples:4,material:'luminous',resolutionScale:.83},options),d=Session.decode(JSON.stringify(payload));
 assert.deepEqual(d.state.snapshot(),state.snapshot());assert.deepEqual(d.rig.snapshot(),rig.snapshot());assert.deepEqual(d.authoring,options.authoring);assert.equal(d.quality.samples,4);assert.equal(d.customTextureWasOmitted,true);
 assert.deepEqual(Object.keys(payload.texture).sort(),['kind','recoveredScene']);assert.equal(JSON.stringify(payload).includes('data:image'),false);
});
test('original v1 profile preserves exact held pose and original shader semantics',()=>{
 const d=Session.decode(legacy);assert.deepEqual(d.rig.pose(),legacy.camera);assert.equal(d.rig.simTime,legacy.simTime);assert.deepEqual(d.rig.manual,legacy.manual);assert.equal(d.rig.locked,legacy.cameraLocked);assert.equal(d.quality.mode,'reference');assert.equal(d.quality.samples,1);
});
test('stale navigation and reference/new-family mismatch reject as entire profiles',()=>{
 const state=new Explorer.ExplorerState(8),rig=new Navigation.CameraRig(state),source=Session.snapshot(state,rig,{mode:'stable'}),copy=()=>JSON.parse(JSON.stringify(source));
 let bad=copy();bad.explorer.params.zoomRate=.4;assert.throws(()=>Session.decode(bad),/configuration|settings/i);
 bad=copy();bad.quality.mode='reference';assert.throws(()=>Session.decode(bad),/Reference/);bad=copy();bad.version=999;assert.throws(()=>Session.decode(bad),/version/);
 bad=copy();bad.authoring.id='future-route';assert.throws(()=>Session.decode(bad),/expedition/);assert.throws(()=>Session.decode(' '.repeat(Session.MAX_PROFILE_BYTES+1)),/limit/);
});
test('calm motion writes bounded visible controls and coherent new macro baselines',()=>{
 const state=new Explorer.ExplorerState(3);state.applyGroupMacro('evolution',1.25);const before=state.snapshot();Session.applyCalmMotion(state);
 assert.equal(state.presetIndex,before.presetIndex);assert.equal(state.fractalMode,before.fractalMode);assert.equal(state.params.internalRotation,before.params.internalRotation*.15);assert.equal(state.params.paletteSpeed,0);assert.equal(state.params.grain,0);
 const calm={...state.params};for(const g of Object.keys(Explorer.GROUP_SPECS)){assert.equal(state.groupFactors[g],1);state.applyGroupMacro(g,1);}assert.deepEqual(state.params,calm);
});
