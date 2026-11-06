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

test('Separate outputs route master and cue independently and restore safely',async()=>{
  const ctx=new SchedulingContext();ctx.sinkId='';ctx.setSinkId=async id=>{ctx.sinkId=id;};const e=new AudioEngine();e.buildGraph(ctx);const player={volume:1,srcObject:null,sink:null,paused:false,async setSinkId(id){this.sink=id;},async play(){this.played=true;},pause(){this.paused=true;}};
  await assert.rejects(e.startSeparateOutputs('a','a',()=>player),/different/);await assert.rejects(e.startSeparateOutputs('default','b',()=>player),/specific/);assert.equal(e.outputMode,'stereo');
  await e.startSeparateOutputs('master','headphones',()=>player);assert.equal(ctx.sinkId,'master');assert.equal(player.sink,'headphones');assert.equal(player.volume,1);assert.equal(player.srcObject,e.cueStream.stream);assert.equal(e.outputMode,'dual');assert.equal(e.stereoGate.gain.value,1);assert.equal(e.splitGate.gain.value,0);assert.throws(()=>e.setOutputMode('split'),/Stop separate/);
  await e.stopSeparateOutputs();assert.equal(player.paused,true);assert.equal(player.volume,0);assert.equal(player.srcObject,null);assert.equal(ctx.sinkId,'');assert.equal(e.outputMode,'stereo');assert.equal(await e.stopSeparateOutputs(),false);
});
test('Separate output failures leave headphone output silent and routing unchanged',async()=>{
  const ctx=new SchedulingContext();ctx.setSinkId=async()=>{throw new Error('device unavailable');};const e=new AudioEngine();e.buildGraph(ctx);const player={volume:1,srcObject:null,async setSinkId(){},async play(){},pause(){this.paused=true;}};
  await assert.rejects(e.startSeparateOutputs('master','headphones',()=>player),/device unavailable/);assert.equal(player.volume,0);assert.equal(player.paused,true);assert.equal(player.srcObject,null);assert.equal(e.cuePlayer,null);assert.equal(e.outputMode,'stereo');assert.equal(e.outputSwitching,false);
});
test('If returning the master fails, cue still stops and the selected master is retained',async()=>{
  const ctx=new SchedulingContext();ctx.setSinkId=async id=>{if(!id)throw new Error('offline');};const e=new AudioEngine();e.buildGraph(ctx);const player={volume:1,srcObject:null,async setSinkId(){},async play(){},pause(){this.paused=true;}};
  await e.startSeparateOutputs('master','headphones',()=>player);await assert.rejects(e.stopSeparateOutputs(),/could not return/);assert.equal(player.volume,0);assert.equal(player.paused,true);assert.equal(e.cuePlayer,null);assert.equal(e.outputMode,'stereo');assert.equal(e.masterSinkId,'master');
});

test('A failure after switching master restores the prior output and silences cue',async()=>{
 const ctx=new SchedulingContext();ctx.sinkId='';ctx.setSinkId=async id=>{ctx.sinkId=id;};const engine=new AudioEngine();engine.buildGraph(ctx);let level=0;const player={srcObject:null,async setSinkId(){},async play(){},pause(){this.paused=true;},get volume(){return level;},set volume(value){if(value===1)throw new Error('cannot unmute');level=value;}};
 await assert.rejects(engine.startSeparateOutputs('master','headphones',()=>player),/cannot unmute/);assert.equal(level,0);assert.equal(player.paused,true);assert.equal(player.srcObject,null);assert.equal(ctx.sinkId,'');assert.equal(engine.cuePlayer,null);assert.equal(engine.outputMode,'stereo');
});

test('Switching from split mutes the split signal before the master device changes',async()=>{
 const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);engine.setOutputMode('split');ctx.setSinkId=async id=>{if(id==='master')assert.equal(engine.splitGate.gain.value,0);};const player={volume:1,srcObject:null,async setSinkId(){},async play(){},pause(){}};
 await engine.startSeparateOutputs('master','headphones',()=>player);assert.equal(engine.outputMode,'dual');await engine.stopSeparateOutputs();
});

test('Headphone mix blends PFL and master without routing back into the recording',()=>{
 const e=new AudioEngine();e.setCueMix(.25);const ctx=new SchedulingContext();e.buildGraph(ctx);assert.equal(e.cuePflMix.gain.value,.75);assert.equal(e.cueMasterMix.gain.value,.25);assert.ok(e.cueBus.connections.some(([node])=>node===e.cuePflMix));assert.ok(e.meter.connections.some(([node])=>node===e.cueMasterMix));assert.ok(!e.cueVolume.connections.some(([node])=>node===e.master||node===e.recordBus));
 e.setCueMix(1);assert.equal(e.cuePflMix.gain.value,0);assert.equal(e.cueMasterMix.gain.value,1);for(const bad of [-1,2,NaN])assert.throws(()=>e.setCueMix(bad));assert.equal(e.cueMix,1);
});
