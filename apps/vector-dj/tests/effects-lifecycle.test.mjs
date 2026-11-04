import test from 'node:test';
import assert from 'node:assert/strict';
import {DeckEffects} from '../public/effects.js';
import {SchedulingContext} from './helpers/audio-context.mjs';
test('Effect controls clamp finite amounts, reject invalid input and preserve settings when clearing tails',()=>{
  const ctx=new SchedulingContext(),fx=new DeckEffects(ctx);fx.setAmounts(2,-1);assert.equal(fx.echo,1);assert.equal(fx.room,0);
  assert.throws(()=>fx.setAmounts(NaN,.5),/Invalid effect/);assert.throws(()=>fx.setAmounts(.5,Infinity),/Invalid effect/);assert.equal(fx.echo,1);assert.equal(fx.room,0);
  fx.setAmounts(.4,.5);fx.setTiming(100,1,2);assert.equal(fx.delay.delayTime.value,.6);assert.equal(fx.delay.delayTime.events.at(-1).time,2);
  const old=fx.nodes.slice();fx.clear();assert.ok(old.every(node=>node.connections.length===0));assert.equal(fx.echo,.4);assert.equal(fx.room,.5);assert.equal(fx.delay.delayTime.value,.6);
  assert.equal(fx.echoSend.gain.value,1);assert.equal(fx.roomSend.gain.value,1);fx.setAmounts(0,0);assert.equal(fx.echoSend.gain.value,0);assert.equal(fx.roomSend.gain.value,0);
  fx.setTiming(120);assert.equal(fx.delay.delayTime.value,.5);assert.throws(()=>fx.setTiming(1,1),/eight seconds/);assert.equal(fx.bpm,120);
});
