// Independent local Preview Deck, routed only to the existing cue/PFL bus.
// No master signal, no NI protocols, no streaming rights assumed.
const valid=(number,min,max,label)=>{
  if(typeof number!=='number'||!Number.isFinite(number)||number<min||number>max)
    throw RangeError('Invalid '+label);
  return number;
};
export class PreviewDeck {
  constructor(engine){
    if(!engine?.ctx||!engine?.cueBus)throw Error('Preview Deck needs the DJ audio cue bus');
    this.engine=engine;this.ctx=engine.ctx;
    this.output=this.ctx.createGain();this.output.gain.value=.6;
    this.output.connect(engine.cueBus); // NEVER connect to master.
    this.buffer=null;this.source=null;this.voice=null;
    this.playing=false;this.offset=0;this.startedAt=0;this.id=null;
  }
  setVolume(value){
    valid(value,0,1,'preview volume');
    this.output.gain.setTargetAtTime(value,this.ctx.currentTime,.012);
    return value;
  }
  load(buffer,id=null){
    if(!buffer||!Number.isFinite(buffer.duration)||buffer.duration<=0||
       !Number.isInteger(buffer.numberOfChannels)||buffer.numberOfChannels<1)
      throw Error('Preview audio must be a decoded nonempty AudioBuffer');
    this.stop();this.buffer=buffer;this.id=id;this.offset=0;
    return buffer.duration;
  }
  position(){
    if(!this.buffer)return 0;
    const position=this.playing?
      this.offset+Math.max(0,this.ctx.currentTime-this.startedAt):this.offset;
    return Math.max(0,Math.min(this.buffer.duration,position));
  }
  play(){
    if(!this.buffer)throw Error('Select a local track for Preview first');
    if(this.playing)return false;
    if(this.ctx.state!=='running'&&typeof this.ctx.startRendering!=='function')
      throw Error('Audio is suspended; resume via Play');
    if(this.offset>=this.buffer.duration-.005)this.offset=0;
    const now=this.ctx.currentTime,at=now+.006;
    const source=this.ctx.createBufferSource(),gain=this.ctx.createGain();
    source.buffer=this.buffer;
    source.connect(gain);gain.connect(this.output);
    gain.gain.setValueAtTime(0,now);
    gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(1,at+.007);
    source.start(at,this.offset);
    this.startedAt=at;this.playing=true;this.source=source;
    const voice={source,gain};
    this.voice=voice;
    source.onended=()=>{
      try{source.disconnect();gain.disconnect();}catch{}
      if(this.voice===voice){
        this.source=null;this.voice=null;this.offset=this.buffer?.duration||0;
        this.playing=false;
      }
    };
    return true;
  }
  pause(){
    if(!this.playing)return false;
    const position=this.position(),now=this.ctx.currentTime;
    const voice=this.voice;
    this.playing=false;this.source=null;this.voice=null;
    this.offset=position;
    if(voice){
      try{
        voice.gain.gain.cancelScheduledValues(now);
        voice.gain.gain.setValueAtTime(voice.gain.gain.value,now);
        voice.gain.gain.linearRampToValueAtTime(0,now+.007);
        voice.source.stop(now+.01);
      }catch{}
    }
    return true;
  }
  seek(position){
    if(!this.buffer)throw Error('Load Preview audio before seeking');
    valid(position,0,this.buffer.duration,'preview position');
    const resume=this.playing;
    if(resume)this.pause();
    this.offset=position;
    if(resume&&position<this.buffer.duration-.005)this.play();
    return this.offset;
  }
  stop(){
    this.pause();this.offset=0;return true;
  }
  dispose(){
    this.stop();this.output.disconnect();this.buffer=null;this.id=null;
  }
}
