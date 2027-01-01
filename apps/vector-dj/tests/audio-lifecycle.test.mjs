import test from 'node:test';
import assert from 'node:assert/strict';
import {AudioEngine} from '../public/engine.js';
import {SchedulingContext} from './helpers/audio-context.mjs';
function setup(){const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);return {ctx,engine,deck:engine.decks[0],buffer:ctx.createBuffer(2,480000,48000)};}
test('Sync rejects an ending leader but accepts a looped leader and non-default deck pairs',()=>{
  const {ctx,engine,buffer}=setup(),grid={bpm:120,gridAnchor:.25};
  engine.decks.forEach(d=>d.load(buffer));engine.decks[0].seek(9.99);engine.decks[0].play();
  assert.throws(()=>engine.syncTo(1,grid,grid),/ending/);
  engine.decks[0].pause();engine.decks[0].seek(0);engine.decks[0].setLoop(4,120);engine.decks[0].play();ctx.currentTime=20;
  const plan=engine.syncTo(3,grid,grid,0);assert.equal(plan.rate,1);assert.ok(plan.position>=0&&plan.position<10);assert.equal(engine.decks[3].playing,true);
  assert.throws(()=>engine.syncTo(2,{bpm:300},grid,0),/16%/);
});
test('Replacing active audio and switching loops does not let retired voices stop the current track',()=>{
  const {ctx,deck,buffer}=setup();deck.load(buffer);deck.play();const old=deck.source;ctx.currentTime=1;deck.load(buffer);deck.play();const current=deck.source;
  old.onended();assert.equal(deck.source,current);assert.equal(deck.playing,true);
  assert.equal(deck.setLoop(4,120),true);assert.equal(deck.playing,true);assert.equal(deck.source.loop,true);
  deck.seek(deck.loop.start+.1);assert.ok(deck.loop);deck.setLoop(0,120);assert.equal(deck.loop,null);assert.equal(deck.playing,true);
  for(let i=1;i<100;i++)deck.recordState(i,i,false);assert.equal(deck.timeline.length,64);assert.equal(deck.stateAt(-1),deck.timeline[0]);
});
test('Transport preserves position over pause/rate changes, restarts at EOF and retires voices',()=>{
  const {ctx,deck,buffer}=setup();deck.play();assert.equal(ctx.sources.length,0);deck.load(buffer);deck.play();const first=deck.source;deck.play();assert.equal(ctx.sources.length,1);
  ctx.currentTime=2;deck.setRate(1.1);ctx.currentTime=4;assert.ok(Math.abs(deck.position()-4.2)<1e-9);deck.pause();assert.equal(deck.playing,false);assert.ok(first.stopped>4);
  first.onended();assert.equal(deck.voices.size,0);assert.ok(Math.abs(deck.position()-4.2)<1e-9);
  deck.seek(100);assert.equal(deck.position(),10);deck.play();assert.equal(deck.offset,0);
  const final=deck.source;ctx.currentTime=14;final.onended();assert.equal(deck.playing,false);assert.equal(deck.position(),10);
  assert.throws(()=>deck.setRate(NaN));assert.throws(()=>deck.setRate(.09));assert.throws(()=>deck.setRate(2.01));deck.keyLocked=true;assert.throws(()=>deck.setRate(.7));deck.keyLocked=false;assert.throws(()=>deck.setBpm(0));deck.setBpm(128);assert.equal(deck.bpm,128);
});
test('Loops enforce full beats, wrap positions and release when seeking outside the region',()=>{
  const {ctx,deck,buffer}=setup();assert.equal(deck.setLoop(4,120),false);deck.seek(2);deck.load(buffer);deck.seek(1);assert.equal(deck.setLoop(4,120),true);assert.deepEqual(deck.loop,{start:1,end:3});deck.play();assert.equal(deck.source.loop,true);
  ctx.currentTime=3;assert.equal(deck.position(),2);deck.seek(7);assert.equal(deck.loop,null);assert.equal(deck.playing,true);deck.seek(9.9);assert.equal(deck.setLoop(4,120),false);assert.equal(deck.setLoop(0,120),true);
  deck.setCue(true);assert.equal(deck.cueSend.gain.value,1);deck.setCue(false);assert.equal(deck.cueSend.gain.value,0);
});
test('Sync rejects unavailable leaders and excessive tempo differences, then aligns a valid pair',()=>{
  const {engine,buffer}=setup(),grid={bpm:120};assert.throws(()=>engine.syncTo(0,grid,grid,0));assert.throws(()=>engine.syncTo(0,grid,grid));
  engine.decks[0].load(buffer);engine.decks[1].load(buffer);assert.throws(()=>engine.syncTo(0,grid,grid),/Play the other/);engine.decks[1].play();assert.throws(()=>engine.syncTo(0,{bpm:60},grid),/16%/);
  const plan=engine.syncTo(0,grid,grid);assert.equal(plan.rate,1);assert.equal(engine.decks[0].playing,true);assert.ok(plan.when>=.025);
});
test('Sampler copies the requested audio region and retires retriggered voices independently',()=>{
  const {engine,buffer,ctx}=setup(),s=engine.sampler;buffer.getChannelData(0)[48000]=.5;
  assert.throws(()=>s.trigger(0));assert.throws(()=>s.assign(16,buffer));assert.throws(()=>s.setVolume(2));assert.throws(()=>s.setRoute('invalid'));
  assert.deepEqual(s.assign(0,buffer,{start:1,duration:2,name:'Cut'}),{start:1,duration:2});assert.equal(s.slots[0].buffer.getChannelData(0)[0],.5);
  s.setVolume(.3);s.setRoute('headphones');assert.equal(s.masterSend.gain.value,0);assert.equal(s.cueSend.gain.value,1);s.setRoute('master');
  const old=s.trigger(0),current=s.trigger(0,1);old.source.onended();assert.equal(s.slots[0].voice,current);ctx.currentTime=2;s.stopAll();current.source.onended();assert.equal(s.slots[0].voices.size,0);s.clear(0);assert.equal(s.slots[0].buffer,null);s.stop(99);
});
