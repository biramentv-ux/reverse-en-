import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture,tick} from './helpers/dom.mjs';
import {CrateStore} from '../public/crate-store.js';
test('Crate UI selects library tracks, reorders membership and restores a backup without losing songs',async t=>{
  const {$,document,dom}=await domFixture(t);await import(`../public/app.js?crates=${crypto.randomUUID()}`);
  const catalog=()=>JSON.parse(localStorage.getItem('vector-crates-v1'));
  $('#crate-new').click();$('#crate-name').value='Set';await $('#crate-form').onsubmit({preventDefault(){}});const id=catalog().crates[0].id;
  $('[data-view="all"]').click();$('#crate-select-visible').checked=true;$('#crate-select-visible').onchange({target:$('#crate-select-visible')});assert.match($('#crate-selection-count').textContent,/3 selected/);
  await $('#crate-add').onclick();assert.equal(catalog().crates[0].trackIds.length,3);
  $('#crate-view').value=`crate:${id}`;$('#crate-view').onchange({target:$('#crate-view')});
  const before=catalog().crates[0].trackIds;document.querySelector('#tracks [data-crate-move="1"]:not([disabled])').click();await tick();assert.deepEqual(catalog().crates[0].trackIds,[before[1],before[0],before[2]]);
  document.querySelector('#tracks .track-select').click();assert.match($('#crate-selection-count').textContent,/1 selected/);await $('#crate-remove').onclick();assert.equal(catalog().crates[0].trackIds.length,2);
  $('#crate-manage').click();$('#crate-name').value='Renamed';await $('#crate-form').onsubmit({preventDefault(){}});assert.equal($('#view-title').textContent,'Renamed');
  const backup=localStorage.getItem('vector-crates-v1');$('#crate-backup').click();assert.equal($('#crate-backup-dialog').open,true);
  $('#crate-json').value='invalid';await $('#crate-import').onclick();assert.ok($('#crate-backup-feedback').textContent.length);
  $('#crate-json').value=backup;await $('#crate-import').onclick();assert.match($('#crate-backup-feedback').textContent,/Crates imported/);$('#crate-backup-close').click();
  $('#search').value='no match';$('#search').oninput();assert.equal(document.querySelectorAll('#tracks tr').length,0);$('#crate-order').click();assert.equal($('#search').value,'');assert.equal(document.querySelectorAll('#tracks tr').length,2);
  dom.window.dispatchEvent(new dom.window.StorageEvent('storage',{key:'vector-crates-v1'}));await tick();
  $('[data-view="all"]').click();assert.equal(document.querySelectorAll('#tracks tr').length,3);
  $('#crate-select-visible').checked=true;$('#crate-select-visible').onchange({target:$('#crate-select-visible')});$('#crate-clear-selection').click();assert.match($('#crate-selection-count').textContent,/0 selected/);
});
test('A stale row edit refreshes the displayed crate without touching the new order',async t=>{
  const {$,document}=await domFixture(t);await import(`../public/app.js?stale-crates=${crypto.randomUUID()}`);
  const ids=[...document.querySelectorAll('#tracks tr')].slice(0,2).map(row=>row.dataset.track);
  $('#crate-backup').click();$('#crate-json').value=JSON.stringify({format:'vector-crates',version:1,crates:[{id:'shared',name:'Shared',trackIds:ids}]});await $('#crate-import').onclick();$('#crate-backup-close').click();$('#crate-view').value='crate:shared';$('#crate-view').onchange({target:$('#crate-view')});
  const other=new CrateStore(localStorage);other.moveAt('shared',0,ids[0],1,other.snapshot().revision);
  document.querySelector('#tracks [data-crate-edit="remove"]').click();await tick();
  assert.deepEqual([...document.querySelectorAll('#tracks tr')].map(row=>row.dataset.track),[ids[1],ids[0]]);assert.deepEqual(other.refresh().crates[0].trackIds,[ids[1],ids[0]]);
  document.querySelector('#tracks [data-crate-edit="remove"]').click();await tick();assert.deepEqual(other.refresh().crates[0].trackIds,[ids[0]]);
});
test('Repeated crate rows reorder the selected occurrence and removal consistently selects all copies',async t=>{
  const {$,document}=await domFixture(t);await import(`../public/app.js?repeat-crates=${crypto.randomUUID()}`);
  const ids=[...document.querySelectorAll('#tracks tr')].slice(0,2).map(row=>row.dataset.track);
  $('#crate-backup').click();$('#crate-json').value=JSON.stringify({format:'vector-crates',version:1,crates:[{id:'repeat',name:'Repeated',trackIds:[ids[0],ids[1],ids[0]]}]});await $('#crate-import').onclick();$('#crate-backup-close').click();
  $('#crate-view').value='crate:repeat';$('#crate-view').onchange({target:$('#crate-view')});
  let rows=[...document.querySelectorAll('#tracks tr')];assert.deepEqual(rows.map(r=>r.dataset.track),[ids[0],ids[1],ids[0]]);
  rows[2].querySelector('[data-crate-move="-1"]').click();await tick();rows=[...document.querySelectorAll('#tracks tr')];assert.deepEqual(rows.map(r=>r.dataset.track),[ids[0],ids[0],ids[1]]);
  rows[1].querySelector('[data-crate-edit="remove"]').click();await tick();rows=[...document.querySelectorAll('#tracks tr')];assert.deepEqual(rows.map(r=>r.dataset.track),[ids[0],ids[1]]);
  rows[0].querySelector('[data-crate-edit="duplicate"]').click();await tick();rows=[...document.querySelectorAll('#tracks tr')];assert.deepEqual(rows.map(r=>r.dataset.track),[ids[0],ids[0],ids[1]]);
  rows[1].querySelector('.track-select').click();assert.equal(rows[0].querySelector('.track-select').checked,true);await $('#crate-remove').onclick();assert.deepEqual(JSON.parse(localStorage.getItem('vector-crates-v1')).crates[0].trackIds,[ids[1]]);
});

test('Smart Playlist filtering disables occurrence edits that would target hidden crate rows',async t=>{
  const {$,document}=await domFixture(t);
  await import('../public/app.js?smart-crate-guard='+crypto.randomUUID());
  const all=[...document.querySelectorAll('#tracks tr')];
  assert.ok(all.length>=3);
  const ids=all.slice(0,2).map(row=>row.dataset.track);
  const onlyTitle=all[1].querySelector('.track-cell b').textContent;
  $('#crate-backup').click();
  $('#crate-json').value=JSON.stringify({format:'vector-crates',version:1,
    crates:[{id:'filtered',name:'Filtered crate',trackIds:ids}]});
  await $('#crate-import').onclick();
  $('#crate-backup-close').click();
  $('#crate-view').value='crate:filtered';
  $('#crate-view').onchange({target:$('#crate-view')});
  const before=JSON.parse(localStorage.getItem('vector-crates-v1')).crates[0].trackIds;
  const row=$('#smart-rules .smart-rule');
  const field=row.querySelector('select');
  field.value='title';field.dispatchEvent(new window.Event('change'));
  row.querySelector('input').value=onlyTitle;
  $('#smart-name').value='Only '+onlyTitle;
  $('#smart-save').click();
  assert.equal($('#tracks tr')?.dataset.track,ids[1]);
  const occurrence=[...document.querySelectorAll('#tracks [data-crate-edit],#tracks [data-crate-move]')];
  assert.ok(occurrence.length>0);
  assert.ok(occurrence.every(button=>button.disabled),
    'Crate occurrence indexes must never be enabled under Smart filtering');
  assert.deepEqual(JSON.parse(localStorage.getItem('vector-crates-v1')).crates[0].trackIds,before);
  $('#smart-active').value='';
  $('#smart-active').dispatchEvent(new window.Event('change'));
  assert.equal(document.querySelectorAll('#tracks tr').length,2);
  assert.ok(document.querySelector('#tracks [data-crate-edit="remove"]:not([disabled])'),
    'Clearing the Smart filter restores normal crate occurrence editing');
});


test('An initialized legacy catalog propagates to an already-open empty peer on storage event',async t=>{
 const {$,dom}=await domFixture(t);await import(`../public/app.js?legacy-crates=${crypto.randomUUID()}`);
 const value={format:'vector-crates',version:1,crates:[{id:'legacy',name:'Legacy',trackIds:Array(2000).fill('x'.repeat(995))}]};
 let delta=2000000-JSON.stringify(value).length;for(let i=0;delta>0;i++){const extra=Math.min(delta,29);value.crates[0].trackIds[i]+='x'.repeat(extra);delta-=extra;}
 const raw=JSON.stringify(value);assert.equal(raw.length,2000000);const other=new CrateStore(localStorage);other.importText(raw);
 dom.window.dispatchEvent(new dom.window.StorageEvent('storage',{key:'vector-crates-v1'}));await tick();
 assert.ok([...$('#crate-view').options].some(o=>o.value==='crate:legacy'&&o.textContent.includes('Legacy')));
 $('#crate-backup').click();$('#crate-json').value=raw;await $('#crate-import').onclick();assert.match($('#crate-backup-feedback').textContent,/too large/i);assert.equal(localStorage.getItem('vector-crates-v1'),raw);
});

for(const action of ['remove','move'])test(`Queued legacy ${action} rejects same-revision storage replacement even after UI refresh`,async t=>{
 const {$,dom,document}=await domFixture(t);await import(`../public/app.js?queued-legacy=${action}-${crypto.randomUUID()}`);
 const ids=[...document.querySelectorAll('#tracks tr')].slice(0,3).map(row=>row.dataset.track);assert.equal(ids.length,3);
 const value={format:'vector-crates',version:1,crates:[{id:'legacy',name:'Legacy',trackIds:[ids[0],ids[1],...Array(2000).fill('x'.repeat(995))]}]};
 let delta=2000000-JSON.stringify(value).length;for(let i=2;delta>0;i++){const extra=Math.min(delta,29);value.crates[0].trackIds[i]+='x'.repeat(extra);delta-=extra;}
 const raw=JSON.stringify(value);assert.equal(raw.length,2000000);localStorage.setItem('vector-crates-v1',raw);
 dom.window.dispatchEvent(new dom.window.StorageEvent('storage',{key:'vector-crates-v1'}));await tick();$('#crate-view').value='crate:legacy';$('#crate-view').onchange({target:$('#crate-view')});
 const control=()=>$('#tracks tr:first-child '+(action==='remove'?'[data-crate-edit="remove"]':'[data-crate-move="1"]'));assert.ok(control()&&!control().disabled);
 let release,pending;Object.defineProperty(navigator,'locks',{configurable:true,value:{request(key,fn){assert.equal(key,'vector-crates-v1');pending=new Promise(resolve=>{release=resolve;}).then(fn);return pending;}}});
 control().click();assert.ok(release);
 value.crates[0].trackIds[1]=ids[2];value.crates[0].trackIds[2]=value.crates[0].trackIds[2].slice(64);const replacement=JSON.stringify(value);assert.ok(replacement.length<1999980);localStorage.setItem('vector-crates-v1',replacement);
 dom.window.dispatchEvent(new dom.window.StorageEvent('storage',{key:'vector-crates-v1'}));await tick();assert.equal(document.querySelectorAll('#tracks tr')[1].dataset.track,ids[2]);
 let writes=0;const nativeSet=dom.window.Storage.prototype.setItem;dom.window.Storage.prototype.setItem=function(key,value){if(key==='vector-crates-v1')writes++;return nativeSet.call(this,key,value);};
 release();await pending.catch(()=>{});await tick();assert.equal(writes,0);assert.equal(localStorage.getItem('vector-crates-v1'),replacement);assert.match($('#crate-error').textContent,/changed in another session/);
 Object.defineProperty(navigator,'locks',{configurable:true,value:{request(key,fn){return Promise.resolve().then(fn);}}});control().click();await tick();assert.equal(writes,1);const after=JSON.parse(localStorage.getItem('vector-crates-v1'));assert.equal(after.revision,1);assert.equal(after.crates[0].trackIds[0],ids[2]);if(action==='move')assert.equal(after.crates[0].trackIds[1],ids[0]);
});
