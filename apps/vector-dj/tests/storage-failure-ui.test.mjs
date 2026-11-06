import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture,xml,tick} from './helpers/dom.mjs';
import {IDBDatabase} from 'fake-indexeddb';
test('Unavailable IndexedDB keeps demos usable and refuses XML import without a persistent destination',async t=>{
  const {$,document}=await domFixture(t);globalThis.indexedDB={open:()=>{throw new Error('Storage denied');}};
  await import(`../public/app.js?storageDenied=${crypto.randomUUID()}`);
  assert.equal(document.querySelectorAll('#tracks tr').length,3);assert.match($('#library-subtitle').textContent,/Session only/);
  document.querySelector('#tracks .favorite-button').click();await tick();$('[data-view="favorites"]').click();assert.equal(document.querySelectorAll('#tracks tr').length,1);
  $('#rb-text').value=xml;$('#rb-preview').click();await $('#rb-import').onclick();assert.match($('#rb-summary').textContent,/XML import was not applied/);assert.equal($('#rb-import').disabled,false);assert.equal($('#rb-track').value,'');
  $('[data-view="all"]').click();assert.equal(document.querySelectorAll('#tracks tr').length,3);
});
test('Failure reading an opened library disables writes and preserves the existing record',async t=>{
  const {$,document}=await domFixture(t);
  await new Promise((resolve,reject)=>{const request=indexedDB.open('vector-dj',1);request.onupgradeneeded=()=>request.result.createObjectStore('tracks',{keyPath:'id'});request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,tx=db.transaction('tracks','readwrite');tx.objectStore('tracks').put({id:'sentinel',title:'Keep existing',cues:[]});tx.oncomplete=()=>{db.close();resolve();};};});
  const original=IDBDatabase.prototype.transaction;let fail=true;IDBDatabase.prototype.transaction=function(names,mode,...rest){if(fail&&mode==='readonly')throw new Error('Read denied');return original.call(this,names,mode,...rest);};
  t.after(()=>{IDBDatabase.prototype.transaction=original;});
  await import(`../public/app.js?openedButUnreadable=${crypto.randomUUID()}`);
  assert.equal(document.querySelectorAll('#tracks tr').length,3);assert.match($('#library-subtitle').textContent,/Session only/);
  $('#rb-text').value=xml;$('#rb-preview').click();await $('#rb-import').onclick();assert.match($('#rb-summary').textContent,/XML import was not applied/);
  fail=false;const records=await new Promise((resolve,reject)=>{const request=indexedDB.open('vector-dj',1);request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,tx=db.transaction('tracks','readonly'),query=tx.objectStore('tracks').getAll();tx.oncomplete=()=>{db.close();resolve(query.result);};};});
  assert.deepEqual(records.map(r=>r.id),['sentinel']);
});
test('Read-only storage failure starts a session library and does not stop navigation',async t=>{
  const {$,document}=await domFixture(t);
  globalThis.indexedDB={open:()=>{const request={};queueMicrotask(()=>{request.error=new Error('Database read failed');request.onerror();});return request;}};
  await import(`../public/app.js?storageError=${crypto.randomUUID()}`);
  assert.match($('#toast').textContent,/Local storage is unavailable/);assert.equal(document.querySelectorAll('#tracks tr').length,3);
  $('#search').value='does not exist';$('#search').oninput();assert.equal($('#empty-state').hidden,false);
  $('#search').value='';$('#search').oninput();assert.equal(document.querySelectorAll('#tracks tr').length,3);
});
