import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';
test('Musical key edits sync loaded decks, persist and can be searched',async t=>{
 const {$,document}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');globalThis.AudioContext=SchedulingContext;t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
 await import(`../public/app.js?musicalKey=${crypto.randomUUID()}`);const row=document.querySelector('#tracks tr');await row.querySelector('[data-deck="0"]').onclick();await row.querySelector('[data-deck="1"]').onclick();
 const input=$('#deck-a .musical-key');input.value='8A';await input.onchange({target:input});assert.equal($('#deck-b .musical-key').value,'8A');assert.match(document.querySelector('#tracks tr .track-key').textContent,/8A/);
 const saved=await new Promise((resolve,reject)=>{const req=indexedDB.open('vector-dj',1);req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result,tx=db.transaction('tracks'),q=tx.objectStore('tracks').get('demo-1');tx.oncomplete=()=>{db.close();resolve(q.result);};};});assert.equal(saved.musicalKey,'8A');
 $('#search').value='8A';$('#search').oninput();assert.equal(document.querySelectorAll('#tracks tr').length,1);assert.match($('#tracks').textContent,/After the last train/);
});

test('Key estimate requires explicit apply and preserves existing tag until accepted',async t=>{
 const {$,document}=await domFixture(t),old=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');globalThis.AudioContext=class extends SchedulingContext{async decodeAudioData(){const b=this.createBuffer(2,48000*12,48000),right=b.getChannelData(1),chords=[[60,64,67],[65,69,72],[67,71,74],[60,64,67]];for(let i=0;i<right.length;i++)for(const midi of chords[Math.floor(i/48000/3)])right[i]+=.16*Math.sin(2*Math.PI*440*2**((midi-69)/12)*i/48000);return b;}};t.after(()=>{if(old)Object.defineProperty(globalThis,'AudioContext',old);else delete globalThis.AudioContext;});
 await import(`../public/app.js?keySuggest=${crypto.randomUUID()}`);const file=new File([new Uint8Array([4,5,6])],'chords.wav');Object.defineProperty($('#file-input'),'files',{value:[file],configurable:true});await $('#file-input').onchange({target:$('#file-input')});const row=[...document.querySelectorAll('#tracks tr')].find(r=>r.textContent.includes('chords'));await row.querySelector('[data-deck="0"]').onclick();const input=$('#deck-a .musical-key');input.value='8A';await input.onchange({target:input});
 await $('#deck-a .key-analyze').onclick();assert.match($('#deck-a .key-suggestion').textContent,/Experimental guess C/);assert.equal(input.value,'8A');assert.equal($('#deck-a .key-apply').hidden,false);await $('#deck-a .key-apply').onclick();assert.equal(input.value,'C');assert.equal($('#deck-a .key-apply').hidden,true);
});
