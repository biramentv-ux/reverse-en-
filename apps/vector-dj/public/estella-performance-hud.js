// VECTOR DJ selective Estella integration. UI-only, source and license in
// docs/ESTELLA_SELECTIVE_INTEGRATION_BG.md. Audio/DSP/library stay authoritative.
import {signal,KineticScroll} from './estella-ui-kit.js';

export const ESTELLA_DECK_IDS=Object.freeze(['a','b','c','d']);
const text=v=>String(v??'').trim();
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));

export function readLiveDeck(doc,id){
  if(!ESTELLA_DECK_IDS.includes(id))throw RangeError('Unknown live deck');
  const deck=doc.querySelector('#deck-'+id);
  if(!deck)return null;
  const play=deck.querySelector('.play');
  const seek=deck.querySelector('.seek');
  const bpm=Number(deck.querySelector('.bpm-input')?.value);
  const position=Number(seek?.value),duration=Number(seek?.max);
  const progress=seek&&!seek.disabled&&Number.isFinite(position)&&
    Number.isFinite(duration)&&duration>0?clamp(position/duration,0,1):0;
  const status=text(deck.querySelector('.deck-state')?.textContent)||'NO TRACK';
  const playing=status==='PLAYING'||play?.getAttribute('aria-pressed')==='true';
  return Object.freeze({
    id,title:text(deck.querySelector('.deck-title')?.textContent)||'No track',
    bpm:Number.isFinite(bpm)&&bpm>=40&&bpm<=300?bpm.toFixed(1):'—',
    time:text(deck.querySelector('.elapsed')?.textContent)||'00:00',
    key:text(deck.querySelector('.musical-key')?.value)||'—',
    status,playing,loaded:!!play&&!play.disabled,
    pfl:deck.querySelector('.pfl')?.getAttribute('aria-pressed')==='true',
    progress
  });
}

export function mountEstellaPerformanceHud({document:doc=document,
  window:win=doc.defaultView}={}){
  const consoleEl=doc.querySelector('.console'),main=consoleEl?.closest('main');
  if(!consoleEl||!main)throw Error('Estella HUD requires the real VECTOR DJ studio');
  if(doc.querySelector('#estella-performance-hud'))throw Error('Estella HUD already mounted');
  const target=main.querySelector('.sampler');
  const root=doc.createElement('details');
  root.id='estella-performance-hud';
  root.className='estella-performance-hud';
  root.innerHTML='<summary>✦ LIVE DECK NAVIGATOR <small>Estella reactive UI · four original VECTOR decks</small></summary>'+
    '<div class="eh-body"><p class="eh-caption">Live metadata and controls from the existing VECTOR engine. '+
    'This panel does not create an audio engine or infer beats from animation.</p>'+
    '<div class="eh-carousel" id="eh-carousel" tabindex="0" role="group" aria-label="Select live deck by touch, swipe or keyboard"></div>'+
    '<div class="eh-controls" role="group" aria-label="Explicit actions on selected deck">'+
    '<output id="eh-selected" aria-live="polite">DECK A</output>'+
    '<button type="button" id="eh-focus">FOCUS DECK</button>'+
    '<button type="button" id="eh-play" disabled>▶ PLAY / PAUSE</button>'+
    '<button type="button" id="eh-cue" disabled>CUE</button>'+
    '<button type="button" id="eh-pfl" disabled>PFL</button>'+
    '<button type="button" id="eh-jump-back" disabled>−4 BEATS</button>'+
    '<button type="button" id="eh-jump-forward" disabled>+4 BEATS</button></div>'+
    '<p class="eh-note" id="eh-note" role="status">Actions click the real deck buttons. '+
    'Focus is navigation only. Audio changes require an explicit action.</p></div>';
  if(target)target.before(root);
  else main.append(root);
  const carousel=root.querySelector('#eh-carousel');
  const cards=new Map(),states=new Map(),listeners=[];
  const listen=(node,type,fn,opts)=>{
    node?.addEventListener(type,fn,opts);
    if(node)listeners.push([node,type,fn,opts]);
  };
  const selected=signal('a');
  const paint=(id,state)=>{
    const card=cards.get(id);
    if(!card||!state)return;
    card.querySelector('.eh-track').textContent=state.title;
    card.querySelector('.eh-bpm').textContent=state.bpm+' BPM';
    card.querySelector('.eh-time').textContent=state.time;
    card.querySelector('.eh-state').textContent=state.status;
    card.querySelector('.eh-key').textContent=state.key;
    card.querySelector('.eh-progress-fill').style.width=(state.progress*100).toFixed(2)+'%';
    card.dataset.playing=String(state.playing);
    card.querySelector('.eh-pfl').textContent=state.pfl?'PFL ON':'PFL OFF';
  };
  function actionAvailability(id){
    const deck=doc.querySelector('#deck-'+id);
    const buttons=[
      ['#eh-play','.play'],['#eh-cue','.cue-button'],['#eh-pfl','.pfl'],
      ['#eh-jump-back','.beat-jump[data-jump-beats="-4"]'],
      ['#eh-jump-forward','.beat-jump[data-jump-beats="4"]']
    ];
    for(const [to,from]of buttons){
      const button=root.querySelector(to),original=deck?.querySelector(from);
      button.disabled=!original||original.disabled;
    }
  }
  const reflect=()=>{
    const id=selected.get();
    for(const [letter,card]of cards)
      card.setAttribute('aria-pressed',String(letter===id));
    const state=states.get(id)?.get();
    const out=root.querySelector('#eh-selected');
    out.textContent='DECK '+id.toUpperCase()+' · '+(state?.playing?'PLAYING':state?.status||'NO TRACK');
    actionAvailability(id);
  };
  for(const id of ESTELLA_DECK_IDS){
    const card=doc.createElement('button');
    card.type='button';card.dataset.deck=id;card.className='eh-card';
    card.setAttribute('aria-label','Select original deck '+id.toUpperCase());
    card.innerHTML='<span class="eh-head"><strong class="eh-letter">'+id.toUpperCase()+
      '</strong><span class="eh-state">NO TRACK</span></span>'+
      '<span class="eh-track">No track</span>'+
      '<span class="eh-detail"><span class="eh-bpm">— BPM</span><span class="eh-key">—</span>'+
      '<span class="eh-time">00:00</span></span>'+
      '<span class="eh-progress" aria-hidden="true"><i class="eh-progress-fill"></i></span>'+
      '<span class="eh-pfl">PFL OFF</span>';
    carousel.append(card);cards.set(id,card);
    const value=signal(readLiveDeck(doc,id));
    states.set(id,value);value.subscribe(current=>paint(id,current));
    paint(id,value.get());
    listen(card,'click',()=>selected.set(id));
  }
  const unsub=selected.subscribe(reflect);
  listen(root.querySelector('#eh-focus'),'click',()=>{
    doc.querySelector('#deck-'+selected.get())?.scrollIntoView?.({block:'center',behavior:'auto'});
    root.querySelector('#eh-note').textContent='Located real Deck '+selected.get().toUpperCase()+'.';
  });
  const clickOriginal=(selector)=>{
    const control=doc.querySelector('#deck-'+selected.get()+' '+selector);
    if(control&&!control.disabled){control.click();refresh();return true;}
    return false;
  };
  for(const [button,source]of [
    ['#eh-play','.play'],['#eh-cue','.cue-button'],['#eh-pfl','.pfl'],
    ['#eh-jump-back','.beat-jump[data-jump-beats="-4"]'],
    ['#eh-jump-forward','.beat-jump[data-jump-beats="4"]']
  ]){
    listen(root.querySelector(button),'click',()=>{
      if(clickOriginal(source))
        root.querySelector('#eh-note').textContent='Sent '+button.substring(4).toUpperCase()+
          ' to real Deck '+selected.get().toUpperCase()+'.';
    });
  }
  function refresh(){
    if(disposed)return;
    for(const id of ESTELLA_DECK_IDS){
      const next=readLiveDeck(doc,id),prev=states.get(id).get();
      if(JSON.stringify(next)!==JSON.stringify(prev))states.get(id).set(next);
    }
    reflect();
  }
  listen(carousel,'keydown',event=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    const index=ESTELLA_DECK_IDS.indexOf(selected.get());
    const next=event.key==='Home'?0:event.key==='End'?3:
      clamp(index+(event.key==='ArrowRight'?1:-1),0,3);
    selected.set(ESTELLA_DECK_IDS[next]);
    cards.get(ESTELLA_DECK_IDS[next])?.scrollIntoView?.({block:'nearest',inline:'nearest'});
    event.preventDefault();
  });
  // Selected Estella pure-logic kinetic scroll model; no native page scroll
  // interception and no touch interference with existing deck controls.
  const kinetic=new KineticScroll(),requestFrame=win.requestAnimationFrame?.bind(win),
    cancelFrame=win.cancelAnimationFrame?.bind(win);
  let pointer=null,raf=0,dragged=false,ignoreClick=false,lastFrame=0,timer=null,disposed=false;
  const stop=()=>{kinetic.stop();if(raf&&cancelFrame)cancelFrame(raf);raf=0;lastFrame=0;};
  function coast(now){
    raf=0;
    if(disposed||!root.open||doc.hidden){stop();return;}
    const dt=lastFrame?Math.min((now-lastFrame)/1000,.05):.016;
    lastFrame=now;
    const delta=kinetic.tick(dt);
    if(delta.x){
      const old=carousel.scrollLeft;
      carousel.scrollLeft+=delta.x;
      if(Math.abs(old-carousel.scrollLeft)<.01)kinetic.killAxis('x');
    }
    if(kinetic.isCoasting()&&requestFrame)raf=requestFrame(coast);
  }
  const schedule=()=>{
    if(!requestFrame||raf||doc.hidden||!root.open)return;
    if(win.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
    lastFrame=0;raf=requestFrame(coast);
  };
  listen(carousel,'pointerdown',event=>{
    if(event.pointerType==='mouse'&&event.button!==0)return;
    if(carousel.scrollWidth<=carousel.clientWidth)return;
    stop();dragged=false;ignoreClick=false;
    pointer={id:event.pointerId,x:event.clientX,previous:event.clientX,
      time:event.timeStamp||0};
    kinetic.beginDrag();
  });
  listen(carousel,'pointermove',event=>{
    if(!pointer||event.pointerId!==pointer.id)return;
    const dx=event.clientX-pointer.previous,dt=clamp(
      ((event.timeStamp||0)-pointer.time)/1000,.001,.1);
    if(Math.abs(event.clientX-pointer.x)>6)dragged=true;
    pointer.previous=event.clientX;pointer.time=event.timeStamp||0;
    if(!dragged)return;
    kinetic.sample({x:-dx,y:0},dt);
    carousel.scrollLeft-=dx;
    if(event.cancelable)event.preventDefault();
  });
  const finish=event=>{
    if(!pointer||pointer.id!==event.pointerId)return;
    kinetic.endDrag();pointer=null;
    if(dragged){ignoreClick=true;schedule();}
  };
  listen(carousel,'pointerup',finish);
  listen(carousel,'pointercancel',event=>{
    if(pointer?.id===event.pointerId){pointer=null;dragged=false;stop();}
  });
  listen(carousel,'click',event=>{
    if(!ignoreClick)return;
    event.preventDefault();event.stopPropagation();ignoreClick=false;
  },true);
  listen(doc,'visibilitychange',()=>{
    if(doc.hidden)stop();
    else if(root.open)refresh();
  });
  const setOpen=()=>{
    if(timer){win.clearInterval(timer);timer=null;}
    if(root.open&&!doc.hidden){
      refresh();timer=win.setInterval(refresh,350);
    }else stop();
  };
  listen(root,'toggle',setOpen);
  reflect();
  return {root,selected,states,refresh,close:()=>{root.open=false;setOpen();},
    destroy(){
      if(disposed)return;disposed=true;
      stop();if(timer)win.clearInterval(timer);timer=null;
      unsub();
      for(const [node,name,fn,opts]of listeners)node.removeEventListener(name,fn,opts);
      root.remove();
    }
  };
}
if(typeof document!=='undefined'&&document.querySelector('.console')){
  try{window.vectorEstellaHud=mountEstellaPerformanceHud({document,window});}
  catch(error){console.warn('Estella deck navigator unavailable:',error.message);}
}
