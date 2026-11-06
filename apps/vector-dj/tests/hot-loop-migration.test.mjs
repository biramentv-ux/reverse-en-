import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {migrateLegacyHotLoops} from '../public/hot-loops.js';
import {exportRekordboxXml} from '../public/rekordbox-xml.js';
import {domFixture} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';

test('Legacy loops migrate only into vacant, unambiguous valid slots',()=>{
 const track={duration:10,cues:[null,7,null,null,null,null,null,null],rekordbox:{marks:[{Type:'4',Num:'0',Start:'1,25',End:'3'}, {Type:'4',Num:'1',Start:'1',End:'3'}, {Type:'4',Num:'2',Start:'1',End:'3'},{Type:'0',Num:'2',Start:'2'}, {Type:'4',Num:'3',Start:'1',End:'11'}, {Type:'4',Num:'4',Start:'',End:'3'}, {Type:'4',Num:'5',Start:'1',End:'3'},{Type:'4',Num:'5',Start:'2',End:'4'}, {Type:'4',Num:'6',Start:'1',End:'3'},{Type:'9',Num:'06',Start:'1'}]}};
 const before=JSON.stringify(track.rekordbox);assert.equal(migrateLegacyHotLoops(track),true);assert.deepEqual(track.hotLoops[0],{start:1.25,end:3});assert.equal(track.cues[0],1.25);assert.equal(track.cues[1],7);assert.ok(track.hotLoops.slice(1).every(x=>x===null));assert.equal(JSON.stringify(track.rekordbox),before);
 track.hotLoops[0]=null;track.cues[0]=null;assert.equal(migrateLegacyHotLoops(track),false);assert.equal(track.cues[0],null);
});

test('Legacy stored loop loads, exports and stays deleted after reload',async t=>{
 const {$,document}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');globalThis.AudioContext=SchedulingContext;t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
 const original={id:'demo-1',seed:1,title:'Legacy',artist:'Test',duration:32,bpm:120,cues:Array(8).fill(null),location:'file:///C:/legacy.wav',rekordbox:{marks:[{Type:'4',Num:'0',Start:'2',End:'4',Name:'Old loop'}]}};
 await new Promise((resolve,reject)=>{const request=indexedDB.open('vector-dj',1);request.onupgradeneeded=()=>request.result.createObjectStore('tracks',{keyPath:'id'});request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,tx=db.transaction('tracks','readwrite');tx.objectStore('tracks').put(original);tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};});
 const boot=()=>import(`../public/app.js?legacyLoop=${crypto.randomUUID()}`);await boot();await $('#tracks .load-button').onclick();const pad=$('#deck-a [data-cue="0"]');assert.match(pad.title,/Loop 2\.000–4\.000/);await pad.onclick({shiftKey:true});
 const stored=await new Promise((resolve,reject)=>{const req=indexedDB.open('vector-dj',1);req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result,tx=db.transaction('tracks'),get=tx.objectStore('tracks').get('demo-1');get.onsuccess=()=>resolve(get.result);tx.oncomplete=()=>db.close();};});
 assert.equal(stored.cues[0],null);assert.equal(stored.managedHotLoops[0],true);assert.doesNotMatch(exportRekordboxXml([stored]),/Old loop/);
 const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');document.documentElement.innerHTML=html.replace(/^.*?<html[^>]*>/s,'').replace(/<\/html>.*$/s,'');await boot();await $('#tracks .load-button').onclick();assert.match($('#deck-a [data-cue="0"]').title,/Click to set cue/);
});
