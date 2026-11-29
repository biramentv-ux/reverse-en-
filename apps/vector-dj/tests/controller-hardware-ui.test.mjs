import test from 'node:test';
import assert from 'node:assert/strict';
import {mountTraktorMappingPacks} from '../public/traktor-mapping-ui.js';
import {mountControllerHardware} from '../public/controller-hardware-ui.js';
import {MidiRouter} from '../public/midi-router.js';
import {midiTargets} from '../public/midi-targets.js';
import {domFixture,tick} from './helpers/dom.mjs';

test('hardware lab defaults to no port, no HID permission and no LED messages',async t=>{
  const {$,document}=await domFixture(t);
  const router=new MidiRouter(midiTargets(document));
  const fake={port:null,access:null,inputs:()=>[]};
  const library=mountTraktorMappingPacks({document,router,connection:fake});
  const lab=mountControllerHardware({document,router,connection:fake,clock:{running:false}});
  assert.ok($('#vector-hardware-tools'));
  assert.equal($('#vector-led-enable').disabled,true);
  assert.equal($('#vector-led-derive').disabled,true);
  assert.equal($('#vector-led-disable').disabled,true);
  assert.match($('#vector-hid-status').textContent,/disconnected/);
  assert.equal(lab.feedback.active,false);
  await lab.close();library.close();
});
test('opted-in feedback uses selected MIDI output and learned note, then darkens on stop',async t=>{
  const {$,document}=await domFixture(t);
  const root=document.createElement('section');root.id='deck-a';
  const play=document.createElement('button');play.className='play';
  play.setAttribute('aria-pressed','true');root.append(play);document.body.append(root);
  const router=new MidiRouter(midiTargets(document));
  const input={id:'input1',name:'Synthetic NI controller'};
  const sent=[],output={id:'out1',name:'Explicit MIDI LED output',state:'connected',
    async open(){},send(bytes){sent.push([...bytes]);}};
  const connection={port:input,access:{outputs:new Map([[output.id,output]])},
    inputs:()=>[input],selecting:false};
  const library=mountTraktorMappingPacks({document,router,connection});
  const lab=mountControllerHardware({document,router,connection,clock:{running:false}});
  router.setMappings([{deviceId:input.id,deviceName:input.name,type:'note',channel:0,
    number:36,target:'deck.a.play',mode:'button'}]);
  lab.refresh();
  $('#vector-led-derive').click();
  assert.match($('#vector-led-map').value,/"deck.a.play"/);
  assert.equal(sent.length,0);
  $('#vector-led-output').value=output.id;
  const original=document.defaultView.confirm;
  document.defaultView.confirm=()=>true;
  t.after(()=>{document.defaultView.confirm=original;});
  $('#vector-led-enable').click();
  await tick();
  assert.equal(lab.feedback.active,true);
  assert.deepEqual(sent,[[0x90,36,127]]);
  assert.equal($('#vector-led-disable').disabled,false);
  $('#vector-led-disable').click();
  await tick();
  assert.deepEqual(sent,[[0x90,36,127],[0x90,36,0]]);
  assert.equal(lab.feedback.active,false);
  await lab.close();library.close();
});
