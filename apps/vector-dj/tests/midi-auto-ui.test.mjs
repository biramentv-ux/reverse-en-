import test from 'node:test';
import assert from 'node:assert/strict';
import {mountMidi} from '../public/midi-ui.js';
import {renderMixerLayout} from '../public/mixer-layout.js';
import {domFixture,tick} from './helpers/dom.mjs';
import {AUTO_MIDI_KEY} from '../public/midi-auto-detect.js';

test('automatic controller matching never requests permission before user clicks Connect',async t=>{
  const {$,document}=await domFixture(t);
  renderMixerLayout(document,['a','b','c','d']);
  let permissionCalls=0;
  navigator.requestMIDIAccess=async()=>{permissionCalls++;return {inputs:new Map()};};
  const ui=mountMidi({beforeConnect:async()=>{},notify:()=>{},onError:error=>{throw error;}});
  assert.equal(permissionCalls,0);
  assert.equal($('#midi-auto-badge').textContent,'NO MIDI ACCESS');
  assert.equal($('#midi-auto-trust').disabled,true);
  assert.match($('#midi-auto-device').textContent,/Connect MIDI/);
  await $('#midi-connect').onclick();
  assert.equal(permissionCalls,1);
  assert.equal($('#midi-auto-badge').textContent,'SCAN READY');
  await ui.disconnect();
});
test('learn a real physical DDJ input, opt into trust, then auto-bind the same model to a newly assigned port',async t=>{
  const {$,document}=await domFixture(t);
  renderMixerLayout(document,['a','b','c','d']);
  const make=id=>({id,name:'DDJ-FLX4 MIDI',manufacturer:'Pioneer DJ',state:'connected',
    async open(){},async close(){}});
  const old=make('usb-old'),fresh=make('usb-new');
  let next=old;
  const errors=[];
  navigator.requestMIDIAccess=async()=>({inputs:new Map([[next.id,next]]),outputs:new Map()});
  navigator.permissions={query:async()=>({state:'granted'})};
  const ui=mountMidi({beforeConnect:async()=>{},notify:()=>{},onError:e=>errors.push(e)});
  await $('#midi-connect').onclick();
  assert.match($('#midi-auto-device').textContent,/DDJ-FLX4/);
  assert.equal($('#midi-auto-learn').disabled,false);
  $('#midi-target').value='mix.master';$('#midi-target').onchange();
  $('#midi-pickup').checked=false;
  await $('#midi-learn').onclick();
  old.onmidimessage({data:new Uint8Array([0xb0,7,63])});
  assert.equal($('#midi-auto-trust').disabled,false);
  const original=document.defaultView.confirm;
  document.defaultView.confirm=()=>true;t.after(()=>{document.defaultView.confirm=original;});
  $('#midi-auto-trust').click();
  assert.match($('#midi-auto-badge').textContent,/TRUSTED/);
  assert.equal(JSON.parse(localStorage.getItem(AUTO_MIDI_KEY)).devices.length,1);
  await $('#midi-disconnect').onclick();
  next=fresh;
  await $('#midi-connect').onclick();
  await tick();
  assert.equal($('#midi-input').value,'usb-new');
  const saved=JSON.parse(localStorage.getItem('vector-midi-mapping')).mappings;
  assert.equal(saved.length,1);
  assert.equal(saved[0].deviceId,'usb-new');
  assert.equal(saved[0].number,7);
  assert.equal($('#midi-auto-badge').textContent,'TRUSTED LOCAL PROFILE');
  assert.equal(errors.length,0);
  $('#midi-auto-forget').click();
  assert.equal(JSON.parse(localStorage.getItem(AUTO_MIDI_KEY)).devices.length,0);
  assert.equal(JSON.parse(localStorage.getItem('vector-midi-mapping')).mappings.length,1,
    'forgetting opt-in never deletes existing music controls');
  await ui.disconnect();
});
test('auto-detect distinguishes protocol-only hardware from learnable DDJ; no vendor data is fabricated',async t=>{
  const {$,document}=await domFixture(t);renderMixerLayout(document,['a','b','c','d']);
  const input={id:'s4hid',name:'TRAKTOR KONTROL S4 MK3',manufacturer:'Native Instruments',
    state:'connected',async open(){},async close(){}};
  navigator.requestMIDIAccess=async()=>({inputs:new Map([[input.id,input]])});
  const ui=mountMidi({beforeConnect:async()=>{},notify:()=>{},onError:()=>{}});
  await $('#midi-connect').onclick();
  assert.match($('#midi-auto-device').textContent,/S4 MK3/);
  assert.equal($('#midi-auto-learn').disabled,true);
  assert.equal($('#midi-auto-trust').disabled,true);
  assert.match($('#midi-auto-coverage').textContent,/not hardware feature parity|No live|live VECTOR/);
  await ui.disconnect();
});
