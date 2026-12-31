import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {domFixture,xml,tick} from './helpers/dom.mjs';
import {parseRekordboxXml,materializeLibrary} from '../public/rekordbox-xml.js';
const appUrl=new URL('../public/app.js',import.meta.url);
async function boot(){await import(`${appUrl.href}?session=${crypto.randomUUID()}`);}
async function storedTracks(){return new Promise((resolve,reject)=>{const r=indexedDB.open('vector-dj',1);r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result,tx=db.transaction('tracks'),q=tx.objectStore('tracks').getAll();tx.oncomplete=()=>{db.close();resolve(q.result);};};});}
test('Rapid edits from one session serialize without a false conflict',async t=>{
  const {$,document}=await domFixture(t);await boot();
  document.querySelector('#tracks .favorite-button').click();document.querySelector('#tracks .favorite-button').click();
  for(let i=0;i<8;i++)await tick();const [saved]=await storedTracks();assert.equal(saved.favorite,false);assert.doesNotMatch($('#toast').textContent,/another session/);
});
test('A stale session cannot overwrite another session favorite edit',async t=>{
  const {$,document}=await domFixture(t);await boot();
  document.querySelector('#tracks .favorite-button').click();await tick();
  let [original]=await storedTracks();assert.equal(original.favorite,true);
  await new Promise((resolve,reject)=>{const r=indexedDB.open('vector-dj',1);r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result,tx=db.transaction('tracks','readwrite');tx.objectStore('tracks').put({...original,title:'Changed elsewhere',revision:'external-revision'});tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};});
  document.querySelector('#tracks .favorite-button').click();await tick();await tick();
  const [saved]=await storedTracks();assert.equal(saved.title,'Changed elsewhere');assert.equal(saved.favorite,true);assert.match($('#toast').textContent,/another session/);
});
test('XML import does not overwrite a track inserted by another session after startup',async t=>{
  const {$}=await domFixture(t);await boot();const model=await materializeLibrary(parseRekordboxXml(xml));
  await new Promise((resolve,reject)=>{const r=indexedDB.open('vector-dj',1);r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result,tx=db.transaction('tracks','readwrite');tx.objectStore('tracks').put({...model.tracks[0],title:'Edited in other session'});tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};});
  $('#rb-text').value=xml.replace('<COLLECTION Entries="1">','<COLLECTION Entries="2"><TRACK TrackID="2" Name="New" Location="file://localhost/C:/Music/new.wav" TotalTime="10" AverageBpm="120"/>');$('#rb-preview').click();await $('#rb-import').onclick();
  assert.match($('#rb-summary').textContent,/another session/);const rows=await storedTracks();assert.equal(rows.length,1);assert.equal(rows[0].title,'Edited in other session');assert.equal($('#rb-import').disabled,false);
});
test('Actual application boots four decks, imports XML into IndexedDB and crates, and restores on reload',async t=>{
  const {$,document}=await domFixture(t);await boot();
  assert.equal(document.querySelectorAll('.deck .play').length,4);assert.equal(document.querySelectorAll('#tracks tr').length,3);
  $('#rb-text').value=xml;$('#rb-preview').click();await $('#rb-import').onclick();
  assert.match($('#rb-summary').textContent,/1 new tracks saved/);assert.equal(document.querySelectorAll('#tracks tr').length,4);
  assert.match($('#rb-location').textContent,/file:\/\/localhost\/C:\/Music\/test.wav/);
  const rows=await storedTracks();assert.equal(rows.length,1);assert.equal(rows[0].cues[0],1);assert.equal(rows[0].rekordbox.attributes.Name,'Тест & сет');assert.equal(rows[0].blob,null);
  const crate=JSON.parse(localStorage.getItem('vector-crates-v1')).crates[0];assert.equal(crate.name,'Set');assert.deepEqual(crate.trackIds,[rows[0].id]);
  const row=[...document.querySelectorAll('#tracks tr')].find(row=>row.dataset.track===rows[0].id);row.querySelector('.load-button').click();await tick();assert.match($('#toast').textContent,/Link the matching audio/);
  $('#search').value='Тест';$('#search').oninput();assert.equal(document.querySelectorAll('#tracks tr').length,1);
  $('#search').value='';$('#search').oninput();
  const source=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
  document.documentElement.innerHTML=source.replace(/^.*?<html[^>]*>/s,'').replace(/<\/html>.*$/s,'');await boot();
  assert.equal(document.querySelectorAll('#tracks tr').length,4);assert.equal($('#rb-track').options.length,1);
  $('#rb-text').value=xml;$('#rb-preview').click();await $('#rb-import').onclick();assert.match($('#rb-summary').textContent,/0 new tracks saved; 1 existing tracks kept/);
  assert.equal((await storedTracks()).length,1);assert.equal(JSON.parse(localStorage.getItem('vector-crates-v1')).crates.length,2);
});
test('Library navigation, favorites, sorting, crate creation and deletion work in the actual app',async t=>{
  const {$,document}=await domFixture(t);await boot();
  document.querySelector('#tracks .favorite-button').click();await tick();
  $('[data-view="favorites"]').click();assert.equal(document.querySelectorAll('#tracks tr').length,1);
  $('[data-view="history"]').click();assert.equal(document.querySelectorAll('#tracks tr').length,0);assert.equal($('#empty-state').hidden,false);
  $('[data-view="demo"]').click();assert.equal(document.querySelectorAll('#tracks tr').length,3);
  $('#sort-title').click();assert.equal($('#sort-title').getAttribute('aria-pressed'),'true');$('#sort-title').click();assert.equal($('#sort-title').dataset.direction,'down');$('#sort-title').click();assert.equal($('#sort-title').getAttribute('aria-pressed'),'false');
  $('#sort-bpm').click();assert.equal($('#sort-bpm').getAttribute('aria-pressed'),'true');
  $('#crate-new').click();$('#crate-name').value='Warm-up';await $('#crate-form').onsubmit({preventDefault(){}});
  assert.equal($('#view-title').textContent,'Warm-up');assert.equal(document.querySelectorAll('#tracks tr').length,0);
  $('#crate-manage').click();await $('#crate-delete').onclick();assert.equal($('#view-title').textContent,'All tracks');assert.equal(document.querySelectorAll('#tracks tr').length,3);
  $('#help-button').click();assert.equal($('#guide').open,true);$('#close-guide').click();assert.equal($('#guide').open,false);
  $('#audio-settings-button').click();assert.equal($('#audio-settings').open,true);$('#close-audio-settings').click();assert.equal($('#audio-settings').open,false);
  $('#output-mode').value='split';await $('#output-mode').onchange({target:$('#output-mode')});assert.match($('#toast').textContent,/Split output/);
  $('#output-mode').value='stereo';await $('#output-mode').onchange({target:$('#output-mode')});assert.match($('#toast').textContent,/Stereo master/);
  $('#cue-level').value='.3';$('#cue-level').oninput({target:$('#cue-level')});assert.equal($('#cue-level-value').textContent,'30%');
  $('#master').value='.5';$('#master').oninput({target:$('#master')});assert.equal($('#master-value').textContent,'50%');$('#center-fade').click();assert.equal($('#crossfade').value,'0.5');
});
