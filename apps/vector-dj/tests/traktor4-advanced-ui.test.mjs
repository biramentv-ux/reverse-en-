import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture,tick} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {AudioEngine} from '../public/engine.js';
import {mountSmartPlaylists} from '../public/smart-playlists-ui.js';
import {mountMixerModels} from '../public/mixer-models-ui.js';
import {mountMasterMaximizer} from '../public/master-maximizer-ui.js';
import {mountFluxReverse} from '../public/flux-reverse-ui.js';
import {mountRemixGrid} from '../public/remix-grid-ui.js';
import {defaultRemixSet} from '../public/remix-grid.js';
function makeEngine(){const e=new AudioEngine();e.buildGraph(new SchedulingContext());return e;}
test('Smart Playlists UI saves validated live rules without deleting underlying tracks',async t=>{
  const {$,document}=await domFixture(t,'<section class="library"></section>');
  const tracks=[{id:'a',title:'Techno',artist:'A',bpm:128,genre:'Techno',seed:1},
    {id:'b',title:'House',artist:'B',bpm:122,genre:'House',seed:2}];
  let updates=0;
  const ui=mountSmartPlaylists({document,getTracks:()=>tracks,onChange:()=>updates++});
  $('#smart-name').value='Techno picks';
  $('#smart-save').click();
  assert.equal(ui.active()?.name,'Techno picks');
  assert.deepEqual(ui.filtered(tracks).map(t=>t.id),['a']);
  assert.equal(updates,1);
  $('#smart-active').value='';
  $('#smart-active').dispatchEvent(new window.Event('change'));
  assert.equal(ui.filtered(tracks).length,2);
  $('#smart-export').click();assert.ok($('#smart-json').value.includes('Techno picks'));
  $('#smart-active').value=ui.store.all()[0].id;
  $('#smart-active').dispatchEvent(new window.Event('change'));
  $('#smart-delete').click();
  assert.equal(ui.store.all().length,0);
});
test('Mixer models controls select real EQ/filter parameters after audio init',async t=>{
  const {$,document}=await domFixture(t,
    '<section class="mixer"><div id="eq-controls"></div><div class="master"></div>'+
    Array.from({length:4},(_,i)=>'<div class="channel-strip"><div class="strip-fader"></div></div>').join('')+'</section>');
  const engine=makeEngine();
  const ui=mountMixerModels({document,engine,ensureAudio:async()=>{}});
  assert.equal($('.mixer-model-strip').querySelectorAll('input').length,2);
  $('#eq-model').value='Xone';$('#eq-model').dispatchEvent(new window.Event('change'));
  await tick();await tick();
  assert.equal(ui.getState().eq,'Xone');
  assert.equal(engine.decks[0].midHigh.type,'peaking');
  $('#filter-model').value='Ladder';$('#filter-model').dispatchEvent(new window.Event('change'));
  await tick();await tick();
  const filter=$('#bipolar-filter-a');
  filter.value='-.7';filter.dispatchEvent(new window.Event('input'));
  assert.equal(engine.decks[0].modeFilter1.type,'lowpass');
  assert.equal(engine.decks[0].modeFilter2.type,'lowpass');
});
test('Master maximizer UI bypasses safely and persists valid boost',async t=>{
  const {$,document}=await domFixture(t,'<section class="mixer"><div class="master"></div></section>');
  const engine=makeEngine();
  const ui=mountMasterMaximizer({document,engine,ensureAudio:async()=>{}});
  $('#max-enabled').checked=true;
  $('#max-enabled').dispatchEvent(new window.Event('change'));
  await tick();await tick();
  assert.equal(engine.maximizer.state.enabled,true);
  assert.equal(ui.getState().character,'transparent');
  assert.ok($('#max-status').textContent.includes('compressor'));
  $('#max-enabled').checked=false;$('#max-enabled').dispatchEvent(new window.Event('change'));
  await tick();await tick();assert.equal(engine.maximizer.state.enabled,false);
});
test('Flux/Reversed UI has hold/release and clear status without a loaded song',async t=>{
  const {$,document}=await domFixture(t,
    '<div class="deck"><div class="transport"></div></div>');
  const engine=makeEngine();
  const ui=mountFluxReverse({root:$('.deck'),letter:'A',getDeck:()=>engine.decks[0],getCues:()=>Array(16).fill(null)});
  assert.equal($('.flux-target').options.length,16);
  $('.flux-enable').click();assert.equal(ui.controller.flux,true);
  $('.flux-hold').dispatchEvent(new window.MouseEvent('pointerdown',{button:0,bubbles:true}));
  assert.match($('.flux-status').textContent,/Load and PLAY/);
  ui.reset();assert.equal(ui.controller.flux,false);
});
test('Remix UI renders all 64 cells and persists metadata after local buffer decoding',async t=>{
  const {$,document}=await domFixture(t,'<section class="sampler"></section>');
  const engine=makeEngine(),track={id:'sample',title:'Sample',artist:'VECTOR',seed:1,duration:4};
  let decodes=0;
  const ui=mountRemixGrid({document,engine,getTracks:()=>[track],
    ensureAudio:async()=>{},
    decodeTrack:async()=>{decodes++;return engine.ctx.createBuffer(1,48000*4,48000);}});
  assert.equal(document.querySelectorAll('.remix-cell').length,64);
  const first=$('.remix-cell');first.click();
  $('#remix-assign').click();
  await tick();await tick();await tick();
  assert.equal(decodes,1);
  assert.equal(ui.getState().slots[0].cells[0].trackId,'sample');
  first.click();await tick();await tick();
  assert.equal(engine.remix.slots[0].active?.index,0);
  $('#remix-stop-all').click();assert.equal(engine.remix.slots[0].active,null);
  $('#remix-export').click();assert.ok($('#remix-json').value.includes('sample'));
});

test('Deck pad tabs show one mode at a time and release a held pad',async t=>{
  const {$,document}=await domFixture(t,'<div class="deck"><div class="transport"></div></div>');
  const engine=makeEngine(),deck=engine.decks[0];
  deck.load(engine.ctx.createBuffer(1,48000*6,48000));deck.play();engine.ctx.currentTime=1;
  const ui=mountFluxReverse({root:$('.deck'),letter:'A',getDeck:()=>deck,getCues:()=>[.25]});
  const pages=[...document.querySelectorAll('.pad-page')];
  const shown=()=>pages.filter(p=>!p.hidden).map(p=>p.dataset.page);
  assert.deepEqual(pages.map(p=>p.dataset.page),['cue','roll','slicer','keyboard','fx','padfx']);
  assert.deepEqual(shown(),['cue']);
  $('.flux-enable').click();
  $('.flux-hold').dispatchEvent(new window.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
  assert.equal(ui.controller.held?.type,'cue');
  $('.pad-tab[data-mode="slicer"]').click();
  assert.equal(ui.controller.held,null);
  assert.deepEqual(shown(),['slicer']);
  assert.equal($('.pad-tab[data-mode="slicer"]').getAttribute('aria-selected'),'true');
  assert.equal(ui.selectMode('nope'),false);
  assert.deepEqual(shown(),['slicer']);
  ui.destroy();
});

test('Flux hold via Space does not bubble into global document pause hotkey',async t=>{
  const {$,document}=await domFixture(t,'<div class="deck"><div class="transport"></div></div>');
  const engine=makeEngine(),deck=engine.decks[0];
  deck.load(engine.ctx.createBuffer(1,48000*6,48000));deck.play();
  engine.ctx.currentTime=1;
  const ui=mountFluxReverse({root:$('.deck'),letter:'A',getDeck:()=>deck,getCues:()=>[.25]});
  $('.flux-enable').click();
  let globalStops=0;document.addEventListener('keydown',e=>{if(e.code==='Space')globalStops++;});
  const hold=$('.flux-hold');
  hold.dispatchEvent(new window.KeyboardEvent('keydown',
    {key:' ',code:'Space',bubbles:true,cancelable:true}));
  assert.equal(globalStops,0,'Global Space handler must not receive Flux hold');
  assert.equal(ui.controller.held?.type,'cue');
  assert.equal(deck.playing,true);
  engine.ctx.currentTime=1.2;
  hold.dispatchEvent(new window.KeyboardEvent('keyup',
    {key:' ',code:'Space',bubbles:true,cancelable:true}));
  assert.equal(ui.controller.held,null);
  assert.ok(Math.abs(deck.position()-1.2)<.02);
  ui.destroy();
});
test('Master changes while asynchronous audio setup is pending are not lost',async t=>{
  const {$,document}=await domFixture(t,
    '<section class="mixer"><div class="master"></div></section>');
  const engine=makeEngine();
  let complete,initializations=0;
  const init=new Promise(resolve=>complete=resolve);
  const ui=mountMasterMaximizer({document,engine,
    ensureAudio:()=>{initializations++;return init;}});
  $('#max-enabled').checked=true;
  $('#max-enabled').dispatchEvent(new window.Event('change'));
  $('#max-boost').value='7';
  $('#max-boost').dispatchEvent(new window.Event('input'));
  $('#max-enabled').checked=false;
  $('#max-enabled').dispatchEvent(new window.Event('change'));
  complete();
  await tick();await tick();
  assert.equal(initializations,1,'One pending init handles all changes');
  assert.equal(engine.maximizer.state.enabled,false);
  assert.equal(engine.maximizer.state.boost,7);
  assert.equal(ui.getState().boost,7);
  assert.equal(JSON.parse(localStorage.getItem('vector-master-max-v1')).enabled,false);
});
test('Remix gate key blur releases held note and ignores late keyup',async t=>{
  const {$,document}=await domFixture(t,'<section class="sampler"></section>');
  const engine=makeEngine(),track={id:'sample',title:'Sample',artist:'VECTOR',seed:1};
  const ui=mountRemixGrid({document,engine,getTracks:()=>[track],
    ensureAudio:async()=>{},decodeTrack:async()=>engine.ctx.createBuffer(1,48000*3,48000)});
  $('#remix-mode').value='gate';
  $('#remix-assign').click();
  await tick();await tick();
  const pad=$('.remix-cell');
  pad.focus();
  pad.dispatchEvent(new window.KeyboardEvent('keydown',
    {key:'Enter',code:'Enter',bubbles:true,cancelable:true}));
  await tick();await tick();
  assert.equal(engine.remix.slots[0].active?.owner,'keyboard');
  pad.blur();
  assert.equal(engine.remix.slots[0].active,null);
  pad.dispatchEvent(new window.KeyboardEvent('keyup',
    {key:'Enter',code:'Enter',bubbles:true,cancelable:true}));
  assert.equal(engine.remix.slots[0].active,null);
  ui.destroy();
});
test('Remix pending auto-decodes of different slots complete independently',async t=>{
  const {$,document}=await domFixture(t,'<section class="sampler"></section>');
  const engine=makeEngine();
  const songs=[
    {id:'a',title:'A',seed:1},{id:'b',title:'B',seed:2}
  ];
  const callbacks=new Map();
  const ui=mountRemixGrid({document,engine,getTracks:()=>songs,ensureAudio:async()=>{},
    decodeTrack:track=>new Promise(resolve=>callbacks.set(track.id,resolve))});
  const saved=defaultRemixSet();
  for(let slot=0;slot<2;slot++)saved.slots[slot].cells[0]={
    trackId:songs[slot].id,name:songs[slot].title,start:0,duration:1,
    mode:'loop',reverse:false,sync:false
  };
  $('#remix-json').value=JSON.stringify(saved);
  $('#remix-import').click();
  const padA=$('.remix-column[data-slot="0"] .remix-cell[data-cell="0"]');
  const padB=$('.remix-column[data-slot="1"] .remix-cell[data-cell="0"]');
  padA.click();padB.click();await tick();await tick();
  assert.deepEqual([...callbacks.keys()].sort(),['a','b'],
    'Both slot decodes must start instead of globally blocking one another');
  callbacks.get('b')(engine.ctx.createBuffer(1,48000*3,48000));
  await tick();await tick();
  callbacks.get('a')(engine.ctx.createBuffer(1,48000*3,48000));
  await tick();await tick();
  assert.equal(engine.remix.slots[0].active?.index,0);
  assert.equal(engine.remix.slots[1].active?.index,0);
  assert.equal(ui.getState().slots[0].cells[0].trackId,'a');
  assert.equal(ui.getState().slots[1].cells[0].trackId,'b');
  ui.stopAll();ui.destroy();
});

test('Remix quantization locks to deck beatgrid phase rather than absolute audio time',async t=>{
  const {$,document}=await domFixture(t,'<section class="sampler"></section>');
  const engine=makeEngine(),track={id:'source',title:'Source',seed:1,bpm:120,gridAnchor:.1};
  const deck=engine.decks[0],audio=engine.ctx.createBuffer(1,48000*8,48000);
  engine.ctx.currentTime=1.21;
  deck.load(audio);deck.setBpm(120);deck.seek(.35);deck.play();
  const ui=mountRemixGrid({document,engine,getTracks:()=>[track],
    getDeckTrack:i=>i===0?track:null,ensureAudio:async()=>{},
    decodeTrack:async()=>engine.ctx.createBuffer(1,48000*3,48000)});
  $('#remix-deck').value='0';
  $('#remix-deck').dispatchEvent(new window.Event('change'));
  $('#remix-assign').click();await tick();await tick();
  assert.equal(ui.getState().slots[0].cells[0].trackId,'source');
  $('.remix-cell').click();
  await tick();await tick();
  const actual=engine.remix.slots[0].active?.at;
  // currentTime 1.21, deck at .35 and grid anchor .10 => clock anchor .96
  // next 120-BPM beat is 1.46, NOT global AudioContext 1.50.
  assert.ok(Math.abs(actual-1.46)<.0001,
    'Remix trigger '+actual+' should follow grid phase at 1.46 rather than 1.50');
  ui.stopAll();ui.destroy();
});

test('Remix slot STOP cancels an in-flight first-load trigger before audio plays',async t=>{
  const {$,document}=await domFixture(t,'<section class="sampler"></section>');
  const engine=makeEngine(),song={id:'source',title:'Source',seed:1};
  let finish;
  const ui=mountRemixGrid({document,engine,getTracks:()=>[song],
    ensureAudio:async()=>{},decodeTrack:()=>new Promise(resolve=>finish=resolve)});
  const state=defaultRemixSet();
  state.slots[0].cells[0]={
    trackId:'source',name:'Source',start:0,duration:1,
    mode:'loop',reverse:false,sync:false
  };
  $('#remix-json').value=JSON.stringify(state);$('#remix-import').click();
  $('.remix-column[data-slot="0"] .remix-cell[data-cell="0"]').click();
  await tick();await tick();
  assert.equal(typeof finish,'function');
  $('.remix-column[data-slot="0"] .remix-stop').click();
  finish(engine.ctx.createBuffer(1,48000*3,48000));
  await tick();await tick();await tick();
  assert.equal(engine.remix.slots[0].active,null,
    'A stopped slot must not play after pending decoding resolves');
  ui.destroy();
});
test('Remix pre-interaction quantization applies when first Web Audio graph is initialized',async t=>{
  const {$,document}=await domFixture(t,'<section class="sampler"></section>');
  const engine=new AudioEngine(),song={id:'source',title:'Source',seed:1};
  const ui=mountRemixGrid({document,engine,getTracks:()=>[song],
    ensureAudio:async()=>{if(!engine.ctx)engine.buildGraph(new SchedulingContext());},
    decodeTrack:async()=>engine.ctx.createBuffer(1,48000*3,48000)});
  $('#remix-quantize').value='0';
  $('#remix-quantize').dispatchEvent(new window.Event('change'));
  assert.equal(engine.ctx,null);
  $('#remix-assign').click();await tick();await tick();
  assert.equal(engine.remix.quantize,0,'Selected OFF must survive delayed audio initialization');
  $('.remix-cell').click();await tick();await tick();
  assert.ok(engine.remix.slots[0].active.at<.02,
    'OFF should start immediately rather than waiting for the default beat');
  ui.destroy();
});
test('Graph-ready hook restores saved master maximizer without loading a track',async t=>{
  const {$,document}=await domFixture(t,'<section class="mixer"><div class="master"></div></section>');
  localStorage.setItem('vector-master-max-v1',JSON.stringify({
    enabled:true,boost:6,character:'punch',ceiling:-.7
  }));
  const engine=new AudioEngine(),ui=mountMasterMaximizer({document,engine,ensureAudio:async()=>{}});
  engine.onGraphReady=()=>ui.apply();
  engine.buildGraph(new SchedulingContext());
  assert.equal(engine.maximizer.state.enabled,true);
  assert.equal(engine.maximizer.state.boost,6);
  assert.equal(engine.maximizer.state.ceiling,-.7);
  assert.ok(engine.master.gain.value>1,'Master gain must already reflect saved boost');
  assert.equal(engine.decks.every(d=>!d.buffer),true);
});

test('Rejected deck capture preserves the previous Remix cell, live voice and persistent metadata',async t=>{
  const {$,document}=await domFixture(t,'<section class="sampler"></section>');
  const engine=makeEngine(),track={id:'capture',title:'Capture',seed:1,bpm:120};
  const audio=engine.ctx.createBuffer(1,48000*3,48000),deck=engine.decks[0],errors=[];
  deck.load(audio);deck.seek(.5);
  const ui=mountRemixGrid({document,engine,getTracks:()=>[track],getDeckTrack:i=>i===0?track:null,
    ensureAudio:async()=>{},decodeTrack:async()=>audio,onError:e=>errors.push(e)});
  await $('#remix-capture').onclick();
  const previous=ui.getState(),raw=localStorage.getItem('vector-remix-set-v1'),cell=engine.remix.cell(0,0);
  $('.remix-cell').click();await tick();await tick();const voice=engine.remix.slots[0].active;
  assert.ok(voice);deck.seek(2.99);await $('#remix-capture').onclick();
  assert.equal(errors.length,1);assert.match($('#remix-status').textContent,/sample|duration/i);
  assert.deepEqual(ui.getState(),previous);assert.equal(localStorage.getItem('vector-remix-set-v1'),raw);
  assert.equal(engine.remix.cell(0,0),cell);assert.equal(engine.remix.slots[0].active,voice);
  ui.destroy();
});
test('Deck capture replaces an in-flight same-cell decode without launching stale audio',async t=>{
  const {$,document}=await domFixture(t,'<section class="sampler"></section>');
  const engine=makeEngine(),old={id:'old',title:'Old',seed:1},fresh={id:'new',title:'New',seed:2,bpm:120};
  const deck=engine.decks[0],audio=engine.ctx.createBuffer(1,48000*4,48000),errors=[];
  deck.load(audio);deck.seek(.123456);let finish;
  const ui=mountRemixGrid({document,engine,getTracks:()=>[old,fresh],getDeckTrack:i=>i===0?fresh:null,
    ensureAudio:async()=>{},decodeTrack:()=>new Promise(resolve=>finish=resolve),onError:e=>errors.push(e)});
  const initial=defaultRemixSet();initial.slots[0].cells[0]={trackId:old.id,name:old.title,start:0,duration:1,
    mode:'loop',reverse:false,sync:false};
  $('#remix-json').value=JSON.stringify(initial);$('#remix-import').click();
  $('.remix-cell').click();await tick();await tick();assert.equal(typeof finish,'function');
  await $('#remix-capture').onclick();
  assert.equal(ui.getState().slots[0].cells[0].trackId,fresh.id);
  finish(engine.ctx.createBuffer(1,48000*3,48000));await tick();await tick();await tick();
  assert.equal(ui.getState().slots[0].cells[0].trackId,fresh.id);
  assert.equal(engine.remix.cell(0,0).trackId,fresh.id);assert.equal(engine.remix.slots[0].active,null);
  assert.equal(ui.getState().slots[0].cells[0].start,engine.remix.cell(0,0).start,'persist actual frame-aligned region');
  assert.equal(JSON.parse(localStorage.getItem('vector-remix-set-v1')).slots[0].cells[0].trackId,fresh.id);
  assert.deepEqual(errors,[]);ui.destroy();
});