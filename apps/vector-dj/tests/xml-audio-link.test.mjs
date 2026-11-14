import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture,xml,setFiles} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';
test('XML linking works when existing library exceeds the old total cap',async t=>{
  const {$}=await domFixture(t),descriptor=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');globalThis.AudioContext=class extends SchedulingContext{async decodeAudioData(){return this.createBuffer(1,480000,48000);}};t.after(()=>{if(descriptor)Object.defineProperty(globalThis,'AudioContext',descriptor);else delete globalThis.AudioContext;});
  await new Promise((resolve,reject)=>{const req=indexedDB.open('vector-dj',1);req.onupgradeneeded=()=>req.result.createObjectStore('tracks',{keyPath:'id'});req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result,tx=db.transaction('tracks','readwrite');tx.objectStore('tracks').put({id:'existing',title:'Existing',bpm:120,duration:1,cues:[],blob:{size:301*1024*1024}});tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};});
  await import(`../public/app.js?largeLibraryLink=${crypto.randomUUID()}`);$('#rb-text').value=xml;$('#rb-preview').click();await $('#rb-import').onclick();setFiles($('#rb-audio'),[new File([new Uint8Array([1,2,3])],'linked.wav')]);await $('#rb-audio').onchange({target:$('#rb-audio')});assert.match($('#rb-link-status').textContent,/Audio saved/);
});
test('Linking audio does not overwrite a track changed by another session',async t=>{
  const {$}=await domFixture(t),descriptor=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');
  globalThis.AudioContext=class extends SchedulingContext{async decodeAudioData(){return this.createBuffer(1,480000,48000);}};
  t.after(()=>{if(descriptor)Object.defineProperty(globalThis,'AudioContext',descriptor);else delete globalThis.AudioContext;});
  await import(`../public/app.js?linkConflict=${crypto.randomUUID()}`);$('#rb-text').value=xml;$('#rb-preview').click();await $('#rb-import').onclick();
  await new Promise((resolve,reject)=>{const r=indexedDB.open('vector-dj',1);r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result,tx=db.transaction('tracks','readwrite'),store=tx.objectStore('tracks'),q=store.getAll();q.onsuccess=()=>store.put({...q.result[0],title:'Other session edit',revision:'other'});tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};});
  setFiles($('#rb-audio'),[new File([new Uint8Array([1])],'track.wav')]);await $('#rb-audio').onchange({target:$('#rb-audio')});assert.match($('#rb-link-status').textContent,/another session/);
  const records=await new Promise((resolve,reject)=>{const r=indexedDB.open('vector-dj',1);r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result,tx=db.transaction('tracks'),q=tx.objectStore('tracks').getAll();tx.oncomplete=()=>{db.close();resolve(q.result);};};});assert.equal(records[0].title,'Other session edit');assert.equal(records[0].blob,null);
});
test('XML audio linking rejects duration mismatch, saves a matching file and makes the track playable',async t=>{
  const {$,document}=await domFixture(t),descriptor=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');let duration=30;
  globalThis.AudioContext=class extends SchedulingContext{async decodeAudioData(){return this.createBuffer(1,duration*48000,48000);}};
  t.after(()=>{if(descriptor)Object.defineProperty(globalThis,'AudioContext',descriptor);else delete globalThis.AudioContext;});
  await import(`../public/app.js?link=${crypto.randomUUID()}`);
  $('#rb-text').value=xml;$('#rb-preview').click();await $('#rb-import').onclick();
  const file=new File([new Uint8Array([1,2,3])],'test.wav',{lastModified:1});
  setFiles($('#rb-audio'),[{name:'too-large.wav',size:257*1024*1024}]);await $('#rb-audio').onchange({target:$('#rb-audio')});assert.match($('#rb-link-status').textContent,/256 MiB/);
  setFiles($('#rb-audio'),[file]);await $('#rb-audio').onchange({target:$('#rb-audio')});assert.match($('#rb-link-status').textContent,/differs from XML/);assert.equal($('#rb-audio').disabled,false);
  duration=10;await $('#rb-audio').onchange({target:$('#rb-audio')});assert.match($('#rb-link-status').textContent,/Audio saved/);assert.equal($('#rb-audio').disabled,true);
  const row=[...document.querySelectorAll('#tracks tr')].find(row=>row.textContent.includes('Тест'));assert.match(row.textContent,/LOCAL FILE/);await row.querySelector('.load-button').onclick();assert.equal($('#deck-a .deck-title').textContent,'Тест & сет');assert.equal($('#deck-a [data-cue="0"]').classList.contains('saved'),true);
});
