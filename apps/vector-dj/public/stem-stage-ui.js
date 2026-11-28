import {StemStage,STEM_ROLES} from './stem-stage.js';
import {decodeAudio} from './audio-decode.js';

export function mountStemStage({engine,onError=()=>{},notify=()=>{}}){
  const panel=document.querySelector('#stem-stage');
  if(!panel)return null;
  const $=selector=>panel.querySelector(selector);
  const stage=new StemStage(engine),status=$('#stem-status'),
    load=$('#stem-load'),play=$('#stem-play'),pause=$('#stem-pause'),stop=$('#stem-stop');
  let loading=false;
  const message=text=>{status.textContent=text;notify(text);};
  load.onclick=async()=>{
    if(loading)return;
    loading=true;load.disabled=true;
    try{
      const files=STEM_ROLES.map(role=>$('#stem-file-'+role).files?.[0]);
      message('Decoding four user-provided stems locally…');
      const report=await stage.load(files,decodeAudio);
      message('Stems ready: '+report.seconds.toFixed(1)+' s · '+report.sampleRate+' Hz · '+
        report.estimatedDecodedMiB.toFixed(1)+' MiB decoded · '+
        report.decodeMs.toFixed(0)+' ms decode. This is not AI separation.');
      play.disabled=false;pause.disabled=false;stop.disabled=false;
    }catch(error){status.textContent='Stem load failed: '+error.message;onError(error);}
    finally{loading=false;load.disabled=false;}
  };
  play.onclick=async()=>{
    try{await engine.init();stage.play();status.textContent='Four stems playing through the master recording bus.';}
    catch(error){status.textContent=error.message;onError(error);}
  };
  pause.onclick=()=>{stage.pause();status.textContent='Stem stage paused.';};
  stop.onclick=()=>{stage.stop();status.textContent='Stem stage stopped.';};
  panel.querySelectorAll('[data-stem-level]').forEach(input=>{
    input.addEventListener('input',()=>{
      try{stage.setLevel(Number(input.dataset.stemLevel),Number(input.value));}
      catch(error){status.textContent=error.message;}
    });
  });
  panel.querySelectorAll('[data-stem-mute]').forEach(button=>{
    button.onclick=()=>{
      const index=Number(button.dataset.stemMute);
      stage.setMute(index,!stage.muted[index]);
      button.setAttribute('aria-pressed',String(stage.muted[index]));
    };
  });
  panel.querySelectorAll('[data-stem-solo]').forEach(button=>{
    button.onclick=()=>{
      stage.setSolo(Number(button.dataset.stemSolo));
      panel.querySelectorAll('[data-stem-solo]').forEach(b=>
        b.setAttribute('aria-pressed',String(stage.solo===Number(b.dataset.stemSolo))));
    };
  });
  window.addEventListener('pagehide',()=>stage.stop());
  return stage;
}
