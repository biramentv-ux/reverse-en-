import {TRAKTOR_DECK_FX,TRAKTOR_MIXER_FX,DECK_FX_BY_NAME} from './traktor-fx-catalog.js';

// Explicitly distinguish original VECTOR Web Audio DSP from proprietary NI DSP.
export function mountTraktorFxPanel({root,letter,ensureAudio,getRack,notify=()=>{},onError=()=>{}}){
  if(!root||!getRack||!ensureAudio)throw Error('FX panel needs a deck and audio engine');
  const doc=root.ownerDocument;
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const options=TRAKTOR_DECK_FX.map(e=>
    '<option value="'+esc(e.id)+'"'+''+
    '>'+esc(e.id)+(e.kind==='buffer'?' · AudioWorklet':
  e.status==='historical-macro-approximation'?' · historical Macro FX':'')+'</option>'
  ).join('');
  const slot=i=>'<div class="tfx-slot" data-fx-slot="'+i+'"><div class="tfx-row"><strong>FX '+(i+1)+
    '</strong><select class="tfx-select" aria-label="Deck '+letter+' FX '+(i+1)+' effect">'+
    '<option value="">BYPASS</option>'+options+'</select>'+
    '<label class="tfx-check"><input class="tfx-on" type="checkbox" aria-label="Deck '+letter+
    ' FX '+(i+1)+' enabled">ON</label></div>'+
    '<label>DRY / WET <input class="tfx-amount" type="range" min="0" max="1" step="0.01" value="0.5" aria-label="Deck '+
    letter+' FX '+(i+1)+' dry wet"></label><div class="tfx-params">'+
    [0,1,2].map(j=>'<label><span class="tfx-param-label">PARAM '+(j+1)+'</span>'+
      '<input class="tfx-param" data-fx-param="'+j+'" type="range" min="0" max="1" step="0.01" value="0.5"'+
      ' aria-label="Deck '+letter+' FX '+(i+1)+' parameter '+(j+1)+'"></label>').join('')+
    '</div><small class="tfx-mode-note">Bypassed</small></div>';
  const details=doc.createElement('details');details.className='traktor-effects';
  details.innerHTML='<summary>TRAKTOR PRO 4 EFFECT REFERENCE <span class="tfx-chip">VECTOR DSP approximations</span></summary>'+
    '<p>Original Web Audio implementations inspired by documented effect families. These are not Native Instruments algorithms or sound-identical presets. Special buffer engines require AudioWorklet support; all processing is custom VECTOR DSP.</p>'+
    '<div class="tfx-master"><label>UNIT MODE <select class="tfx-mode" aria-label="Deck '+letter+' FX mode">'+
    '<option value="single">SINGLE</option><option value="group">GROUP (3 FX)</option></select></label>'+
    '<button class="tfx-reset" type="button">BYPASS ALL FX</button></div>'+
    '<div class="tfx-slots">'+slot(0)+slot(1)+slot(2)+'</div>'+
    '<div class="tfx-mixer"><label>MIXER FX <select class="tfx-mixer-select" aria-label="Deck '+letter+' mixer FX">'+
    TRAKTOR_MIXER_FX.map(e=>'<option value="'+esc(e.id)+'">'+esc(e.id)+'</option>').join('')+
    '</select></label><label class="tfx-check"><input class="tfx-mixer-on" type="checkbox">ON</label>'+
    '<label>AMOUNT <input class="tfx-mixer-amount" type="range" min="0" max="1" step="0.01" value="0.5"></label>'+
    '</div><output class="tfx-status" role="status">Choose an FX. No proprietary NI DSP is bundled.</output>';
  const ref=root.querySelector('.fx-rack');
  if(!ref)throw Error('Legacy effects must exist before FX panel');
  ref.after(details);
  const $=s=>details.querySelector(s),$$=s=>[...details.querySelectorAll(s)];
  const mode=$('.tfx-mode'),status=$('.tfx-status'),slots=$$('.tfx-slot');
  let queue=Promise.resolve();
  const show=message=>{status.textContent=message;notify(message);};
  // The controller must not silently drop a knob or FX slot change while
  // the asynchronous AudioContext initialization or prior change is running.
  const withAudio=fn=>()=>{
    queue=queue.then(async()=>{
      await ensureAudio();await fn();
    }).catch(error=>{
      status.textContent=error.message;onError(error);
    });
    return queue;
  };
  function slotState(index){
    const node=slots[index];
    return {name:node.querySelector('.tfx-select').value,
      enabled:node.querySelector('.tfx-on').checked,
      amount:Number(node.querySelector('.tfx-amount').value),
      params:[...node.querySelectorAll('.tfx-param')].map(e=>Number(e.value))};
  }
  function labels(index){
    const node=slots[index],name=node.querySelector('.tfx-select').value;
    const definition=DECK_FX_BY_NAME.get(name);
    node.querySelectorAll('.tfx-param-label').forEach((label,i)=>{
      const param=definition?.params[i]||'PARAM '+(i+1);
      label.textContent=param;
      label.parentElement.querySelector('input').setAttribute('aria-label',
        'Deck '+letter+' '+name+' '+param);
    });
    const macro=definition?.status==='historical-macro-approximation';
    node.querySelector('.tfx-mode-note').textContent=definition?
      definition.kind==='buffer'?'AudioWorklet capture / digital buffer DSP approximation; not Traktor-identical.':
      macro?'Historical Macro FX candidate; one-knob approximation, not NI DSP.':
      'Original VECTOR approximation; not Traktor-identical.':'Bypassed';
    node.hidden=mode.value==='single'&&index>0;
    node.querySelectorAll('input,select').forEach(input=>{
      const reserved=macro&&input.classList.contains('tfx-param')&&
        Number(input.dataset.fxParam)>0;
      input.disabled=(mode.value==='single'&&index>0)||reserved;
    });
  }
  const applySlot=index=>withAudio(()=>{
    const rack=getRack();if(!rack)throw Error('Audio FX rack unavailable');
    rack.setMode(mode.value);rack.configure(index,slotState(index));
    show('FX '+(index+1)+': '+(slotState(index).name||'bypass')+'. Original Web Audio approximation.');
  });
  const applyMixer=withAudio(()=>{
    const rack=getRack();if(!rack)throw Error('Audio FX rack unavailable');
    rack.configureMixer({name:$('.tfx-mixer-select').value,
      enabled:$('.tfx-mixer-on').checked,amount:Number($('.tfx-mixer-amount').value)});
    show('MIXER FX: '+$('.tfx-mixer-select').value+' (original Web Audio approximation).');
  });
  slots.forEach((node,index)=>{
    const update=applySlot(index);
    node.querySelector('.tfx-select').addEventListener('change',()=>{labels(index);update();});
    node.querySelector('.tfx-on').addEventListener('change',update);
    node.querySelector('.tfx-amount').addEventListener('input',update);
    node.querySelectorAll('.tfx-param').forEach(input=>input.addEventListener('input',update));
    labels(index);
  });
  mode.addEventListener('change',withAudio(()=>{
    const rack=getRack();rack.setMode(mode.value);
    slots.forEach((node,index)=>{
      if(index>0&&mode.value==='single')node.querySelector('.tfx-on').checked=false;
      labels(index);
    });
    show(mode.value==='single'?'Single FX mode':'Group FX mode: 3 serial effects.');
  }));
  $('.tfx-mixer-select').addEventListener('change',applyMixer);
  $('.tfx-mixer-on').addEventListener('change',applyMixer);
  $('.tfx-mixer-amount').addEventListener('input',applyMixer);
  $('.tfx-reset').addEventListener('click',withAudio(()=>{
    const rack=getRack();rack.clear();
    slots.forEach(node=>{node.querySelector('.tfx-on').checked=false;node.querySelector('.tfx-amount').value='0';});
    $('.tfx-mixer-on').checked=false;show('All FX units bypassed.');
  }));
  return {root:details,mode,slots,status};
}
