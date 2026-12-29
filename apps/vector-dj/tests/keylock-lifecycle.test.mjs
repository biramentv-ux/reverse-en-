import test from 'node:test';
import assert from 'node:assert/strict';
import {AudioEngine} from '../public/engine.js';
import {registerPitch,paddedPitchBuffer,pitchLatency} from '../public/pitch.js';
import {SchedulingContext} from './helpers/audio-context.mjs';
test('Worklet loading is shared per context and failed loads may be retried',async()=>{
  await assert.rejects(registerPitch({sampleRate:44100}),/48 kHz/);
  await assert.rejects(registerPitch({sampleRate:48000}),/AudioWorklet/);
  let calls=0,fail=true;const ctx={sampleRate:48000,audioWorklet:{addModule:async()=>{calls++;if(fail)throw new Error('Load failed');}}};
  await assert.rejects(registerPitch(ctx),/Load failed/);fail=false;
  await Promise.all([registerPitch(ctx),registerPitch(ctx)]);assert.equal(calls,2);
});
test('Pitch padding preserves stereo samples exactly and adds silence on both sides',()=>{
  const ctx=new SchedulingContext(),input=ctx.createBuffer(2,480,48000);input.getChannelData(0).fill(.25);input.getChannelData(1).fill(-.5);
  const result=paddedPitchBuffer(ctx,input),prefix=5760;
  for(let ch=0;ch<2;ch++){assert.deepEqual(result.getChannelData(ch).slice(prefix,prefix+480),input.getChannelData(ch));assert.ok(result.getChannelData(ch).slice(0,prefix).every(v=>v===0));assert.ok(result.getChannelData(ch).slice(prefix+480).every(v=>v===0));}
  assert.ok(pitchLatency(.84)>0);assert.ok(pitchLatency(1.16)>0);
});
test('Key lock reschedules pending starts, updates active tempo and recovers from processor failure',async t=>{
  const previous=globalThis.AudioWorkletNode;
  globalThis.AudioWorkletNode=class {
    constructor(){this.parameters=new Map(['pitch','playbackRate'].map(key=>[key,new SchedulingContext().createGain().gain]));this.port={close:()=>{this.closed=true;}};}
    connect(){} disconnect(){this.disconnected=true;}
  };
  t.after(()=>{if(previous===undefined)delete globalThis.AudioWorkletNode;else globalThis.AudioWorkletNode=previous;});
  const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const d=engine.decks[0];
  await assert.rejects(d.setKeyLock(false),/Load a track/);d.load(ctx.createBuffer(1,480000,48000));await d.setKeyLock(true);d.play();
  assert.equal(d.started,.09);await assert.rejects(d.setKeyLock(false),/Pause/);
  d.setRate(1.1);assert.equal(d.started,.09);assert.equal(d.rate,1.1);
  ctx.currentTime=1;d.setRate(.9);assert.equal(d.voice.processor.parameters.get('playbackRate').value,.9);
  const voice=d.voice;let reported;engine.onError=e=>{reported=e;};voice.processor.onprocessorerror();assert.equal(d.playing,false);assert.equal(d.keyLocked,false);assert.match(reported.message,/processor failed/);
  voice.source.onended();assert.equal(voice.processor.closed,true);assert.equal(voice.processor.disconnected,true);
  await d.setKeyLock(true);d.load(ctx.createBuffer(1,96000,48000));assert.ok(d.pitchBuffer);await d.setKeyLock(false);assert.equal(d.pitchBuffer,null);
});
test('Changing key lock during asynchronous module loading requires the deck to remain paused',async()=>{
  const ctx=new SchedulingContext();let loaded;ctx.audioWorklet.addModule=()=>new Promise(resolve=>{loaded=resolve;});
  const e=new AudioEngine();e.buildGraph(ctx);const d=e.decks[0];d.load(ctx.createBuffer(1,480000,48000));
  const change=d.setKeyLock(true);d.play();loaded();await assert.rejects(change,/Pause/);assert.equal(d.keyLocked,false);
});

test('Key lock rejects tempo changes outside its supported range while the worklet loads',async()=>{
  for(const rate of [.83,1.17]){
    const ctx=new SchedulingContext();let loaded;ctx.audioWorklet.addModule=()=>new Promise(resolve=>{loaded=resolve;});
    const e=new AudioEngine();e.buildGraph(ctx);const d=e.decks[0];d.load(ctx.createBuffer(1,48000,48000));
    const change=d.setKeyLock(true);d.setRate(rate);loaded();
    await assert.rejects(change,/within ±16%/);assert.equal(d.keyLocked,false);assert.equal(d.pitchBuffer,null);assert.equal(d.rate,rate);
    d.setRate(1);await d.setKeyLock(true);assert.equal(d.keyLocked,true);
  }
});
test('Key lock permits a valid tempo change during module loading',async()=>{
  const ctx=new SchedulingContext();let loaded;ctx.audioWorklet.addModule=()=>new Promise(resolve=>{loaded=resolve;});
  const e=new AudioEngine();e.buildGraph(ctx);const d=e.decks[0];d.load(ctx.createBuffer(1,48000,48000));
  const change=d.setKeyLock(true);d.setRate(1.16);loaded();await change;
  assert.equal(d.keyLocked,true);assert.equal(d.rate,1.16);assert.ok(d.pitchBuffer);
});
