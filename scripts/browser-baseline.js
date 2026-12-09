'use strict';
// Explicit saved-state capture of an unmodified checkout; no source instrumentation.
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {execFileSync}=require('node:child_process');
const {withBrowser,percentiles,canvasPng}=require('./browser-support.js');
const args=Object.fromEntries(process.argv.slice(2).map(s=>{const [key,...v]=s.replace(/^--/,'').split('=');return[key,v.join('=')||true];}));
const source=path.resolve(args.source||'.'),output=path.resolve(args.out||'docs/expedition/evidence/baseline');
const frames=Math.max(12,Math.min(300,Number(args.frames)||48));
const Explorer=require(path.join(source,'src/explorer-core.js'));
fs.mkdirSync(output,{recursive:true});
function payload(index,time,camera){const state=new Explorer.ExplorerState(index),manual={x:0,y:0,zoom:0};return{version:1,explorer:state.snapshot(),manual,simTime:time,paused:true,cameraLocked:true,camera:camera||Explorer.cameraSample(state,time,manual),texture:{kind:'recovered',recoveredScene:state.recoveredScene}};}
async function pageFor(browser,fixture,width,height){
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1}),page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.addInitScript(seed=>{
    localStorage.setItem('lineimation.explorer.state.v1',JSON.stringify(seed));
    window.__testFrame=null;window.requestAnimationFrame=cb=>{window.__testFrame=cb;return 1;};window.cancelAnimationFrame=()=>{};
    window.__compileCalls=[];
    if(window.WebGL2RenderingContext){const proto=WebGL2RenderingContext.prototype;for(const name of ['compileShader','linkProgram']){const original=proto[name];proto[name]=function(...args){const start=performance.now(),result=original.apply(this,args);window.__compileCalls.push({operation:name,ms:performance.now()-start});return result;};}}
  },fixture);
  await page.goto(pathToFileURL(path.join(source,'index.html')).href);
  await page.addStyleTag({content:`html,body{width:${width}px!important;height:${height}px!important;overflow:hidden!important}#canvas{position:fixed!important;left:0!important;top:0!important;width:${width}px!important;height:${height}px!important;max-height:none!important}`});
  const metadata=await page.evaluate(()=>{
    document.body.classList.add('uiHidden');const canvas=document.getElementById('canvas'),gl=canvas.getContext('webgl2');
    if(!gl||!window.__testFrame)return{supported:false,error:document.getElementById('fatal').textContent};
    window.__testFrame(performance.now()+16.6666667);gl.finish();const e=gl.getExtension('WEBGL_debug_renderer_info');
    return{supported:true,width:canvas.width,height:canvas.height,renderer:gl.getParameter(e?e.UNMASKED_RENDERER_WEBGL:gl.RENDERER),version:gl.getParameter(gl.VERSION),shadingLanguage:gl.getParameter(gl.SHADING_LANGUAGE_VERSION),error:gl.getError(),compileCalls:window.__compileCalls};
  });return{context,page,errors,metadata};
}
async function run(){
 const report={schema:1,sourceCommit:execFileSync('git',['rev-parse','HEAD'],{cwd:source,encoding:'utf8'}).trim(),capturedAt:new Date().toISOString(),protocol:'Explicit saved time and locked camera. Original source untouched. Synchronous completion includes gl.finish, not a hardware GPU timer. Hosted software performance; no physical owner claim.',recoveredSha256:require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(source,'recovered'))).digest('hex'),fixtures:[],benchmark:[]};
 const save=()=>fs.writeFileSync(path.join(output,'baseline.json'),JSON.stringify(report,null,2)+'\n');
 await withBrowser(async(browser,meta)=>{
  report.browser=meta;
  for(let index=0;index<Explorer.PRESETS.length;index++){
   const fixture=payload(index,12),{context,page,errors,metadata}=await pageFor(browser,fixture,640,360);
   const entry={preset:index,name:Explorer.PRESETS[index].name,time:12,camera:fixture.camera,...metadata,errors};
   if(metadata.supported){entry.image='preset-'+String(index).padStart(2,'0')+'.png';await canvasPng(page,path.join(output,entry.image));}
   report.fixtures.push(entry);save();await context.close();console.log(JSON.stringify({fixture:entry.name,supported:entry.supported,error:entry.error}));
   if(!metadata.supported)break;
  }
  if(report.fixtures[0]?.supported){
   const state=new Explorer.ExplorerState(1),seam=Math.log2(state.params.lacunarity);
   for(const[label,delta]of[['before',-.0001],['after',.0001]]){
    const fixture=payload(1,0,{x:0,y:0,logZoom:seam+delta}),{context,page,errors,metadata}=await pageFor(browser,fixture,640,360),image='modulo-seam-'+label+'.png';
    await canvasPng(page,path.join(output,image));report.fixtures.push({name:'modulo-seam-'+label,camera:fixture.camera,...metadata,errors,image});save();await context.close();
   }
   for(const index of [0,1,5,6]){
    const fixture=payload(index,12),{context,page,errors,metadata}=await pageFor(browser,fixture,1920,1080);
    const samples=await page.evaluate(count=>{const gl=document.getElementById('canvas').getContext('webgl2'),submission=[],completion=[];for(let i=0;i<4+count;i++){const start=performance.now();window.__testFrame(start+16.6666667);const submitted=performance.now();gl.finish();const end=performance.now();if(i>=4){submission.push(submitted-start);completion.push(end-start);}}return{submission,completion,error:gl.getError()};},frames);
    const result={preset:index,name:Explorer.PRESETS[index].name,camera:fixture.camera,time:12,...metadata,errors,frames,submissionMs:percentiles(samples.submission),synchronousCompletionMs:percentiles(samples.completion),samples};report.benchmark.push(result);save();await context.close();console.log(JSON.stringify({benchmark:result.name,completionMs:result.synchronousCompletionMs}));
   }
  }
 });save();if(!report.fixtures[0]?.supported||report.fixtures.some(item=>item.errors.length||item.error))process.exitCode=1;
}
run().catch(error=>{fs.writeFileSync(path.join(output,'failure.json'),JSON.stringify({error:error.message,stack:error.stack},null,2));console.error(error);process.exitCode=1;});
