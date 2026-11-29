import {TrustedMidiControllerStore,identifyMidiController,learnedCoverage,midiSignature}
  from './midi-auto-detect.js';
import {factoryProfileForPort,installFlx4MidiMappings,FLX4_MIDI_SOURCE} from './midi-factory-profiles.js';

// Browser MIDI access is acquired exclusively by the existing user-click
// Connect MIDI button. Auto-recognition happens only AFTER permission granted.
export function mountMidiAutoDetect({document,connection,router,onError=()=>{}}){
  const row=document.querySelector('#midi-dialog .midi-connection-row');
  if(!row)throw Error('MIDI Auto Detect requires the existing MIDI dialog');
  const root=document.createElement('section');
  root.id='midi-auto-detect';root.className='midi-auto-detect';
  root.setAttribute('aria-label','Connected MIDI controller recognition and trusted mapping');
  root.innerHTML=
    '<div class="midi-auto-heading"><strong>CONTROLLER AUTO DETECT</strong><span id="midi-auto-badge">NO MIDI PERMISSION</span></div>'+
    '<p id="midi-auto-device" role="status" aria-live="polite">Connect MIDI to identify the hardware.</p>'+
    '<p id="midi-auto-coverage">No learned controls for the selected MIDI input.</p>'+
    '<p class="midi-auto-warning">Name matching is a hint, NOT a factory map, VID/PID verification or 100% hardware support. No untested factory Note/CC values will be applied.</p>'+
    '<div class="midi-auto-actions">'+
      '<button type="button" id="midi-auto-learn" disabled>Start matching Guided MIDI Learn</button>'+
      '<button type="button" id="midi-auto-factory" disabled>Apply documented DDJ-FLX4 MIDI baseline</button>'+
      '<button type="button" id="midi-auto-trust" disabled>Trust learned mapping for automatic reconnect</button>'+
      '<button type="button" id="midi-auto-restore" disabled>Restore saved mapping to selected input</button>'+
      '<button type="button" id="midi-auto-forget" disabled>Forget trusted mapping</button>'+
    '</div>'+
    '<p id="midi-factory-note">Factory-address profiles are opt-in and model-specific. No universal 100% hardware map is claimed.</p>'+
    '<label class="midi-auto-startup"><input id="midi-auto-startup" type="checkbox"> Auto-connect trusted controllers on app start ONLY when MIDI browser permission is already granted</label>'+ 
    '<p id="midi-auto-feedback" role="status" aria-live="polite">Automatic reconnection uses only mappings personally learned and trusted on this device. Explicit browser MIDI permission is always required.</p>';
  row.after(root);
  const $=selector=>root.querySelector(selector);
  const local=(()=>{try{return document.defaultView?.localStorage;}catch{return null;}})();
  const START_KEY='vector-midi-trusted-auto-start-v1';
  const store=new TrustedMidiControllerStore({storage:local});
  const enabledOnStart=local?.getItem(START_KEY)==='yes';
  $('#midi-auto-startup').checked=enabledOnStart;
  let closed=false,busy=false,restoreBusy=false;
  const current=()=>connection.port;
  const inputs=()=>connection.inputs();
  const info=()=>identifyMidiController(current()||
    (inputs().length===1?inputs()[0]:null));
  const feedback=value=>{$('#midi-auto-feedback').textContent=value;};
  function show(){
    if(closed)return;
    const port=current(),portName=port?[port.manufacturer,port.name].filter(Boolean).join(' · '):'';
    const detected=info(),has=!!port,trusted=port&&store.entry(port);
    const count=port?router.mappings.filter(m=>m.deviceId===port.id).length:0;
    const coverage=learnedCoverage(port,router,detected);
    $('#midi-auto-badge').textContent=!connection.access?'NO MIDI ACCESS':
      !has?'SCAN READY':trusted?'TRUSTED LOCAL PROFILE':
      detected?'MODEL SUGGESTED':'GENERIC MIDI';
    $('#midi-auto-device').textContent=!connection.access?
      'Click Connect MIDI to request browser permission.':
      !has?'MIDI inputs available: '+inputs().length+'. Select an input to identify its model.':
      (detected?detected.name+' · '+detected.library.toUpperCase()+' · '+detected.status:
        'Unidentified USB MIDI controller')+' · '+portName;
    $('#midi-auto-coverage').textContent=has?
      count+' live VECTOR MIDI assignments for this input'+
      (coverage.percent!==null?' · '+coverage.covered+'/'+coverage.targetCount+
        ' suggested software targets ('+coverage.percent+'%)':'')+
      '. This measures ONLY VECTOR targets, not hardware feature parity.':
      'No active MIDI input selected.';
    $('#midi-auto-learn').disabled=!has||!detected?.learningSupported||busy||!!router.learning;
    const documented=port&&factoryProfileForPort(port);
    $('#midi-auto-factory').disabled=!has||!documented||busy||
      connection.selecting||!!router.learning||
      !store.matching(inputs(),port);
    $('#midi-factory-note').textContent=documented
      ?'Manufacturer DDJ-FLX4 MIDI input table v1.0 available. Buttons, hot cues, 14-bit mixer/EQ/tempo are mapped; jog/scratch, LEDs, custom FX modes and audio routing are not certified.'
      :'No documented factory-address baseline for this input. Use Guided MIDI Learn.';
    $('#midi-auto-trust').disabled=!has||count===0||!!trusted||busy||connection.selecting;
    $('#midi-auto-restore').disabled=!has||!trusted||busy||!store.matching(inputs(),port);
    $('#midi-auto-forget').disabled=!has||!trusted||busy;
    $('#midi-auto-startup').disabled=!store.devices.length;
  }
  function restore({manual=false}={}){
    const port=current();
    if(!port||!store.entry(port))return false;
    if(!store.matching(inputs(),port))return false;
    if(router.learning||restoreBusy)return false;
    if(manual&&(router.mappings.length>0)&&
       !document.defaultView?.confirm?.(
         'Restore your own previously learned MIDI map for this device? Any old mappings for its previous port ID will be replaced. Back up custom edits first.'))return false;
    restoreBusy=true;
    try{
      const result=store.restore({
        id:port.id,name:port.name,manufacturer:port.manufacturer,
        portName:port.name
      },router,inputs());
      if(result.changed)feedback('Auto-restored '+result.count+
        ' individually learned MIDI controls. Test inputs at low volume.');
      show();return result.changed;
    }catch(error){feedback(error.message);onError(error);return false;}
    finally{restoreBusy=false;}
  }
  async function tryReconnect(){
    if(closed||busy||!connection.access||connection.selecting||current())return;
    // Let MidiConnection finish the built-in single-port auto-selection first.
    await new Promise(resolve=>document.defaultView.setTimeout(resolve,0));
    if(closed||busy||!connection.access||connection.selecting||current())return;
    const candidates=inputs().filter(x=>!!store.entry(x)&&store.matching(inputs(),x));
    if(candidates.length!==1)return; // Never choose between similar devices.
    busy=true;
    try{await connection.select(candidates[0].id);}
    catch(error){feedback('Reconnect failed: '+error.message);onError(error);}
    finally{busy=false;show();if(current())restore();}
  }
  function onChange(){
    if(closed)return;
    show();
    if(current())restore();
    else if(!busy)void tryReconnect();
  }
  function onMappings(){
    if(closed)return;
    if(!restoreBusy&&current()&&store.entry(current())){
      try{store.update(current(),router.mappings);}
      catch(error){feedback(error.message);onError(error);}
    }
    show();
  }
  function onReset(){if(!closed)show();}
  $('#midi-auto-learn').addEventListener('click',()=>{
    const p=info();
    if(!p?.learningSupported||!current())return;
    const which=p.library==='traktor'?'traktor':'rekordbox';
    const select=document.querySelector(which==='traktor'?'#traktor-pack-model':'#rbx-pack-model');
    const start=document.querySelector(which==='traktor'?'#traktor-pack-start':'#rbx-pack-start');
    const section=document.querySelector(which==='traktor'?'#traktor-preset-library':'#rekordbox-preset-library');
    if(!select||!start||!section){feedback('Guided MIDI Learn panel not available.');return;}
    if(which==='rekordbox'){
      const category=document.querySelector('#rbx-pack-filter');
      const search=document.querySelector('#rbx-pack-search');
      if(category){category.value='all';category.dispatchEvent(new document.defaultView.Event('change'));}
      if(search){search.value='';search.dispatchEvent(new document.defaultView.Event('input'));}
    }
    section.open=true;
    select.value=p.id;
    select.dispatchEvent(new document.defaultView.Event('change'));
    if(select.value!==p.id||start.disabled){
      feedback('This controller requires model-specific protocol support or explicit MIDI input selection.');
      return;
    }
    start.click();show();
    feedback('Guided learning selected for '+p.name+
      '. Touch each REAL physical control. Unknown factory addresses are never guessed.');
  });
  $('#midi-auto-startup').addEventListener('change',event=>{
    if(event.target.checked&&!store.devices.length){
      event.target.checked=false;feedback('Learn and trust a specific controller first.');return;
    }
    if(event.target.checked&&!document.defaultView?.confirm?.(
      'On future app starts, use existing GRANTED browser MIDI permission to connect your trusted console automatically, without a new prompt. Enable?')){
      event.target.checked=false;return;
    }
    try{local?.setItem(START_KEY,event.target.checked?'yes':'no');}
    catch{event.target.checked=false;feedback('Browser storage is unavailable.');return;}
    feedback(event.target.checked?'Auto connect enabled ONLY for already-authorized devices.':
      'Startup connection disabled. Manual Connect MIDI remains available.');
  });
  $('#midi-auto-trust').addEventListener('click',()=>{
    const port=current();
    if(!port||!store.matching(inputs(),port)){
      feedback('Cannot trust an ambiguous MIDI port. Disconnect duplicate models first.');return;
    }
    const count=router.mappings.filter(m=>m.deviceId===port.id).length;
    if(!count)return;
    if(!document.defaultView?.confirm?.(
      'Remember '+count+' LEARNED assignments for "'+(port.name||'MIDI controller')+
      '"? On future USB reconnects, VECTOR may rebind them automatically after you grant browser MIDI permission. This is name-based, not a cryptographic device identity. Continue?'))return;
    try{store.trust(port,router.mappings);
      feedback('Trusted locally: '+count+' learned routes. Reconnect will match this port name and restore the map without guessed factory addresses.');}
    catch(error){feedback(error.message);onError(error);}
    show();
  });
  $('#midi-auto-factory').addEventListener('click',()=>{
    const port=current();
    if(!port||!factoryProfileForPort(port)||!store.matching(inputs(),port))return;
    if(!document.defaultView?.confirm?.(
      'Apply the manufacturer-published DDJ-FLX4 MIDI input subset to this device? This REPLACES its existing MIDI mappings, preserves other devices and does not enable automatic trust. Jog/scratch, LEDs and audio interface are NOT covered. Export a backup first. Continue?'))return;
    try{
      const result=installFlx4MidiMappings({port,inputs:inputs(),router});
      feedback('Installed '+result.applied+' manufacturer-documented DDJ-FLX4 MIDI routes. Other devices kept: '+
        result.preserved+'. This is NOT 100% hardware certification; test at low master volume. Source: '+FLX4_MIDI_SOURCE);
      show();
    }catch(error){feedback(error.message);onError(error);}
  });
  $('#midi-auto-restore').addEventListener('click',()=>{restore({manual:true});show();});
  $('#midi-auto-forget').addEventListener('click',()=>{
    const port=current();if(!port)return;
    if(!document.defaultView?.confirm?.(
      'Forget automatic reconnect for this MIDI device? Current live mappings will remain until removed.'))return;
    store.forget(port);
    feedback('Trusted profile forgotten. Existing live MIDI assignments are unchanged.');
    show();
  });
  show();
  // Prior explicit opt-in + currently GRANTED permission only.
  // No new MIDI permission dialog may ever be initiated on page load.
  Promise.resolve().then(async()=>{
    if(closed||!enabledOnStart||!store.devices.length||connection.access||
       globalThis.isSecureContext!==true)return;
    const nav=document.defaultView?.navigator;
    if(!nav?.requestMIDIAccess||!nav.permissions?.query)return;
    const status=await nav.permissions.query({name:'midi',sysex:false});
    if(status.state!=='granted'||closed||connection.access)return;
    await connection.connect();
    feedback('Auto-connected using previously granted MIDI permission.');
  }).catch(error=>{feedback('Auto-connect skipped: '+error.message);onError(error);});
  return {element:root,store,onChange,onMappings,onReset,restore,show,
    dispose(){closed=true;root.remove();}};
}
