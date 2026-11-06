import {AudioEngine} from './engine.js';
const result={pass:false};let ctx;
try{
  ctx=new AudioContext({sampleRate:48000});const engine=new AudioEngine();engine.buildGraph(ctx);
  engine.stereoGate.disconnect();engine.splitGate.disconnect();await ctx.resume();
  if(!engine.recordBus)throw new Error('Recording destination unavailable');
  const mime=['audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus'].find(type=>MediaRecorder.isTypeSupported(type));if(!mime)throw new Error('No supported recording codec');
  function tone(frequency){const buffer=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate),samples=buffer.getChannelData(0);for(let i=0;i<samples.length;i++)samples[i]=.3*Math.sin(2*Math.PI*frequency*i/ctx.sampleRate);return buffer;}
  engine.decks[0].load(tone(440));engine.decks[1].load(tone(880));engine.decks[1].setCue(true);engine.setCrossfade(0);await new Promise(resolve=>setTimeout(resolve,150));
  const recorder=new MediaRecorder(engine.recordBus.stream,{mimeType:mime}),chunks=[];
  recorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data);};
  const stopped=new Promise((resolve,reject)=>{recorder.onstop=resolve;recorder.onerror=event=>reject(new Error(event.error?.message||'Recorder failed'));});
  recorder.start(250);engine.decks[0].play();engine.decks[1].play();await new Promise(resolve=>setTimeout(resolve,1300));engine.decks[0].pause();engine.decks[1].pause();recorder.stop();await stopped;
  const blob=new Blob(chunks,{type:mime});if(!blob.size)throw new Error('Recorded file is empty');const decoded=await ctx.decodeAudioData(await blob.arrayBuffer());const data=decoded.getChannelData(0),start=Math.floor(.2*decoded.sampleRate),end=Math.min(data.length,Math.floor(.9*decoded.sampleRate));let sum=0;
  for(let i=start;i<end;i++)sum+=data[i]*data[i];const rms=Math.sqrt(sum/(end-start));if(!Number.isFinite(rms)||rms<.01)throw new Error('Recorded mix is silent');
  function amplitude(frequency){let real=0,imag=0;for(let i=start;i<end;i++){const phase=2*Math.PI*frequency*i/decoded.sampleRate;real+=data[i]*Math.cos(phase);imag+=data[i]*Math.sin(phase);}return 2*Math.hypot(real,imag)/(end-start);}
  const master440=amplitude(440),cue880=amplitude(880);if(master440<.01||cue880>master440*.05)throw new Error('Cue-only audio leaked into the master recording');
  engine.sampler.assign(0,tone(1320),{start:0,duration:2});engine.sampler.setRoute('headphones');await new Promise(resolve=>setTimeout(resolve,150));
  const samplerRecorder=new MediaRecorder(engine.recordBus.stream,{mimeType:mime}),samplerChunks=[];samplerRecorder.ondataavailable=event=>{if(event.data.size)samplerChunks.push(event.data);};
  const samplerStopped=new Promise((resolve,reject)=>{samplerRecorder.onstop=resolve;samplerRecorder.onerror=event=>reject(new Error(event.error?.message||'Sampler recording failed'));});
  samplerRecorder.start(250);engine.sampler.trigger(0);await new Promise(resolve=>setTimeout(resolve,750));engine.sampler.setRoute('master');await new Promise(resolve=>setTimeout(resolve,750));engine.sampler.stop(0);samplerRecorder.stop();await samplerStopped;
  const samplerBlob=new Blob(samplerChunks,{type:mime});if(!samplerBlob.size)throw new Error('Sampler recording is empty');const samplerDecoded=await ctx.decodeAudioData(await samplerBlob.arrayBuffer()),samplerData=samplerDecoded.getChannelData(0);
  function samplerAmplitude(from,to){let real=0,imag=0;const first=Math.floor(from*samplerDecoded.sampleRate),last=Math.min(samplerData.length,Math.floor(to*samplerDecoded.sampleRate));if(last<=first)throw new Error('Sampler recording is too short');for(let i=first;i<last;i++){const phase=2*Math.PI*1320*i/samplerDecoded.sampleRate;real+=samplerData[i]*Math.cos(phase);imag+=samplerData[i]*Math.sin(phase);}return 2*Math.hypot(real,imag)/(last-first);}
  const samplerHeadphones=samplerAmplitude(.2,.55),samplerMaster=samplerAmplitude(1.05,1.35);if(samplerMaster<.01||samplerHeadphones>samplerMaster*.05)throw new Error('Sampler recording route failed');
  Object.assign(result,{pass:true,mime,bytes:blob.size,duration:decoded.duration,channels:decoded.numberOfChannels,rms,master440,cue880,cueToMaster:cue880/master440,samplerHeadphones,samplerMaster,samplerCueToMaster:samplerHeadphones/samplerMaster});
}catch(error){result.error=error.message;}finally{await ctx?.close();}
document.body.textContent=JSON.stringify(result);console.log('VECTOR_RECORDING_RESULT:'+JSON.stringify(result));
