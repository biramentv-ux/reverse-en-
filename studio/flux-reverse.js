// Independent hold-to-flux and temporary reverse playback; original VECTOR DSP.
// Forward virtual playhead uses an audio-clock timestamp, not UI frame timings.
const finite=(v,label)=>{
  if(typeof v!=='number'||!Number.isFinite(v))throw RangeError('Invalid '+label);
  return v;
};
export function fluxReturnPosition(origin,elapsed,rate,duration){
  finite(origin,'origin');finite(elapsed,'elapsed');finite(rate,'rate');finite(duration,'duration');
  if(duration<=0||elapsed<0||rate<=0)throw RangeError('Invalid Flux timeline');
  return Math.max(0,Math.min(duration,origin+elapsed*rate));
}
export function reverseSlice(ctx,buffer,position,seconds=8){
  if(!ctx?.createBuffer||!buffer?.numberOfChannels||!buffer?.sampleRate)throw Error('A decoded audio buffer is needed');
  finite(position,'reverse start');finite(seconds,'reverse length');
  if(position<=.01||position>buffer.duration||seconds<.05||seconds>8)
    throw RangeError('Reverse is available only after 10ms of audio, for up to 8 seconds');
  const frames=Math.min(Math.floor(seconds*buffer.sampleRate),
    Math.floor(position*buffer.sampleRate));
  const slice=ctx.createBuffer(buffer.numberOfChannels,frames,buffer.sampleRate);
  for(let ch=0;ch<buffer.numberOfChannels;ch++){
    const input=buffer.getChannelData(ch),output=slice.getChannelData(ch),
      end=Math.min(input.length,Math.floor(position*buffer.sampleRate));
    for(let i=0;i<frames;i++)output[i]=input[end-1-i];
  }
  return slice;
}
export class FluxReverseController{
  constructor(getDeck){
    if(typeof getDeck!=='function')throw Error('A live deck resolver is required');
    this.getDeck=getDeck;this.flux=false;this.held=null;this.timeline=null;this.looping=false;
  }
  enable(enabled){this.flux=!!enabled;this.timeline=null;this.looping=false;return this.flux;}
  // Call once per frame: follows where the track would be, and returns there when a loop ends.
  sync(){
    if(this.held?.type==='roll')return false;
    const deck=this.getDeck();
    if(!this.flux||!deck?.buffer||!deck.playing){this.timeline=null;this.looping=false;return false;}
    if(this.held)return false;
    const now=deck.ctx.currentTime,last=this.timeline?.buffer===deck.buffer?this.timeline:null;
    if(!last)this.looping=false;
    const virtual=last?fluxReturnPosition(last.position,Math.max(0,now-last.at),last.rate,deck.buffer.duration):null;
    const ended=this.looping&&!deck.loop;
    this.looping=!!deck.loop;
    const position=deck.loop?virtual??deck.position():ended?Math.min(virtual,deck.buffer.duration-.01):deck.position();
    this.timeline={buffer:deck.buffer,at:now,position,rate:deck.rateAtTime(now)};
    if(ended)deck.seek(position);
    return ended;
  }
  beginCue(target,owner='ui'){
    const deck=this.getDeck();
    if(!this.flux||!deck?.buffer||!deck.playing||this.held)return false;
    finite(target,'cue position');
    if(target<0||target>=deck.buffer.duration-.005)throw RangeError('Cue is outside this track');
    const now=deck.ctx.currentTime;
    this.sync();
    const origin=deck.loop&&this.timeline?this.timeline.position:deck.position();
    if(deck.loop)deck.setLoopRegion(null);
    this.looping=false;this.timeline=null;
    this.held={type:'cue',owner,buffer:deck.buffer,at:now,origin,rate:deck.rateAtTime(now)};
    try{deck.seek(target);}catch(error){this.held=null;throw error;}
    return true;
  }
  beginReverse(owner='ui'){
    const deck=this.getDeck();
    if(!deck?.buffer||!deck.playing||this.held)return false;
    if(deck.keyLocked)throw Error('Disable Key Lock before using temporary reverse');
    if(deck.stems)throw Error('Temporary reverse is not available while stems are loaded');
    const now=deck.ctx.currentTime,position=deck.position();
    const reversed=reverseSlice(deck.ctx,deck.buffer,position);
    const source=deck.ctx.createBufferSource(),gain=deck.ctx.createGain();
    source.buffer=reversed;source.playbackRate.value=deck.rateAtTime(now);
    source.connect(gain);gain.connect(deck.trim??deck.low);
    const start=now+.008;
    gain.gain.setValueAtTime(0,now);gain.gain.setValueAtTime(0,start);
    gain.gain.linearRampToValueAtTime(1,start+.007);
    if(deck.sourceGain?.gain){
      deck.sourceGain.gain.cancelScheduledValues(now);
      deck.sourceGain.gain.setTargetAtTime(0,now,.007);
    }
    this.held={type:'reverse',owner,buffer:deck.buffer,at:now,
      origin:position,rate:deck.rateAtTime(now),source,gain};
    const active=this.held;
    source.onended=()=>{
      try{source.disconnect();gain.disconnect();}catch{}
      if(this.held===active)this.release(owner);
    };
    source.start(start);source.stop(start+reversed.duration/source.playbackRate.value);
    return true;
  }
  // Loop roll: loops while held, then returns to where the track would have been.
  beginRoll(region,owner='ui'){
    const deck=this.getDeck();
    if(!region||!deck?.buffer||!deck.playing||this.held)return false;
    const now=deck.ctx.currentTime,origin=deck.position(),previous=deck.loop?{...deck.loop}:null;
    this.held={type:'roll',owner,buffer:deck.buffer,at:now,origin,rate:deck.rateAtTime(now),previous};
    if(!deck.setLoopRegion(region,{restart:true})){this.held=null;return false;}
    return true;
  }
  release(owner=null){
    const state=this.held;
    if(!state||owner!==null&&state.owner!==owner)return false;
    this.held=null;
    const deck=this.getDeck();
    const now=deck?.ctx?.currentTime??state.at;
    if(state.type==='reverse'){
      try{
        state.gain.gain.cancelScheduledValues(now);
        state.gain.gain.setTargetAtTime(0,now,.005);
        state.source.stop(now+.01);
      }catch{}
      if(deck?.buffer===state.buffer&&deck.sourceGain?.gain){
        deck.sourceGain.gain.cancelScheduledValues(now);
        deck.sourceGain.gain.setTargetAtTime(1,now,.006);
      }
    }
    if(deck?.buffer!==state.buffer)return true;
    if(state.type==='roll'){
      deck.setLoopRegion(null);this.looping=false;this.timeline=null;
      if(deck.playing)deck.seek(Math.min(deck.buffer.duration-.01,fluxReturnPosition(state.origin,Math.max(0,now-state.at),state.rate,deck.buffer.duration)));
      return true;
    }
    // Natural source end sets endedSource, while user pause() clears it.
    // A near-end temporary cue must not silence a still-running virtual playhead.
    // Natural end is distinguishable from manual pause by endedSource.
    // Restore Reverse too, even if Flux is disabled and the muted forward
    // transport reached the end while reverse audio was still audible.
    const endedHeld=!deck.playing&&!!deck.endedSource&&
      (state.type==='reverse'||state.type==='cue'&&this.flux);
    if(!deck.playing&&!endedHeld)return true;
    if(this.flux){
      // Move to virtual timeline position regardless of temporary cue/reverse.
      const target=fluxReturnPosition(state.origin,Math.max(0,now-state.at),
        state.rate,deck.buffer.duration);
      deck.seek(target);
      if(endedHeld&&target<deck.buffer.duration-.005)deck.play();
    }else if(state.type==='reverse'){
      // Reverse without Flux resumes from the last audible backward position.
      const target=Math.max(0,state.origin-Math.max(0,now-state.at)*state.rate);
      deck.seek(target);
      if(endedHeld&&target<deck.buffer.duration-.005)deck.play();
    }
    return true;
  }
  reset(){
    this.release();this.flux=false;
  }
}
