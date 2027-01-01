// Play history by date, preparation list, sampler capture and the Merge FX transition lever.
export const HISTORY_KEY='vector-history-v1',PREPARE_KEY='vector-prepare-v1';
const readList=(storage,key,valid)=>{
  try{const value=JSON.parse(storage?.getItem(key)||'[]');return Array.isArray(value)?value.filter(valid):[];}catch{return [];}
};
const writeList=(storage,key,value)=>{try{storage?.setItem(key,JSON.stringify(value));return true;}catch{return false;}};
export const dayOf=date=>[date.getFullYear(),date.getMonth()+1,date.getDate()].map(n=>String(n).padStart(2,'0')).join('-');

export class HistoryLog{
  constructor(storage,now=()=>new Date()){
    this.storage=storage;this.now=now;this.instances=new WeakSet();
    this.days=readList(storage,HISTORY_KEY,d=>d&&typeof d.date==='string'&&Array.isArray(d.plays));
  }
  // One committed playback instance, not one track ID or one audio source.
  add(track,instance){
    if(!track?.id||!instance||typeof instance!=='object'||this.instances.has(instance))return false;
    this.instances.add(instance);
    const now=this.now(),date=dayOf(now);
    let day=this.days.find(d=>d.date===date);if(!day){day={date,plays:[]};this.days.unshift(day);this.days.length=Math.min(this.days.length,90);}
    day.plays.push({id:track.id,title:String(track.title||''),artist:String(track.artist||''),at:now.toTimeString().slice(0,5)});
    day.plays=day.plays.slice(-500);writeList(this.storage,HISTORY_KEY,this.days);return true;
  }
  dates(){return this.days.map(d=>d.date);}
  plays(date){return this.days.find(d=>d.date===date)?.plays||[];}
  text(date){return this.plays(date).map((p,i)=>`${i+1}. ${p.at} ${p.artist?p.artist+' - ':''}${p.title}`).join('\n');}
  remove(date){this.days=this.days.filter(d=>d.date!==date);writeList(this.storage,HISTORY_KEY,this.days);}
}

export class PrepareList{
  constructor(storage){this.storage=storage;this.ids=readList(storage,PREPARE_KEY,id=>typeof id==='string');}
  has(id){return this.ids.includes(id);}
  toggle(id){
    this.ids=this.has(id)?this.ids.filter(x=>x!==id):[...this.ids,id].slice(-500);
    writeList(this.storage,PREPARE_KEY,this.ids);return this.has(id);
  }
  clear(){this.ids=[];writeList(this.storage,PREPARE_KEY,this.ids);}
}

// The active loop, or four beats from the playhead, limited to what a sampler pad holds.
export function captureRegion({loop,position,bpm,duration,beats=4}){
  const start=loop?loop.start:position;
  const length=Math.min(30,loop?loop.end-loop.start:beats*60/(bpm||120),duration-start);
  return length>=.05?{start,duration:length}:null;
}

// One lever builds tension (rising noise, then ever shorter beat rolls); DROP releases it.
export class MergeFx{
  constructor({getDeck,startRoll,endRoll}){Object.assign(this,{getDeck,startRoll,endRoll,level:0,roll:0,noise:null});}
  setLevel(value){
    const level=Math.min(1,Math.max(0,Number(value)||0)),deck=this.getDeck();
    if(!deck?.buffer||!deck.playing||!level){this.reset();return 0;}
    const ctx=deck.ctx;
    if(!this.noise){
      const buffer=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate),data=buffer.getChannelData(0);
      let seed=1;for(let i=0;i<data.length;i++){seed=seed*16807%2147483647;data[i]=seed/1073741823.5-1;}
      const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
      source.buffer=buffer;source.loop=true;filter.type='bandpass';filter.Q.value=1.4;gain.gain.value=0;
      source.connect(filter);filter.connect(gain);gain.connect(deck.level);source.start();
      this.noise={source,filter,gain};
    }
    this.noise.filter.frequency.setTargetAtTime(300*Math.pow(30,level),ctx.currentTime,.03);
    this.noise.gain.gain.setTargetAtTime(level*level*.22,ctx.currentTime,.03);
    const beats=level>=.9?.25:level>=.75?.5:level>=.6?1:0;
    if(beats!==this.roll){
      if(this.roll)this.endRoll();
      this.roll=beats&&this.startRoll(beats)?beats:0;
    }
    this.level=level;return level;
  }
  reset(){
    if(this.roll){this.endRoll();this.roll=0;}
    if(this.noise){const {source,filter,gain}=this.noise;source.stop();source.disconnect();filter.disconnect();gain.disconnect();this.noise=null;}
    this.level=0;
  }
  drop(){const active=this.level>0;this.reset();return active;}
}
