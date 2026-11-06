import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {midiTargets} from '../public/midi-targets.js';
import {MidiRouter} from '../public/midi-router.js';

test('Synthetic MIDI operates IN, OUT and RELOOP on a loaded fourth deck',async t=>{
  const {$,document}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');let context;
  globalThis.AudioContext=class extends SchedulingContext{constructor(){super();context=this;}};t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
  await import(`../public/app.js?midiLoop=${crypto.randomUUID()}`);const targets=midiTargets(document);
  for(const id of ['a','b','c','d'])for(const name of ['loopIn','loopOut','reloop'])assert.ok(targets.find(x=>x.id===`deck.${id}.${name}`));
  const router=new MidiRouter(targets),device={id:'synthetic'};router.setMappings(['loopIn','loopOut','reloop','loopOff'].map((name,i)=>({deviceId:device.id,type:'note',channel:0,number:40+i,target:`deck.d.${name}`})));
  assert.equal(router.handle(device,[0x90,40,127]).kind,'unavailable');router.handle(device,[0x80,40,0]);
  await document.querySelectorAll('#tracks .load-button')[3].onclick();const seek=$('#deck-d .seek');
  seek.value='2';seek.oninput({target:seek});assert.equal(router.handle(device,[0x90,40,127]).kind,'applied');router.handle(device,[0x80,40,0]);
  seek.value='4';seek.oninput({target:seek});assert.equal(router.handle(device,[0x90,41,127]).kind,'applied');router.handle(device,[0x80,41,0]);
  await $('#deck-d .play').onclick();assert.equal(context.sources.at(-1).loopStart,2);assert.equal(context.sources.at(-1).loopEnd,4);
  router.handle(device,[0x90,43,127]);router.handle(device,[0x80,43,0]);assert.notEqual(context.sources.at(-1).loop,true);
  router.handle(device,[0x90,42,127]);assert.equal(context.sources.at(-1).loop,true);assert.equal(context.sources.at(-1).loopStart,2);assert.equal(context.sources.at(-1).loopEnd,4);
});

test('Synthetic MIDI navigates saved memories and pauses at their positions',async t=>{
  const {$,document}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');let context;
  globalThis.AudioContext=class extends SchedulingContext{constructor(){super();context=this;}};t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
  await import(`../public/app.js?midiMemory=${crypto.randomUUID()}`);await $('#tracks .load-button').onclick();const seek=$('#deck-a .seek');
  for(const point of [3,6]){seek.value=String(point);seek.oninput({target:seek});await $('#deck-a .memory-points > button').onclick();}
  const router=new MidiRouter(midiTargets(document)),device={id:'synthetic'};router.setMappings([{deviceId:device.id,type:'note',channel:0,number:50,target:'deck.a.memoryPrev'},{deviceId:device.id,type:'note',channel:0,number:51,target:'deck.a.memoryNext'}]);
  seek.value='1';seek.oninput({target:seek});assert.equal(router.handle(device,[0x90,51,127]).kind,'applied');router.handle(device,[0x80,51,0]);await $('#deck-a .play').onclick();assert.equal(context.sources.at(-1).started[1],3);
  assert.equal(router.handle(device,[0x90,51,127]).kind,'applied');router.handle(device,[0x80,51,0]);await $('#deck-a .play').onclick();assert.equal(context.sources.at(-1).started[1],6);
  assert.equal(router.handle(device,[0x90,50,127]).kind,'applied');await $('#deck-a .play').onclick();assert.equal(context.sources.at(-1).started[1],3);
});

test('Synthetic MIDI toggles FOLLOW and a leader transport change reports cancellation',async t=>{
  const {$,document}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');
  globalThis.AudioContext=SchedulingContext;t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
  await import(`../public/app.js?midiFollow=${crypto.randomUUID()}`);
  const targets=midiTargets(document);for(const id of ['a','b','c','d'])assert.ok(targets.find(x=>x.id===`deck.${id}.follow`));
  const router=new MidiRouter(targets),device={id:'synthetic'};router.setMappings([{deviceId:device.id,type:'note',channel:0,number:55,target:'deck.b.follow'}]);
  assert.equal(router.handle(device,[0x90,55,127]).kind,'unavailable');router.handle(device,[0x80,55,0]);
  await document.querySelector('#tracks [data-deck="0"]').onclick();await document.querySelectorAll('#tracks tr')[1].querySelector('[data-deck="1"]').onclick();
  await $('#deck-a .play').onclick();await $('#deck-b .sync').onclick();
  assert.equal(router.handle(device,[0x90,55,127]).kind,'applied');await new Promise(resolve=>setTimeout(resolve,0));assert.match($('#toast').textContent,/follows deck A tempo/);
  await $('#deck-a .play').onclick();assert.match($('#toast').textContent,/Deck B tempo follow stopped: deck A transport changed/);
});
