import {StemStage,STEM_ROLES} from './stem-stage.js';
import {decodeAudio} from './audio-decode.js';
import {encodeStemWav} from './stem-wav-export.js';
import {createOnnxSession,separateWithOnnx,resampleToModelRate,stemBuffers} from './ai-stems-onnx.js';

export function mountStemStage({engine,onError=()=>{},notify=()=>{}}){
  const panel=document.querySelector('#stem-stage');
  if(!panel)return null;
  const $=selector=>panel.querySelector(selector);
  const stage=new StemStage(engine),status=$('#stem-status'),
    load=$('#stem-load'),play=$('#stem-play'),pause=$('#stem-pause'),stop=$('#stem-stop');
  let loading=false;
  const aiButton=$('#ai-separate');
  let separating=false;
  if(aiButton)aiButton.onclick=async()=>{
    if(loading||separating)return;
    separating=true;aiButton.disabled=true;
    const aiStatus=$('#ai-separate-status');
    let session=null;
    try{
      const input=$('#ai-original-audio').files?.[0],model=$('#ai-onnx-model').files?.[0];
      const declaration=$('#ai-model-attestation').files?.[0];
      if(!input||!model)throw Error('Select both a song and an authorised ONNX model.');
      if(input.size<=0||input.size>96*1024*1024)
        throw Error('Original audio file must be between 1 byte and 96 MiB.');
      if(stage.playing)throw Error('Pause stem playback before AI separation.');
      await engine.init();
      aiStatus.textContent='Decoding and converting the song to 44.1 kHz stereo…';
      const audio=await decodeAudio(engine.ctx,await input.arrayBuffer());
      const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;
      const {left,right}=await resampleToModelRate(audio,Offline);
      aiStatus.textContent='Loading ONNX runtime and user-provided model locally…';
      if(!declaration||declaration.size<=0||declaration.size>32768)
        throw Error('Select a small JSON weight-license declaration with exact ONNX SHA-256.');
      let attestation;
      try{attestation=JSON.parse(await declaration.text());}
      catch{throw Error('Model rights JSON cannot be parsed.');}
      const result=await createOnnxSession(model,{attestation});
      session=result.session;
      const started=performance.now();
      const separated=await separateWithOnnx({
        left,right,ort:result.ort,session,
        onProgress:p=>{aiStatus.textContent='AI '+result.provider+': chunk '+p.completed+'/'+
          p.total+', '+p.secondsProcessed.toFixed(1)+' seconds processed.';}
      });
      const durationMs=performance.now()-started;
      const prepared=stemBuffers(engine.ctx,separated);
      const ready=stage.loadDecoded(prepared,{decodeMs:durationMs});
      aiStatus.textContent='AI separation completed locally: '+ready.seconds.toFixed(1)+
        's, '+separated.chunks+' chunks, '+result.provider+', '+durationMs.toFixed(0)+
        'ms. Audition and export your results separately; no audio was sent to a server.';
      play.disabled=false;pause.disabled=false;stop.disabled=false;
    }catch(error){
      aiStatus.textContent='AI separation failed: '+String(error?.message||error);
      onError(error);
    }finally{
      try{await session?.release?.();}catch{}
      separating=false;aiButton.disabled=false;
    }
  };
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
  // These controls act on real per-stem BiquadFilter and post-fader delay send nodes.
  panel.querySelectorAll('[data-stem-filter]').forEach(input=>{
    input.addEventListener('input',()=>{
      try{stage.setFilter(Number(input.dataset.stemFilter),Number(input.value));}
      catch(error){status.textContent=error.message;onError(error);}
    });
  });
  panel.querySelectorAll('[data-stem-filter-toggle]').forEach(button=>{
    button.addEventListener('click',()=>{
      try{
        const index=Number(button.dataset.stemFilterToggle);
        stage.setFilterEnabled(index,!stage.filterEnabled[index]);
        button.setAttribute('aria-pressed',String(stage.filterEnabled[index]));
        button.textContent=stage.filterEnabled[index]?'FILTER ON':'FILTER OFF';
      }catch(error){status.textContent=error.message;onError(error);}
    });
  });
  panel.querySelectorAll('[data-stem-send]').forEach(input=>{
    input.addEventListener('input',()=>{
      try{stage.setFxSend(Number(input.dataset.stemSend),Number(input.value));}
      catch(error){status.textContent=error.message;onError(error);}
    });
  });
  panel.querySelectorAll('[data-stem-send-toggle]').forEach(button=>{
    button.addEventListener('click',()=>{
      try{
        const index=Number(button.dataset.stemSendToggle);
        stage.setFxSendEnabled(index,!stage.fxSendEnabled[index]);
        button.setAttribute('aria-pressed',String(stage.fxSendEnabled[index]));
        button.textContent=stage.fxSendEnabled[index]?'FX ON':'FX OFF';
      }catch(error){status.textContent=error.message;onError(error);}
    });
  });
  const exportButton=$('#stem-export-wav');
  if(exportButton)exportButton.onclick=()=>{
    try{
      if(!stage.buffers)throw Error('Load or separate stems before exporting WAV.');
      const index=Number($('#stem-export-role').value);
      if(!Number.isInteger(index)||index<0||index>=4)throw Error('Choose an output stem.');
      const blob=encodeStemWav(stage.buffers[index]);
      const url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download='vector-'+STEM_ROLES[index]+'-stem.wav';
      document.body.append(a);a.click();a.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),30000);
      status.textContent='Download: '+STEM_ROLES[index]+' WAV, '+(blob.size/1048576).toFixed(1)+' MiB.';
    }catch(error){status.textContent='Export failed: '+error.message;onError(error);}
  };
  window.addEventListener('pagehide',()=>stage.stop());
  return stage;
}
