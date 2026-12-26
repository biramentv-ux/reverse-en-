// Original local-first Smart Playlists rule engine.
// Explicit allowlisted fields/operators; no eval, user scripts, regex or network.
export const SMART_STORAGE_KEY='vector-dj.smart-playlists.v1';
export const SMART_FIELDS=Object.freeze(['title','artist','genre','album','label','comments','musicalKey','bpm','duration','rating','year','favorite','hasAudio']);
export const SMART_OPERATORS=Object.freeze(['contains','equals','notEquals','gte','lte','between','isTrue','isFalse']);
const NUMBERS=new Set(['bpm','duration','rating','year']);
const FLAGS=new Set(['favorite','hasAudio']);
const LIMIT=20,CLAUSES=8;
const own=(x,y)=>Object.prototype.hasOwnProperty.call(x,y);
export function validateSmartRule(value){
  if(!value||!SMART_FIELDS.includes(value.field)||!SMART_OPERATORS.includes(value.op))
    throw Error('Unsupported smart playlist rule');
  const numeric=NUMBERS.has(value.field),flag=FLAGS.has(value.field);
  const allowed=flag?['isTrue','isFalse']:numeric?['equals','notEquals','gte','lte','between']:['contains','equals','notEquals'];
  if(!allowed.includes(value.op))throw Error('Rule operator is not valid for the selected field');
  if(flag)return {field:value.field,op:value.op,value:''};
  if(numeric){
    const text=String(value.value??'').trim();
    if(!text||text.length>40)throw Error('Smart numeric rule needs a short number');
    const pieces=(value.op==='between'?text.split(':'):[text]).map(piece=>piece.trim());
    if(pieces.length!==(value.op==='between'?2:1))throw Error('Between needs start:end');
    if(pieces.some(piece=>!piece))throw Error('Invalid numeric smart playlist filter');
    const nums=pieces.map(Number);
    if(nums.some(n=>!Number.isFinite(n)||n<0||n>100000)||nums.length===2&&nums[0]>nums[1])
      throw Error('Invalid numeric smart playlist filter');
    return {field:value.field,op:value.op,value:pieces.join(':')};
  }
  if(typeof value.value!=='string'||value.value.trim().length<1||value.value.length>160||
     /[\u0000-\u001f\u007f]/u.test(value.value))
    throw Error('Smart playlist text must be 1–160 printable characters');
  return {field:value.field,op:value.op,value:value.value.trim()};
}
export function validateSmartPlaylist(value){
  if(!value||typeof value!=='object'||typeof value.name!=='string'||value.name.trim().length<1||
    value.name.length>80||/[\u0000-\u001f\u007f]/u.test(value.name)||
    typeof value.id!=='string'||!/^[a-zA-Z0-9_-]{4,90}$/.test(value.id)||
    !['all','any'].includes(value.match)||!Array.isArray(value.rules)||
    value.rules.length<1||value.rules.length>CLAUSES)
    throw Error('Invalid Smart Playlist');
  return {id:value.id,name:value.name.trim(),match:value.match,
    rules:value.rules.map(validateSmartRule)};
}
export function validateSmartCollection(value){
  if(!value||value.version!==1||!Array.isArray(value.playlists)||value.playlists.length>LIMIT)
    throw Error('Invalid Smart Playlist collection');
  const playlists=value.playlists.map(validateSmartPlaylist);
  if(new Set(playlists.map(p=>p.id)).size!==playlists.length)throw Error('Duplicate playlist IDs');
  return {version:1,playlists};
}
export function readSmartCollection(storage){
  try{const raw=storage?.getItem(SMART_STORAGE_KEY);if(raw)return validateSmartCollection(JSON.parse(raw));}
  catch{}
  return {version:1,playlists:[]};
}
export function matchSmartRule(track,rule){
  const r=validateSmartRule(rule);
  const raw=r.field==='hasAudio'?!!(track?.blob||track?.seed):
    r.field==='musicalKey'?(typeof track?.musicalKey==='string'?track.musicalKey:
      String(track?.rekordbox?.attributes?.Tonality||'')):track?.[r.field];
  if(FLAGS.has(r.field))return r.op==='isTrue'?!!raw:!raw;
  if(NUMBERS.has(r.field)){
    // Unknown tags must not become zero through JavaScript coercion.
    // Real numeric metadata and imported non-blank numeric strings are valid.
    if(typeof raw!=='number'&&(typeof raw!=='string'||!raw.trim()))return false;
    const num=Number(raw);
    if(!Number.isFinite(num))return false;
    const [a,b]=r.value.split(':').map(Number);
    if(r.op==='equals')return num===a;
    if(r.op==='notEquals')return num!==a;
    if(r.op==='gte')return num>=a;
    if(r.op==='lte')return num<=a;
    return num>=a&&num<=b;
  }
  const input=String(raw??'').toLocaleLowerCase();
  const target=r.value.toLocaleLowerCase();
  if(r.op==='contains')return input.includes(target);
  if(r.op==='equals')return input===target;
  return input!==target;
}
export function matchSmartPlaylist(track,playlist){
  const p=validateSmartPlaylist(playlist);
  return p.match==='all'?p.rules.every(rule=>matchSmartRule(track,rule)):
    p.rules.some(rule=>matchSmartRule(track,rule));
}
export function smartPlaylistTracks(tracks,playlist){
  if(!Array.isArray(tracks))throw TypeError('Tracks must be an array');
  const p=validateSmartPlaylist(playlist);
  return tracks.filter(track=>matchSmartPlaylist(track,p));
}
export class SmartPlaylistStore{
  constructor(storage){
    this.storage=storage||null;
    this.value=readSmartCollection(this.storage);
  }
  all(){return this.value.playlists.map(p=>({...p,rules:p.rules.map(rule=>({...rule}))}));}
  get(id){return this.all().find(p=>p.id===id)||null;}
  write(next){
    const safe=validateSmartCollection({version:1,playlists:next});
    // Commit memory only after persistence, rather than silently claiming durable save.
    if(this.storage){
      this.storage.setItem(SMART_STORAGE_KEY,JSON.stringify(safe));
    }
    this.value=safe;
    return this.all();
  }
  upsert(playlist){
    const p=validateSmartPlaylist(playlist);
    const others=this.all().filter(item=>item.id!==p.id);
    return this.write([...others,p]);
  }
  delete(id){
    const before=this.value.playlists.length;
    this.write(this.all().filter(p=>p.id!==id));
    return this.value.playlists.length<before;
  }
  importJson(json){
    if(typeof json!=='string'||json.length>64000)throw Error('Smart Playlist JSON is too large');
    const parsed=validateSmartCollection(JSON.parse(json));
    return this.write(parsed.playlists);
  }
  exportJson(){return JSON.stringify(this.value,null,2);}
}
