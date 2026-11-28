import test from 'node:test';
import assert from 'node:assert/strict';
import {assessSyncDrift,AdaptiveSyncSupervisor} from '../public/adaptive-sync.js';
const grid=bpm=>({bpm,gridAnchor:0,gridBeat:1});
test('Adaptive sync measures wrapped beat phase and desired rate at dynamic tempo',()=>{
  const base=assessSyncDrift({leaderPosition:2,leaderRate:1,
    leaderGrid:grid(120),followerPosition:2.5,followerRate:1,
    followerGrid:grid(120)});
  assert.equal(base.supported,true);assert.equal(base.needsCorrection,false);
  const bad=assessSyncDrift({leaderPosition:2,leaderRate:1,leaderGrid:grid(120),
    followerPosition:2.55,followerRate:1,followerGrid:grid(120)});
  assert.ok(bad.phaseErrorMs>30);assert.equal(bad.needsCorrection,true);
  const rate=assessSyncDrift({leaderPosition:2,leaderRate:1,leaderGrid:grid(120),
    followerPosition:2,followerRate:1,followerGrid:grid(125)});
  assert.ok(rate.rateError>.03);assert.equal(rate.needsCorrection,true);
  const unsupported=assessSyncDrift({leaderPosition:2,leaderRate:1,leaderGrid:grid(120),
    followerPosition:2,followerRate:1,followerGrid:grid(180)});
  assert.equal(unsupported.supported,false);
});
test('Adaptive controller resynchronizes only loaded playing followers, respecting cooldown',()=>{
  const logs=[],ctx={currentTime:10};
  const states=[{track:grid(120)},{track:grid(120)},{track:grid(120)},{track:grid(120)}];
  const decks=[0,1,2,3].map((index)=>({
    buffer:{duration:40},playing:true,
    positionAtTime:()=>index===0?2:index===1?2.05:2,
    rateAtTime:()=>1
  }));
  const engine={ctx,decks,tempoFollows:new Map(),
    syncBatch:(followers,track,index)=>logs.push({followers,track,index})};
  const events=[];
  const controller=new AdaptiveSyncSupervisor({engine,getTracks:()=>states,
    getLeaderIndex:()=>0,onUpdate:e=>events.push(e)});
  assert.equal(controller.tick(),null);
  controller.start();
  assert.equal(controller.tick().corrected,1);
  assert.equal(logs[0].followers.length,1);assert.equal(logs[0].followers[0].index,1);
  assert.equal(controller.tick().reason,'cooldown');
  ctx.currentTime=11.1;
  assert.equal(controller.tick().corrected,1);
  assert.equal(controller.stats.corrections,2);
  controller.stop();assert.equal(controller.tick(),null);
});
test('Adaptive controller skips unavailable hardware and reports unsupported transitions',()=>{
 const ctx={currentTime:5},states=[{track:grid(120)},{track:grid(120)}];
 const decks=[0,1].map((index)=>({buffer:{},playing:true,
   positionAtTime:()=>index===0?2:2.1,rateAtTime:()=>1}));
 const errors=[];
 const engine={ctx,decks,tempoFollows:new Map(),
   syncBatch(){throw Error('sync preflight failed');}};
 const control=new AdaptiveSyncSupervisor({engine,getTracks:()=>states,
   getLeaderIndex:()=>0,onUpdate:e=>errors.push(e)});
 control.start();
 assert.equal(control.tick().reason,'unsupported-transition');
 assert.match(control.stats.lastError,/preflight/);
 assert.equal(errors.length,1);
});
