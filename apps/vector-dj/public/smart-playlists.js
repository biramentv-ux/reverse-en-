// Original local-first Smart Playlists rule engine.
// Explicit allowlisted fields/operators; no eval, user scripts, regex or network.
export const SMART_STORAGE_KEY='vector-dj.smart-playlists.v1';
export const SMART_FIELDS=Object.freeze(['title','artist','genre','album','label','comments','musicalKey','bpm','duration','rating','year','favorite','hasAudio','tags','color','dateAdded','playCount']);
export const SMART_OPERATORS=Object.freeze(['contains','equals','notEquals','gte','lte','between','isTrue','isFalse','lastDays']);
const NUMBERS=new Set(['bpm','duration','rating','year','playCount']);
const DATE=/^\d{4}-\d{2}-\d{2}$/;
// Date-only metadata uses the local calendar (not a UTC timestamp).
function isCalendarDate(value){
  if(typeof value!=='string'||value.length!==10||!DATE.test(value))return false;
  const [year,month,day]=value.split('-').map(Number);
  const leap=year%4===0&&(year%100!==0||year%400===0);
  const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
  return year>=1&&month>=1&&month<=12&&day>=1&&day<=days[month-1];
}
export function today(now=new Date()){return [String(now.getFullYear()).padStart(4,'0'),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');}
const validPlayCount=value=>Number.isSafeInteger(value)&&value>=0;
// Preserve valid local counts first; malformed XML attributes are unknown (zero).
export function playCountOf(track){
  if(validPlayCount(track?.playCount))return track.playCount;
  const raw=track?.rekordbox?.attributes?.PlayCount;
  const count=typeof raw==='string'&&/^\d+$/.test(raw.trim())?Number(raw):raw;
  return validPlayCount(count)?count:0;
}
export function nextPlayCount(track){return Math.min(Number.MAX_SAFE_INTEGER,playCountOf(track)+1);}
export function operatorsFor(field){
  if(FLAGS.has(field))return ['isTrue','isFalse'];
  if(NUMBERS.has(field))return ['equals','notEquals','gte','lte','between'];
  if(field==='dateAdded')return ['gte','lte','between','lastDays'];
  return ['contains','equals','notEquals'];
}
const FLAGS=new Set(['favorite','hasAudio']);
const LIMIT=20,CLAUSES=8;
const own=(x,y)=>Object.prototype.hasOwnProperty.call(x,y);
export function validateSmartRule(value){
  if(!value||!SMART_FIELDS.includes(value.field)||!SMART_OPERATORS.includes(value.op))
    throw Error('Unsupported smart playlist rule');
  const numeric=NUMBERS.has(value.field),flag=FLAGS.has(value.field);
  const allowed=operatorsFor(value.field);
  if(!allowed.includes(value.op))throw Error('Rule operator is not valid for the selected field');
  if(flag)return {field:value.field,op:value.op,value:''};
  if(value.field==='dateAdded'){
    const text=String(value.value??'').trim();
    if(value.op==='lastDays'){if(!/^\d{1,4}$/.test(text)||Number(text)<1)throw Error('Last days needs a number from 1 to 9999');return {field:value.field,op:value.op,value:text};}
    const dates=(value.op==='between'?text.split(':'):[text]).map(piece=>piece.trim());
    if(dates.length!==(value.op==='between'?2:1)||dates.some(d=>!isCalendarDate(d))||dates.length===2&&dates[0]>dates[1])throw Error('Dates are YYYY-MM-DD, between is start:end');
    return {field:value.field,op:value.op,value:dates.join(':')};
  }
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
const RECOVERY_MESSAGE='Smart Playlist recovery required. Original saved data is unchanged; editing, import, and normal export are blocked.';
function decodeSmartCollection(raw){
  if(raw==null)return {version:1,playlists:[]};
  if(typeof raw!=='string')throw Error(RECOVERY_MESSAGE);
  return validateSmartCollection(JSON.parse(raw));
}
export function readSmartCollection(storage){
  try{return decodeSmartCollection(storage?.getItem(SMART_STORAGE_KEY));}
  catch{throw Error(RECOVERY_MESSAGE);}
}
export function matchSmartRule(track,rule,now=new Date()){
  const r=validateSmartRule(rule);
  if(r.field==='dateAdded'){
    const date=track?.addedAt||track?.rekordbox?.attributes?.DateAdded||'';
    if(!isCalendarDate(date))return false;
    if(r.op==='lastDays'){const upper=today(now),from=new Date(now);if(!isCalendarDate(upper))return false;from.setDate(from.getDate()-Number(r.value)+1);return date>=today(from)&&date<=upper;}
    const [a,b]=r.value.split(':');
    return r.op==='gte'?date>=a:r.op==='lte'?date<=a:date>=a&&date<=b;
  }
  if(r.field==='tags'){
    const tags=(track?.tags||[]).map(tag=>String(tag).toLocaleLowerCase()),target=r.value.toLocaleLowerCase();
    if(r.op==='contains')return tags.some(tag=>tag.includes(target));
    return tags.includes(target)===(r.op==='equals');
  }
  const raw=r.field==='hasAudio'?!!(track?.blob||track?.seed):
    r.field==='musicalKey'?(typeof track?.musicalKey==='string'?track.musicalKey:
      String(track?.rekordbox?.attributes?.Tonality||'')):r.field==='playCount'?playCountOf(track):track?.[r.field];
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
    this.value=null;
    this.validatedRaw=undefined;
    this.recovery=null;
    try{this.checkAvailable();}catch{} // Keep the application usable, but never treat invalid data as empty.
  }
  checkAvailable(){
    if(this.recovery)throw Error(this.recovery.message);
    let raw;
    try{
      raw=this.storage?.getItem(SMART_STORAGE_KEY);
      if(this.value===null||raw!==this.validatedRaw){
        this.value=decodeSmartCollection(raw);
        this.validatedRaw=raw;
      }
    }catch{
      // Sticky recovery until reload after deliberate repair; no mutation or automatic migration.
      this.recovery={message:RECOVERY_MESSAGE,raw:typeof raw==='string'?raw:null};
      this.value=null;
      throw Error(RECOVERY_MESSAGE);
    }
  }
  recoveryStatus(){try{this.checkAvailable();return null;}catch{return this.recovery.message;}}
  hasRecoveryJson(){return this.recoveryStatus()!==null&&this.recovery.raw!==null;}
  exportRecoveryJson(){
    if(!this.hasRecoveryJson())throw Error('No original recovery JSON is available.');
    return this.recovery.raw; // Exact captured string, not a validated export.
  }
  all(){this.checkAvailable();return this.value.playlists.map(p=>({...p,rules:p.rules.map(rule=>({...rule}))}));}
  get(id){return this.all().find(p=>p.id===id)||null;}
  write(next){
    const expectedRaw=this.validatedRaw;
    this.checkAvailable();
    if(expectedRaw!==this.validatedRaw)throw Error('Smart Playlists changed in another session. Review before saving.');
    const safe=validateSmartCollection({version:1,playlists:next});
    // Recheck synchronously before writing, including corruption detected after this store opened.
    this.checkAvailable();
    if(expectedRaw!==this.validatedRaw)throw Error('Smart Playlists changed in another session. Review before saving.');
    // Commit memory only after persistence, rather than silently claiming durable save.
    if(this.storage){
      const raw=JSON.stringify(safe);
      this.storage.setItem(SMART_STORAGE_KEY,raw);
      this.validatedRaw=raw;
    }
    this.value=safe;
    return this.all();
  }
  upsert(playlist){
    this.checkAvailable();
    const p=validateSmartPlaylist(playlist);
    const others=this.all().filter(item=>item.id!==p.id);
    return this.write([...others,p]);
  }
  delete(id){
    const current=this.all(),before=current.length;
    this.write(current.filter(p=>p.id!==id));
    return this.value.playlists.length<before;
  }
  importJson(json){
    this.checkAvailable();
    if(typeof json!=='string'||json.length>64000)throw Error('Smart Playlist JSON is too large');
    const parsed=validateSmartCollection(JSON.parse(json));
    return this.write(parsed.playlists);
  }
  exportJson(){this.checkAvailable();return JSON.stringify(this.value,null,2);}
}
