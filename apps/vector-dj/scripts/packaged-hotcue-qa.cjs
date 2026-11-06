const {app,BrowserWindow}=require('electron');
const path=require('node:path'),fs=require('node:fs');
const {createLocalServer}=require('../desktop/static-server.cjs');
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.whenReady().then(async()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'../output/latest-windows-build.json'),'utf8'));const archive=path.join(path.dirname(manifest.executable),'resources','app.asar');const server=createLocalServer(path.join(archive,'public'));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const win=new BrowserWindow({show:true,width:1200,height:900,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,partition:'packaged-hotcue-qa'}});
 win.webContents.on('console-message',e=>fs.appendFileSync(path.join(__dirname,'../output/packaged-hotcue-console.log'),`${e.message} ${e.sourceId}:${e.lineNumber}\n`));
 const timeout=setTimeout(()=>{server.close();app.exit(2)},45000);
 await win.loadURL(`http://127.0.0.1:${server.address().port}/midi-qa.html`);
 for(let i=0;i<100;i++){if(await win.webContents.executeJavaScript("typeof document.querySelector('#run-midi-qa').onclick==='function'"))break;await new Promise(resolve=>setTimeout(resolve,100));}
 await win.webContents.executeJavaScript("document.querySelector('#run-midi-qa').click()",true);
 let result;
 for(let i=0;i<100;i++){await new Promise(resolve=>setTimeout(resolve,400));result=await win.webContents.executeJavaScript("({disabled:document.querySelector('#run-midi-qa').disabled,text:document.querySelector('#midi-qa-results').textContent})");fs.writeFileSync(path.join(__dirname,'../output/packaged-hotcue-progress.json'),JSON.stringify(result));if(!result.disabled&&result.text.trim().startsWith('{'))break;}
 clearTimeout(timeout);fs.mkdirSync(path.join(__dirname,'../output'),{recursive:true});fs.writeFileSync(path.join(__dirname,'../output/packaged-hotcue-qa.json'),result.text);const report=JSON.parse(result.text);server.close();app.exit(report.total===report.passed?0:1);
}).catch(error=>{console.error(error);app.exit(1)});
