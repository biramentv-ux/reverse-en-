// VECTOR DJ: opt-in crash recovery. Never stores audio, URLs, device IDs, or autoplay state.
export const SESSION_KEY = 'vector-dj-session-v1';
const RANGE = (value, lo, hi) => typeof value === 'number' && Number.isFinite(value) && value >= lo && value <= hi;
const LEVEL = value => RANGE(value, 0, 1);
const CONTROLS = ['high','mid','low','filter','volume','fxEcho','fxRoom'];

export function validateSession(data) {
  if (!data || data.version !== 1 || !RANGE(data.savedAt, 1, 9999999999999) ||
      !Array.isArray(data.decks) || data.decks.length !== 4 || !data.mixer) return null;
  const mixer = data.mixer;
  if (![mixer.master,mixer.crossfade,mixer.cueLevel,mixer.cueMix].every(LEVEL) ||
      !Array.isArray(mixer.assignments) || mixer.assignments.length !== 4 ||
      !mixer.assignments.every(a => ['left','right','thru'].includes(a)) ||
      !['a','b','c','d'].includes(mixer.syncLeader)) return null;
  const decks=[];
  for (let i=0;i<4;i++) {
    const raw=data.decks[i];
    if (raw === null) { decks.push(null); continue; }
    if (!raw || typeof raw.trackId !== 'string' || !raw.trackId || raw.trackId.length>256 ||
        !RANGE(raw.position,0,86400) || !RANGE(raw.rate,raw.keyLocked===true?.84:.5,raw.keyLocked===true?1.16:1.5) ||
        typeof raw.keyLocked !== 'boolean' || typeof raw.cueEnabled !== 'boolean' ||
        !raw.controls || !CONTROLS.every(name => LEVEL(raw.controls[name]) ||
          (['high','mid','low'].includes(name) && RANGE(raw.controls[name],-40,40)) ||
          (name==='filter' && RANGE(raw.controls[name],0,100)))) return null;
    const c={};for(const name of CONTROLS)c[name]=raw.controls[name];
    let loop=null;
    if (raw.loop !== null && raw.loop !== undefined) {
      if (!raw.loop || !RANGE(raw.loop.start,0,86400) || !RANGE(raw.loop.end,0,86400) || raw.loop.end<=raw.loop.start) return null;
      loop={start:raw.loop.start,end:raw.loop.end};
    }
    decks.push({trackId:raw.trackId,position:raw.position,rate:raw.rate,keyLocked:raw.keyLocked,cueEnabled:raw.cueEnabled,controls:c,loop});
  }
  if (!decks.some(Boolean)) return null;
  return {version:1,savedAt:data.savedAt,decks,mixer:{master:mixer.master,crossfade:mixer.crossfade,cueLevel:mixer.cueLevel,cueMix:mixer.cueMix,assignments:[...mixer.assignments],syncLeader:mixer.syncLeader}};
}

// Retains a prior valid snapshot so a partially-written or corrupt save does not
// destroy the only recovery point. All persistence failures are non-fatal.
export class SessionRecovery {
  constructor(storage,{key=SESSION_KEY,now=()=>Date.now()}={}) {this.storage=storage;this.key=key;this.now=now;}
  read() {
    // The primary key is written last. Wall-clock time can move backward
    // (manual changes, NTP), so timestamps cannot establish write order.
    // Only fall back to the backup if the primary is missing or invalid.
    for(const key of [this.key,this.key+':backup']) {
      try{const raw=this.storage?.getItem(key);if(!raw)continue;const parsed=validateSession(JSON.parse(raw));if(parsed)return parsed;}catch{}
    }
    return null;
  }
  save(data) {
    const safe=validateSession({...data,version:1,savedAt:this.now()});
    if (!safe || !this.storage) return false;
    try {
      const previous=this.read();
      if(previous) this.storage.setItem(this.key+':backup',JSON.stringify(previous));
      this.storage.setItem(this.key,JSON.stringify(safe));
      return true;
    } catch {return false;}
  }
  clear() {
    try{this.storage.removeItem(this.key);this.storage.removeItem(this.key+':backup');return true;}catch{return false;}
  }
}

function readControl(root,name,defaultValue) {
  const value=Number(root?.querySelector(`.${name}`)?.value);
  return Number.isFinite(value) ? value : defaultValue;
}
// Capture current transport values, not mutable references to engine internals.
export function captureSession(decks,engine,root=document) {
  // A pending decode is not an empty deck. Keep the last complete recovery
  // point until every load settles (including pagehide during a decode).
  if(!engine.ctx || decks.some(entry=>entry.loading)) return null;
  const saved=decks.map((entry,index)=>{
    if(!entry.track || entry.loading)return null;
    const audio=engine.decks[index],panel=entry.root;
    if(!audio?.buffer)return null;
    const controls={};
    controls.high=Number(root.querySelector(`#high-${entry.id}`)?.value ?? 0);
    controls.mid=Number(root.querySelector(`#mid-${entry.id}`)?.value ?? 0);
    controls.low=Number(root.querySelector(`#low-${entry.id}`)?.value ?? 0);
    controls.filter=Number(root.querySelector(`#filter-${entry.id}`)?.value ?? 100);
    controls.volume=Number(root.querySelector(`#volume-${entry.id}`)?.value ?? .8);
    controls.fxEcho=readControl(panel,'fx-echo',0);
    controls.fxRoom=readControl(panel,'fx-room',0);
    return {trackId:entry.track.id,position:Math.max(0,Math.min(audio.buffer.duration,audio.position())),rate:audio.rateAtTime(engine.ctx.currentTime),keyLocked:!!audio.keyLocked,cueEnabled:!!audio.cueEnabled,loop:audio.loop?{...audio.loop}:null,controls};
  });
  return {decks:saved,mixer:{master:engine.masterLevel,crossfade:engine.fade,cueLevel:engine.cueLevel,cueMix:engine.cueMix,assignments:[...engine.assignments],syncLeader:root.querySelector('#sync-master')?.value||'a'}};
}
