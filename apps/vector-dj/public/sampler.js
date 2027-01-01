export function sampleRegion(bufferDuration,start,duration){
  if(![bufferDuration,start,duration].every(Number.isFinite)||bufferDuration<=0||start<0||start>=bufferDuration||duration<.05||duration>30)throw new Error('Choose a start inside the track and a sample length from 0.05 to 30 seconds.');
  const length=Math.min(duration,bufferDuration-start);if(length<.05-1e-9)throw new Error('At least 0.05 seconds must remain after the sample start.');return {start,duration:length};
}
import {PITCH_PREFIX,PITCH_PREROLL,paddedPitchBuffer,pitchLatency,pitchNode} from './pitch.js';
// Next grid line on the audio clock. downbeatTime is the context time of any bar's first beat.
export function quantizedSampleStart(now,bpm,downbeatTime,beats){
  if(![now,bpm,downbeatTime,beats].every(Number.isFinite)||bpm<40||bpm>300||![1,4].includes(beats))return now;
  const period=beats*60/bpm;return downbeatTime+Math.ceil((now+.01-downbeatTime)/period)*period;
}
// Key-locked loops stay inside the stretch range that the deck key lock was measured for.
export const syncRate=(leaderBpm,sourceBpm)=>{const rate=leaderBpm/sourceBpm;return Number.isFinite(rate)&&rate>=.84-1e-9&&rate<=1.16+1e-9?rate:null;};
export const PADS_PER_BANK=4,SAMPLER_BANKS=4,SEQ_STEPS=16;
export class Sampler{
  constructor(engine){
    this.engine=engine;this.context=engine.ctx;const c=this.context;
    this.level=c.createGain();this.level.gain.value=.6;this.masterSend=c.createGain();this.cueSend=c.createGain();this.cueSend.gain.value=0;
    this.level.connect(this.masterSend);this.masterSend.connect(engine.master);this.level.connect(this.cueSend);this.cueSend.connect(engine.cueBus);
    this.route='master';this.slots=Array.from({length:PADS_PER_BANK*SAMPLER_BANKS},()=>{const bus=c.createGain();bus.connect(this.level);return {buffer:null,name:'Empty pad',voice:null,voices:new Set(),bus};});
  }
  setVolume(value){if(!Number.isFinite(value)||value<0||value>1)throw new Error('Invalid sampler volume.');this.level.gain.setTargetAtTime(value,this.context.currentTime,.012);}
  setPadLevel(index,value){const slot=this.slots[index];if(!slot||!Number.isFinite(value)||value<0||value>1)throw new Error('Invalid pad level.');slot.bus.gain.setTargetAtTime(value,this.context.currentTime,.012);}
  setRoute(route){if(!['master','headphones'].includes(route))throw new Error('Invalid sampler route.');this.route=route;this.masterSend.gain.setTargetAtTime(route==='master'?1:0,this.context.currentTime,.012);this.cueSend.gain.setTargetAtTime(route==='headphones'?1:0,this.context.currentTime,.012);}
  assign(index,buffer,{start=0,duration=Math.min(30,buffer.duration),name='Sample'}={}){
    const slot=this.slots[index];if(!slot)throw new Error('Unknown sampler pad.');const region=sampleRegion(buffer.duration,start,duration);
    const offset=Math.round(region.start*buffer.sampleRate),length=Math.max(1,Math.min(buffer.length-offset,Math.round(region.duration*buffer.sampleRate)));
    const sample=this.context.createBuffer(buffer.numberOfChannels,length,buffer.sampleRate);
    for(let ch=0;ch<buffer.numberOfChannels;ch++)sample.copyToChannel(buffer.getChannelData(ch).subarray(offset,offset+length),ch);
    this.stop(index);slot.buffer=sample;slot.loopBuffer=null;slot.name=name;slot.region={start:offset/buffer.sampleRate,duration:length/buffer.sampleRate};return slot.region;
  }
  clear(index){this.stop(index);const slot=this.slots[index];slot.buffer=null;slot.loopBuffer=null;slot.name='Empty pad';slot.region=null;}
  trigger(index,when=this.context.currentTime,{loop=false}={}){
    const slot=this.slots[index];if(!slot?.buffer)throw new Error('Load a sample into this pad first.');when=Math.max(when,this.context.currentTime);this.stop(index,when);
    if(loop&&!slot.loopBuffer){const original=slot.buffer,copy=this.context.createBuffer(original.numberOfChannels,original.length,original.sampleRate),fade=Math.max(2,Math.min(Math.round(original.sampleRate*.005),Math.floor(original.length/2)));for(let ch=0;ch<original.numberOfChannels;ch++){copy.copyToChannel(original.getChannelData(ch),ch);const data=copy.getChannelData(ch);for(let i=0;i<fade;i++){const scale=i/(fade-1);data[i]*=scale;data[data.length-1-i]*=scale;}}slot.loopBuffer=copy;}
    const source=this.context.createBufferSource(),gain=this.context.createGain();source.buffer=loop?slot.loopBuffer:slot.buffer;source.connect(gain);gain.connect(slot.bus);
    const end=loop?Infinity:when+slot.buffer.duration,fade=Math.min(.006,slot.buffer.duration/4);
    source.loop=!!loop;gain.gain.value=0;gain.gain.setValueAtTime(0,when);gain.gain.linearRampToValueAtTime(1,when+fade);if(!loop){gain.gain.setValueAtTime(1,end-fade);gain.gain.linearRampToValueAtTime(0,end);}
    const voice={source,gain,when,end,loop:!!loop};slot.voice=voice;slot.voices.add(voice);
    source.onended=()=>{source.disconnect();gain.disconnect();slot.voices.delete(voice);if(slot.voice===voice)slot.voice=null;};source.start(when);return voice;
  }
  // One sequencer step. Unlike trigger(), earlier steps that are scheduled but not yet sounding keep
  // playing; they are choked at `when`.
  hit(index,when){
    const slot=this.slots[index];if(!slot?.buffer)return null;when=Math.max(when,this.context.currentTime);
    for(const old of slot.voices){
      if(old.end<=when)continue;const gain=old.gain.gain;
      gain.cancelScheduledValues(when);gain.setValueAtTime(1,when);gain.linearRampToValueAtTime(0,when+.006);old.source.stop(when+.008);old.end=when+.008;
    }
    const source=this.context.createBufferSource(),gain=this.context.createGain();source.buffer=slot.buffer;source.connect(gain);gain.connect(slot.bus);
    const end=when+slot.buffer.duration,fade=Math.min(.006,slot.buffer.duration/4);
    gain.gain.value=0;gain.gain.setValueAtTime(0,when);gain.gain.linearRampToValueAtTime(1,when+fade);gain.gain.setValueAtTime(1,end-fade);gain.gain.linearRampToValueAtTime(0,end);
    const voice={source,gain,when,end,loop:false};slot.voice=voice;slot.voices.add(voice);
    source.onended=()=>{source.disconnect();gain.disconnect();slot.voices.delete(voice);if(slot.voice===voice)slot.voice=null;};source.start(when);return voice;
  }
  // Loops a whole number of source beats so that it stays on the leader's grid. registerPitch() must have resolved.
  triggerSynced(index,when,{sourceBpm,leaderBpm}){
    const slot=this.slots[index];if(!slot?.buffer)throw new Error('Load a sample into this pad first.');
    const rate=syncRate(leaderBpm,sourceBpm);if(rate===null)throw new Error('Tempo sync needs a leader within 16% of the sample BPM.');
    const original=slot.buffer,sr=original.sampleRate,beat=60/sourceBpm,beats=Math.floor(original.duration/beat+.02);
    if(beats<1)throw new Error('Tempo sync needs a sample of at least one beat.');
    // The loop is exactly `length` long; a slightly short sample is padded with silence so it cannot drift.
    const length=Math.round(beats*beat*sr),audio=Math.min(length,original.length),fade=Math.max(2,Math.min(Math.round(sr*.005),Math.floor(audio/2)));
    const cut=this.context.createBuffer(original.numberOfChannels,length,sr);
    for(let ch=0;ch<original.numberOfChannels;ch++){cut.copyToChannel(original.getChannelData(ch).subarray(0,audio),ch);const data=cut.getChannelData(ch);for(let i=0;i<fade;i++){const scale=i/(fade-1);data[i]*=scale;data[audio-1-i]*=scale;}}
    when=Math.max(when,this.context.currentTime+PITCH_PREROLL);this.stop(index,when);
    const processor=pitchNode(this.context,rate),source=this.context.createBufferSource(),gain=this.context.createGain();
    source.buffer=paddedPitchBuffer(this.context,cut);source.playbackRate.value=rate;source.loop=true;source.loopStart=PITCH_PREFIX;source.loopEnd=PITCH_PREFIX+length/sr;
    source.connect(processor);processor.connect(gain);gain.connect(slot.bus);
    gain.gain.value=0;gain.gain.setValueAtTime(0,when);gain.gain.linearRampToValueAtTime(1,when+.006);
    const voice={source,gain,processor,when,end:Infinity,loop:true,sourceBpm,rate};slot.voice=voice;slot.voices.add(voice);
    source.onended=()=>{source.disconnect();processor.disconnect();processor.port.close();gain.disconnect();slot.voices.delete(voice);if(slot.voice===voice)slot.voice=null;};
    source.start(when-PITCH_PREROLL,PITCH_PREFIX-(PITCH_PREROLL-pitchLatency(rate))*rate);return voice;
  }
  // Keeps running synced loops on the leader tempo; outside the range they hold the last rate.
  follow(leaderBpm){
    const now=this.context.currentTime;
    for(const slot of this.slots)for(const voice of slot.voices){
      if(!voice.sourceBpm)continue;const rate=syncRate(leaderBpm,voice.sourceBpm);
      if(rate===null||Math.abs(rate-voice.rate)<1e-4)continue;voice.rate=rate;
      for(const param of [voice.source.playbackRate,voice.processor.parameters.get('playbackRate')]){param.cancelScheduledValues(now);param.setValueAtTime(rate,now);}
    }
  }
  // A future `at` lets the sounding voice run up to the grid line. Voices that have not started are cancelled now.
  stop(index,at=this.context.currentTime){
    const slot=this.slots[index];if(!slot)return;const now=this.context.currentTime,later=at>now+.001;
    for(const voice of slot.voices){
      const gain=voice.gain.gain,fadeAt=later&&voice.when<=now?at:now;
      if(voice.end<=fadeAt)continue;
      let level=gain.value;if(fadeAt>now){const tail=Math.min(.006,slot.buffer.duration/4);level=Math.max(0,Math.min(1,(voice.end-fadeAt)/tail));}
      gain.cancelScheduledValues(fadeAt);gain.setValueAtTime(level,fadeAt);gain.linearRampToValueAtTime(0,fadeAt+.006);voice.source.stop(fadeAt+.008);
      voice.stopAt=fadeAt;
    }
    if(!later)slot.voice=null;
  }
  stopAll(){this.slots.forEach((_,i)=>this.stop(i));}
}
