import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';
test('Key lock UI toggles a loaded deck and releases its busy state after a rejected setting',async t=>{
  const {$,document}=await domFixture(t),descriptor=Object.getOwnPropertyDescriptor(globalThis,'AudioContext'),originalError=console.error;let context;
  globalThis.AudioContext=class extends SchedulingContext{constructor(){super();context=this;}};
  const errors=[];console.error=error=>errors.push(error);
  t.after(()=>{console.error=originalError;if(descriptor)Object.defineProperty(globalThis,'AudioContext',descriptor);else delete globalThis.AudioContext;});
  await import(`../public/app.js?keyUI=${crypto.randomUUID()}`);await document.querySelector('#tracks .load-button').onclick();
  const key=$('#deck-a .key-lock');await key.onclick();assert.equal(key.getAttribute('aria-pressed'),'true');assert.equal(key.disabled,false);assert.match($('#toast').textContent,/Key lock on/);
  await key.onclick();assert.equal(key.getAttribute('aria-pressed'),'false');assert.match($('#toast').textContent,/Key lock off/);
  context.sampleRate=44100;await key.onclick();assert.equal(key.disabled,false);assert.equal(key.getAttribute('aria-pressed'),'false');assert.match($('#toast').textContent,/48 kHz/);assert.equal(errors.length,1);
  context.sampleRate=48000;await key.onclick();assert.equal(key.getAttribute('aria-pressed'),'true');
});
