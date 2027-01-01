import {FluxReverseController,releaseFx} from './flux-reverse.js';
export function mountFluxReverse({root,letter,getDeck,getCues,getRoll=()=>null,onLoadCue=null,getSlice=()=>null,getBeatSeconds=()=>.5,onError=()=>{},onKeySync=null,onCueColor=null,getCueColor=()=>'',cueColorNames=[],onCueName=null,getCueName=()=>''}){
  if(!root||!getDeck||!getCues)throw Error('Flux requires a real live deck');
  const doc=root.ownerDocument,controller=new FluxReverseController(getDeck);
  const panel=doc.createElement('div');panel.className='flux-transport';
  // Pad modes, like on hardware decks. Gain, key and status stay visible in every mode.
  const modes=[['cue','HOT CUE'],['roll','ROLL'],['slicer','SLICER'],['keyboard','KEYBOARD'],['fx','FX'],['padfx','PAD FX']];
  const id=mode=>'pads-'+letter+'-'+mode;
  const page=(mode,html)=>'<div class="pad-page" role="tabpanel" id="'+id(mode)+'" data-page="'+mode+'" aria-labelledby="'+id(mode)+'-tab"'+(mode==='cue'?'':' hidden')+'>'+html+'</div>';
  panel.innerHTML='<div class="deck-strip">'+
    '<button type="button" class="flux-enable" aria-pressed="false" title="Keep a virtual forward playhead while holding a cue or reverse">FLUX OFF</button>'+
    '<label>GAIN <input type="range" class="deck-gain" min="-12" max="12" step="0.5" value="0" aria-label="Deck '+letter+' gain in dB"><output class="deck-gain-value">0.0 dB</output></label>'+
    '<button type="button" class="auto-gain" aria-pressed="false" title="Level tracks automatically on load">AUTO GAIN</button>'+
    '<label>KEY SHIFT <select class="key-shift" aria-label="Deck '+letter+' key shift in semitones">'+[6,5,4,3,2,1,0,-1,-2,-3,-4,-5,-6].map(n=>'<option value="'+n+'"'+(n?'':' selected')+'>'+(n>0?'+':'')+n+'</option>').join('')+'</select></label>'+
    '<button type="button" class="key-sync" title="Shift this deck into key with the sync leader">KEY SYNC</button>'+
    '</div>'+
    '<div class="pad-tabs" role="tablist" aria-label="Deck '+letter+' pad mode">'+modes.map(([mode,label],i)=>'<button type="button" role="tab" class="pad-tab" id="'+id(mode)+'-tab" data-mode="'+mode+'" aria-controls="'+id(mode)+'" aria-selected="'+!i+'" tabindex="'+(i?-1:0)+'">'+label+'</button>').join('')+'</div>'+
    page('cue',
    '<label>CUE <select class="flux-target" aria-label="Deck '+letter+' temporary Flux Hot Cue">'+
    Array.from({length:16},(_,i)=>'<option value="'+i+'">HOT CUE '+String(i+1).padStart(2,'0')+'</option>').join('')+'</select></label>'+
    '<button type="button" class="flux-hold" title="Hold to jump to selected cue, release to resume virtual playhead">HOLD CUE</button>'+
    '<label>COLOR <select class="cue-color" aria-label="Deck '+letter+' Hot Cue color"><option value="">none</option>'+cueColorNames.map(name=>'<option value="'+name+'">'+name+'</option>').join('')+'</select></label>'+
    '<label>NAME <input class="cue-name" maxlength="40" placeholder="Drop, Vocal…" aria-label="Deck '+letter+' Hot Cue name"></label>'+
    '<button type="button" class="load-cue-set" title="Start this track here every time it is loaded">SET LOAD CUE</button><button type="button" class="load-cue-clear">CLEAR LOAD CUE</button>'+
    '<button type="button" class="fade-in-set" title="Cruise starts this track here">SET FADE IN</button><button type="button" class="fade-out-set" title="Cruise starts mixing out here">SET FADE OUT</button><button type="button" class="fade-clear">CLEAR FADES</button>')+
    page('roll',
    '<span class="roll-row">ROLL '+[[.125,'⅛'],[.25,'¼'],[.5,'½'],[1,'1']].map(([beats,label])=>'<button type="button" class="roll-hold" data-roll="'+beats+'" aria-label="Deck '+letter+' hold loop roll '+beats+' beats">'+label+'</button>').join('')+'</span>'+
    '<button type="button" class="loop-back" title="Move the active loop back by its length">◀ LOOP</button>'+
    '<button type="button" class="loop-forward" title="Move the active loop forward by its length">LOOP ▶</button>')+
    page('slicer',
    '<span class="slicer-row">SLICER '+[1,2,3,4,5,6,7,8].map(n=>'<button type="button" class="slice-hold" data-slice="'+(n-1)+'" aria-label="Deck '+letter+' slice '+n+'">'+n+'</button>').join('')+'</span>')+
    page('keyboard',
    '<label>KEYBOARD CUE <select class="kb-cue" aria-label="Deck '+letter+' keyboard mode cue">'+Array.from({length:16},(_,i)=>'<option value="'+i+'">'+(i+1)+'</option>').join('')+'</select></label>'+
    '<span class="kb-row">'+[-5,-4,-3,-2,-1,0,1,2,3,4,5].map(n=>'<button type="button" class="kb-note" data-note="'+n+'" aria-label="Deck '+letter+' play cue at '+n+' semitones">'+(n>0?'+':'')+n+'</button>').join('')+'</span>')+
    page('fx',
    '<button type="button" class="reverse-hold" title="Hold for actual reversed audio; release to resume">HOLD REVERSE</button>'+
    '<span class="release-row">RELEASE FX <button type="button" class="release-fx" data-fx="brake">VINYL BRAKE</button><button type="button" class="release-fx" data-fx="echo">ECHO OUT</button><button type="button" class="release-fx" data-fx="backspin">BACKSPIN</button></span>')+
    page('padfx','<div class="padfx-slot"></div>')+
    '<output class="flux-status" role="status" aria-live="polite">Load and play a track first.</output>';
  const parent=root.querySelector('.transport');if(!parent)throw Error('Deck transport is missing');
  parent.after(panel);
  const $=s=>panel.querySelector(s),status=message=>{$('.flux-status').textContent=message;};
  const release=owner=>{
    const ok=controller.release(owner);
    if(ok){
      panel.querySelectorAll('.roll-hold,.slice-hold').forEach(b=>b.classList.remove('active'));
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
  const tabs=[...panel.querySelectorAll('.pad-tab')];
  const selectMode=mode=>{
    if(!tabs.some(tab=>tab.dataset.mode===mode))return false;
    // A held pad must never stay stuck on a page that is no longer visible.
    release();
    for(const tab of tabs){const on=tab.dataset.mode===mode;tab.setAttribute('aria-selected',String(on));tab.setAttribute('tabindex',on?'0':'-1');}
    for(const el of panel.querySelectorAll('.pad-page'))el.hidden=el.dataset.page!==mode;
    return true;
  };
  tabs.forEach((tab,i)=>{
    tab.onclick=()=>selectMode(tab.dataset.mode);
    tab.addEventListener('keydown',e=>{
      if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();e.stopPropagation();
      const next=tabs[(i+(e.key==='ArrowRight'?1:tabs.length-1))%tabs.length];
      selectMode(next.dataset.mode);next.focus();
    });
  });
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
  for(const button of panel.querySelectorAll('.roll-hold,.slice-hold')){
    const start=owner=>{
      try{const ok=controller.beginRoll(button.dataset.slice?getSlice(Number(button.dataset.slice)):getRoll(Number(button.dataset.roll)),owner);
        if(ok){button.classList.add('active');status('Loop roll; release to return.');}else status('PLAY a track to use loop roll.');return ok;
      }catch(error){status(error.message);onError(error);return false;}
    };
    button.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();if(start('pointer:'+e.pointerId))button.setPointerCapture?.(e.pointerId);});
    for(const name of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(name,e=>release('pointer:'+e.pointerId));
    button.addEventListener('keydown',e=>{if(![' ','Enter'].includes(e.key))return;e.preventDefault();e.stopPropagation();if(!e.repeat)start('keyboard');});
    button.addEventListener('keyup',e=>{if(![' ','Enter'].includes(e.key))return;e.preventDefault();e.stopPropagation();release('keyboard');});
    button.addEventListener('blur',()=>release('keyboard'));
    button.addEventListener('roll-start',e=>start('midi:'+e.detail));button.addEventListener('roll-end',e=>release('midi:'+e.detail));
  }
  for(const [selector,direction] of [['.loop-back',-1],['.loop-forward',1]])$(selector).onclick=()=>{
    const deck=getDeck(),loop=deck?.loop;if(!loop){status('Set a loop first.');return;}
    const length=loop.end-loop.start,start=loop.start+direction*length;
    if(start<0||start+length>deck.buffer.duration){status('The loop is at the edge of the track.');return;}
    deck.setLoopRegion({start,end:start+length},{wrap:true});status('Loop moved.');
  };
  const showGain=()=>{const deck=getDeck(),db=deck?.gainDb??0;$('.deck-gain').value=String(db);$('.deck-gain-value').textContent=db.toFixed(1)+' dB';
    $('.auto-gain').setAttribute('aria-pressed',String(!!deck?.autoGain));$('.auto-gain').classList.toggle('active',!!deck?.autoGain);$('.key-shift').value=String(deck?.keyShift??0);};
  $('.deck-gain').oninput=()=>{const deck=getDeck();if(!deck){showGain();return;}deck.autoGain=false;deck.setGainDb(Number($('.deck-gain').value));showGain();};
  $('.auto-gain').onclick=()=>{const deck=getDeck();if(!deck){status('Load a track first.');return;}deck.setAutoGain(!deck.autoGain);showGain();};
  $('.key-sync').onclick=()=>{try{status(onKeySync?.()||'Key Sync is unavailable.');}catch(error){status(error.message);}showGain();};
  const showCueColor=()=>{const slot=Number($('.flux-target').value);$('.cue-color').value=getCueColor(slot);$('.cue-name').value=getCueName(slot);};
  $('.cue-name').onfocus=showCueColor;
  $('.cue-name').onchange=async()=>{
    const name=$('.cue-name').value.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,40);
    try{status(await onCueName?.(Number($('.flux-target').value),name)||'Load a track first.');}catch(error){status(error.message);onError(error);}
    showCueColor();
  };
  $('.flux-target').onchange=showCueColor;
  $('.cue-color').onchange=async()=>{
    try{status(await onCueColor?.(Number($('.flux-target').value),$('.cue-color').value)||'Load a track first.');}catch(error){status(error.message);onError(error);}
    showCueColor();
  };
  $('.key-shift').onchange=()=>{try{getDeck()?.setKeyShift(Number($('.key-shift').value));}catch(error){status(error.message);}showGain();};
  for(const [selector,clear] of [['.load-cue-set',false],['.load-cue-clear',true]])$(selector).onclick=async()=>{
    try{const message=await onLoadCue?.(clear);status(message||'Load a track first.');}catch(error){status(error.message);onError(error);}
  };
  const marker=async(clear,field)=>{const message=await onLoadCue?.(clear,field);status(message||'Load a track first.');};
  $('.fade-in-set').onclick=()=>marker(false,'fadeIn').catch(onError);
  $('.fade-out-set').onclick=()=>marker(false,'fadeOut').catch(onError);
  $('.fade-clear').onclick=()=>marker(true,'fadeIn').then(()=>marker(true,'fadeOut')).catch(onError);
  for(const button of panel.querySelectorAll('.kb-note'))button.onclick=()=>{
    try{const deck=getDeck(),index=Number($('.kb-cue').value),position=getCues()?.[index];
      if(position==null){status('Save Hot Cue '+(index+1)+' first.');return;}
      release();deck.setKeyShift(Number(button.dataset.note));deck.seek(position);if(!deck.playing)deck.play();showGain();
    }catch(error){status(error.message);}
  };
  for(const button of panel.querySelectorAll('.release-fx'))button.onclick=()=>{
    try{release();releaseFx(getDeck(),button.dataset.fx,getBeatSeconds());status(button.textContent+'.');}catch(error){status(error.message);}
  };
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
  return{element:panel,controller,release,holdCue,selectMode,refresh:()=>{showGain();showCueColor();},reset:()=>{release();controller.enable(false);$('.flux-enable').textContent='FLUX OFF';},
    destroy:()=>{
      release();doc.defaultView?.removeEventListener('blur',onBlur);
      doc.removeEventListener('visibilitychange',onHidden);
      panel.remove();
    }};
}
