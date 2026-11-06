import {AudioEngine} from './engine.js';
const results=[];
for(const name of ['wav','mp3','flac','invalid']){
  const ctx=new OfflineAudioContext(2,96000,48000),engine=new AudioEngine();engine.buildGraph(ctx);
  try{
    const response=await fetch(`/fixture/${name}`);if(!response.ok)throw new Error(`Fixture HTTP ${response.status}`);
    let buffer;try{buffer=await ctx.decodeAudioData(await response.arrayBuffer());}catch(error){if(name==='invalid'){results.push({name,pass:true,decoded:false});continue;}throw error;}
    if(name==='invalid')throw new Error('Invalid audio unexpectedly decoded');
    engine.decks[0].load(buffer);engine.decks[0].play();const rendered=await ctx.startRendering(),samples=rendered.getChannelData(0);
    let sum=0;for(let i=24000;i<72000;i++)sum+=samples[i]*samples[i];const rms=Math.sqrt(sum/48000);
    if(!Number.isFinite(rms)||rms<.001)throw new Error('Decoded file produced silence');
    results.push({name,pass:true,decoded:true,duration:buffer.duration,channels:buffer.numberOfChannels,sampleRate:buffer.sampleRate,rms});
  }catch(error){results.push({name,pass:false,error:error.message});}
}
document.body.textContent=JSON.stringify(results,null,2);console.log('VECTOR_CODEC_RESULT:'+JSON.stringify(results));
