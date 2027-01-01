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
    '<button type="button" id="smart-import">IMPORT JSON</button></div>'+
    '<div class="smart-editor"><label>NAME <input id="smart-name" maxlength="80" value="New Smart Playlist"></label>'+
    '<label>MATCH <select id="smart-match"><option value="all">ALL rules (AND)</option><option value="any">ANY rule (OR)</option></select></label>'+
    '<button type="button" id="smart-add-rule">＋ RULE</button><button type="button" id="smart-save">SAVE RULES</button>'+
    '<div id="smart-rules"></div></div>'+
    '<textarea id="smart-json" aria-label="Smart Playlists JSON transfer" placeholder="Validated Smart Playlist JSON"></textarea>'+
    '<output id="smart-status" role="status" aria-live="polite">Select a playlist or create one. Changes are not saved until SAVE RULES.</output>';
  library.before(root);
  const $=s=>root.querySelector(s),status=text=>{$('#smart-status').textContent=text;};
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
    const select=$('#smart-active');
    const choices=store.all(),id=activeId;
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
    activeId=$('#smart-active').value||null;
    resetEditor(store.get(activeId));
    refresh();onChange();
  };
  $('#smart-new').onclick=()=>{
    resetEditor();status('Define rules and save a new Smart Playlist.');
  };
  $('#smart-add-rule').onclick=()=>{
    if($('#smart-rules').children.length>=8){status('Maximum of eight rules per Smart Playlist.');return;}
    $('#smart-rules').append(ruleRow());
  };
  $('#smart-save').onclick=()=>{
    try{
      const name=$('#smart-name').value.trim(),rules=[...$('#smart-rules').children].map(row=>
        validateSmartRule({field:row.querySelectorAll('select')[0].value,
          op:row.querySelectorAll('select')[1].value,
          value:row.querySelector('input').value}));
      const saved={id:editingId||unique(),name,match:$('#smart-match').value,rules};
      store.upsert(saved);editingId=saved.id;activeId=saved.id;
      refresh();onChange();
      status('Saved '+name+'. '+smartPlaylistTracks(getTracks(),saved).length+' matching track(s).');
    }catch(error){status(error.message);onError(error);}
  };
  $('#smart-delete').onclick=()=>{
    if(!editingId)return;
    try{
      store.delete(editingId);activeId=null;resetEditor();refresh();onChange();
      status('Smart Playlist deleted. Music files and crates were not modified.');
    }catch(error){status(error.message);onError(error);}
  };
  $('#smart-export').onclick=()=>{
    $('#smart-json').value=store.exportJson();status('Copy this JSON into your backup.');
  };
  $('#smart-import').onclick=()=>{
    try{
      const count=store.importJson($('#smart-json').value).length;
      activeId=null;resetEditor();refresh();onChange();
      status('Imported '+count+' Smart Playlist(s) after complete validation.');
    }catch(error){status(error.message);onError(error);}
  };
  resetEditor();refresh();
  return {element:root,store,refresh,
    active:()=>store.get(activeId),
    matches:track=>!activeId||!store.get(activeId)||smartPlaylistTracks([track],store.get(activeId)).length===1,
    filtered:tracks=>{const current=store.get(activeId);return current?smartPlaylistTracks(tracks,current):tracks;}};
}
