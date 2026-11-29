// Screenshot-guided, independent rekordbox-inspired view switcher.
// Uses the existing deck, library and audio controls. Never builds a second audio graph.
export const REKORDBOX_REFERENCE_KEY='orbit.rekordbox.reference.v1';
export const REKORDBOX_VIEWS=Object.freeze(['performance','vertical','export']);
export const REKORDBOX_DECKS=Object.freeze(['a','b','c','d']);

export function readRekordboxReference(storage=null){
  const defaults={view:'performance',deck:'a'};
  try {
    const raw=storage?.getItem(REKORDBOX_REFERENCE_KEY);
    if(!raw||raw.length>256)return defaults;
    const data=JSON.parse(raw);
    return {
      view:REKORDBOX_VIEWS.includes(data?.view)?data.view:defaults.view,
      deck:REKORDBOX_DECKS.includes(data?.deck)?data.deck:defaults.deck
    };
  }catch{return defaults;}
}

export function mountRekordboxReference({document:doc=document,storage=null,window:win=doc.defaultView}={}){
  const consoleEl=doc.querySelector('.console');
  const main=consoleEl?.parentElement;
  if(!consoleEl||!main||!doc.querySelector('#dj-skin')||!doc.querySelector('.library'))
    throw Error('Rekordbox reference controls require the initialized studio and library.');
  if(doc.querySelector('#rbx-reference-bar'))throw Error('Rekordbox reference is already mounted.');
  const root=doc.createElement('section');
  root.id='rbx-reference-bar';
  root.className='rbx-reference-bar';
  root.setAttribute('role','group');
  root.setAttribute('aria-label','Rekordbox-inspired deck and collection layout');
  root.innerHTML=[
    '<div class="rbx-reference-brand"><strong>ORBIT <span>PERFORMANCE</span></strong><small>REKORDBOX-INSPIRED WORKSPACE</small></div>',
    '<div class="rbx-reference-views" role="group" aria-label="Deck layout">',
    '<button type="button" data-rbx-view="performance" aria-pressed="false">2 PLAYER</button>',
    '<button type="button" data-rbx-view="vertical" aria-pressed="false">2 DECK VERTICAL</button>',
    '<button type="button" data-rbx-view="export" aria-pressed="false">1 PLAYER · EXPORT</button>',
    '</div>',
    '<label class="rbx-reference-deck-label" for="rbx-reference-deck">FOCUS DECK ',
    '<select id="rbx-reference-deck" aria-label="Foreground deck in single-player layout">',
    '<option value="a">A</option><option value="b">B</option><option value="c">C</option><option value="d">D</option>',
    '</select></label>',
    '<div class="rbx-reference-actions">',
    '<button type="button" data-rbx-action="hot">HOT CUES</button>',
    '<button type="button" data-rbx-action="memory">MEMORY</button>',
    '<button type="button" data-rbx-action="collection">COLLECTION</button>',
    '<button type="button" data-rbx-action="search">SEARCH</button>',
    '</div><output id="rbx-reference-status" role="status" aria-live="polite"></output>'
  ].join('');
  consoleEl.before(root);

  // The vertical spine mirrors the REAL waveform canvases and is read-only.
  // Clicking or scrubbing must happen on the original deck waveform.
  const spine=doc.createElement('aside');
  spine.id='rbx-reference-spine';
  spine.className='rbx-reference-spine';
  spine.setAttribute('role','img');
  spine.setAttribute('aria-label','Visual-only vertical mirror of deck A and B waveforms; seek on the original decks');
  spine.innerHTML='<div><span>DECK A</span><canvas width="92" height="220" aria-hidden="true"></canvas></div>'+
    '<div><span>DECK B</span><canvas width="92" height="220" aria-hidden="true"></canvas></div>';
  consoleEl.append(spine);

  const state=readRekordboxReference(storage);
  const deckSelect=root.querySelector('#rbx-reference-deck');
  const status=root.querySelector('#rbx-reference-status');
  let interval=null;
  function paintSpine(){
    if(doc.body.dataset.djSkin!=='rekordbox'||state.view!=='vertical')return;
    for(const [index,deck] of ['a','b'].entries()){
      const source=doc.querySelector('#deck-'+deck+' canvas.waveform');
      const target=spine.querySelectorAll('canvas')[index];
      if(!source||!target||source.width<1||source.height<1)continue;
      try{
        const ctx=target.getContext('2d');
        if(!ctx)continue;
        ctx.clearRect(0,0,target.width,target.height);
        ctx.save();
        ctx.translate(0,target.height);
        ctx.rotate(-Math.PI/2);
        ctx.drawImage(source,0,0,target.height,target.width);
        ctx.restore();
      }catch{ /* Canvas may be unavailable in restricted or test browsers. */ }
    }
  }
  function apply(){
    doc.body.dataset.rbView=state.view;
    doc.body.dataset.rbDeck=state.deck;
    deckSelect.value=state.deck;
    for(const button of root.querySelectorAll('[data-rbx-view]'))
      button.setAttribute('aria-pressed',String(button.dataset.rbxView===state.view));
    for(const deck of REKORDBOX_DECKS){
      const element=doc.querySelector('#deck-'+deck);
      if(!element)continue;
      if(deck===state.deck)element.dataset.rbxActive='true';
      else delete element.dataset.rbxActive;
    }
    status.textContent=state.view==='export'?
      'ONE PLAYER / DECK '+state.deck.toUpperCase()+' · All four audio decks remain active':
      state.view==='vertical'?
      'VERTICAL WAVEFORM VIEW · Real audio controls stay in each deck':
      'TWO PLAYER PERFORMANCE · Four decks remain available';
    if(state.view!=='vertical'&&interval!==null){win.clearInterval(interval);interval=null;}
    if(state.view==='vertical'&&interval===null){
      paintSpine();
      interval=win.setInterval(paintSpine,250);
    }
    try{storage?.setItem(REKORDBOX_REFERENCE_KEY,JSON.stringify(state));}catch{}
    return {...state};
  }
  function setView(value){
    if(!REKORDBOX_VIEWS.includes(value))throw RangeError('Unsupported Rekordbox view.');
    state.view=value;return apply();
  }
  function setDeck(value){
    if(!REKORDBOX_DECKS.includes(value))throw RangeError('Unsupported Rekordbox deck.');
    state.deck=value;return apply();
  }
  function focusedDeck(){return doc.querySelector('#deck-'+state.deck);}
  function handleAction(event){
    const target=event.target.closest('button');
    if(!target||!root.contains(target))return;
    if(target.dataset.rbxView){setView(target.dataset.rbxView);return;}
    switch(target.dataset.rbxAction){
      case 'hot':{
        const pad=focusedDeck()?.querySelector('.pads .pad:not(:disabled)');
        pad?.focus();
        pad?.scrollIntoView?.({block:'nearest',behavior:'smooth'});
        break;
      }
      case 'memory':{
        const memory=focusedDeck()?.querySelector('details.memory-panel');
        if(memory){memory.open=true;memory.scrollIntoView?.({block:'nearest',behavior:'smooth'});}
        break;
      }
      case 'collection':{
        doc.querySelector('.library [data-view="all"]')?.click();
        const search=doc.querySelector('#search');
        if(search){search.value='';search.dispatchEvent(new win.Event('input',{bubbles:true}));}
        doc.querySelector('#dj-clear-filters')?.click();
        doc.querySelector('.library')?.scrollIntoView?.({block:'start',behavior:'smooth'});
        break;
      }
      case 'search':{
        const search=doc.querySelector('#search');
        search?.scrollIntoView?.({block:'nearest',behavior:'smooth'});
        search?.focus();
        break;
      }
    }
  }
  function handleDeck(){setDeck(deckSelect.value);}
  root.addEventListener('click',handleAction);
  deckSelect.addEventListener('change',handleDeck);
  apply();
  return{
    element:root,getPreferences:()=>({...state}),setView,setDeck,paintSpine,
    destroy(){
      if(interval!==null)win.clearInterval(interval);
      root.removeEventListener('click',handleAction);
      deckSelect.removeEventListener('change',handleDeck);
      root.remove();spine.remove();
      delete doc.body.dataset.rbView;delete doc.body.dataset.rbDeck;
      for(const deck of REKORDBOX_DECKS) {
        const el=doc.querySelector('#deck-'+deck);
        if(el)delete el.dataset.rbxActive;
      }
    }
  };
}
if(typeof document!=='undefined'&&document.querySelector('#dj-workspace')&&document.querySelector('.console')){
  let storage=null;
  try{storage=window.localStorage;}catch{}
  mountRekordboxReference({document,storage});
}
