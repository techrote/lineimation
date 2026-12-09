'use strict';
// Development-only deterministic replay; never imported by offline playback.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {spawn,execFileSync}=require('node:child_process'),{pathToFileURL}=require('node:url');
const root=path.resolve(process.env.LINEIMATION_REPO||path.join(__dirname,'..'));
const output=path.resolve(process.env.LINEIMATION_FLIGHT_OUTPUT||path.join(root,'artifacts','flight-replay'));
const width=384,height=216,hz=24,duration=240,lastIndex=duration*hz;
const quality={mode:'stable',material:'luminous',samples:1,resolutionScale:1};
const ffmpeg=process.env.LINEIMATION_FFMPEG||'ffmpeg',ffprobe=process.env.LINEIMATION_FFPROBE||'ffprobe';
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
async function fileHash(file){const h=crypto.createHash('sha256');for await(const bytes of fs.createReadStream(file))h.update(bytes);return h.digest('hex');}
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const report={schema:'lineimation.flight-replay.v1',status:'starting',complete:false,startedAt:new Date().toISOString(),
  evidenceKind:'Offline deterministic replay of actual WebGL2 frames; not measured real-time FPS or physical GPU performance.',
  definition:{preset:8,expedition:'vault-descent-v2',duration,intensity:1},width,height,quality,
  simulationSamplesPerSecond:hz,expectedFrames:lastIndex+1,endpointIncluded:true,interpolatedFrames:0,
  framesFile:'frames.ndjson',renderedFrames:0,diagnosticRenders:0,keyframes:[],resources:[],browserErrors:[],networkRequests:[]};
let encoder,encoderDone,encoderError,encoderLog='',records,canWriteReport=false;
const writeReport=()=>{if(canWriteReport)fs.writeFileSync(path.join(output,'replay-report.json'),JSON.stringify(report,null,2)+'\n');};
async function finishEncoder(){
  if(!encoder)return null;
  encoder.stdin.end();let timer;
  try{return await Promise.race([encoderDone,new Promise((_,reject)=>{timer=setTimeout(()=>{encoder.kill('SIGKILL');reject(new Error('Encoder did not finish within 30 seconds.'));},30000);})]);}
  finally{clearTimeout(timer);encoder=null;}
}
async function capture(){
  if(fs.existsSync(output)&&fs.readdirSync(output).length)throw new Error('Replay output is not empty; choose a new LINEIMATION_FLIGHT_OUTPUT directory.');
  fs.mkdirSync(path.join(output,'keyframes'),{recursive:true});canWriteReport=true;writeReport();
  report.sourceCommit=git('rev-parse','HEAD');report.sourceTree=git('rev-parse','HEAD^{tree}');
  report.dirtyTrackedFiles=git('diff','--name-only','HEAD').split('\n').filter(Boolean);
  assert.equal(report.dirtyTrackedFiles.length,0,'Source-matched capture requires a clean tracked tree.');
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const files=['index.html','style.css',...Array.from(html.matchAll(/<script[^>]+src=["']([^"']+)/g),m=>m[1])];
  report.runtimeSourceHashes={};
  for(const file of files){const absolute=path.resolve(root,file);assert.ok(absolute.startsWith(root+path.sep));report.runtimeSourceHashes[file]=hash(fs.readFileSync(absolute));}
  report.captureScriptSha256=hash(fs.readFileSync(__filename));
  try{report.ffmpegVersion=execFileSync(ffmpeg,['-version'],{encoding:'utf8',timeout:10000}).split('\n')[0];report.ffprobeVersion=execFileSync(ffprobe,['-version'],{encoding:'utf8',timeout:10000}).split('\n')[0];}
  catch(error){report.status='unsupported';throw new Error('Development ffmpeg/ffprobe unavailable; no replay captured. '+error.message);}
  records=fs.openSync(path.join(output,report.framesFile),'w');
  const videoFile='vault-descent-offline-replay.mp4',videoPath=path.join(output,videoFile);
  const filter="pad=iw:ih+24:0:24:color=black,drawtext=text='Offline deterministic replay | 24 samples/s':fontcolor=white:fontsize=10:x=6:y=3,"+
    "drawtext=text='Not live FPS | source "+report.sourceCommit.slice(0,12)+"':fontcolor=white:fontsize=10:x=6:y=13";
  const args=['-hide_banner','-loglevel','error','-f','image2pipe','-vcodec','png','-framerate',String(hz),'-i','pipe:0',
    '-vf',filter,'-an','-c:v','libx264','-preset','veryfast','-crf','18','-threads','2','-pix_fmt','yuv420p','-fps_mode','passthrough','-movflags','+faststart',
    '-metadata','title=LINEIMATION Vault Descent - offline deterministic replay','-metadata','comment=Actual WebGL2 samples; source '+report.sourceCommit+'; no interpolation; not a real-time benchmark.','-y',videoPath];
  report.encoderArguments=args;report.video={file:videoFile,width,height:height+24,expectedDurationSeconds:(lastIndex+1)/hz,
    encoding:'Lossy H.264 viewing copy; source pixel readbacks supply measurements.',header:'Offline deterministic replay | 24 samples/s; Not live FPS'};
  encoder=spawn(ffmpeg,args,{stdio:['pipe','ignore','pipe']});
  encoder.on('error',error=>{encoderError=error;});encoder.stdin.on('error',error=>{encoderError=error;});
  encoder.stderr.on('data',bytes=>{encoderLog=(encoderLog+bytes.toString()).slice(-8192);});
  encoderDone=new Promise(resolve=>encoder.once('close',(code,signal)=>resolve({code,signal})));
  const {withBrowser}=require(path.join(root,'scripts','browser-support.js'));
  await withBrowser(async(browser,metadata)=>{
    report.browser=metadata;
    const context=await browser.newContext({viewport:{width:800,height:600},deviceScaleFactor:1});
    await context.route(/^https?:/,route=>{if(report.networkRequests.length<20)report.networkRequests.push(route.request().url());return route.abort();});
    await context.setOffline(true);const page=await context.newPage();
    page.on('pageerror',error=>{if(report.browserErrors.length<20)report.browserErrors.push(String(error));});
    page.on('crash',()=>{report.browserErrors.push('Browser page crashed.');writeReport();});
    try{
      await page.goto(pathToFileURL(path.join(root,'index.html')).href+'?test=1');
      await page.waitForFunction(()=>window.LineimationTest||!document.getElementById('fatal')?.classList.contains('hidden'),null,{timeout:60000});
      const initial=await page.evaluate(({quality,width,height,duration})=>{
        const api=window.LineimationTest;if(!api)throw new Error('Application startup failed: '+document.getElementById('fatal')?.textContent);
        api.applyPreset(8);api.setQuality(quality);api.rig.reset(api.state);api.rig.setPaused(false);api.rig.setLocked(false);
        api.rig.startExpedition('vault-descent-v2',{duration,intensity:1});
        window.__flightReplay={lastTime:0,previous:null,current:new Uint8Array(width*height*4),spare:new Uint8Array(width*height*4),invalid:new Uint8Array(width*height*4)};
        return{profile:api.snapshot(),device:api.renderer.diagnostics().device,userAgent:navigator.userAgent};
      },{quality,width,height,duration});
      report.device=initial.device;report.userAgent=initial.userAgent;
      fs.writeFileSync(path.join(output,'profile.json'),JSON.stringify(initial.profile,null,2)+'\n');
      let previousPose,baselineResources;report.status='capturing';writeReport();
      for(let index=0;index<=lastIndex;index++){
        if(encoderError)throw encoderError;
        const time=index/hz,keyframe=index%(hz*5)===0||index===lastIndex;
        const frame=await page.evaluate(({index,time,width,height,keyframe})=>{
          const api=window.LineimationTest,c=window.__flightReplay;
          api.rig.advance(time-c.lastTime);c.lastTime=time;const pose=api.rig.pose();
          if(![pose.x,pose.y,pose.logZoom,api.rig.simTime,api.rig.cameraTime].every(Number.isFinite))throw new Error('Nonfinite camera or clock.');
          const start=performance.now();api.draw({time,pose,width,height,debug:0,diagnostics:false});
          const canvas=document.getElementById('canvas'),gl=canvas.getContext('webgl2');
          if(gl.isContextLost())throw new Error('WebGL context lost during replay.');
          gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,c.current);
          const completedReadbackMs=performance.now()-start,png=canvas.toDataURL('image/png').split(',')[1];
          let sum=0,maximum=0,changed=0,luma=0;
          for(let i=0;i<c.current.length;i+=4){
            luma+=c.current[i]*.2126+c.current[i+1]*.7152+c.current[i+2]*.0722;
            if(c.previous){const r=Math.abs(c.current[i]-c.previous[i]),g=Math.abs(c.current[i+1]-c.previous[i+1]),b=Math.abs(c.current[i+2]-c.previous[i+2]);sum+=r+g+b;maximum=Math.max(maximum,r,g,b);if(r||g||b)changed++;}
          }
          api.draw({time,pose,width,height,debug:4,diagnostics:false});gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,c.invalid);
          let invalidSignal=0;for(let i=0;i<c.invalid.length;i+=4)invalidSignal=Math.max(invalidSignal,c.invalid[i],c.invalid[i+1],c.invalid[i+2]);
          const errors=[];for(let i=0;i<16;i++){const error=gl.getError();if(error===gl.NO_ERROR)break;errors.push(error);}
          const difference=c.previous?{meanAbsolute:sum/(width*height*3*255),maximumChannel:maximum/255,changedPixelFraction:changed/(width*height)}:null;
          const old=c.previous;c.previous=c.current;c.current=old||c.spare;
          return{index,time,worldTime:api.rig.simTime,cameraTime:api.rig.cameraTime,pose,presetIndex:api.state.presetIndex,
            family:api.state.fractalMode,routeStatus:api.rig.expedition.status,routeTime:api.rig.expedition.elapsed,
            width:canvas.width,height:canvas.height,meanEncodedLuminance:luma/(width*height*255),colorDifference:difference,
            completedReadbackMs,maximumInvalidSignal:invalidSignal,glErrors:errors,png,
            diagnosticPng:invalidSignal?canvas.toDataURL('image/png').split(',')[1]:null,
            diagnostics:keyframe?api.renderer.diagnostics():null,browserHeapBytes:keyframe?(performance.memory?.usedJSHeapSize??null):null};
        },{index,time,width,height,keyframe});
        const bytes=Buffer.from(frame.png,'base64');delete frame.png;report.renderedFrames++;report.diagnosticRenders++;
        if(keyframe||frame.maximumInvalidSignal){const name='keyframes/frame-'+String(index).padStart(5,'0')+'.png';fs.writeFileSync(path.join(output,name),bytes);frame.image=name;frame.pngSha256=hash(bytes);report.keyframes.push({index,time,image:name,sha256:frame.pngSha256});}
        if(frame.diagnosticPng)fs.writeFileSync(path.join(output,'invalid-frame-'+index+'.png'),Buffer.from(frame.diagnosticPng,'base64'));
        delete frame.diagnosticPng;const diagnostics=frame.diagnostics;delete frame.diagnostics;
        fs.writeSync(records,JSON.stringify(frame)+'\n');
        assert.equal(frame.maximumInvalidSignal,0,'Nonfinite shader diagnostic at '+time+'s');assert.deepEqual(frame.glErrors,[]);
        assert.equal(frame.presetIndex,8);assert.equal(frame.family,6);assert.equal(frame.width,width);assert.equal(frame.height,height);
        assert.ok(Math.abs(frame.worldTime-time)<1e-9&&Math.abs(frame.cameraTime-time)<1e-9&&Math.abs(frame.routeTime-time)<1e-9);
        assert.ok(Number.isFinite(frame.meanEncodedLuminance)&&Number.isFinite(frame.completedReadbackMs));
        if(previousPose)assert.ok(Math.abs(frame.pose.logZoom-previousPose.logZoom)<.1&&Math.hypot(frame.pose.x-previousPose.x,frame.pose.y-previousPose.y)<.1,'Unexpected route displacement.');
        previousPose=frame.pose;
        assert.equal(frame.routeStatus,index===lastIndex?'complete':'running');
        if(diagnostics){
          const r=diagnostics.resources;baselineResources||=r;
          assert.ok(r.textures===1&&r.programs<=4&&r.timerQueries<=6&&r.pendingQueries<=6&&r.timingCapacity===600);
          assert.equal(r.textureAllocations,baselineResources.textureAllocations);assert.equal(r.retainedTextureBytes,baselineResources.retainedTextureBytes);
          assert.deepEqual(diagnostics.shaderErrors,[]);report.resources.push({index,time,renderer:r,node:process.memoryUsage(),browserHeapBytes:frame.browserHeapBytes});
          writeReport();console.log(JSON.stringify({replayFrame:index,simulationSeconds:time,totalFrames:lastIndex+1}));
        }
        // Await each write callback: never queue an unbounded run of PNG buffers.
        await new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>{encoder.kill('SIGKILL');reject(new Error('Encoder input stalled for 30 seconds.'));},30000);
          encoder.stdin.write(bytes,error=>{clearTimeout(timer);error?reject(error):resolve();});
        });
      }
      report.finalProfile=await page.evaluate(()=>window.LineimationTest.snapshot());
      report.finalDiagnostics=await page.evaluate(()=>window.LineimationTest.renderer.diagnostics());
      report.disposedResources=await page.evaluate(()=>{const r=window.LineimationTest.renderer;r.dispose();delete window.__flightReplay;return r.diagnostics().resources;});
      assert.equal(report.disposedResources.textures,0);assert.equal(report.disposedResources.programs,0);assert.equal(report.disposedResources.timerQueries,0);
      assert.deepEqual(report.browserErrors,[]);assert.deepEqual(report.networkRequests,[]);
    }finally{await context.close();}
  });
  const result=await finishEncoder();assert.equal(result.code,0,'Encoder failed: '+encoderLog);
  const probe=JSON.parse(execFileSync(ffprobe,['-v','error','-count_frames','-show_entries','stream=codec_name,width,height,r_frame_rate,nb_read_frames,duration','-of','json',videoPath],{encoding:'utf8',timeout:60000}));
  const stream=probe.streams[0];assert.equal(Number(stream.nb_read_frames),lastIndex+1);assert.equal(stream.r_frame_rate,'24/1');assert.equal(stream.width,width);assert.equal(stream.height,height+24);
  report.video.probe=probe;report.video.bytes=fs.statSync(videoPath).size;report.video.sha256=await fileHash(videoPath);
  report.framesSha256=await fileHash(path.join(output,report.framesFile));
  report.timingNote='completedReadbackMs includes JavaScript submission and pixel-readback synchronization/overhead; it is not a pure GPU timer or presented-frame interval.';
  report.status='captured';report.complete=true;
}
capture().catch(error=>{if(report.status!=='unsupported')report.status='failed';report.error=String(error.stack||error);process.exitCode=1;console.error(report.error);})
  .finally(async()=>{try{if(encoder)report.partialEncoderResult=await finishEncoder();}catch(error){report.encoderShutdownError=String(error);process.exitCode=1;}
    if(records!==undefined)fs.closeSync(records);report.encoderLog=encoderLog;report.finishedAt=new Date().toISOString();writeReport();});
