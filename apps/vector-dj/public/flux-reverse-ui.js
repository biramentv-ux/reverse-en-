import {FluxReverseController} from './flux-reverse.js';
export function mountFluxReverse({root,letter,getDeck,getCues,onError=()=>{}}){
  if(!root||!getDeck||!getCues)throw Error('Flux requires a real live deck');
  const doc=root.ownerDocument,controller=new FluxReverseController(getDeck);
  const panel=doc.createElement('div');panel.className='flux-transport';
  panel.innerHTML='<strong>TRAKTOR-INSPIRED TRANSPORT</strong>'+
    '<button type="button" class="flux-enable" aria-pressed="false" title="Keep a virtual forward playhead while holding a cue or reverse">FLUX OFF</button>'+
    '<label>CUE <select class="flux-target" aria-label="Deck '+letter+' temporary Flux Hot Cue">'+
    Array.from({length:16},(_,i)=>'<option value="'+i+'">HOT CUE '+String(i+1).padStart(2,'0')+'</option>').join('')+'</select></label>'+
    '<button type="button" class="flux-hold" title="Hold to jump to selected cue, release to resume virtual playhead">HOLD CUE</button>'+
    '<button type="button" class="reverse-hold" title="Hold for actual reversed audio; release to resume">HOLD REVERSE</button>'+
    '<output class="flux-status" role="status" aria-live="polite">Load and play a track first.</output>';
  const parent=root.querySelector('.transport');if(!parent)throw Error('Deck transport is missing');
  parent.after(panel);
  const $=s=>panel.querySelector(s),status=message=>{$('.flux-status').textContent=message;};
  const release=owner=>{
    const ok=controller.release(owner);
    if(ok){
      $('.flux-hold').classList.remove('active');$('.reverse-hold').classList.remove('active');
      status('Returned to '+(controller.flux?'virtual Flux timeline.':'normal audio playback.'));
    }
    return ok;
  };
  const engage=(type,owner)=>{
    try{
      const deck=getDeck();
      if(!deck?.buffer||!deck.playing){status('Load and PLAY a track before holding Cue or Reverse.');return false;}
      let ok=false;
      if(type==='cue'){
        const index=Number($('.flux-target').value),position=getCues()?.[index];
        if(position==null){status('Save Hot Cue '+(index+1)+' before using Flux Hold.');return false;}
        ok=controller.beginCue(position,owner);
        if(!ok)status('Enable FLUX first and release any active hold.');
      }else{
        ok=controller.beginReverse(owner);
      }
      if(ok){$(type==='cue'?'.flux-hold':'.reverse-hold').classList.add('active');
        status(type==='cue'?'Temporary Cue held; release to restore Flux time.':
          'Reversed PCM is playing; release to stop reverse.');}
      return ok;
    }catch(error){status(error.message);onError(error);return false;}
  };
  $('.flux-enable').onclick=()=>{
    release();const on=controller.enable(!controller.flux);
    $('.flux-enable').textContent='FLUX '+(on?'ON':'OFF');
    $('.flux-enable').setAttribute('aria-pressed',String(on));
    status(on?'Flux forward timeline enabled. Hold an existing Hot Cue or Reverse.':'Flux disabled.');
  };
  for(const [selector,type] of [['.flux-hold','cue'],['.reverse-hold','reverse']]){
    const button=$(selector);
    button.addEventListener('pointerdown',e=>{
      if(e.button!==0)return;e.preventDefault();
      const owner='pointer:'+e.pointerId;
      if(engage(type,owner))button.setPointerCapture?.(e.pointerId);
    });
    for(const name of ['pointerup','pointercancel','lostpointercapture'])
      button.addEventListener(name,e=>release('pointer:'+e.pointerId));
    button.addEventListener('keydown',e=>{
      if(![' ','Enter'].includes(e.key))return;e.preventDefault();e.stopPropagation();
      if(!e.repeat)engage(type,'keyboard');
    });
    button.addEventListener('keyup',e=>{
      if(![' ','Enter'].includes(e.key))return;e.preventDefault();e.stopPropagation();release('keyboard');
    });
    button.addEventListener('blur',()=>release('keyboard'));
  }
  const onBlur=()=>release();
  const onHidden=()=>{if(doc.hidden)release();};
  doc.defaultView?.addEventListener('blur',onBlur);
  doc.addEventListener('visibilitychange',onHidden);
  // Hot cue pads are momentary while Flux is on.
  const holdCue=(position,owner)=>{
    const ok=controller.flux&&controller.beginCue(position,owner);
    if(ok)status('Hot Cue held in Flux; release to return.');
    return ok;
  };
  return{element:panel,controller,release,holdCue,reset:()=>{release();controller.enable(false);$('.flux-enable').textContent='FLUX OFF';},
    destroy:()=>{
      release();doc.defaultView?.removeEventListener('blur',onBlur);
      doc.removeEventListener('visibilitychange',onHidden);
      panel.remove();
    }};
}
