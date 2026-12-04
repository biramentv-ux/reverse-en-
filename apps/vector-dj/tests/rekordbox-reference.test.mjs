import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {domFixture} from './helpers/dom.mjs';
import {readRekordboxReference,mountRekordboxReference,
  REKORDBOX_REFERENCE_KEY,REKORDBOX_VIEWS,REKORDBOX_DECKS}
  from '../public/rekordbox-reference.js';
const fixture='<section id="dj-workspace"><select id="dj-skin"><option value="rekordbox">rekordbox</option></select>'+
  '<button id="dj-clear-filters">RESET</button></section><main>'+
  '<section class="console">'+
  ['a','b','c','d'].map(x=>'<div class="deck" id="deck-'+x+'">'+
    '<canvas class="waveform"></canvas><div class="pads"><button class="pad">Cue</button></div>'+
    '<details class="memory-panel"><summary>MEMORY</summary></details></div>').join('')+
  '<section class="mixer"><button id="sync-all">SYNC ALL</button></section></section>'+
  '<section class="library"><button class="nav-item" data-view="all">ALL</button>'+
    '<div class="library-main"><input id="search" type="search" value="test">'+
    '<table><tbody id="tracks"><tr><td>Track</td></tr></tbody></table></div></section></main>';

test('Screen-reference views preserve all four real deck nodes, mixer, controls and rows',async t=>{
  const {document,$}=await domFixture(t,fixture);
  document.body.dataset.djSkin='rekordbox';
  document.querySelectorAll('canvas').forEach(x=>{x.getContext=()=>null;});
  const originals=[...document.querySelectorAll('.console>.deck,.console>.mixer,#tracks tr')];
  const mounted=mountRekordboxReference({document,storage:localStorage});
  assert.deepEqual(REKORDBOX_VIEWS,['performance','vertical','export']);
  assert.deepEqual(REKORDBOX_DECKS,['a','b','c','d']);
  assert.equal($('#rbx-reference-bar').getAttribute('role'),'group');
  $('#rbx-reference-bar [data-rbx-view="vertical"]').click();
  assert.equal(document.body.dataset.rbView,'vertical');
  assert.equal($('#rbx-reference-bar [data-rbx-view="vertical"]').getAttribute('aria-pressed'),'true');
  assert.equal($('#rbx-reference-spine').getAttribute('role'),'img');
  mounted.setView('export');
  mounted.setDeck('c');
  assert.equal(document.body.dataset.rbDeck,'c');
  assert.equal($('#deck-c').dataset.rbxActive,'true');
  assert.equal($('#deck-a').dataset.rbxActive,undefined);
  assert.deepEqual([...document.querySelectorAll('.console>.deck,.console>.mixer,#tracks tr')],originals);
  assert.equal(readRekordboxReference(localStorage).deck,'c');
  assert.equal(readRekordboxReference(localStorage).view,'export');
  mounted.destroy();
  assert.equal($('#rbx-reference-bar'),null);
  assert.equal($('#rbx-reference-spine'),null);
  assert.equal(document.body.dataset.rbDeck,undefined);
  assert.deepEqual([...document.querySelectorAll('.console>.deck,.console>.mixer,#tracks tr')],originals);
});

test('Buttons use existing collection, search, memory and Hot Cue instead of fake actions',async t=>{
  const {document,$}=await domFixture(t,fixture);
  document.body.dataset.djSkin='rekordbox';
  let collections=0,clears=0,inputs=0;
  $('.library [data-view="all"]').addEventListener('click',()=>collections++);
  $('#dj-clear-filters').addEventListener('click',()=>clears++);
  $('#search').addEventListener('input',()=>inputs++);
  const mounted=mountRekordboxReference({document,storage:localStorage});
  $('#rbx-reference-bar [data-rbx-action="memory"]').click();
  assert.equal($('#deck-a details.memory-panel').open,true);
  $('#rbx-reference-bar [data-rbx-action="hot"]').click();
  assert.equal(document.activeElement,$('#deck-a .pad'));
  $('#rbx-reference-bar [data-rbx-action="collection"]').click();
  assert.equal(collections,1);
  assert.equal(clears,1);
  assert.equal(inputs,1);
  assert.equal($('#search').value,'');
  $('#rbx-reference-bar [data-rbx-action="search"]').click();
  assert.equal(document.activeElement,$('#search'));
  mounted.destroy();
});

test('Storage validation rejects unsafe values, handles blocked storage, and never creates decks',async t=>{
  const {document}=await domFixture(t,fixture);
  localStorage.setItem(REKORDBOX_REFERENCE_KEY,JSON.stringify({view:'<script>',deck:'../../a'}));
  assert.deepEqual(readRekordboxReference(localStorage),{view:'performance',deck:'a'});
  const unavailable={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}};
  const mounted=mountRekordboxReference({document,storage:unavailable});
  assert.throws(()=>mounted.setView('bad'),RangeError);
  assert.throws(()=>mounted.setDeck('e'),RangeError);
  assert.throws(()=>mountRekordboxReference({document}),/already mounted/);
  mounted.destroy();
});

test('Production entrypoint, offline manifest and worker register the screenshot design',async()=>{
  const read=path=>readFile(new URL(path,import.meta.url),'utf8');
  const [page,manifest,worker,css]=await Promise.all([
    read('../public/index.html'),read('../public/web-app-shell.json'),
    read('../public/service-worker.js'),read('../public/rekordbox-reference.css')]);
  const assets=JSON.parse(manifest).files;
  for(const name of ['rekordbox-reference.js','rekordbox-reference.css']){
    assert.ok(page.includes(name),name);
    assert.ok(assets.includes(name),name);
    assert.ok(worker.includes('"'+name+'"'),name);
  }
  assert.equal(assets.length,145);
  assert.match(worker,/vector-studio-shell-v44/);
  assert.match(css,/data-dj-skin="rekordbox"/);
  assert.match(css,/data-rb-view="vertical"/);
  assert.match(css,/data-rb-view="export"/);
  assert.match(css,/prefers-reduced-motion/);
});
