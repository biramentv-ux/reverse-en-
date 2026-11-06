const {app,BrowserWindow}=require('electron');
const path=require('node:path'),fs=require('node:fs');
const {createLocalServer}=require('../desktop/static-server.cjs');
let server,win;const samplerMode=process.argv.includes('--sampler-loop');
const timer=setTimeout(()=>{console.error('Audio verification timed out');app.exit(1);},60000);
app.whenReady().then(async()=>{
  server=createLocalServer(path.join(__dirname,'../public'));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  win=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  win.webContents.on('console-message',event=>{
    const message=event.message;if(!message?.startsWith('VECTOR_MEMORY_AUDIO_RESULT:'))return;
    const results=JSON.parse(message.slice('VECTOR_MEMORY_AUDIO_RESULT:'.length));
    const output=path.join(__dirname,samplerMode?'../output/sampler-loop-verification.json':'../output/memory-audio-verification.json');fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify({checkedAt:new Date().toISOString(),electron:process.versions.electron,results},null,2));
    console.log(JSON.stringify(results,null,2));clearTimeout(timer);server.close();app.exit(results.every(r=>r.pass)?0:1);
  });
  await win.loadURL(`http://127.0.0.1:${server.address().port}/${samplerMode?'sampler-loop-qa.html':'memory-qa.html'}`);
}).catch(error=>{console.error(error);app.exit(1);});
