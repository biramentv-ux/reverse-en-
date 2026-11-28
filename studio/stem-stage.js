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
      this.bus=ctx.createGain();
      this.bus.gain.value=1;
      this.bus.connect(this.engine.master);
      this.nodes=STEM_ROLES.map(()=>ctx.createGain());
      for(const node of this.nodes)node.connect(this.bus);
    }
    this.buffers=buffers;this.offset=0;this.applyLevels();
    const decodedBytes=buffers.reduce((n,b)=>n+b.length*b.numberOfChannels*4,0);
    return {seconds:frames/sampleRate,sampleRate,decodeMs,
      estimatedDecodedMiB:decodedBytes/1048576,roles:[...STEM_ROLES]};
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
        source.connect(this.nodes[i]);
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
