import {TRAKTOR_DECK_FX,TRAKTOR_MIXER_FX} from './traktor-fx-catalog.js';
import {defaultGlobalFxState,validateGlobalFxState,parseGlobalFxPreset,
 serializeGlobalFxState,GLOBAL_FX_STORAGE_KEY} from './global-fx-matrix.js';

const html=s=>String(s).replace(/[&<>"']/g,c=>({
 '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
const option=(name,value)=>'<option value="'+html(value)+'">'+html(name)+'</option>';

export function mountGlobalFxUnits({document,engine,notify=()=>{},onError=()=>{}}){
  if(!document?.querySelector||!engine)throw Error('Global FX controls need a DJ app');
  const mixer=document.querySelector('.mixer');
  if(!mixer)throw Error('Mixer layout must exist before global FX controls');
  let state=defaultGlobalFxState(),storedMessage='';
  try{
    const value=globalThis.localStorage?.getItem(GLOBAL_FX_STORAGE_KEY);
    if(value)state=parseGlobalFxPreset(value);
  }catch(error){
    storedMessage='Saved FX preset unavailable ('+error.message+'). Defaults retained.';
  }
  const selectFx=TRAKTOR_DECK_FX.map(item=>
    option(item.id+(item.status==='historical-macro-approximation'?' · historical':''),item.id)).join('');
  const selectMixer=TRAKTOR_MIXER_FX.map(item=>option(item.id,item.id)).join('');
  const slot=(id,index,item)=>'<div class="gfu-slot" data-slot="'+index+'">'+
    '<label>FX '+(index+1)+'<select class="gfu-effect" aria-label="Unit '+(id+1)+' FX '+(index+1)+' effect">'+
      option('BYPASS','')+selectFx+'</select></label>'+
    '<label class="gfu-check"><input class="gfu-slot-on" type="checkbox">ON</label>'+
    '<label>WET <input class="gfu-slot-wet" type="range" min="0" max="1" step="0.01"></label>'+
    '<div class="gfu-parameters">'+Array.from({length:3},(_,p)=>
      '<label>P'+(p+1)+'<input class="gfu-param" type="range" data-param="'+p+
      '" min="0" max="1" step="0.01"></label>').join('')+'</div></div>';
  const unit=(index,item)=>'<section class="gfu-unit" data-global-unit="'+index+
   '" aria-label="Global FX Unit '+(index+1)+'">'+
   '<header><strong>GLOBAL FX '+(index+1)+'</strong>'+
   '<label>FX MODE <select class="gfu-mode" aria-label="FX Unit '+(index+1)+' mode">'+
   option('SINGLE','single')+option('GROUP · 3 FX','group')+'</select></label>'+
   '<label>ROUTING <select class="gfu-routing" aria-label="FX Unit '+(index+1)+' routing">'+
   option('INSERT · pre-fader','insert')+option('POST-FADER','post-fader')+
   option('INTERNAL AUX SEND · not external Traktor Send','aux-send')+'</select></label></header>'+
   '<div class="gfu-assignments" role="group" aria-label="Global FX Unit '+(index+1)+' deck assignments">'+
   ['A','B','C','D'].map((letter,d)=>
    '<label class="gfu-check"><input type="checkbox" class="gfu-assign" data-deck="'+d+
    '" aria-label="Assign global FX unit '+(index+1)+' to deck '+letter+'">Deck '+letter+'</label>').join('')+
   '</div><div class="gfu-slots">'+item.slots.map((s,i)=>slot(index,i,s)).join('')+'</div>'+
   '<div class="gfu-mixer"><label>EXTRA MIXER FX<select class="gfu-mixer-name">'+selectMixer+
   '</select></label><label class="gfu-check"><input class="gfu-mixer-on" type="checkbox">ON</label>'+
   '<label>WET <input class="gfu-mixer-wet" type="range" min="0" max="1" step="0.01"></label></div></section>';
  const root=document.createElement('details');root.id='global-fx-units';
  root.className='global-fx-units';
  root.innerHTML='<summary>GLOBAL FX UNITS 1–4 · DECK A–D ASSIGNMENTS</summary>'+
    '<p class="gfu-warning">Four globally configured units with independent per-deck processing. INSERT operates before the channel fader; POST-FADER operates after it; AUX SEND uses an internal wet-only bus. This is an original VECTOR implementation, not a copy of Traktor DSP or its external hardware Send route.</p>'+
    '<div class="gfu-toolbar"><button type="button" id="gfu-export">Export FX preset</button>'+
    '<label>Import FX preset (.json)<input type="file" id="gfu-import" accept=".json,application/json"></label>'+
    '<button type="button" id="gfu-defaults">Reset all 4 units</button></div>'+
    '<div class="gfu-units">'+state.units.map((item,i)=>unit(i,item)).join('')+
    '</div><output id="gfu-status" role="status" aria-live="polite">'+
    html(storedMessage||'Four global FX Units ready. Nothing assigned until a deck is checked.')+'</output>';
  mixer.append(root);
  const $=selector=>root.querySelector(selector);
  const $$=selector=>Array.from(root.querySelectorAll(selector));
  const rows=$$('.gfu-unit'),status=$('#gfu-status');
  const setStatus=message=>{status.textContent=message;};
  const getRows=()=>{
    const next=defaultGlobalFxState();
    next.units=rows.map((row,i)=>({
      mode:row.querySelector('.gfu-mode').value,
      routing:row.querySelector('.gfu-routing').value,
      decks:$$('.gfu-unit[data-global-unit="'+i+'"] .gfu-assign').map(x=>x.checked),
      slots:[...row.querySelectorAll('.gfu-slot')].map(slot=>({
        name:slot.querySelector('.gfu-effect').value,
        enabled:slot.querySelector('.gfu-slot-on').checked,
        amount:Number(slot.querySelector('.gfu-slot-wet').value),
        params:[...slot.querySelectorAll('.gfu-param')].map(x=>Number(x.value))
      })),
      mixer:{
        name:row.querySelector('.gfu-mixer-name').value,
        enabled:row.querySelector('.gfu-mixer-on').checked,
        amount:Number(row.querySelector('.gfu-mixer-wet').value)
      }
    }));
    return validateGlobalFxState(next);
  };
  function draw(next){
    state=validateGlobalFxState(next);
    rows.forEach((row,i)=>{
      const u=state.units[i];
      row.querySelector('.gfu-mode').value=u.mode;
      row.querySelector('.gfu-routing').value=u.routing;
      row.querySelectorAll('.gfu-assign').forEach((input,d)=>input.checked=u.decks[d]);
      row.querySelectorAll('.gfu-slot').forEach((slot,k)=>{
        const value=u.slots[k];
        slot.querySelector('.gfu-effect').value=value.name;
        slot.querySelector('.gfu-slot-on').checked=value.enabled;
        slot.querySelector('.gfu-slot-wet').value=String(value.amount);
        slot.querySelectorAll('.gfu-param').forEach((p,j)=>p.value=String(value.params[j]));
      });
      row.querySelector('.gfu-mixer-name').value=u.mixer.name;
      row.querySelector('.gfu-mixer-on').checked=u.mixer.enabled;
      row.querySelector('.gfu-mixer-wet').value=u.mixer.amount;
      refreshRow(row);
    });
  }
  function refreshRow(row){
    const single=row.querySelector('.gfu-mode').value==='single';
    row.querySelectorAll('.gfu-slot').forEach((node,index)=>{
      node.hidden=single&&index>0;
      if(single&&index>0)node.querySelector('.gfu-slot-on').checked=false;
    });
    const send=row.querySelector('.gfu-routing').value==='aux-send';
    row.querySelector('.gfu-routing').title=send?
      'Internal wet-only AUX send; external Traktor Send requires external audio interface.':'';
  }
  let pending=Promise.resolve();
  const update=()=>{pending=pending.then(async()=>{
    const next=getRows();
    await engine.init();
    engine.globalFx.setState(next);
    state=next;
    try{globalThis.localStorage?.setItem(GLOBAL_FX_STORAGE_KEY,serializeGlobalFxState(next));}
    catch(error){setStatus('FX active but cannot persist: '+error.message);return false;}
    const active=next.units.map((u,i)=>u.decks.some(Boolean)?i+1:0).filter(Boolean);
    setStatus('FX routing applied · active assigned units: '+(active.join(', ')||'none')+'.');
    return true;
  }).catch(error=>{setStatus(error.message);onError(error);return false;});
  return pending;};
  root.addEventListener('change',event=>{
    if(event.target?.closest('.gfu-unit')){
      const row=event.target.closest('.gfu-unit');
      if(event.target.matches('.gfu-mode'))refreshRow(row);
      void update();
    }
  });
  root.addEventListener('input',event=>{
    if(event.target?.matches('input[type="range"]')&&event.target.closest('.gfu-unit'))
      void update();
  });
  $('#gfu-defaults').addEventListener('click',()=>{
    draw(defaultGlobalFxState());
    void update();setStatus('All units reset; settings will be saved.');
  });
  $('#gfu-export').addEventListener('click',()=>{
    try{
      const json=serializeGlobalFxState(getRows());
      const url=URL.createObjectURL(new Blob([json],{type:'application/json'}));
      const a=document.createElement('a');
      a.href=url;a.download='vector-four-global-fx.json';
      document.body.append(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      setStatus('Exported four-unit FX preset as local JSON.');
    }catch(error){setStatus(error.message);onError(error);}
  });
  $('#gfu-import').addEventListener('change',async event=>{
    const input=event.target, file=input.files?.[0];input.value='';
    if(!file)return;
    try{
      if(file.size>65536||file.size<2)throw Error('FX preset must be 2–65536 bytes');
      const next=parseGlobalFxPreset(await file.text());
      draw(next);
      // update handles engine and storage failures; do not overwrite its
      // error or durability warning with an unconditional success message.
      if(await update())setStatus('Imported and applied four-unit FX preset.');
    }catch(error){setStatus(error.message);onError(error);}
  });
  draw(state);
  // Cache the validated preset before the user starts Web Audio. The engine
  // restores it AFTER the AudioWorklet is registered, including after reload.
  engine.pendingGlobalFxState=state;
  globalThis.addEventListener?.('vector-global-fx-restored',()=>{
    setStatus('Stored FX1–4 routing restored to the real audio engine.');
  });
  return {root,getState:()=>validateGlobalFxState(getRows()),apply:update,draw,
    get ready(){return pending;}};
}
