import test from 'node:test';
import assert from 'node:assert/strict';
import {FluxReverseController} from '../public/flux-reverse.js';
import {Deck} from '../public/engine.js';

test('Loop roll returns to the virtual position on release',()=>{
  const deck={ctx:{currentTime:0},buffer:{duration:100},playing:true,loop:null,at:10,
    position(){return this.at;},rateAtTime:()=>1,seek(p){this.at=p;},setLoopRegion(r){this.loop=r;return true;}};
  const flux=new FluxReverseController(()=>deck);
  assert.equal(flux.beginRoll({start:10,end:10.5},'b'),true);deck.ctx.currentTime=4;flux.release('b');
  assert.equal(deck.loop,null);assert.equal(deck.at,14);
});
const fake=samples=>{const deck=Object.create(Deck.prototype);Object.assign(deck,{ctx:{currentTime:0},trim:{gain:{setTargetAtTime(v){this.value=v;}}},voices:new Set(),keyLocked:false,
  buffer:{numberOfChannels:1,getChannelData:()=>Float32Array.from({length:4000},samples)}});return deck;};
test('Auto gain targets the level but never pushes peaks past full scale',()=>{
  const quiet=fake(()=>.1);quiet.setAutoGain(true);assert.ok(Math.abs(quiet.gainDb-6)<.01);
  const peaky=fake((_,i)=>i===0?1:.05);assert.ok(Math.abs(peaky.autoGainDb())<1e-9);
  quiet.setAutoGain(false);assert.equal(quiet.gainDb,0);
});
test('Key shift needs key lock and a valid range',()=>{
  const deck=fake(()=>0);assert.throws(()=>deck.setKeyShift(2),/key lock/);
  deck.keyLocked=true;deck.setKeyShift(-3);assert.equal(deck.keyShift,-3);assert.throws(()=>deck.setKeyShift(7),/-6 to \+6/);
});
