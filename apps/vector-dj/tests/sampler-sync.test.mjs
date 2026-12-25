import test from 'node:test';
import assert from 'node:assert/strict';
import {mountSampler} from '../public/sampler-ui.js';
import {syncRate} from '../public/sampler.js';
import {AudioEngine} from '../public/engine.js';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {domFixture} from './helpers/dom.mjs';

test('Sync rate is limited to the key lock range',()=>{
  assert.equal(syncRate(132,120),1.1);assert.equal(syncRate(150,120),null);assert.equal(syncRate(120,undefined),null);
});
async function setup(t,track){
  const previous=globalThis.AudioWorkletNode,closed=[];
  globalThis.AudioWorkletNode=class{
    constructor(){const events=[];this.parameters=new Map(['pitch','playbackRate'].map(name=>[name,{value:1,cancelScheduledValues(){},setValueAtTime(value){this.value=value;}}]));this.port={close:()=>closed.push(true),events};}
    connect(){}disconnect(){}
  };
  t.after(()=>{globalThis.AudioWorkletNode=previous;});
  const {$}=await domFixture(t),ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);
  const clock={bpm:132,downbeatTime:0},notices=[];
  const ui=mountSampler({engine,getTracks:()=>[track],decodeTrack:async()=>ctx.createBuffer(1,480000,48000),notify:m=>notices.push(m),onError:e=>{throw e;},getClock:()=>clock});
  ui.refreshSources();$('#sample-sync').value='keylock';$('#sample-mode').value='loop';$('#sample-length').value='2.2';await $('#sample-load').onclick();
  return {$,ctx,engine,ui,clock,notices,closed};
}
test('Synced loop keeps whole beats, follows the leader tempo and cleans up its processor',async t=>{
  const {engine,ui,clock,closed}=await setup(t,{id:'song',title:'Sample',duration:10,bpm:120});
  await ui.trigger(0);const voice=engine.sampler.slots[0].voice;
  assert.equal(voice.rate,1.1);assert.ok(Math.abs(voice.source.loopEnd-voice.source.loopStart-2)<1e-9);assert.ok(voice.when>=.09);
  clock.bpm=114;ui.render();assert.equal(voice.rate,.95);assert.equal(voice.source.playbackRate.value,.95);assert.equal(voice.processor.parameters.get('playbackRate').value,.95);
  clock.bpm=200;ui.render();assert.equal(voice.rate,.95);
  await ui.trigger(0);assert.equal(engine.sampler.slots[0].voice,null);voice.source.onended();assert.equal(closed.length,1);
});
test('A sample without BPM plays as a plain loop and says why',async t=>{
  const {engine,ui,notices}=await setup(t,{id:'song',title:'Sample',duration:10});
  await ui.trigger(0);assert.equal(engine.sampler.slots[0].voice.sourceBpm,undefined);assert.equal(engine.sampler.slots[0].voice.source.loop,true);assert.match(notices.join(' '),/no BPM/);
});
test('A sample just short of a beat loops at the exact beat length',async t=>{
  const {ctx,engine}=await setup(t,{id:'song',title:'Sample',duration:10,bpm:120});
  engine.sampler.assign(0,ctx.createBuffer(1,480000,48000),{start:0,duration:.495});
  const voice=engine.sampler.triggerSynced(0,0,{sourceBpm:120,leaderBpm:120});
  assert.ok(Math.abs(voice.source.loopEnd-voice.source.loopStart-.5)<1e-9);
});
