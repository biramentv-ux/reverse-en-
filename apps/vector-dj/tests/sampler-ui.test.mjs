import test from 'node:test';
import assert from 'node:assert/strict';
import {mountSampler} from '../public/sampler-ui.js';
import {AudioEngine} from '../public/engine.js';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {domFixture} from './helpers/dom.mjs';
test('Clearing or stopping while decode is pending prevents a late sample from playing',async t=>{
  const {$}=await domFixture(t),ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);let resolveDecode;
  const ui=mountSampler({engine,getTracks:()=>[{id:'song',title:'Track',duration:10}],decodeTrack:()=>new Promise(resolve=>{resolveDecode=resolve;}),notify:()=>{},onError:error=>{throw error;}});
  ui.refreshSources();const pending=$('#sample-load').onclick();while(!resolveDecode)await new Promise(resolve=>setImmediate(resolve));
  assert.equal($('.sample-pad').disabled,true);await ui.trigger(0);assert.equal(engine.sampler.slots[0].voice,null);
  await $('.sample-pad').onclick({shiftKey:true});resolveDecode(ctx.createBuffer(1,480000,48000));await pending;
  assert.equal(engine.sampler.slots[0].buffer,null);assert.equal($('.sample-pad').disabled,false);
  const load=$('#sample-load').onclick();while($('.sample-pad').disabled===false)await new Promise(resolve=>setImmediate(resolve));
  ui.stopAll();resolveDecode(ctx.createBuffer(1,480000,48000));await load;
  assert.ok(engine.sampler.slots[0].buffer);assert.equal(engine.sampler.slots[0].voice,null);
  await $('.sample-pad').onclick({shiftKey:true});
});
test('Sampler UI loads, triggers, routes, saves and clears an actual sampler assignment',async t=>{
  const {$}=await domFixture(t),ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);
  const tracks=[{id:'song',title:'My sample',duration:10}],errors=[],notices=[];
  const ui=mountSampler({engine,getTracks:()=>tracks,decodeTrack:async()=>ctx.createBuffer(2,480000,48000),notify:m=>notices.push(m),onError:e=>errors.push(e)});
  ui.refreshSources();await ui.trigger(0);assert.match(notices.pop(),/Choose a source/);
  $('#sample-start').value='1';$('#sample-length').value='2';await $('#sample-load').onclick();
  assert.equal(engine.sampler.slots[0].buffer.duration,2);assert.equal($('.sample-name').textContent,'My sample');
  await ui.trigger(0);assert.equal($('.sample-pad').getAttribute('aria-pressed'),'true');ui.stopAll();assert.equal($('.sample-pad').getAttribute('aria-pressed'),'false');
  $('#sampler-route').value='headphones';$('#sampler-route').onchange();assert.equal(engine.sampler.route,'headphones');
  $('#sampler-volume').value='.2';$('#sampler-volume').oninput();assert.equal(engine.sampler.level.gain.value,.2);
  const saved=JSON.parse(localStorage.getItem('vector-sampler-state'));assert.equal(saved.slots[0].trackId,'song');assert.equal(saved.volume,.2);
  await $('.sample-pad').onclick({shiftKey:true});assert.equal(engine.sampler.slots[0].buffer,null);assert.equal($('.sample-pad').classList.contains('loaded'),false);assert.deepEqual(errors,[]);
});
test('Failed sample decode releases the busy pad, supports retry, and validates trim',async t=>{
  const {$}=await domFixture(t),ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);let fail=true;
  const errors=[],ui=mountSampler({engine,getTracks:()=>[{id:'song',title:'Track',duration:10}],decodeTrack:async()=>{if(fail)throw new Error('Decode failed');return ctx.createBuffer(1,480000,48000);},notify:()=>{},onError:e=>errors.push(e)});
  ui.refreshSources();await $('#sample-load').onclick();assert.match(errors.pop().message,/Decode failed/);assert.equal($('.sample-pad').disabled,false);
  fail=false;await ui.trigger(0);assert.ok(engine.sampler.slots[0].voice);
  $('#sample-start').value='20';await $('#sample-load').onclick();assert.match(errors.pop().message,/start inside/);
  $('#sample-target').value='1';$('#sample-target').onchange();await ui.trigger(1);assert.equal($('#sample-target').value,'1');
});
test('Saved settings restore with lazy audio loading and report missing source tracks',async t=>{
  const {$}=await domFixture(t),ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);
  localStorage.setItem('vector-sampler-state',JSON.stringify({slots:[{trackId:'missing',start:0,duration:1}],volume:.4,route:'headphones'}));
  const ui=mountSampler({engine,getTracks:()=>[],decodeTrack:async()=>{},notify:()=>{},onError:()=>{}});ui.refreshSources();
  assert.equal($('.sample-name').textContent,'Source unavailable');assert.equal($('#sampler-volume').value,'0.4');assert.equal($('#sample-load').disabled,true);await assert.rejects(ui.trigger(0),/source is missing/);
});
