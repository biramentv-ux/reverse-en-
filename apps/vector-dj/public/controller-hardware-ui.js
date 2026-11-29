import {learnedLedProfile,validateLedProfile,MidiLedFeedback,
  NativeInstrumentsHidProbe,AlphaThetaHidProbe,HidButtonBridge,
  NativeTraktorHidBridge} from './controller-hardware.js';
import {niHardwareCatalog,HARDWARE_GATES,NiHardwareQaStore,previewNativeFeedback}
  from './ni-hardware-acceptance.js';

export function mountControllerHardware({document,router,connection,clock,onError=()=>{}}){
  if(!document?.createElement||!router||!connection)throw Error('Hardware panel requires MIDI controls');
  const anchor=document.querySelector('#traktor-preset-library');
  if(!anchor)throw Error('Traktor profile library must mount before hardware tools');
  const root=document.createElement('details');
  root.id='vector-hardware-tools';
  root.className='traktor-preset-library';
  root.innerHTML='<summary>HARDWARE LAB · LED FEEDBACK + READ-ONLY HID</summary>'+
    '<p>LED outputs are OFF by default. Only send MIDI Note/CC after choosing a physical output and reviewing the message map. An input mapping does not prove the device accepts the same output address.</p>'+
    '<label for="vector-led-output">MIDI LED output port<select id="vector-led-output" aria-label="LED MIDI output"><option value="">No output selected</option></select></label>'+
    '<button id="vector-led-derive" type="button">Generate candidate LED routes from learned buttons</button>'+
    '<label for="vector-led-map">Review/edit LED JSON before enabling<textarea id="vector-led-map" rows="7" spellcheck="false" placeholder="Generate from MIDI Learn, or paste a validated vector-midi-led-v1 JSON profile"></textarea></label>'+
    '<div class="traktor-pack-actions">'+
      '<button id="vector-led-enable" type="button">Enable LED feedback (confirm)</button>'+
      '<button id="vector-led-disable" type="button" disabled>Disable and darken active LEDs</button>'+
      '<button id="vector-led-export" type="button">Export LED map JSON</button>'+
    '</div>'+
    '<p id="vector-led-status" role="status" aria-live="polite">LED output disabled. No MIDI Note/CC messages sent.</p>'+
    '<details class="midi-clock-panel"><summary>Native Instruments USB HID · diagnostics + calibrated native input</summary>'+
      '<p>Explicit USB permission is required. Only NI vendor ID 0x17CC can be selected. Diagnostic capture reads up to 128 input reports (maximum 64 bytes each). No HID output reports, firmware commands, decoder or audio transfer.</p>'+
      '<div class="traktor-pack-actions">'+
        '<button id="vector-hid-open" type="button">Choose NI HID device</button>'+
        '<button id="vector-hid-close" type="button" disabled>Stop HID capture</button>'+
        '<button id="vector-hid-export" type="button" disabled>Export local HID diagnostic JSON</button>'+
      '</div>'+
      '<p id="vector-hid-status" role="status" aria-live="polite">HID disconnected. No device permissions requested.</p>'+
      '<output id="vector-hid-last" aria-label="Last sampled HID report">No input reports captured.</output>'+
      '<details class="midi-clock-panel"><summary>NATIVE TRAKTOR HID BUTTON / SHIFT / JOG INPUT · OFF BY DEFAULT</summary>'+
        '<p>Use only a profile measured on your own Native Instruments controller (exact USB VID 0x17CC and PID). Native S4 MK3 uses HID, not ordinary MIDI mode. VECTOR does not guess NHL report offsets, LED packets or driver commands.</p>'+
        '<p>Calibrated jog reports drive desktop native Scratch Speed only while the native WAV session is enabled. Disarm stops scratch. Test at ZERO MASTER volume.</p>'+
        '<label>Calibrated NI USB HID profile JSON<textarea id="vector-ni-hid-map" rows="8" spellcheck="false" placeholder="vector-ni-native-hid-controls-v1: vendorId, productId, buttons, shift, jogs"></textarea></label>'+
        '<div class="traktor-pack-actions">'+
          '<button id="vector-ni-hid-arm" type="button" disabled>Arm NI native HID controls (confirm)</button>'+
          '<button id="vector-ni-hid-disarm" type="button" disabled>Disarm NI native HID controls</button>'+
        '</div>'+
        '<p id="vector-ni-hid-map-status" role="status" aria-live="polite">DISARMED · HID input is diagnostic only.</p>'+
      '</details>'+
    '</details>';
  anchor.after(root);
  // Separate opt-in Pioneer DJ / AlphaTheta read-only hardware capture.
  // Never merge this with the Native Instruments vendor filter.
  const alphaPanel=document.createElement('details');
  alphaPanel.id='alphatheta-hid-lab';alphaPanel.className='traktor-preset-library';
  alphaPanel.innerHTML='<summary>Pioneer DJ / AlphaTheta · USB HID READ-ONLY LAB</summary>'+
    '<p>Only USB vendor IDs 0x2B73 (AlphaTheta) or 0x08E4 (legacy Pioneer). Click to grant access in your browser; never scans devices or network automatically. Maximum 128 reports, 64 bytes each. No outgoing HID reports, file transfer, LAN discovery or PRO DJ LINK commands.</p>'+
    '<p>Hardware support is NOT certified. Follow current vendor firmware security notices before attempting PRO DJ LINK outside VECTOR. Capture only equipment you own or administer.</p>'+
    '<div class="traktor-pack-actions">'+
    '<button id="alphatheta-hid-open" type="button">Choose Pioneer DJ / AlphaTheta HID</button>'+
    '<button id="alphatheta-hid-close" type="button" disabled>Disconnect</button>'+
    '<button id="alphatheta-hid-export" type="button" disabled>Export read-only JSON</button></div>'+
    '<p id="alphatheta-hid-status" role="status" aria-live="polite">No access requested · read-only</p>'+
    '<output id="alphatheta-hid-last" aria-label="Most recent AlphaTheta HID report">No captured input reports.</output>'+ 
    '<details class="midi-clock-panel"><summary>OPTIONAL VERIFIED HID INPUT BUTTON MAPPING · OFF BY DEFAULT</summary>'+ 
    '<p>Only report bits from your own measured hardware. Provide VID/PID, report ID, byte offset, single-bit mask, activeHigh and a VECTOR deck button target. This is not a factory map; no output is sent. First report calibrates baseline. Stop before changing hardware.</p>'+ 
    '<label>User-created input mapping JSON<textarea id="alphatheta-hid-button-map" rows="7" spellcheck="false" placeholder="Paste vector-hid-input-buttons-v1 JSON after measuring your controller"></textarea></label>'+ 
    '<div class="traktor-pack-actions"><button id="alphatheta-hid-arm" type="button" disabled>Arm user-calibrated HID buttons (confirm)</button>'+ 
    '<button id="alphatheta-hid-disarm" type="button" disabled>Disarm HID mapping</button></div>'+ 
    '<p id="alphatheta-hid-map-status" role="status" aria-live="polite">No HID actions armed. Capturing input does not affect music.</p></details>';
  root.after(alphaPanel);
  // Device QA is a separate, non-actuating panel. It never sends proprietary
  // HID output, even if the user enters an "LED" or "motor" PASS result.
  const qaPanel=document.createElement('details');
  qaPanel.id='vector-native-hardware-qa';qaPanel.className='traktor-preset-library';
  qaPanel.innerHTML='<summary>TRAKTOR KONTROL HARDWARE QA · 18 MODELS · NO MOTOR OUTPUT</summary>'+
    '<p>Model catalog is NOT factory HID/NHL compatibility. Real motor, screens, LEDs, independent Cue and controller ASIO require measured, per-firmware evidence and safe vendor protocols. An operator PASS is not independent certification.</p>'+
    '<label>NI model<select id="vector-qa-model"></select></label>'+
    '<label>Physical firmware revision<input id="vector-qa-firmware" maxlength="80" placeholder="Enter measured firmware version"></label>'+
    '<label>Hardware acceptance gate<select id="vector-qa-gate"></select></label>'+
    '<label>Observed result<select id="vector-qa-result"><option value="blocked">Blocked / not supported</option><option value="fail">Physical test failed</option><option value="pass">Physically tested by operator</option></select></label>'+
    '<label>Physical test evidence<textarea id="vector-qa-notes" maxlength="240" rows="3" placeholder="Measured device firmware, steps, outcome, audio routing, logs or source"></textarea></label>'+
    '<div class="traktor-pack-actions">'+
      '<button type="button" id="vector-qa-record">Record observed result (confirm)</button>'+
      '<button type="button" id="vector-qa-preview">Preview virtual LED / display / jog motor · OUTPUT OFF</button>'+
      '<button type="button" id="vector-qa-export">Export hardware QA report JSON</button>'+
    '</div>'+
    '<p id="vector-qa-status" role="status" aria-live="polite">No physical hardware certified. All proprietary HID output OFF.</p>'+
    '<pre id="vector-qa-preview-status" aria-live="polite">Virtual feedback preview not started.</pre>';
  alphaPanel.after(qaPanel);
  const qa$=selector=>qaPanel.querySelector(selector);
  const store=new NiHardwareQaStore({storage:(()=>{
    try{return document.defaultView?.localStorage;}catch{return null;}
  })()});
  for(const item of niHardwareCatalog()){
    const opt=document.createElement('option');opt.value=item.id;opt.textContent=item.name;
    qa$('#vector-qa-model').append(opt);
  }
  for(const gate of HARDWARE_GATES){
    const opt=document.createElement('option');opt.value=gate.id;opt.textContent=gate.name;
    qa$('#vector-qa-gate').append(opt);
  }
  let connectedNiProductId=null;
  const qaStatus=value=>{qa$('#vector-qa-status').textContent=value;};
  const renderQa=()=>{
    const modelId=qa$('#vector-qa-model').value;
    const firmware=qa$('#vector-qa-firmware').value.trim();
    const report=store.report(modelId,connectedNiProductId??-1,firmware||'unselected');
    const model=report.model;
    qaStatus(model.name+' · '+model.inputMode+' · '+report.tested+'/'+
      report.gates.length+' operator observations for '+(connectedNiProductId===null?
      'NO connected NI device':'USB PID '+connectedNiProductId)+' / firmware '+
      (firmware||'NOT selected')+' · '+report.operatorPass+
      ' reported passes. NOT independently verified; native motor and HID display output disabled.');
  };
  let qaExportUrl=null;
  qa$('#vector-qa-model').addEventListener('change',renderQa);
  qa$('#vector-qa-firmware').addEventListener('input',renderQa);
  qa$('#vector-qa-record').addEventListener('click',()=>{
    try{
      const device=probe.device;
      if(!device||device.vendorId!==0x17cc)
        throw Error('Connect your OWN NI HID controller before recording a physical observation.');
      const input={modelId:qa$('#vector-qa-model').value,
        gate:qa$('#vector-qa-gate').value,
        result:qa$('#vector-qa-result').value,
        firmware:qa$('#vector-qa-firmware').value,
        note:qa$('#vector-qa-notes').value,
        source:'operator-measured',measuredAt:new Date().toISOString().slice(0,10),
        vendorId:device.vendorId,productId:device.productId};
      if(typeof document.defaultView?.confirm!=='function'||
         !document.defaultView.confirm('Save this MANUAL hardware observation for your connected NI controller? It is not an independent test or factory certification. Continue?'))return;
      store.record(input);renderQa();
    }catch(error){qaStatus(error.message);onError(error);}
  });
  qa$('#vector-qa-preview').addEventListener('click',()=>{
    try{
      const snapshot=previewNativeFeedback(document,{rpm:33.333,deck:'a'});
      qa$('#vector-qa-preview-status').textContent=JSON.stringify(snapshot,null,2);
      qaStatus('Simulation only: zero HID/LED/motor packets sent to physical Traktor hardware.');
    }catch(error){qaStatus(error.message);onError(error);}
  });
  qa$('#vector-qa-export').addEventListener('click',()=>{
    try{
      const report=store.report(qa$('#vector-qa-model').value,
        probe.device?.productId??null,
        qa$('#vector-qa-firmware').value.trim()||null);
      if(qaExportUrl)URL.revokeObjectURL(qaExportUrl);
      qaExportUrl=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
      const a=document.createElement('a');a.href=qaExportUrl;
      a.download='vector-ni-hardware-acceptance.json';document.body.append(a);a.click();a.remove();
      qaStatus('Exported operator QA report. Not hardware certified.');
    }catch(error){qaStatus(error.message);onError(error);}
  });
  renderQa();
  const $=selector=>root.querySelector(selector);
  const a$=selector=>alphaPanel.querySelector(selector);
  const alphaStatus=message=>{a$('#alphatheta-hid-status').textContent=message;};
  const hidBridge=new HidButtonBridge({targets:[...router.targets.values()]});
  const alphaProbe=new AlphaThetaHidProbe({
    hid:document.defaultView?.navigator?.hid||globalThis.navigator?.hid,
    onRecord:(record,count)=>{
      a$('#alphatheta-hid-last').textContent='Input #'+count+' · Report '+record.reportId+
        ' · '+record.bytes.map(x=>x.toString(16).padStart(2,'0')).join(' ')+
        (record.truncated?' · TRUNCATED':'');
      alphaStatus('Read-only input capture '+count+'/128. No output reports sent.');
      if(hidBridge.armed)hidBridge.handle(record);
    }
  });
  let alphaDownload=null;
  a$('#alphatheta-hid-open').addEventListener('click',async()=>{
    try{
      if(globalThis.isSecureContext===false)throw Error('WebHID requires HTTPS or localhost.');
      // Calling connect() synchronously from this click preserves user gesture.
      const device=await alphaProbe.connect();
      if(!device){alphaStatus('No device selected. No access granted.');return;}
      a$('#alphatheta-hid-open').disabled=true;
      a$('#alphatheta-hid-close').disabled=false;
      a$('#alphatheta-hid-export').disabled=false;
      a$('#alphatheta-hid-arm').disabled=false;
      alphaStatus('READ ONLY · '+device.name+' · VID '+device.vendorId.toString(16)+
        ' PID '+device.productId.toString(16)+' · Unverified hardware.');
    }catch(error){alphaStatus(error.message);onError(error);}
  });
  a$('#alphatheta-hid-close').addEventListener('click',async()=>{
    try{
      hidBridge.disarm();
      await alphaProbe.disconnect();
      a$('#alphatheta-hid-arm').disabled=true;
      a$('#alphatheta-hid-disarm').disabled=true;
      a$('#alphatheta-hid-map-status').textContent='Mapping disarmed.';
      a$('#alphatheta-hid-open').disabled=false;
      a$('#alphatheta-hid-close').disabled=true;
      alphaStatus('Disconnected. Captured input reports remain local until page closes.');
    }catch(error){alphaStatus(error.message);onError(error);}
  });
  a$('#alphatheta-hid-arm').addEventListener('click',()=>{
    try{
      if(!alphaProbe.device)throw Error('Select your own physical USB HID device first.');
      if(typeof document.defaultView?.confirm!=='function'||
         !document.defaultView.confirm(
           'Arm HID input bits to control REAL deck actions? Only use a tested report/offset/mask from your own device, at zero master volume. No factory mapping has been verified. Continue?'))return;
      const count=hidBridge.arm(a$('#alphatheta-hid-button-map').value,alphaProbe.device);
      a$('#alphatheta-hid-arm').disabled=true;
      a$('#alphatheta-hid-disarm').disabled=false;
      a$('#alphatheta-hid-map-status').textContent='ARMED '+count+' explicit input buttons · First received report only calibrates. No HID output.';
    }catch(error){a$('#alphatheta-hid-map-status').textContent=error.message;onError(error);}
  });
  a$('#alphatheta-hid-disarm').addEventListener('click',()=>{
    hidBridge.disarm();
    a$('#alphatheta-hid-arm').disabled=!alphaProbe.device;
    a$('#alphatheta-hid-disarm').disabled=true;
    a$('#alphatheta-hid-map-status').textContent='Input mapping disarmed; all held buttons released.';
  });
  a$('#alphatheta-hid-export').addEventListener('click',()=>{
    try{
      if(alphaDownload)URL.revokeObjectURL(alphaDownload);
      alphaDownload=URL.createObjectURL(new Blob([alphaProbe.exportText()],
        {type:'application/json'}));
      const a=document.createElement('a');
      a.href=alphaDownload;a.download='vector-alphatheta-hid-inputs.json';
      document.body.append(a);a.click();a.remove();
      alphaStatus('Raw input reports saved locally. No upload or hardware certification.');
    }catch(error){alphaStatus(error.message);onError(error);}
  });

  const status=msg=>{$('#vector-led-status').textContent=msg;};
  const hidStatus=msg=>{$('#vector-hid-status').textContent=msg;};
  const feedback=new MidiLedFeedback({document,onError});
  const niBridge=new NativeTraktorHidBridge({targets:[...router.targets.values()]});
  const probe=new NativeInstrumentsHidProbe({
    hid:document.defaultView?.navigator?.hid||globalThis.navigator?.hid,
    onRecord:(record,count)=>{
      $('#vector-hid-last').textContent='Report '+count+' · ID '+record.reportId+
        ' · '+record.bytes.map(x=>x.toString(16).padStart(2,'0')).join(' ');
      hidStatus('NI HID input · '+count+' / 128 diagnostic reports saved. No HID output.');
      if(niBridge.armed){
        try{niBridge.handle(record);}
        catch(error){niBridge.disarm();$('#vector-ni-hid-map-status').textContent=
          'DISARMED after HID input error: '+error.message;onError(error);}
      }
    }
  });
  let ledObjectUrl=null,hidObjectUrl=null;
  function download(text,name,kind){
    const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download=name;
    document.body.append(a);a.click();a.remove();
    if(kind==='hid'){if(hidObjectUrl)URL.revokeObjectURL(hidObjectUrl);hidObjectUrl=url;}
    else{if(ledObjectUrl)URL.revokeObjectURL(ledObjectUrl);ledObjectUrl=url;}
  }
  function outputs(){
    const list=connection.access?.outputs;
    return list?.values?[...list.values()].filter(x=>x.state==='connected'):[];
  }
  function refresh(){
    const select=$('#vector-led-output'),was=select.value,ports=outputs();
    select.replaceChildren();
    const placeholder=document.createElement('option');
    placeholder.value='';placeholder.textContent='Select an output deliberately';select.append(placeholder);
    for(const port of ports){
      const opt=document.createElement('option');
      opt.value=port.id;opt.textContent=[port.manufacturer,port.name].filter(Boolean).join(' · ')||port.id;
      select.append(opt);
    }
    if(ports.some(x=>x.id===was))select.value=was;
    select.disabled=!ports.length||feedback.active;
    if(feedback.active && (!connection.access||!ports.some(x=>x.id===feedback.outputId))){
      feedback.stop({darken:false}).catch(onError);
      status('LED output lost/disconnected; feedback disabled.');
    }
    $('#vector-led-enable').disabled=feedback.active||!ports.length;
    $('#vector-led-disable').disabled=!feedback.active;
    $('#vector-led-derive').disabled=!connection.port||!router.mappings.length||feedback.active;
  }
  $('#vector-led-derive').addEventListener('click',()=>{
    try{
      if(!connection.port)throw Error('Choose your physical MIDI input first');
      $('#vector-led-map').value=learnedLedProfile(router.mappings,connection.port.id);
      const json=JSON.parse($('#vector-led-map').value);
      status(json.routes.length+' candidate LED routes prepared. Review all output notes/CC against the controller specification. No MIDI was sent.');
    }catch(error){status(error.message);onError(error);}
  });
  $('#vector-led-enable').addEventListener('click',async()=>{
    try{
      if(!connection.access||!connection.port)throw Error('Connect and select a physical MIDI input first');
      const id=$('#vector-led-output').value,port=connection.access.outputs?.get(id);
      if(!id||!port||port.state!=='connected')throw Error('Choose an available MIDI output first');
      if(clock?.running&&clock.port?.id===id)throw Error('Stop MIDI Clock before using this output for LED feedback');
      const routes=validateLedProfile($('#vector-led-map').value);
      if(typeof document.defaultView?.confirm!=='function'||
         !document.defaultView.confirm('Send '+routes.length+' LED Note/CC routes to "'+
           (port.name||id)+'"? Outputs may trigger synths or other controls. This is not an NI factory map. Continue?'))
        return;
      await feedback.start(port,routes);
      status('LED feedback ACTIVE · '+routes.length+' routes · output '+(port.name||id)+'. MIDI notes/CC only; no SysEx.');
      refresh();
    }catch(error){status(error.message);onError(error);}
  });
  $('#vector-led-disable').addEventListener('click',async()=>{
    try{await feedback.stop();status('LED feedback disabled. Previously lit mapped LEDs sent OFF.');refresh();}
    catch(error){status(error.message);onError(error);}
  });
  $('#vector-led-export').addEventListener('click',()=>{
    try{
      validateLedProfile($('#vector-led-map').value);
      download($('#vector-led-map').value,'vector-led-feedback.json','led');
      status('LED output profile exported. Hardware acceptance is not implied.');
    }catch(error){status(error.message);onError(error);}
  });
  $('#vector-hid-open').addEventListener('click',async()=>{
    try{
      if(!globalThis.isSecureContext)throw Error('WebHID requires HTTPS or localhost');
      const details=await probe.connect();
      if(details){
        hidStatus('Connected read-only: '+details.productName+' · '+
          details.vendorId.toString(16)+':'+details.productId.toString(16));
        $('#vector-hid-open').disabled=true;$('#vector-hid-close').disabled=false;
        $('#vector-hid-export').disabled=false;
        $('#vector-ni-hid-arm').disabled=false;
        connectedNiProductId=details.productId;renderQa();
      }else hidStatus('No HID device selected.');
    }catch(error){hidStatus(error.message);onError(error);}
  });
  $('#vector-hid-close').addEventListener('click',async()=>{
    try{niBridge.disarm();await probe.disconnect();$('#vector-hid-open').disabled=false;
      $('#vector-hid-close').disabled=true;$('#vector-ni-hid-arm').disabled=true;
      $('#vector-ni-hid-disarm').disabled=true;
      $('#vector-ni-hid-map-status').textContent='DISARMED. Native Scratch OFF and buttons released.';
      connectedNiProductId=null;renderQa();
      hidStatus('HID disconnected; captured reports remain in memory until this page closes.');
    }catch(error){hidStatus(error.message);onError(error);}
  });
  $('#vector-ni-hid-arm').addEventListener('click',()=>{
    try{
      if(!probe.device)throw Error('Select an NI HID device before arming.');
      if(typeof document.defaultView?.confirm!=='function'||
         !document.defaultView.confirm(
           'Allow THIS measured NI HID profile to control deck buttons and native Jog/Scratch? Exact VID/PID required. Test at ZERO volume. No automatic trust or output reports. Continue?'))return;
      const result=niBridge.arm($('#vector-ni-hid-map').value,probe.device);
      $('#vector-ni-hid-arm').disabled=true;
      $('#vector-ni-hid-disarm').disabled=false;
      $('#vector-ni-hid-map-status').textContent='ARMED · '+result.buttons+
        ' buttons · '+result.jogs+' jogs · SHIFT '+(result.shift?'ON':'OFF')+
        '. First HID input calibrates; no factory offsets assumed.';
    }catch(error){$('#vector-ni-hid-map-status').textContent=error.message;onError(error);}
  });
  $('#vector-ni-hid-disarm').addEventListener('click',()=>{
    niBridge.disarm();
    $('#vector-ni-hid-arm').disabled=!probe.device;
    $('#vector-ni-hid-disarm').disabled=true;
    $('#vector-ni-hid-map-status').textContent='NI native HID DISARMED; scratch stopped.';
  });
  $('#vector-hid-export').addEventListener('click',()=>{
    try{download(probe.exportText(),'vector-ni-hid-capture.json','hid');
      hidStatus('Local diagnostic JSON downloaded. No automatic uploads or vendor commands.');}
    catch(error){hidStatus(error.message);onError(error);}
  });
  // Never leave HID scratch or a held deck button active in a background tab.
  // Visibility changes do not re-request USB permission or auto-rearm.
  const onVisibility=()=>{
    if(!document.hidden||!niBridge.armed)return;
    niBridge.disarm();
    $('#vector-ni-hid-arm').disabled=!probe.device;
    $('#vector-ni-hid-disarm').disabled=true;
    $('#vector-ni-hid-map-status').textContent=
      'DISARMED automatically when the tab was hidden; re-arm manually.';
  };
  document.addEventListener('visibilitychange',onVisibility);
  refresh();
  return {
    refresh,
    get outputId(){return feedback.outputId;},
    stop:async()=>{await feedback.stop();refresh();},
    async close(){
      document.removeEventListener('visibilitychange',onVisibility);
      hidBridge.disarm();niBridge.disarm();
      await feedback.stop();await probe.disconnect();await alphaProbe.disconnect();
      if(alphaDownload)URL.revokeObjectURL(alphaDownload);
      alphaPanel.remove();qaPanel.remove();
      if(qaExportUrl)URL.revokeObjectURL(qaExportUrl);
      if(ledObjectUrl)URL.revokeObjectURL(ledObjectUrl);
      if(hidObjectUrl)URL.revokeObjectURL(hidObjectUrl);
    },
    probe,alphaProbe,hidBridge,niBridge,feedback,qaStore:store
  };
}
