const {app,BrowserWindow}=require('electron');
const path=require('node:path'),fs=require('node:fs');
const {createLocalServer}=require('../desktop/static-server.cjs');
app.whenReady().then(async()=>{
 const server=createLocalServer(path.join(__dirname,'../public'));await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const win=new BrowserWindow({show:true,width:1440,height:1000,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,partition:'beat-jump-visual-qa'}});
 win.webContents.on('console-message',e=>fs.appendFileSync(path.join(__dirname,'../output/beat-jump-visual-console.log'),`${e.message} ${e.sourceId}:${e.lineNumber}\n`));
 const timer=setTimeout(()=>{fs.writeFileSync(path.join(__dirname,'../output/beat-jump-visual-error.txt'),'Visual check timed out');server.close();app.exit(2)},20000);
 await win.loadURL(`http://127.0.0.1:${server.address().port}/`);
 for(let i=0;i<100;i++){if(await win.webContents.executeJavaScript("document.querySelectorAll('#deck-b .beat-jump').length===4"))break;await new Promise(resolve=>setTimeout(resolve,100));}
 const result=await win.webContents.executeJavaScript(`(()=>{const buttons=[...document.querySelectorAll('#deck-b .beat-jump')];buttons[0].scrollIntoView({block:'center'});const deck=document.querySelector('#deck-b').getBoundingClientRect();return {labels:buttons.map(b=>b.textContent),visible:buttons.length===4&&buttons.every(b=>{const r=b.getBoundingClientRect();return r.width>0&&r.left>=deck.left&&r.right<=deck.right&&r.top>=0&&r.bottom<=innerHeight;})};})()`);await new Promise(resolve=>setTimeout(resolve,300));
 const screenshot=await win.webContents.capturePage();fs.mkdirSync(path.join(__dirname,'../output'),{recursive:true});fs.writeFileSync(path.join(__dirname,'../output/beat-jump-visual.png'),screenshot.toPNG());fs.writeFileSync(path.join(__dirname,'../output/beat-jump-visual.json'),JSON.stringify(result,null,2));clearTimeout(timer);server.close();app.exit(result.visible?0:1);
}).catch(error=>{fs.writeFileSync(path.join(__dirname,'../output/beat-jump-visual-error.txt'),String(error.stack||error));app.exit(1)});

