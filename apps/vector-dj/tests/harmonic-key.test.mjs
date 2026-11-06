import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMusicalKey,keyRelationship,isKeyMatch} from '../public/harmonic-key.js';
import {domFixture} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';
test('Recognizes musical and Camelot keys including enharmonic spellings',()=>{
  for(const [key,number,mode] of [['Am',8,'A'],['A minor',8,'A'],['C',8,'B'],['CM',8,'B'],['C# minor',12,'A'],['D♭m',12,'A'],['F♯ major',2,'B'],['8a',8,'A'],['12B',12,'B']])assert.deepEqual(parseMusicalKey(key),{number,mode});
  for(const key of ['', '13A','banana','C diminished','0B'])assert.equal(parseMusicalKey(key),null);
  assert.equal(keyRelationship('Am','8A'),'same');assert.equal(keyRelationship('Am','C'),'relative');assert.equal(keyRelationship('Am','Dm'),'adjacent');assert.equal(keyRelationship('1A','12A'),'adjacent');assert.equal(keyRelationship('Am','Cm'),'other');assert.equal(isKeyMatch('Am','?'),false);
});
test('Key filter uses leader original tags and excludes unrecognized entries',async t=>{
  const {$,document}=await domFixture(t),old=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');globalThis.AudioContext=SchedulingContext;t.after(()=>{if(old)Object.defineProperty(globalThis,'AudioContext',old);else delete globalThis.AudioContext;});
  await import(`../public/app.js?keyMatch=${crypto.randomUUID()}`);const rows=document.querySelectorAll('#tracks tr');for(let i=0;i<3;i++)await rows[i].querySelector(`[data-deck="${i}"]`).onclick();
  for(const [id,key] of [['a','Am'],['b','Dm'],['c','Cm']]){const input=$(`#deck-${id} .musical-key`);input.value=key;await input.onchange({target:input});}
  $('#harmonic-match').click();assert.equal($('#harmonic-match').getAttribute('aria-pressed'),'true');assert.equal(document.querySelectorAll('#tracks tr').length,2);assert.match($('#tracks').textContent,/After the last train/);assert.match($('#tracks').textContent,/Blue hour radio/);assert.doesNotMatch($('#tracks').textContent,/Concrete/);
  $('#crate-backup').click();$('#crate-json').value=JSON.stringify({format:'vector-crates',version:1,crates:[{id:'keys',name:'Keys',trackIds:['demo-3','demo-1','demo-2']}]});await $('#crate-import').onclick();$('#crate-backup-close').click();$('#crate-view').value='crate:keys';$('#crate-view').onchange({target:$('#crate-view')});
  assert.equal(document.querySelectorAll('#tracks tr').length,2);assert.ok([...document.querySelectorAll('#tracks [data-crate-edit]')].every(button=>button.disabled));assert.match($('#crate-hint').textContent,/key filter/);
  $('#sync-master').value='d';$('#sync-master').dispatchEvent(new document.defaultView.Event('change'));assert.equal($('#harmonic-match').getAttribute('aria-pressed'),'false');assert.match($('#toast').textContent,/recognized musical key/);
});
