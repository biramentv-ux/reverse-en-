import test from 'node:test';
import assert from 'node:assert/strict';
import {planTempoFollow} from '../public/sync-schedule.js';
const track=tempos=>({duration:20,bpm:120,rekordbox:{tempos:tempos.map(([time,bpm])=>({Inizio:String(time),Bpm:String(bpm),Metro:'4/4'}))}});
test('Tempo schedule follows aligned marker changes on the audio clock',()=>{
  const leader=track([[0,120],[2,125]]),follower=track([[0,120],[3,125]]),plan=planTempoFollow({leader,follower,leaderPosition:0,followerPosition:0,horizon:4});
  assert.equal(plan.stopped,'horizon');assert.equal(plan.events.length,3);assert.equal(plan.events[0].rate,1);assert.equal(plan.events[1].time,2);assert.ok(Math.abs(plan.events[1].rate-125/120)<1e-12);assert.ok(Math.abs(plan.events[2].time-2.96)<1e-9);assert.equal(plan.events[2].rate,1);
});
test('Tempo schedule stops before unaligned phase jumps and unsupported speed',()=>{
  const base=track([[0,120],[4,120]]),unaligned=track([[0,120],[2.2,125]]),tooFast=track([[0,120],[2,150]]);
  assert.equal(planTempoFollow({leader:unaligned,follower:base,leaderPosition:0,followerPosition:0,horizon:5}).stopped,'phase-discontinuity');
  const plan=planTempoFollow({leader:tooFast,follower:base,leaderPosition:0,followerPosition:0,horizon:5});assert.equal(plan.stopped,'tempo-range');assert.equal(plan.at,2);
  assert.throws(()=>planTempoFollow({leader:base,follower:base,leaderPosition:.1,followerPosition:0,horizon:5}),/phases/);
  const ended=planTempoFollow({leader:base,follower:base,leaderPosition:19,followerPosition:19,horizon:5});assert.equal(ended.stopped,'end-of-track');assert.equal(ended.at,1);
});
