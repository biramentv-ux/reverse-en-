// VECTOR DJ 7-style original performance surface. These are native VECTOR DOM
// controls and analyzed user-file waveforms, not copied artwork or a second
// audio engine. Rekordbox layout names describe screen arrangement only.
import {referenceTrackMetadata} from './traktor-reference.js';

export const RB7_LAYOUTS=Object.freeze([
  'four-horizontal','four-vertical','two-horizontal','two-vertical','browse'
]);
export const RB7_MODES=Object.freeze(['performance','export']);
export const RB7_DENSITIES=Object.freeze(['compact','comfortable']);
export const RB7_KEY='vector.rb7.workspace.v1';
const DECKS=Object.freeze(['a','b','c','d']);
const safe=value=>String(value??'').trim();
export function readRb7Preferences(storage){
  const defaults={mode:'performance',layout:'four-horizontal',density:'compact'};
  try{
    const raw=storage?.getItem(RB7_KEY);
    if(!raw||raw.length>350)return {...defaults};
    const value=JSON.parse(raw);
    const result={...defaults};
    for(const [key,allowed] of Object.entries({
      mode:RB7_MODES,layout:RB7_LAYOUTS,density:RB7_DENSITIES
    }))if(allowed.includes(value?.[key]))result[key]=value[key];
    return result;
  }catch{return {...defaults};}
}
export function mountRb7Workspace({document:doc=document,window:win=doc.defaultView,storage=null}={}){
  const workspace=doc.querySelector('#dj-workspace'),overview=doc.querySelector('#orbit-overview');
  const mixer=doc.querySelector('.console>.mixer'),library=doc.querySelector('.library');
  const tracks=doc.querySelector('#tracks');
  if(!workspace||!overview||!mixer||!library||!tracks||
     !DECKS.every(id=>doc.querySelector('#deck-'+id)))
    throw Error('Rekordbox workspace requires the real four-deck studio, overview and library');
  if(doc.querySelector('#rb7-workspace'))throw Error('Rekordbox 7 workspace already mounted');
  const state=readRb7Preferences(storage);
  const listeners=[],listen=(node,event,handler)=>{
    if(!node)return;
    node.addEventListener(event,handler);listeners.push([node,event,handler]);
  };
  const head=doc.createElement('section');
  head.id='rb7-workspace';head.className='rb7-workspace';
  head.setAttribute('aria-label','Rekordbox-inspired DJ workspace navigation and controls');
  head.innerHTML=[
    '<div class="rb7-primary">',
    '<div class="rb7-product"><span class="rb7-icon" aria-hidden="true">◫</span><span>VECTOR <b>PERFORMANCE</b></span><small>7 STYLE / ORIGINAL UI</small></div>',
    '<div class="rb7-mode-group" role="group" aria-label="Rekordbox-style workflow">',
    '<button type="button" data-rb7-mode="performance" aria-pressed="false">PERFORMANCE</button>',
    '<button type="button" data-rb7-mode="export" aria-pressed="false">EXPORT / PREPARE</button></div>',
    '<label class="rb7-select-label">LAYOUT <select id="rb7-layout" aria-label="Deck and waveform layout">',
    '<option value="four-horizontal">4 DECK · HORIZONTAL</option>',
    '<option value="four-vertical">4 DECK · VERTICAL</option>',
    '<option value="two-horizontal">2 DECK · HORIZONTAL</option>',
    '<option value="two-vertical">2 DECK · VERTICAL</option>',
    '<option value="browse">FULL BROWSER</option></select></label>',
    '<label class="rb7-select-label">BROWSER <select id="rb7-density" aria-label="Track browser density">',
    '<option value="compact">COMPACT</option><option value="comfortable">COMFORTABLE</option></select></label>',
    '<div class="rb7-quick" role="group" aria-label="Actual VECTOR panels">',
    '<button type="button" data-rb7-action="fx">BEAT FX</button>',
    '<button type="button" data-rb7-action="sampler">SAMPLER</button>',
    '<button type="button" data-rb7-action="midi">MIDI MAP</button>',
    '<button type="button" data-rb7-action="search">SEARCH</button></div>',
    '</div>',
    '<div class="rb7-status-line"><span class="rb7-local"><i aria-hidden="true"></i> LOCAL AUDIO ENGINE</span>',
    '<span>WAVEFORM <label><select id="rb7-wave-color" aria-label="Actual waveform palette">',
    '<option value="spectrum">SPECTRUM*</option><option value="ultraviolet">ULTRAVIOLET</option>',
    '<option value="infrared">INFRARED</option><option value="xray">X-RAY</option>',
    '</select></label></span>',
    '<span class="rb7-hint">Spectrum* is a display palette, not a verified 3-band spectral analysis</span>',
    '<output id="rb7-global-status" role="status" aria-live="polite">Ready · load your music</output></div>'
  ].join('');
  workspace.after(head);
  const q=sel=>head.querySelector(sel);
  const pads=doc.createElement('div');pads.id='rb7-live-decks';
  pads.setAttribute('role','group');pads.setAttribute('aria-label','Real four-deck status and navigation');
  for(const id of DECKS){
    const button=doc.createElement('button');
    button.type='button';button.className='rb7-deck-meter';button.dataset.rb7Deck=id;
    button.innerHTML='<strong>'+id.toUpperCase()+'</strong><span class="rb7-deck-name">No track loaded</span>'+
      '<span class="rb7-deck-tempo">—</span><span class="rb7-deck-state">STOP</span>';
    pads.append(button);
  }
  head.append(pads);
  // Read-only visual FX1/FX2 status comes from the actual globally routed FX
  // unit controls. Clicking opens and focuses the original DSP editing panel.
  const fxRack=doc.createElement('div');
  fxRack.id='rb7-live-fx';fxRack.setAttribute('role','group');
  fxRack.setAttribute('aria-label','Real global FX units summary and editing shortcuts');
  for(let index=0;index<2;index++){
    const button=doc.createElement('button');button.type='button';
    button.dataset.rb7Fx=String(index);button.className='rb7-fx-unit';
    button.innerHTML='<strong>FX'+(index+1)+'</strong>'+
      '<span class="rb7-fx-name">Open real FX unit</span>'+
      '<span class="rb7-fx-wet">WET —</span>'+
      '<small class="rb7-fx-state">DISABLED</small>';
    fxRack.append(button);
  }
  pads.after(fxRack);
  const inspector=doc.createElement('aside');
  inspector.id='rb7-track-inspector';
  inspector.className='rb7-track-inspector';
  inspector.setAttribute('aria-label','Selected track metadata and original deck load controls');
  inspector.innerHTML='<div class="rb7-track-art" aria-hidden="true">♫</div>'+
    '<strong id="rb7-track-title">Select a library track</strong>'+
    '<small id="rb7-track-artist">Local collection</small>'+
    '<dl><div><dt>BPM</dt><dd data-rb7-field="bpm">—</dd></div>'+
    '<div><dt>KEY</dt><dd data-rb7-field="key">—</dd></div>'+
    '<div><dt>LENGTH</dt><dd data-rb7-field="duration">—</dd></div>'+
    '<div><dt>GENRE</dt><dd data-rb7-field="genre">—</dd></div>'+
    '<div><dt>SOURCE</dt><dd data-rb7-field="source">—</dd></div></dl>'+
    '<p class="rb7-inspector-caption">Verified metadata from this local track row only</p>'+
    '<div class="rb7-load-actions" role="group" aria-label="Load selected track to actual deck">'+
    DECKS.map(id=>'<button type="button" data-rb7-load="'+id+'" disabled>LOAD '+id.toUpperCase()+'</button>').join('')+
    '</div>';
  library.append(inspector);

  let selected=null,selectedId='',disposed=false;
  function view(row){
    const metadata=referenceTrackMetadata(row);
    inspector.querySelector('#rb7-track-title').textContent=metadata?.title||'Select a library track';
    inspector.querySelector('#rb7-track-artist').textContent=metadata?.artist||'Local collection';
    for(const key of ['bpm','key','duration','genre','source'])
      inspector.querySelector('[data-rb7-field="'+key+'"]').textContent=metadata?.[key]||'—';
    inspector.dataset.selected=String(!!metadata);
    for(const button of inspector.querySelectorAll('[data-rb7-load]')){
      const actual=row?.querySelector('.load-button[data-deck="'+DECKS.indexOf(button.dataset.rb7Load)+'"]');
      button.disabled=!metadata||!actual||actual.disabled;
    }
    return metadata;
  }
  function choose(row){
    if(!referenceTrackMetadata(row))row=null;
    if(selected&&selected!==row)selected.removeAttribute('data-rb7-selected');
    selected=row;selectedId=row?.dataset.track||'';
    if(row)row.dataset.rb7Selected='true';
    view(row);return row;
  }
  function reconcile(){
    const rows=[...tracks.querySelectorAll('tr')].filter(row=>!row.hidden&&referenceTrackMetadata(row));
    const restored=rows.find(row=>selectedId&&row.dataset.track===selectedId);
    choose(restored||rows[0]||null);
  }
  function selectMode(mode){
    if(!RB7_MODES.includes(mode))throw RangeError('Unsupported mode');
    state.mode=mode;return apply();
  }
  function setLayout(layout){
    if(!RB7_LAYOUTS.includes(layout))throw RangeError('Unsupported deck layout');
    state.layout=layout;
    if(layout==='browse')state.mode='export';
    else if(state.mode==='export')state.mode='performance';
    return apply();
  }
  function setDensity(density){
    if(!RB7_DENSITIES.includes(density))throw RangeError('Unsupported browser density');
    state.density=density;return apply();
  }
  function dispatchSelect(selector,value){
    const select=doc.querySelector(selector);
    if(!select||select.value===value)return;
    select.value=value;
    select.dispatchEvent(new win.Event('change',{bubbles:true}));
  }
  function apply(){
    doc.body.dataset.rb7Mode=state.mode;
    doc.body.dataset.rb7Layout=state.layout;
    doc.body.dataset.rb7Density=state.density;
    q('#rb7-layout').value=state.layout;q('#rb7-density').value=state.density;
    for(const button of q('.rb7-mode-group').querySelectorAll('button'))
      button.setAttribute('aria-pressed',String(button.dataset.rb7Mode===state.mode));
    // Reuse the existing reference skin/prepare state; never replace decks.
    if(doc.body.dataset.djSkin==='rekordbox'){
      const prepare=state.mode==='export'||state.layout==='browse';
      dispatchSelect('#dj-mode',prepare?'prepare':'performance');
      // Existing style-specific 2/4-deck layout remains the same sound engine.
      dispatchSelect('#dj-layout',state.layout==='browse'?'library':'four');
      const oldView=state.layout.endsWith('vertical')?'vertical':
        state.layout==='browse'||state.mode==='export'?'export':'performance';
      const legacy=doc.querySelector('#rbx-reference-bar [data-rbx-view="'+oldView+'"]');
      legacy?.click();
    }
    q('#rb7-global-status').textContent=state.mode.toUpperCase()+
      ' · '+state.layout.replaceAll('-',' ').toUpperCase()+
      ' · all 4 actual audio decks remain live';
    try{storage?.setItem(RB7_KEY,JSON.stringify(state));}catch{}
    return {...state};
  }
  listen(q('.rb7-mode-group'),'click',event=>{
    const node=event.target.closest('[data-rb7-mode]');
    if(node&&head.contains(node))selectMode(node.dataset.rb7Mode);
  });
  listen(q('#rb7-layout'),'change',event=>setLayout(event.target.value));
  listen(q('#rb7-density'),'change',event=>setDensity(event.target.value));
  listen(q('.rb7-quick'),'click',event=>{
    const node=event.target.closest('[data-rb7-action]');
    if(!node||!head.contains(node))return;
    const action=node.dataset.rb7Action;
    if(action==='midi'){
      doc.querySelector('#midi-button')?.click();
      const library=doc.querySelector('#rekordbox-preset-library');
      if(library)library.open=true;
      return;
    }
    if(action==='search'){doc.querySelector('#search')?.focus();return;}
    const target=doc.querySelector(action==='fx'?'#global-fx-units':'.sampler');
    if(target?.tagName==='DETAILS')target.open=true;
    target?.scrollIntoView?.({block:'start',behavior:'auto'});
    if(action==='fx')target?.querySelector('button,select')?.focus?.({preventScroll:true});
  });
  listen(fxRack,'click',event=>{
    const button=event.target.closest('[data-rb7-fx]');
    if(!button)return;
    const fx=doc.querySelector('#global-fx-units');
    if(!fx)return;
    fx.open=true;
    const unit=fx.querySelector('[data-global-unit="'+button.dataset.rb7Fx+'"]');
    fx.scrollIntoView?.({block:'start',behavior:'auto'});
    unit?.querySelector('.gfu-effect')?.focus?.({preventScroll:true});
  });
  listen(pads,'click',event=>{
    const button=event.target.closest('[data-rb7-deck]');
    if(!button)return;
    const id=button.dataset.rb7Deck;
    const deck=doc.querySelector('#deck-'+id);
    if(!deck)return;
    // A visual navigation action cannot play/pause/load a track.
    if(state.layout.startsWith('two')&&['c','d'].includes(id))setLayout('four-horizontal');
    deck.scrollIntoView?.({block:'nearest',behavior:'auto'});
    deck.querySelector('.play')?.focus?.({preventScroll:true});
  });
  listen(q('#rb7-wave-color'),'change',event=>{
    const colors=doc.querySelector('#orbit-wave-colors');
    if(colors&&['spectrum','ultraviolet','infrared','xray'].includes(event.target.value)){
      colors.value=event.target.value;colors.dispatchEvent(new win.Event('change',{bubbles:true}));
    }
  });
  listen(tracks,'click',event=>{
    const row=event.target.closest('tr[data-track]');
    if(row&&tracks.contains(row))choose(row);
  });
  listen(tracks,'focusin',event=>{
    const row=event.target.closest('tr[data-track]');
    if(row&&tracks.contains(row))choose(row);
  });
  listen(tracks,'vector-library-visibility-changed',reconcile);
  listen(doc.querySelector('#dj-skin'),'change',()=>{if(doc.body.dataset.djSkin==='rekordbox')apply();});
  for(const button of inspector.querySelectorAll('[data-rb7-load]')){
    listen(button,'click',()=>{
      const real=selected?.querySelector('.load-button[data-deck="'+DECKS.indexOf(button.dataset.rb7Load)+'"]');
      if(real&&!real.disabled)real.click();
    });
  }
  const Observer=win?.MutationObserver;
  const observer=Observer?new Observer(records=>{
    if(records.some(x=>x.type==='childList'))reconcile();
  }):null;
  observer?.observe(tracks,{childList:true});
  function paint(){
    if(disposed||doc.body.dataset.djSkin!=='rekordbox')return;
    for(const id of DECKS){
      const deck=doc.querySelector('#deck-'+id),button=pads.querySelector('[data-rb7-deck="'+id+'"]');
      if(!deck||!button)continue;
      const title=safe(deck.querySelector('.track-header h2')?.textContent)||
        safe(deck.querySelector('.track-header .track-title')?.textContent)||'No track loaded';
      const bpm=Number(deck.querySelector('.bpm-input')?.value);
      const ready=deck.querySelector('.play')&&!deck.querySelector('.play').disabled;
      const playing=deck.querySelector('.play')?.getAttribute('aria-pressed')==='true';
      button.querySelector('.rb7-deck-name').textContent=title;
      button.querySelector('.rb7-deck-tempo').textContent=ready&&Number.isFinite(bpm)&&bpm>=40&&bpm<=300?
        bpm.toFixed(1)+' BPM':'—';
      button.querySelector('.rb7-deck-state').textContent=playing?'PLAY':ready?'READY':'EMPTY';
      button.dataset.playing=String(playing);
    }
    for(let index=0;index<2;index++){
      const button=fxRack.querySelector('[data-rb7-fx="'+index+'"]');
      const source=doc.querySelector('#global-fx-units [data-global-unit="'+index+'"]');
      const first=source?.querySelector('.gfu-slot[data-slot="0"]');
      const effect=first?.querySelector('.gfu-effect');
      const enabled=first?.querySelector('.gfu-slot-on')?.checked===true;
      const wet=Number(first?.querySelector('.gfu-slot-wet')?.value);
      button.querySelector('.rb7-fx-name').textContent=effect?.selectedOptions?.[0]?.textContent||'Configure FX in the real rack';
      button.querySelector('.rb7-fx-wet').textContent=Number.isFinite(wet)&&first?
        'WET '+Math.round(wet*100)+'%':'WET —';
      button.querySelector('.rb7-fx-state').textContent=enabled?'ON':'OFF';
      button.dataset.enabled=String(enabled);
    }
    const palette=doc.querySelector('#orbit-wave-colors');
    if(palette&&q('#rb7-wave-color').value!==palette.value)q('#rb7-wave-color').value=palette.value;
    if(selected&&!selected.isConnected)reconcile();
    if(selected)view(selected);
  }
  const timer=win.setInterval(paint,400);
  reconcile();apply();paint();
  return{element:head,inspector,read:()=>({...state}),
    selectMode,setLayout,setDensity,reconcile,paint,destroy(){
      disposed=true;win.clearInterval(timer);observer?.disconnect();
      for(const [node,event,fn] of listeners)node.removeEventListener(event,fn);
      selected?.removeAttribute('data-rb7-selected');
      for(const key of ['rb7Mode','rb7Layout','rb7Density'])delete doc.body.dataset[key];
      inspector.remove();head.remove();
    }};
}
if(typeof document!=='undefined'&&document.querySelector('.console')&&document.querySelector('#orbit-overview')){
  let storage=null;try{storage=window.localStorage;}catch{}
  try{window.vectorRb7Workspace=mountRb7Workspace({document,window,storage});}
  catch(error){console.warn('VECTOR RB7 workspace unavailable',error.message);}
}
