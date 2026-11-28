// Electron-only four-deck real-time acceptance. Requires explicit licensed
// WAV, MP3, FLAC and AIFF input files; never fetches or distributes copyrighted music.
const {app,BrowserWindow,ipcMain}=require('electron');
const fs=require('node:fs');
const fsp=require('node:fs/promises');
const path=require('node:path');
const {once}=require('node:events');
const {createLocalServer}=require('../desktop/static-server.cjs');
const project=path.resolve(__dirname,'..'),formats=['wav','mp3','flac','aiff'];
function argumentsFromCli(args){
  const map=new Map();
  for(let i=0;i<args.length;i+=2){
    if(!args[i]?.startsWith('--')||!args[i+1]||map.has(args[i]))
      throw Error('Usage: --wav FILE --mp3 FILE --flac FILE --aiff FILE --seconds N --out DIR');
    map.set(args[i],args[i+1]);
  }
  if(formats.some(format=>!map.get('--'+format)))throw Error('All four formats are required');
  const seconds=Number(map.get('--seconds')||3600);
  if(!Number.isInteger(seconds)||seconds<10||seconds>7200)throw Error('Duration must be 10 to 7200 seconds');
  const inputs=Object.fromEntries(formats.map(format=>[format,path.resolve(map.get('--'+format))]));
  const out=path.resolve(map.get('--out')||path.join(project,'output','real-fourdeck'));
  return {seconds,inputs,out};
}
let opts;
try{opts=argumentsFromCli(process.argv.slice(2));}
catch(error){console.error(error.message);process.exit(2);}
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
let server,writer,window,closed=false,bytes=0,chunks=0,watchdog;
function fail(error){
  if(closed)return;closed=true;
  console.error('Four-deck QA failed:',error?.stack||error);
  clearTimeout(watchdog);
  try{writer?.destroy();server?.close();}catch{}
  app.exit(2);
}
app.whenReady().then(async()=>{
  await fsp.mkdir(opts.out,{recursive:true});
  for(const [format,filename] of Object.entries(opts.inputs)){
    const info=await fsp.stat(filename);
    if(!info.isFile()||!info.size||info.size>256*1024*1024)
      throw Error('Invalid or oversized input: '+format);
  }
  const recording=path.join(opts.out,'vector-fourdeck-recording.webm');
  writer=fs.createWriteStream(recording,{flags:'wx'});
  writer.on('error',fail);await once(writer,'open');

  server=createLocalServer(path.join(project,'public'));
  const ordinary=server.listeners('request')[0];
  server.removeAllListeners('request');
  server.on('request',(req,res)=>{
    const match=/^\/__qa_source\/([0-3])$/.exec(req.url||'');
    if(!match)return ordinary(req,res);
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}
    const validHosts=['127.0.0.1:'+req.socket.localPort,'localhost:'+req.socket.localPort];
    if(!validHosts.includes(req.headers.host)){res.writeHead(403).end();return;}
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Type','application/octet-stream');
    if(req.method==='HEAD'){res.end();return;}
    const filename=opts.inputs[formats[Number(match[1])]];
    const source=fs.createReadStream(filename);
    source.on('error',()=>{if(!res.headersSent)res.writeHead(500);res.end();});
    source.pipe(res);
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});

  ipcMain.handle('qa:chunk',async(event,data)=>{
    if(closed||event.sender!==window.webContents)throw Error('Forbidden QA chunk');
    const chunk=Buffer.from(data);
    if(!chunk.length)return;
    bytes+=chunk.length;chunks++;
    if(!writer.write(chunk))await once(writer,'drain');
  });
  ipcMain.handle('qa:finish',async(event,result)=>{
    if(closed||event.sender!==window.webContents)throw Error('Forbidden QA completion');
    writer.end();await once(writer,'finish');
    const {verifyMix}=await import('./verify-mix-recording.mjs');
    const media=await verifyMix({inputs:opts.inputs,recording,seconds:opts.seconds});
    const report={schema:1,test:'four-deck-real-time',checkedAt:new Date().toISOString(),
      electron:process.versions.electron,recordedBytes:bytes,recordedChunks:chunks,
      frontend:result,media,physicalMasterCueLatency:'NOT_MEASURED',
      hardwareDropoutFree:'NOT_PROVED'};
    const reportFile=path.join(opts.out,'four-deck-report.json');
    await fsp.writeFile(reportFile,JSON.stringify(report,null,2));
    const pass=media.result==='STRUCTURAL_PASS'&&result?.pass===true&&
      chunks>=Math.floor(opts.seconds/2);
    console.log(JSON.stringify({result:pass?'PASS_REALTIME_SOFTWARE_ONLY':'FAIL',
      reportFile,recording,bytes,chunks},null,2));
    closed=true;clearTimeout(watchdog);server.close();app.exit(pass?0:1);
  });
  ipcMain.handle('qa:abort',async(event,reason)=>{
    if(event.sender===window.webContents)fail(Error(String(reason).slice(0,1000)));
  });
  window=new BrowserWindow({show:true,width:640,height:380,
    webPreferences:{preload:path.join(__dirname,'four-deck-live-preload.cjs'),
      sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
  window.on('closed',()=>fail(Error('QA window closed before completion')));
  window.webContents.on('render-process-gone',(_event,details)=>fail(Error('Renderer: '+details.reason)));
  window.webContents.on('console-message',event=>{
    if(event.level>=3)console.error('Renderer:',event.message);
  });
  watchdog=setTimeout(()=>fail(Error('Four-deck QA timed out')),opts.seconds*1000+300000);
  await window.loadURL('http://127.0.0.1:'+server.address().port+
    '/four-deck-live-qa.html?seconds='+opts.seconds);
}).catch(fail);
