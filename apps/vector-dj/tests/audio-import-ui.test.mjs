import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture,setFiles} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {IDBDatabase} from 'fake-indexeddb';
test('A library beyond 300 MB can import more audio while storage accepts it',async t=>{
  const {$,document}=await domFixture(t),descriptor=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');globalThis.AudioContext=class extends SchedulingContext{async decodeAudioData(){return this.createBuffer(1,48000,48000);}};t.after(()=>{if(descriptor)Object.defineProperty(globalThis,'AudioContext',descriptor);else delete globalThis.AudioContext;});
  await new Promise((resolve,reject)=>{const req=indexedDB.open('vector-dj',1);req.onupgradeneeded=()=>req.result.createObjectStore('tracks',{keyPath:'id'});req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result,tx=db.transaction('tracks','readwrite');tx.objectStore('tracks').put({id:'existing',title:'Existing',bpm:120,duration:1,cues:[],blob:{size:301*1024*1024}});tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};});
  await import(`../public/app.js?largeLibrary=${crypto.randomUUID()}`);setFiles($('#file-input'),[new File([new Uint8Array([9,8,7])],'additional.wav')]);await $('#file-input').onchange({target:$('#file-input')});assert.match($('#toast').textContent,/Imported 1 track/);assert.ok([...document.querySelectorAll('#tracks tr')].some(row=>row.textContent.includes('additional')));
});
test('Import clearly reports session-only files when persistent storage rejects writes',async t=>{
  const {$,document}=await domFixture(t),descriptor=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');
  globalThis.AudioContext=class extends SchedulingContext{async decodeAudioData(){return this.createBuffer(1,48000,48000);}};
  const original=IDBDatabase.prototype.transaction;let fail=false;IDBDatabase.prototype.transaction=function(names,mode,...rest){if(fail&&mode==='readwrite')throw new Error('Disk full');return original.call(this,names,mode,...rest);};
  t.after(()=>{IDBDatabase.prototype.transaction=original;if(descriptor)Object.defineProperty(globalThis,'AudioContext',descriptor);else delete globalThis.AudioContext;});
  await import(`../public/app.js?failedWrite=${crypto.randomUUID()}`);fail=true;
  const file=new File([new Uint8Array([1,2,3])],'unsaved.wav',{lastModified:42});setFiles($('#file-input'),[file]);await $('#file-input').onchange({target:$('#file-input')});
  assert.equal(document.querySelectorAll('#tracks tr').length,4);assert.match($('#toast').textContent,/1 available this session only \(not saved\)/);
  fail=false;const records=await new Promise((resolve,reject)=>{const r=indexedDB.open('vector-dj',1);r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result,tx=db.transaction('tracks'),q=tx.objectStore('tracks').getAll();tx.oncomplete=()=>{db.close();resolve(q.result);};};});assert.equal(records.length,0);
});
test('Audio import UI keeps unique decoded files and recovers after corrupt or oversized input',async t=>{
  const {$,document}=await domFixture(t),descriptor=Object.getOwnPropertyDescriptor(globalThis,'AudioContext'),warnings=[];let decoded=0;
  const warn=console.warn;console.warn=(...args)=>warnings.push(args);
  globalThis.AudioContext=class extends SchedulingContext{
    async decodeAudioData(bytes){decoded++;if(new Uint8Array(bytes)[0]===255)throw new Error('decode failed');return this.createBuffer(1,48000,48000);}
  };
  t.after(()=>{console.warn=warn;if(descriptor)Object.defineProperty(globalThis,'AudioContext',descriptor);else delete globalThis.AudioContext;});
  await import(`../public/app.js?importTest=${crypto.randomUUID()}`);
  // The decoder boundary is stubbed: this verifies UI/persistence, not codecs.
  const valid=new File([new Uint8Array([1,2,3])],'set.wav',{lastModified:123}),bad=new File([new Uint8Array([255])],'broken.wav');
  setFiles($('#file-input'),[valid,valid,bad,{name:'huge.wav',size:257*1024*1024}]);
  await $('#file-input').onchange({target:$('#file-input')});
  assert.equal(document.querySelectorAll('#tracks tr').length,4);assert.equal(decoded,2);assert.equal(warnings.length,2);assert.match($('#toast').textContent,/Imported 1 track · 3 skipped/);assert.equal($('#import-button').disabled,false);assert.equal($('#file-input').value,'');
  const second=new File([new Uint8Array([2])],'second.wav',{lastModified:124});setFiles($('#file-input'),[second]);await $('#file-input').onchange({target:$('#file-input')});
  assert.equal(document.querySelectorAll('#tracks tr').length,5);assert.match($('#toast').textContent,/Imported 1 track/);
  const row=[...document.querySelectorAll('#tracks tr')].find(row=>row.textContent.includes('set'));await row.querySelector('.load-button').onclick();assert.equal($('#deck-a .deck-title').textContent,'set');
});
test('Files with identical names, sizes and timestamps but different bytes import separately',async t=>{
  const {$,document}=await domFixture(t),descriptor=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');
  globalThis.AudioContext=class extends SchedulingContext{async decodeAudioData(){return this.createBuffer(1,48000,48000);}};
  t.after(()=>{if(descriptor)Object.defineProperty(globalThis,'AudioContext',descriptor);else delete globalThis.AudioContext;});
  await import(`../public/app.js?collision=${crypto.randomUUID()}`);
  const a=new File([new Uint8Array([1,2,3])],'same.wav',{lastModified:123}),b=new File([new Uint8Array([4,5,6])],'same.wav',{lastModified:123}),copy=new File([new Uint8Array([1,2,3])],'renamed.wav',{lastModified:456});
  setFiles($('#file-input'),[a,b,copy]);await $('#file-input').onchange({target:$('#file-input')});assert.equal(document.querySelectorAll('#tracks tr').length,5);assert.match($('#toast').textContent,/Imported 2 tracks · 1 skipped/);
});
test('Existing legacy IDs compare bytes before rejecting a matching filename',async t=>{
  const {$,document}=await domFixture(t),descriptor=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');globalThis.AudioContext=class extends SchedulingContext{async decodeAudioData(){return this.createBuffer(1,48000,48000);}};
  t.after(()=>{if(descriptor)Object.defineProperty(globalThis,'AudioContext',descriptor);else delete globalThis.AudioContext;});
  const original=new File([new Uint8Array([1,2,3])],'old.wav',{lastModified:123});
  await new Promise((resolve,reject)=>{const req=indexedDB.open('vector-dj',1);req.onupgradeneeded=()=>req.result.createObjectStore('tracks',{keyPath:'id'});req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result,tx=db.transaction('tracks','readwrite');tx.objectStore('tracks').put({id:'local-old.wav-3-123',title:'old',artist:'',bpm:120,duration:1,cues:Array(8).fill(null),blob:original});tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};});
  await import(`../public/app.js?legacy=${crypto.randomUUID()}`);const different=new File([new Uint8Array([4,5,6])],'old.wav',{lastModified:123}),renamed=new File([new Uint8Array([1,2,3])],'renamed.wav',{lastModified:456});setFiles($('#file-input'),[original,different,renamed]);await $('#file-input').onchange({target:$('#file-input')});
  assert.equal(document.querySelectorAll('#tracks tr').length,5);assert.match($('#toast').textContent,/Imported 1 track · 2 skipped/);
});

test('Import analyzes right-only stereo and stores peaks from both channels',async t=>{
  const {$,document}=await domFixture(t),descriptor=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');
  globalThis.AudioContext=class extends SchedulingContext{async decodeAudioData(){const b=this.createBuffer(2,48000*20,48000),right=b.getChannelData(1);for(let pos=0;pos<right.length;pos+=24000)for(let i=0;i<1440;i++)right[pos+i]=.8*Math.exp(-i/480);return b;}};
  t.after(()=>{if(descriptor)Object.defineProperty(globalThis,'AudioContext',descriptor);else delete globalThis.AudioContext;});
  await import(`../public/app.js?rightOnly=${crypto.randomUUID()}`);setFiles($('#file-input'),[new File([new Uint8Array([1,2,3])],'right.wav')]);await $('#file-input').onchange({target:$('#file-input')});
  const records=await new Promise((resolve,reject)=>{const r=indexedDB.open('vector-dj',1);r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result,tx=db.transaction('tracks'),q=tx.objectStore('tracks').getAll();tx.oncomplete=()=>{db.close();resolve(q.result);};};});const track=records.find(x=>x.title==='right');assert.ok(track.peaks.some(x=>x>.7));assert.equal(track.waveformVersion,2);assert.ok(Math.abs(track.bpm-120)<2);assert.ok([...document.querySelectorAll('#tracks tr')].some(row=>row.textContent.includes('right')));
});
