import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture} from './helpers/dom.mjs';
import {SMART_STORAGE_KEY,readSmartCollection,SmartPlaylistStore} from '../public/smart-playlists.js';
import {mountSmartPlaylists} from '../public/smart-playlists-ui.js';

const valid={id:'techno_picks',name:'Techno',match:'all',rules:[{field:'genre',op:'contains',value:'Techno'}]};
const legacy={id:'legacy_date',name:'Legacy date',match:'all',rules:[{field:'dateAdded',op:'gte',value:'2027-02-31'}]};
const newItem={...valid,id:'new_picks',name:'New picks'};
const raw=JSON.stringify({version:1,playlists:[valid,legacy]},null,2)+'\n';
const storageWith=value=>({raw:value,writes:0,getItem(){return this.raw;},setItem(_,value){this.writes++;this.raw=value;}});

test('invalid saved collection fails closed without dropping an unrelated valid playlist',()=>{
  const storage=storageWith(raw);
  assert.throws(()=>readSmartCollection(storage),/recover/i);
  const store=new SmartPlaylistStore(storage);
  assert.match(store.recoveryStatus(),/recover/i);
  for(const action of [()=>store.all(),()=>store.get(valid.id),()=>store.exportJson(),()=>store.upsert(newItem),()=>store.delete(valid.id),()=>store.importJson(JSON.stringify({version:1,playlists:[newItem]})),()=>store.write([])]){
    assert.throws(action,/recover/i);
    assert.equal(storage.raw,raw);
    assert.equal(storage.writes,0);
  }
  assert.equal(store.exportRecoveryJson(),raw);
  assert.equal(storage.raw,raw);
});

test('a late invalid persisted value blocks overwrite and masking export; valid collections retain original behavior',()=>{
  const storage=storageWith(JSON.stringify({version:1,playlists:[valid]}));
  const store=new SmartPlaylistStore(storage);
  assert.equal(store.get(valid.id).name,'Techno');
  assert.equal(store.upsert(newItem).length,2);
  assert.equal(JSON.parse(store.exportJson()).playlists.length,2);
  storage.raw=raw;
  const before=storage.writes;
  assert.throws(()=>store.upsert(newItem),/recover/i);
  assert.throws(()=>store.exportJson(),/recover/i);
  assert.equal(store.exportRecoveryJson(),raw);
  assert.equal(storage.raw,raw);assert.equal(storage.writes,before);
});

test('legacy recovery leaves library usable, explicitly disables destructive controls and copies original JSON only on request',async t=>{
  const {$,document}=await domFixture(t,'<section class="library"></section>');
  const window=document.defaultView;
  window.localStorage.setItem(SMART_STORAGE_KEY,raw);
  const tracks=[{id:'a',genre:'Techno'},{id:'b',genre:'House'}];
  let changes=0;
  const ui=mountSmartPlaylists({document,getTracks:()=>tracks,onChange:()=>changes++});
  assert.match($('#smart-status').textContent,/recover/i);
  assert.match($('#smart-status').textContent,/unchanged/i);
  for(const id of ['smart-active','smart-new','smart-save','smart-delete','smart-import','smart-export','smart-add-rule'])assert.equal($('#'+id).disabled,true,id);
  assert.equal(ui.active(),null);assert.deepEqual(ui.filtered(tracks),tracks);assert.equal(changes,0);
  assert.equal($('#smart-export-recovery').hidden,false);
  $('#smart-export-recovery').click();
  assert.equal($('#smart-json').value,raw);
  assert.equal(window.localStorage.getItem(SMART_STORAGE_KEY),raw);
  assert.equal(changes,0);
});

test('read errors fail closed and recovery stays sticky even after the storage is externally changed',()=>{
  let writes=0,broken=true;
  const storage={getItem(){if(broken)throw Error('read unavailable');return JSON.stringify({version:1,playlists:[valid]});},setItem(){writes++;}};
  const store=new SmartPlaylistStore(storage);
  assert.match(store.recoveryStatus(),/recover/i);
  assert.equal(store.hasRecoveryJson(),false);
  assert.throws(()=>store.exportRecoveryJson(),/No original/);
  broken=false;
  assert.throws(()=>store.upsert(newItem),/recover/i);
  assert.throws(()=>store.exportJson(),/recover/i);
  assert.equal(writes,0);
  assert.equal(new SmartPlaylistStore(storage).get(valid.id).name,'Techno');
});

test('stale direct writes cannot replace a newly changed valid collection',()=>{
  const storage=storageWith(JSON.stringify({version:1,playlists:[valid]}));
  const store=new SmartPlaylistStore(storage),changed=JSON.stringify({version:1,playlists:[valid,newItem]});
  storage.raw=changed;
  assert.throws(()=>store.write([]),/changed in another session/);
  assert.equal(storage.raw,changed);assert.equal(storage.writes,0);
  assert.equal(store.all().length,2);
});

test('copy-original refuses if the text field normalizes line endings; exact raw remains available and untouched',async t=>{
  const {$,document}=await domFixture(t,'<section class="library"></section>');
  const original=raw.replaceAll('\n','\r\n'),storage=document.defaultView.localStorage;
  storage.setItem(SMART_STORAGE_KEY,original);
  const ui=mountSmartPlaylists({document,getTracks:()=>[],onChange:()=>{}});
  assert.equal(ui.store.exportRecoveryJson(),original);
  $('#smart-export-recovery').click();
  assert.equal($('#smart-json').value,'');
  assert.match($('#smart-status').textContent,/cannot preserve the original bytes/);
  assert.equal(storage.getItem(SMART_STORAGE_KEY),original);
});

test('late invalid data puts an existing UI into recovery even when a stale event handler is invoked',async t=>{
  const {$,document}=await domFixture(t,'<section class="library"></section>');
  const storage=document.defaultView.localStorage,tracks=[{id:'a',genre:'Techno'},{id:'b',genre:'House'}];
  storage.setItem(SMART_STORAGE_KEY,JSON.stringify({version:1,playlists:[valid]}));
  let updates=0;
  const ui=mountSmartPlaylists({document,getTracks:()=>tracks,onChange:()=>updates++});
  $('#smart-active').value=valid.id;$('#smart-active').onchange();
  assert.equal(ui.filtered(tracks).length,1);
  storage.setItem(SMART_STORAGE_KEY,raw);
  const formerUpdates=updates;
  $('#smart-save').onclick();
  assert.match($('#smart-status').textContent,/recover/i);
  assert.equal($('#smart-save').disabled,true);
  assert.deepEqual(ui.filtered(tracks),tracks);
  $('#smart-import').onclick();$('#smart-delete').onclick();$('#smart-export').onclick();
  assert.equal(updates,formerUpdates);
  assert.equal(storage.getItem(SMART_STORAGE_KEY),raw);
});
