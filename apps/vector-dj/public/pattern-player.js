// VECTOR Pattern Player: original samples and step sequencer inspired by
// Traktor Pro 4's documented Pattern Player workflow. Not NI content or DSP.
// A 25ms UI scheduler calls tick() with a Web Audio lookahead window.
// No setInterval callback makes audio: every hit is scheduled on AudioContext time.
export const PATTERN_INSTRUMENTS=Object.freeze(['kick','snare','clap','closed-hat','open-hat','tom','rim','shaker','cowbell']);
export const PATTERN_KITS=Object.freeze(['VECTOR Club','VECTOR Electro','VECTOR Industrial']);
export const PATTERN_PRESETS=Object.freeze({
  'Four on floor':[0,4,8,12],
  'Half time':[0,8],
  'Off beat':[2,6,10,14],
  'Breakbeat':[0,3,6,10,12,15],
  'Sixteenth drive':[0,2,4,6,8,10,12,14],
  'All steps':Array.from({length:16},(_,i)=>i)
});
export const PATTERN_STORAGE_KEY='vector-pattern-player-v1';
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const assertNumber=(v,lo,hi,name)=>{
  if(typeof v!=='number'||!Number.isFinite(v)||v<lo||v>hi)throw RangeError('Invalid '+name);
  return v;
};
export function defaultPatternState(){
  const starts=[[0,4,8,12],[4,12],[2,6,10,14],[0,3,8,11,14]];
  return {version:1,bpm:124,source:'master',units:starts.map((steps,i)=>({
    deck:i,instrument:['kick','snare','closed-hat','clap'][i],kit:0,
    steps:Array.from({length:16},(_,k)=>steps.includes(k)),
    volume:.28,pitch:0,decay:.75
  }))};
}
export function validatePatternState(input){
  if(!input||input.version!==1||!Array.isArray(input.units)||input.units.length!==4||
      !['master','manual'].includes(input.source))
    throw Error('Invalid Pattern Player preset format');
  const bpm=assertNumber(input.bpm,40,300,'master BPM');
  const units=input.units.map((u,i)=>{
    if(!u||!Number.isInteger(u.deck)||u.deck<0||u.deck>3||
       !PATTERN_INSTRUMENTS.includes(u.instrument)||
       !Number.isInteger(u.kit)||u.kit<0||u.kit>=PATTERN_KITS.length||
       !Array.isArray(u.steps)||u.steps.length!==16||u.steps.some(x=>typeof x!=='boolean'))
      throw Error('Invalid Pattern Player unit '+(i+1));
    return {deck:u.deck,instrument:u.instrument,kit:u.kit,steps:[...u.steps],
      volume:assertNumber(u.volume,0,1,'volume'),
      pitch:assertNumber(u.pitch,-12,12,'pitch'),
      decay:assertNumber(u.decay,.05,1,'decay')};
  });
  return {version:1,bpm,source:input.source,units};
}
export function readPatternState(storage){
  try{
    const value=storage?.getItem(PATTERN_STORAGE_KEY);
    if(value)return validatePatternState(JSON.parse(value));
  }catch{}
  return defaultPatternState();
}
// Reproducible, wholly original synthetic percussion. No imported drum samples.
function generateSample(ctx,instrument,kit){
  const rate=ctx.sampleRate||48000;
  const lengths={'kick':.48,'snare':.32,'clap':.25,'closed-hat':.14,'open-hat':.53,
    'tom':.36,'rim':.13,'shaker':.22,'cowbell':.34};
  const duration=lengths[instrument],buffer=ctx.createBuffer(1,Math.ceil(duration*rate),rate);
  const data=buffer.getChannelData(0),tone=kit===0?1:kit===1?1.25:.75;
  let seed=(PATTERN_INSTRUMENTS.indexOf(instrument)+1)*74629+kit*983;
  for(let i=0;i<data.length;i++){
    const time=i/rate,progress=time/duration;
    seed=(Math.imul(seed,1664525)+1013904223)|0;
    const noise=seed/2147483648;
    const env=(k)=>Math.exp(-k*time);
    let sample=0;
    switch(instrument){
      case 'kick':{
        const phase=2*Math.PI*(45*tone*time+110*(1-Math.exp(-30*time))/30);
        sample=.84*Math.sin(phase)*env(13)+.12*noise*env(95);break;
      }
      case 'snare':sample=.52*noise*env(19)+.24*Math.sin(2*Math.PI*185*tone*time)*env(22);break;
      case 'clap':sample=.57*noise*env(18)*(Math.sin(2*Math.PI*32*time)**2*.7+.3);break;
      case 'closed-hat':sample=.45*noise*env(44)+.13*Math.sin(2*Math.PI*9000*time)*env(55);break;
      case 'open-hat':sample=.40*noise*env(9)+.08*Math.sin(2*Math.PI*7700*time)*env(10);break;
      case 'tom':sample=.64*Math.sin(2*Math.PI*(150*tone*time+30*(1-Math.exp(-19*time))/19))*env(11);break;
      case 'rim':sample=.44*(Math.sin(2*Math.PI*1160*time)+noise*.25)*env(48);break;
      case 'shaker':sample=.45*noise*env(26)*(Math.sin(2*Math.PI*57*time)**2*.6+.4);break;
      case 'cowbell':sample=.28*(Math.sin(2*Math.PI*545*tone*time)+
        Math.sin(2*Math.PI*805*tone*time))*env(13);break;
    }
    // Five-millisecond onset ramp avoids discontinuity clicks for all samples.
    const attack=Math.min(1,time/.002),tail=Math.min(1,(duration-time)/.006);
    data[i]=clamp(sample*attack*tail*(kit===2?1.13:1),-.95,.95);
  }
  return buffer;
}
export function quantizedStart(now,bpm,phaseTime=0){
  assertNumber(now,0,1e10,'clock');
  assertNumber(bpm,40,300,'tempo');
  assertNumber(phaseTime,-1e10,1e10,'phase');
  const beat=60/bpm,target=now+.025;
  return phaseTime+Math.ceil((target-phaseTime)/beat-1e-9)*beat;
}
export class PatternPlayer {
  constructor(engine,{lookahead=.1}={}){
    if(!engine?.ctx||!Array.isArray(engine.decks)||engine.decks.length!==4)
      throw Error('Pattern Player requires four live mixer channels');
    assertNumber(lookahead,.02,.5,'lookahead');
    this.engine=engine;this.ctx=engine.ctx;this.lookahead=lookahead;this.tempo=124;
    this.buffers=PATTERN_KITS.map((_,kit)=>Object.fromEntries(
      PATTERN_INSTRUMENTS.map(name=>[name,generateSample(this.ctx,name,kit)])));
    this.units=Array.from({length:4},(_,index)=>({
      ...defaultPatternState().units[index],output:this.ctx.createGain(),
      playing:false,step:0,nextTime:0,voices:new Set(),hits:[]
    }));
    this.units.forEach((_,i)=>this.configure(i,defaultPatternState().units[i]));
  }
  unit(index){
    if(!Number.isInteger(index)||index<0||index>=this.units.length)throw RangeError('Invalid Pattern Player unit');
    return this.units[index];
  }
  configure(index,config){
    const unit=this.unit(index);
    const sanitized=validatePatternState({version:1,bpm:this.tempo,source:'manual',
      units:this.units.map((u,i)=>i===index?
        {...this.snapshotUnit(index),...config}:
        (u?.steps?this.snapshotUnit(i):defaultPatternState().units[i]))}).units[index];
    if(unit.deck!==sanitized.deck||!unit.routed){
      unit.output.disconnect();
      // Route to the actual channel mixer and its headphone pre-listen path.
      const deck=this.engine.decks[sanitized.deck];
      unit.output.connect(deck.level);unit.output.connect(deck.cueSend);
      unit.routed=true;
    }
    for(const key of ['deck','instrument','kit','steps','volume','pitch','decay'])
      unit[key]=sanitized[key];
    unit.output.gain.setTargetAtTime(unit.volume,this.ctx.currentTime,.012);
    return this.snapshotUnit(index);
  }
  snapshotUnit(index){
    const u=this.unit(index);
    return {deck:u.deck,instrument:u.instrument,kit:u.kit,steps:[...u.steps],
      volume:u.volume,pitch:u.pitch,decay:u.decay};
  }
  setTempo(bpm){this.tempo=assertNumber(bpm,40,300,'tempo');return this.tempo;}
  setStep(index,step,enabled){
    const u=this.unit(index);
    if(!Number.isInteger(step)||step<0||step>=16||typeof enabled!=='boolean')
      throw RangeError('Invalid pattern step');
    u.steps[step]=enabled;return enabled;
  }
  start(index,{bpm=this.tempo,phaseTime=0}={}){
    const unit=this.unit(index);this.setTempo(bpm);
    this.stop(index);
    unit.playing=true;unit.step=0;
    unit.nextTime=quantizedStart(this.ctx.currentTime,this.tempo,phaseTime);
    return unit.nextTime;
  }
  stop(index){
    const u=this.unit(index);u.playing=false;u.nextTime=0;u.step=0;
    const when=this.ctx.currentTime;
    for(const voice of [...u.voices]){
      try{
        voice.gain.gain.cancelScheduledValues(when);
        voice.gain.gain.setValueAtTime(voice.gain.gain.value,when);
        voice.gain.gain.linearRampToValueAtTime(0,when+.006);
        voice.source.stop(when+.009);
      }catch{}
    }
    return true;
  }
  stopAll(){this.units.forEach((_,i)=>this.stop(i));}
  scheduleHit(index,at,step){
    const u=this.unit(index),ctx=this.ctx,buffer=this.buffers[u.kit][u.instrument];
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=buffer;source.playbackRate.value=Math.pow(2,u.pitch/12);
    source.connect(gain);gain.connect(u.output);
    const duration=Math.min(buffer.duration/source.playbackRate.value,
      buffer.duration*u.decay);
    gain.gain.setValueAtTime(0,at);
    gain.gain.linearRampToValueAtTime(1,at+.002);
    gain.gain.setValueAtTime(1,Math.max(at+.002,at+duration-.007));
    gain.gain.linearRampToValueAtTime(0,at+duration);
    const voice={source,gain,at,step};
    u.voices.add(voice);
    source.onended=()=>{
      try{source.disconnect();gain.disconnect();}catch{}
      u.voices.delete(voice);
    };
    source.start(at);source.stop(at+duration+.005);
    u.hits.push({at,step});if(u.hits.length>64)u.hits.splice(0,u.hits.length-64);
    return voice;
  }
  tick(){
    // OfflineAudioContext starts suspended, but it accepts timestamped
    // nodes before startRendering(). Live AudioContext must be running.
    if(this.ctx.state!=='running'&&typeof this.ctx.startRendering!=='function')return 0;
    const now=this.ctx.currentTime,horizon=now+this.lookahead;
    let hits=0;
    for(let index=0;index<4;index++){
      const u=this.units[index];if(!u.playing)continue;
      // A backgrounded tab can skip arbitrarily long periods: never fire a
      // backlog of skipped hits. Resume from the next bar step instead.
      if(u.nextTime<now-.1){
        const interval=15/this.tempo;
        const missed=Math.max(0,Math.floor((now-u.nextTime)/interval));
        u.step=(u.step+missed)%16;u.nextTime+=missed*interval;
        while(u.nextTime<now-.005){u.step=(u.step+1)%16;u.nextTime+=interval;}
      }
      let budget=32;
      while(u.nextTime<horizon&&budget-->0){
        if(u.steps[u.step]){this.scheduleHit(index,u.nextTime,u.step);hits++;}
        u.nextTime+=15/this.tempo;u.step=(u.step+1)%16;
      }
    }
    return hits;
  }
  snapshot(){return {version:1,bpm:this.tempo,source:'manual',
    units:this.units.map((_,i)=>this.snapshotUnit(i))};}
  dispose(){
    this.stopAll();
    for(const unit of this.units)unit.output.disconnect();
  }
}
