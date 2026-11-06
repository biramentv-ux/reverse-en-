import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';
test('Animation frame updates waveform commands, meters, playback state and suspended status',async t=>{
  const {$,document,dom}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');let callback,context,draws=0;
  globalThis.requestAnimationFrame=fn=>{callback=fn;return 1;};
  globalThis.AudioContext=class extends SchedulingContext{constructor(){super();context=this;}createAnalyser(){const node=super.createAnalyser();node.getByteTimeDomainData=data=>data.fill(160);return node;}};
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
  const drawing={setTransform(){},clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fillRect(){draws++;},fillText(){}};
  dom.window.HTMLCanvasElement.prototype.getContext=()=>drawing;
  await import(`../public/app.js?frame=${crypto.randomUUID()}`);callback();
  for(const canvas of document.querySelectorAll('canvas')){Object.defineProperty(canvas,'clientWidth',{value:300});Object.defineProperty(canvas,'clientHeight',{value:100});}
  await document.querySelector('#tracks .load-button').onclick();await $('#deck-a .play').onclick();context.currentTime=2;
  await $('#deck-a [data-cue="0"]').onclick({shiftKey:false});$('#deck-a [data-beats="4"]').click();callback();
  assert.ok(draws>100);assert.equal($('#deck-a .deck-state').textContent,'PLAYING');assert.equal($('#deck-a .play').getAttribute('aria-pressed'),'true');assert.ok(Number($('#master-meter').value)>0);assert.match($('#status-detail').textContent,/48.0 kHz/);assert.equal($('#deck-a [data-beats="4"]').getAttribute('aria-pressed'),'true');
  await $('#deck-a .play').onclick();callback();assert.equal($('#deck-a .deck-state').textContent,'READY');
  context.state='suspended';callback();assert.match($('#audio-status').textContent,/AUDIO SUSPENDED/);
});
test('Echo timing follows the active XML tempo segment after seeking and division changes',async t=>{
  const {$,dom}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');let callback,context;
  globalThis.requestAnimationFrame=fn=>{callback=fn;return 1;};
  globalThis.AudioContext=class extends SchedulingContext{constructor(){super();context=this;this.delays=[];}createDelay(){const node=super.createDelay();this.delays.push(node);return node;}createAnalyser(){const node=super.createAnalyser();node.getByteTimeDomainData=data=>data.fill(128);return node;}};
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
  dom.window.HTMLCanvasElement.prototype.getContext=()=>({setTransform(){},clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fillRect(){},fillText(){}});
  await new Promise((resolve,reject)=>{const request=indexedDB.open('vector-dj',1);request.onupgradeneeded=()=>request.result.createObjectStore('tracks',{keyPath:'id'});request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,tx=db.transaction('tracks','readwrite');tx.objectStore('tracks').put({id:'demo-1',seed:1,title:'Variable',duration:32,bpm:120,cues:[],rekordbox:{tempos:[{Inizio:'0',Bpm:'120',Metro:'4/4'},{Inizio:'3',Bpm:'150',Metro:'4/4'}]}});tx.oncomplete=()=>{db.close();resolve();};};});
  await import(`../public/app.js?dynamicfx=${crypto.randomUUID()}`);await $('#tracks .load-button').onclick();callback();
  const delay=context.delays.at(-1),seek=$('#deck-a .seek');seek.value='4';seek.oninput({target:seek});callback();
  assert.ok(Math.abs(delay.delayTime.value-.2)<1e-9);
  const division=$('#deck-a .fx-division');division.value='1';division.onchange();assert.ok(Math.abs(delay.delayTime.value-.4)<1e-9);
  seek.value='1';seek.oninput({target:seek});callback();assert.ok(Math.abs(delay.delayTime.value-.5)<1e-9);
});
