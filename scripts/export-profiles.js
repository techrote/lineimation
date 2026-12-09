'use strict';
const fs=require('node:fs'),path=require('node:path');
const Explorer=require('../src/explorer-core.js'),Navigation=require('../src/navigation.js'),Session=require('../src/session.js');
const target=path.resolve(process.argv[2]||'profiles');fs.mkdirSync(target,{recursive:true});const index=[];
for(let i=0;i<Explorer.PRESETS.length;i++){
 const state=new Explorer.ExplorerState(i),rig=new Navigation.CameraRig(state),preset=Explorer.PRESETS[i];
 const route=Navigation.EXPEDITIONS.find(item=>item.id===preset.expeditionId)||Navigation.EXPEDITIONS[0];
 const profile=Session.snapshot(state,rig,{mode:'stable',samples:1,resolutionScale:1,material:'luminous'},{savedAt:'2026-12-08T00:00:00.000Z',authoring:{id:route.id,duration:route.duration,intensity:1}});
 fs.writeFileSync(path.join(target,preset.id+'.json'),JSON.stringify(profile,null,2)+'\n');
 index.push({id:preset.id,name:preset.name,index:i,family:Explorer.FAMILY_SPECS[preset.fractalMode].id,description:preset.description||'Original explorer configuration',profile:preset.id+'.json'});
}
fs.writeFileSync(path.join(target,'index.json'),JSON.stringify(index,null,2)+'\n');
console.log('Exported '+index.length+' complete portable profiles to '+target);
