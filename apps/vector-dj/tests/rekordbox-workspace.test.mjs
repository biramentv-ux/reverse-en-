import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {domFixture,tick} from './helpers/dom.mjs';
import {mountDjWorkspace,readWorkspacePreferences,STORAGE_KEY} from '../public/rekordbox-workspace.js';
const shell='<header class="topbar"></header><main><section class="console"><article id="deck-a"></article><article id="deck-b"></article><article id="deck-c"></article><article id="deck-d"></article><section id="mixer"></section></section><section class="library"><table><tbody id="tracks"></tbody></table></section></main>';
const row=(name,bpm,key,source)=>'<tr><td><div class="track-cell">'+name+'</div></td><td><span class="source-tag">'+source+'</span></td><td>'+bpm+'<small class="track-key">KEY '+key+'</small></td><td>00:30</td></tr>';
test('Live skin and layout changes never re-create a deck or mixer and persist preferences',async t=>{
  const {document,$}=await domFixture(t,shell);
  const originalDecks=[...document.querySelectorAll('#deck-a,#deck-b,#deck-c,#deck-d,#mixer')];
  const ui=mountDjWorkspace({document,storage:localStorage});
  ui.set('skin','rekordbox');ui.set('mode','prepare');ui.set('layout','vertical');
  assert.equal(document.body.dataset.djSkin,'rekordbox');
  assert.equal(document.body.dataset.djMode,'prepare');
  assert.equal(document.body.dataset.djLayout,'vertical');
  assert.match($('#dj-workspace-note').textContent,/USB export/);
  assert.deepEqual([...document.querySelectorAll('#deck-a,#deck-b,#deck-c,#deck-d,#mixer')],originalDecks);
  assert.deepEqual(readWorkspacePreferences(localStorage),{skin:'rekordbox',mode:'prepare',layout:'vertical'});
  $('#dj-skin').value='traktor';$('#dj-skin').dispatchEvent(new window.Event('change',{bubbles:true}));
  assert.equal(document.body.dataset.djSkin,'traktor');
  ui.destroy();
  assert.equal($('#dj-workspace'),null);
  assert.equal(document.body.dataset.djSkin,undefined);
  assert.deepEqual([...document.querySelectorAll('#deck-a,#deck-b,#deck-c,#deck-d,#mixer')],originalDecks);
});
test('BPM, musical key and loadable-only collection filters update when rows are rerendered',async t=>{
  const {document,$}=await domFixture(t,shell);
  $('#tracks').innerHTML=row('First',125,'8A','LOCAL FILE')+row('Second',110,'9A','MISSING AUDIO')+row('Third',125,'8A','ORIGINAL');
  const ui=mountDjWorkspace({document,storage:localStorage});
  assert.match($('#dj-match-count').textContent,/3 \/ 3/);
  $('#dj-bpm-min').value='124';$('#dj-bpm-min').dispatchEvent(new window.Event('input'));
  assert.equal(ui.filterRows(),2);
  $('#dj-key-filter').value='8a';$('#dj-key-filter').dispatchEvent(new window.Event('input'));
  assert.equal(ui.filterRows(),2);
  $('#dj-loadable').checked=true;$('#dj-loadable').dispatchEvent(new window.Event('change'));
  assert.equal(ui.filterRows(),2);
  $('#dj-bpm-max').value='120';$('#dj-bpm-max').dispatchEvent(new window.Event('input'));
  assert.equal(ui.filterRows(),0);assert.match($('#dj-match-count').textContent,/Invalid BPM range/);
  $('#dj-clear-filters').click();assert.equal(ui.filterRows(),3);
  $('#tracks').insertAdjacentHTML('beforeend',row('Fourth',118,'7B','LOCAL FILE'));
  await tick();assert.equal(ui.filterRows(),4);
  ui.destroy();
});
test('Malformed preferences and unavailable storage are safely ignored',async t=>{
  const {document}=await domFixture(t,shell);
  localStorage.setItem(STORAGE_KEY,'{"skin":"<script>","mode":"raw","layout":"missing"}');
  assert.deepEqual(readWorkspacePreferences(localStorage),{skin:'traktor',mode:'performance',layout:'four'});
  const broken={getItem(){throw Error('denied')},setItem(){throw Error('denied')}};
  const ui=mountDjWorkspace({document,storage:broken});
  assert.equal(ui.getPreferences().skin,'traktor');
  assert.throws(()=>ui.set('skin','unknown'),RangeError);
  assert.equal(document.body.dataset.djSkin,'traktor');
  ui.destroy();
});
test('Production page and strict offline manifest include workspace JS and CSS',async()=>{
  const read=path=>readFile(new URL(path,import.meta.url),'utf8');
  const [page,manifestText,worker]=await Promise.all([
    read('../public/index.html'),read('../public/web-app-shell.json'),read('../public/service-worker.js')
  ]);
  const manifest=JSON.parse(manifestText).files;
  for(const name of ['rekordbox-workspace.js','rekordbox-workspace.css']){
    assert.ok(manifest.includes(name));
    assert.ok(worker.includes('"'+name+'"'));
    assert.ok(page.includes(name));
  }
  assert.equal(new Set(manifest).size,manifest.length);
  assert.match(worker,/vector-studio-shell-v44/);
});
