// Original VECTOR pattern controls, modeled on documented Traktor FX workflow.
import {PATTERN_KITS,PATTERN_INSTRUMENTS,PATTERN_PRESETS,
  PATTERN_STORAGE_KEY,readPatternState,validatePatternState} from './pattern-player.js';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
const opts=(values,selected)=>values.map((value,i)=>
  '<option value="'+esc(value)+'"'+(String(value)===String(selected)?' selected':'')+'>'+
    esc(value)+'</option>').join('');
export function mountPatternPlayer({document:doc=document,engine,ensureAudio,
  getMasterClock=()=>null,notify=()=>{},onError=()=>{}}){
  if(!engine||typeof ensureAudio!=='function')throw Error('Pattern Player requires an audio engine');
  const sample=doc.querySelector('.sampler');
  if(!sample)throw Error('Sampler shell must exist before Pattern Player');
  if(doc.querySelector('#traktor-pattern-player'))throw Error('Pattern Player already mounted');
  let storage=null;
  try{storage=doc.defaultView?.localStorage||null;}catch{}
  let state=readPatternState(storage),timer=null,disposed=false,hydrated=false;
  const root=doc.createElement('section');
  root.id='traktor-pattern-player';root.className='traktor-pattern-player';
  root.setAttribute('aria-label','VECTOR Pattern Player with four beat units');
  const unitHTML=(u,i)=>'<article class="pattern-unit" data-pattern-unit="'+i+'">'+
    '<header><strong>UNIT '+(i+1)+'</strong><output class="pattern-step-current" aria-live="off">STOPPED</output>'+
      '<button type="button" class="pattern-play" aria-pressed="false">▶ PLAY</button></header>'+
    '<div class="pattern-controls">'+
    '<label>DECK <select class="pattern-deck" aria-label="Unit '+(i+1)+' assigned deck">'+
    opts(['A','B','C','D'],'ABCD'[u.deck])+'</select></label>'+
    '<label>KIT <select class="pattern-kit" aria-label="Unit '+(i+1)+' sound kit">'+
    PATTERN_KITS.map((name,k)=>'<option value="'+k+'"'+(k===u.kit?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>'+
    '<label>SOUND <select class="pattern-instrument" aria-label="Unit '+(i+1)+' instrument">'+
    opts(PATTERN_INSTRUMENTS,u.instrument)+'</select></label>'+
    '<label>RHYTHM <select class="pattern-preset" aria-label="Unit '+(i+1)+' pattern preset">'+
    '<option value="">Custom 16 steps</option>'+opts(Object.keys(PATTERN_PRESETS),'')+'</select></label>'+
    '<label>LEVEL <input class="pattern-volume" type="range" min="0" max="1" step=".01" value="'+u.volume+'" aria-label="Unit '+(i+1)+' volume"></label>'+
    '<label>PITCH <input class="pattern-pitch" type="range" min="-12" max="12" step="1" value="'+u.pitch+'" aria-label="Unit '+(i+1)+' semitone pitch"></label>'+
    '<label>DECAY <input class="pattern-decay" type="range" min=".05" max="1" step=".01" value="'+u.decay+'" aria-label="Unit '+(i+1)+' sample decay"></label></div>'+
    '<div class="pattern-steps" role="group" aria-label="Unit '+(i+1)+' sixteen step sequence">'+
    u.steps.map((on,k)=>'<button type="button" data-step="'+k+'" class="pattern-step'+(on?' on':'')+'"'+
      ' aria-pressed="'+on+'" aria-label="Unit '+(i+1)+' step '+(k+1)+'">'+
      (k+1)+'</button>').join('')+'</div></article>';
  root.innerHTML='<header class="pattern-header"><h2>VECTOR PATTERN PLAYER <small>TRAKTOR PRO 4-INSPIRED</small></h2>'+
    '<span>4 UNITS · 16 STEPS · ORIGINAL SYNTHESIZED DRUMS</span></header>'+
    '<p class="pattern-note">Four independent sequencer units, editable steps, deck assignment, 3 original sound kits, pitch and decay. Audio-clock scheduling with a 100ms lookahead. This is not NI code or licensed Traktor drum kits. Browser background throttling prevents guaranteed gapless timing.</p>'+
    '<div class="pattern-master">'+
    '<label>TEMPO SOURCE <select id="pattern-tempo-source" aria-label="Pattern Player tempo source">'+
    '<option value="master">Selected deck BPM</option><option value="manual">Manual BPM</option></select></label>'+
    '<label>MANUAL BPM <input id="pattern-bpm" type="number" min="40" max="300" step=".1" value="'+state.bpm+'"></label>'+
    '<button id="pattern-resync" type="button">RESTART ON BEAT</button>'+
    '<button id="pattern-stop-all" type="button">■ STOP ALL</button>'+
    '<output id="pattern-status" role="status" aria-live="polite">Press PLAY to initialize the Web Audio pattern clock.</output></div>'+
    '<div class="pattern-units">'+state.units.map(unitHTML).join('')+'</div>';
  sample.after(root);
  const $=s=>root.querySelector(s);
  const rows=[...root.querySelectorAll('.pattern-unit')];
  $('#pattern-tempo-source').value=state.source;
  const status=message=>{$('#pattern-status').textContent=message;};
  const save=()=>{
    try{storage?.setItem(PATTERN_STORAGE_KEY,JSON.stringify(validatePatternState(state)));}
    catch(error){status('Preset is active for this session, but could not be saved in browser storage.');}
  };
  const apply=(i)=>{
    if(!engine.pattern)return;
    if(!hydrated){state.units.forEach((unit,index)=>engine.pattern.configure(index,unit));hydrated=true;}
    else engine.pattern.configure(i,state.units[i]);
  };
  const clock=()=>{
    if(state.source==='master'){
      const leader=getMasterClock();
      if(leader&&Number.isFinite(leader.bpm)&&leader.bpm>=40&&leader.bpm<=300)
        return {bpm:leader.bpm,phaseTime:Number.isFinite(leader.phaseTime)?leader.phaseTime:0};
    }
    return {bpm:state.bpm,phaseTime:0};
  };
  function render(){
    if(disposed)return;
    const player=engine.pattern;
    rows.forEach((row,i)=>{
      const u=player?.units[i],playing=!!u?.playing;
      row.querySelector('.pattern-play').setAttribute('aria-pressed',String(playing));
      row.querySelector('.pattern-play').textContent=playing?'■ STOP':'▶ PLAY';
      row.querySelector('.pattern-step-current').textContent=playing?
        'STEP '+(u.step+1).toString().padStart(2,'0'):'STOPPED';
      const active=playing?(u.step+15)%16:-1;
      row.querySelectorAll('.pattern-step').forEach((step,k)=>
        step.classList.toggle('current',k===active));
    });
  }
  function stopTimer(){
    if(timer!==null){doc.defaultView?.clearInterval(timer);timer=null;}
  }
  function tick(){
    const player=engine.pattern;
    if(!player||!player.units.some(x=>x.playing)){stopTimer();render();return;}
    if(state.source==='master'){
      const leader=getMasterClock();
      if(leader?.bpm&&Math.abs(leader.bpm-player.tempo)>.05&&
        Number.isFinite(leader.bpm)&&leader.bpm>=40&&leader.bpm<=300){
        player.setTempo(leader.bpm);
      }
    }
    player.tick();render();
  }
  function startTimer(){
    if(timer!==null)return;
    timer=doc.defaultView.setInterval(tick,25);tick();
  }
  function stopAll(){
    engine.pattern?.stopAll();stopTimer();render();
    status('All four Pattern Player units stopped.');
  }
  const stopOnHide=()=>{if(doc.hidden)stopAll();};
  doc.addEventListener('visibilitychange',stopOnHide);
  doc.defaultView?.addEventListener('pagehide',stopAll);
  $('#pattern-stop-all').onclick=stopAll;
  $('#pattern-tempo-source').onchange=()=>{
    state.source=$('#pattern-tempo-source').value;save();
    status(state.source==='master'?'Selected deck sync (fallback to manual if not playing).':
      'Independent manual tempo clock.');
  };
  $('#pattern-bpm').onchange=()=>{
    const bpm=Number($('#pattern-bpm').value);
    if(!Number.isFinite(bpm)||bpm<40||bpm>300){
      $('#pattern-bpm').value=String(state.bpm);status('BPM must be between 40 and 300.');return;
    }
    state.bpm=bpm;save();if(state.source==='manual')engine.pattern?.setTempo(bpm);
  };
  $('#pattern-resync').onclick=async()=>{
    const running=engine.pattern?.units.map((unit,index)=>unit.playing?index:-1).filter(i=>i>=0)||[];
    if(!running.length){status('Start at least one Pattern Player unit first.');return;}
    try{
      await ensureAudio();const sync=clock();
      running.forEach(i=>engine.pattern.start(i,sync));
      startTimer();status('Resynchronized '+running.length+' unit(s) to the chosen beat clock.');
    }catch(error){onError(error);}
  };
  rows.forEach((row,i)=>{
    row.querySelectorAll('.pattern-step').forEach((step,k)=>{
      step.onclick=()=>{
        const next=!state.units[i].steps[k];
        state.units[i].steps[k]=next;
        engine.pattern?.setStep(i,k,next);
        step.classList.toggle('on',next);step.setAttribute('aria-pressed',String(next));
        row.querySelector('.pattern-preset').value='';
        save();
      };
    });
    const change=()=>{
      const old=state.units[i];
      const next={...old,
        deck:'ABCD'.indexOf(row.querySelector('.pattern-deck').value),
        kit:Number(row.querySelector('.pattern-kit').value),
        instrument:row.querySelector('.pattern-instrument').value,
        volume:Number(row.querySelector('.pattern-volume').value),
        pitch:Number(row.querySelector('.pattern-pitch').value),
        decay:Number(row.querySelector('.pattern-decay').value)};
      try{
        const validation=validatePatternState({...state,
          units:state.units.map((u,k)=>k===i?next:u)});
        state=validation;apply(i);save();
      }catch(error){status(error.message);onError(error);}
    };
    for(const name of ['deck','kit','instrument']){
      row.querySelector('.pattern-'+name).onchange=change;
    }
    for(const name of ['volume','pitch','decay']){
      row.querySelector('.pattern-'+name).oninput=change;
    }
    row.querySelector('.pattern-preset').onchange=()=>{
      const name=row.querySelector('.pattern-preset').value;
      if(!name)return;
      state.units[i].steps=Array.from({length:16},(_,k)=>PATTERN_PRESETS[name].includes(k));
      engine.pattern?.configure(i,state.units[i]);save();
      row.querySelectorAll('.pattern-step').forEach((step,k)=>{
        step.classList.toggle('on',state.units[i].steps[k]);
        step.setAttribute('aria-pressed',String(state.units[i].steps[k]));
      });
    };
    row.querySelector('.pattern-play').onclick=async()=>{
      const button=row.querySelector('.pattern-play');
      if(button.disabled)return;button.disabled=true;
      try{
        if(engine.pattern?.units[i].playing){
          engine.pattern.stop(i);render();status('Unit '+(i+1)+' stopped.');
        }else{
          await ensureAudio();
          if(disposed)return;
          apply(i);
          const sync=clock(),at=engine.pattern.start(i,sync);
          startTimer();render();
          status('Unit '+(i+1)+' started, beat-aligned at audio clock '+at.toFixed(3)+'s.');
        }
      }catch(error){status(error.message);onError(error);}
      finally{button.disabled=false;}
    };
  });
  return {element:root,getState:()=>validatePatternState(state),render,stopAll,destroy:()=>{
    if(disposed)return;stopAll();disposed=true;
    doc.removeEventListener('visibilitychange',stopOnHide);
    doc.defaultView?.removeEventListener('pagehide',stopAll);
    root.remove();
  }};
}
