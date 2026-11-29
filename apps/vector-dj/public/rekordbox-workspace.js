// An independent layout/skin layer. Does not mutate the audio graph or re-create decks.
export const OPTIONS = Object.freeze({skin:['vector','orbit','traktor','rekordbox'],mode:['performance','prepare'],layout:['four','focus','vertical','library','compact']});
export const STORAGE_KEY='vector-dj.workspace.v1';
const DEFAULTS={skin:'traktor',mode:'performance',layout:'four'};
export function readWorkspacePreferences(storage){
  try {
    const found=JSON.parse(storage?.getItem(STORAGE_KEY)||'null');
    const prefs={...DEFAULTS};
    for(const [key,values] of Object.entries(OPTIONS))if(values.includes(found?.[key]))prefs[key]=found[key];
    return prefs;
  }catch{return {...DEFAULTS};}
}
export function mountDjWorkspace({document:doc=document,storage=null}={}){
  if(doc.querySelector('#dj-workspace'))throw Error('DJ workspace already mounted.');
  const topbar=doc.querySelector('.topbar'),tracks=doc.querySelector('#tracks');
  if(!topbar||!doc.querySelector('.console')||!tracks)throw Error('DJ workspace needs the studio shell.');
  const ui=doc.createElement('section');
  ui.id='dj-workspace';ui.className='dj-workspace';
  ui.setAttribute('aria-label','DJ workspace controls');
  ui.innerHTML='<div class="dj-workspace-options">'+
    '<strong class="dj-workspace-title">VECTOR <span>WORKSPACE</span></strong>'+
    '<label>STYLE <select id="dj-skin" aria-label="DJ interface style"><option value="vector">VECTOR Original</option><option value="orbit">ORBIT Pro · 4 Decks</option><option value="traktor">4-deck Reference · Traktor-inspired</option><option value="rekordbox">rekordbox-inspired 7</option></select></label>'+
    '<label>WORKFLOW <select id="dj-mode" aria-label="DJ workflow"><option value="performance">Performance</option><option value="prepare">Library preparation</option></select></label>'+
    '<label>LAYOUT <select id="dj-layout" aria-label="DJ workspace layout"><option value="four">4 decks + mixer</option><option value="focus">2-deck focus + decks C/D</option><option value="vertical">Vertical decks</option><option value="library">Library first</option><option value="compact">Compact 4-deck</option></select></label></div>'+
    '<div class="dj-workspace-filters" role="group" aria-label="Collection filters"><span>COLLECTION FILTER</span>'+
    '<label>BPM FROM <input id="dj-bpm-min" type="number" min="40" max="300" step="0.1" placeholder="Min" aria-label="Minimum BPM"></label>'+
    '<label>TO <input id="dj-bpm-max" type="number" min="40" max="300" step="0.1" placeholder="Max" aria-label="Maximum BPM"></label>'+
    '<label>KEY <input id="dj-key-filter" type="search" maxlength="32" placeholder="Am / 8A" aria-label="Filter by musical key"></label>'+
    '<label class="dj-filter-check"><input id="dj-loadable" type="checkbox"> Ready to load</label>'+
    '<button type="button" id="dj-clear-filters">RESET FILTERS</button>'+
    '<output id="dj-match-count" role="status" aria-live="polite"></output></div>'+
    '<p id="dj-workspace-note"></p>';
  topbar.after(ui);
  const q=id=>ui.querySelector('#'+id),prefs=readWorkspacePreferences(storage);
  const selects={skin:q('dj-skin'),mode:q('dj-mode'),layout:q('dj-layout')};
  function apply(){
    doc.body.dataset.djSkin=prefs.skin;
    doc.body.dataset.djMode=prefs.mode;
    doc.body.dataset.djLayout=prefs.layout;
    for(const [key,select]of Object.entries(selects))select.value=prefs[key];
    q('dj-workspace-note').textContent=prefs.mode==='prepare'?
      'Library-first preparation. XML import/export is available below. Pioneer USB export, PRO DJ LINK and CloudDirectPlay are NOT supported.':
      'All four live decks, the audio mixer and FX engine remain operational when layouts change.';
    try{storage?.setItem(STORAGE_KEY,JSON.stringify(prefs));}catch{}
  }
  function set(key,value){
    if(!OPTIONS[key]?.includes(value))throw RangeError('Unsupported workspace '+key);
    prefs[key]=value;apply();
  }
  for(const [key,select]of Object.entries(selects))
    select.addEventListener('change',()=>set(key,select.value));
  const filters=['dj-bpm-min','dj-bpm-max','dj-key-filter','dj-loadable'].map(q);
  function filterRows(){
    const minText=q('dj-bpm-min').value.trim(),maxText=q('dj-bpm-max').value.trim();
    const min=minText===''?null:Number(minText),max=maxText===''?null:Number(maxText);
    const key=q('dj-key-filter').value.trim().toLowerCase(),loadable=q('dj-loadable').checked;
    const valid=(min===null||Number.isFinite(min))&&(max===null||Number.isFinite(max))&&(min===null||max===null||min<=max);
    let count=0;
    for(const row of tracks.querySelectorAll('tr')){
      const source=row.querySelector('.source-tag')?.textContent||'';
      const tag=row.querySelector('.track-key');
      const trackKey=(tag?.textContent||'').replace(/^\s*KEY\s+/i,'').trim().toLowerCase();
      const bpmText=tag?.parentElement?.firstChild?.textContent||'';
      const match=bpmText.match(/\d+(?:\.\d+)?/);
      const bpm=match?Number(match[0]):null;
      const show=valid&&(!loadable||!source.includes('MISSING AUDIO'))&&
        (!key||trackKey.includes(key))&&
        (min===null||(bpm!==null&&bpm>=min))&&
        (max===null||(bpm!==null&&bpm<=max));
      row.hidden=!show;if(show)count++;
    }
    const total=tracks.querySelectorAll('tr').length;
    q('dj-match-count').textContent=valid?(count+' / '+total+' displayed'):'Invalid BPM range';
    // Crate bulk selection must use exactly the rows that remain visible.
    tracks.dispatchEvent(new doc.defaultView.Event('vector-library-visibility-changed'));
    return count;
  }
  for(const field of filters)field.addEventListener('input',filterRows);
  q('dj-loadable').addEventListener('change',filterRows);
  q('dj-clear-filters').addEventListener('click',()=>{
    for(const field of filters){if(field.type==='checkbox')field.checked=false;else field.value='';}
    filterRows();
  });
  const Observer=doc.defaultView?.MutationObserver;
  const observer=Observer?new Observer(records=>{
    if(records.some(record=>record.type==='childList'))filterRows();
  }):null;
  observer?.observe(tracks,{childList:true});
  apply();filterRows();
  return{set,filterRows,getPreferences:()=>({...prefs}),destroy:()=>{
    observer?.disconnect();ui.remove();
    for(const key of ['djSkin','djMode','djLayout'])delete doc.body.dataset[key];
  }};
}
if(typeof document!=='undefined'&&document.querySelector('.topbar')&&document.querySelector('#tracks'))
  mountDjWorkspace({document,storage:(()=>{try{return window.localStorage;}catch{return null;}})()});
