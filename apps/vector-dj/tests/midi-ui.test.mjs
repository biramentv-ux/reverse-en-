import test from 'node:test';
import assert from 'node:assert/strict';
import {mountMidi} from '../public/midi-ui.js';
import {midiTargets} from '../public/midi-targets.js';
import {renderMixerLayout} from '../public/mixer-layout.js';
import {domFixture,tick} from './helpers/dom.mjs';
test('MIDI Learn captures a synthetic input without moving the control, then applies and removes the mapping',async t=>{
  const {$,document}=await domFixture(t);renderMixerLayout(document,['a','b','c','d']);
  const secure=Object.getOwnPropertyDescriptor(globalThis,'isSecureContext');Object.defineProperty(globalThis,'isSecureContext',{value:true,configurable:true});
  t.after(()=>{if(secure)Object.defineProperty(globalThis,'isSecureContext',secure);else delete globalThis.isSecureContext;});
  const input={id:'controller',name:'Test controller',manufacturer:'Synthetic',state:'connected',open:async()=>{},close:async()=>{}},errors=[];
  navigator.requestMIDIAccess=async options=>{assert.equal(options.sysex,false);return {inputs:new Map([[input.id,input]])};};
  navigator.permissions={query:async()=>({state:'granted'})};
  mountMidi({beforeConnect:async()=>{},notify:()=>{},onError:e=>errors.push(e)});
  await $('#midi-connect').onclick();assert.equal($('#midi-indicator').textContent,'ON');assert.equal($('#midi-learn').disabled,false);
  $('#midi-target').value='mix.master';$('#midi-target').onchange();$('#midi-pickup').checked=false;
  await $('#midi-learn').onclick();input.onmidimessage({data:new Uint8Array([0xb0,7,10])});assert.equal($('#master').value,'0.75');assert.match($('#midi-feedback').textContent,/Mapped Master/);assert.equal($('#midi-mappings').rows.length,1);
  input.onmidimessage({data:new Uint8Array([0xb0,7,127])});assert.equal($('#master').value,'1');assert.equal(JSON.parse(localStorage.getItem('vector-midi-mapping')).mappings.length,1);
  $('#midi-mappings button').click();assert.equal($('#midi-mappings').rows.length,0);
  $('#midi-mode').value='relative-offset';$('#midi-mode').onchange();$('#midi-step').value='20';await $('#midi-learn').onclick();assert.match($('#midi-feedback').textContent,/between 0.1% and 10%/);
  await $('#midi-disconnect').onclick();assert.equal(input.onmidimessage,null);assert.equal($('#midi-indicator').textContent,'OFF');assert.equal(errors.length,1);
});
test('MIDI targets normalize real mixer controls and tolerate removed or unavailable controls',async t=>{
  const {$,document}=await domFixture(t);renderMixerLayout(document,['a','b','c','d']);
  const targets=new Map(midiTargets(document).map(target=>[target.id,target]));
  const master=targets.get('mix.master');let inputs=0;$('#master').oninput=()=>inputs++;
  assert.equal(master.exists(),true);assert.equal(master.available(),true);master.set(.2);assert.equal(master.get(),.2);assert.equal(inputs,1);
  $('#master').disabled=true;assert.equal(master.available(),false);$('#master').remove();assert.equal(master.exists(),false);assert.equal(master.available(),false);master.set(.5);
  const pad=targets.get('sampler.pad1');let source;$('.sample-pad').addEventListener('sampler-trigger',e=>{source=e.detail;});pad.run('source');assert.equal(source,'source');$('.sample-pad').disabled=true;assert.equal(pad.available(),false);document.querySelectorAll('.sample-pad').forEach(pad=>pad.remove());pad.run();assert.equal(pad.exists(),false);
  assert.equal(targets.get('deck.d.play').exists(),false);
});
test('MIDI panel reports unsupported hosts and handles corrupt saved and pasted mappings',async t=>{
  const {$}=await domFixture(t),errors=[],notices=[];
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'isSecureContext');Object.defineProperty(globalThis,'isSecureContext',{value:false,writable:true,configurable:true});
  t.after(()=>{if(descriptor)Object.defineProperty(globalThis,'isSecureContext',descriptor);else delete globalThis.isSecureContext;});
  localStorage.setItem('vector-midi-mapping','broken');
  mountMidi({beforeConnect:async()=>{},notify:m=>notices.push(m),onError:e=>errors.push(e)});
  assert.match(notices[0],/could not be loaded/);$('#midi-button').click();await tick();assert.equal($('#midi-dialog').open,true);assert.match($('#midi-permission').textContent,/secure page/);
  globalThis.isSecureContext=true;$('#midi-button').click();await tick();assert.match($('#midi-permission').textContent,/unavailable/);assert.equal($('#midi-connect').disabled,true);
  $('#midi-json').value='invalid';await $('#midi-import').onclick();assert.equal(errors.length,1);assert.ok($('#midi-feedback').textContent.length);
  $('#midi-retarget').checked=true;await $('#midi-import').onclick();assert.match($('#midi-feedback').textContent,/Select a connected/);
  $('#midi-cancel-learn').onclick();assert.equal($('#midi-feedback').textContent,'Learning canceled.');
  $('#midi-target').onchange();$('#midi-mode').onchange();await $('#midi-learn').onclick();
  await $('#midi-disconnect').onclick();assert.match($('#midi-feedback').textContent,/mapping is kept/);$('#close-midi').click();assert.equal($('#midi-dialog').open,false);
});


test('MIDI output remains off until consent, selection and Start; disconnect sends Stop',async t=>{
  const {$,document}=await domFixture(t);renderMixerLayout(document,['a','b','c','d']);
  const messages=[],out={id:'clock-physical',name:'Virtual clock peer',manufacturer:'QA',state:'connected',
    opened:0,closed:0,cleared:0,
    async open(){this.opened++;},async close(){this.closed++;},
    clear(){this.cleared++;},send(data,at){messages.push({status:data[0],at});}};
  navigator.requestMIDIAccess=async opts=>{
    assert.equal(opts.sysex,false);
    return {inputs:new Map(),outputs:new Map([[out.id,out]])};
  };
  const errors=[];
  mountMidi({beforeConnect:async()=>{},notify:()=>{},onError:e=>errors.push(e)});
  assert.equal($('#midi-clock-start').disabled,true);
  assert.equal(messages.length,0);
  await $('#midi-connect').onclick();
  assert.equal($('#midi-clock-start').disabled,true,'explicitly choose an output');
  $('#midi-clock-output').value=out.id;
  $('#midi-clock-output').onchange();
  assert.equal($('#midi-clock-start').disabled,false);
  $('#midi-clock-bpm').value='124';
  await $('#midi-clock-start').onclick();
  assert.equal($('#midi-clock-start').disabled,true);
  assert.equal($('#midi-clock-stop').disabled,false);
  assert.equal(messages[0].status,0xfa);
  assert.ok(messages.some(x=>x.status===0xf8));
  $('#midi-clock-stop').onclick();
  assert.equal($('#midi-clock-stop').disabled,true);
  assert.equal(messages.at(-1).status,0xfc);
  assert.ok(out.cleared>=1);
  await $('#midi-disconnect').onclick();
  assert.equal(out.closed,1);
  assert.equal(errors.length,0);
});


test('SYNC MASTER tempo follow is optional, uses live BPM and stops if deck transport ends',async t=>{
  const {$,document}=await domFixture(t);renderMixerLayout(document,['a','b','c','d']);
  const sent=[],out={id:'out',state:'connected',name:'Clock receiver',
    async open(){},async close(){},clear(){},send(data){sent.push(data[0]);}};
  navigator.requestMIDIAccess=async()=>({inputs:new Map(),outputs:new Map([[out.id,out]])});
  let masterTempo=null;const errors=[];
  const ui=mountMidi({beforeConnect:async()=>{},notify:()=>{},onError:e=>errors.push(e),
    getMasterTempo:()=>masterTempo});
  // The test explicitly disconnects while its DOM fixture is still mounted.
  await $('#midi-connect').onclick();
  $('#midi-clock-output').value=out.id;$('#midi-clock-output').onchange();
  $('#midi-clock-follow').checked=true;$('#midi-clock-follow').onchange();
  assert.equal($('#midi-clock-bpm').disabled,true);
  await $('#midi-clock-start').onclick();
  assert.match($('#midi-feedback').textContent,/Play a loaded SYNC MASTER/);
  assert.equal(ui.clock.running,false);
  masterTempo=126;
  await $('#midi-clock-start').onclick();
  assert.equal(ui.clock.bpm,126);
  assert.equal(sent[0],0xfa);
  masterTempo=130;
  await new Promise(resolve=>setTimeout(resolve,220));
  assert.equal(ui.clock.bpm,130);
  masterTempo=null;
  await new Promise(resolve=>setTimeout(resolve,220));
  assert.equal(ui.clock.running,false);
  assert.equal(sent.at(-1),0xfc);
  assert.equal($('#midi-clock-stop').disabled,true);
  await $('#midi-disconnect').onclick();
});

test('Failed first clock pulse never starts the SYNC MASTER follow interval',async t=>{
  const {$,document}=await domFixture(t);renderMixerLayout(document,['a','b','c','d']);
  const sent=[],errors=[],out={id:'out',state:'connected',name:'Clock receiver',
    async open(){},async close(){},clear(){},send(data){if(data[0]===0xf8)throw Error('pulse failed');sent.push(data[0]);}};
  navigator.requestMIDIAccess=async()=>({inputs:new Map(),outputs:new Map([[out.id,out]])});
  const ui=mountMidi({beforeConnect:async()=>{},notify:()=>{},onError:e=>errors.push(e),getMasterTempo:()=>126});
  await $('#midi-connect').onclick();$('#midi-clock-output').value=out.id;$('#midi-clock-output').onchange();
  $('#midi-clock-follow').checked=true;$('#midi-clock-follow').onchange();
  const original=window.setInterval;let starts=0;
  window.setInterval=(...args)=>{starts++;return original.apply(window,args);};
  try{
    await $('#midi-clock-start').onclick();
    assert.equal(ui.clock.running,false);assert.equal(starts,0);
    assert.deepEqual(sent,[0xfa,0xfc]);assert.ok(errors.some(e=>e.message==='pulse failed'));
    assert.equal($('#midi-clock-stop').disabled,true);
  }finally{window.setInterval=original;await $('#midi-disconnect').onclick();}
});

test('Pending Clock open is revoked by disconnect, hide, or Stop and cannot send transport',async t=>{
  const {$,document,dom}=await domFixture(t);renderMixerLayout(document,['a','b','c','d']);
  let finish,opened=0,closed=0;const sent=[],errors=[];
  const out={id:'out',state:'connected',name:'Clock receiver',
    open(){opened++;return new Promise(resolve=>{finish=resolve;});},
    async close(){closed++;},clear(){},send(data){sent.push(data[0]);}};
  navigator.requestMIDIAccess=async()=>({inputs:new Map(),outputs:new Map([[out.id,out]])});
  const ui=mountMidi({beforeConnect:async()=>{},notify:()=>{},onError:e=>errors.push(e)});
  const connect=async()=>{await $('#midi-connect').onclick();$('#midi-clock-output').value=out.id;$('#midi-clock-output').onchange();};
  await connect();
  let start=$('#midi-clock-start').onclick();await tick();
  assert.equal(opened,1);assert.equal($('#midi-clock-start').disabled,true);
  await $('#midi-clock-start').onclick();assert.equal(opened,1);
  await $('#midi-disconnect').onclick();finish();await start;
  assert.equal(ui.clock.running,false);assert.deepEqual(sent,[]);assert.equal(closed,1);
  await connect();
  start=$('#midi-clock-start').onclick();await tick();
  Object.defineProperty(document,'hidden',{value:true,configurable:true});
  document.dispatchEvent(new dom.window.Event('visibilitychange'));
  Object.defineProperty(document,'hidden',{value:false,configurable:true});
  document.dispatchEvent(new dom.window.Event('visibilitychange'));
  finish();await start;
  assert.equal(ui.clock.running,false);assert.deepEqual(sent,[]);assert.equal(closed,2);
  start=$('#midi-clock-start').onclick();await tick();
  $('#midi-clock-stop').onclick();finish();await start;
  assert.equal(ui.clock.running,false);assert.deepEqual(sent,[]);assert.equal(closed,3);
  start=$('#midi-clock-start').onclick();await tick();finish();await start;
  assert.equal(ui.clock.running,true);assert.equal(sent[0],0xfa);assert.equal(errors.length,0);
  await ui.disconnect();
});
test('Passive Clock IN watchdog clears a locked BPM after silence with no extra MIDI callback',async t=>{
  const {$,document,dom}=await domFixture(t);renderMixerLayout(document,['a','b','c','d']);
  const before=Object.getOwnPropertyDescriptor(globalThis,'performance');
  let stamp=1000;
  Object.defineProperty(globalThis,'performance',{value:{now:()=>stamp},configurable:true});
  t.after(()=>{if(before)Object.defineProperty(globalThis,'performance',before);else delete globalThis.performance;});
  const input={id:'clock-input',name:'Synthetic clock source',state:'connected',open:async()=>{},close:async()=>{}};
  const sent=[],out={id:'out',state:'connected',name:'Never auto-start',open:async()=>{},close:async()=>{},clear(){},send(data){sent.push(data[0]);}};
  navigator.requestMIDIAccess=async()=>({inputs:new Map([[input.id,input]]),outputs:new Map([[out.id,out]])});
  const errors=[],ui=mountMidi({beforeConnect:async()=>{},notify:()=>{},onError:e=>errors.push(e)});
  await $('#midi-connect').onclick();
  input.onmidimessage({data:new Uint8Array([0xfa])});
  for(let i=0;i<32;i++){stamp=1000+i*20;input.onmidimessage({data:new Uint8Array([0xf8])});}
  assert.equal(ui.clockMonitor.snapshot().locked,true);
  assert.match($('#midi-clock-in').textContent,/125\.00 BPM detected/);
  const last=stamp;
  stamp=last+501; // no more input messages, only the watchdog can update the panel
  for(let i=0;i<15&&ui.clockMonitor.snapshot().locked;i++)await new Promise(resolve=>setTimeout(resolve,50));
  assert.equal(ui.clockMonitor.snapshot().locked,false);
  assert.equal(ui.clockMonitor.snapshot().bpm,null);
  assert.match($('#midi-clock-in').textContent,/idle.*listening only/);
  assert.equal(ui.clock.running,false);assert.equal(sent.length,0);
  for(let i=0;i<25;i++){stamp=last+800+i*25;input.onmidimessage({data:new Uint8Array([0xf8])});}
  assert.match($('#midi-clock-in').textContent,/100\.00 BPM detected/);
  input.onmidimessage({data:new Uint8Array([0xfc])});
  assert.match($('#midi-clock-in').textContent,/idle.*listening only/);
  await $('#midi-disconnect').onclick();
  assert.equal(ui.clockMonitor.snapshot().locked,false);
  assert.equal(sent.length,0);assert.equal(errors.length,0);
});
