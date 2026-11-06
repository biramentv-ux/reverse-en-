const {app,BrowserWindow}=require('electron');
const path=require('node:path'),fs=require('node:fs');
const {createLocalServer}=require('../desktop/static-server.cjs');
app.whenReady().then(async()=>{
 const server=createLocalServer(path.join(__dirname,'../public'));await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const win=new BrowserWindow({show:true,width:1440,height:1000,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,partition:'harmonic-visual-qa'}});
 win.webContents.on('console-message',e=>fs.appendFileSync(path.join(__dirname,'../output/harmonic-visual-console.log'),`${e.message} ${e.sourceId}:${e.lineNumber}\n`));
 const timer=setTimeout(()=>{fs.writeFileSync(path.join(__dirname,'../output/harmonic-visual-error.txt'),'Visual check timed out');server.close();app.exit(2)},20000);
 await win.loadURL(`http://127.0.0.1:${server.address().port}/`);
 for(let i=0;i<100;i++){if(await win.webContents.executeJavaScript("!!document.querySelector('#harmonic-match')"))break;await new Promise(resolve=>setTimeout(resolve,100));}
 for(let i=0;i<3;i++){await win.webContents.executeJavaScript("document.documentElement.style.scrollBehavior='auto';document.querySelector('#harmonic-match').scrollIntoView({block:'center',behavior:'instant'});");await new Promise(resolve=>setTimeout(resolve,500));}
 const result=await win.webContents.executeJavaScript(`(()=>{const button=document.querySelector('#harmonic-match'),r=button.getBoundingClientRect();return {label:button.textContent,rect:{x:r.x,y:r.y,w:r.width,h:r.height},viewport:{w:innerWidth,h:innerHeight},visible:r.width>0&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight};})()`);
 const screenshot=await win.webContents.capturePage();fs.mkdirSync(path.join(__dirname,'../output'),{recursive:true});fs.writeFileSync(path.join(__dirname,'../output/harmonic-visual.png'),screenshot.toPNG());fs.writeFileSync(path.join(__dirname,'../output/harmonic-visual.json'),JSON.stringify(result,null,2));clearTimeout(timer);server.close();app.exit(result.visible?0:1);
}).catch(error=>{fs.writeFileSync(path.join(__dirname,'../output/harmonic-visual-error.txt'),String(error.stack||error));app.exit(1)});

