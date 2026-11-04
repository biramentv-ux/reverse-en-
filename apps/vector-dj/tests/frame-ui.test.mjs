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
