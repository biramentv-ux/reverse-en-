const {app,BrowserWindow}=require('electron');
const path=require('node:path'),fs=require('node:fs');
const {createLocalServer}=require('../desktop/static-server.cjs');
app.whenReady().then(async()=>{
 const server=createLocalServer(path.join(__dirname,'../public'));await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const win=new BrowserWindow({show:true,width:1440,height:1000,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,partition:'follow-visual-qa'}});
 const timer=setTimeout(()=>{server.close();app.exit(2)},15000);
 await win.loadURL(`http://127.0.0.1:${server.address().port}/`);
 const result=await win.webContents.executeJavaScript(`(()=>{const b=document.querySelector('#deck-b .tempo-follow'),rect=b.getBoundingClientRect(),deck=document.querySelector('#deck-b').getBoundingClientRect();return {label:b.textContent,visible:rect.width>0&&rect.left>=deck.left&&rect.right<=deck.right,rect:{x:rect.x,y:rect.y,width:rect.width,height:rect.height}};})()`);
 const screenshot=await win.webContents.capturePage();fs.mkdirSync(path.join(__dirname,'../output'),{recursive:true});fs.writeFileSync(path.join(__dirname,'../output/follow-visual.png'),screenshot.toPNG());fs.writeFileSync(path.join(__dirname,'../output/follow-visual.json'),JSON.stringify(result,null,2));clearTimeout(timer);server.close();app.exit(result.visible?0:1);
}).catch(error=>{console.error(error);app.exit(1)});

