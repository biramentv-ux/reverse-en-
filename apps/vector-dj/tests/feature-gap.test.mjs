import test from 'node:test';
import assert from 'node:assert/strict';
import {AudioEngine} from '../public/engine.js';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {nextBeat} from '../public/beatgrid.js';
import {memoryToHotCues} from '../public/memory-cues.js';
test('Next grid beat and downbeat',()=>{
  assert.deepEqual(nextBeat({bpm:120,gridAnchor:0},.6),{position:1,downbeat:false});
  assert.deepEqual(nextBeat({bpm:120,gridAnchor:0},1.9),{position:2,downbeat:true});
});
test('Memory cues fill only free Hot Cue slots',()=>{
  const cues=Array(16).fill(null);cues[0]=1;
  const track={duration:60,cues,rekordbox:{marks:[{Num:'-1',Type:'0',Start:'1'},{Num:'-1',Type:'0',Start:'8'}]}};
  assert.equal(memoryToHotCues(track),1);
  assert.deepEqual(track.cues.slice(0,3),[1,8,null]);
  assert.equal(memoryToHotCues(track),0);
});
test('Beat sync uses half or double tempo, and censor survives gain changes',()=>{
  const engine=new AudioEngine(),ctx=new SchedulingContext();engine.buildGraph(ctx);
  for(const deck of engine.decks.slice(0,2))deck.load(ctx.createBuffer(2,48000*20,48000));
  engine.decks[1].play();ctx.currentTime=1;
  assert.throws(()=>engine.syncTo(0,{bpm:87,gridAnchor:0},{bpm:174,gridAnchor:0},1),/16%/);
  engine.decks[0].halfDoubleSync=true;
  const plan=engine.syncTo(0,{bpm:87,gridAnchor:0},{bpm:174,gridAnchor:0},1);
  assert.ok(Math.abs(plan.rate-1)<1e-9);
  const deck=engine.decks[0];
  deck.setCensored(true);deck.setGainDb(3);assert.equal(deck.censored,true);
  deck.setCensored(false);assert.equal(deck.censored,false);
});
