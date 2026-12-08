'use strict';
// Development-only qualification support. No runtime imports or dependencies.
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const net=require('node:net'), crypto=require('node:crypto'), {spawn}=require('node:child_process');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function localDisplay() {
  if(process.env.LINEIMATION_XORG!=='1') return {env:{},close(){}};
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'lineimation-display-'));
  let display=91;
  while(fs.existsSync('/tmp/.X'+display+'-lock')) display++;
  const config=path.join(directory,'xorg.conf'), authority=path.join(directory,'authority');
  const field=bytes=>{const n=Buffer.alloc(2);n.writeUInt16BE(bytes.length);return Buffer.concat([n,bytes]);};
  fs.writeFileSync(authority,Buffer.concat([Buffer.from([255,255]),field(Buffer.alloc(0)),field(Buffer.from(String(display))),field(Buffer.from('MIT-MAGIC-COOKIE-1')),field(crypto.randomBytes(16))]),{mode:0o600});
  fs.writeFileSync(config,`Section "ServerFlags"
 Option "AutoAddDevices" "false"
 Option "AutoEnableDevices" "false"
 Option "AllowMouseOpenFail" "true"
 Option "DontVTSwitch" "true"
EndSection
Section "Device"
 Identifier "DummyDevice"
 Driver "dummy"
 VideoRam 256000
EndSection
Section "Monitor"
 Identifier "DummyMonitor"
 HorizSync 5.0-1000.0
 VertRefresh 5.0-200.0
 Modeline "1920x1080" 148.5 1920 2008 2052 2200 1080 1084 1089 1125 +hsync +vsync
EndSection
Section "Screen"
 Identifier "DummyScreen"
 Device "DummyDevice"
 Monitor "DummyMonitor"
 DefaultDepth 24
 SubSection "Display"
  Depth 24
  Modes "1920x1080"
 EndSubSection
EndSection
Section "ServerLayout"
 Identifier "DummyLayout"
 Screen "DummyScreen"
EndSection
`);
  const log=path.join(directory,'xorg.log');
  const child=spawn(process.env.LINEIMATION_XORG_PATH||'/usr/lib/xorg/Xorg',[':'+display,'-config',config,'-auth',authority,'-noreset','-nolisten','unix','-nolisten','local','-listen','tcp','-logfile',log],{stdio:'ignore'});
  let startupError,ready=false;
  child.on('error',error=>{startupError=error;});
  for(let i=0;i<80;i++) {
    if(startupError||child.exitCode!==null) break;
    ready=await new Promise(resolve=>{const s=net.connect(6000+display,'127.0.0.1');s.on('connect',()=>{s.destroy();resolve(true);});s.on('error',()=>resolve(false));});
    if(ready)break;
    await sleep(100);
  }
  if(!ready){child.kill();throw new Error('Test display unavailable: '+(startupError?.message||(fs.existsSync(log)?fs.readFileSync(log,'utf8').slice(-2000):'timeout')));}
  return {env:{DISPLAY:'127.0.0.1:'+display,XAUTHORITY:authority,LIBGL_ALWAYS_SOFTWARE:'1'},async close(){
    if(child.exitCode===null){child.kill('SIGTERM');await Promise.race([new Promise(resolve=>child.once('exit',resolve)),sleep(2000)]);}
    fs.rmSync(directory,{recursive:true,force:true});
  }};
}

async function withBrowser(callback) {
  let playwright;
  try{playwright=require('playwright');}catch{throw new Error('Development browser tests need Playwright; npm test and offline playback need no dependencies.');}
  const kind=process.env.LINEIMATION_BROWSER||'chromium';
  if(!['chromium','firefox'].includes(kind))throw new Error('Choose LINEIMATION_BROWSER=chromium or firefox.');
  const display=await localDisplay();let browser;
  try{
    browser=await playwright[kind].launch({executablePath:process.env.LINEIMATION_BROWSER_PATH||undefined,headless:!(process.env.LINEIMATION_HEADED==='1'||process.env.LINEIMATION_XORG==='1'),env:{...process.env,...display.env,LP_NUM_THREADS:process.env.LP_NUM_THREADS||'2',NO_AT_BRIDGE:'1'},
      ...(kind==='firefox'?{firefoxUserPrefs:{'webgl.force-enabled':true,'webgl.disabled':false,'gfx.webrender.software':true,'webgl.out-of-process':false,'dom.ipc.processCount':1,'dom.ipc.processCount.webIsolated':1,'dom.ipc.processPrelaunch.enabled':false}}:{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})});
    return await callback(browser,{kind,version:browser.version(),playwright:require('playwright/package.json').version,softwareRequested:true});
  }finally{if(browser)await browser.close();await display.close();}
}
function percentiles(values){const s=values.slice().sort((a,b)=>a-b);const p=q=>s[Math.min(s.length-1,Math.floor((s.length-1)*q))]??null;return{count:s.length,p50:p(.5),p95:p(.95),p99:p(.99),min:p(0),max:p(1),mean:s.reduce((a,b)=>a+b,0)/(s.length||1)};}
async function canvasPng(page,filename){const data=await page.evaluate(()=>document.getElementById('canvas').toDataURL('image/png'));fs.writeFileSync(filename,Buffer.from(data.split(',')[1],'base64'));}
module.exports={withBrowser,percentiles,canvasPng,sleep};
