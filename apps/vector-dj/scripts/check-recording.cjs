const {app,BrowserWindow}=require('electron');
const path=require('node:path'),fs=require('node:fs');
const {createLocalServer}=require('../desktop/static-server.cjs');let server;
const timer=setTimeout(()=>{console.error('Recording verification timed out');app.exit(1);},30000);
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
app.whenReady().then(async()=>{
  server=createLocalServer(path.join(__dirname,'../public'));await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const win=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  win.webContents.on('console-message',event=>{if(!event.message?.startsWith('VECTOR_RECORDING_RESULT:'))return;const result=JSON.parse(event.message.slice('VECTOR_RECORDING_RESULT:'.length));const out=path.join(__dirname,'../output/recording-verification.json');fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify({checkedAt:new Date().toISOString(),electron:process.versions.electron,...result},null,2));console.log(JSON.stringify(result,null,2));clearTimeout(timer);server.close();app.exit(result.pass?0:1);});
  await win.loadURL(`http://127.0.0.1:${server.address().port}/recording-qa.html`);
}).catch(error=>{console.error(error);app.exit(1);});
