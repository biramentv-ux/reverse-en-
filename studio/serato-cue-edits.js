// VECTOR Cue Edit Automation. Independently designed from the *documented*
// performance workflow of Serato Flip. Does not import/export Serato Flip tags.
export const VECTOR_FLIPS_KEY='vector-cue-edits-v1';
const MAX_TRACKS=200,MAX_FLIPS=6,MAX_EVENTS=128,MAX_SECONDS=600;
function validId(value){
  return typeof value==='string'&&value.length>=1&&value.length<=200&&
    !/[\u0000-\u001f\u007f]/u.test(value);
}
const finite=(number,min,max)=>typeof number==='number'&&Number.isFinite(number)&&number>=min&&number<=max;
export function validateCueEdit(edit){
  if(!edit||!validId(edit.id)||!validId(edit.name)||edit.name.length>80||
    !finite(edit.length,.1,MAX_SECONDS)||typeof edit.loop!=='boolean'||
    !Array.isArray(edit.events)||edit.events.length<1||edit.events.length>MAX_EVENTS)
    throw Error('Invalid VECTOR Cue Edit');
  let last=-1;
  const events=edit.events.map(event=>{
    if(!event||!finite(event.at,0,MAX_SECONDS)||!finite(event.target,0,36000)||
      event.at<last||event.at>edit.length)throw Error('Invalid Cue Edit timeline');
    last=event.at;
    const loop=event.loop??null;
    if(loop!==null&&(!finite(loop.start,0,36000)||!finite(loop.end,0,36000)||
      loop.end-loop.start<.001))throw Error('Invalid Cue Edit Hot Loop region');
    return {at:event.at,target:event.target,
      loop:loop?{start:loop.start,end:loop.end}:null};
  });
  if(events[0].at!==0)throw Error('Cue Edit must start with a cue event at time zero');
  return {id:edit.id,name:edit.name,length:edit.length,loop:edit.loop,events};
}
export function validateCueEditCollection(value){
  if(!value||value.version!==1||!Array.isArray(value.tracks)||value.tracks.length>MAX_TRACKS)
    throw Error('Invalid Cue Edit collection');
  const tracks=value.tracks.map(item=>{
    if(!item||!validId(item.trackId)||!Array.isArray(item.edits)||item.edits.length>MAX_FLIPS)
      throw Error('Invalid Cue Edit track');
    const edits=item.edits.map(validateCueEdit);
    if(new Set(edits.map(x=>x.id)).size!==edits.length)
      throw Error('Duplicate Cue Edit IDs');
    return {trackId:item.trackId,edits};
  });
  if(new Set(tracks.map(x=>x.trackId)).size!==tracks.length)
    throw Error('Duplicate Cue Edit track IDs');
  return {version:1,tracks};
}
export function readCueEdits(storage){
  try{
    const raw=storage?.getItem(VECTOR_FLIPS_KEY);
    if(raw&&raw.length<=300000)return validateCueEditCollection(JSON.parse(raw));
  }catch{}
  return {version:1,tracks:[]};
}
export class CueEditStore{
  constructor(storage){this.storage=storage||null;this.value=readCueEdits(this.storage);}
  list(trackId){
    if(!validId(trackId))throw Error('Invalid Cue Edit track');
    return (this.value.tracks.find(t=>t.trackId===trackId)?.edits||[])
      .map(item=>({...item,events:item.events.map(e=>({...e}))}));
  }
  save(trackId,input){
    if(!validId(trackId))throw Error('Invalid Cue Edit track');
    const edit=validateCueEdit(input),next=validateCueEditCollection(this.value);
    let group=next.tracks.find(t=>t.trackId===trackId);
    if(!group){
      if(next.tracks.length>=MAX_TRACKS)throw Error('Cue Edit library limit reached');
      group={trackId,edits:[]};next.tracks.push(group);
    }
    const idx=group.edits.findIndex(x=>x.id===edit.id);
    if(idx<0){if(group.edits.length>=MAX_FLIPS)throw Error('Maximum six Cue Edits per track');group.edits.push(edit);}
    else group.edits[idx]=edit;
    this.commit(next);
    return edit;
  }
  delete(trackId,id){
    const next=validateCueEditCollection(this.value),group=next.tracks.find(t=>t.trackId===trackId);
    if(!group)return false;
    const before=group.edits.length;
    group.edits=group.edits.filter(x=>x.id!==id);
    if(group.edits.length===before)return false;
    if(!group.edits.length)next.tracks=next.tracks.filter(t=>t!==group);
    this.commit(next);return true;
  }
  commit(value){
    const next=validateCueEditCollection(value),json=JSON.stringify(next);
    if(json.length>300000)throw Error('Cue Edit storage limit reached');
    if(this.storage)this.storage.setItem(VECTOR_FLIPS_KEY,json);
    this.value=next;
  }
  exportJson(){return JSON.stringify(this.value,null,2);}
  importJson(json){
    if(typeof json!=='string'||json.length>300000)throw Error('Cue Edit JSON too large');
    this.commit(JSON.parse(json));
    return this.value.tracks.length;
  }
}
export function snapCueEditLength(seconds,bpm){
  if(!finite(seconds,0,MAX_SECONDS)||!finite(bpm,40,300))
    throw RangeError('Invalid Cue Edit beat snap');
  const beat=60/bpm;
  return Math.min(MAX_SECONDS,Math.max(beat,Math.ceil((seconds-.000001)/beat)*beat));
}
export class CueEditAutomation{
  constructor({getDeck,getTrack,store=new CueEditStore()}){
    if(typeof getDeck!=='function'||typeof getTrack!=='function')
      throw Error('Cue Edit requires a live track deck');
    this.getDeck=getDeck;this.getTrack=getTrack;this.store=store;
    this.recording=null;this.draft=null;this.playback=null;
  }
  arm(){
    const deck=this.getDeck(),track=this.getTrack();
    if(!track?.id||!deck?.buffer||!deck.playing)
      throw Error('Load and play a track before arming Cue Edit recording');
    this.playback=null;this.recording={trackId:track.id,startAt:null,events:[]};
    this.draft=null;return true;
  }
  captureCue(target,loop=null){
    const rec=this.recording,deck=this.getDeck(),track=this.getTrack();
    if(!rec||track?.id!==rec.trackId||!deck?.playing)return false;
    if(!finite(target,0,deck.buffer.duration-.005))return false;
    if(loop&&(!finite(loop.start,0,deck.buffer.duration)||
      !finite(loop.end,0,deck.buffer.duration)||loop.end-loop.start<.001))
      throw Error('Cue Edit cannot capture an invalid Hot Loop');
    if(rec.events.length>=MAX_EVENTS)throw Error('Cue Edit is limited to 128 actions');
    const at=rec.startAt===null?0:Math.max(0,deck.ctx.currentTime-rec.startAt);
    if(at>MAX_SECONDS)throw Error('Cue Edit recording exceeds 10 minutes');
    if(rec.startAt===null)rec.startAt=deck.ctx.currentTime;
    rec.events.push({at,target,loop:loop?{start:loop.start,end:loop.end}:null});
    return true;
  }
  stopRecord({snap=false}={}){
    if(!this.recording)return null;
    const rec=this.recording;this.recording=null;
    if(rec.events.length===0){this.draft=null;return null;}
    const now=this.getDeck().ctx.currentTime;
    const raw=Math.min(MAX_SECONDS,Math.max(.1,now-rec.startAt+.05,
      rec.events.at(-1).at+.1));
    const bpm=this.getTrack()?.bpm;
    const length=snap&&Number.isFinite(bpm)&&bpm>=40&&bpm<=300?
      Math.max(snapCueEditLength(raw,bpm),rec.events.at(-1).at+.1):raw;
    this.draft={trackId:rec.trackId,length,events:rec.events.map(e=>({...e}))};
    return {...this.draft,events:this.draft.events.map(x=>({...x}))};
  }
  save({id,name='Cue Edit',loop=false}={}){
    if(!this.draft)throw Error('Record and stop at least one cue action first');
    const {trackId,length,events}=this.draft;
    const value=this.store.save(trackId,{id,name,length,loop,events});
    this.draft=null;return value;
  }
  applyCue(deck,event){
    if(event.loop){
      if(event.loop.end>deck.buffer.duration||
         !deck.setLoopRegion(event.loop,{restart:true}))
        throw Error('Recorded Hot Loop no longer fits the loaded track');
      if(Math.abs(event.target-event.loop.start)>.001)deck.seek(event.target);
    }else{
      // A plain cue recorded without a loop should not inherit an unrelated
      // loop that happened to be active when the automation started.
      if(deck.loop)deck.setLoopRegion(null);
      deck.seek(event.target);
    }
  }
  start(id){
    const track=this.getTrack(),deck=this.getDeck();
    if(!track?.id||!deck?.buffer)throw Error('Load the source track before starting Cue Edit');
    const edit=this.store.list(track.id).find(e=>e.id===id);
    if(!edit)throw Error('Saved Cue Edit not found for this track');
    if(edit.events.some(x=>x.target>=deck.buffer.duration-.005||x.loop?.end>deck.buffer.duration))
      throw Error('Cue Edit contains a position outside the loaded audio');
    this.recording=null;this.playback=null;
    const now=deck.ctx.currentTime;
    this.applyCue(deck,edit.events[0]);
    if(!deck.playing)deck.play();
    this.playback={trackId:track.id,edit,startedAt:now,next:1};
    return edit;
  }
  stop(){this.playback=null;return true;}
  reset(){this.recording=null;this.draft=null;this.playback=null;}
  tick(){
    const playing=this.playback;if(!playing)return false;
    const deck=this.getDeck(),track=this.getTrack();
    if(!deck?.buffer||track?.id!==playing.trackId||!deck.playing){
      this.stop();return false;
    }
    const now=deck.ctx.currentTime;
    let elapsed=Math.max(0,now-playing.startedAt);
    if(elapsed>=playing.edit.length){
      if(!playing.edit.loop){this.stop();return false;}
      // Skip missed periods rather than seeking repeatedly after a tab resumes.
      const cycles=Math.floor(elapsed/playing.edit.length);
      playing.startedAt+=cycles*playing.edit.length;
      playing.next=0;
      elapsed=now-playing.startedAt;
    }
    let actions=0;
    while(playing.next<playing.edit.events.length&&
      playing.edit.events[playing.next].at<=elapsed+.001&&actions<MAX_EVENTS){
      const cue=playing.edit.events[playing.next++];
      this.applyCue(deck,cue);
      actions++;
    }
    return actions>0;
  }
}
