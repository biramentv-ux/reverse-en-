import test from 'node:test';
import assert from 'node:assert/strict';
import {planFourDeckAlignment} from '../public/sync-schedule.js';
import {AudioEngine} from '../public/engine.js';

const track=bpm=>({bpm,duration:32,gridAnchor:0,gridBeat:1,gridOverride:false});
const leader={index:0,playing:true,position:2.1,rate:1,track:track(120)};
const followers=()=>[
  {index:1,track:track(120),position:1.6,duration:32,loop:null},
  {index:2,track:track(125),position:2.6,duration:32,loop:null},
  {index:3,track:track(130),position:3.2,duration:32,loop:{start:2,end:5}}
];
test('Four-deck planner aligns three followers to the same future audio time',()=>{
  const result=planFourDeckAlignment({leader,followers:followers(),when:12.5});
  assert.equal(result.length,3);assert.ok(result.every(x=>x.when===12.5));
  assert.ok(Math.abs(result[0].rate-1)<1e-9);
  assert.ok(Math.abs(result[1].rate-120/125)<1e-9);
  assert.ok(Math.abs(result[2].rate-120/130)<1e-9);
  assert.ok(result[2].position>=2 && result[2].position<5);
  for(const p of result)assert.ok(p.position>=0&&p.position<32);
});
test('Four-deck planner fails closed on duplicate decks and unsupported tempo',()=>{
  const bad=followers();
  bad[2]={...bad[2],index:1};
  assert.throws(()=>planFourDeckAlignment({leader,followers:bad,when:2}),/distinct/);
  const distant=followers();
  distant[2]={...distant[2],track:track(180)};
  assert.throws(()=>planFourDeckAlignment({leader,followers:distant,when:2}),/±16%/);
  assert.throws(()=>planFourDeckAlignment({leader:{...leader,playing:false},followers:followers(),when:2}),/playing leader/);
});
function stubEngine(){
  const calls=[];
  const engine=Object.create(AudioEngine.prototype);
  engine.ctx={currentTime:1,sampleRate:48000};
  engine.decks=[0,1,2,3].map(index=>({
    buffer:{duration:32},playing:index===0,started:0.6,keyLocked:false,loop:null,
    positionAtTime:()=>index===0?2.1:1.6,
    rateAtTime:()=>1,
    pause(when){calls.push({index,action:'pause',when});},
    play(when){calls.push({index,action:'play',when});}
  }));
  return {engine,calls};
}
test('Engine batch commits at one common sample-clock time only after preflight',()=>{
  const {engine,calls}=stubEngine();
  const plan=engine.syncBatch(followers().map(({index,track})=>({index,grid:track})),leader.track,0);
  assert.equal(plan.plans.length,3);
  assert.equal(calls.length,6);
  assert.ok(calls.every(event=>event.when===plan.when));
  assert.ok(Number.isInteger(Math.round(plan.when*48000)));
  const {engine:rejected,calls:events}=stubEngine();
  assert.throws(()=>rejected.syncBatch([
    {index:1,grid:track(120)},{index:2,grid:track(180)}
  ],leader.track,0),/±16%/);
  assert.equal(events.length,0,'No follower may be rescheduled on failed batch preflight');
});
