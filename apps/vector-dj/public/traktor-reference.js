// Responsive, reference-driven VECTOR presentation for every client consuming /studio/.
// Reuses real ORBIT overview canvases, four actual decks and the live library rows.
// No duplicate audio engine, mock data, copied artwork or changes to DJ commands.
export const REFERENCE_SKIN = 'traktor';
export const REFERENCE_DECKS = Object.freeze(['a','b','c','d']);
const SECTIONS = Object.freeze([
  ['Library','.library'],['Mix','.console'],['FX','#global-fx-units'],
  ['Sampler','.sampler'],['Recorder','#record']
]);
const text = value=>String(value??'').trim();
export function referenceTrackMetadata(row){
  if(!row||!row.querySelector||row.hidden)return null;
  const cells=row.querySelectorAll('td');
  const title=text(row.querySelector('.track-cell b')?.textContent);
  if(!title)return null;
  const bpmCell=cells[7];
  // BPM and key use the real library row. Never manufacture metadata or titles.
  const bpmText=text(bpmCell?.firstChild?.textContent).replace(/^~\s*/,'');
  return {
    title,artist:text(row.querySelector('.track-cell small')?.textContent)||'—',
    bpm:/^\d+(?:\.\d+)?$/.test(bpmText)?bpmText:'—',
    key:text(row.querySelector('.track-key')?.textContent).replace(/^KEY\s+/i,'')||'—',
    duration:text(cells[8]?.textContent)||'—',
    genre:text(cells[4]?.textContent)||'—',
    album:text(cells[5]?.textContent)||'—',
    source:text(cells[3]?.textContent)||'—',
    rating:text(cells[6]?.textContent)||'—',
    trackId:row.dataset?.track||''
  };
}
export function mountTraktorReference({document:doc=document,window:win=doc.defaultView}={}){
  const consoleEl=doc.querySelector('.console'),library=doc.querySelector('.library');
  const top=doc.querySelector('.topbar'),workspace=doc.querySelector('#dj-workspace');
  if(!top||!consoleEl||!library||!workspace)
    throw Error('Reference view requires the real four-deck console, library and workspace');
  if(doc.querySelector('#reference-nav'))throw Error('Reference skin already mounted');
  const listeners=[];const listen=(node,event,fn)=>{
    if(!node)return;
    node.addEventListener(event,fn);listeners.push([node,event,fn]);
  };
  const nav=doc.createElement('nav');
  nav.id='reference-nav';nav.className='reference-nav';
  nav.setAttribute('aria-label','DJ Studio quick navigation');
  for(const [label,selector] of SECTIONS){
    const button=doc.createElement('button');
    button.type='button';button.textContent=label;
    button.dataset.target=selector;
    listen(button,'click',()=>{
      const target=doc.querySelector(selector);
      if(!target)return;
      if(target.tagName==='DETAILS')target.open=true;
      // Recorder only locates the real record control, never starts recording.
      target.scrollIntoView?.({block:'start',behavior:'auto'});
      if(selector==='#record')target.focus?.({preventScroll:true});
      for(const child of nav.querySelectorAll('button')){
        child.setAttribute('aria-pressed',String(child===button));
      }
    });
    nav.append(button);
  }
  const insertBefore=top.querySelector('.session')||top.querySelector('.top-actions');
  if(insertBefore)insertBefore.before(nav);else top.append(nav);

  const inspector=doc.createElement('aside');
  inspector.id='reference-track-inspector';
  inspector.className='reference-track-inspector';
  inspector.setAttribute('aria-label','Selected track details from the real local library');
  inspector.innerHTML='<header><div class="ref-art" aria-hidden="true">♫</div>'+
    '<div><strong id="ref-track-title">No track selected</strong>'+
    '<small id="ref-track-artist">Choose a track from your library</small></div></header>'+
    '<dl>'+
      '<div><dt>BPM</dt><dd data-ref-field="bpm">—</dd></div>'+
      '<div><dt>Key</dt><dd data-ref-field="key">—</dd></div>'+
      '<div><dt>Length</dt><dd data-ref-field="duration">—</dd></div>'+
      '<div><dt>Genre</dt><dd data-ref-field="genre">—</dd></div>'+
      '<div><dt>Album</dt><dd data-ref-field="album">—</dd></div>'+
      '<div><dt>Source</dt><dd data-ref-field="source">—</dd></div>'+
      '<div><dt>Rating</dt><dd data-ref-field="rating">—</dd></div>'+
    '</dl><p class="ref-info-note">Local library metadata · no external track data</p>'+
    '<div class="ref-load-controls">'+
      '<button type="button" data-ref-load="a" disabled>LOAD A</button>'+
      '<button type="button" data-ref-load="b" disabled>LOAD B</button>'+
      '<button type="button" data-ref-load="c" disabled>LOAD C</button>'+
      '<button type="button" data-ref-load="d" disabled>LOAD D</button></div>';
  library.append(inspector);
  const tracks=library.querySelector('#tracks');
  let selected=null,selectionId='';
  function view(row){
    const value=referenceTrackMetadata(row);
    inspector.querySelector('#ref-track-title').textContent=value?.title||'No track selected';
    inspector.querySelector('#ref-track-artist').textContent=value?.artist||'Choose a track from your library';
    for(const name of ['bpm','key','duration','genre','album','source','rating']){
      inspector.querySelector('[data-ref-field="'+name+'"]').textContent=value?.[name]||'—';
    }
    inspector.dataset.hasTrack=String(!!value);
    for(const b of inspector.querySelectorAll('[data-ref-load]')){
      const actual=row?.querySelector('.load-button[data-deck="'+REFERENCE_DECKS.indexOf(b.dataset.refLoad)+'"]');
      b.disabled=!value||!actual||actual.disabled;
    }
    return value;
  }
  function choose(row){
    if(row?.hidden||!referenceTrackMetadata(row))row=null;
    if(selected&&selected!==row)selected.removeAttribute('data-ref-selected');
    selected=row;selectionId=row?.dataset.track||'';
    if(row)row.dataset.refSelected='true';
    return view(row);
  }
  function reconcile(){
    if(!tracks)return choose(null);
    const rows=[...tracks.querySelectorAll('tr')].filter(row=>!row.hidden&&referenceTrackMetadata(row));
    const restored=rows.find(row=>selectionId&&row.dataset.track===selectionId);
    return choose(restored||rows[0]||null);
  }
  listen(tracks,'click',event=>{
    const row=event.target?.closest?.('tr[data-track]');
    if(row&&tracks.contains(row))choose(row);
  });
  listen(tracks,'focusin',event=>{
    const row=event.target?.closest?.('tr[data-track]');
    if(row&&tracks.contains(row))choose(row);
  });
  listen(tracks,'vector-library-visibility-changed',reconcile);
  for(const btn of inspector.querySelectorAll('[data-ref-load]')){
    listen(btn,'click',()=>{
      const row=selected;
      const actual=row?.querySelector('.load-button[data-deck="'+REFERENCE_DECKS.indexOf(btn.dataset.refLoad)+'"]');
      if(actual&&!actual.disabled)actual.click();
    });
  }
  const Observer=win?.MutationObserver;
  const observer=Observer&&tracks?new Observer(records=>{
    if(records.some(record=>record.type==='childList'))reconcile();
  }):null;
  observer?.observe(tracks,{childList:true});
  reconcile();

  // The existing ORBIT Pro waveform overview already draws the actual audio
  // peaks and controls seeking. Only add small labels; do not synthesize waves.
  const overview=doc.querySelector('#orbit-overview');
  const metas=[];
  for(const id of REFERENCE_DECKS){
    const lane=overview?.querySelector('.orbit-lane[data-deck="'+id+'"]');
    if(!lane)continue;
    let meta=lane.querySelector('.reference-lane-meta');
    if(!meta){
      meta=doc.createElement('span');
      meta.className='reference-lane-meta';
      const strong=lane.querySelector('strong');
      if(strong)strong.after(meta);else lane.prepend(meta);
    }
    metas.push([id,meta]);
  }
  let disposed=false;
  function refresh(){
    if(disposed)return;
    for(const [id,meta]of metas){
      const deck=doc.querySelector('#deck-'+id);
      const bpm=Number(deck?.querySelector('.bpm-input')?.value);
      const valid=deck&&!deck.querySelector('.play')?.disabled&&Number.isFinite(bpm)&&bpm>=40&&bpm<=300;
      const key=text(deck?.querySelector('.musical-key-row .musical-key')?.textContent);
      meta.textContent=valid?bpm.toFixed(1)+(key?' · '+key:''):'—';
    }
    // Tracks that are re-rendered after selecting another playlist or importing
    // files retain selection by real track ID, not by row ordinal.
    if(selected&&!selected.isConnected)reconcile();
    if(selected)view(selected);
  }
  const timer=win.setInterval(refresh,900);
  refresh();
  return {nav,inspector,choose,reconcile,refresh,destroy(){
    disposed=true;win.clearInterval(timer);observer?.disconnect();
    for(const [node,type,fn] of listeners)node.removeEventListener(type,fn);
    selected?.removeAttribute('data-ref-selected');
    inspector.remove();nav.remove();
    for(const [,meta] of metas)meta.remove();
  }};
}
if(typeof document!=='undefined'&&document.querySelector('.console')){
  try{window.vectorReferenceView=mountTraktorReference({document,window});}
  catch(error){console.warn('VECTOR reference view unavailable:',error.message);}
}
