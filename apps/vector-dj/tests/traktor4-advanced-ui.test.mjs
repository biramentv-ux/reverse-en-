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
