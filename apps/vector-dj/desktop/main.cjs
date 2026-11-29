const {app,BrowserWindow,Menu,dialog}=require('electron');
const path=require('node:path'),fs=require('node:fs');
const {createLocalServer}=require('./static-server.cjs');
const {audioOnlyMediaRequest,approvedAudioPermissionCheck}=require('./media-permissions.cjs');
const qaProfile=process.env.VECTOR_QA_PROFILE,qaPort=Number(process.env.VECTOR_QA_PORT);
const isolated=!!qaProfile&&path.isAbsolute(qaProfile)&&Number.isInteger(qaPort)&&qaPort>=1024&&qaPort<=65535;
const PORT=isolated?qaPort:4319,ORIGIN=`http://127.0.0.1:${PORT}`;
const reportArg=process.argv.find(value=>value.startsWith('--vector-diagnostics='));
const reportPath=reportArg?.slice('--vector-diagnostics='.length);
let server,window,midiAllowed=false,microphoneAllowed=false;
const report={version:app.getVersion(),pid:process.pid,origin:ORIGIN,packaged:app.isPackaged,events:[]};
function note(event,data={}){report.events.push({event,at:new Date().toISOString(),...data});if(reportPath)try{fs.writeFileSync(reportPath,JSON.stringify(report,null,2));}catch{}}
app.enableSandbox();app.commandLine.appendSwitch('force-renderer-accessibility');
app.setPath('userData',isolated?qaProfile:path.join(app.getPath('appData'),'VECTOR DJ Studio'));
if(!app.requestSingleInstanceLock())app.quit();
else{
  app.on('second-instance',()=>{if(window){if(window.isMinimized())window.restore();window.show();window.focus();}});
  app.whenReady().then(async()=>{
    server=createLocalServer(path.join(__dirname,'..','public'));
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(PORT,'127.0.0.1',resolve);});
    note('server-listening');
    window=new BrowserWindow({width:1440,height:1000,minWidth:980,minHeight:700,title:'VECTOR DJ Studio',backgroundColor:'#101216',show:false,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,allowRunningInsecureContent:false,webviewTag:false,backgroundThrottling:false,spellcheck:false}});
    const contents=window.webContents,session=contents.session;
    contents.on('page-title-updated',event=>event.preventDefault());
    const local=url=>{try{return new URL(url).origin===ORIGIN;}catch{return false;}};
    session.setPermissionCheckHandler((wc,permission,requestingOrigin,details)=>
      local(requestingOrigin||wc?.getURL())&&(
        permission==='speaker-selection'||permission==='midi'&&midiAllowed||
        approvedAudioPermissionCheck(permission,details,microphoneAllowed)));
    session.setPermissionRequestHandler(async(wc,permission,callback,details)=>{
      if(!local(details.requestingUrl||wc.getURL())){callback(false);return;}
      if(permission==='speaker-selection'){callback(true);return;}
      if(permission==='media'){
        // Browser requests must be for microphone/line IN only. Camera and
        // display capture are never authorized; the DVS panel calls
        // getUserMedia only after the operator clicks START MONITOR.
        if(!audioOnlyMediaRequest(permission,details)){callback(false);return;}
        try{
          if(!microphoneAllowed){
            const response=await dialog.showMessageBox(window,{
              type:'question',title:'VECTOR DVS line input',
              message:'Allow VECTOR to monitor your local audio input?',
              detail:'Used only for independent quadrature diagnostics and optional REL tempo follow. The input is muted from master/headphones. Microphone permission lasts for this application session; STOP INPUT closes the capture tracks.',
              buttons:['Deny audio input','Allow audio input'],defaultId:0,cancelId:0
            });
            microphoneAllowed=response.response===1;
          }
          callback(microphoneAllowed);
        }catch{callback(false);}
        return;
      }
      if(permission!=='midi'){callback(false);return;}
      try{if(!midiAllowed){const response=await dialog.showMessageBox(window,{type:'question',title:'Connect MIDI',message:'Allow VECTOR to receive messages from local MIDI devices?',detail:'Receive-only controls. SysEx and MIDI output are not used. Permission lasts for this app session.',buttons:['Keep disconnected','Allow MIDI'],defaultId:0,cancelId:0});midiAllowed=response.response===1;}callback(midiAllowed);}catch{callback(false);}
    });
    contents.setWindowOpenHandler(()=>({action:'deny'}));
    contents.on('will-navigate',(event,url)=>{if(!local(url))event.preventDefault();});
    contents.on('will-redirect',(event,url)=>{if(!local(url))event.preventDefault();});
    contents.on('will-attach-webview',event=>event.preventDefault());
    contents.on('render-process-gone',(_event,details)=>note('renderer-gone',{reason:details.reason}));
    contents.on('did-fail-load',(_event,code,description)=>note('load-failed',{code,description}));
    contents.on('did-finish-load',()=>note('renderer-loaded',{url:contents.getURL(),preferences:{nodeIntegration:contents.getLastWebPreferences().nodeIntegration,contextIsolation:contents.getLastWebPreferences().contextIsolation,sandbox:contents.getLastWebPreferences().sandbox}}));
    contents.on('will-prevent-unload',event=>{const answer=dialog.showMessageBoxSync(window,{type:'question',title:'Recording not discarded',message:'Keep this window open to finish or save your recording?',detail:'Closing the window removes the in-app recording.',buttons:['Keep window open','Close window'],defaultId:0,cancelId:0});if(answer===1)event.preventDefault();});
    window.once('ready-to-show',()=>{window.show();note('window-shown');});
    window.on('closed',()=>{microphoneAllowed=false;window=null;});
    Menu.setApplicationMenu(Menu.buildFromTemplate([{label:'File',submenu:[{role:'quit'}]},{label:'View',submenu:[{role:'reload'},{type:'separator'},{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{type:'separator'},{role:'togglefullscreen'}]},{label:'Help',submenu:[{label:'About VECTOR',click:()=>dialog.showMessageBox(window,{type:'info',title:'VECTOR DJ Studio',message:`VECTOR DJ Studio ${app.getVersion()}`,detail:'Four decks. Your music, on this computer.'})}]}]));
    await window.loadURL(ORIGIN);
  }).catch(error=>{note('startup-failed',{message:error.message});dialog.showErrorBox('VECTOR could not start',error.code==='EADDRINUSE'?'Local port 4319 is already in use. Close the other application using it, then start VECTOR again.':error.message);app.quit();});
  app.on('window-all-closed',()=>app.quit());
  app.on('will-quit',()=>{server?.closeAllConnections();server?.close();note('quit');});
}

