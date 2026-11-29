// Uses only real VECTOR DSP processors; no proprietary rekordbox implementation.
import {BEAT_FX,COLOR_FX,BEAT_CHOICES,PAD_PRESETS} from './rekordbox-fx.js';
const text=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
const option=(label,value)=>'<option value="'+text(value)+'">'+text(label)+'</option>';
export function mountRekordboxFxPanel({root,letter,ensureAudio,getRack,notify=()=>{},onError=()=>{}}){
  if(!root||typeof getRack!=='function'||typeof ensureAudio!=='function')
    throw Error('Rekordbox-inspired controls require a real audio deck');
  if(root.querySelector('.rbx-effects'))throw Error('Rekordbox-inspired panel already mounted');
  const doc=root.ownerDocument;
  const panel=doc.createElement('details');panel.className='rbx-effects';
  panel.innerHTML='<summary>REKORDBOX-INSPIRED FX · ORIGINAL VECTOR DSP</summary>'+
    '<p class="rbx-note">Independent approximations. Not AlphaTheta algorithms, device unlock, or original rekordbox presets. Sound Color FX is neutral at center. Pad FX is hold-to-play; only one pad effect per deck is supported in this version.</p>'+
    '<div class="rbx-fx-line"><strong>BEAT FX</strong>'+
    '<label>TYPE <select class="rbx-beat-type" aria-label="Deck '+letter+' Beat FX">'+
    Object.keys(BEAT_FX).map(x=>option(x,x)).join('')+'</select></label>'+
    '<label>BEATS <select class="rbx-beat-beats" aria-label="Deck '+letter+' Beat FX division">'+
    BEAT_CHOICES.map(x=>option(x+' beats',x)).join('')+'</select></label>'+
    '<label>DEPTH <input class="rbx-beat-depth" type="range" min="0" max="1" step=".01" value=".4" aria-label="Deck '+letter+' Beat FX wet"></label>'+
    '<label class="rbx-inline"><input class="rbx-beat-enable" type="checkbox"> ON</label></div>'+
    '<div class="rbx-fx-line"><strong>SOUND COLOR FX</strong>'+
    '<label>TYPE <select class="rbx-color-type" aria-label="Deck '+letter+' color effect">'+
    Object.keys(COLOR_FX).map(x=>option(x,x)).join('')+'</select></label>'+
    '<label>COLOR -1 / +1 <input class="rbx-color-position" type="range" min="-1" max="1" step=".01" value="0" aria-label="Deck '+letter+' bipolar COLOR"></label>'+
    '<button class="rbx-color-center" type="button">CENTER 0</button>'+
    '<output class="rbx-color-readout">0.00</output></div>'+
    '<div class="rbx-pads-heading"><strong>PAD FX</strong><button type="button" class="rbx-bank" data-bank="0" aria-pressed="true">BANK 1</button>'+
    '<button type="button" class="rbx-bank" data-bank="1" aria-pressed="false">BANK 2</button>'+
    '<button type="button" class="rbx-stop-pad">RELEASE</button></div>'+
    '<div class="rbx-pads" role="group" aria-label="Deck '+letter+' Pad FX">'+
    Array.from({length:16},(_,i)=>'<button type="button" class="rbx-pad" data-pad="'+i+'" aria-label="Deck '+letter+
      ' Pad FX '+(i+1)+'" aria-pressed="false"><span>'+(i+1)+'</span><small></small></button>').join('')+'</div>'+
    '<output class="rbx-status" role="status" aria-live="polite">Original VECTOR processors are ready on first audio interaction.</output>';
  const reference=root.querySelector('.traktor-effects')||root.querySelector('.fx-rack');
  if(!reference)throw Error('Deck effects panel is missing');
  reference.after(panel);
  const $=s=>panel.querySelector(s),$$=s=>[...panel.querySelectorAll(s)];
  const status=$('.rbx-status');
  let queue=Promise.resolve(),bank=0,held=null;
  const report=message=>{status.textContent=message;};
  const enqueue=operation=>{
    queue=queue.then(async()=>{
      await ensureAudio();
      const rack=getRack();if(!rack)throw Error('Rekordbox-inspired DSP rack is unavailable');
      operation(rack);
    }).catch(error=>{report(error.message);onError(error);});
    return queue;
  };
  const applyBeat=()=>enqueue(rack=>{
    const value=rack.setBeat({name:$('.rbx-beat-type').value,
      beats:Number($('.rbx-beat-beats').value),wet:Number($('.rbx-beat-depth').value),
      enabled:$('.rbx-beat-enable').checked});
    report('Deck '+letter+' Beat FX '+value.name+(value.enabled?' enabled':' bypassed')+'.');
  });
  const applyColor=()=>enqueue(rack=>{
    const value=rack.setColor($('.rbx-color-type').value,Number($('.rbx-color-position').value));
    report('Deck '+letter+' '+value.name+' COLOR '+value.position.toFixed(2)+'.');
  });
  const updateColor=()=>{$('.rbx-color-readout').textContent=Number($('.rbx-color-position').value).toFixed(2);applyColor();};
  for(const selector of ['.rbx-beat-type','.rbx-beat-beats','.rbx-beat-enable'])
    $(selector).addEventListener('change',applyBeat);
  $('.rbx-beat-depth').addEventListener('input',applyBeat);
  $('.rbx-color-type').addEventListener('change',updateColor);
  $('.rbx-color-position').addEventListener('input',updateColor);
  $('.rbx-color-center').onclick=()=>{$('.rbx-color-position').value='0';updateColor();};
  const labelPad=i=>{
    const preset=PAD_PRESETS[(i+bank*8)%PAD_PRESETS.length];
    return preset.name;
  };
  function refreshPads(){
    $$('.rbx-bank').forEach(button=>{
      const active=Number(button.dataset.bank)===bank;
      button.classList.toggle('active',active);
      button.setAttribute('aria-pressed',String(active));
    });
    $$('.rbx-pad').forEach((button,i)=>button.querySelector('small').textContent=labelPad(i));
  }
  function release(owner=null){
    if(!held||owner!==null&&held.owner!==owner)return false;
    const active=held;held=null;
    active.button.classList.remove('active');active.button.setAttribute('aria-pressed','false');
    getRack()?.releasePad(active.owner);
    return true;
  }
  const start=(button,owner)=>{
    if(held)release();
    const index=Number(button.dataset.pad);
    held={owner,index,button};
    button.classList.add('active');button.setAttribute('aria-pressed','true');
    enqueue(rack=>{
      // Protect against very fast taps while AudioContext is initializing.
      if(!held||held.owner!==owner||held.button!==button)return;
      rack.pressPad(index,{bank,owner});
      report('Deck '+letter+' Pad FX '+labelPad(index)+' active while held.');
    });
  };
  for(const button of $$('.rbx-pad')){
    button.addEventListener('pointerdown',event=>{
      if(event.button!==0)return;
      event.preventDefault();
      const owner='pointer:'+event.pointerId;
      start(button,owner);
      button.setPointerCapture?.(event.pointerId);
    });
    for(const name of ['pointerup','pointercancel','lostpointercapture'])
      button.addEventListener(name,event=>release('pointer:'+event.pointerId));
    button.addEventListener('keydown',event=>{
      if(![' ','Enter'].includes(event.key)||event.repeat)return;
      event.preventDefault();event.stopPropagation();start(button,'keyboard');
    });
    button.addEventListener('keyup',event=>{
      if(![' ','Enter'].includes(event.key))return;
      event.preventDefault();event.stopPropagation();release('keyboard');
    });
    button.addEventListener('blur',()=>release('keyboard'));
    button.addEventListener('click',event=>event.preventDefault());
  }
  $$('.rbx-bank').forEach(button=>button.addEventListener('click',()=>{
    release();bank=Number(button.dataset.bank);refreshPads();
  }));
  $('.rbx-stop-pad').onclick=()=>release();
  const onBlur=()=>release();
  doc.defaultView?.addEventListener('blur',onBlur);
  doc.addEventListener('visibilitychange',()=>{if(doc.hidden)release();});
  $('.rbx-beat-beats').value='1';
  refreshPads();
  return{release,refreshPads,getBank:()=>bank,element:panel};
}
