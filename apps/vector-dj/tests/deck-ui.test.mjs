import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';
test('Tap tempo and beat sync connect the UI to the engine with two loaded decks',async t=>{
  const {$,document}=await domFixture(t),audio=Object.getOwnPropertyDescriptor(globalThis,'AudioContext'),clock=Object.getOwnPropertyDescriptor(performance,'now');let now=0;
  globalThis.AudioContext=SchedulingContext;Object.defineProperty(performance,'now',{value:()=>now,configurable:true});
  t.after(()=>{if(audio)Object.defineProperty(globalThis,'AudioContext',audio);else delete globalThis.AudioContext;if(clock)Object.defineProperty(performance,'now',clock);else delete performance.now;});
  await import(`../public/app.js?tempo=${crypto.randomUUID()}`);
  await document.querySelector('#tracks [data-deck="0"]').onclick();await document.querySelectorAll('#tracks tr')[1].querySelector('[data-deck="1"]').onclick();
  for(now of [0,500,1000])await $('#deck-a .tap').onclick();assert.equal($('#deck-a .bpm-input').value,'120');
  await $('#deck-a .play').onclick();await $('#deck-b .sync').onclick();assert.match($('#toast').textContent,/Deck B beats aligned to A/);assert.ok(Number($('#deck-b .tempo').value)<0);
  await $('#deck-b .tempo-follow').onclick();assert.match($('#toast').textContent,/follows deck A tempo/);
  await $('#deck-b .tempo-follow').onclick();assert.match($('#toast').textContent,/tempo follow off/);
  await $('#deck-a .play').onclick();await $('#deck-b .play').onclick();
});
test('Deck UI loads real demo samples and controls transport, cues, loops, tempo and effects',async t=>{
  const {$,document}=await domFixture(t);const descriptor=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');let context;
  globalThis.AudioContext=class extends SchedulingContext{constructor(){super();context=this;}};
  t.after(()=>{if(descriptor)Object.defineProperty(globalThis,'AudioContext',descriptor);else delete globalThis.AudioContext;});
  await import(`../public/app.js?deckTest=${crypto.randomUUID()}`);
  await document.querySelector('#tracks .load-button').onclick();assert.equal($('#deck-a .deck-state').textContent,'READY');assert.equal($('#deck-a .play').disabled,false);
  await $('#deck-a .play').onclick();assert.ok(context.sources.length>0);
  await document.querySelector('#tracks .load-button').onclick();assert.match($('#toast').textContent,/Pause deck A/);
  context.currentTime=2;await $('#deck-a .play').onclick();
  await $('#deck-a [data-cue="0"]').onclick({shiftKey:false});assert.equal($('#deck-a [data-cue="0"]').classList.contains('saved'),true);
  await $('#deck-a [data-cue="0"]').onclick({shiftKey:false});await $('#deck-a [data-cue="0"]').onclick({shiftKey:true});assert.equal($('#deck-a [data-cue="0"]').classList.contains('saved'),false);
  $('#deck-a .tempo').value='8';$('#deck-a .tempo').oninput({target:$('#deck-a .tempo')});assert.equal($('#deck-a .tempo-reset').textContent,'+8.00%');$('#deck-a .tempo-reset').click();assert.equal($('#deck-a .tempo').value,'0');
  await $('#deck-a .quantize').onclick();assert.equal($('#deck-a .quantize').getAttribute('aria-pressed'),'true');
  await $('#deck-a .grid-set').onclick();await $('#deck-a .grid-right').onclick();assert.equal($('#deck-a .grid-anchor').textContent,'2.010s');await $('#deck-a .grid-left').onclick();
  $('#deck-a [data-beats="4"]').click();$('#deck-a .loop-off').click();
  $('#deck-a .fx-room').value='.5';$('#deck-a .fx-room').oninput();assert.equal($('#deck-a .fx-room-value').textContent,'50%');$('#deck-a .fx-clear').click();assert.equal($('#deck-a .fx-room-value').textContent,'0%');
  $('#deck-a .pfl').click();assert.equal($('#deck-a .pfl').getAttribute('aria-pressed'),'true');$('#deck-a .pfl').click();assert.equal($('#deck-a .pfl').getAttribute('aria-pressed'),'false');
  $('#deck-a .bpm-input').value='20';await $('#deck-a .bpm-input').onchange({target:$('#deck-a .bpm-input')});assert.match($('#toast').textContent,/between 40 and 300/);
  $('#deck-a .bpm-input').value='125';await $('#deck-a .bpm-input').onchange({target:$('#deck-a .bpm-input')});assert.equal($('#deck-a .bpm-input').value,'125');
  await $('#deck-a .sync').onclick();assert.match($('#toast').textContent,/different sync leader/);
  $('#deck-a .cue-button').click();assert.equal(context.sources.at(-1).stopped>=context.currentTime,true);
});

test('FOLLOW controls independently toggle several decks using the same leader',async t=>{
  const {$,document}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');globalThis.AudioContext=SchedulingContext;t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
  await import(`../public/app.js?multiFollow=${crypto.randomUUID()}`);const rows=document.querySelectorAll('#tracks tr');
  await rows[0].querySelector('[data-deck="0"]').onclick();await rows[1].querySelector('[data-deck="1"]').onclick();await rows[2].querySelector('[data-deck="2"]').onclick();await rows[0].querySelector('[data-deck="3"]').onclick();
  await $('#deck-a .play').onclick();for(const id of ['b','c','d']){await $(`#deck-${id} .sync`).onclick();await $(`#deck-${id} .tempo-follow`).onclick();assert.match($('#toast').textContent,/follows deck A tempo/);}
  await $('#deck-b .tempo-follow').onclick();assert.match($('#toast').textContent,/Deck B tempo follow off/);await $('#deck-c .tempo-follow').onclick();assert.match($('#toast').textContent,/Deck C tempo follow off/);await $('#deck-d .tempo-follow').onclick();assert.match($('#toast').textContent,/Deck D tempo follow off/);
});
