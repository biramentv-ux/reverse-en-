const {app,BrowserWindow,Menu,dialog,ipcMain}=require('electron');
const path=require('node:path'),fs=require('node:fs');
const {createLocalServer}=require('./static-server.cjs');
const {NativeAudioSession}=require('./native-audio.cjs');
const {audioOnlyMediaRequest,approvedAudioPermissionCheck,
  eligibleDjHidDevices}=require('./media-permissions.cjs');
const qaProfile=process.env.VECTOR_QA_PROFILE,qaPort=Number(process.env.VECTOR_QA_PORT);
const isolated=!!qaProfile&&path.isAbsolute(qaProfile)&&Number.isInteger(qaPort)&&qaPort>=1024&&qaPort<=65535;
const PORT=isolated?qaPort:4319,ORIGIN=`http://127.0.0.1:${PORT}`;
const reportArg=process.argv.find(value=>value.startsWith('--vector-diagnostics='));
const reportPath=reportArg?.slice('--vector-diagnostics='.length);
let server,window,midiAllowed=false,microphoneAllowed=false;
const nativeAudio=new NativeAudioSession({packaged:app.isPackaged,resourcesPath:process.resourcesPath});
const report={version:app.getVersion(),pid:process.pid,origin:ORIGIN,packaged:app.isPackaged,events:[]};
function note(event,data={}){report.events.push({event,at:new Date().toISOString(),...data});if(reportPath)try{fs.writeFileSync(reportPath,JSON.stringify(report,null,2));}catch{}}

// Only the top-level authenticated local browser window can send fixed native
// deck commands. Neither web content nor external origins receive executable
// path access, file access or arbitrary subprocess control.
function trustedNativeEvent(event){
  if(!window||window.isDestroyed()||event.sender!==window.webContents)return false;
  try{return new URL(event.sender.getURL()).origin===ORIGIN;}catch{return false;}
}
ipcMain.handle('vector:native:state',event=>{
  if(!trustedNativeEvent(event))throw Error('Native status is only available to the local desktop.');
  return nativeAudio.snapshot();
});
ipcMain.handle('vector:native:control',(event,command)=>{
  if(!trustedNativeEvent(event))throw Error('Native controls are only available to the local desktop.');
  return nativeAudio.control(command);
});
function reportNativeState(){
  if(window&&!window.isDestroyed()&&!window.webContents.isDestroyed())
    window.webContents.send('vector:native:state-change',nativeAudio.snapshot());
}
function stopNativeAudio(){
  if(nativeAudio.stop()){note('native-playback-stop-requested');reportNativeState();}
}
async function playNativeWavs(){
  if(!window||window.isDestroyed())return;
  if(process.platform!=='win32'||!nativeAudio.isAvailable()){
    dialog.showErrorBox('Native WASAPI unavailable',
      'This feature needs Windows and an Electron build containing the compiled C++ WASAPI engine.');
    return;
  }
  if(nativeAudio.running){
    dialog.showErrorBox('Native WASAPI already playing','Stop native playback before loading a new session.');
    return;
  }
  const selection=await dialog.showOpenDialog(window,{
    title:'Select 1–4 local WAV decks (48 kHz, stereo PCM16/float32)',
    properties:['openFile','multiSelections'],
    filters:[{name:'WAV audio files',extensions:['wav']}]
  });
  if(selection.canceled||!selection.filePaths.length)return;
  if(selection.filePaths.length>4){
    dialog.showErrorBox('Too many tracks','Select at most 4 WAV tracks (A/B/C/D).');
    return;
  }
  const endpoints=await nativeAudio.listOutputs();
  const names=['Windows system default (stereo)',...endpoints.map(x=>x.name),'Cancel'];
  const cancelOutput=names.length-1;
  const chosen=await dialog.showMessageBox(window,{
    type:'question',title:'Choose Windows WASAPI output',
    message:'Select the physical playback device for the native four-deck WAV mixer',
    detail:'This selection applies only to VECTOR native audio. Device output remains stereo. '+
      'Master/Cue output 1–2 / 3–4, ASIO, motorized jog and DVS require '+
      'separately verified hardware routing. Windows default is not modified.',
    buttons:names,defaultId:cancelOutput,cancelId:cancelOutput,noLink:true
  });
  if(chosen.response<0||chosen.response>=cancelOutput)return;
  const endpoint=chosen.response===0?{endpointId:'',endpointName:''}:{
    endpointId:endpoints[chosen.response-1].id,
    endpointName:endpoints[chosen.response-1].name
  };
  const confirmation=await dialog.showMessageBox(window,{
    type:'warning',
    title:'Native WASAPI beta',
    message:'Start native WAV playback on the Windows default audio device?',
    detail:'Selected Windows output: '+(endpoint.endpointName||'system default')+
      '. All browser audio will be paused and muted until the native process stops. '+ 
      'Only local 48 kHz 2-channel PCM16/float32 WAV files are supported. '+
      'This standalone native output is not ASIO, scratch, DVS or a hardware-certified mix.',
    buttons:['Cancel','Start native playback'],defaultId:0,cancelId:0
  });
  if(confirmation.response!==1)return;
  const contents=window.webContents;
  try{
    await contents.executeJavaScript("window.dispatchEvent(new Event('vector-native-pause'))",true);
    contents.setAudioMuted(true);
    const status=nativeAudio.start(selection.filePaths,({code,message,report})=>{
      note('native-session-exit',{exitCode:code,frames:report?.frames_rendered??null,
        fifoUnderruns:report?.native_input_fifo_underruns??null});
      if(!window||window.isDestroyed())return;
      window.webContents.setAudioMuted(false);
      reportNativeState();
      if(code!==0)dialog.showMessageBox(window,{
        type:'warning',title:'Native playback ended',
        message,detail:'The selected format may be unsupported or the WASAPI device may not be available.',
        buttons:['OK']
      }).catch(()=>{});
    },endpoint);
    note('native-audio-start',{deckCount:status.deckCount,mode:status.mode,
      selectedOutput:!!endpoint.endpointId});
    reportNativeState();
  }catch(error){
    contents.setAudioMuted(false);
    reportNativeState();
    note('native-start-failed',{message:error.message});
    dialog.showErrorBox('Native playback could not start',error.message);
  }
}

app.enableSandbox();app.commandLine.appendSwitch('force-renderer-accessibility');
app.setPath('userData',isolated?qaProfile:path.join(app.getPath('appData'),'VECTOR DJ Studio'));
if(!app.requestSingleInstanceLock())app.quit();
else{
  app.on('second-instance',()=>{if(window){if(window.isMinimized())window.restore();window.show();window.focus();}});
  app.whenReady().then(async()=>{
    server=createLocalServer(path.join(__dirname,'..','public'));
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(PORT,'127.0.0.1',resolve);});
    note('server-listening');
    window=new BrowserWindow({width:1440,height:1000,minWidth:980,minHeight:700,title:'VECTOR DJ Studio',backgroundColor:'#101216',show:false,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,allowRunningInsecureContent:false,webviewTag:false,backgroundThrottling:false,spellcheck:false,preload:path.join(__dirname,'native-preload.cjs')}});
    const contents=window.webContents,session=contents.session;
    contents.on('page-title-updated',event=>event.preventDefault());
    contents.on('did-start-navigation',()=>stopNativeAudio());
    const local=url=>{try{return new URL(url).origin===ORIGIN;}catch{return false;}};
    session.setPermissionCheckHandler((wc,permission,requestingOrigin,details)=>
      local(requestingOrigin||wc?.getURL())&&(
        permission==='speaker-selection'||permission==='hid'||permission==='midi'&&midiAllowed||
        approvedAudioPermissionCheck(permission,details,microphoneAllowed)));
    session.setPermissionRequestHandler(async(wc,permission,callback,details)=>{
      if(!local(details.requestingUrl||wc.getURL())){callback(false);return;}
      if(permission==='speaker-selection'){callback(true);return;}
      // WebHID still requires navigator.hid.requestDevice from the local UI
      // and a separate explicit per-device native selection dialog below.
      if(permission==='hid'){callback(true);return;}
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
    // Do not auto-select devices or persist broad device permissions.
    // The session event only fires AFTER a renderer user gesture calls
    // navigator.hid.requestDevice. The Electron dialog requires a second,
    // explicit selection of a known DJ vendor (NI/AlphaTheta/Pioneer DJ).
    session.on('select-hid-device',async(event,details,callback)=>{
      event.preventDefault();
      let responded=false;
      const done=deviceId=>{
        if(responded)return;
        responded=true;
        try{callback(deviceId);}catch{/* renderer may have closed */}
      };
      const origin=details?.frame?.url||contents.getURL();
      const choices=eligibleDjHidDevices(details?.deviceList);
      if(!window||window.isDestroyed()||!local(origin)||!choices.length){
        done();return;
      }
      try{
        const buttons=[...choices.map(x=>x.name+' · USB '+
          x.vendorId.toString(16).toUpperCase()+':'+
          x.productId.toString(16).toUpperCase()),'Cancel'];
        const cancel=buttons.length-1;
        const result=await dialog.showMessageBox(window,{
          type:'question',title:'VECTOR · USB HID controller permission',
          message:'Choose a DJ hardware controller for read-only HID input capture',
          detail:'Only NI / Pioneer / AlphaTheta devices are listed. This selection '+
            'does not arm deck controls or enable HID output. '+
            'You must separately confirm any calibrated hardware mapping.',
          buttons,defaultId:cancel,cancelId:cancel,noLink:true
        });
        if(window?.isDestroyed()!==false||!local(contents.getURL())||
           result.response<0||result.response>=choices.length)done();
        else done(choices[result.response].deviceId);
      }catch{done();}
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
    window.on('closed',()=>{stopNativeAudio();microphoneAllowed=false;window=null;});
    Menu.setApplicationMenu(Menu.buildFromTemplate([{label:'File',submenu:[{label:'Play 1-4 native WAV decks (WASAPI beta)',click:()=>playNativeWavs().catch(error=>{note('native-dialog-failed',{message:error.message});dialog.showErrorBox('Native audio output selection failed',error.message);})},{label:'Stop native WASAPI playback',click:()=>stopNativeAudio()},{type:'separator'},{role:'quit'}]},{label:'View',submenu:[{role:'reload'},{type:'separator'},{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{type:'separator'},{role:'togglefullscreen'}]},{label:'Help',submenu:[{label:'About VECTOR',click:()=>dialog.showMessageBox(window,{type:'info',title:'VECTOR DJ Studio',message:`VECTOR DJ Studio ${app.getVersion()}`,detail:'Four decks. Your music, on this computer.'})}]}]));
    await window.loadURL(ORIGIN);
    // The native control panel is desktop-only: inject trusted local assets
    // AFTER the Electron preload is available, without touching web/PWA HTML,
    // offline service-worker manifests, or production browser cache.
    if(nativeAudio.isAvailable()){
      try {
        await contents.insertCSS(fs.readFileSync(path.join(__dirname,'..','public','native-controls.css'),'utf8'));
        await contents.executeJavaScript("import('/native-controls-ui.js').then(()=>true)",true);
      }catch(error){note('native-control-panel-unavailable',{message:error.message});}
    }
  }).catch(error=>{note('startup-failed',{message:error.message});dialog.showErrorBox('VECTOR could not start',error.code==='EADDRINUSE'?'Local port 4319 is already in use. Close the other application using it, then start VECTOR again.':error.message);app.quit();});
  app.on('window-all-closed',()=>app.quit());
  app.on('will-quit',()=>{stopNativeAudio();server?.closeAllConnections();server?.close();note('quit');});
}

