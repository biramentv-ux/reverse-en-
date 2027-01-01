import {CrateStore,CRATE_KEY,crateTracks,withCrateLock,folderPath,FOLDER_SEPARATOR} from './crate-store.js';
import {playlistM3U8,playlistText} from './m3u-library.js';
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function mountCrates({getTracks,getView,setView,onChange,notify,onError}){
  const $=s=>document.querySelector(s),selected=new Set();let store,visible=[],canReorder=false,editing=null,url=null,rowCrate=null,rowIndexes=[],rowRevision=0,rowRecoveryText=null;
  try{store=new CrateStore(localStorage);}catch{store=new CrateStore();notify('Crates storage is unavailable or invalid. Crates in this session will not be saved.');}
  const bar=document.createElement('div');bar.className='crate-bar';bar.innerHTML='<label>LIBRARY VIEW<select id="crate-view" aria-label="Library view"></select></label><button id="crate-new">＋ New crate</button><button id="crate-manage" disabled>Manage crate</button><button id="crate-backup">Backup crates</button>';
  $('.library-toolbar').after(bar);
  for(const [id,label] of [['crate-m3u8','Export M3U8'],['crate-txt','Export TXT']]){const button=document.createElement('button');button.id=id;button.textContent=label;button.disabled=true;bar.append(button);}
  const closed=new Set();
  const order=document.createElement('button');order.id='crate-order';order.textContent='Crate order';order.hidden=true;bar.append(order);
  const actions=document.createElement('div');actions.className='crate-actions';actions.hidden=true;actions.innerHTML='<strong id="crate-selection-count" role="status">0 selected</strong><select id="crate-destination" aria-label="Destination crate"></select><button id="crate-add">Add selected</button><button id="crate-remove">Remove from crate</button><button id="crate-clear-selection">Clear selection</button>';
  bar.after(actions);const hint=document.createElement('p');hint.id='crate-hint';hint.className='crate-hint';actions.after(hint);
  const nav=document.createElement('div');nav.id='crate-nav';$('.library aside nav').after(nav);
  const head=document.createElement('th');head.className='select-col';head.innerHTML='<input id="crate-select-visible" type="checkbox" aria-label="Select visible tracks">';$('.library th.number-col').after(head);
  const dialog=document.createElement('dialog');dialog.id='crate-dialog';dialog.setAttribute('aria-labelledby','crate-dialog-title');dialog.innerHTML='<div class="dialog-header"><p class="eyebrow">YOUR NEXT SET</p><button id="crate-close" aria-label="Close crate editor">×</button></div><h2 id="crate-dialog-title">New crate</h2><form id="crate-form"><label class="crate-name-label">CRATE NAME<input id="crate-name" aria-label="Crate name" maxlength="60" required autocomplete="off"></label><label class="crate-name-label">FOLDER (optional, use / for subfolders)<input id="crate-folder" aria-label="Crate folder" maxlength="130" list="crate-folders" autocomplete="off"></label><datalist id="crate-folders"></datalist><p id="crate-error" role="status"></p><div class="crate-dialog-actions"><button type="submit" class="import-button">Save crate</button><button type="button" id="crate-delete" hidden>Delete crate</button></div></form><p class="guide-note">A crate stores an ordered list of songs. Removing a song or deleting a crate keeps the audio in your main library.</p>';
  document.body.append(dialog);
  const backup=document.createElement('dialog');backup.id='crate-backup-dialog';backup.setAttribute('aria-labelledby','crate-backup-title');backup.innerHTML='<div class="dialog-header"><p class="eyebrow">TAKE YOUR SET LIST WITH YOU</p><button id="crate-backup-close" aria-label="Close crates backup">×</button></div><h2 id="crate-backup-title">Crates backup</h2><p class="guide-note">JSON contains crate names, song references and order. It does not contain audio. Restore the audio library separately on another browser. Imports merge crates by ID; an imported crate with an existing ID updates that crate. Other crates are kept.</p><button id="crate-export">Download crates JSON</button><label class="crate-name-label">PASTE A BACKUP<textarea id="crate-json" aria-label="Crates JSON" placeholder="Paste VECTOR crates JSON"></textarea></label><p id="crate-backup-feedback" role="status"></p><button id="crate-import" class="import-button">Import crates</button>';
  document.body.append(backup);
  function current(){return store.snapshot().crates.find(c=>getView()===`crate:${c.id}`)||null;}
  function report(error){$('#crate-error').textContent=error.message;$('#crate-backup-feedback').textContent=error.message;onError(error);}
  const safe=fn=>(...args)=>{try{return Promise.resolve(fn(...args)).catch(report);}catch(error){report(error);}};
  async function editRow(change){try{return await withCrateLock(change);}catch(error){onChange();throw error;}}
  function selectView(value){setView(value);onChange();}
  // Only rows actually shown after workspace filters are eligible for bulk actions.
  function displayedIds(){
    const available=new Set(visible.map(track=>track.id));
    return [...document.querySelectorAll('#tracks tr')].
      filter(row=>!row.hidden&&row.dataset.track&&available.has(row.dataset.track)).
      map(row=>row.dataset.track);
  }
  const displayedTracks=()=>new Set(displayedIds());
  function selectionState(){
    for(const id of selected)if(!getTracks().some(t=>t.id===id))selected.delete(id);
    actions.hidden=selected.size===0;$('#crate-selection-count').textContent=`${selected.size} selected`;
    $('#crate-add').disabled=selected.size===0||!$('#crate-destination').value;$('#crate-remove').disabled=!current()?.trackIds.some(id=>selected.has(id));
    const box=$('#crate-select-visible'),shown=displayedIds(),count=shown.filter(id=>selected.has(id)).length;
    box.checked=shown.length>0&&count===shown.length;
    box.indeterminate=count>0&&count<shown.length;box.disabled=shown.length===0;
  }
  function render({tracks,sort,query,filterActive=false}){
    visible=tracks;const snapshot=store.snapshot(),crates=snapshot.crates,crate=current(),destination=$('#crate-destination').value;rowCrate=crate;rowRevision=snapshot.revision;rowRecoveryText=store.recoveryText;canReorder=!!crate&&sort==='default'&&!query.trim()&&!filterActive;const known=new Set(getTracks().map(t=>t.id));rowIndexes=canReorder?crate.trackIds.flatMap((id,i)=>known.has(id)?[i]:[]):[];$('#crate-order').hidden=!crate;
    const view=$('#crate-view');view.replaceChildren();
    for(const [value,label] of [['all','All tracks'],['favorites','Favorites'],['history','Played this session'],['demo','Demo collection'],...crates.map(c=>[`crate:${c.id}`,c.name])]){const option=document.createElement('option');option.value=value;option.textContent=label;view.append(option);}view.value=getView();
    $('#crate-manage').disabled=!crate;$('#crate-m3u8').disabled=$('#crate-txt').disabled=!crate;$('#crate-destination').replaceChildren();
    for(const c of crates){const option=document.createElement('option');option.value=c.id;option.textContent=c.name;$('#crate-destination').append(option);}if(crates.some(c=>c.id===destination))$('#crate-destination').value=destination;
    nav.replaceChildren();if(crates.length){const title=document.createElement('h3');title.textContent='YOUR CRATES';nav.append(title);}
    const folders=new Map([['',nav]]);
    const folderNode=parts=>{const key=parts.join(FOLDER_SEPARATOR);let node=folders.get(key);if(node)return node;node=document.createElement('details');node.className='crate-folder';node.open=!closed.has(key);const summary=document.createElement('summary');summary.textContent=parts.at(-1);node.append(summary);const folder=node;node.addEventListener('toggle',()=>{if(folder.open)closed.delete(key);else closed.add(key);});folderNode(parts.slice(0,-1)).append(node);folders.set(key,node);return node;};
    for(const c of crates){const parts=c.name.split(FOLDER_SEPARATOR),leaf=parts.pop(),button=document.createElement('button');button.className='nav-item'+(crate?.id===c.id?' selected':'');button.setAttribute('aria-label',`Open crate ${c.name}`);const name=document.createElement('span'),count=document.createElement('span');name.textContent=leaf;count.textContent=crateTracks(c,getTracks()).length;button.append(name,count);button.onclick=()=>selectView(`crate:${c.id}`);folderNode(parts).append(button);}
    const missing=crate?crate.trackIds.length-crateTracks(crate,getTracks()).length:0;
    hint.hidden=!crate;hint.textContent=crate?`${store.storage?'Saved in this browser':'Session only'} · ${crate.trackIds.length} song reference${crate.trackIds.length===1?'':'s'}${missing?` · ${missing} audio file${missing===1?' is':'s are'} unavailable in this library`:''} · ${canReorder?'Use ↑ / ↓ to arrange, + to repeat, or × to remove one row. Selected removal removes all copies.':'Clear search and the key filter, then choose Crate order to edit individual rows. Selected removal removes all copies.'}`:'';
    selectionState();
  }
  function rowControls(track,row){const crate=rowCrate,index=rowIndexes[row]??-1;return `<td class="select-col"><div class="crate-row-tools"><input class="track-select" type="checkbox" aria-label="Select ${escape(track.title)}" ${selected.has(track.id)?'checked':''}>${crate?`<button class="crate-move" data-crate-index="${index}" data-crate-move="-1" aria-label="Move ${escape(track.title)} up" ${!canReorder||index<=0?'disabled':''}>↑</button><button class="crate-move" data-crate-index="${index}" data-crate-move="1" aria-label="Move ${escape(track.title)} down" ${!canReorder||index===crate.trackIds.length-1?'disabled':''}>↓</button><button data-crate-index="${index}" data-crate-edit="duplicate" aria-label="Repeat ${escape(track.title)} after this row" ${!canReorder?'disabled':''}>＋</button><button data-crate-index="${index}" data-crate-edit="remove" aria-label="Remove this occurrence of ${escape(track.title)}" ${!canReorder?'disabled':''}>×</button>`:''}</div></td>`;}
  $('#tracks').addEventListener('change',event=>{if(!event.target.matches('.track-select'))return;const id=event.target.closest('tr').dataset.track;if(event.target.checked)selected.add(id);else selected.delete(id);for(const row of $('#tracks').rows)if(row.dataset.track===id)row.querySelector('.track-select').checked=selected.has(id);selectionState();});
  $('#tracks').addEventListener('click',safe(async event=>{const button=event.target.closest('[data-crate-move]');if(!button||button.disabled||!canReorder)return;const id=button.closest('tr').dataset.track,direction=Number(button.dataset.crateMove),index=Number(button.dataset.crateIndex),crateId=current().id,revision=rowRevision,recoveryText=rowRecoveryText;await editRow(()=>store.moveAt(crateId,index,id,direction,revision,recoveryText));onChange();$(`#tracks [data-crate-index="${index+direction}"][data-crate-move="${direction}"]`)?.focus();}));
  $('#tracks').addEventListener('click',safe(async event=>{const button=event.target.closest('[data-crate-edit]');if(!button||button.disabled||!canReorder)return;const id=button.closest('tr').dataset.track,index=Number(button.dataset.crateIndex),operation=button.dataset.crateEdit,crateId=current().id,revision=rowRevision,recoveryText=rowRecoveryText;await editRow(()=>store.editAt(crateId,index,id,operation,revision,recoveryText));onChange();notify(operation==='duplicate'?'Track repeated after this row.':'One occurrence removed. Audio stays in your library.');}));
  $('#crate-select-visible').onchange=event=>{
    for(const id of displayedTracks())if(event.target.checked)selected.add(id);else selected.delete(id);
    onChange();
  };
  // The rekordbox workspace announces every new row-filter result. Updating
  // header state never changes the selection or invokes a destructive action.
  $('#tracks').addEventListener('vector-library-visibility-changed',selectionState);
  $('#crate-view').onchange=event=>selectView(event.target.value);$('#crate-destination').onchange=selectionState;
  $('#crate-order').onclick=()=>{$('#search').value='';selectView(getView());};
  $('#crate-clear-selection').onclick=()=>{selected.clear();onChange();};
  $('#crate-add').onclick=safe(async()=>{const id=$('#crate-destination').value,known=new Set(getTracks().map(t=>t.id)),ids=[...selected].filter(id=>known.has(id));await withCrateLock(()=>store.addTracks(id,ids));selected.clear();onChange();notify('Songs added to the crate.');});
  $('#crate-remove').onclick=safe(async()=>{const id=current().id,ids=[...selected];await withCrateLock(()=>store.removeTracks(id,ids));selected.clear();onChange();notify('Songs removed from this crate. Audio stays in your library.');});
  function edit(crate){editing=crate?.id||null;$('#crate-dialog-title').textContent=crate?'Manage crate':'New crate';const parts=crate?.name.split(FOLDER_SEPARATOR)||[''];$('#crate-name').value=parts.pop();$('#crate-folder').value=parts.join(FOLDER_SEPARATOR);const list=$('#crate-folders');list.replaceChildren();for(const folder of new Set(store.snapshot().crates.map(c=>c.name.split(FOLDER_SEPARATOR).slice(0,-1).join(FOLDER_SEPARATOR)).filter(Boolean))){const option=document.createElement('option');option.value=folder;list.append(option);}$('#crate-error').textContent='';$('#crate-delete').hidden=!crate;dialog.showModal();$('#crate-name').focus();}
  $('#crate-new').onclick=()=>edit(null);$('#crate-manage').onclick=()=>edit(current());$('#crate-close').onclick=()=>dialog.close();
  $('#crate-form').onsubmit=safe(async event=>{event.preventDefault();const id=editing,leaf=$('#crate-name').value,folder=$('#crate-folder').value,result=await withCrateLock(()=>{const name=folderPath(folder,leaf);if(id){store.rename(id,name);return id;}return store.create(name);});setView(`crate:${result}`);dialog.close();onChange();});
  $('#crate-delete').onclick=safe(async()=>{const id=editing;await withCrateLock(()=>store.remove(id));setView('all');dialog.close();onChange();notify('Crate deleted. Your songs are still in All tracks.');});
  function download(extension,type,build){
    const crate=current();if(!crate)throw new Error('Open a crate first.');
    const tracks=crateTracks(crate,getTracks());if(!tracks.length)throw new Error('This crate has no songs to export.');
    if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(new Blob([build(tracks)],{type}));
    const a=document.createElement('a');a.href=url;a.download=crate.name.replace(/[^\p{L}\p{N} ._-]+/gu,'-').slice(0,80)+extension;a.click();
    notify(`Exported ${tracks.length} songs. Audio files are not included.`);
  }
  $('#crate-m3u8').onclick=safe(()=>download('.m3u8','audio/x-mpegurl',playlistM3U8));
  $('#crate-txt').onclick=safe(()=>download('.txt','text/plain;charset=utf-8',playlistText));
  $('#crate-backup').onclick=()=>{$('#crate-backup-feedback').textContent='';backup.showModal();};$('#crate-backup-close').onclick=()=>backup.close();
  $('#crate-export').onclick=safe(()=>{if(store.storage)store.refresh();if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(new Blob([store.exportText()],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='vector-crates.json';a.click();});
  $('#crate-import').onclick=safe(async()=>{const text=$('#crate-json').value;await withCrateLock(()=>store.importText(text));onChange();$('#crate-backup-feedback').textContent='Crates imported. Audio files were not included.';});
  window.addEventListener('storage',safe(event=>{if(store.storage&&(event.key===CRATE_KEY||event.key===null)){store.refresh();onChange();}}));
  window.addEventListener('pagehide',()=>{if(url)URL.revokeObjectURL(url);});
  async function importPlaylists(playlists){
    await withCrateLock(()=>store.commit(crates=>{
      for(const playlist of playlists){
        const base=playlist.name.replace(/[\u0000-\u001f\u007f]/g,' ').split(FOLDER_SEPARATOR).map(part=>part.trim().slice(0,52).trim()).filter(Boolean).slice(-8).join(FOLDER_SEPARATOR).slice(-190)||'Imported playlist';
        let name=base,index=2;while(crates.some(c=>c.name.toLocaleLowerCase()===name.toLocaleLowerCase()))name=base+' ('+(index++)+')';
        crates.push({id:'rb-playlist-'+crypto.randomUUID(),name,trackIds:playlist.trackIds});
      }
    }));onChange();
  }
  const purge=id=>withCrateLock(()=>store.commit(crates=>{for(const crate of crates)crate.trackIds=crate.trackIds.filter(x=>x!==id);}));
  return {current,render,rowControls,importPlaylists,purge,snapshot:()=>store.snapshot(),ordered:crate=>crateTracks(crate,getTracks())};
}
