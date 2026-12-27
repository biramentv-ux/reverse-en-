import {validateCatalog,CRATE_KEY} from './crate-store.js';
import {validateSession,SESSION_KEY} from './session-recovery.js';
import {GLOBAL_FX_STORAGE_KEY,parseGlobalFxPreset} from './global-fx-matrix.js';
import {SCRATCH_BANKS_KEY,validateScratchBanks} from './serato-scratch-banks.js';
import {VECTOR_FLIPS_KEY,validateCueEditCollection} from './serato-cue-edits.js';
import {BANKS_KEY,validateBanks} from './library-extras.js';
import {HISTORY_KEY,PREPARE_KEY} from './performance-extras.js';

const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const MAGIC=encoder.encode('VDJAR01\n');
const CHUNK=1024*1024,MAX_AUDIO=256*1024*1024,MAX_TOTAL=8*1024*1024*1024,MAX_MANIFEST=16*1024*1024;
export const BACKUP_KEYS=Object.freeze([
  CRATE_KEY,SESSION_KEY,SESSION_KEY+':backup','vector-midi-mapping','vector-sampler-state',
  GLOBAL_FX_STORAGE_KEY,SCRATCH_BANKS_KEY,VECTOR_FLIPS_KEY,BANKS_KEY,HISTORY_KEY,PREPARE_KEY
]);
// Library notes that a fresh browser can already hold; restore replaces them instead of refusing.
const REPLACEABLE=new Set([BANKS_KEY,HISTORY_KEY,PREPARE_KEY]);
const isBlob=value=>value&&typeof value.size==='number'&&
  typeof value.slice==='function'&&typeof value.arrayBuffer==='function';
const hex=buffer=>Array.from(new Uint8Array(buffer),byte=>byte.toString(16).padStart(2,'0')).join('');
const digest=async(bytes,cryptoApi)=>hex(await cryptoApi.subtle.digest('SHA-256',bytes));
const bad=message=>{throw new Error('VECTOR backup: '+message);};

function readSettings(storage){
  if(!storage||typeof storage.getItem!=='function')bad('browser storage unavailable');
  return Object.fromEntries(BACKUP_KEYS.map(key=>{
    const raw=storage.getItem(key);
    if(raw!==null&&(typeof raw!=='string'||raw.length>2000000))bad('invalid storage key '+key);
    if(raw!==null){try{JSON.parse(raw);}catch{bad('invalid JSON in '+key);}}
    return [key,raw];
  }));
}
function validateSettings(value){
  if(!value||typeof value!=='object'||Array.isArray(value))bad('invalid settings section');
  if(Object.keys(value).some(key=>!BACKUP_KEYS.includes(key)))bad('unknown settings key');
  for(const key of BACKUP_KEYS){
    const raw=value[key]??null;
    if(raw!==null&&(typeof raw!=='string'||raw.length>2000000))bad('invalid settings value');
    if(raw===null)continue;
    let parsed;try{parsed=JSON.parse(raw);}catch{bad('settings are not JSON');}
    if(key===CRATE_KEY)validateCatalog(parsed);
    if((key===SESSION_KEY||key===SESSION_KEY+':backup')&&!validateSession(parsed))
      bad('invalid session snapshot');
    if(key===GLOBAL_FX_STORAGE_KEY)
      try{parseGlobalFxPreset(raw);}catch{bad('invalid global FX routing preset');}
    if(key===BANKS_KEY&&!validateBanks(parsed))bad('invalid Hot Cue Bank Lists');
    if((key===HISTORY_KEY||key===PREPARE_KEY)&&!Array.isArray(parsed))bad('invalid history or preparation list');
    if(key===SCRATCH_BANKS_KEY)
      try{validateScratchBanks(parsed);}catch{bad('invalid Scratch Banks data');}
    if(key===VECTOR_FLIPS_KEY)
      try{validateCueEditCollection(parsed);}catch{bad('invalid Cue Edit automation');}
  }
  return Object.fromEntries(BACKUP_KEYS.map(key=>[key,value[key]??null]));
}
function txReadAll(db){
  return new Promise((resolve,reject)=>{
    let tracks;
    const tx=db.transaction('tracks','readonly'),req=tx.objectStore('tracks').getAll();
    req.onsuccess=()=>{tracks=req.result;};
    tx.oncomplete=()=>resolve(tracks);
    tx.onerror=()=>reject(tx.error||new Error('Cannot read browser library'));
    tx.onabort=()=>reject(tx.error||new Error('Library read aborted'));
  });
}
async function hashChunks(blob,cryptoApi){
  const hashes=[];
  for(let offset=0;offset<blob.size;offset+=CHUNK)
    hashes.push(await digest(await blob.slice(offset,Math.min(blob.size,offset+CHUNK)).arrayBuffer(),cryptoApi));
  return hashes;
}
function cleanRecord(record){
  if(!record||typeof record.id!=='string'||!record.id||record.id.length>256)bad('invalid track ID');
  const safe={...record};delete safe.blob;delete safe.revision;
  return JSON.parse(JSON.stringify(safe,(_key,value)=>ArrayBuffer.isView(value)?Array.from(value):value));
}
function manifestCheck(value){
  if(value?.format!=='vector-library-archive'||value.version!==1||!Array.isArray(value.tracks)||
     value.tracks.length>5000||!Number.isSafeInteger(value.createdAt)||value.createdAt<=0)
    bad('unknown or invalid archive format');
  const settings=validateSettings(value.settings),seen=new Set();
  let expected=0;
  const tracks=value.tracks.map(entry=>{
    if(!entry||typeof entry!=='object'||!entry.record||!entry.audio)bad('invalid track record');
    const record=entry.record,id=record.id,audio=entry.audio;
    if(typeof id!=='string'||!id||id.length>256||seen.has(id)||'blob' in record||'revision' in record)
      bad('duplicate or unsafe track metadata');
    seen.add(id);
    if(!Number.isSafeInteger(audio.bytes)||audio.bytes<0||audio.bytes>MAX_AUDIO||
       typeof audio.type!=='string'||audio.type.length>128||
       !Array.isArray(audio.chunks)||audio.chunks.length!==Math.ceil(audio.bytes/CHUNK)||
       !audio.chunks.every(hash=>/^[0-9a-f]{64}$/.test(hash)))
      bad('invalid audio sizes or SHA-256 list');
    expected+=audio.bytes;
    if(expected>MAX_TOTAL)bad('archive is larger than 8 GiB');
    return {record,audio};
  });
  return {tracks,settings,expected};
}
const header=length=>{
  const bytes=new Uint8Array(12),view=new DataView(bytes.buffer);
  bytes.set(MAGIC);view.setUint32(8,length,true);return bytes;
};
export async function createFullBackup(db,storage,{cryptoApi=globalThis.crypto,now=Date.now}={}){
  if(!db||!cryptoApi?.subtle)bad('persistent database or SHA-256 unavailable');
  const rows=await txReadAll(db),tracks=[],pieces=[];
  let total=0;
  for(const row of rows) {
    const blob=row.blob??null;
    if(blob!==null&&!isBlob(blob))bad('unsupported audio payload');
    if(blob&&blob.size>MAX_AUDIO)bad('track audio exceeds 256 MiB');
    total+=blob?.size||0;if(total>MAX_TOTAL)bad('archive exceeds 8 GiB');
    const record=cleanRecord(row),audio={
      bytes:blob?.size||0,type:String(blob?.type||'').slice(0,128),
      chunks:blob?await hashChunks(blob,cryptoApi):[]
    };
    tracks.push({record,audio});if(blob)pieces.push(blob);
  }
  const manifest={format:'vector-library-archive',version:1,createdAt:now(),
    settings:readSettings(storage),tracks};
  manifestCheck(manifest);
  const json=encoder.encode(JSON.stringify(manifest));
  if(json.length>MAX_MANIFEST)bad('manifest larger than 16 MiB');
  const file=new Blob([header(json.length),json,...pieces],{type:'application/octet-stream'});
  return {file,trackCount:tracks.length,audioBytes:total,manifestBytes:json.length};
}
async function inspectArchive(file,cryptoApi){
  if(!isBlob(file)||file.size<12||file.size>MAX_TOTAL+MAX_MANIFEST+12)
    bad('invalid archive file size');
  const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer());
  if(!MAGIC.every((byte,i)=>bytes[i]===byte))bad('unrecognized archive signature');
  const size=new DataView(bytes.buffer).getUint32(8,true);
  if(!size||size>MAX_MANIFEST||12+size>file.size)bad('invalid manifest length');
  let value;try{value=JSON.parse(decoder.decode(await file.slice(12,12+size).arrayBuffer()));}
  catch{bad('archive JSON is damaged');}
  const valid=manifestCheck(value);
  if(file.size!==12+size+valid.expected)bad('archive size does not match audio contents');
  let offset=12+size;
  const records=[];
  for(const entry of valid.tracks) {
    const {record,audio}=entry,start=offset;
    for(const hash of audio.chunks){
      const end=Math.min(start+audio.bytes,offset+CHUNK);
      const bytes=await file.slice(offset,end).arrayBuffer();
      if(await digest(bytes,cryptoApi)!==hash)bad('audio SHA-256 mismatch: '+record.id);
      offset=end;
    }
    const payload=audio.bytes?file.slice(start,start+audio.bytes,audio.type):null;
    records.push({...record,blob:payload,revision:null});
  }
  return {records,settings:valid.settings};
}
async function requireEmptyLibrary(db){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('tracks','readonly'),r=tx.objectStore('tracks').count();
    let reason=null;
    r.onsuccess=()=>{
      if(r.result!==0){
        reason=new Error('Restore requires an empty track database');
        tx.abort();
      }
    };
    tx.oncomplete=()=>resolve();
    tx.onerror=()=>reject(tx.error||new Error('Library unavailable'));
    tx.onabort=()=>reject(reason||tx.error||new Error('Library preflight aborted'));
  });
}
function insertIntoEmptyLibrary(db,records,cryptoApi){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('tracks','readwrite'),store=tx.objectStore('tracks');
    let reason=null;
    const count=store.count();
    count.onsuccess=()=>{
      if(count.result!==0){reason=new Error('Restore requires an empty track database');tx.abort();return;}
      for(const record of records)store.add({...record,revision:cryptoApi.randomUUID()});
    };
    tx.oncomplete=()=>resolve();
    tx.onerror=()=>reject(tx.error||new Error('Archive import failed'));
    tx.onabort=()=>reject(reason||tx.error||new Error('Archive import aborted'));
  });
}
export async function restoreFullBackup(db,storage,file,{cryptoApi=globalThis.crypto}={}){
  if(!db||!cryptoApi?.subtle||!cryptoApi?.randomUUID)bad('storage or crypto unavailable');
  // Never write a single record before all media checksums and metadata pass.
  const decoded=await inspectArchive(file,cryptoApi);
  await requireEmptyLibrary(db);
  const before=readSettings(storage);
  if(Object.entries(before).some(([key,value])=>value!==null&&!REPLACEABLE.has(key)))
    bad('restore requires empty browser settings; export or clear your existing session first');
  const written=[];
  try{
    for(const key of BACKUP_KEYS){
      const value=decoded.settings[key];
      if(value!==null){storage.setItem(key,value);written.push(key);}
    }
    await insertIntoEmptyLibrary(db,decoded.records,cryptoApi);
  }catch(error){
    for(const key of written)try{if(before[key]===null)storage.removeItem(key);else storage.setItem(key,before[key]);}catch{}
    throw error;
  }
  return {trackCount:decoded.records.length,
    audioBytes:decoded.records.reduce((sum,r)=>sum+(r.blob?.size||0),0)};
}
