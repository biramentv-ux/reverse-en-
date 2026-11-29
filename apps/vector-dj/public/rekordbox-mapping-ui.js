import {REKORDBOX_CONTROLLER_PACKS,getRekordboxPack,rekordboxLayout,
  exportRekordboxLearningPack,createRekordboxProgrammableMap,
  matchRekordboxControllerName,REKORDBOX_COMPATIBLE_UNITS,
  REKORDBOX_MIDI_LEARN_GUIDE} from './rekordbox-mapping-packs.js';

// This module mounts the new controller library into the existing, consented
// MidiRouter UI. It neither requests MIDI permission nor sends MIDI output.
export function mountRekordboxMappingPacks({
  document,router,connection,onError=()=>{},onStart=()=>{}
}){
  if(!document?.createElement||!router||!connection)
    throw Error('rekordbox MIDI library requires the existing MIDI panel');
  const parent=document.querySelector('#traktor-preset-library')||
    document.querySelector('#midi-dialog .midi-transfer');
  if(!parent)throw Error('Mount the MIDI dialog before rekordbox model library');
  const root=document.createElement('details');
  root.id='rekordbox-preset-library';
  root.className='traktor-preset-library rekordbox-preset-library';
  root.innerHTML=
    '<summary>rekordbox / Pioneer DJ / AlphaTheta · 43 MAPPING PROFILES</summary>'+
    '<p>43 model layouts from the official rekordbox-compatible hardware list. These are VECTOR software targets, NOT factory Note/CC or HID/PRO DJ LINK plug-and-play maps. Only a controller exposing standard Web MIDI can be learned here.</p>'+
    '<div class="rbx-mapping-controls">'+
      '<label for="rbx-pack-filter">Equipment family <select id="rbx-pack-filter">'+
      '<option value="all">All 43 devices</option><option value="controller">DDJ controllers</option>'+
      '<option value="all-in-one">XDJ / all-in-one</option><option value="player">CDJ / players</option>'+
      '<option value="mixer">DJM / mixers</option></select></label>'+
      '<label for="rbx-pack-search">Search models <input id="rbx-pack-search" type="search" autocomplete="off" maxlength="60" placeholder="FLX4, GRV6, XDJ-AZ…"></label>'+
      '<label for="rbx-pack-model">Model <select id="rbx-pack-model" aria-label="rekordbox compatible hardware"></select></label>'+
    '</div>'+
    '<p id="rbx-pack-count" aria-live="polite"></p>'+
    '<p id="rbx-pack-details" role="status"></p>'+
    '<ol id="rbx-pack-preview" class="rbx-pack-preview" aria-label="Software mapping preview"></ol>'+
    '<div class="traktor-pack-actions">'+
      '<button type="button" id="rbx-pack-detect">Suggest model from selected MIDI input</button>'+
      '<button type="button" id="rbx-pack-download">Download learning layout JSON</button>'+
      '<button type="button" id="rbx-pack-start" disabled>Start guided MIDI Learn</button>'+
      '<button type="button" id="rbx-pack-skip" disabled>Skip this control</button>'+
      '<button type="button" id="rbx-pack-stop" disabled>Stop wizard</button>'+
    '</div>'+
    '<fieldset class="rbx-pack-reference"><legend>Programmable VECTOR MIDI reference (not a factory map)</legend>'+
      '<label for="rbx-pack-ref-decks">Decks <select id="rbx-pack-ref-decks">'+
      '<option value="2">2 decks A/B</option><option value="4">4 decks A/B/C/D</option></select></label>'+
      '<button type="button" id="rbx-pack-reference">Apply user-programmable Note/CC map (replaces existing)</button>'+
    '</fieldset>'+
    '<p id="rbx-pack-progress" role="status" aria-live="polite">No active guided mapping.</p>'+
    '<p>Only actual learned input messages become playable VECTOR mappings. Export working maps with MIDI Export. rekordbox native MIDI exports and PRO DJ LINK/HID mappings cannot be imported as VECTOR JSON.</p>'+
    '<p><a id="rbx-pack-source" target="_blank" rel="noopener noreferrer">Official rekordbox compatible DJ units</a> · '+
      '<a id="rbx-pack-guide" target="_blank" rel="noopener noreferrer">Official MIDI LEARN operation guide</a></p>';
  parent.after(root);
  const $=selector=>root.querySelector(selector);
  $('#rbx-pack-source').href=REKORDBOX_COMPATIBLE_UNITS;
  $('#rbx-pack-guide').href=REKORDBOX_MIDI_LEARN_GUIDE;
  let queue=[],index=0,deviceId='',downloadUrl=null;
  const active=()=>queue.length>0;
  const status=msg=>{$('#rbx-pack-progress').textContent=msg;};
  const fail=error=>{status(error.message);onError(error);};
  function current(){
    const selected=$('#rbx-pack-model').value;
    return selected?getRekordboxPack(selected):null;
  }
  function reset(){
    if(active())router.cancelLearn();
    queue=[];index=0;deviceId='';
    $('#rbx-pack-skip').disabled=true;$('#rbx-pack-stop').disabled=true;
  }
  function describe(){
    const pack=current(),steps=pack?rekordboxLayout(pack.id):[];
    $('#rbx-pack-details').textContent=pack?
      pack.name+' · '+pack.family+' · '+pack.status+' · '+
      steps.length+' software targets. '+pack.guidance:
      'No matching model. Clear the search to browse all hardware.';
    const preview=$('#rbx-pack-preview');
    preview.replaceChildren();
    for(const step of steps.slice(0,12)){
      const li=document.createElement('li');li.textContent=
        step.category+' · '+step.control+' → '+step.target;preview.append(li);
    }
    $('#rbx-pack-start').disabled=!pack||pack.status!=='learn-required'||
      !connection.port||connection.selecting||active();
    $('#rbx-pack-reference').disabled=!connection.port||connection.selecting||active();
    $('#rbx-pack-download').disabled=!pack||active();
    $('#rbx-pack-detect').disabled=!connection.port||active();
  }
  function filter(){
    const category=$('#rbx-pack-filter').value;
    const search=$('#rbx-pack-search').value.trim().toLowerCase();
    const selected=$('#rbx-pack-model').value;
    const matching=REKORDBOX_CONTROLLER_PACKS.filter(p=>
      (category==='all'||p.family===category)&&p.name.toLowerCase().includes(search));
    const select=$('#rbx-pack-model');select.replaceChildren();
    for(const pack of matching){
      const option=document.createElement('option');option.value=pack.id;
      option.textContent=pack.name+(pack.status==='protocol-gated'?' (protocol gate)':'');
      select.append(option);
    }
    if(matching.some(p=>p.id===selected))select.value=selected;
    $('#rbx-pack-count').textContent=matching.length+' / '+REKORDBOX_CONTROLLER_PACKS.length+
      ' models · '+REKORDBOX_CONTROLLER_PACKS.filter(x=>x.status==='learn-required').length+
      ' DDJ learning layouts; others are protocol-gated.';
    describe();
  }
  function next(){
    if(!active())return;
    if(connection.port?.id!==deviceId){
      reset();status('Physical MIDI input changed. Guided Learn stopped.');describe();return;
    }
    if(index>=queue.length){
      const count=queue.length;reset();describe();
      status('Completed '+count+' steps. Verify the real controller, then use MIDI Export to save the operational vector-midi v1 map.');
      return;
    }
    const step=queue[index],target=router.targets.get(step.target);
    if(!target||target.kind!==step.kind){
      reset();describe();status('VECTOR target missing or incompatible. Wizard stopped.');return;
    }
    router.learn(step.target,{mode:'absolute',pickup:true,invert:false,step:.01});
    $('#rbx-pack-skip').disabled=false;$('#rbx-pack-stop').disabled=false;
    status('Step '+(index+1)+'/'+queue.length+' · '+step.control+' → '+target.label+
      '. Press/turn that physical control. Learning does not trigger audio.');
  }
  $('#rbx-pack-filter').addEventListener('change',()=>{
    if(active())reset();
    filter();
  });
  $('#rbx-pack-search').addEventListener('input',()=>{
    if(active())reset();
    filter();
  });
  $('#rbx-pack-model').addEventListener('change',()=>{
    if(active())reset();
    describe();status('Choose a physical MIDI input and start Guided Learn.');
  });
  $('#rbx-pack-detect').addEventListener('click',()=>{
    try{
      const port=connection.port;
      if(!port)throw Error('Choose your physical MIDI input first.');
      const name=connection.inputs().find(x=>x.id===port.id)?.name||port.name||'';
      const pack=matchRekordboxControllerName(name);
      if(!pack)throw Error('No model match in this MIDI input name. Select the correct model manually.');
      $('#rbx-pack-filter').value='all';$('#rbx-pack-search').value='';
      filter();$('#rbx-pack-model').value=pack.id;describe();
      status('Suggested '+pack.name+' from the port name "'+name.slice(0,100)+
        '". This is NOT verified hardware detection or factory mapping.');
    }catch(error){fail(error);}
  });
  $('#rbx-pack-start').addEventListener('click',()=>{
    try{
      const pack=current(),port=connection.port;
      if(!pack||pack.status!=='learn-required')throw Error('This device needs a verified native/USB MIDI protocol, not a guessed mapping.');
      if(!port||connection.selecting)throw Error('Connect and select a MIDI input first.');
      if(router.mappings.length&&
         (!document.defaultView?.confirm?.('Existing MIDI maps remain, but an input reused during Learn can replace its previous assignment. Export a backup first. Continue?')))return;
      onStart();
      reset();queue=rekordboxLayout(pack.id);
      if(router.mappings.length>=128)throw Error('VECTOR MIDI mappings are full (128). Export and remove unused controls first.');
      deviceId=port.id;index=0;describe();next();
    }catch(error){reset();describe();fail(error);}
  });
  $('#rbx-pack-skip').addEventListener('click',()=>{
    if(!active())return;router.cancelLearn();index++;next();
  });
  $('#rbx-pack-stop').addEventListener('click',()=>{
    reset();describe();status('Guided Learn stopped. Captured mappings remain.');
  });
  function download(content,filename){
    if(downloadUrl)URL.revokeObjectURL(downloadUrl);
    downloadUrl=URL.createObjectURL(new Blob([content],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=downloadUrl;link.download=filename;
    document.body.append(link);link.click();link.remove();
  }
  $('#rbx-pack-download').addEventListener('click',()=>{
    try{
      const pack=current();if(!pack)throw Error('Select a model first.');
      download(exportRekordboxLearningPack(pack.id),'vector-'+pack.id+'-learn-plan.json');
      status('Downloaded software-target plan. Not a working rekordbox native mapping. Use MIDI Learn.');
    }catch(error){fail(error);}
  });
  $('#rbx-pack-reference').addEventListener('click',()=>{
    try{
      const port=connection.port;
      if(!port||connection.selecting)throw Error('Connect an active MIDI input first.');
      const decks=$('#rbx-pack-ref-decks').value==='4'?4:2;
      if(!document.defaultView?.confirm?.(
        'REPLACE all existing MIDI mappings with VECTOR programmable '+decks+
        '-deck reference? Export your current mapping first. The hardware MUST send exactly the specified Note/CC addresses; this is NOT a Pioneer DJ factory preset.'))return;
      onStart();
      reset();
      const name=connection.inputs().find(x=>x.id===port.id)?.name||port.name||port.id;
      router.importText(createRekordboxProgrammableMap({id:port.id,name},{fourDecks:decks===4}));
      describe();status('VECTOR-defined '+decks+'-deck reference imported for MIDI input '+
        name+'. Only works if this device sends the specified channel, notes 36–50 and CC 20–27, 50–51. Test at zero volume.');
    }catch(error){fail(error);}
  });
  filter();
  const api={
    onRouterResult(result){
      if(!active()||result?.kind!=='learned')return;
      if(result.mapping?.deviceId!==deviceId||result.target!==queue[index]?.target){
        reset();describe();status('Another mapping session took control; stopped to prevent conflicts.');return;
      }
      index++;next();
    },
    refresh(){describe();},
    cancel(){
      if(active()){reset();describe();status('Guided Learn stopped because the MIDI connection or mapping wizard changed.');}
    },
    get active(){return active();},
    close(){reset();if(downloadUrl)URL.revokeObjectURL(downloadUrl);}
  };
  return api;
}
