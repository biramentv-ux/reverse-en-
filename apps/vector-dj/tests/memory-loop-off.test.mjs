import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture,tick} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';

test('Actual app exits a saved memory loop without requiring BPM',async t=>{
  const {$}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');let context;
  globalThis.AudioContext=class extends SchedulingContext{constructor(){super();context=this;}};
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
  await new Promise((resolve,reject)=>{const request=indexedDB.open('vector-dj',1);request.onupgradeneeded=()=>request.result.createObjectStore('tracks',{keyPath:'id'});request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,tx=db.transaction('tracks','readwrite');tx.objectStore('tracks').put({id:'demo-1',seed:1,title:'No BPM',duration:32,bpm:null,cues:[],rekordbox:{marks:[{Num:'-1',Type:'4',Start:'2',End:'4'}]}});tx.oncomplete=()=>{db.close();resolve();};};});
  await import(`../public/app.js?noBpm=${crypto.randomUUID()}`);await $('#tracks .load-button').onclick();
  $('#deck-a .memory-row button').click();$('#deck-a .play').click();await tick();
  assert.equal(context.sources.at(-1).loop,true);assert.equal(context.sources.at(-1).loopStart,2);assert.equal(context.sources.at(-1).loopEnd,4);
  $('#deck-a .loop-off').click();assert.notEqual(context.sources.at(-1).loop,true);assert.doesNotMatch($('#toast').textContent,/Set the original BPM/);
});
