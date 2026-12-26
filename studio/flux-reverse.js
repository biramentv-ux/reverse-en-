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
    this.getDeck=getDeck;this.flux=false;this.held=null;
  }
  enable(enabled){this.flux=!!enabled;return this.flux;}
  beginCue(target,owner='ui'){
    const deck=this.getDeck();
    if(!this.flux||!deck?.buffer||!deck.playing||this.held)return false;
    finite(target,'cue position');
    if(target<0||target>=deck.buffer.duration-.005)throw RangeError('Cue is outside this track');
    const now=deck.ctx.currentTime;
    this.held={type:'cue',owner,buffer:deck.buffer,at:now,
      origin:deck.position(),rate:deck.rateAtTime(now)};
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
    source.connect(gain);gain.connect(deck.low);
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
