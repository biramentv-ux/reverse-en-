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
