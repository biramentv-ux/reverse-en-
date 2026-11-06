const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),path=require('node:path');
const {createLocalServer}=require('../desktop/static-server.cjs');
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.whenReady().then(async()=>{
  const server=createLocalServer(path.join(__dirname,'../public'));await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const win=new BrowserWindow({show:true,width:1440,height:1000,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,partition:'detail-wave-qa'}});
  const timer=setTimeout(()=>{server.close();app.exit(2)},30000);await win.loadURL(`http://127.0.0.1:${server.address().port}/`);
  for(let i=0;i<100;i++){if(await win.webContents.executeJavaScript("!!document.querySelector('#tracks .load-button')"))break;await new Promise(r=>setTimeout(r,100));}
  await win.webContents.executeJavaScript("document.querySelector('#tracks .load-button').click()",true);
  for(let i=0;i<100;i++){if(await win.webContents.executeJavaScript("!document.querySelector('#deck-a .play').disabled"))break;await new Promise(r=>setTimeout(r,100));}
  const result=await win.webContents.executeJavaScript(`(()=>{const canvas=document.querySelector('#deck-a .detail-wave');canvas.scrollIntoView({block:'center'});const r=canvas.getBoundingClientRect(),pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;let nonzero=0;for(let i=3;i<pixels.length;i+=4)if(pixels[i])nonzero++;return {width:r.width,height:r.height,nonzero,loaded:!document.querySelector('#deck-a .play').disabled};})()`);
  await new Promise(r=>setTimeout(r,300));const screenshot=await win.webContents.capturePage();fs.writeFileSync(path.join(__dirname,'../output/detail-wave.png'),screenshot.toPNG());fs.writeFileSync(path.join(__dirname,'../output/detail-wave.json'),JSON.stringify(result,null,2));clearTimeout(timer);server.close();app.exit(result.loaded&&result.nonzero>0?0:1);
}).catch(error=>{fs.writeFileSync(path.join(__dirname,'../output/detail-wave-error.txt'),String(error.stack||error));app.exit(1)});
