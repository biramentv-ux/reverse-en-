// Memory marks retain their original XML attributes for lossless export.
const pendingTracks=new WeakSet();
export function memoryMarks(track) {
  const number=value=>value==null||String(value).trim()===''?NaN:Number(String(value).replace(',','.'));
  return (track.rekordbox?.marks||[]).flatMap((mark,index)=>{
    const start=number(mark.Start),end=number(mark.End);
    if(String(mark.Num)!=='-1'||!['0','4'].includes(mark.Type)||!Number.isFinite(start)||start<0||start>=track.duration)return [];
    if(mark.Type==='4'&&(!Number.isFinite(end)||end<=start||end>track.duration))return [];
    return [{index,name:mark.Name||'',start,end:mark.Type==='4'?end:null}];
  }).sort((a,b)=>a.start-b.start);
}
export function adjacentMemoryMark(track,position,direction) {
  if(!Number.isFinite(position)||![-1,1].includes(direction))throw new Error('Invalid memory navigation.');
  const points=memoryMarks(track),tolerance=.001;
  return direction===1?points.find(point=>point.start>position+tolerance)||null:[...points].reverse().find(point=>point.start<position-tolerance)||null;
}

export function recallMemory(deck,mark) {
  if(!deck.buffer||!Number.isFinite(mark.start)||mark.start<0||mark.start>=deck.buffer.duration||
    mark.end!==null&&(!Number.isFinite(mark.end)||mark.end-mark.start<1/deck.ctx.sampleRate||mark.end>deck.buffer.duration))throw new Error('Memory point is outside the loaded audio.');
  deck.pause();
  deck.loop=null;
  deck.seek(mark.start);
  if(mark.end!==null)deck.setLoopRegion({start:mark.start,end:mark.end},{restart:true});
  deck.recordState(deck.ctx.currentTime,mark.start,false);
}

export function writeMemory(track,{index=null,start,end=null,name=''}) {
  if(!Number.isFinite(start)||start<0||start>=track.duration||end!==null&&(!Number.isFinite(end)||end<=start||end>track.duration))throw new Error('Memory point is outside the track.');
  if(typeof name!=='string'||name.length>256)throw new Error('Memory name must be at most 256 characters.');
  const marks=track.rekordbox?.marks||[];
  if(index!==null&&(!Number.isInteger(index)||!marks[index]||String(marks[index].Num)!=='-1'))throw new Error('Memory point no longer exists.');
  if(index===null&&marks.filter(m=>String(m.Num)==='-1').length>=10)throw new Error('A track can hold up to 10 memory cues and loops.');
  const mark={...(index===null?{}:marks[index]),Num:'-1',Type:end===null?'0':'4',Start:String(start),Name:name};
  if(end===null)delete mark.End;else mark.End=String(end);
  const updated=[...marks];if(index===null)updated.push(mark);else updated[index]=mark;
  track.rekordbox={...track.rekordbox,marks:updated};
}

export function deleteMemory(track,index) {
  const marks=track.rekordbox?.marks||[];
  if(!Number.isInteger(index)||!marks[index]||String(marks[index].Num)!=='-1')throw new Error('Memory point no longer exists.');
  track.rekordbox={...track.rekordbox,marks:marks.filter((_,i)=>i!==index)};
}

export function renderMemory(root,track,deck,onRecall=()=>{},onChange=async()=>{},onError=()=>{}) {
  root.replaceChildren();
  const save=document.createElement('button');save.type='button';save.textContent='SAVE MEMORY';save.title='Save current position or current loop (10 per track)';
  const change=fn=>async()=>{
    if(pendingTracks.has(track)){onError(new Error('A memory change is still saving.'));return;}
    pendingTracks.add(track);
    try{fn();await onChange();}catch(error){onError(error);}finally{pendingTracks.delete(track);}
  };
  save.onclick=change(()=>writeMemory(track,{start:deck.loop?.start??deck.position(),end:deck.loop?.end??null}));root.append(save);
  const points=memoryMarks(track);
  for(const mark of points){
    const row=document.createElement('div');row.className='memory-row';
    const button=document.createElement('button');
    button.type='button';
    button.textContent=`${mark.end===null?'CUE':'LOOP'} ${mark.start.toFixed(3)}s${mark.name?' · '+mark.name:''}`;
    button.title='Recall and pause; press Play to start';
    button.onclick=()=>{try{recallMemory(deck,mark);onRecall();}catch(error){onError(error);}};
    const name=document.createElement('input');name.value=mark.name;name.maxLength=256;name.setAttribute('aria-label','Memory name');
    const start=document.createElement('input');start.type='number';start.step='.001';start.value=String(mark.start);start.setAttribute('aria-label','Memory start seconds');
    const end=document.createElement('input');end.type='number';end.step='.001';end.value=mark.end===null?'':String(mark.end);end.placeholder='Cue (no end)';end.setAttribute('aria-label','Memory loop end seconds');
    const update=document.createElement('button');update.type='button';update.textContent='UPDATE';
    update.onclick=change(()=>{if(!start.value.trim())throw new Error('Enter a memory start time.');writeMemory(track,{index:mark.index,start:Number(start.value),end:end.value.trim()===''?null:Number(end.value),name:name.value});});
    const remove=document.createElement('button');remove.type='button';remove.textContent='REMOVE';remove.onclick=change(()=>deleteMemory(track,mark.index));
    row.append(button,name,start,end,update,remove);root.append(row);
  }
  if(!points.length){const empty=document.createElement('p');empty.textContent='No saved memory points.';root.append(empty);}
}

// Copies memory cues into free Hot Cue slots; occupied slots and existing points are left alone.
export function memoryToHotCues(track){
  const cues=[...(track.cues||Array(16).fill(null))];let added=0;
  for(const mark of memoryMarks(track)){
    const slot=cues.findIndex(cue=>cue==null);
    if(slot<0)break;
    if(cues.some(cue=>cue!=null&&Math.abs(cue-mark.start)<.005))continue;
    cues[slot]=mark.start;added++;
  }
  track.cues=cues;return added;
}
