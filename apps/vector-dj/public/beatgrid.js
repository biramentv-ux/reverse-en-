const EPSILON = 1e-9;
const validBeat=value=>{const n=Number(value);return Number.isInteger(n)&&n>=1&&n<=4?n:1;};
const NO_MARKERS=Object.freeze([]);
export const tempoMarkers=track=>track.flexGrid?.length?track.flexGrid:track.rekordbox?.tempos||NO_MARKERS;
export function gridBeatInBar(track,position){
  if(track.gridOverride&&!track.flexGrid)return validBeat(track.gridBeat);
  const grid=trackGrid(track,position),markers=tempoMarkers(track);
  const marker=grid.dynamic?markers.find(m=>Number(String(m.Inizio??'').replace(',','.'))===grid.anchor):markers.length===1&&markers[0].Metro==='4/4'&&Number(String(markers[0].Inizio??'').replace(',','.'))===grid.anchor&&Number(String(markers[0].Bpm??'').replace(',','.'))===grid.bpm?markers[0]:null;
  return validBeat(marker?.Battito);
}
// Only ordered, supported XML tempo markers are eligible; otherwise retain the
// existing single-grid behavior. Each marker anchors its own beat segment.
export function trackGrid(track,position) {
  const markers=tempoMarkers(track);
  if(markers.length<2||track.gridOverride&&!track.flexGrid)return {bpm:track.bpm,anchor:track.gridAnchor||0,dynamic:false};
  const parsed=markers.map(m=>({start:Number(String(m.Inizio??'').replace(',','.')),bpm:Number(String(m.Bpm??'').replace(',','.')),metro:m.Metro}));
  if(parsed.some((m,i)=>!String(markers[i].Inizio??'').trim()||!String(markers[i].Bpm??'').trim()||!Number.isFinite(m.start)||m.start<0||(Number.isFinite(track.duration)&&track.duration>0&&m.start>=track.duration)||!Number.isFinite(m.bpm)||m.bpm<40||m.bpm>300||m.metro!=='4/4'||i>0&&m.start<=parsed[i-1].start))return {bpm:track.bpm,anchor:track.gridAnchor||0,dynamic:false};
  let chosen=parsed[0];for(const marker of parsed){if(marker.start>position)break;chosen=marker;}
  return {bpm:chosen.bpm,anchor:chosen.start,dynamic:true};
}
export function sourceGridSettings(track) {
  const tempos=track.rekordbox?.tempos||[],attrs=track.rekordbox?.attributes||{};
  const bpm=Number(String(attrs.AverageBpm??'').replace(',','.'));
  if(!String(attrs.AverageBpm??'').trim()||!Number.isFinite(bpm)||bpm<40||bpm>300||!tempos.length)throw new Error('No supported original XML beatgrid is available.');
  if(tempos.length>1){
    if(!trackGrid({...track,bpm,gridOverride:false},0).dynamic)throw new Error('Original XML beatgrid is unsupported or invalid.');
    return {bpm,gridAnchor:0,gridOverride:false};
  }
  const marker=tempos[0],anchor=Number(String(marker.Inizio??'').replace(',','.')),markerBpm=Number(String(marker.Bpm??'').replace(',','.'));
  if(!String(marker.Inizio??'').trim()||!Number.isFinite(anchor)||anchor<0||anchor>=track.duration||marker.Metro!=='4/4'||markerBpm!==bpm)throw new Error('Original XML beatgrid is unsupported or invalid.');
  return {bpm,gridAnchor:anchor,gridOverride:false};
}
export function quantizeTrackPosition(track,position,duration) {
  const grid=trackGrid(track,position);
  if(!grid.dynamic)return quantizePosition(position,grid.bpm,grid.anchor,duration);
  const markers=tempoMarkers(track).map(m=>Number(String(m.Inizio).replace(',','.')));
  const next=markers.find(n=>n>position);
  const local=quantizePosition(position,grid.bpm,grid.anchor,next===undefined?duration:Math.min(duration,next));
  // The following marker is itself a beat, even if the previous tempo does not land on it.
  return next!==undefined&&next<=duration&&Math.abs(position-next)<Math.abs(position-local)?next:local;
}
export function waveformGridLines(track,duration,limit=5000) {
  if(!Number.isFinite(duration)||duration<=0||!track.bpm)return [];
  const base=trackGrid(track,0),segments=base.dynamic?tempoMarkers(track).map(m=>({anchor:Number(String(m.Inizio).replace(',','.')),bpm:Number(String(m.Bpm).replace(',','.')),beatInBar:validBeat(m.Battito)})):[{anchor:base.anchor,bpm:base.bpm,beatInBar:gridBeatInBar(track,0)}];
  if(!Number.isInteger(limit)||limit<=0)return [];
  const ranges=[];let total=0;
  for(let i=0;i<segments.length;i++){
    const {anchor,bpm,beatInBar}=segments[i],beat=60/bpm,low=i===0?0:anchor,high=i+1<segments.length?Math.min(duration,segments[i+1].anchor):duration;
    if(low>duration)break;
    const first=Math.ceil((low-anchor)/beat-EPSILON);
    let last=Math.floor((high-anchor)/beat+EPSILON);
    if(i+1<segments.length&&anchor+last*beat>=high-EPSILON)last--;
    const count=Math.max(0,last-first+1);ranges.push({anchor,beat,beatInBar,first,count,offset:total});total+=count;
  }
  const lines=[],stride=Math.max(1,Math.ceil(total/limit));
  for(const range of ranges){const skip=(stride-range.offset%stride)%stride;for(let j=skip;j<range.count;j+=stride){const n=range.first+j,time=range.anchor+n*range.beat;if(time>=0&&time<=duration)lines.push({time,major:(n+range.beatInBar-1)%4===0});}}
  return lines;
}
// Unlike the overview, the zoomed view must not thin markers based on the
// length of the entire track. Limit calculation to the visible time range.
export function waveformGridWindow(track,duration,start,end) {
  if(![duration,start,end].every(Number.isFinite)||duration<=0||end<start||!track.bpm)return [];
  const low=Math.max(0,start),high=Math.min(duration,end);if(high<low)return [];
  const grid=trackGrid(track,low),segments=grid.dynamic?tempoMarkers(track).map(m=>({anchor:Number(String(m.Inizio).replace(',','.')),bpm:Number(String(m.Bpm).replace(',','.')),beatInBar:validBeat(m.Battito)})):[{anchor:grid.anchor,bpm:grid.bpm,beatInBar:gridBeatInBar(track,low)}];
  const lines=[];
  for(let i=0;i<segments.length;i++){
    const {anchor,bpm,beatInBar}=segments[i],beat=beatLength(bpm),segmentLow=i===0?0:anchor,segmentHigh=i+1<segments.length?segments[i+1].anchor:duration;
    const from=Math.max(low,segmentLow),to=Math.min(high,segmentHigh);if(to<from-EPSILON)continue;
    const first=Math.ceil((from-anchor)/beat-EPSILON),last=Math.floor((to-anchor)/beat+EPSILON);
    for(let n=first;n<=last;n++){const time=anchor+n*beat;if(i+1<segments.length&&time>=segmentHigh-EPSILON)continue;if(time>=low-EPSILON&&time<=high+EPSILON)lines.push({time,major:(n+beatInBar-1)%4===0});}
  }
  return lines;
}
function beatLength(bpm) {
  if (!Number.isFinite(bpm) || bpm <= 0) throw new Error('Set a valid BPM first.');
  return 60 / bpm;
}
export function beatPhase(position, bpm, anchor = 0) {
  const beats = (position - anchor) / beatLength(bpm);
  return ((beats % 1) + 1) % 1;
}
export function quantizePosition(position, bpm, anchor, duration) {
  const beat = beatLength(bpm);
  const first = Math.ceil(-anchor / beat - EPSILON);
  const last = Math.floor((duration - anchor) / beat + EPSILON);
  if (first > last) throw new Error('No complete grid point in this track.');
  const n = Math.max(first, Math.min(last, Math.round((position - anchor) / beat)));
  return Math.max(0, Math.min(duration, anchor + n * beat));
}
export function beatLoop(position, bpm, anchor, beats, duration) {
  const beat = beatLength(bpm);
  if (!Number.isFinite(beats) || beats <= 0) return null;
  const first = Math.ceil(-anchor / beat - EPSILON);
  const n = Math.max(first, Math.floor((position - anchor) / beat + EPSILON));
  const start = Math.max(0, anchor + n * beat), end = start + beats * beat;
  // A shortened final loop would change the phase on every repetition.
  if (end > duration + EPSILON) return null;
  return { start, end: Math.min(duration, end) };
}
export function beatLoopForTrack(track,position,beats,duration,options) {
  if(options){
    if(!Number.isFinite(beats)||beats<=0||beats>1024||!Number.isFinite(position)||!Number.isFinite(duration)||position<0||position>duration)return null;
    const start=options.quantize?quantizeTrackPosition(track,position,duration):position;
    const end=beatJumpPosition(track,start,beats,duration);
    if(end<=start||Math.abs(beatJumpPosition(track,end,-beats,duration)-start)>1e-6)return null;
    return {start,end};
  }
  const grid=trackGrid(track,position);
  if(!grid.dynamic)return beatLoop(position,grid.bpm,grid.anchor,beats,duration);
  if(!Number.isFinite(beats)||beats<=0||beats>1024||!Number.isFinite(position)||!Number.isFinite(duration)||position<0||position>duration)return null;
  const beat=beatLength(grid.bpm),first=Math.ceil(-grid.anchor/beat-EPSILON),n=Math.max(first,Math.floor((position-grid.anchor)/beat+EPSILON));
  const start=Math.max(0,grid.anchor+n*beat),markers=tempoMarkers(track).map(m=>Number(String(m.Inizio).replace(',','.')));let end=start;
  let remaining=beats;while(remaining>EPSILON){
    const current=trackGrid(track,end+EPSILON),next=end+beatLength(current.bpm),transition=markers.find(t=>t>end+EPSILON&&t<next-EPSILON);
    const boundary=transition===undefined?next:transition,portion=Math.min(1,remaining);end+=(boundary-end)*portion;remaining-=portion;if(end>duration+EPSILON)return null;
  }
  return {start,end:Math.min(end,duration)};
}
// Move by musical beats, integrating tempo across XML segment boundaries.
// The fractional position within a beat is retained when the grid is continuous.
export function beatJumpPosition(track,position,beats,duration) {
  if(!Number.isFinite(position)||!Number.isFinite(duration)||duration<=0||position<0||position>duration||!Number.isFinite(beats)||!beats||Math.abs(beats)>1024)throw new Error('Invalid beat jump.');
  const direction=Math.sign(beats),markers=trackGrid(track,position).dynamic?tempoMarkers(track).map(m=>Number(String(m.Inizio).replace(',','.'))):[];
  let current=position,remaining=Math.abs(beats);
  for(let i=0;i<=markers.length+1;i++){
    const grid=trackGrid(track,direction<0?Math.max(0,current-EPSILON):current+EPSILON),seconds=beatLength(grid.bpm);
    const edge=direction>0?(markers.find(m=>m>current+EPSILON)??duration):([...markers].reverse().find(m=>m<current-EPSILON)??0);
    const boundary=Math.max(0,Math.min(duration,edge)),distance=Math.max(0,(boundary-current)*direction),available=distance/seconds;
    if(remaining<=available+EPSILON)return Math.max(0,Math.min(duration,current+direction*remaining*seconds));
    remaining-=available;current=boundary;if(current<=0||current>=duration)return current;
  }
  throw new Error('Invalid beatgrid transition.');
}
export function beatJumpLoop(track,loop,position,beats,duration){
  if(!loop||!Number.isFinite(loop.start)||!Number.isFinite(loop.end)||loop.start<0||loop.end>duration||loop.end<=loop.start||position<loop.start||position>=loop.end)throw new Error('Invalid active loop.');
  const move=value=>{const target=beatJumpPosition(track,value,beats,duration);if(Math.abs(beatJumpPosition(track,target,-beats,duration)-value)>1e-6)throw new Error('Not enough audio to move the whole loop.');return target;};
  const start=move(loop.start),end=move(loop.end),target=move(position);if(end<=start||target<start-1e-6||target>=end)throw new Error('Could not move the loop across this beatgrid.');return {region:{start,end},position:target};
}
export function syncPlan({ followerPosition, followerBpm, followerAnchor = 0, duration,
  masterPosition, masterBpm, masterAnchor = 0, masterRate = 1, loop = null, segment = null }) {
  const beat = beatLength(followerBpm), masterBeat = beatLength(masterBpm);
  if (![followerPosition, followerAnchor, duration, masterPosition, masterAnchor, masterRate].every(Number.isFinite) || duration <= 0 || masterRate <= 0) throw new Error('Invalid track or tempo for beat alignment.');
  const phase = beatPhase(masterPosition, masterBpm, masterAnchor);
  const low = Math.max(loop?.start ?? 0,segment?.start ?? 0), high = Math.min(loop?.end ?? duration,segment?.end ?? duration) - 1e-6;
  const first = Math.ceil((low - followerAnchor) / beat - phase - EPSILON);
  const last = Math.floor((high - followerAnchor) / beat - phase + EPSILON);
  if (first > last) throw new Error('Not enough audio left to align this beat.');
  const n = Math.max(first, Math.min(last, Math.round((followerPosition - followerAnchor) / beat - phase)));
  return { position: followerAnchor + (n + phase) * beat, rate: masterRate * beat / masterBeat, phase };
}

// Manual (flexible) grid. Each marker starts a tempo segment; the first one is seeded from the current grid.
const number=value=>Number(String(value).replace(',','.'));
const marker=(start,bpm,beat)=>({Inizio:String(Math.round(start*1e6)/1e6),Bpm:String(bpm),Metro:'4/4',Battito:String(beat)});
const segmentIndex=(markers,position)=>{let index=0;markers.forEach((m,i)=>{if(number(m.Inizio)<=position+EPSILON)index=i;});return index;};
export function addFlexMarker(track,position) {
  const grid=trackGrid(track,position);
  if(!Number.isFinite(grid.bpm)||grid.bpm<40||grid.bpm>300)throw new Error('Set a BPM between 40 and 300 before adding a tempo marker.');
  if(!Number.isFinite(position)||position<0||position>=track.duration)throw new Error('Place the playhead inside the track.');
  let markers=grid.dynamic?tempoMarkers(track).map(m=>({...m})):null;
  if(!markers){
    const beat=60/grid.bpm,first=((grid.anchor%beat)+beat)%beat,offset=Math.round((first-grid.anchor)/beat);
    markers=[marker(first,grid.bpm,((gridBeatInBar(track,grid.anchor)-1+offset)%4+4)%4+1)];
  }
  if(markers.some(m=>Math.abs(number(m.Inizio)-position)<.05))throw new Error('A tempo marker is already here.');
  markers.push(marker(position,grid.bpm,1));
  return markers.sort((a,b)=>number(a.Inizio)-number(b.Inizio));
}
// Changes the segment under `position`; its start stays between the neighbouring markers.
export function updateFlexMarker(track,position,{bpm,anchor,beat}={}) {
  const markers=track.flexGrid.map(m=>({...m})),i=segmentIndex(markers,position),current=markers[i];
  const low=i?number(markers[i-1].Inizio)+.05:0,high=i+1<markers.length?number(markers[i+1].Inizio)-.05:track.duration-.001;
  if(bpm!==undefined&&!(bpm>=40&&bpm<=300))throw new Error('BPM must be between 40 and 300.');
  markers[i]=marker(anchor===undefined?number(current.Inizio):Math.max(low,Math.min(high,anchor)),bpm??number(current.Bpm),beat??number(current.Battito));
  return markers;
}

// Automatic tempo markers for percussive material: onsets -> tracked beats -> constant-tempo segments.
const median=values=>{const s=[...values].sort((a,b)=>a-b);return s[s.length>>1];};
function onsetTimes(samples,sampleRate) {
  const hop=256,energy=[];
  for(let i=0;i+hop<=samples.length;i+=hop){let sum=0;for(let j=i;j<i+hop;j++)sum+=samples[j]*samples[j];energy.push(Math.sqrt(sum/hop));}
  const rise=energy.map((v,i)=>Math.max(0,v-(i?energy[i-1]:0)));
  let peak=0;for(const v of rise)if(v>peak)peak=v;
  if(!peak)return [];
  const times=[],gap=Math.ceil(.25*sampleRate/hop);
  for(let i=0;i<rise.length;i++){
    if(rise[i]<peak*.25)continue;
    let best=i;for(let j=i+1;j<Math.min(rise.length,i+gap);j++)if(rise[j]>rise[best])best=j;
    times.push(best*hop/sampleRate);i=best+gap-1;
  }
  return times;
}
export function detectTempoMarkers(samples,sampleRate) {
  const unreliable=()=>new Error('No steady beat was found. Add the tempo markers by hand.');
  const onsets=onsetTimes(samples,sampleRate);if(onsets.length<16)throw unreliable();
  const fold=v=>{while(v<60/180)v*=2;while(v>60/90)v/=2;return v;};
  let period=fold(median(onsets.slice(1,33).map((v,i)=>v-onsets[i])));
  const beats=[onsets[0]];let next=1,found=0,last=onsets[0];
  while(last+period<=onsets.at(-1)+period*.2){
    const expected=last+period;
    while(next<onsets.length&&onsets[next]<expected-period*.12)next++;
    let match=null;for(let j=next;j<onsets.length&&onsets[j]<=expected+period*.12;j++)if(match===null||Math.abs(onsets[j]-expected)<Math.abs(match-expected))match=onsets[j];
    if(match!==null){period+=(match-last-period)*.5;found++;}
    last=match??expected;beats.push(last);
  }
  if(beats.length<16||found/(beats.length-1)<.75)throw unreliable();
  const intervals=beats.slice(1).map((v,i)=>v-beats[i]),span=8;
  const change=intervals.map((_,i)=>{if(i<span||i+span>intervals.length)return 0;const a=(beats[i]-beats[i-span])/span,b=(beats[i+span]-beats[i])/span;return Math.abs(b-a)/a;});
  const cuts=[0];
  for(let i=span;i<=intervals.length-span;i++){
    if(change[i]<.015||i-cuts.at(-1)<span)continue;
    let best=i;for(let j=i+1;j<Math.min(change.length,i+span);j++)if(change[j]>change[best])best=j;
    cuts.push(best);i=best+span-1;
  }
  cuts.push(beats.length-1);
  return cuts.slice(0,-1).map((from,i)=>{
    const part=beats.slice(from,cuts[i+1]+1),n=part.length,mx=(n-1)/2,my=part.reduce((a,v)=>a+v,0)/n;
    let top=0,bottom=0;part.forEach((v,x)=>{top+=(x-mx)*(v-my);bottom+=(x-mx)**2;});
    const slope=top/bottom,bpm=Math.round(6000/slope)/100;
    return marker(Math.max(0,my-slope*mx),bpm,from%4+1);
  });
}

// Rough song structure from loudness per 8 bars. An estimate, not musical analysis.
export function estimatePhrases(samples,sampleRate,bpm,anchor=0){
  if(!samples?.length||!(sampleRate>0)||!(bpm>0))return [];
  const duration=samples.length/sampleRate,size=60/bpm*32;let start=((anchor%size)+size)%size;
  const edges=[0];for(let t=start||size;t<duration-1;t+=size)edges.push(t);edges.push(duration);
  // Loudness per block, plus the energy below ~150 Hz that shows whether the kick and bass are in.
  const smooth=1-Math.exp(-2*Math.PI*150/sampleRate),bass=[];let low=null;
  const levels=edges.slice(0,-1).map((from,i)=>{
    let sum=0,deep=0,count=0;
    for(let n=Math.floor(from*sampleRate),end=Math.floor(edges[i+1]*sampleRate);n<end;n++){
      low=low===null?samples[n]:low+smooth*(samples[n]-low);sum+=samples[n]*samples[n];deep+=low*low;count++;
    }
    bass.push(Math.sqrt(deep/Math.max(1,count)));
    return Math.sqrt(sum/Math.max(1,count));
  });
  const top=Math.max(...levels)||1,deepest=Math.max(...bass)||1;
  const names=levels.map((level,i)=>{
    const loud=level/top;
    if(i===0&&loud<.75)return 'intro';
    if(i===levels.length-1&&loud<.75)return 'outro';
    const kick=bass[i]/deepest,nextDrop=(levels[i+1]??0)/top>=.8&&(bass[i+1]??0)/deepest>=.6;
    if(loud>=.8&&kick>=.6)return 'drop';
    if(nextDrop)return 'build';
    if(loud<.5||kick<.35)return 'break';
    return 'verse';
  });
  const out=[];
  names.forEach((name,i)=>{const last=out.at(-1);if(last?.name===name)last.end=edges[i+1];else out.push({name,start:edges[i],end:edges[i+1]});});
  return out;
}

// Where the separated vocal stem is actually singing: [{start,end}] in seconds.
export function estimateVocals(samples,sampleRate){
  if(!samples?.length||!(sampleRate>0))return [];
  const size=Math.max(1,Math.round(sampleRate*.25)),levels=[];
  for(let from=0;from<samples.length;from+=size){
    let sum=0,count=0;for(let n=from,end=Math.min(samples.length,from+size);n<end;n+=4){sum+=samples[n]*samples[n];count++;}
    levels.push(Math.sqrt(sum/Math.max(1,count)));
  }
  let peak=0;for(const level of levels)if(level>peak)peak=level;
  const gate=Math.max(.01,peak*.15),regions=[];
  levels.forEach((level,i)=>{
    if(level<gate)return;
    const start=i*size/sampleRate,end=Math.min(samples.length,(i+1)*size)/sampleRate,last=regions.at(-1);
    if(last&&start-last.end<1)last.end=end;else regions.push({start,end});
  });
  return regions.filter(r=>r.end-r.start>=.75);
}

// The first grid beat at or after a track position, and whether it starts a bar.
export function nextBeat(track,position){
  const grid=trackGrid(track,position),beat=60/grid.bpm,count=Math.ceil((position-grid.anchor)/beat-1e-6);
  const inBar=(((count+gridBeatInBar(track,position)-1)%4)+4)%4;
  return {position:grid.anchor+count*beat,downbeat:inBar===0};
}

// Per-track undo for grid edits. It watches the fields, so every editor (BPM box, TAP, ×2, AUTO GRID, XML restore) is covered.
const GRID_FIELDS=['bpm','gridAnchor','gridBeat','gridOverride','flexGrid'];
export class GridHistory{
  constructor(limit=20){this.limit=limit;this.seen=new Map();this.stacks=new Map();}
  snapshot(track){return {...Object.fromEntries(GRID_FIELDS.map(key=>[key,track[key]])),estimated:track.estimated};}
  observe(track){
    const last=this.seen.get(track.id);
    if(last&&GRID_FIELDS.every(key=>last[key]===track[key]))return;
    if(last){const stack=this.stacks.get(track.id)||[];stack.push(last);if(stack.length>this.limit)stack.shift();this.stacks.set(track.id,stack);}
    this.seen.set(track.id,this.snapshot(track));
  }
  depth(track){return this.stacks.get(track.id)?.length||0;}
  undo(track){
    this.observe(track);const previous=this.stacks.get(track.id)?.pop();
    if(!previous)return false;
    Object.assign(track,previous);this.seen.set(track.id,previous);return true;
  }
}
