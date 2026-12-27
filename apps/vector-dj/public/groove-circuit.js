// Groove Circuit: swap the drum stem of the playing track for a synthesized, beat-locked drum bar.
import {trackGrid,gridBeatInBar} from './beatgrid.js';
export const GROOVES={
  house:{kick:[0,4,8,12],snare:[4,12],hat:[2,6,10,14]},
  break:{kick:[0,10],snare:[4,12,15],hat:[0,2,4,6,8,10,12,14]},
  trap:{kick:[0,7,10],snare:[8],hat:[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15]},
  half:{kick:[0,11],snare:[8],hat:[0,4,8,12]}
};
export function grooveBar(ctx,name,bpm){
  const pattern=GROOVES[name];if(!pattern||!(bpm>0))throw new Error('Choose a groove and set the track BPM.');
  const rate=ctx.sampleRate,length=Math.round(rate*240/bpm),buffer=ctx.createBuffer(1,length,rate),out=buffer.getChannelData(0);
  let seed=1;const noise=()=>{seed=seed*16807%2147483647;return seed/1073741823.5-1;};
  const voices={
    kick:[.3,t=>Math.sin(2*Math.PI*(45*t+105/30*(1-Math.exp(-30*t))))*Math.exp(-11*t)*.9],
    snare:[.18,t=>(noise()*.6+Math.sin(2*Math.PI*185*t)*.4)*Math.exp(-22*t)*.6],
    hat:[.05,t=>noise()*Math.exp(-90*t)*.25]
  };
  for(const [voice,[seconds,wave]] of Object.entries(voices))for(const step of pattern[voice]){
    const from=Math.round(length*step/16),count=Math.round(rate*seconds);
    for(let i=0;i<count;i++)out[(from+i)%length]+=wave(i/rate);
  }
  for(let i=0;i<length;i++)out[i]=Math.max(-1,Math.min(1,out[i]));
  return buffer;
}
// Seconds into the bar that belong to a track position.
export function barOffset(track,position){
  const grid=trackGrid(track,position),beat=60/grid.bpm;
  const beats=(position-grid.anchor)/beat+gridBeatInBar(track,position)-1;
  return (((beats%4)+4)%4)*beat;
}
export class GrooveCircuit{
  constructor({getDeck,getTrack,setTimer=globalThis.setInterval,clearTimer=globalThis.clearInterval}){
    Object.assign(this,{getDeck,getTrack,setTimer:setTimer.bind(globalThis),clearTimer:clearTimer.bind(globalThis),active:null,timer:null});
  }
  start(name){
    const deck=this.getDeck(),track=this.getTrack();
    if(!deck?.stems)throw new Error('Load stems first: Groove Circuit replaces the drum stem.');
    if(!track?.bpm)throw new Error('Set the track BPM first.');
    if(!GROOVES[name])throw new Error('Choose a groove.');
    this.stop();
    const gain=deck.ctx.createGain();gain.connect(deck.trim??deck.low);
    this.active={name,gain,deck,buffer:deck.buffer,wasMuted:deck.stems.muted[1],source:null,bars:new Map()};
    deck.setStem(1,{muted:true});
    this.timer=this.setTimer(()=>this.sync(),50);
    this.sync();return true;
  }
  silence(){
    const a=this.active;if(!a?.source)return;
    a.source.stop();a.source.disconnect();a.source=null;
  }
  sync(){
    const a=this.active;if(!a)return;
    const deck=this.getDeck(),track=this.getTrack();
    if(deck!==a.deck||deck.buffer!==a.buffer||!deck.stems){this.stop();return;}
    if(!deck.playing){this.silence();return;}
    const now=deck.ctx.currentTime,position=deck.positionAtTime(now),bpm=trackGrid(track,position).bpm,rate=deck.rateAtTime(now);
    let bar=a.bars.get(bpm);if(!bar){bar=grooveBar(deck.ctx,a.name,bpm);a.bars.set(bpm,bar);}
    const want=barOffset(track,position)%bar.duration;
    if(a.source&&a.source.buffer===bar&&a.rate===rate){
      const have=(a.offset+(now-a.at)*rate)%bar.duration,drift=Math.abs(have-want);
      if(Math.min(drift,bar.duration-drift)<.03)return;
    }
    this.silence();
    const source=deck.ctx.createBufferSource();source.buffer=bar;source.loop=true;source.playbackRate.value=rate;
    source.connect(a.gain);source.start(now,want);
    Object.assign(a,{source,at:now,offset:want,rate});
  }
  stop(){
    const a=this.active;if(!a)return false;
    this.silence();this.clearTimer(this.timer);this.timer=null;a.gain.disconnect();this.active=null;
    if(a.deck.stems&&a.deck.buffer===a.buffer)a.deck.setStem(1,{muted:a.wasMuted});
    return true;
  }
}
