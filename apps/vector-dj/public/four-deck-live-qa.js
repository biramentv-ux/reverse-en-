import {AudioEngine} from './engine.js';
import {decodeAudio} from './audio-decode.js';

const status=document.querySelector('#qa-status');
const seconds=Number(new URL(location.href).searchParams.get('seconds'));
let writeChain=Promise.resolve();
async function run(){
  if(!Number.isInteger(seconds)||seconds<10||seconds>7200)throw Error('Invalid test duration');
  if(!window.vectorAcceptance)throw Error('Secure Electron QA bridge not available');
  const engine=new AudioEngine();
  await engine.init();
  if(!engine.recordBus?.stream)throw Error('Master recording bus not supported in this environment');
  engine.setMaster(.45);engine.setCrossfade(.5);
  const decodedDurations=[];
  for(let i=0;i<4;i++){
    status.textContent='Decoding source '+(i+1)+' of 4';
    const response=await fetch('/__qa_source/'+i,{cache:'no-store'});
    if(!response.ok)throw Error('Audio file '+(i+1)+' HTTP '+response.status);
    const buffer=await decodeAudio(engine.ctx,await response.arrayBuffer());
    if(buffer.duration<10)throw Error('Audio file '+(i+1)+' must be 10 seconds or longer');
    const deck=engine.decks[i];
    deck.load(buffer);
    if(!deck.setLoopRegion({start:0,end:buffer.duration},{restart:true}))
      throw Error('Cannot loop source '+(i+1));
    decodedDurations.push(buffer.duration);
  }
  const type='audio/webm;codecs=opus';
  if(!MediaRecorder.isTypeSupported(type))throw Error('WebM/Opus recording not available');
  const recorder=new MediaRecorder(engine.recordBus.stream,{mimeType:type,audioBitsPerSecond:192000});
  let chunks=0,recorderError=null,nonRunningTicks=0,maxHeartbeatGapMs=0;
  let last=performance.now(),started=0;
  const interval=setInterval(()=>{
    const now=performance.now();maxHeartbeatGapMs=Math.max(maxHeartbeatGapMs,now-last);last=now;
    if(engine.ctx.state!=='running'||engine.decks.some(deck=>!deck.playing))nonRunningTicks++;
    status.textContent='Recording '+Math.round((now-started)/1000)+'/'+seconds+' s; chunks '+chunks;
  },1000);
  recorder.ondataavailable=event=>{
    if(!event.data?.size)return;
    chunks++;
    writeChain=writeChain.then(async()=>window.vectorAcceptance.appendChunk(await event.data.arrayBuffer()))
      .catch(error=>{recorderError=error;});
  };
  recorder.onerror=event=>{recorderError=Error('MediaRecorder: '+String(event.error?.message||'unknown'));};
  const finished=new Promise(resolve=>recorder.onstop=resolve);
  const when=engine.ctx.currentTime+.25;
  engine.decks.forEach(deck=>deck.play(when));
  started=performance.now();
  recorder.start(1000);
  await new Promise(resolve=>setTimeout(resolve,seconds*1000));
  recorder.stop();
  await finished;clearInterval(interval);await writeChain;
  const actualSeconds=(performance.now()-started)/1000;
  engine.decks.forEach(deck=>deck.pause());
  const result={
    pass:!recorderError&&chunks>=Math.floor(seconds/2)&&!nonRunningTicks&&
      Math.abs(actualSeconds-seconds)<Math.max(4,seconds*.03),
    requestedSeconds:seconds,actualSeconds,decodedInputDurations:decodedDurations,
    chunkCount:chunks,contextSampleRate:engine.ctx.sampleRate,
    browserBaseLatencyMs:engine.ctx.baseLatency==null?null:1000*engine.ctx.baseLatency,
    browserOutputLatencyMs:engine.ctx.outputLatency==null?null:1000*engine.ctx.outputLatency,
    nonRunningTicks,maxHeartbeatGapMs,
    errors:recorderError?[String(recorderError)]:[],
    notVerified:['No physical ASIO/device routing','No physically measured dropouts',
      'No round-trip latency','No master/cue clock drift','No MIDI/HID or DVS hardware']
  };
  status.textContent='Recording finished; examining encoded output';
  await window.vectorAcceptance.finish(result);
}
run().catch(error=>{
  status.textContent='QA failed: '+error.message;
  window.vectorAcceptance?.abort(error.stack||error.message);
});
