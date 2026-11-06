import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture,xml,setFiles} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {exportRekordboxXml,parseRekordboxXml} from '../public/rekordbox-xml.js';
import {waveformGridLines} from '../public/beatgrid.js';

test('XML import, audio linking, segment quantize and beat loop persist the variable grid',async t=>{
  const {$,document,dom}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');let frame,context;
  globalThis.requestAnimationFrame=fn=>{frame=fn;return 1;};
  globalThis.AudioContext=class extends SchedulingContext{constructor(){super();context=this;}async decodeAudioData(){return this.createBuffer(1,480000,48000);}createAnalyser(){const node=super.createAnalyser();node.getByteTimeDomainData=data=>data.fill(128);return node;}};
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
  dom.window.HTMLCanvasElement.prototype.getContext=()=>({setTransform(){},clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fillRect(){},fillText(){}});
  await import(`../public/app.js?variable=${crypto.randomUUID()}`);
  $('#rb-text').value=xml.replace('<TEMPO Inizio="0.5" Bpm="120" Metro="4/4" Battito="1"/>','<TEMPO Inizio="0" Bpm="120" Metro="4/4" Battito="1"/><TEMPO Inizio="3.2" Bpm="150" Metro="4/4" Battito="2"/>');
  $('#rb-preview').click();await $('#rb-import').onclick();setFiles($('#rb-audio'),[new File([new Uint8Array([1,2,3])],'test.wav')]);await $('#rb-audio').onchange({target:$('#rb-audio')});
  const row=[...document.querySelectorAll('#tracks tr')].find(r=>r.textContent.includes('Тест'));await row.querySelector('.load-button').onclick();await row.querySelectorAll('.load-button')[1].onclick();
  const seek=$('#deck-a .seek');seek.value='3.61';seek.oninput({target:seek});frame();assert.match($('#deck-a .beat-readout').textContent,/150.0 BPM.*VARIABLE GRID/);
  await $('#deck-a .grid-right').onclick();assert.equal($('#deck-a .grid-anchor').textContent,'3.210s');assert.equal($('#deck-a .bpm-input').value,'150');assert.equal($('#deck-b .grid-anchor').textContent,'3.210s');assert.equal($('#deck-b .bpm-input').value,'150');
  const edited=await new Promise((resolve,reject)=>{const req=indexedDB.open('vector-dj');req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result,tx=db.transaction('tracks'),query=tx.objectStore('tracks').getAll();tx.oncomplete=()=>{db.close();resolve(query.result.find(r=>r.title==='Тест & сет'));};};});assert.equal(edited.gridBeat,2);const exported=parseRekordboxXml(exportRekordboxXml([edited]),dom.window.DOMParser);assert.equal(exported.tracks[0].rekordbox.tempos[0].Battito,'2');
  await $('#deck-a .grid-restore').onclick();frame();assert.match($('#deck-a .beat-readout').textContent,/150.0 BPM.*VARIABLE GRID/);assert.equal($('#deck-b .bpm-input').value,'120');
  await $('#deck-a .quantize').onclick();await $('#deck-a [data-cue="1"]').onclick({shiftKey:false});assert.match($('#deck-a [data-cue="1"]').title,/3.600/);
  const bpm=$('#deck-a .bpm-input');bpm.value='130';await bpm.onchange({target:bpm});frame();assert.doesNotMatch($('#deck-a .beat-readout').textContent,/VARIABLE GRID/);assert.equal($('#deck-a .grid-anchor').textContent,'3.200s');
  const afterBpm=await new Promise((resolve,reject)=>{const req=indexedDB.open('vector-dj');req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result,tx=db.transaction('tracks'),query=tx.objectStore('tracks').getAll();tx.oncomplete=()=>{db.close();resolve(query.result.find(r=>r.title==='Тест & сет'));};};});assert.equal(afterBpm.gridBeat,2);assert.equal(afterBpm.gridAnchor,3.2);assert.equal(afterBpm.bpm,130);
  await $('#deck-a .grid-restore').onclick();frame();assert.equal(bpm.value,'120');assert.match($('#deck-a .beat-readout').textContent,/150.0 BPM.*VARIABLE GRID/);
  $('#deck-a [data-beats="2"]').click();await $('#deck-a .play').onclick();const source=context.sources.at(-1);assert.ok(Math.abs(source.loopStart-3.6)<1e-9);assert.ok(Math.abs(source.loopEnd-4.4)<1e-9);
  const records=await new Promise((resolve,reject)=>{const req=indexedDB.open('vector-dj');req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result,tx=db.transaction('tracks'),query=tx.objectStore('tracks').getAll();tx.oncomplete=()=>{db.close();resolve(query.result);};};});
  const stored=records.find(r=>r.title==='Тест & сет');assert.equal(stored.rekordbox.tempos.length,2);assert.ok(Math.abs(stored.cues[1]-3.6)<1e-9);
});
test('Reloaded edited grid retains its beat number through another adjustment and XML export',async t=>{
  const {$,dom}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');globalThis.AudioContext=SchedulingContext;
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
  const track={id:'demo-1',seed:1,title:'Reload grid',artist:'',bpm:130,duration:32,cues:Array(8).fill(null),gridAnchor:3.2,gridBeat:2,gridOverride:true,location:'file:///C:/Music/reload.wav',rekordbox:{attributes:{AverageBpm:'120'},tempos:[{Inizio:'0',Bpm:'120',Metro:'4/4',Battito:'1'},{Inizio:'3.2',Bpm:'150',Metro:'4/4',Battito:'2'}]}};
  await new Promise((resolve,reject)=>{const req=indexedDB.open('vector-dj',1);req.onupgradeneeded=()=>req.result.createObjectStore('tracks',{keyPath:'id'});req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result,tx=db.transaction('tracks','readwrite');tx.objectStore('tracks').put(track);tx.oncomplete=()=>{db.close();resolve();};};});
  await import(`../public/app.js?reloadGrid=${crypto.randomUUID()}`);await $('#tracks .load-button').onclick();assert.equal($('#deck-a .grid-anchor').textContent,'3.200s');assert.equal($('#deck-a .bpm-input').value,'130');await $('#deck-a .grid-right').onclick();
  const stored=await new Promise((resolve,reject)=>{const req=indexedDB.open('vector-dj');req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result,tx=db.transaction('tracks'),query=tx.objectStore('tracks').get('demo-1');tx.oncomplete=()=>{db.close();resolve(query.result);};};});assert.equal(stored.gridBeat,2);assert.equal(stored.gridAnchor,3.21);assert.equal(waveformGridLines(stored,5).find(l=>Math.abs(l.time-3.21)<1e-9).major,false);assert.equal(parseRekordboxXml(exportRekordboxXml([stored]),dom.window.DOMParser).tracks[0].rekordbox.tempos[0].Battito,'2');
});
