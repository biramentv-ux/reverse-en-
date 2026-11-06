const {app,BrowserWindow}=require('electron');
const path=require('node:path'),fs=require('node:fs');
const {createLocalServer}=require('../desktop/static-server.cjs');
const root=path.join(__dirname,'../../..'),files={wav:'ORBIT Original - Native session.wav',mp3:'ORBIT Original - Native MP3.mp3',flac:'ORBIT Original - Native FLAC.flac',invalid:'invalid-audio.wav'};
let server,win;
const timer=setTimeout(()=>{console.error('Codec verification timed out');app.exit(1);},60000);
app.whenReady().then(async()=>{
  server=createLocalServer(path.join(__dirname,'../public'));const serve=server.listeners('request')[0];server.removeAllListeners('request');
  server.on('request',(req,res)=>{const key=req.url?.match(/^\/fixture\/(wav|mp3|flac|invalid)$/)?.[1];if(!key)return serve(req,res);if(![`127.0.0.1:${req.socket.localPort}`,`localhost:${req.socket.localPort}`].includes(req.headers.host)){res.writeHead(403).end();return;}if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}fs.readFile(path.join(root,'output/native-fixtures',files[key]),(error,bytes)=>{if(error){res.writeHead(404).end();return;}res.writeHead(200,{'Content-Type':'application/octet-stream','Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:bytes);});});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));win=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  win.webContents.on('console-message',event=>{if(!event.message?.startsWith('VECTOR_CODEC_RESULT:'))return;const results=JSON.parse(event.message.slice('VECTOR_CODEC_RESULT:'.length));const out=path.join(__dirname,'../output/codec-verification.json');fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify({checkedAt:new Date().toISOString(),electron:process.versions.electron,results},null,2));console.log(JSON.stringify(results,null,2));clearTimeout(timer);server.close();app.exit(results.every(r=>r.pass)?0:1);});
  await win.loadURL(`http://127.0.0.1:${server.address().port}/codec-qa.html`);
}).catch(error=>{console.error(error);app.exit(1);});
