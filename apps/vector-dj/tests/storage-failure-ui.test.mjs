import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture,xml,tick} from './helpers/dom.mjs';
test('Unavailable IndexedDB keeps demos usable and refuses XML import without a persistent destination',async t=>{
  const {$,document}=await domFixture(t);globalThis.indexedDB={open:()=>{throw new Error('Storage denied');}};
  await import(`../public/app.js?storageDenied=${crypto.randomUUID()}`);
  assert.equal(document.querySelectorAll('#tracks tr').length,3);assert.match($('#library-subtitle').textContent,/Session only/);
  document.querySelector('#tracks .favorite-button').click();await tick();$('[data-view="favorites"]').click();assert.equal(document.querySelectorAll('#tracks tr').length,1);
  $('#rb-text').value=xml;$('#rb-preview').click();await $('#rb-import').onclick();assert.match($('#rb-summary').textContent,/XML import was not applied/);assert.equal($('#rb-import').disabled,false);assert.equal($('#rb-track').value,'');
  $('[data-view="all"]').click();assert.equal(document.querySelectorAll('#tracks tr').length,3);
});
test('Read-only storage failure starts a session library and does not stop navigation',async t=>{
  const {$,document}=await domFixture(t);
  globalThis.indexedDB={open:()=>{const request={};queueMicrotask(()=>{request.error=new Error('Database read failed');request.onerror();});return request;}};
  await import(`../public/app.js?storageError=${crypto.randomUUID()}`);
  assert.match($('#toast').textContent,/Local storage is unavailable/);assert.equal(document.querySelectorAll('#tracks tr').length,3);
  $('#search').value='does not exist';$('#search').oninput();assert.equal($('#empty-state').hidden,false);
  $('#search').value='';$('#search').oninput();assert.equal(document.querySelectorAll('#tracks tr').length,3);
});
