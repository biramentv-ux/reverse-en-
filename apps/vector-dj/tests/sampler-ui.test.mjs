import test from 'node:test';
import assert from 'node:assert/strict';
import {mountSampler} from '../public/sampler-ui.js';
import {AudioEngine} from '../public/engine.js';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {domFixture} from './helpers/dom.mjs';
import {midiTargets} from '../public/midi-targets.js';
import {MidiRouter} from '../public/midi-router.js';
test('Gate MIDI note release and disconnect stop playback without affecting other modes',async t=>{
  const {$,document}=await domFixture(t),ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);
  const ui=mountSampler({engine,getTracks:()=>[{id:'song',title:'Sample',duration:10}],decodeTrack:async()=>ctx.createBuffer(1,480000,48000),notify:()=>{},onError:e=>{throw e;}});ui.refreshSources();$('#sample-mode').value='gate';await $('#sample-load').onclick();
  const router=new MidiRouter(midiTargets(document)),device={id:'controller'};router.setMappings([{deviceId:device.id,type:'note',channel:0,number:48,target:'sampler.pad1'}]);
  router.handle(device,[0x90,48,127]);await new Promise(resolve=>setImmediate(resolve));assert.ok(engine.sampler.slots[0].voice);
  router.handle(device,[0x80,48,0]);assert.equal(engine.sampler.slots[0].voice,null);
  router.handle(device,[0x90,48,127]);await new Promise(resolve=>setImmediate(resolve));assert.ok(engine.sampler.slots[0].voice);router.resetInput(device.id);assert.equal(engine.sampler.slots[0].voice,null);
  $('#sample-mode').value='one-shot';$('#sample-mode').onchange();router.handle(device,[0x90,48,127]);await new Promise(resolve=>setImmediate(resolve));router.handle(device,[0x80,48,0]);assert.ok(engine.sampler.slots[0].voice);
});
test('Gate ignores release from an older MIDI control or pointer after a different control retriggers it',async t=>{
  const {$,document}=await domFixture(t),ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);
  const ui=mountSampler({engine,getTracks:()=>[{id:'song',title:'Sample',duration:10}],decodeTrack:async()=>ctx.createBuffer(1,480000,48000),notify:()=>{},onError:e=>{throw e;}});ui.refreshSources();$('#sample-mode').value='gate';await $('#sample-load').onclick();
  const router=new MidiRouter(midiTargets(document)),device={id:'controller'};router.setMappings([{deviceId:device.id,type:'note',channel:0,number:48,target:'sampler.pad1'},{deviceId:device.id,type:'note',channel:0,number:49,target:'sampler.pad1'}]);
  router.handle(device,[0x90,48,127]);await new Promise(resolve=>setImmediate(resolve));router.handle(device,[0x90,49,127]);await new Promise(resolve=>setImmediate(resolve));const second=engine.sampler.slots[0].voice;router.handle(device,[0x80,48,0]);assert.equal(engine.sampler.slots[0].voice,second);
  const pad=$('.sample-pad');pad.onpointerdown({button:0,shiftKey:false,pointerId:3});await new Promise(resolve=>setImmediate(resolve));const pointerVoice=engine.sampler.slots[0].voice;router.handle(device,[0x80,49,0]);assert.equal(engine.sampler.slots[0].voice,pointerVoice);pad.onpointerup({pointerId:3});assert.equal(engine.sampler.slots[0].voice,null);
});
test('Gate release during asynchronous decode prevents late playback and permits retry',async t=>{
  const {$}=await domFixture(t),ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);let resolveDecode;
  localStorage.setItem('vector-sampler-state',JSON.stringify({slots:[{trackId:'song',start:0,duration:1,mode:'gate'}]}));
  const ui=mountSampler({engine,getTracks:()=>[{id:'song',title:'Sample',duration:10}],decodeTrack:()=>new Promise(resolve=>{resolveDecode=resolve;}),notify:()=>{},onError:e=>{throw e;}});ui.refreshSources();
  const pending=ui.trigger(0);while(!resolveDecode)await new Promise(resolve=>setImmediate(resolve));ui.release(0);resolveDecode(ctx.createBuffer(1,480000,48000));await pending;
  assert.equal(engine.sampler.slots[0].voice,null);assert.equal($('.sample-pad').disabled,false);
});
test('Latest gate control takes over a pending decode and triggers exactly once',async t=>{
  const {$}=await domFixture(t),ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);let resolveDecode,decodes=0;
  localStorage.setItem('vector-sampler-state',JSON.stringify({slots:[{trackId:'song',start:0,duration:1,mode:'gate'}]}));
  const ui=mountSampler({engine,getTracks:()=>[{id:'song',title:'Sample',duration:10}],decodeTrack:()=>{decodes++;return new Promise(resolve=>{resolveDecode=resolve;});},notify:()=>{},onError:e=>{throw e;}});ui.refreshSources();
  const first=ui.trigger(0,'first');while(!resolveDecode)await new Promise(resolve=>setImmediate(resolve));const second=ui.trigger(0,'second');ui.release(0,'first');resolveDecode(ctx.createBuffer(1,480000,48000));await Promise.all([first,second]);
  assert.equal(decodes,1);assert.equal(engine.sampler.slots[0].voices.size,1);assert.ok(engine.sampler.slots[0].voice);ui.release(0,'second');assert.equal(engine.sampler.slots[0].voice,null);
});
test('Immediate MIDI note-off cancels gate before pending startup can play',async t=>{
  const {$,document}=await domFixture(t),ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);
  const ui=mountSampler({engine,getTracks:()=>[{id:'song',title:'Sample',duration:10}],decodeTrack:async()=>ctx.createBuffer(1,480000,48000),notify:()=>{},onError:e=>{throw e;}});ui.refreshSources();$('#sample-mode').value='gate';await $('#sample-load').onclick();
  const router=new MidiRouter(midiTargets(document)),device={id:'controller'};router.setMappings([{deviceId:device.id,type:'note',channel:0,number:48,target:'sampler.pad1'}]);
  router.handle(device,[0x90,48,127]);router.handle(device,[0x80,48,0]);await new Promise(resolve=>setImmediate(resolve));assert.equal(engine.sampler.slots[0].voice,null);
});
test('Gate remains releasable while loading and cancels playback when pointer capture is lost',async t=>{
  const {$}=await domFixture(t),ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);let resolveDecode;
  localStorage.setItem('vector-sampler-state',JSON.stringify({slots:[{trackId:'song',start:0,duration:1,mode:'gate'}]}));
  const ui=mountSampler({engine,getTracks:()=>[{id:'song',title:'Sample',duration:10}],decodeTrack:()=>new Promise(resolve=>{resolveDecode=resolve;}),notify:()=>{},onError:e=>{throw e;}});ui.refreshSources();
  const pad=$('.sample-pad');pad.onpointerdown({button:0,shiftKey:false,pointerId:7});while(!resolveDecode)await new Promise(resolve=>setImmediate(resolve));
  assert.equal(pad.disabled,false);assert.equal(pad.getAttribute('aria-busy'),'true');pad.onpointerup({pointerId:8});assert.equal(pad.getAttribute('aria-busy'),'true');pad.onlostpointercapture({pointerId:7});resolveDecode(ctx.createBuffer(1,480000,48000));await new Promise(resolve=>setImmediate(resolve));
  assert.equal(engine.sampler.slots[0].voice,null);assert.equal(pad.getAttribute('aria-busy'),'false');
});
test('Gate accepts a fresh pointer after focus loss, stop all, or mode changes',async t=>{
  const {$}=await domFixture(t),ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);
  const ui=mountSampler({engine,getTracks:()=>[{id:'song',title:'Sample',duration:10}],decodeTrack:async()=>ctx.createBuffer(1,480000,48000),notify:()=>{},onError:e=>{throw e;}});ui.refreshSources();$('#sample-mode').value='gate';await $('#sample-load').onclick();
  const pad=$('.sample-pad'),press=async id=>{pad.onpointerdown({button:0,shiftKey:false,pointerId:id});await new Promise(resolve=>setImmediate(resolve));assert.ok(engine.sampler.slots[0].voice);};
  await press(1);ui.release(0);await press(2);ui.stopAll();await press(3);$('#sample-mode').value='one-shot';$('#sample-mode').onchange();$('#sample-mode').value='gate';$('#sample-mode').onchange();await press(4);pad.onpointerup({pointerId:4});assert.equal(engine.sampler.slots[0].voice,null);
});
test('Loop edges are de-clicked in a separate buffer while one-shot samples stay unchanged',()=>{
  const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const original=ctx.createBuffer(1,4800,48000),data=original.getChannelData(0);data.fill(.5,0,2400);data.fill(-.5,2400);
  engine.sampler.assign(0,original,{start:0,duration:.1});const slot=engine.sampler.slots[0];engine.sampler.trigger(0,0,{loop:true});const loop=slot.voice.source.buffer.getChannelData(0);
  assert.equal(Math.abs(loop[0]),0);assert.equal(Math.abs(loop.at(-1)),0);assert.equal(loop[300],.5);assert.equal(loop.at(-301),-.5);assert.equal(slot.buffer.getChannelData(0)[0],.5);assert.equal(slot.buffer.getChannelData(0).at(-1),-.5);
  engine.sampler.trigger(0);assert.equal(slot.voice.source.buffer,slot.buffer);engine.sampler.clear(0);assert.equal(slot.loopBuffer,null);
});
test('Loop mode toggles playback, persists settings, and changing mode stops the pad',async t=>{
  const {$}=await domFixture(t),ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);
  const tracks=[{id:'song',title:'Sample',duration:10}],errors=[];const ui=mountSampler({engine,getTracks:()=>tracks,decodeTrack:async()=>ctx.createBuffer(1,480000,48000),notify:()=>{},onError:e=>errors.push(e)});ui.refreshSources();
  $('#sample-mode').value='loop';await $('#sample-load').onclick();assert.equal(JSON.parse(localStorage.getItem('vector-sampler-state')).slots[0].mode,'loop');
  await ui.trigger(0);assert.equal(engine.sampler.slots[0].voice.source.loop,true);assert.equal($('.sample-pad').getAttribute('aria-pressed'),'true');
  await ui.trigger(0);assert.equal(engine.sampler.slots[0].voice,null);await ui.trigger(0);$('#sample-mode').value='one-shot';$('#sample-mode').onchange();assert.equal(engine.sampler.slots[0].voice,null);assert.equal(JSON.parse(localStorage.getItem('vector-sampler-state')).slots[0].mode,'one-shot');assert.deepEqual(errors,[]);
});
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
