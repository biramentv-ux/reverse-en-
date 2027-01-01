import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {IDBFactory} from 'fake-indexeddb';
import {createFullBackup,restoreFullBackup,BACKUP_KEYS} from '../public/full-backup.js';
import {CRATE_KEY,CrateStore} from '../public/crate-store.js';
import {GLOBAL_FX_STORAGE_KEY,defaultGlobalFxState} from '../public/global-fx-matrix.js';
import {SCRATCH_BANKS_KEY,defaultScratchBanks} from '../public/serato-scratch-banks.js';
import {VECTOR_FLIPS_KEY} from '../public/serato-cue-edits.js';

class Storage{
  #values=new Map();
  getItem(key){return this.#values.has(key)?this.#values.get(key):null;}
  setItem(key,value){this.#values.set(key,String(value));}
  removeItem(key){this.#values.delete(key);}
  snapshot(){return [...this.#values].sort();}
}
async function database(){
  const indexedDB=new IDBFactory();
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('vector-dj',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('tracks',{keyPath:'id'});
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
function readRecords(db){
  return new Promise((resolve,reject)=>{
    const req=db.transaction('tracks','readonly').objectStore('tracks').getAll();
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
}
function addRecord(db,record){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('tracks','readwrite');
    tx.objectStore('tracks').add(record);
    tx.oncomplete=resolve;
    tx.onerror=()=>reject(tx.error);
  });
}
const opts={cryptoApi:webcrypto,now:()=>1700000000000};
const originalAudio=new Uint8Array(1048587);
for(let i=0;i<originalAudio.length;i++)originalAudio[i]=i%251;
const track=()=>({id:'real-track-1',title:'Local DJ recording',artist:'Test',
  bpm:128,duration:12,revision:'old-uuid',cues:[0.1,2,4],hotLoops:[],gridAnchor:0,
  peaks:new Float32Array([.1,.3,-.5]),blob:new Blob([originalAudio],{type:'audio/wav'})});
const sampleCrates=JSON.stringify({format:'vector-crates',version:1,revision:2,
  crates:[{id:'crate-1',name:'Main set',trackIds:['real-track-1']}]});

test('Complete archive roundtrip keeps original audio bytes, metadata, playlists and browser mappings',async()=>{
  const source=await database(),target=await database(),oldStore=new Storage(),newStore=new Storage();
  await addRecord(source,track());
  oldStore.setItem(CRATE_KEY,sampleCrates);
  oldStore.setItem('vector-midi-mapping',JSON.stringify({version:1,mappings:[]}));
  oldStore.setItem('vector-sampler-state',JSON.stringify({slots:[null,null,null,null]}));
  const globalPreset=defaultGlobalFxState();
  globalPreset.units[0].decks=[true,false,true,false];
  globalPreset.units[0].routing='post-fader';
  oldStore.setItem(GLOBAL_FX_STORAGE_KEY,JSON.stringify(globalPreset));
  const scratch=defaultScratchBanks();scratch.banks[0][0]={
    trackId:'real-track-1',cueIndex:0,keyLock:false,repeat:true};
  oldStore.setItem(SCRATCH_BANKS_KEY,JSON.stringify(scratch));
  oldStore.setItem(VECTOR_FLIPS_KEY,JSON.stringify({version:1,tracks:[{
    trackId:'real-track-1',edits:[{id:'original-edit',name:'Loop edit',length:2,loop:true,
      events:[{at:0,target:.1,loop:{start:.1,end:1.1}}]}]
  }]}));
  const {file,trackCount,audioBytes}=await createFullBackup(source,oldStore,opts);
  assert.equal(trackCount,1);assert.equal(audioBytes,originalAudio.length);
  assert.ok(file.size>originalAudio.length);
  const restored=await restoreFullBackup(target,newStore,file,opts);
  assert.equal(restored.trackCount,1);
  const [row]=await readRecords(target);
  assert.equal(row.title,'Local DJ recording');
  assert.equal(row.revision.length,36);
  assert.equal(row.blob.size,originalAudio.length);
  assert.deepEqual(new Uint8Array(await row.blob.arrayBuffer()),originalAudio);
  assert.deepEqual(row.peaks,[.1,.3,-.5].map(n=>Math.fround(n)));
  assert.deepEqual(newStore.snapshot(),oldStore.snapshot());
  assert.equal(BACKUP_KEYS.length,11);
  assert.deepEqual(JSON.parse(newStore.getItem(GLOBAL_FX_STORAGE_KEY)).units[0].decks,
    [true,false,true,false]);
  assert.equal(JSON.parse(newStore.getItem(SCRATCH_BANKS_KEY)).banks[0][0].repeat,true);
  assert.deepEqual(JSON.parse(newStore.getItem(VECTOR_FLIPS_KEY)).tracks[0].edits[0].events[0].loop,
    {start:.1,end:1.1});
});
test('Archive refuses modified audio before changing any records or settings',async()=>{
  const from=await database(),target=await database(),store=new Storage();
  await addRecord(from,track());
  const {file}=await createFullBackup(from,store,opts);
  const data=new Uint8Array(await file.arrayBuffer());
  data[data.length-3]^=7;
  await assert.rejects(restoreFullBackup(target,new Storage(),new Blob([data]),opts),/SHA-256 mismatch/);
  assert.equal((await readRecords(target)).length,0);
});
test('Restore is fail-closed when the destination already contains audio or local settings',async()=>{
  const source=await database(),target=await database(),storage=new Storage();
  await addRecord(source,track());await addRecord(target,{...track(),id:'existing'});
  const {file}=await createFullBackup(source,new Storage(),opts);
  await assert.rejects(restoreFullBackup(target,storage,file,opts),/empty track database/);
  assert.equal((await readRecords(target)).length,1);
  const fresh=await database(),busy=new Storage();
  busy.setItem(CRATE_KEY,sampleCrates);
  await assert.rejects(restoreFullBackup(fresh,busy,file,opts),/empty browser settings/);
  assert.equal((await readRecords(fresh)).length,0);
  assert.equal(busy.getItem(CRATE_KEY),sampleCrates);
});
test('Malformed archive and storage quota failures do not partially import audio',async()=>{
  const from=await database();await addRecord(from,track());
  const {file}=await createFullBackup(from,new Storage(),opts);
  const invalid=new Blob([new Uint8Array([1,2,3]),file.slice(3)]);
  await assert.rejects(restoreFullBackup(await database(),new Storage(),invalid,opts),/signature/);
  const target=await database(),storage=new Storage();
  const failing={
    getItem:key=>storage.getItem(key),
    setItem(){throw Error('QuotaExceededError');},
    removeItem:key=>storage.removeItem(key)
  };
  const saved=new Storage();saved.setItem(CRATE_KEY,sampleCrates);
  const containingSettings=(await createFullBackup(from,saved,opts)).file;
  await assert.rejects(restoreFullBackup(target,failing,containingSettings,opts),/QuotaExceeded/);
  assert.equal((await readRecords(target)).length,0);
});

test('Backup rejects malformed global FX settings instead of serializing unsafe presets',async()=>{
 const source=await database(),storage=new Storage();
 const preset=defaultGlobalFxState();
 preset.units[0].slots[0].name='<script>alert(1)</script>';
 storage.setItem(GLOBAL_FX_STORAGE_KEY,JSON.stringify(preset));
 await assert.rejects(createFullBackup(source,storage,opts),/invalid global FX routing preset/);
 const valid=defaultGlobalFxState();
 valid.units[0].decks=[true,false,false,false];
 storage.setItem(GLOBAL_FX_STORAGE_KEY,JSON.stringify(valid));
 const archive=await createFullBackup(source,storage,opts);
 const destination=await database(),restored=new Storage();
 await restoreFullBackup(destination,restored,archive.file,opts);
 assert.deepEqual(JSON.parse(restored.getItem(GLOBAL_FX_STORAGE_KEY)),valid);
});


test('Full backup restores exact-limit legacy crates and preserves a recoverable crate-only export',async()=>{
 const source=await database(),target=await database(),oldStore=new Storage(),newStore=new Storage();
 const value={format:'vector-crates',version:1,crates:[{id:'legacy',name:'Legacy',trackIds:Array(2000).fill('x'.repeat(995))}]};
 let delta=2000000-JSON.stringify(value).length;for(let i=0;delta>0;i++){const extra=Math.min(delta,29);value.crates[0].trackIds[i]+='x'.repeat(extra);delta-=extra;}
 const raw=JSON.stringify(value);assert.equal(raw.length,2000000);oldStore.setItem(CRATE_KEY,raw);await addRecord(source,track());
 const {file}=await createFullBackup(source,oldStore,opts);await restoreFullBackup(target,newStore,file,opts);assert.equal(newStore.getItem(CRATE_KEY),raw);
 const restored=new CrateStore(newStore),backup=restored.exportText();assert.equal(backup,raw);const fresh=new CrateStore(new Storage());fresh.importText(backup);assert.deepEqual(fresh.snapshot(),restored.snapshot());
});
