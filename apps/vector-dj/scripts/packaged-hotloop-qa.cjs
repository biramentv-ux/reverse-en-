const {app,BrowserWindow}=require('electron');
const path=require('node:path'),fs=require('node:fs');
const {createLocalServer}=require('../desktop/static-server.cjs');
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let server;
const timeout=setTimeout(()=>{server?.close();app.exit(2);},45000);
app.whenReady().then(async()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'../output/latest-windows-build.json'),'utf8'));
 const archive=path.join(path.dirname(manifest.executable),'resources','app.asar');
 server=createLocalServer(path.join(archive,'public'));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const win=new BrowserWindow({show:true,width:1200,height:900,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,partition:`hotloop-qa-${Date.now()}`}});
 win.webContents.on('console-message',e=>fs.appendFileSync(path.join(__dirname,'../output/packaged-hotloop-console.log'),`${e.message} ${e.sourceId}:${e.lineNumber}\n`));
 const url=`http://127.0.0.1:${server.address().port}/`,run=async code=>{try{return await win.webContents.executeJavaScript(code,true);}catch(error){throw Error(`${error.message}\nCode: ${code}`);}};
 const ready=async()=>{for(let i=0;i<100;i++){if(await run("typeof document.querySelector('#tracks .load-button')?.onclick==='function'"))return;await wait(100);}throw Error('Library did not load');};
 await win.loadURL(url);await ready();
 await run(`(async()=>{const $=s=>document.querySelector(s),seek=n=>{const el=$('#deck-a .seek');el.value=n;el.dispatchEvent(new Event('input',{bubbles:true}));};$('#master').value='0';$('#master').dispatchEvent(new Event('input',{bubbles:true}));await $('#tracks .load-button').onclick();seek(2);$('#deck-a [aria-label="Set manual loop IN"]').click();seek(4);$('#deck-a [aria-label="Set manual loop OUT"]').click();await $('#deck-a [data-cue="0"]').onclick({shiftKey:false});})()`);
 const before=await run("document.querySelector('#deck-a [data-cue=\"0\"]').title");
 await win.loadURL(url);await ready();await run("document.querySelector('#tracks .load-button').onclick()");
 const restored=await run("document.querySelector('#deck-a [data-cue=\"0\"]').title");
 await run(`(async()=>{const $=s=>document.querySelector(s);$('#master').value='0';$('#master').dispatchEvent(new Event('input',{bubbles:true}));await $('#deck-a [data-cue="0"]').onclick({shiftKey:false});})()`);
 const samples=[];for(let i=0;i<14;i++){await wait(250);samples.push(await run("({state:document.querySelector('#deck-a .deck-state').textContent,position:Number(document.querySelector('#deck-a .seek').value),loop:document.querySelector('#deck-a .loop-status').textContent})"));}
 const wraps=samples.some((s,i)=>i>0&&s.position<samples[i-1].position-.5);
 const result={package:manifest.executable,before,restored,samples,wraps};fs.writeFileSync(path.join(__dirname,'../output/packaged-hotloop-qa.json'),JSON.stringify(result,null,2));
 clearTimeout(timeout);server.close();app.exit(before.includes('Loop 2.000–4.000')&&restored===before&&samples.every(s=>s.state==='PLAYING'&&s.position>=1.95&&s.position<=4.05)&&wraps?0:1);
}).catch(error=>{fs.writeFileSync(path.join(__dirname,'../output/packaged-hotloop-error.txt'),String(error.stack||error));clearTimeout(timeout);server?.close();app.exit(1);});
