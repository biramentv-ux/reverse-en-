import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';

const trackId='batch-analysis-fixture';
const title='Synthetic batch analysis fixture';
async function dbOp(mode,operation){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('vector-dj',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('tracks',{keyPath:'id'});
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result,tx=db.transaction('tracks',mode),result=operation(tx.objectStore('tracks'));
      tx.oncomplete=()=>{db.close();resolve(result.result);};
      tx.onerror=()=>{db.close();reject(tx.error);};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  });
}
async function fixture(t){
  const {$,document,dom}=await domFixture(t);
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');
  let started,release;
  const decoding=new Promise(resolve=>{started=resolve;});
  globalThis.AudioContext=class extends SchedulingContext{
    async decodeAudioData(){
      const buffer=this.createBuffer(1,1024,48000);
      return new Promise(resolve=>{release=()=>resolve(buffer);started();});
    }
  };
  t.after(()=>{if(descriptor)Object.defineProperty(globalThis,'AudioContext',descriptor);else delete globalThis.AudioContext;});
  await dbOp('readwrite',store=>store.put({id:trackId,title,artist:'Synthetic QA',bpm:120,duration:1,cues:[],blob:new Blob([new Uint8Array([1,2,3])]),revision:'fixture-revision'}));
  await import('../public/app.js?batchDelete='+crypto.randomUUID());
  dom.window.confirm=()=>true;
  const row=()=>document.querySelector('#tracks tr[data-track="'+trackId+'"]');
  assert.ok(row());
  return {$,row,document,decoding,release:()=>release(),record:()=>dbOp('readonly',store=>store.get(trackId))};
}
test('Deleting a collection track during pending batch analysis never recreates it after reload',async t=>{
  const f=await fixture(t);const analysis=f.$('#analyze-library').onclick();
  await f.decoding;
  await f.row().querySelector('.delete-button').onclick();
  assert.equal(f.row(),null);assert.equal(await f.record(),undefined);
  f.release();await analysis;
  const stored=await f.record();
  // Boot a fresh UI against the same fake IndexedDB, not a new empty database.
  const store=indexedDB;const fresh=await domFixture(t);globalThis.indexedDB=store;
  await import('../public/app.js?batchReload='+crypto.randomUUID());
  const reappeared=!!fresh.document.querySelector('#tracks tr[data-track="'+trackId+'"]');
  assert.deepEqual({stored:!!stored,reappeared},{stored:false,reappeared:false});
});
test('Batch analysis still saves an existing unchanged collection track',async t=>{
  const f=await fixture(t);const analysis=f.$('#analyze-library').onclick();
  await f.decoding;f.release();await analysis;
  const saved=await f.record();assert.ok(saved);assert.notEqual(saved.revision,'fixture-revision');assert.equal(saved.title,title);assert.ok(f.row());assert.match(f.$('#toast').textContent,/Analyzed 1 track/);
});
test('Batch analysis cannot overwrite an existing track revised after analysis started',async t=>{
  const f=await fixture(t);const analysis=f.$('#analyze-library').onclick();
  await f.decoding;
  await f.row().querySelector('.favorite-button').onclick();
  const newer=await f.record();assert.equal(newer.favorite,true);assert.notEqual(newer.revision,'fixture-revision');
  f.release();await analysis;
  const saved=await f.record();assert.equal(saved.revision,newer.revision);assert.equal(saved.favorite,true);assert.match(f.$('#toast').textContent,/Analyzed 0 tracks · 1 failed/);
});
test('Batch analysis cannot replace a different record reinserted with the same ID',async t=>{
  const f=await fixture(t);const analysis=f.$('#analyze-library').onclick();
  await f.decoding;
  await f.row().querySelector('.delete-button').onclick();
  await dbOp('readwrite',store=>store.put({id:trackId,title:'Replacement',artist:'Synthetic QA',bpm:98,duration:1,cues:[],blob:new Blob([new Uint8Array([9])]),revision:'replacement-revision'}));
  f.release();await analysis;
  const saved=await f.record();assert.equal(saved.title,'Replacement');assert.equal(saved.revision,'replacement-revision');assert.equal(saved.bpm,98);assert.match(f.$('#toast').textContent,/Analyzed 0 tracks · 1 failed/);
});
