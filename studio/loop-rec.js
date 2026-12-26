// Records whole bars of the master mix on the sync leader's grid.
import {quantizedSampleStart} from './sampler.js';
const modules=new WeakMap();
export async function recordMasterLoop(engine,{beats,bpm,downbeatTime}){
  const ctx=engine.ctx,length=beats*60/bpm;
  if(!(length>=.05&&length<=30))throw new Error('The loop must be 0.05 to 30 seconds long.');
  if(!ctx.audioWorklet)throw new Error('This browser cannot record loops.');
  if(!modules.has(ctx))modules.set(ctx,ctx.audioWorklet.addModule(new URL('./loop-rec-worklet.js',import.meta.url).href).catch(error=>{modules.delete(ctx);throw error;}));
  await modules.get(ctx);
  const start=quantizedSampleStart(ctx.currentTime+.05,bpm,downbeatTime,4),frames=Math.round(length*ctx.sampleRate);
  const node=new AudioWorkletNode(ctx,'vector-loop-recorder',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],
    channelCount:2,channelCountMode:'explicit',processorOptions:{startFrame:Math.round(start*ctx.sampleRate),frames}});
  // The silent path to the destination keeps the recorder processing.
  const mute=ctx.createGain();mute.gain.value=0;engine.master.connect(node);node.connect(mute);mute.connect(ctx.destination);
  try{
    const data=await new Promise((resolve,reject)=>{node.port.onmessage=event=>resolve(event.data);node.onprocessorerror=()=>reject(new Error('Loop recording failed.'));});
    const buffer=ctx.createBuffer(2,frames,ctx.sampleRate);data.forEach((channel,i)=>buffer.copyToChannel(channel,i));return buffer;
  }finally{engine.master.disconnect(node);node.disconnect();mute.disconnect();node.port.close();}
}

// Recorded pads survive a reload as raw float PCM in this browser.
const STORE='vector-loops',url=pad=>`https://loops.vector.invalid/${pad}`;
export async function saveRecording(pad,buffer,name,storage=globalThis.caches){
  if(!storage)return false;
  const channels=buffer.numberOfChannels,data=new Float32Array(buffer.length*channels);
  for(let c=0;c<channels;c++)data.set(buffer.getChannelData(c),c*buffer.length);
  await (await storage.open(STORE)).put(url(pad),new Response(data,{headers:{'x-channels':String(channels),'x-rate':String(buffer.sampleRate),'x-name':encodeURIComponent(name)}}));
  return true;
}
export async function loadRecording(pad,ctx,storage=globalThis.caches){
  const hit=storage&&await (await storage.open(STORE)).match(url(pad));if(!hit)return null;
  const channels=Number(hit.headers.get('x-channels')),rate=Number(hit.headers.get('x-rate')),data=new Float32Array(await hit.arrayBuffer());
  if(![1,2].includes(channels)||!(rate>0)||!data.length||data.length%channels)return null;
  const length=data.length/channels,buffer=ctx.createBuffer(channels,length,rate);
  for(let c=0;c<channels;c++)buffer.copyToChannel(data.subarray(c*length,(c+1)*length),c);
  return {buffer,name:decodeURIComponent(hit.headers.get('x-name')||'Loop rec')};
}
export async function deleteRecording(pad,storage=globalThis.caches){if(storage)await (await storage.open(STORE)).delete(url(pad));}
