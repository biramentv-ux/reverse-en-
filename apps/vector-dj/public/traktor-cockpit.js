// Original Traktor-inspired cockpit controls for the existing VECTOR engine.
// Controls proxy the ACTUAL Global FX Units / Sync controls. No simulated FX,
// duplicate Web Audio graphs, NI assets, fake stems, or streaming connections.
export const TRAKTOR_COCKPIT_STORAGE='orbit.traktor.cockpit.v1';
export const COCKPIT_DETAILS=Object.freeze(['performance','advanced']);
export const FX_UNIT_COUNT=4;

export function readTraktorCockpit(storage=null){
  try{
    const raw=storage?.getItem(TRAKTOR_COCKPIT_STORAGE);
    if(!raw||raw.length>200)return 'performance';
    const value=JSON.parse(raw);
    return COCKPIT_DETAILS.includes(value?.details)?value.details:'performance';
  }catch{return 'performance';}
}
export function formatLeaderBpm(raw){
  if(raw===null||raw===undefined||raw==='')return '—';
  const bpm=Number(raw);
  return Number.isFinite(bpm)&&bpm>=40&&bpm<=300?bpm.toFixed(2):'—';
}
export function mountTraktorCockpit({document:doc=document,storage=null,window:win=doc.defaultView}={}){
  const consoleEl=doc.querySelector('.console'),main=consoleEl?.parentElement;
  if(!consoleEl||!main||!doc.querySelector('#dj-skin'))
    throw Error('Traktor cockpit requires an initialized DJ workspace and console.');
  if(doc.querySelector('#traktor-cockpit'))throw Error('Traktor cockpit already mounted.');
  const root=doc.createElement('section');
  root.id='traktor-cockpit';root.className='traktor-cockpit';
  root.setAttribute('aria-label','Original Traktor-inspired control ribbon');
  const fxBlock=i=>'<div class="tc-fx-unit" data-tc-unit="'+i+'">'+
    '<button type="button" class="tc-fx-open" title="Show real original VECTOR global FX settings">FX '+(i+1)+'</button>'+
    '<label class="tc-fx-name-label">EFFECT <select class="tc-fx-name" aria-label="FX Unit '+(i+1)+' effect" disabled>'+
    '<option value="">BYPASS</option></select></label>'+
    '<label class="tc-fx-wet-label">DRY / WET <input type="range" min="0" max="1" step="0.01" value="0" class="tc-fx-wet" aria-label="FX Unit '+(i+1)+' dry wet" disabled></label>'+
    '<label class="tc-fx-on-label"><input type="checkbox" class="tc-fx-on" aria-label="FX Unit '+(i+1)+' enabled" disabled> ON</label>'+
    '<span class="tc-fx-led" aria-label="FX route state">●</span></div>';
  root.innerHTML='<div class="tc-fx-side" aria-label="Global FX Units 1 and 2">'+fxBlock(0)+fxBlock(1)+'</div>'+
    '<div class="tc-sync-panel"><div class="tc-sync-top">'+
    '<span class="tc-sync-mark" aria-hidden="true">◇</span>'+
    '<label>MASTER DECK <select id="tc-leader" aria-label="Traktor cockpit sync leader">'+
    '<option value="a">A</option><option value="b">B</option><option value="c">C</option><option value="d">D</option>'+
    '</select></label>'+
    '<output id="tc-bpm" aria-label="Selected leader track BPM">—</output>'+
    '<span class="tc-bpm-unit">TRACK BPM</span></div>'+
    '<div class="tc-sync-actions"><button id="tc-sync-all" type="button" disabled>SYNC ALL</button>'+
    '<button id="tc-auto-sync" type="button" aria-pressed="false" disabled>AUTO SYNC</button></div></div>'+
    '<div class="tc-fx-side" aria-label="Global FX Units 3 and 4">'+fxBlock(2)+fxBlock(3)+'</div>'+
    '<div class="tc-ribbon-bottom"><span class="tc-disclaimer">ORIGINAL VECTOR DSP · TRAKTOR-INSPIRED VIEW</span>'+
    '<button type="button" id="tc-stem-stage">STEM STAGE</button>'+
    '<button type="button" id="tc-pattern">PATTERN PLAYER</button>'+
    '<button type="button" id="tc-details" aria-pressed="false">ADVANCED CONTROLS</button></div>';
  consoleEl.before(root);
  // Keep the browser immediately below the decks, as in the provided visual
  // references. Move the SAME live library node, never rebuild track rows.
  // A comment marks its original DOM position for reversible skin switching.
  const library=doc.querySelector('.library');
  const libraryAnchor=doc.createComment('Original browser position');
  if(library)library.before(libraryAnchor);
  const placeLibrary=()=>{
    if(!library)return;
    if(doc.body.dataset.djSkin==='traktor'){
      if(consoleEl.nextElementSibling!==library)consoleEl.after(library);
    }else if(libraryAnchor.nextSibling!==library){libraryAnchor.after(library);}
  };
  const $=s=>root.querySelector(s),$=s=>[...root.querySelectorAll(s)];
  let detail=readTraktorCockpit(storage),disposed=false;
  const listeners=[];
  const listen=(node,type,fn)=>{node.addEventListener(type,fn);listeners.push([node,type,fn]);};
  const findUnit=i=>doc.querySelector('#global-fx-units .gfu-unit[data-global-unit="'+i+'"]');
  const source=i=>{
    const unit=findUnit(i),slot=unit?.querySelector('.gfu-slot[data-slot="0"]');
    return {unit,slot,effect:slot?.querySelector('.gfu-effect'),
      on:slot?.querySelector('.gfu-slot-on'),wet:slot?.querySelector('.gfu-slot-wet')};
  };
  function openTarget(element){
    if(!element)return false;
    let parent=element;
    while(parent){if(parent.tagName==='DETAILS')parent.open=true;parent=parent.parentElement;}
    element.scrollIntoView?.({block:'nearest',behavior:'auto'});
    return true;
  }
  function refresh(){
    if(disposed)return;
    placeLibrary();
    if(doc.body.dataset.djSkin!=='traktor')return;
    const leader=doc.querySelector('#sync-master');
    if(leader){
      $('#tc-leader').value=leader.value;
      const bpm=doc.querySelector('#deck-'+leader.value+' .bpm-input');
      $('#tc-bpm').textContent=formatLeaderBpm(bpm?.value);
    }else $('#tc-bpm').textContent='—';
    const syncAll=doc.querySelector('#sync-all'),auto=doc.querySelector('#auto-sync');
    $('#tc-sync-all').disabled=!syncAll||syncAll.disabled;
    $('#tc-auto-sync').disabled=!auto||auto.disabled;
    $('#tc-auto-sync').setAttribute('aria-pressed',auto?.getAttribute('aria-pressed')||'false');
    for(let i=0;i<FX_UNIT_COUNT;i++){
      const ui=root.querySelector('[data-tc-unit="'+i+'"]'),s=source(i);
      const effect=ui.querySelector('.tc-fx-name'),on=ui.querySelector('.tc-fx-on'),
        wet=ui.querySelector('.tc-fx-wet'),led=ui.querySelector('.tc-fx-led');
      const ready=!!s.effect;
      if(ready&&effect.options.length!==s.effect.options.length){
        effect.replaceChildren(...[...s.effect.options].map(option=>{
          const opt=doc.createElement('option');opt.value=option.value;opt.textContent=option.textContent;
          return opt;
        }));
      }
      effect.disabled=!ready;on.disabled=!ready;wet.disabled=!ready;
      if(ready){
        effect.value=s.effect.value;on.checked=s.on.checked;wet.value=s.wet.value;
        const assigned=[...(s.unit.querySelectorAll('.gfu-assign'))].some(x=>x.checked);
        const active=!!on.checked&&!!effect.value&&assigned;
        led.dataset.active=String(active);
        led.title=active?'Effect enabled and assigned to a deck':'Route unit to a deck in Global FX settings';
      }else{led.dataset.active='false';led.title='Initializing Global FX';}
    }
  }
  for(let i=0;i<FX_UNIT_COUNT;i++){
    const row=root.querySelector('[data-tc-unit="'+i+'"]');
    listen(row.querySelector('.tc-fx-open'),'click',()=>openTarget(findUnit(i)));
    for(const [selector,sourceKey,eventName,prop] of [
      ['.tc-fx-name','effect','change','value'],
      ['.tc-fx-on','on','change','checked'],
      ['.tc-fx-wet','wet','input','value']
    ]){
      listen(row.querySelector(selector),eventName,event=>{
        if(doc.body.dataset.djSkin!=='traktor')return;
        const s=source(i),native=s[sourceKey];
        if(!native||native.disabled)return;
        native[prop]=event.target[prop];
        native.dispatchEvent(new win.Event(eventName,{bubbles:true}));
        refresh();
      });
    }
  }
  listen($('#tc-leader'),'change',event=>{
    const native=doc.querySelector('#sync-master');
    if(!native||!['a','b','c','d'].includes(event.target.value))return;
    native.value=event.target.value;
    native.dispatchEvent(new win.Event('change',{bubbles:true}));
    refresh();
  });
  listen($('#tc-sync-all'),'click',()=>{const el=doc.querySelector('#sync-all');if(el&&!el.disabled)el.click();});
  listen($('#tc-auto-sync'),'click',()=>{const el=doc.querySelector('#auto-sync');if(el&&!el.disabled)el.click();refresh();});
  listen($('#tc-stem-stage'),'click',()=>openTarget(doc.querySelector('#stem-stage')));
  listen($('#tc-pattern'),'click',()=>openTarget(doc.querySelector('#traktor-pattern-player')));
  function setDetails(value,{persist=true}={}){
    if(!COCKPIT_DETAILS.includes(value))throw RangeError('Invalid cockpit details mode.');
    detail=value;doc.body.dataset.traktorDetail=value;
    $('#tc-details').setAttribute('aria-pressed',String(value==='advanced'));
    $('#tc-details').textContent=value==='advanced'?'COMPACT DECKS':'ADVANCED CONTROLS';
    if(persist){try{storage?.setItem(TRAKTOR_COCKPIT_STORAGE,JSON.stringify({details:value}));}catch{}}
    return detail;
  }
  listen($('#tc-details'),'click',()=>setDetails(detail==='advanced'?'performance':'advanced'));
  setDetails(detail,{persist:false});
  const timer=win.setInterval(refresh,850);
  listen(doc.querySelector('#dj-skin'),'change',refresh);
  const leader=doc.querySelector('#sync-master');
  if(leader)listen(leader,'change',refresh);
  refresh();
  return {element:root,refresh,setDetails,getDetails:()=>detail,destroy(){
    disposed=true;win.clearInterval(timer);
    for(const [node,type,fn] of listeners)node.removeEventListener(type,fn);
    if(library&&libraryAnchor.isConnected)libraryAnchor.after(library);
    libraryAnchor.remove();
    delete doc.body.dataset.traktorDetail;root.remove();
  }};
}
if(typeof document!=='undefined'){
  let storage=null;try{storage=window.localStorage;}catch{}
  // The controls are added after the existing workspace module; the sound engine
  // remains exclusively responsible for playback and FX state changes.
  if(document.querySelector('#dj-workspace')){
    try{window.orbitTraktorCockpit=mountTraktorCockpit({document,storage});}
    catch(error){console.warn('Original Traktor cockpit unavailable:',error.message);}
  }
}
