import test from 'node:test';
import assert from 'node:assert/strict';
import {quantizedSampleStart} from '../public/sampler.js';
import {mountSampler} from '../public/sampler-ui.js';
import {AudioEngine} from '../public/engine.js';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {domFixture} from './helpers/dom.mjs';

test('Quantized start lands on the next beat or bar, also before the downbeat reference',()=>{
  assert.equal(quantizedSampleStart(10.2,120,0,1),10.5);
  assert.equal(quantizedSampleStart(10.2,120,0,4),12);
  assert.equal(quantizedSampleStart(1,120,3,4),3);
  assert.equal(quantizedSampleStart(10.495,120,0,1),11);
  assert.equal(quantizedSampleStart(10.2,NaN,0,1),10.2);
});
async function setup(t,clock){
  const {$}=await domFixture(t),ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const notices=[];
  const ui=mountSampler({engine,getTracks:()=>[{id:'song',title:'Sample',duration:10}],decodeTrack:async()=>ctx.createBuffer(1,480000,48000),notify:m=>notices.push(m),onError:e=>{throw e;},getClock:()=>clock});
  ui.refreshSources();$('#sample-quantize').value='4';$('#sample-quantize').onchange();return {$,ctx,engine,ui,notices};
}
test('Pad is queued to the leader bar, persisted, and a queued loop can be cancelled',async t=>{
  const {$,engine,ui}=await setup(t,{bpm:120,downbeatTime:.5});
  $('#sample-mode').value='loop';await $('#sample-load').onclick();
  await ui.trigger(0);assert.equal(engine.sampler.slots[0].voice.when,.5);assert.equal($('.sample-pad').classList.contains('queued'),true);
  assert.equal(JSON.parse(localStorage.getItem('vector-sampler-state')).quantize,'4');
  await ui.trigger(0);assert.equal(engine.sampler.slots[0].voice,null);
});
test('A running loop stops on the bar; retrigger keeps the old voice until the bar',async t=>{
  const {$,ctx,engine,ui}=await setup(t,{bpm:120,downbeatTime:0});
  $('#sample-mode').value='loop';await $('#sample-load').onclick();
  await ui.trigger(0);const first=engine.sampler.slots[0].voice;ctx.currentTime=2.5;
  await ui.trigger(0);assert.equal(engine.sampler.slots[0].voice,first);assert.equal(first.stopAt,4);
  await ui.trigger(0);assert.notEqual(engine.sampler.slots[0].voice,first);assert.equal(engine.sampler.slots[0].voice.when,4);assert.equal(first.stopAt,4);
});
test('Without a playing leader the pad starts immediately and says why',async t=>{
  const {$,ctx,engine,ui,notices}=await setup(t,null);await $('#sample-load').onclick();
  await ui.trigger(0);assert.equal(engine.sampler.slots[0].voice.when,ctx.currentTime);assert.match(notices.at(-1),/SYNC LEADER/);
});
