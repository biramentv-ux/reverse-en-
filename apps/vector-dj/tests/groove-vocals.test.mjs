import test from 'node:test';
import assert from 'node:assert/strict';
import {AudioEngine} from '../public/engine.js';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {GrooveCircuit,barOffset} from '../public/groove-circuit.js';
import {estimateVocals} from '../public/beatgrid.js';
test('Vocal regions merge short gaps and ignore silence',()=>{
  const rate=1000,samples=new Float32Array(12000);
  samples.fill(.5,2000,4000);samples.fill(.5,4500,6000);samples.fill(.5,9000,11000);
  assert.deepEqual(estimateVocals(samples,rate),[{start:2,end:6},{start:9,end:11}]);
  assert.deepEqual(estimateVocals(new Float32Array(4000),rate),[]);
});
test('Groove bar offset follows the beat grid',()=>{
  assert.equal(barOffset({bpm:120,gridAnchor:0},2.5),.5);
  assert.equal(barOffset({bpm:120,gridAnchor:1},.5),1.5);
});
test('Groove Circuit mutes the drum stem, follows play state and restores on stop',()=>{
  const engine=new AudioEngine();engine.buildGraph(new SchedulingContext());
  const deck=engine.decks[0],make=()=>engine.ctx.createBuffer(2,48000*4,48000);
  deck.load(make());
  const circuit=new GrooveCircuit({getDeck:()=>deck,getTrack:()=>({bpm:120}),setTimer:()=>1,clearTimer:()=>{}});
  assert.throws(()=>circuit.start('house'),/stems/);
  deck.attachStems([make(),make(),make(),make()]);
  circuit.start('house');
  assert.equal(deck.stems.muted[1],true);
  assert.equal(circuit.active.source,null);
  deck.play();engine.ctx.currentTime=1;circuit.sync();
  const source=circuit.active.source;assert.ok(source);
  circuit.sync();assert.equal(circuit.active.source,source,'no restart without drift');
  deck.pause();circuit.sync();assert.equal(circuit.active.source,null);
  assert.equal(circuit.stop(),true);
  assert.equal(deck.stems.muted[1],false);
});
