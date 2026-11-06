import test from 'node:test';
import assert from 'node:assert/strict';
import {beatJumpPosition,beatJumpLoop} from '../public/beatgrid.js';
import {domFixture} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {midiTargets} from '../public/midi-targets.js';
import {MidiRouter} from '../public/midi-router.js';

test('Beat jump preserves position in beat, uses tempo segments and clamps to track',()=>{
  const fixed={bpm:120},variable={bpm:120,rekordbox:{tempos:[{Inizio:'0',Bpm:'120',Metro:'4/4'},{Inizio:'2',Bpm:'150',Metro:'4/4'}]}};
  assert.equal(beatJumpPosition(fixed,1.25,4,10),3.25);assert.equal(beatJumpPosition(fixed,1.25,-4,10),0);assert.equal(beatJumpPosition(fixed,9,16,10),10);
  assert.ok(Math.abs(beatJumpPosition(variable,1,4,10)-2.8)<1e-9);assert.ok(Math.abs(beatJumpPosition(variable,2.8,-4,10)-1)<1e-9);assert.throws(()=>beatJumpPosition(fixed,1,0,10));
});
test('Loop jumps follow tempo markers and reject partial jumps at track edges',()=>{
 const fixed={bpm:120},variable={bpm:120,rekordbox:{tempos:[{Inizio:'0',Bpm:'120',Metro:'4/4'},{Inizio:'2',Bpm:'150',Metro:'4/4'}]}};
 assert.deepEqual(beatJumpLoop(fixed,{start:1,end:2},1.25,4,10),{region:{start:3,end:4},position:3.25});
 const moved=beatJumpLoop(variable,{start:1,end:1.5},1.25,4,10);assert.ok(Math.abs(moved.region.start-2.8)<1e-8);assert.ok(Math.abs(moved.region.end-3.2)<1e-8);assert.ok(Math.abs(moved.position-3)<1e-8);
 assert.throws(()=>beatJumpLoop(fixed,{start:0,end:1},.5,-4,10),/whole loop/);assert.throws(()=>beatJumpLoop(fixed,{start:8,end:9},8.5,4,10),/whole loop/);
});
test('Deck and MIDI beat jumps move an active loop without losing it',async t=>{
  const {$,document}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');let ctx;globalThis.AudioContext=class extends SchedulingContext{constructor(){super();ctx=this;}};t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
  await import(`../public/app.js?jump=${crypto.randomUUID()}`);await $('#tracks .load-button').onclick();await $('#deck-a .play').onclick();
  $('#deck-a .loop-button[data-beats="1"]').click();assert.equal(ctx.sources.at(-1).loop,true);$('#deck-a .beat-jump[data-jump-beats="4"]').click();assert.ok(Math.abs(ctx.sources.at(-1).started[1]-2)<1e-9);assert.equal(ctx.sources.at(-1).loop,true);assert.equal(ctx.sources.at(-1).loopStart,2);assert.equal(ctx.sources.at(-1).loopEnd,2.5);
  const router=new MidiRouter(midiTargets(document)),device={id:'synthetic'};router.setMappings([{deviceId:device.id,type:'note',channel:0,number:60,target:'deck.a.jumpBack4'}]);assert.equal(router.handle(device,[0x90,60,127]).kind,'applied');assert.equal(ctx.sources.at(-1).started[1],0);assert.equal(ctx.sources.at(-1).loopEnd,.5);const previousSource=ctx.sources.at(-1);router.handle(device,[0x80,60,0]);router.handle(device,[0x90,60,127]);assert.equal(ctx.sources.at(-1),previousSource);assert.match($('#toast').textContent,/whole loop/);
});
