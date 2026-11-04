import test from 'node:test';
import assert from 'node:assert/strict';
import {AudioEngine} from '../public/engine.js';
import {SchedulingContext} from './helpers/audio-context.mjs';
test('Invalid master and cue levels preserve the last valid value before and after audio initialization',()=>{
  const e=new AudioEngine();
  for(const initialized of [false,true]){
    if(initialized)e.buildGraph(new SchedulingContext());
    e.setMaster('0.4');e.setCueLevel('0.3');
    for(const value of [NaN,Infinity,-Infinity,-.1,1.1,'invalid']){
      assert.throws(()=>e.setMaster(value),/between 0 and 1/);assert.throws(()=>e.setCueLevel(value),/between 0 and 1/);
      assert.equal(e.masterLevel,.4);assert.equal(e.cueLevel,.3);
      if(initialized){assert.equal(e.master.gain.value,.4);assert.equal(e.cueVolume.gain.value,.3);}
    }
    e.setMaster(0);e.setCueLevel(1);assert.equal(e.masterLevel,0);assert.equal(e.cueLevel,1);
  }
});
test('Initialization reuses the context, rejects a suspended device and supports contexts without recording',async t=>{
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');let instances=0;
  globalThis.AudioContext=class extends SchedulingContext {constructor(){super();instances++;this.createMediaStreamDestination=undefined;}};
  t.after(()=>{if(descriptor)Object.defineProperty(globalThis,'AudioContext',descriptor);else delete globalThis.AudioContext;});
  const e=new AudioEngine();await e.init();await e.init();assert.equal(instances,1);assert.equal(e.recordBus,null);
  assert.throws(()=>e.buildGraph(new SchedulingContext()),/already initialized/);
  e.ctx.state='suspended';await assert.rejects(e.init(),/suspended/);e.ctx.state='running';await e.init();
  e.setOutputMode('split');assert.equal(e.stereoGate.gain.value,0);assert.equal(e.splitGate.gain.value,1);
  e.setOutputMode('stereo');assert.equal(e.stereoGate.gain.value,1);assert.equal(e.splitGate.gain.value,0);assert.throws(()=>e.setOutputMode('invalid'));
});
