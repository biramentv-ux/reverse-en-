// VECTOR Remix Grid, an original independent 4-slot x 16-cell sample engine.
// NI Remix Set formats and proprietary code are NOT used.
export const REMIX_STORAGE_KEY='vector-remix-set-v1';
export const REMIX_CELLS=64;
export const REMIX_MODES=Object.freeze(['one-shot','loop','gate']);
const check=(value,a,b,label)=>{
  if(typeof value!=='number'||!Number.isFinite(value)||value<a||value>b)
    throw RangeError('Invalid '+label);
  return value;
};
export function remixRegion(buffer,start,duration){
  if(!buffer?.duration||!buffer.sampleRate||buffer.numberOfChannels<1)
    throw Error('Valid decoded audio required');
  check(start,0,buffer.duration-.01,'sample start');
  check(duration,.05,30,'sample duration');
  const length=Math.min(duration,buffer.duration-start);
  if(length<.05)throw Error('Sample is shorter than 50ms');
  return {start,duration:length};
}
export function validateRemixSet(input){
  if(!input||input.version!==1||!Number.isInteger(input.deck)||input.deck<0||input.deck>3||
     !Array.isArray(input.slots)||input.slots.length!==4)
    throw Error('Invalid VECTOR Remix Set');
  const slots=input.slots.map((slot,i)=>{
    if(!slot||!Array.isArray(slot.cells)||![16,REMIX_CELLS].includes(slot.cells.length)||
       !Number.isFinite(slot.volume)||slot.volume<0||slot.volume>1||
       typeof slot.muted!=='boolean')throw Error('Invalid Remix slot '+i);
    const filter=slot.filter??0;
    if(!Number.isFinite(filter)||filter<-1||filter>1)throw Error('Invalid Remix filter '+i);
    // Sets saved with a single 16-cell page are padded to four pages.
    return {volume:slot.volume,muted:slot.muted,filter,cells:Array.from({length:REMIX_CELLS},(_,k)=>slot.cells[k]??null).map((cell,k)=>{
      if(cell===null)return null;
      if(!cell||typeof cell.trackId!=='string'||cell.trackId.length>200||
         typeof cell.name!=='string'||cell.name.length>160||!REMIX_MODES.includes(cell.mode)||
         !Number.isFinite(cell.start)||cell.start<0||cell.start>1000000||
         !Number.isFinite(cell.duration)||cell.duration<.05||cell.duration>30||
         typeof cell.reverse!=='boolean'||typeof cell.sync!=='boolean'||
         !Number.isInteger(cell.pitch??0)||Math.abs(cell.pitch??0)>12)
        throw Error('Invalid Remix cell '+i+':'+k);
      return {...cell,trackId:cell.trackId,name:cell.name,
        start:cell.start,duration:cell.duration,mode:cell.mode,reverse:cell.reverse,sync:cell.sync};
    })};
  });
  return {version:1,deck:input.deck,slots};
}
export function defaultRemixSet(){
  return {version:1,deck:2,slots:Array.from({length:4},()=>({
    volume:.6,muted:false,filter:0,cells:Array(REMIX_CELLS).fill(null)
  }))};
}
export function readRemixSet(storage){
  try{const text=storage?.getItem(REMIX_STORAGE_KEY);if(text)return validateRemixSet(JSON.parse(text));}catch{}
  return defaultRemixSet();
}
export function quantizedRemixTime(now,bpm,anchor=0,division=1){
  check(now,0,1e10,'audio clock');check(bpm,40,300,'tempo');
  check(anchor,-1e10,1e10,'beat anchor');
  if(![0,.25,.5,1,2,4].includes(division))throw Error('Unsupported Remix quantize');
  if(!division)return now+.008;
  const period=division*60/bpm;
  return anchor+Math.ceil((now+.02-anchor)/period)*period;
}
function reversedBuffer(ctx,buffer){
  const clone=ctx.createBuffer(buffer.numberOfChannels,buffer.length,buffer.sampleRate);
  for(let ch=0;ch<buffer.numberOfChannels;ch++){
    const data=buffer.getChannelData(ch),target=clone.getChannelData(ch);
    for(let i=0;i<data.length;i++)target[i]=data[data.length-1-i];
  }
  return clone;
}
export class RemixGrid {
  constructor(engine){
    if(!engine?.ctx||!Array.isArray(engine.decks)||engine.decks.length!==4)
      throw Error('Remix Grid needs four audio mixer channels');
    this.ctx=engine.ctx;this.engine=engine;this.deck=2;this.bpm=120;this.anchor=0;this.quantize=1;
    const c=this.ctx;
    this.slots=Array.from({length:4},()=>({
      output:c.createGain(),volume:.6,muted:false,
      cells:Array.from({length:REMIX_CELLS},()=>null),
      filter:c.createBiquadFilter(),filterValue:0,
      active:null
    }));
    for(let i=0;i<4;i++)this.setFilter(i,0);
    this.setDeck(2);
  }
  setDeck(index){
    if(!Number.isInteger(index)||index<0||index>3)throw RangeError('Invalid Remix deck');
    for(const slot of this.slots){
      slot.output.disconnect();
      slot.filter.disconnect();
      slot.output.connect(slot.filter);
      slot.filter.connect(this.engine.decks[index].level);
      slot.filter.connect(this.engine.decks[index].cueSend);
    }
    this.deck=index;
    return index;
  }
  setTempo(bpm,anchor=0){
    check(bpm,40,300,'tempo');check(anchor,-1e10,1e10,'beat phase');
    this.bpm=bpm;this.anchor=anchor;
  }
  setQuantize(value){
    if(![0,.25,.5,1,2,4].includes(value))throw RangeError('Invalid Remix quantize');
    this.quantize=value;
  }
  slot(index){
    if(!Number.isInteger(index)||index<0||index>3)throw RangeError('Invalid Remix slot');
    return this.slots[index];
  }
  cell(slot,index){
    if(!Number.isInteger(index)||index<0||index>=REMIX_CELLS)throw RangeError('Invalid Remix cell');
    return this.slot(slot).cells[index];
  }
  setVolume(slot,volume){
    check(volume,0,1,'Remix volume');
    const s=this.slot(slot);s.volume=volume;
    s.output.gain.setTargetAtTime(s.muted?0:volume,this.ctx.currentTime,.012);
  }
  // -1 closes a low-pass, +1 closes a high-pass, 0 is transparent.
  setFilter(slot,value){
    check(value,-1,1,'Remix filter');
    const s=this.slot(slot),f=s.filter,now=this.ctx.currentTime;s.filterValue=value;
    f.type=value>0?'highpass':'lowpass';
    f.frequency.setTargetAtTime(value>0?20*Math.pow(300,value):20000*Math.pow(100,value),now,.012);
  }
  setMuted(slot,muted){
    if(typeof muted!=='boolean')throw Error('Invalid Remix mute');
    const s=this.slot(slot);s.muted=muted;
    s.output.gain.setTargetAtTime(muted?0:s.volume,this.ctx.currentTime,.012);
  }
  assign(slot,index,buffer,{trackId='session',name='Sample',start=0,
    duration=2,mode='one-shot',reverse=false,sync=false,pitch=0}={}){
    if(typeof trackId!=='string'||trackId.length>200||typeof name!=='string'||
       name.length>160||!REMIX_MODES.includes(mode)||typeof reverse!=='boolean'||
       typeof sync!=='boolean'||!Number.isInteger(pitch)||Math.abs(pitch)>12)
      throw Error('Invalid Remix cell metadata');
    const s=this.slot(slot);this.cell(slot,index);
    const region=remixRegion(buffer,start,duration);
    const offset=Math.floor(region.start*buffer.sampleRate),
      length=Math.max(1,Math.min(buffer.length-offset,Math.floor(region.duration*buffer.sampleRate)));
    const audio=this.ctx.createBuffer(buffer.numberOfChannels,length,buffer.sampleRate);
    for(let ch=0;ch<buffer.numberOfChannels;ch++)
      audio.copyToChannel(buffer.getChannelData(ch).subarray(offset,offset+length),ch);
    // Preparing an inactive sample must not interrupt the currently playing cell.
    if(s.active?.index===index)this.stop(slot);
    const entry={trackId,name,start:offset/buffer.sampleRate,
      duration:length/buffer.sampleRate,mode,reverse,sync,...(pitch?{pitch}:{}),audio:reverse?reversedBuffer(this.ctx,audio):audio};
    s.cells[index]=entry;
    return {...entry,audio:undefined};
  }
  clear(slot,index){
    const s=this.slot(slot);this.cell(slot,index);
    if(s.active?.index===index)this.stop(slot);
    s.cells[index]=null;
  }
  trigger(slot,index,{owner='click',bpm=this.bpm,anchor=this.anchor}={}){
    const s=this.slot(slot),cell=this.cell(slot,index);
    if(!cell?.audio)throw Error('Remix cell needs linked local audio');
    if(s.active)this.stop(slot);
    const ctx=this.ctx,at=quantizedRemixTime(ctx.currentTime,bpm,anchor,this.quantize);
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=cell.audio;source.loop=cell.mode==='loop';
    // Sampler-style pitch: the cell also plays faster or slower.
    const rate=Math.pow(2,(cell.pitch||0)/12);
    if(cell.pitch)source.playbackRate.setValueAtTime(rate,at);
    source.connect(gain);gain.connect(s.output);
    gain.gain.setValueAtTime(0,ctx.currentTime);
    gain.gain.setValueAtTime(0,at);
    gain.gain.linearRampToValueAtTime(1,at+.004);
    const voice={source,gain,owner,index,at};
    s.active=voice;
    source.onended=()=>{
      try{source.disconnect();gain.disconnect();}catch{}
      if(s.active===voice)s.active=null;
    };
    source.start(at);
    if(!source.loop)source.stop(at+cell.audio.duration/rate+.005);
    return voice;
  }
  release(slot,owner=null){
    const s=this.slot(slot),current=s.active;
    if(!current||owner!==null&&current.owner!==owner)return false;
    const cell=s.cells[current.index];
    if(cell?.mode==='gate')return this.stop(slot);
    return false;
  }
  stop(slot){
    const s=this.slot(slot),voice=s.active;
    if(!voice)return false;
    s.active=null;
    const now=this.ctx.currentTime;
    try{
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setValueAtTime(voice.gain.gain.value,now);
      voice.gain.gain.linearRampToValueAtTime(0,now+.006);
      // A gate released before its quantized launch must not sound at all.
      voice.source.stop(now<voice.at?now+.008:now+.009);
    }catch{}
    return true;
  }
  stopAll(){for(let i=0;i<4;i++)this.stop(i);}
  snapshot(){
    return validateRemixSet({version:1,deck:this.deck,
      slots:this.slots.map(slot=>({volume:slot.volume,muted:slot.muted,filter:slot.filterValue,
        cells:slot.cells.map(cell=>cell?{
          trackId:cell.trackId,name:cell.name,start:cell.start,duration:cell.duration,
          mode:cell.mode,reverse:cell.reverse,sync:cell.sync,...(cell.pitch?{pitch:cell.pitch}:{})
        }:null)}))});
  }
  dispose(){this.stopAll();for(const slot of this.slots){slot.output.disconnect();slot.filter.disconnect();}}
}
