import {MidiRouter,parseMidi} from './midi-router.js';
import {MIDI_CLOCK,MIDI_CLOCK_INPUT_TIMEOUT_MS,MidiConnection,MidiClockOutput,MidiClockMonitor} from './midi-connection.js';
import {midiTargets} from './midi-targets.js';
import {mountTraktorMappingPacks} from './traktor-mapping-ui.js';
import {mountRekordboxMappingPacks} from './rekordbox-mapping-ui.js';
import {mountControllerHardware} from './controller-hardware-ui.js';
import {mountMidiAutoDetect} from './midi-auto-ui.js';
export function mountMidi({beforeConnect,notify,onError,getMasterTempo=()=>null}){
  const $=s=>document.querySelector(s),targets=midiTargets(document),byId=new Map(targets.map(t=>[t.id,t]));let lastPaint=0,exportUrl=null;
  const safe=fn=>(...args)=>Promise.resolve().then(()=>fn(...args)).catch(error=>{ $('#midi-feedback').textContent=error.message;onError(error);renderConnection();});
  let presets,rbxPresets,hardware,autoDetect;
  const router=new MidiRouter(targets,{onMappings:()=>{save();renderMappings();renderLearn();hardware?.refresh();rbxPresets?.refresh();autoDetect?.onMappings();},onResult:result=>{
    const name=byId.get(result.target)?.label||'';
    if(result.kind==='learned'){$('#midi-feedback').textContent=`Mapped ${name}. The learning message did not change the control.`;renderLearn();}
    if(result.kind==='learn-wait')$('#midi-feedback').textContent=result.reason==='cc14-pair'
      ?'Waiting for both bytes of the mapped 14-bit fader. No action will run during capture.'
      :result.reason==='cc14-incompatible'?'Use an absolute fader target for a mapped 14-bit control, or choose another physical control.'
      :'Use a button for an action, or move a CC / pitch-bend control for a fader.';
    if(result.kind==='pickup')$('#midi-feedback').textContent=`Soft takeover: move ${name} through ${Math.round(result.software*100)}%.`;
    if(result.kind==='unavailable')$('#midi-feedback').textContent=`${name} is unavailable. Load or pause the deck as needed.`;
    if(result.kind==='applied'&&performance.now()-lastPaint>32){$('#midi-feedback').textContent=`${name}${result.value===undefined?'':` · ${Math.round(result.value*100)}%`}`;lastPaint=performance.now();}
    presets?.onRouterResult(result);
    rbxPresets?.onRouterResult(result);
  }});
  const clockMonitor=new MidiClockMonitor();let lastClockPaint=0,followTimer=null,pendingClock=null,inputClockTimer=null;
  const clearInputClockTimer=()=>{if(inputClockTimer!==null){window.clearTimeout(inputClockTimer);inputClockTimer=null;}};
  const resetInputClock=()=>{clearInputClockTimer();clockMonitor.reset();};
  function armInputClockTimer(){
    if(inputClockTimer!==null||clockMonitor.lastPulse===null)return;
    const remaining=Math.max(1,MIDI_CLOCK_INPUT_TIMEOUT_MS-(performance.now()-clockMonitor.lastPulse));
    inputClockTimer=window.setTimeout(()=>{
      inputClockTimer=null;
      if(clockMonitor.expire(performance.now()))renderClock();
      else armInputClockTimer();
    },remaining);
  }
  const cancelClockStart=()=>{if(pendingClock)pendingClock.cancelled=true;};
  const stopFollowing=()=>{if(followTimer!==null){window.clearInterval(followTimer);followTimer=null;}};
  const clock=new MidiClockOutput({onState:()=>{if(!clock.running)stopFollowing();renderClock();},onError});
  const connection=new MidiConnection({onMessage:(device,data)=>{
    const clockNow=performance.now(),wasLocked=clockMonitor.locked,wasReceiving=clockMonitor.lastPulse!==null;
    if(clockMonitor.observe(data,clockNow)){
      if(clockMonitor.lastPulse===null)clearInputClockTimer();else armInputClockTimer();
      if(data[0]!==MIDI_CLOCK.pulse||wasLocked!==clockMonitor.locked||!wasReceiving||clockNow-lastClockPaint>250){
        lastClockPaint=clockNow;renderClock();
      }
    }
    try{const parsed=parseMidi(data);if(parsed&&performance.now()-lastPaint>32)$('#midi-last').textContent=`CH ${parsed.channel+1} · ${parsed.type==='pitchbend'?'Pitch bend':`${parsed.type.toUpperCase()} ${parsed.number}`} · ${parsed.raw}`;router.handle(device,data);}catch(error){onError(error);}
  },onChange:()=>{renderConnection();hardware?.refresh();rbxPresets?.refresh();autoDetect?.onChange();},onReset:id=>{autoDetect?.onReset();presets?.cancel();rbxPresets?.cancel();hardware?.stop().catch(onError);router.resetInput(id);resetInputClock();renderClock();renderLearn();},onError});
  presets=mountTraktorMappingPacks({document,router,connection,onError,onStart:()=>rbxPresets?.cancel()});
  rbxPresets=mountRekordboxMappingPacks({document,router,connection,onError,onStart:()=>presets?.cancel()});
  hardware=mountControllerHardware({document,router,connection,clock,onError});
  autoDetect=mountMidiAutoDetect({document,router,connection,onError});
  const groups=new Map();for(const target of targets){if(!groups.has(target.group)){const group=document.createElement('optgroup');group.label=target.group;groups.set(target.group,group);$('#midi-target').append(group);}const option=document.createElement('option');option.value=target.id;option.textContent=target.label;groups.get(target.group).append(option);}
  function save(){try{localStorage.setItem('vector-midi-mapping',router.exportText());}catch{notify('MIDI mapping is available for this session; browser storage is unavailable.');}}
  function renderMappings(){
    const body=$('#midi-mappings');body.replaceChildren();
    router.mappings.forEach((mapping,index)=>{
      const row=document.createElement('tr'),target=byId.get(mapping.target);
      const cells=[mapping.deviceName,`CH ${mapping.channel+1} · ${mapping.type==='pitchbend'?'Pitch bend':`${mapping.type.toUpperCase()} ${mapping.number}`}`,target.label,mapping.mode==='button'?'Press':mapping.mode==='absolute'?(mapping.pickup?'Absolute · pickup':'Absolute'):mapping.mode==='relative-twos'?'Relative · 2’s comp.':'Relative · offset'];
      for(const value of cells){const cell=document.createElement('td');cell.textContent=value;row.append(cell);}
      const cell=document.createElement('td'),remove=document.createElement('button');remove.textContent='Remove';remove.setAttribute('aria-label',`Remove mapping ${target.label}`);remove.onclick=()=>router.remove(index);cell.append(remove);row.append(cell);body.append(row);
    });
    $('#midi-empty').hidden=router.mappings.length!==0;$('#midi-count').textContent=`${router.mappings.length} mapped control${router.mappings.length===1?'':'s'}`;
  }
  function renderLearn(){
    const continuous=byId.get($('#midi-target').value)?.kind==='continuous',relative=$('#midi-mode').value!=='absolute';
    $('#midi-mode').disabled=!continuous;$('#midi-invert').disabled=!continuous;$('#midi-pickup').disabled=!continuous||relative;$('#midi-step').disabled=!continuous||!relative;
    $('#midi-learn').disabled=!connection.port||connection.selecting;$('#midi-learn').textContent=router.learning?'Listening…':'Learn control';$('#midi-cancel-learn').disabled=!router.learning;
  }
  function renderClock(){
    const select=$('#midi-clock-output'),status=$('#midi-clock-status');
    if(!select||!status)return;
    const live=connection?.access;
    if(pendingClock&&(!live||live!==pendingClock.access||pendingClock.port.state!=='connected'||live.outputs?.get(pendingClock.port.id)!==pendingClock.port))cancelClockStart();
    if(clock.running&&(!live||clock.port?.state==='disconnected')){
      clock.stop({sendStop:false});
      clock.detach();
    }
    const ports=live?.outputs?.values?[...live.outputs.values()].filter(p=>p.state==='connected'):[];
    const selected=select.value;
    select.replaceChildren();
    const placeholder=document.createElement('option');placeholder.value='';
    placeholder.textContent=ports.length?'Choose MIDI Clock output':'No MIDI outputs';
    select.append(placeholder);
    for(const port of ports){
      const opt=document.createElement('option');
      opt.value=port.id;opt.textContent=[port.manufacturer,port.name].filter(Boolean).join(' · ')||port.id;
      select.append(opt);
    }
    select.value=ports.some(port=>port.id===selected)?selected:clock.port?.id&&ports.some(p=>p.id===clock.port.id)?clock.port.id:'';
    select.disabled=!live||!ports.length||clock.running||!!pendingClock;
    $('#midi-clock-start').disabled=!live||!select.value||clock.running||!!pendingClock||document.hidden;
    $('#midi-clock-stop').disabled=!clock.running&&!pendingClock;
    $('#midi-clock-bpm').disabled=clock.running||!!pendingClock||$('#midi-clock-follow').checked;
    $('#midi-clock-follow').disabled=clock.running||!!pendingClock;
    status.textContent=clock.running?'TRANSMITTING '+clock.bpm.toFixed(2)+' BPM · '+clock.pulses+
      ' scheduled pulses · '+($('#midi-clock-follow').checked?'following SYNC MASTER BPM (tempo only)':'manual tempo'):
      pendingClock?'Clock output OFF · opening output…':live?'Clock output OFF · select a port and press START':'Clock output OFF · connect MIDI first';
    if(clockMonitor.expire(performance.now()))clearInputClockTimer();
    const incoming=clockMonitor.snapshot();
    $('#midi-clock-in').textContent=incoming.locked?
      'Clock IN: '+incoming.bpm.toFixed(2)+' BPM detected · '+(incoming.running?'RUNNING':'clock received'):
      incoming.receiving?'Clock IN: receiving pulses, measuring tempo…':'Clock IN: idle · listening only';
  }
  function renderConnection(){
    const state=connection.snapshot(),select=$('#midi-input');select.replaceChildren();const empty=document.createElement('option');empty.value='';empty.disabled=true;empty.textContent=state.inputs.length?'Choose an input':'No MIDI inputs';select.append(empty);
    for(const input of state.inputs){const option=document.createElement('option');option.value=input.id;option.textContent=input.name;select.append(option);}select.value=state.selectedId;
    select.disabled=!state.connected||!state.inputs.length||state.selecting;
    $('#midi-connect').disabled=state.pending||state.connected;$('#midi-disconnect').disabled=!state.pending&&!state.connected;$('#midi-retarget').disabled=!state.selectedId;
    $('#midi-status').textContent=state.pending?'Waiting for browser MIDI access…':state.selecting?'Opening selected MIDI input…':state.selectedId?'Receiving from selected MIDI input':state.connected?`Access ready · ${state.inputs.length} input${state.inputs.length===1?'':'s'} available`:'Not connected';
    $('#midi-indicator').textContent=state.pending?'WAIT':state.selectedId?'ON':'OFF';$('#midi-button').classList.toggle('active',!!state.selectedId);renderLearn();renderClock();
  }
  async function support(){
    if(!globalThis.isSecureContext){$('#midi-permission').textContent='MIDI needs a secure page or loopback address.';$('#midi-connect').disabled=true;return;}
    if(!navigator.requestMIDIAccess){$('#midi-permission').textContent='Web MIDI is unavailable. Try current Chrome.';$('#midi-connect').disabled=true;return;}
    try{const status=await navigator.permissions.query({name:'midi',sysex:false});$('#midi-permission').textContent={granted:'Browser permission is granted.',prompt:'Connect will ask for browser permission.',denied:'Browser permission is blocked. Change it in site settings if you want to connect.'}[status.state]||'Browser permission will be checked on Connect.';}catch{$('#midi-permission').textContent='Browser permission will be checked on Connect.';}
  }
  $('#midi-button').onclick=()=>{$('#midi-dialog').showModal();support().catch(onError);};$('#close-midi').onclick=()=>$('#midi-dialog').close();
  $('#midi-connect').onclick=safe(async()=>{$('#midi-connect').disabled=true;await beforeConnect();await connection.connect();await support();});
  $('#midi-disconnect').onclick=safe(async()=>{cancelClockStart();await hardware.stop();presets.cancel();rbxPresets.cancel();router.cancelLearn();const port=clock.port;clock.detach();await port?.close?.();await connection.disconnect();$('#midi-feedback').textContent='MIDI disconnected. Your mapping is kept.';});
  $('#midi-input').onchange=safe(async event=>{if(event.target.value){await hardware.stop();presets.cancel();rbxPresets.cancel();await connection.select(event.target.value);}});
  $('#midi-clock-output').onchange=()=>renderClock();
  $('#midi-clock-follow').onchange=()=>renderClock();
  $('#midi-clock-start').onclick=safe(async()=>{
    if(pendingClock||clock.running||document.hidden)return;
    const access=connection.access;
    if(!access)throw Error('Connect MIDI before enabling Clock output.');
    const id=$('#midi-clock-output').value;
    if(hardware?.outputId===id)throw Error('Disable LED feedback before starting MIDI Clock on this output.');
    const port=access.outputs?.get(id);
    if(!port||port.state!=='connected')throw Error('Choose a connected MIDI output.');
    const follow=$('#midi-clock-follow').checked;
    const bpm=Number(follow?getMasterTempo():$('#midi-clock-bpm').value);
    if(!Number.isFinite(bpm)||bpm<40||bpm>300)
      throw Error(follow?'Play a loaded SYNC MASTER deck at 40–300 BPM first.':'Choose a tempo from 40 to 300 BPM.');
    const attempt={access,port,cancelled:false};
    pendingClock=attempt;renderClock();
    try{
      await port.open();
      // The browser may finish opening a port after disconnect, Stop or page hide.
      if(attempt.cancelled||document.hidden||connection.access!==access||
        access.outputs?.get(id)!==port||port.state!=='connected'||$('#midi-clock-output').value!==id||
        hardware?.outputId===id){
        if(hardware?.outputId!==id){if(clock.port===port)clock.detach();await port.close();}
        return;
      }
      const currentBpm=follow?Number(getMasterTempo()):bpm;
      if(!Number.isFinite(currentBpm)||currentBpm<40||currentBpm>300){
        if(clock.port===port)clock.detach();await port.close();
        throw Error('Play a loaded SYNC MASTER deck at 40–300 BPM first.');
      }
      clock.attach(port);clock.start(currentBpm);
    }finally{pendingClock=null;renderClock();}
    if(follow&&clock.running)followTimer=window.setInterval(()=>{
      if(!clock.running){stopFollowing();return;}
      try{
        const live=Number(getMasterTempo());
        if(!Number.isFinite(live)||live<40||live>300){
          clock.stop();$('#midi-feedback').textContent='MIDI Clock stopped: SYNC MASTER is no longer playing.';
          return;
        }
        if(Math.abs(live-clock.bpm)>.04)clock.setTempo(live);
      }catch(error){clock.stop();onError(error);}
    },150);
  });
  $('#midi-clock-stop').onclick=()=>{cancelClockStart();clock.stop();renderClock();};
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){cancelClockStart();hardware?.stop().catch(onError);}
    if(document.hidden&&clock.running){
      clock.stop();$('#midi-feedback').textContent='MIDI Clock stopped because the browser tab is hidden.';
    }
    renderClock();
  });
  $('#midi-target').onchange=$('#midi-mode').onchange=()=>{router.cancelLearn();renderLearn();};
  $('#midi-learn').onclick=safe(()=>{if(!connection.port)return;if(!$('#midi-step').disabled&&!$('#midi-step').checkValidity())throw new Error('Encoder step must be between 0.1% and 10%.');router.learn($('#midi-target').value,{mode:$('#midi-mode').value,pickup:$('#midi-pickup').checked,invert:$('#midi-invert').checked,step:$('#midi-step').disabled?.01:Number($('#midi-step').value)/100});$('#midi-feedback').textContent='Touch the physical control to map it. No action will run during capture.';renderLearn();});
  $('#midi-cancel-learn').onclick=()=>{router.cancelLearn();$('#midi-feedback').textContent='Learning canceled.';renderLearn();};
  $('#midi-export').onclick=()=>{if(exportUrl)URL.revokeObjectURL(exportUrl);exportUrl=URL.createObjectURL(new Blob([router.exportText()],{type:'application/json'}));const link=document.createElement('a');link.href=exportUrl;link.download='vector-midi-mapping.json';link.click();};
  $('#midi-import').onclick=safe(()=>{const selected=connection.inputs().find(input=>input.id===connection.port?.id);if($('#midi-retarget').checked&&!selected)throw new Error('Select a connected MIDI input before retargeting.');router.importText($('#midi-json').value,$('#midi-retarget').checked?selected:null);$('#midi-feedback').textContent='Mapping imported and saved in this browser.';});
  try{const stored=localStorage.getItem('vector-midi-mapping');if(stored)router.importText(stored);}catch{notify('Saved MIDI mapping could not be loaded. Connect and learn controls again.');}
  renderMappings();renderConnection();window.addEventListener('pagehide',()=>{resetInputClock();cancelClockStart();autoDetect.dispose();hardware.close().catch(onError);presets.close();rbxPresets.close();clock.detach();connection.disconnect().catch(onError);if(exportUrl)URL.revokeObjectURL(exportUrl);});
  return {disconnect:async()=>{resetInputClock();cancelClockStart();presets.cancel();rbxPresets.cancel();await hardware.close();const port=clock.port;clock.detach();await port?.close?.();await connection.disconnect();},clock,clockMonitor};
}

