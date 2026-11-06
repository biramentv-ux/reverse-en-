import test from 'node:test';
import assert from 'node:assert/strict';
import {pulseEdges} from '../public/keylock-metrics.js';
import {Deck,AudioEngine} from '../public/engine.js';
import {SchedulingContext} from './helpers/audio-context.mjs';
test('transient detector groups pulse-internal edges but preserves an actual extra pulse',()=>{
  const sr=1000,data=new Float32Array(3000);for(const i of [500,502,1000,1500,1600])data[i]=.5;
  const result=pulseEdges(data,sr,0,3);assert.deepEqual(result.times,[500,1000,1500,1600]);assert.equal(result.secondaryEdges,1);
});
test('deck clock applies future rate changes at audible time and cancels replaced future state',()=>{
  const deck=Object.create(Deck.prototype);deck.buffer={duration:100};deck.rate=1;deck.loop=null;deck.timeline=[{at:0,offset:2,rate:1,playing:true,loop:null}];
  deck.recordState(10,12,true,1.16);
  assert.equal(deck.positionAtTime(9),11);assert.equal(deck.rateAtTime(9),1);assert.equal(deck.positionAtTime(10),12);assert.equal(deck.rateAtTime(10),1.16);assert.ok(Math.abs(deck.positionAtTime(15)-17.8)<1e-10);
  deck.recordState(8,10,false,1);assert.equal(deck.positionAtTime(15),10);assert.equal(deck.timeline.length,2);
});
test('scheduled deck start holds its cue position until the audible start',()=>{
  const deck=Object.create(Deck.prototype);deck.buffer={duration:10};deck.rate=1;deck.loop=null;deck.timeline=[{at:0,offset:1,rate:1,playing:false,loop:null}];
  deck.recordState(.115,1,true);assert.equal(deck.positionAtTime(.1),1);assert.ok(Math.abs(deck.positionAtTime(.215)-1.1)<1e-10);
});
test('Scheduled tempo changes keep the deck clock correct and cancel on manual control',()=>{
  const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const deck=engine.decks[0];deck.load(ctx.createBuffer(1,480000,48000));deck.play();
  deck.scheduleRateChanges([{time:1,rate:1.1},{time:3,rate:.9}]);assert.ok(Math.abs(deck.positionAtTime(2)-2.1)<1e-9);assert.ok(Math.abs(deck.positionAtTime(4)-4.1)<1e-9);assert.equal(deck.rateAtTime(4),.9);
  ctx.currentTime=2;deck.setRate(1);assert.ok(Math.abs(deck.positionAtTime(4)-4.1)<1e-9);assert.equal(deck.rateAtTime(4),1);assert.equal(deck.source.playbackRate.events.some(event=>event.time===3),false);
  deck.scheduleRateChanges([{time:3,rate:.9}]);ctx.currentTime=4;deck.pause();assert.equal(deck.rate,.9);assert.ok(Math.abs(deck.position()-4)<1e-9);
});
test('Invalid or unsupported scheduled changes do not mutate a deck',()=>{
  const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const deck=engine.decks[0];deck.load(ctx.createBuffer(1,480000,48000));deck.play();const before=JSON.stringify(deck.timeline);
  for(const events of [[],[{time:1,rate:2}],[{time:2,rate:1},{time:1,rate:1}],[{time:11,rate:1}]])assert.throws(()=>deck.scheduleRateChanges(events));assert.equal(JSON.stringify(deck.timeline),before);deck.keyLocked=true;assert.throws(()=>deck.scheduleRateChanges([{time:1,rate:1}]));
});
test('Seek, loop changes and track replacement retire future tempo schedules',()=>{
  const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const buffer=ctx.createBuffer(1,480000,48000),deck=engine.decks[0];deck.load(buffer);deck.play();deck.scheduleRateChanges([{time:1,rate:1.1},{time:3,rate:.9}]);ctx.currentTime=2;
  const old=deck.source;deck.seek(4);assert.notEqual(deck.source,old);assert.equal(deck.rate,1.1);assert.equal(deck.rateAtTime(4),1.1);assert.ok(Math.abs(deck.positionAtTime(4)-6.2)<1e-9);
  deck.scheduleRateChanges([{time:3,rate:.9}]);deck.setLoopRegion({start:4,end:6});assert.equal(deck.rateAtTime(4),1.1);assert.equal(deck.source.loop,true);
  deck.load(buffer);assert.equal(deck.rate,1);assert.equal(deck.rateAtTime(4),1);assert.equal(deck.playing,false);
});
test('Natural end and BPM updates use the currently audible scheduled rate',()=>{
  const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const deck=engine.decks[0];deck.load(ctx.createBuffer(1,480000,48000));deck.play();deck.scheduleRateChanges([{time:1,rate:1.1}]);ctx.currentTime=2;deck.setBpm(120);assert.ok(Math.abs(deck.fx.delay.delayTime.value-60/132*deck.fx.beats)<1e-9);deck.source.onended();assert.equal(deck.rate,1.1);assert.equal(deck.rateAtTime(3),1.1);
});
test('Echo timing follows scheduled source tempo and preserves future changes after a live BPM update',()=>{
  const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const deck=engine.decks[0];deck.load(ctx.createBuffer(1,480000,48000));deck.play();
  deck.scheduleRateChanges([{time:1,rate:1.1,followerBpm:120},{time:3,rate:1,followerBpm:125}]);const params=()=>deck.fx.delay.delayTime.events;
  assert.ok(params().some(e=>e.time===1&&Math.abs(e.value-60/132*.5)<1e-9));assert.ok(params().some(e=>e.time===3&&Math.abs(e.value-60/125*.5)<1e-9));
  ctx.currentTime=2;deck.setBpm(120);assert.ok(params().some(e=>e.time===3&&Math.abs(e.value-60/125*.5)<1e-9));deck.setRate(1);assert.equal(params().some(e=>e.time===3),false);
});

test('Tempo follow cancels future follower automation when either transport changes',()=>{
  const make=()=>{const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const buffer=ctx.createBuffer(1,480000,48000);for(const deck of engine.decks.slice(0,2)){deck.load(buffer);deck.play();}return {ctx,engine};};
  const grid=tempos=>({bpm:120,rekordbox:{tempos:tempos.map(([time,bpm])=>({Inizio:String(time),Bpm:String(bpm),Metro:'4/4'}))}});
  for(const action of ['leaderSeek','leaderRate','followerPause']){
    const {ctx,engine}=make(),follower=engine.decks[0],leader=engine.decks[1];
    const plan=engine.startTempoFollow(0,grid([[0,120],[3,125]]),grid([[0,120],[2,125]]));assert.equal(plan.stopped,'end-of-track');assert.ok(follower.source.playbackRate.events.some(e=>e.time===2));
    ctx.currentTime=1;if(action==='leaderSeek')leader.seek(4);else if(action==='leaderRate')leader.setRate(1.02);else follower.pause();
    assert.equal(engine.tempoFollows.size,0);if(follower.source)assert.equal(follower.source.playbackRate.events.some(e=>e.time===2),false);
  }
});
test('Tempo follow rejects discontinuous grids before changing follower automation',()=>{
  const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const buffer=ctx.createBuffer(1,480000,48000);for(const deck of engine.decks.slice(0,2)){deck.load(buffer);deck.play();}
  const grid=tempos=>({bpm:120,rekordbox:{tempos:tempos.map(([time,bpm])=>({Inizio:String(time),Bpm:String(bpm),Metro:'4/4'}))}}),follower=engine.decks[0],before=JSON.stringify(follower.timeline);
  assert.throws(()=>engine.startTempoFollow(0,grid([[0,120],[4,120]]),grid([[0,120],[2.2,125]])),/cannot be followed/);assert.equal(JSON.stringify(follower.timeline),before);assert.equal(engine.tempoFollows.size,0);
});

test('Three decks can follow one leader and changing a follower only cancels its own schedule',()=>{
  const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const buffer=ctx.createBuffer(1,480000,48000);for(const deck of engine.decks){deck.load(buffer);deck.play();}
  const grid=tempos=>({bpm:120,rekordbox:{tempos:tempos.map(([time,bpm])=>({Inizio:String(time),Bpm:String(bpm),Metro:'4/4'}))}}),leader=grid([[0,120],[2,125]]),follower=grid([[0,120],[3,125]]);
  for(const i of [1,2,3])engine.startTempoFollow(i,follower,leader,0);assert.equal(engine.tempoFollows.size,3);
  ctx.currentTime=1;engine.decks[1].seek(4);assert.equal(engine.tempoFollows.size,2);assert.equal(engine.decks[2].source.playbackRate.events.some(e=>e.time===2),true);assert.equal(engine.decks[3].source.playbackRate.events.some(e=>e.time===2),true);
  engine.decks[0].setRate(1.02);assert.equal(engine.tempoFollows.size,0);for(const i of [2,3])assert.equal(engine.decks[i].source.playbackRate.events.some(e=>e.time===2),false);
});
test('A follower cannot lead another deck or follow two leaders',()=>{
  const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const buffer=ctx.createBuffer(1,480000,48000);for(const deck of engine.decks){deck.load(buffer);deck.play();}
  const grid={bpm:120};engine.startTempoFollow(1,grid,grid,0);assert.throws(()=>engine.startTempoFollow(1,grid,grid,2),/already following/);assert.throws(()=>engine.startTempoFollow(0,grid,grid,2),/cannot also be a leader/);assert.throws(()=>engine.startTempoFollow(2,grid,grid,1),/scheduled leader changes|cannot also be a leader/);assert.equal(engine.tempoFollows.size,1);
});
