// Only adopt an unambiguous, valid source loop when the slot has no local cue.
export function sourceHotLoops(marks,duration){
  const loops=Array(8).fill(null);
  if(!Array.isArray(marks)||!Number.isFinite(duration)||duration<=0)return loops;
  for(let slot=0;slot<8;slot++){
    const candidates=marks.filter(mark=>typeof mark?.Num==='string'&&mark.Num.trim()!==''&&Number(mark.Num)===slot);
    if(candidates.length!==1||candidates[0].Type!=='4'||candidates[0].Num!==String(slot))continue;
    const {Start,End}=candidates[0];
    if(typeof Start!=='string'||typeof End!=='string'||!Start.trim()||!End.trim())continue;
    const start=Number(Start.replace(',','.')),end=Number(End.replace(',','.'));
    if(Number.isFinite(start)&&Number.isFinite(end)&&start>=0&&end>start&&end<=duration)loops[slot]={start,end};
  }
  return loops;
}
export function migrateLegacyHotLoops(track){
  if(Array.isArray(track.hotLoops)||Array.isArray(track.managedHotLoops))return false;
  const source=sourceHotLoops(track.rekordbox?.marks,track.duration);
  track.hotLoops=Array(8).fill(null);track.managedHotLoops=Array(8).fill(false);
  let changed=false;
  for(let i=0;i<8;i++)if(source[i]&&track.cues[i]==null){track.hotLoops[i]=source[i];track.managedHotLoops[i]=true;track.cues[i]=source[i].start;changed=true;}
  return changed;
}
export function recallHotCue(deck,track,slot){
  const point=track.cues?.[slot],loop=track.hotLoops?.[slot];
  if(!deck.buffer||!Number.isFinite(point)||point<0||point>=deck.buffer.duration-.001)throw new Error('Hot cue is outside the loaded audio.');
  if(loop){
    if(loop.start!==point||!deck.setLoopRegion(loop,{restart:true}))throw new Error('Hot loop is outside the loaded audio.');
  }else deck.seek(point);
  if(!deck.playing)deck.play();
  return !!loop;
}
