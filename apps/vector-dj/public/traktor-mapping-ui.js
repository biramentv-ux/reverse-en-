import {TRAKTOR_CONTROLLER_PACKS,getTraktorPack,traktorLayout,
  exportTraktorLearningPack,createReferenceMidiMap,NI_MIDI_GUIDE,NI_CONTROLLER_GUIDE} from './traktor-mapping-packs.js';

export function mountTraktorMappingPacks({document,router,connection,onError=()=>{},onStart=()=>{}}){
  if(!document?.createElement||!router||!connection)throw Error('MIDI library needs a live MIDI panel');
  const parent=document.querySelector('#midi-dialog .midi-transfer');
  if(!parent)throw Error('MIDI panel is unavailable');
  const root=document.createElement('details');
  root.id='traktor-preset-library';
  root.className='traktor-preset-library';
  root.innerHTML='<summary>TRAKTOR KONTROL · 18 MAPPING STARTER PACKS</summary>'+
    '<p>18 named NI models. Layouts are prepared, but factory MIDI notes/CC are NOT assumed; use Guided MIDI Learn on the connected controller. Native NHL/HID, jog touch, RGB LEDs, displays and ASIO are NOT supported by these packs.</p>'+
    '<label>Controller model <select id="traktor-pack-model" aria-label="Traktor controller profile"></select></label>'+
    '<p id="traktor-pack-details" role="status"></p>'+
    '<div class="traktor-pack-actions">'+
      '<button type="button" id="traktor-pack-download">Download model layout JSON</button>'+
      '<button type="button" id="traktor-pack-start">Start guided MIDI Learn</button>'+
      '<button type="button" id="traktor-pack-skip" disabled>Skip control</button>'+
      '<button type="button" id="traktor-pack-stop" disabled>Stop wizard</button>'+
      '<button type="button" id="traktor-pack-reference">Apply programmable reference CC layout</button>'+
    '</div>'+
    '<p id="traktor-pack-progress" role="status" aria-live="polite">No active mapping wizard.</p>'+
    '<p>Reference MIDI layout is a VECTOR-defined standard (buttons: notes 36–51; faders: CC 20–27, 50–51), NOT an official NI factory map. Only use it after configuring the physical controller to match. Import/export of TRAKTOR .tsi is not supported.</p>'+
    '<p><a id="traktor-pack-ni-help" target="_blank" rel="noopener noreferrer">Official NI MIDI mode guide</a> · <a id="traktor-pack-setup" target="_blank" rel="noopener noreferrer">Official controller setup</a></p>';
  parent.after(root);
  const $=s=>root.querySelector(s);
  $('#traktor-pack-ni-help').href=NI_MIDI_GUIDE;
  $('#traktor-pack-setup').href=NI_CONTROLLER_GUIDE;
  for(const pack of TRAKTOR_CONTROLLER_PACKS){
    const option=document.createElement('option');option.value=pack.id;
    option.textContent=pack.name+(pack.status==='native-protocol-required'?' (native protocol)':'');
    $('#traktor-pack-model').append(option);
  }
  let queue=[],index=0,deviceId='',downloadUrl=null;
  const status=message=>{$('#traktor-pack-progress').textContent=message;};
  const report=error=>{status(error.message);onError(error);};
  const active=()=>queue.length>0;
  const reset=()=>{
    router.cancelLearn();queue=[];index=0;deviceId='';
    $('#traktor-pack-skip').disabled=true;$('#traktor-pack-stop').disabled=true;
  };
  const current=()=>getTraktorPack($('#traktor-pack-model').value);
  function describe(){
    const pack=current(),steps=traktorLayout(pack.id);
    $('#traktor-pack-details').textContent=pack.name+' · '+pack.status+
      ' · '+steps.length+' preconfigured software targets. MIDI mode: '+pack.midiMode+
      '. Model-specific note/CC numbers require live Learn; no device has been hardware-certified.';
    $('#traktor-pack-start').disabled=pack.status!=='learn-required'||active();
    $('#traktor-pack-reference').disabled=active();
    $('#traktor-pack-download').disabled=active();
  }
  function next(){
    if(!active())return;
    if(connection.port?.id!==deviceId){
      reset();status('MIDI port changed; wizard stopped to avoid mapping another controller.');describe();return;
    }
    if(index>=queue.length){
      const count=queue.length;reset();describe();
      status('Completed '+count+' targets. Verify every control physically, then use MIDI Export to save an operational vector-midi JSON.');return;
    }
    const step=queue[index],target=router.targets.get(step.target);
    if(!target){reset();describe();status('Software control unavailable; wizard stopped.');return;}
    router.learn(step.target,{mode:'absolute',pickup:true,invert:false,step:0.01});
    $('#traktor-pack-skip').disabled=false;$('#traktor-pack-stop').disabled=false;
    status('Step '+(index+1)+'/'+queue.length+': move or press '+step.control+
      ' → '+target.label+'. MIDI Learn captures one Note/CC message; no sound is triggered during capture.');
  }
  $('#traktor-pack-model').addEventListener('change',()=>{
    if(active())reset();
    describe();status('Select a MIDI input and start guided MIDI Learn.');
  });
  $('#traktor-pack-start').addEventListener('click',()=>{
    try{
      if(!connection.port||connection.selecting)throw Error('Connect and select your MIDI controller input first.');
      const pack=current();
      if(pack.status!=='learn-required')throw Error('This model requires a native protocol, not a fabricated MIDI map.');
      if(router.mappings.length&&typeof document.defaultView?.confirm==='function'&&
        !document.defaultView.confirm('Existing mapping entries stay, but learning the same physical control can replace them. Export a backup first. Continue?'))return;
      onStart();reset();queue=traktorLayout(pack.id);deviceId=connection.port.id;index=0;
      describe();next();
    }catch(error){report(error);}
  });
  $('#traktor-pack-skip').addEventListener('click',()=>{
    if(!active())return;
    router.cancelLearn();index++;next();
  });
  $('#traktor-pack-stop').addEventListener('click',()=>{
    reset();describe();status('Guided Learn stopped. Already learned mappings remain saved.');
  });
  function download(text,filename){
    if(downloadUrl)URL.revokeObjectURL(downloadUrl);
    downloadUrl=URL.createObjectURL(new Blob([text],{type:'application/json'}));
    const a=document.createElement('a');a.href=downloadUrl;a.download=filename;
    document.body.append(a);a.click();a.remove();
  }
  $('#traktor-pack-download').addEventListener('click',()=>{
    try{
      const pack=current();
      download(exportTraktorLearningPack(pack.id),'vector-'+pack.id+'-learn-layout.json');
      status('Downloaded a layout plan, not a working .tsi or factory mapping. Use the wizard, then MIDI Export.');
    }catch(error){report(error);}
  });
  $('#traktor-pack-reference').addEventListener('click',()=>{
    try{
      const port=connection.port;
      if(!port||connection.selecting)throw Error('Connect and select an active MIDI input.');
      if(!document.defaultView.confirm('Apply VECTOR programmable MIDI reference layout? This REPLACES all existing mappings. Your controller must be configured for these exact notes and CCs. Export a backup first.'))return;
      onStart();const payload=createReferenceMidiMap({id:port.id,name:connection.inputs().find(i=>i.id===port.id)?.name||port.name||port.id});
      router.importText(payload);
      status('Programmable 2-deck reference mapping installed. Not an NI factory map: configure channel 1–2 notes 36–51, CC 20–27; channel 1 CC 50–51. Test at zero volume first.');
    }catch(error){report(error);}
  });
  describe();
  const api={
    onRouterResult(result){
      if(!active()||result?.kind!=='learned')return;
      if(result.mapping?.deviceId!==deviceId){reset();describe();status('Unexpected input; stopped.');return;}
      if(result.target!==queue[index]?.target)return;
      index++;next();
    },
    cancel(){
      if(active()){reset();describe();status('Wizard stopped because the MIDI connection changed.');}
    },
    close(){reset();if(downloadUrl)URL.revokeObjectURL(downloadUrl);}
  };
  return api;
}
