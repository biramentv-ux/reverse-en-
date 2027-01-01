import {SMART_FIELDS,SMART_OPERATORS,SmartPlaylistStore,validateSmartRule,smartPlaylistTracks,operatorsFor} from './smart-playlists.js';
// Browser-only editor. Never interpolates untrusted names into innerHTML.
export function mountSmartPlaylists({document:doc=document,getTracks,onChange,onError=()=>{}}){
  if(!getTracks||!onChange)throw Error('Smart Playlists need a music collection');
  const library=doc.querySelector('.library');
  if(!library)throw Error('Smart Playlists need a library');
  let storage=null;
  try{storage=doc.defaultView.localStorage;}catch{}
  const store=new SmartPlaylistStore(storage);
  let activeId=null,editingId=null;
  const root=doc.createElement('details');root.className='smart-playlists';root.id='smart-playlists';
  root.innerHTML='<summary>SMART PLAYLISTS · AUTO-REFRESH RULES</summary>'+
    '<p class="smart-note">Live collection rules: BPM, key, genre, rating, year, keywords, My Tags, color, date added, play count, favorite and available audio. No cloud sync or database migration. Saved in this browser.</p>'+
    '<div class="smart-toolbar"><label>SELECT <select id="smart-active" aria-label="Active smart playlist"></select></label>'+
    '<button type="button" id="smart-new">＋ NEW</button>'+
    '<button type="button" id="smart-delete" disabled>DELETE</button>'+
    '<button type="button" id="smart-export">COPY JSON</button>'+
    '<button type="button" id="smart-export-recovery" hidden>COPY ORIGINAL RECOVERY JSON</button>'+
    '<button type="button" id="smart-import">IMPORT JSON</button></div>'+
    '<div class="smart-editor"><label>NAME <input id="smart-name" maxlength="80" value="New Smart Playlist"></label>'+
    '<label>MATCH <select id="smart-match"><option value="all">ALL rules (AND)</option><option value="any">ANY rule (OR)</option></select></label>'+
    '<button type="button" id="smart-add-rule">＋ RULE</button><button type="button" id="smart-save">SAVE RULES</button>'+
    '<div id="smart-rules"></div></div>'+
    '<textarea id="smart-json" aria-label="Smart Playlists JSON transfer" placeholder="Validated Smart Playlist JSON"></textarea>'+
    '<output id="smart-status" role="status" aria-live="polite">Select a playlist or create one. Changes are not saved until SAVE RULES.</output>';
  library.before(root);
  const $=s=>root.querySelector(s),status=text=>{$('#smart-status').textContent=text;};
  function showRecovery(){
    const message=store.recoveryStatus();
    if(!message)return false;
    if(root.dataset.recovery!=='required'){
      root.dataset.recovery='required';root.open=true;activeId=null;editingId=null;
      const select=$('#smart-active'),option=doc.createElement('option');
      option.value='';option.textContent='RECOVERY REQUIRED';select.replaceChildren(option);
      for(const control of root.querySelectorAll('button,input,select'))control.disabled=true;
      const copy=$('#smart-export-recovery');copy.hidden=!store.hasRecoveryJson();copy.disabled=copy.hidden;
      $('#smart-json').value='';$('#smart-json').readOnly=true;
      status(message+' Library tracks remain available. Copy the original JSON for manual recovery; do not overwrite it.');
    }
    return true;
  }
  function reportError(error){if(!showRecovery()){status(error.message);onError(error);}}
  const unique=()=>doc.defaultView?.crypto?.randomUUID?.().replace(/-/g,'').slice(0,24)||
    'smart'+Math.random().toString(36).slice(2,15);
  const fieldSelect=doc.createElement('select'),opSelect=doc.createElement('select');
  function options(select,values,value){
    select.replaceChildren();
    values.forEach(item=>{
      const option=doc.createElement('option');option.value=item;
      option.textContent=item;select.append(option);
    });
    select.value=value;
  }
  function ruleRow(value={field:'genre',op:'contains',value:'Techno'}){
    const row=doc.createElement('div');row.className='smart-rule';
    const field=doc.createElement('select'),op=doc.createElement('select'),input=doc.createElement('input');
    const remove=doc.createElement('button');remove.type='button';remove.textContent='× REMOVE';
    field.setAttribute('aria-label','Smart playlist rule field');
    op.setAttribute('aria-label','Smart playlist rule comparison');
    input.setAttribute('aria-label','Smart playlist rule value');
    input.maxLength=160;
    options(field,SMART_FIELDS,value.field);
    const update=()=>{
      const numerical=['bpm','duration','rating','year','playCount'].includes(field.value);
      const flag=['favorite','hasAudio'].includes(field.value);
      const allowed=operatorsFor(field.value);
      const old=op.value;
      options(op,allowed,allowed.includes(old)?old:allowed[0]);
      input.disabled=flag;input.placeholder=field.value==='dateAdded'?'2027-01-01, start:end or days':field.value==='color'?'red, blue, green…':numerical?'120 or 120:145':'Text to match';
      if(flag)input.value='';
    };
    row.append(field,op,input,remove);
    field.value=value.field;
    update();
    if([...op.options].some(item=>item.value===value.op))op.value=value.op;
    input.value=value.value??'';
    field.onchange=update;
    remove.onclick=()=>{if($('#smart-rules').children.length>1)row.remove();};
    return row;
  }
  const resetEditor=(playlist=null)=>{
    editingId=playlist?.id||null;
    $('#smart-name').value=playlist?.name||'New Smart Playlist';
    $('#smart-match').value=playlist?.match||'all';
    $('#smart-rules').replaceChildren(...(playlist?.rules||[{field:'genre',op:'contains',value:'Techno'}]).map(ruleRow));
  };
  function refresh(){
    if(showRecovery())return null;
    const select=$('#smart-active'),id=activeId;
    let choices;
    try{choices=store.all();}catch(error){reportError(error);return null;}
    select.replaceChildren();
    const all=doc.createElement('option');all.value='';all.textContent='ALL TRACKS';select.append(all);
    for(const item of choices){
      const option=doc.createElement('option');option.value=item.id;
      const count=smartPlaylistTracks(getTracks(),item).length;
      option.textContent=item.name+' ('+count+')';select.append(option);
    }
    if(choices.some(p=>p.id===id))select.value=id;
    else{activeId=null;select.value='';}
    $('#smart-delete').disabled=!editingId;
    return choices.length;
  }
  $('#smart-active').onchange=()=>{
    if(showRecovery())return;
    activeId=$('#smart-active').value||null;
    resetEditor(store.get(activeId));
    refresh();onChange();
  };
  $('#smart-new').onclick=()=>{
    if(showRecovery())return;
    resetEditor();status('Define rules and save a new Smart Playlist.');
  };
  $('#smart-add-rule').onclick=()=>{
    if(showRecovery())return;
    if($('#smart-rules').children.length>=8){status('Maximum of eight rules per Smart Playlist.');return;}
    $('#smart-rules').append(ruleRow());
  };
  $('#smart-save').onclick=()=>{
    if(showRecovery())return;
    try{
      const name=$('#smart-name').value.trim(),rules=[...$('#smart-rules').children].map(row=>
        validateSmartRule({field:row.querySelectorAll('select')[0].value,
          op:row.querySelectorAll('select')[1].value,
          value:row.querySelector('input').value}));
      const saved={id:editingId||unique(),name,match:$('#smart-match').value,rules};
      store.upsert(saved);editingId=saved.id;activeId=saved.id;
      refresh();onChange();
      status('Saved '+name+'. '+smartPlaylistTracks(getTracks(),saved).length+' matching track(s).');
    }catch(error){reportError(error);}
  };
  $('#smart-delete').onclick=()=>{
    if(showRecovery())return;
    if(!editingId)return;
    try{
      store.delete(editingId);activeId=null;resetEditor();refresh();onChange();
      status('Smart Playlist deleted. Music files and crates were not modified.');
    }catch(error){reportError(error);}
  };
  $('#smart-export').onclick=()=>{
    if(showRecovery())return;
    try{$('#smart-json').value=store.exportJson();status('Copy this JSON into your backup.');}
    catch(error){reportError(error);}
  };
  $('#smart-export-recovery').onclick=()=>{
    if(!showRecovery())return;
    try{
      const original=store.exportRecoveryJson(),transfer=$('#smart-json');
      transfer.value=original;
      if(transfer.value!==original){transfer.value='';throw Error('Recovery required: this text field cannot preserve the original bytes. Saved data is unchanged; use manual storage recovery.');}
      status('Original recovery JSON copied below, unchanged. Save a separate copy before manual recovery.');
    }catch(error){status(error.message);}
  };
  $('#smart-import').onclick=()=>{
    if(showRecovery())return;
    try{
      const count=store.importJson($('#smart-json').value).length;
      activeId=null;resetEditor();refresh();onChange();
      status('Imported '+count+' Smart Playlist(s) after complete validation.');
    }catch(error){reportError(error);}
  };
  resetEditor();refresh();
  const active=()=>{
    if(showRecovery())return null;
    try{return store.get(activeId);}catch(error){reportError(error);return null;}
  };
  return {element:root,store,refresh,active,
    matches:track=>{const current=active();return !current||smartPlaylistTracks([track],current).length===1;},
    filtered:tracks=>{const current=active();return current?smartPlaylistTracks(tracks,current):tracks;}};
}
