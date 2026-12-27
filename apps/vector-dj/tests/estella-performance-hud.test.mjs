import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {readFile} from 'node:fs/promises';
import {signal,KineticScroll} from '../public/estella-ui-kit.js';
import {ESTELLA_DECK_IDS,readLiveDeck,mountEstellaPerformanceHud}
  from '../public/estella-performance-hud.js';

function fixture(){
  const deck=id=>'<section class="deck" id="deck-'+id+'">'+
    '<div class="deck-state">READY</div><div class="deck-title">'+id.toUpperCase()+' sample</div>'+
    '<span class="elapsed">01:00</span><input class="bpm-input" value="126">'+
    '<input class="musical-key" value="8A">'+
    '<input class="seek" type="range" min="0" max="200" value="50">'+
    '<button class="play">▶</button><button class="cue-button">CUE</button>'+
    '<button class="pfl" aria-pressed="false">PFL</button>'+
    '<button class="beat-jump" data-jump-beats="-4">-4</button>'+
    '<button class="beat-jump" data-jump-beats="4">+4</button></section>';
  const dom=new JSDOM('<!doctype html><html><body data-dj-skin="traktor"><main>'+
    '<section class="console">'+['a','b','c','d'].map(deck).join('')+'</section>'+
    '<section class="library"></section><section class="sampler"></section>'+
    '</main></body></html>',{url:'https://dj.example/studio/'});
  return {dom,doc:dom.window.document};
}
test('Estella Apache-2.0 signal preserves Object.is, snapshot notify and unsub',()=>{
  const state=signal(0),events=[];
  const unsubscribe=state.subscribe(v=>{events.push('first:'+v);unsubscribe();});
  const other=state.subscribe(v=>events.push('second:'+v));
  state.set(0);state.set(-0);state.set(NaN);state.set(NaN);state.update(()=>1);
  assert.deepEqual(events,['first:0','second:0','second:NaN','second:1']);
  other();state.set(2);assert.equal(state.get(),2);
  assert.throws(()=>state.subscribe(null),TypeError);
});
test('Estella KineticScroll performs bounded finite inertia, one-axis coast and stopping',()=>{
  const k=new KineticScroll();
  k.beginDrag();k.sample({x:40,y:8},.016);
  assert.equal(k.isDragging(),true);
  assert.deepEqual(k.tick(.016),{x:0,y:0});
  k.endDrag();assert.equal(k.isCoasting(),true);
  const a=k.tick(.016),b=k.tick(.016);
  assert.ok(a.x>0&&a.y>0&&b.x>0&&b.x<a.x);
  k.killAxis('y');assert.equal(k.getVelocity().y,0);
  assert.equal(k.tick(-10).x,0);
  for(let i=0;i<500;i++)k.tick(.016);
  assert.equal(k.isCoasting(),false);
  k.beginDrag();k.sample({x:99,y:0},.016);k.stop();
  assert.deepEqual(k.getVelocity(),{x:0,y:0});
  assert.throws(()=>new KineticScroll({restVelocity:-1}),RangeError);
  assert.throws(()=>k.killAxis('q'),RangeError);
});
test('Live HUD reads original deck controls and never manufactures audio or track metadata',()=>{
  const {dom,doc}=fixture();
  const live=readLiveDeck(doc,'a');
  assert.deepEqual(live,{
    id:'a',title:'A sample',bpm:'126.0',time:'01:00',key:'8A',
    status:'READY',playing:false,loaded:true,pfl:false,progress:.25
  });
  const a=doc.querySelector('#deck-a');
  a.querySelector('.play').disabled=true;
  a.querySelector('.bpm-input').value='';a.querySelector('.seek').disabled=true;
  assert.equal(readLiveDeck(doc,'a').loaded,false);
  assert.equal(readLiveDeck(doc,'a').bpm,'—');
  assert.equal(readLiveDeck(doc,'a').progress,0);
  assert.throws(()=>readLiveDeck(doc,'z'),RangeError);
  dom.window.close();
});
test('HUD integrates real four decks, delegates only explicit transport actions and destroys safely',()=>{
  const {dom,doc}=fixture();const actions=[];
  const a=doc.querySelector('#deck-a'),b=doc.querySelector('#deck-b');
  for(const [id,deck] of [['a',a],['b',b]])
    for(const cls of ['play','cue-button','pfl']){
      deck.querySelector('.'+cls).addEventListener('click',()=>actions.push(id+':'+cls));
    }
  const originalDecks=ESTELLA_DECK_IDS.map(id=>doc.querySelector('#deck-'+id));
  const hud=mountEstellaPerformanceHud({document:doc,window:dom.window});
  assert.equal(hud.root.open,false);
  assert.equal(doc.querySelectorAll('.eh-card').length,4);
  assert.equal(actions.length,0,'mount must never trigger audio');
  assert.equal(hud.root.nextElementSibling,doc.querySelector('.sampler'));
  assert.equal(doc.querySelector('.eh-track').textContent,'A sample');
  hud.root.open=true;hud.refresh();
  assert.equal(doc.querySelector('#eh-selected').textContent,'DECK A · READY');
  hud.root.querySelector('#eh-play').click();
  hud.root.querySelector('#eh-cue').click();
  assert.deepEqual(actions,['a:play','a:cue-button']);
  hud.root.querySelector('.eh-card[data-deck="b"]').click();
  assert.equal(hud.selected.get(),'b');
  hud.root.querySelector('#eh-pfl').click();
  assert.deepEqual(actions,['a:play','a:cue-button','b:pfl']);
  b.querySelector('.deck-title').textContent='User Audio.mp3';
  b.querySelector('.deck-state').textContent='PLAYING';
  hud.refresh();
  assert.equal(hud.root.querySelector('.eh-card[data-deck="b"] .eh-track').textContent,'User Audio.mp3');
  assert.match(hud.root.querySelector('#eh-selected').textContent,/PLAYING/);
  const before=doc.querySelectorAll('.console .deck');
  assert.equal(before.length,4);
  assert.deepEqual(originalDecks,ESTELLA_DECK_IDS.map(id=>doc.querySelector('#deck-'+id)));
  assert.throws(()=>mountEstellaPerformanceHud({document:doc,window:dom.window}),/already mounted/);
  hud.destroy();hud.destroy();
  assert.equal(doc.querySelector('#estella-performance-hud'),null);
  assert.deepEqual(originalDecks,ESTELLA_DECK_IDS.map(id=>doc.querySelector('#deck-'+id)));
  dom.window.close();
});
test('HUD modules and CSS are packaged offline across web/desktop and Android/iOS builds',async()=>{
  const base=new URL('../public/',import.meta.url),read=name=>readFile(new URL(name,base),'utf8');
  const [html,manifest,worker,css,kit,hud]=await Promise.all([
    read('index.html'),read('web-app-shell.json'),read('service-worker.js'),
    read('estella-performance-hud.css'),read('estella-ui-kit.js'),
    read('estella-performance-hud.js')]);
  assert.match(html,/href="estella-performance-hud\.css"/);
  assert.match(html,/src="estella-performance-hud\.js"/);
  assert.match(hud,/from '\.\/estella-ui-kit\.js'/);
  assert.match(hud,/\.cue-button/);
  assert.match(kit,/SPDX-License-Identifier: Apache-2\.0/);
  const files=JSON.parse(manifest).files;
  assert.equal(files.length,151);
  assert.equal(new Set(files).size,151);
  for(const asset of ['estella-ui-kit.js','estella-performance-hud.js','estella-performance-hud.css']){
    assert.ok(files.includes(asset));assert.ok(worker.includes('"'+asset+'"'));
  }
  for(const rule of ['.eh-carousel','.eh-card','data-dj-skin="traktor"',
    'prefers-reduced-motion','max-width:620px'])
    assert.ok(css.includes(rule),rule);
  assert.match(worker,/vector-studio-shell-v67-history-remix-peer-lifecycle-clock-input-expiry-midi-learn-pair/);
});
