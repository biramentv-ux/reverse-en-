import {AudioEngine} from './engine.js';
import {analyzeBpmAsync,waveformBufferAsync} from './dsp.js';
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function run(){
 const engine=new AudioEngine();await engine.init();const ctx=engine.ctx,sr=ctx.sampleRate;if(!engine.recordBus)throw new Error('Recording destination unavailable.');engine.stereoGate.gain.value=0;engine.splitGate.gain.value=0;
 const tone=ctx.createBuffer(2,sr*20,sr);for(let c=0;c<2;c++){const a=tone.getChannelData(c);for(let i=0;i<a.length;i++)a[i]=.2*Math.sin(2*Math.PI*440*i/sr);}
 const deck=engine.decks[0];deck.load(tone);deck.play();await wait(250);
 const chunks=[],recorder=new MediaRecorder(engine.recordBus.stream,{mimeType:'audio/webm;codecs=opus'}),finished=new Promise((resolve,reject)=>{recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};recorder.onerror=()=>reject(new Error('Recording failed.'));recorder.onstop=resolve;});
 recorder.start(100);await wait(200);
 const source=ctx.createBuffer(2,sr*180,sr);for(let c=0;c<2;c++){const a=source.getChannelData(c);for(let i=0;i<sr*60;i+=sr/2)for(let j=0;j<1200;j++)a[i+j]=.8*Math.exp(-j/240);}
 let ticks=0;const timer=setInterval(()=>ticks++,10),start=performance.now();let bpm,peaks;for(let cycle=0;cycle<6;cycle++){bpm=await analyzeBpmAsync(source);peaks=await waveformBufferAsync(source,18000);}const elapsed=performance.now()-start;clearInterval(timer);await wait(600);recorder.stop();await finished;
 const decoded=await ctx.decodeAudioData(await new Blob(chunks,{type:recorder.mimeType}).arrayBuffer()),audio=decoded.getChannelData(0),window=Math.floor(decoded.sampleRate*.02);let silent=0,maxSilent=0,lowest=Infinity;
 for(let start=Math.floor(decoded.sampleRate*.25);start+window<audio.length-decoded.sampleRate*.25;start+=window){let sum=0;for(let j=start;j<start+window;j++)sum+=audio[j]*audio[j];const rms=Math.sqrt(sum/window);lowest=Math.min(lowest,rms);if(rms<.003){silent++;maxSilent=Math.max(maxSilent,silent);}else silent=0;}
 deck.pause();await ctx.close();const maxSilentMs=maxSilent*20;if(decoded.duration<1||!Number.isFinite(lowest)||bpm!==120||!peaks.some(v=>v>.7)||ticks<2||maxSilentMs>40)throw new Error(`Realtime check failed: duration=${decoded.duration}, bpm=${bpm}, ticks=${ticks}, minRms=${lowest}, longestSilentMs=${maxSilentMs}`);
 return {capturedSeconds:decoded.duration,analysisCycles:6,analysisMs:Math.round(elapsed),bpm,uiTimerTicks:ticks,minWindowRms:lowest,longestSilentMs:maxSilentMs,hardwareOutputTested:false};
}
try{const evidence=await run();console.log('VECTOR_REALTIME_ANALYSIS_RESULT:'+JSON.stringify({pass:true,evidence}));}catch(error){console.log('VECTOR_REALTIME_ANALYSIS_RESULT:'+JSON.stringify({pass:false,error:error.message}));}
