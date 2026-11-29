// Browser stem *playback*, not AI source separation. Requires four actual
// pre-separated audio files. All sources use the same AudioContext clock and
// feed the existing master bus, including its limiter and recorder.
export const STEM_ROLES=Object.freeze(['vocals','drums','bass','other']);
export class StemStage{
  constructor(engine){
    this.engine=engine;
    this.buffers=null;this.sources=[];this.nodes=null;this.bus=null;
    this.levels=[1,1,1,1];this.muted=[false,false,false,false];
    this.solo=-1;this.playing=false;this.offset=0;this.started=0;
    this.inputs=null;this.filters=null;this.filterDry=null;this.filterWet=null;
    this.fxSends=null;this.fxDelay=null;this.fxFeedback=null;this.fxReturn=null;
    this.filterEnabled=Array(4).fill(false);this.filterAmounts=Array(4).fill(0);
    this.fxSendEnabled=Array(4).fill(false);this.fxSendAmounts=Array(4).fill(.35);
  }
  async load(files,decode){
    if(this.playing)throw Error('Pause stem playback before loading a different set.');
    if(!Array.isArray(files)||files.length!==4||files.some(file=>!file||
       !Number.isFinite(file.size)||file.size<=0||file.size>256*1024*1024))
      throw Error('Choose four pre-separated audio files (max 256 MiB each).');
    if(typeof decode!=='function')throw Error('Missing audio decoder');
    await this.engine.init();
    const ctx=this.engine.ctx;
    const start=performance.now();
    const buffers=[];
    for(const file of files)buffers.push(await decode(ctx,await file.arrayBuffer()));
    const sampleRate=buffers[0]?.sampleRate;
    const frames=buffers[0]?.length;
    if(!Number.isInteger(frames)||frames<sampleRate||!Number.isFinite(sampleRate)||sampleRate<8000||
       buffers.some(b=>b.sampleRate!==sampleRate||!Number.isInteger(b.length)||
         Math.abs(b.length-frames)>1||![1,2].includes(b.numberOfChannels)))
      throw Error('All four stems must have equal duration, sample rate and mono/stereo channels.');
    return this.loadDecoded(buffers,{decodeMs:performance.now()-start});
  }
  loadDecoded(buffers,{decodeMs=0}={}){
    const ctx=this.engine.ctx;
    if(!ctx)throw Error('Initialize audio before loading decoded stems.');
    if(this.playing)throw Error('Pause stem playback before replacing decoded stems.');
    if(!Array.isArray(buffers)||buffers.length!==4)throw Error('Four decoded stem buffers required.');
    const sampleRate=buffers[0]?.sampleRate,frames=buffers[0]?.length;
    if(!Number.isInteger(frames)||!Number.isFinite(sampleRate)||sampleRate<8000||frames<sampleRate||
       buffers.some(b=>b?.sampleRate!==sampleRate||!Number.isInteger(b.length)||
         Math.abs(b.length-frames)>1||![1,2].includes(b.numberOfChannels)))
      throw Error('Separated stems must share one audio sample clock and duration.');
    const created=!this.bus;
    if(created){
      // Post-fader send stays silent until explicitly enabled by the user.
      // Existing independent A-D deck routing remains untouched.
      this.bus=ctx.createGain();this.bus.gain.value=1;
      this.bus.connect(this.engine.master);
      this.nodes=STEM_ROLES.map(()=>ctx.createGain());
      this.inputs=STEM_ROLES.map(()=>ctx.createGain());
      this.filters=STEM_ROLES.map(()=>ctx.createBiquadFilter());
      this.filterDry=STEM_ROLES.map(()=>ctx.createGain());
      this.filterWet=STEM_ROLES.map(()=>ctx.createGain());
      this.fxSends=STEM_ROLES.map(()=>ctx.createGain());
      this.fxDelay=ctx.createDelay(1);
      this.fxDelay.delayTime.value=.24;
      this.fxFeedback=ctx.createGain();this.fxFeedback.gain.value=.2;
      this.fxReturn=ctx.createGain();this.fxReturn.gain.value=.32;
      this.fxDelay.connect(this.fxReturn);
      this.fxDelay.connect(this.fxFeedback);
      this.fxFeedback.connect(this.fxDelay);
      this.fxReturn.connect(this.bus);
      this.nodes.forEach((level,i)=>{
        this.inputs[i].connect(this.filterDry[i]);
        this.filterDry[i].connect(level);
        this.inputs[i].connect(this.filters[i]);
        this.filters[i].connect(this.filterWet[i]);
        this.filterWet[i].connect(level);
        level.connect(this.bus);
        level.connect(this.fxSends[i]);
        this.fxSends[i].connect(this.fxDelay);
      });
    }
    this.buffers=buffers;this.offset=0;this.applyLevels();this.applyEffects();
    const decodedBytes=buffers.reduce((n,b)=>n+b.length*b.numberOfChannels*4,0);
    return {seconds:frames/sampleRate,sampleRate,decodeMs,
      estimatedDecodedMiB:decodedBytes/1048576,roles:[...STEM_ROLES]};
  }

  validateIndex(index){
    if(!Number.isInteger(index)||index<0||index>=4)throw Error('Invalid stem role');
  }
  setFilter(index,amount){
    this.validateIndex(index);
    if(!Number.isFinite(amount)||amount< -1||amount>1)
      throw Error('Stem filter must be between -1 and 1.');
    this.filterAmounts[index]=amount;this.applyEffects();
  }
  setFilterEnabled(index,enabled){
    this.validateIndex(index);
    this.filterEnabled[index]=!!enabled;this.applyEffects();
  }
  setFxSend(index,amount){
    this.validateIndex(index);
    if(!Number.isFinite(amount)||amount<0||amount>1)
      throw Error('Stem FX send must be between 0 and 1.');
    this.fxSendAmounts[index]=amount;this.applyEffects();
  }
  setFxSendEnabled(index,enabled){
    this.validateIndex(index);
    this.fxSendEnabled[index]=!!enabled;this.applyEffects();
  }
  applyEffects(){
    if(!this.inputs)return;
    const now=this.engine.ctx.currentTime;
    for(let i=0;i<4;i++){
      const amount=this.filterAmounts[i];
      const active=this.filterEnabled[i]&&Math.abs(amount)>.015;
      // At center and when disabled, use the true dry route, not an allpass.
      this.filterDry[i].gain.setTargetAtTime(active?0:1,now,.008);
      this.filterWet[i].gain.setTargetAtTime(active?1:0,now,.008);
      const filter=this.filters[i];
      filter.type=amount<0?'lowpass':'highpass';
      filter.frequency.setTargetAtTime(
        amount<0?16000*Math.pow(200/16000,-amount):
          30*Math.pow(10000/30,amount),now,.008);
      filter.Q.value=Math.SQRT1_2;
      this.fxSends[i].gain.setTargetAtTime(
        this.fxSendEnabled[i]?this.fxSendAmounts[i]:0,now,.008);
    }
  }
  applyLevels(){
    if(!this.nodes)return;
    this.nodes.forEach((node,i)=>{
      const gain=this.muted[i]||(this.solo>=0&&this.solo!==i)?0:this.levels[i];
      node.gain.setTargetAtTime(gain,this.engine.ctx.currentTime,.008);
    });
  }
  setLevel(index,value){
    if(!Number.isInteger(index)||index<0||index>=4||!Number.isFinite(value)||value<0||value>1)
      throw Error('Stem level must be between 0 and 1.');
    this.levels[index]=value;this.applyLevels();
  }
  setMute(index,muted){
    if(!Number.isInteger(index)||index<0||index>=4)throw Error('Invalid stem role');
    this.muted[index]=!!muted;this.applyLevels();
  }
  setSolo(index){
    if(!Number.isInteger(index)||index< -1||index>=4)throw Error('Invalid stem solo target');
    this.solo=this.solo===index?-1:index;this.applyLevels();
  }
  play(){
    if(!this.buffers)throw Error('Load all four pre-separated stem files first.');
    if(this.playing)return false;
    const duration=this.buffers[0].duration;
    if(this.offset>=duration-.01)this.offset=0;
    const ctx=this.engine.ctx,when=ctx.currentTime+.05,offset=this.offset;
    const created=[];
    try{
      for(let i=0;i<4;i++){
        const source=ctx.createBufferSource();
        source.buffer=this.buffers[i];
        source.connect(this.inputs[i]);
        source.start(when,offset);
        created.push(source);
      }
    }catch(error){
      for(const source of created){try{source.stop();source.disconnect();}catch{}}
      throw error;
    }
    this.sources=created;
    this.playing=true;this.started=when;
    let finished=0;
    created.forEach(source=>{
      source.onended=()=>{
        source.disconnect();
        if(!this.playing||this.sources!==created)return;
        finished++;
        if(finished===4){
          this.playing=false;this.offset=duration;this.sources=[];
        }
      };
    });
    return true;
  }
  pause(){
    if(!this.playing)return false;
    const elapsed=Math.max(0,this.engine.ctx.currentTime-this.started);
    this.offset=Math.min(this.buffers[0].duration,this.offset+elapsed);
    this.playing=false;
    for(const source of this.sources){try{source.stop();}catch{}}
    this.sources=[];return true;
  }
  stop(){this.pause();this.offset=0;}
}
