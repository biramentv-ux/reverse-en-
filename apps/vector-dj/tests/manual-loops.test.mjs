import test from 'node:test';
import assert from 'node:assert/strict';
import {AudioEngine} from '../public/engine.js';
import {mountManualLoop} from '../public/manual-loops.js';
import {writeMemory,memoryMarks} from '../public/memory-cues.js';
import {domFixture} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';

test('Manual loop validates before mutation, restarts from IN and preserves playback over exit',()=>{
  const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const deck=engine.decks[0];deck.load(ctx.createBuffer(1,480000,48000));
  deck.seek(2);deck.play();ctx.currentTime=4;
  const before=deck.source;assert.equal(deck.setLoopRegion({start:5,end:4}),false);assert.equal(deck.source,before);assert.equal(deck.position(),6);
  assert.equal(deck.setLoopRegion({start:2,end:6},{restart:true}),true);assert.equal(deck.position(),2);assert.equal(deck.playing,true);assert.equal(deck.source.loopStart,2);assert.equal(deck.source.loopEnd,6);
  ctx.currentTime=9;assert.equal(deck.position(),3);deck.setLoopRegion(null);assert.equal(deck.playing,true);assert.equal(deck.position(),3);assert.equal(deck.loop,null);
  deck.pause();deck.setLoopRegion({start:1,end:3},{restart:true});assert.equal(deck.position(),1);assert.equal(deck.playing,false);
});

test('Half and double preserve loop phase and reject out-of-range changes without mutation',()=>{
 const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const deck=engine.decks[0];deck.load(ctx.createBuffer(1,480000,48000));assert.equal(deck.resizeLoop(.5),false);
 deck.setLoopRegion({start:2,end:6},{restart:true});deck.play();ctx.currentTime=3;assert.equal(deck.position(),5);assert.equal(deck.resizeLoop(.5),true);assert.equal(deck.playing,true);assert.deepEqual(deck.loop,{start:2,end:4});assert.equal(deck.position(),3);assert.equal(deck.source.loopEnd,4);
 assert.equal(deck.resizeLoop(2),true);assert.deepEqual(deck.loop,{start:2,end:6});assert.equal(deck.position(),3);assert.equal(deck.resizeLoop(2),true);assert.deepEqual(deck.loop,{start:2,end:10});const source=deck.source;assert.equal(deck.resizeLoop(2),false);assert.equal(deck.source,source);assert.deepEqual(deck.loop,{start:2,end:10});assert.equal(deck.resizeLoop(3),false);deck.setLoopRegion(null);assert.equal(deck.reloop(),true);assert.deepEqual(deck.loop,{start:2,end:10});
});

test('IN/OUT editor uses exact or quantized positions, reports invalid OUT and resets for new tracks',async t=>{
  const {document}=await domFixture(t,'<div id="loops"></div>'),ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const deck=engine.decks[0];deck.load(ctx.createBuffer(1,480000,48000));
  const track={duration:10,bpm:120,quantize:false};let error='',changes=0;
  const ui=mountManualLoop(document.querySelector('#loops'),{getDeck:()=>deck,getTrack:()=>track,onChange:()=>changes++,onError:e=>{error=e.message;}});
  const [input,output,reloop]=document.querySelectorAll('button');input.disabled=output.disabled=reloop.disabled=false;
  output.click();assert.match(error,/IN first/);deck.seek(1.125);input.click();deck.seek(1);output.click();assert.match(error,/10 ms/);assert.equal(deck.loop,null);
  deck.seek(2.375);output.click();assert.deepEqual(deck.loop,{start:1.125,end:2.375});assert.equal(changes,1);
  deck.setLoopRegion(null);deck.seek(5);reloop.click();assert.deepEqual(deck.loop,{start:1.125,end:2.375});assert.equal(deck.position(),1.125);
  writeMemory(track,{start:deck.loop.start,end:deck.loop.end});assert.equal(memoryMarks(track)[0].end,2.375);
  deck.setLoopRegion(null);track.quantize=true;deck.seek(3.1);input.click();deck.seek(4.1);output.click();assert.deepEqual(deck.loop,{start:3,end:4});
  ui.reset();output.click();assert.match(error,/IN first/);deck.load(ctx.createBuffer(1,480000,48000));reloop.click();assert.match(error,/Create or recall a loop first/);
});

test('Actual app connects manual loops to Memory persistence and clears IN when replacing a track',async t=>{
  const {$,document}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');
  globalThis.AudioContext=SchedulingContext;t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
  await import(`../public/app.js?manual=${crypto.randomUUID()}`);await $('#tracks .load-button').onclick();
  const seek=$('#deck-a .seek');seek.value='1.125';seek.oninput({target:seek});$('#deck-a [aria-label="Set manual loop IN"]').click();seek.value='2.375';seek.oninput({target:seek});$('#deck-a [aria-label="Set manual loop OUT"]').click();
  await $('#deck-a .memory-points > button').onclick();assert.equal($('#deck-a [aria-label="Memory start seconds"]').value,'1.125');assert.equal($('#deck-a [aria-label="Memory loop end seconds"]').value,'2.375');
  await document.querySelectorAll('#tracks tr')[1].querySelector('.load-button').onclick();$('#deck-a [aria-label="Set manual loop OUT"]').click();assert.match($('#toast').textContent,/IN first/);
});

test('Actual app exposes loop resizing to MIDI and saves the changed region',async t=>{
 const {$,document}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');globalThis.AudioContext=SchedulingContext;t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
 await import(`../public/app.js?resize=${crypto.randomUUID()}`);await $('#tracks .load-button').onclick();const seek=$('#deck-a .seek');seek.value='2';seek.oninput({target:seek});$('#deck-a [aria-label="Set manual loop IN"]').click();seek.value='6';seek.oninput({target:seek});$('#deck-a [aria-label="Set manual loop OUT"]').click();
 const {midiTargets}=await import('../public/midi-targets.js'),target=midiTargets(document).find(t=>t.id==='deck.a.loopHalve');assert.equal(target.available(),true);target.run();await $('#deck-a .memory-points > button').onclick();assert.equal($('#deck-a [aria-label="Memory start seconds"]').value,'2');assert.equal($('#deck-a [aria-label="Memory loop end seconds"]').value,'4');
 $('#deck-a [aria-label="Double active loop"]').click();await $('#deck-a .memory-points > button').onclick();assert.equal(document.querySelectorAll('#deck-a [aria-label="Memory loop end seconds"]')[1].value,'6');
});
test('Fractional loop honors Quantize and can be selected using MIDI',async t=>{
 const {$,document}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');let ctx;globalThis.AudioContext=class extends SchedulingContext{constructor(){super();ctx=this;}};t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
 await import(`../public/app.js?fraction=${crypto.randomUUID()}`);await $('#tracks .load-button').onclick();const seek=$('#deck-a .seek');seek.value='1.2';seek.oninput({target:seek});await $('#deck-a .play').onclick();const {midiTargets}=await import('../public/midi-targets.js'),target=midiTargets(document).find(t=>t.id==='deck.a.loopQuarter');assert.ok(target.available());target.run();let source=ctx.sources.at(-1);assert.equal(source.loop,true);assert.equal(source.loopStart,1.2);assert.equal(source.loopEnd,1.325);assert.equal(source.started[1],1.2);$('#deck-a .loop-off').click();seek.value='1.2';seek.oninput({target:seek});await $('#deck-a .quantize').onclick();target.run();source=ctx.sources.at(-1);assert.equal(source.loopStart,1);assert.equal(source.loopEnd,1.125);assert.equal(source.started[1],1);
});
