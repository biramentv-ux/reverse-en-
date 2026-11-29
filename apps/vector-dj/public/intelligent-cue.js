// Explainable, opt-in cue suggestions. No proprietary AI weights or trained model.
import {writeMemory} from './memory-cues.js';
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const close=(a,b)=>Math.abs(a-b)<.04;
function validate(track){
  if(!track||!finite(track.duration)||track.duration<=0)throw Error('Track duration is required');
  if(!finite(track.bpm)||track.bpm<40||track.bpm>300)throw Error('Set an accurate BPM from 40 to 300 first');
  if(!finite(track.gridAnchor??0)||track.gridAnchor<0||track.gridAnchor>=track.duration)
    throw Error('Track needs a valid beatgrid anchor');
}
export function learnCueTrends(tracks){
  if(!Array.isArray(tracks))throw TypeError('Tracks must be a list');
  const counts=new Map();
  for(const track of tracks){
    if(!track||!finite(track.bpm)||track.bpm<=0||!Array.isArray(track.cues))continue;
    const bar=240/track.bpm;
    for(const cue of track.cues){
      if(!finite(cue)||cue<0)continue;
      const index=Math.max(0,Math.round((cue-(track.gridAnchor||0))/bar));
      // Discard cues far from a bar boundary and ignore very distant bars.
      if(index>512||Math.abs(cue-(track.gridAnchor||0)-index*bar)>bar*.2)continue;
      counts.set(index,(counts.get(index)||0)+1);
    }
  }
  return [...counts].map(([bar,count])=>({bar,count})).sort((a,b)=>b.count-a.count||a.bar-b.bar);
}
function energyAt(peaks,seconds,duration){
  if(!Array.isArray(peaks)||peaks.length<16)return null;
  const center=Math.round(seconds/duration*(peaks.length-1));
  const width=Math.max(1,Math.round(peaks.length*.018));
  const mean=(start,end)=>{
    let sum=0,n=0;
    for(let i=Math.max(0,start);i<Math.min(peaks.length,end);i++){
      if(!finite(peaks[i]))continue;
      sum+=Math.max(0,Math.min(1,peaks[i]));n++;
    }
    return n?sum/n:0;
  };
  const before=mean(center-width,center);
  const after=mean(center,center+width);
  return {change:after-before,loudness:after};
}
export function suggestCuePoints(track,{mode='auto',limit=8,everyBars=8,library=[]}={}){
  validate(track);
  if(!['auto','manual'].includes(mode)||!Number.isInteger(limit)||limit<1||limit>16||
     !Number.isInteger(everyBars)||everyBars<1||everyBars>64)
    throw RangeError('Invalid cue analysis options');
  const barSeconds=240/track.bpm,anchor=track.gridAnchor||0;
  const maxBar=Math.min(512,Math.floor((track.duration-.05-anchor)/barSeconds));
  if(maxBar<0)return [];
  const learned=mode==='auto'?learnCueTrends(library):[];
  const preferences=new Map(learned.map(x=>[x.bar,x.count]));
  const candidates=[];
  for(let bar=0;bar<=maxBar;bar+=(mode==='manual'?everyBars:4)){
    const seconds=anchor+bar*barSeconds;
    const energy=mode==='auto'?energyAt(track.peaks,seconds,track.duration):null;
    const learnedCount=preferences.get(bar)||0;
    const phrase=bar===0?.5:bar%16===0?.32:bar%8===0?.22:0;
    const score=mode==='auto'
      ?phrase+Math.min(3,learnedCount)*.28+(energy?.change||0)*1.4+(energy?.loudness||0)*.3
      :1-bar*.0001;
    candidates.push({seconds:Number(seconds.toFixed(3)),bar,score:Number(score.toFixed(5)),
      reason:mode==='manual'?'Manual '+everyBars+'-bar interval':
        learnedCount?'Learned preference ('+learnedCount+' cue(s))':
        energy?'Beatgrid + local loudness transition':'Beatgrid phrase estimate'});
  }
  if(mode==='manual')return candidates.slice(0,limit);
  const chosen=[];
  // Pick strongest non-overlapping phrase locations, then show chronologically.
  for(const cue of [...candidates].sort((a,b)=>b.score-a.score||a.bar-b.bar)){
    if(chosen.some(x=>Math.abs(x.bar-cue.bar)<4))continue;
    chosen.push(cue);if(chosen.length===limit)break;
  }
  return chosen.sort((a,b)=>a.seconds-b.seconds);
}
export function applySuggestedCues(track,suggestions,{kind='hot'}={}){
  validate(track);
  if(!Array.isArray(suggestions)||suggestions.length>16||!['hot','memory'].includes(kind))
    throw Error('Invalid cue application request');
  const positions=[];
  for(const cue of suggestions){
    if(!cue||!finite(cue.seconds)||cue.seconds<0||cue.seconds>=track.duration)
      throw Error('Cue suggestion lies outside track');
    if(positions.some(x=>close(x,cue.seconds)))throw Error('Duplicate proposed cue');
    positions.push(cue.seconds);
  }
  // Transactional in-memory staging: no partial track mutation on validation failure.
  const next={...track,cues:Array.from({length:16},(_,i)=>track.cues?.[i]??null),
    hotLoops:Array.from({length:16},(_,i)=>track.hotLoops?.[i]??null),
    rekordbox:{...track.rekordbox,marks:(track.rekordbox?.marks||[]).map(x=>({...x}))}};
  let added=0;
  if(kind==='hot'){
    for(const seconds of positions){
      if(next.cues.some(x=>finite(x)&&close(x,seconds)))continue;
      const slot=next.cues.findIndex(x=>x===null);
      if(slot<0)break;
      next.cues[slot]=seconds;added++;
    }
    track.cues=next.cues;track.hotLoops=next.hotLoops;
  }else{
    const count=next.rekordbox.marks.filter(x=>String(x.Num)==='-1').length;
    const accepted=positions.filter(seconds=>!next.rekordbox.marks.some(mark=>
      String(mark.Num)==='-1'&&close(Number(mark.Start),seconds))).slice(0,Math.max(0,10-count));
    for(const seconds of accepted){writeMemory(next,{start:seconds,name:'VECTOR suggested cue'});added++;}
    track.rekordbox=next.rekordbox;
  }
  return {added,skipped:positions.length-added,kind};
}
