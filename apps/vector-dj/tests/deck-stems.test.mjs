import test from 'node:test';
import assert from 'node:assert/strict';
import {AudioEngine} from '../public/engine.js';
import {orderStemFiles} from '../public/deck-stems-ui.js';
import {SchedulingContext} from './helpers/audio-context.mjs';

function setup(){
  const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const deck=engine.decks[0];
  deck.load(ctx.createBuffer(2,96000,48000));
  const stems=[1,2,3,4].map(value=>{const b=ctx.createBuffer(1,96000,48000);b.getChannelData(0).fill(value/10);return b;});
  return {ctx,deck,stems};
}
test('Stems play as one 8-channel source and follow mute, solo and level live',()=>{
  const {deck,stems}=setup();deck.attachStems(stems);deck.play();
  assert.equal(deck.source.buffer.numberOfChannels,8);assert.ok(Math.abs(deck.source.buffer.getChannelData(3)[0]-.2)<1e-6);
  const gains=()=>deck.voice.stemGains.map(node=>node.gain.value);
  deck.setStem(0,{muted:true});assert.deepEqual(gains(),[0,0,1,1,1,1,1,1]);
  deck.setStem(1,{solo:true});assert.deepEqual(gains(),[0,0,1,1,0,0,0,0]);
  deck.setStem(1,{solo:false,level:.5});assert.deepEqual(gains(),[0,0,.5,.5,1,1,1,1]);
  deck.seek(1);assert.deepEqual(gains(),[0,0,.5,.5,1,1,1,1]);
});
test('Stems need a paused deck and a matching length, and a new track drops them',()=>{
  const {ctx,deck,stems}=setup();
  assert.throws(()=>deck.attachStems([...stems.slice(0,3),ctx.createBuffer(1,48000,48000)]),/as long as/);
  deck.play();assert.throws(()=>deck.attachStems(stems),/Pause/);deck.pause();
  deck.attachStems(stems);deck.load(ctx.createBuffer(2,96000,48000));assert.equal(deck.stems,null);
  deck.play();assert.equal(deck.source.buffer,deck.buffer);
});
test('Stem files are ordered by role name, otherwise by selection',()=>{
  const files=names=>names.map(name=>({name}));
  assert.deepEqual(orderStemFiles(files(['x_bass.wav','x_Vocals.wav','x_other.wav','x_drums.wav'])).map(f=>f.name),['x_Vocals.wav','x_drums.wav','x_bass.wav','x_other.wav']);
  assert.deepEqual(orderStemFiles(files(['1','2','3','4'])).map(f=>f.name),['1','2','3','4']);
  assert.throws(()=>orderStemFiles(files(['1'])),/four/);
});
