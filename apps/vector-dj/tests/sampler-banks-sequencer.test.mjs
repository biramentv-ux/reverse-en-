import test from 'node:test';
import assert from 'node:assert/strict';
import {mountSampler} from '../public/sampler-ui.js';
import {AudioEngine} from '../public/engine.js';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {domFixture} from './helpers/dom.mjs';

async function setup(t,saved){
  const {$,document}=await domFixture(t),ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);engine.init=async()=>{};
  if(saved)localStorage.setItem('vector-sampler-state',JSON.stringify(saved));
  const ui=mountSampler({engine,getTracks:()=>[{id:'song',title:'Sample',duration:10}],decodeTrack:async()=>ctx.createBuffer(1,480000,48000),notify:()=>{},onError:e=>{throw e;}});
  ui.refreshSources();
  const bank=b=>document.querySelectorAll('.sample-bank')[b].click();
  const state=()=>JSON.parse(localStorage.getItem('vector-sampler-state'));
  return {$,document,ctx,engine,ui,bank,state};
}

test('Banks keep their own pads and levels, and old four-pad settings load into bank A',async t=>{
  const {$,document,engine,ui,bank,state}=await setup(t,{slots:[{trackId:'song',start:0,duration:1,mode:'one-shot'},null,null,null]});
  await ui.trigger(0);assert.ok(engine.sampler.slots[0].voice);
  bank(1);assert.equal(document.querySelector('.sample-pad>span').textContent,'B1');assert.equal(document.querySelector('.sample-pad').classList.contains('loaded'),false);
  await $('#sample-load').onclick();await ui.trigger(0);assert.ok(engine.sampler.slots[4].voice);assert.ok(engine.sampler.slots[0].voice,'bank A keeps sounding');
  $('#sample-level').value='0.25';$('#sample-level').oninput();
  assert.equal(state().levels[4],.25);assert.equal(state().levels[0],1);assert.equal(state().slots[4].trackId,'song');assert.equal(state().bank,1);
  assert.equal(ui.freePad(),5);
  bank(0);assert.equal(document.querySelector('.sample-pad>span').textContent,'A1');assert.equal($('#sample-level').value,'1');
  assert.equal(ui.freePad(),1,'an assigned pad is never reported free');
  ui.stopAll();
});

test('Sequencer schedules programmed steps on the audio clock, chokes the previous hit and stops',async t=>{
  const {$,document,ctx,engine,ui,state}=await setup(t,{slots:[{trackId:'song',start:0,duration:1,mode:'one-shot'}],seqBpm:150});
  const steps=document.querySelectorAll('.seq-row:first-child .seq-step');steps[0].click();steps[1].click();assert.equal(state().pattern[0][1],true);
  const hits=[],hit=engine.sampler.hit.bind(engine.sampler);engine.sampler.hit=(i,when)=>{const voice=hit(i,when);hits.push({i,when:voice.when,voice});return voice;};
  $('#seq-play').click();while(!hits.length)await new Promise(resolve=>setImmediate(resolve));
  ctx.currentTime=hits[0].when+.05;ui.tick();
  assert.equal(hits.length,2);assert.ok(Math.abs(hits[1].when-hits[0].when-.1)<1e-9,'16th note at 150 BPM');
  assert.ok(hits[0].voice.end<=hits[1].when+.0081);
  ui.stopAll();assert.equal($('#seq-play').textContent,'▶ SEQ');assert.equal(engine.sampler.slots[0].voice,null);
});
