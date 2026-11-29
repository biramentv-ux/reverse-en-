import test from 'node:test';
import assert from 'node:assert/strict';
import {MidiRouter} from '../public/midi-router.js';
import {MidiConnection} from '../public/midi-connection.js';
import {MidiAutoMapper,detectMidiController,midiFingerprint} from '../public/midi-auto-map.js';
import {mountMidi} from '../public/midi-ui.js';
import {renderMixerLayout} from '../public/mixer-layout.js';
import {domFixture,tick} from './helpers/dom.mjs';

function storage(){
  const data=new Map();
  return {getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),
    data};
}
const targets=[{id:'play',kind:'button',run:()=>{},available:()=>true},
  {id:'gain',kind:'continuous',get:()=>.5,set:()=>{},available:()=>true}];
const one=(device,target='play')=>({
  deviceId:device.id,deviceName:device.name,type:'note',channel:0,number:36,
  target,mode:'button',pickup:false,invert:false,step:.01
});

test('Known controllers are only identified by name, not falsely assigned factory commands',()=>{
  const flx=detectMidiController({name:'Pioneer DJ · DDJ-FLX6-GT MIDI'});
  assert.equal(flx.id,'ddj-flx6-gt');assert.equal(flx.verifiedFactoryMap,false);
  assert.equal(detectMidiController({name:'Native Instruments · TRAKTOR KONTROL S4 MK3 MIDI'}).status,'native-protocol-required');
  assert.equal(detectMidiController({name:'KONTROL X1 MK2'}).id,'x1-mk2');
  assert.equal(detectMidiController({name:'Generic USB MIDI'}),null);
  assert.equal(detectMidiController({name:'Random S4MK3'}),null);
  assert.equal(midiFingerprint({name:'Pioneer DJ · DDJ-FLX4 MIDI'}),
    midiFingerprint({name:'DDJ-FLX4'}));
});

test('A learned MIDI profile is recalled after a MIDI port id changes',()=>{
  const store=storage(),old={id:'usb-1',name:'Pioneer DJ · DDJ-FLX4 MIDI'},
    fresh={id:'usb-9',name:'Pioneer DJ · DDJ-FLX4 MIDI'};
  const router=new MidiRouter(targets),auto=new MidiAutoMapper({router,storage:store});
  assert.equal(auto.attach(old).count,0);
  router.setMappings([one(old)]);auto.remember();
  assert.equal(auto.describe(old).count,1);
  auto.detach();
  const next=new MidiRouter(targets),restored=new MidiAutoMapper({router:next,storage:store});
  assert.equal(restored.attach(fresh).restored,true);
  assert.equal(next.mappings.length,1);
  assert.equal(next.mappings[0].deviceId,fresh.id);
  assert.equal(next.handle(old,[0x90,36,127]).kind,'unmapped');
  assert.equal(next.handle(fresh,[0x90,36,127]).kind,'applied');
  assert.match(restored.statusText(),/restored automatically/i);
});

test('Only one uniquely saved controller can be automatically selected among multiple inputs',()=>{
  const store=storage(),a={id:'a',name:'DDJ-FLX4'},
    b={id:'b',name:'Native Instruments TRAKTOR KONTROL X1 MK2'};
  const router=new MidiRouter(targets),auto=new MidiAutoMapper({router,storage:store});
  assert.equal(auto.chooseInput([a,b]),null);
  auto.attach(a,[a,b]);router.setMappings([one(a)]);auto.remember();
  assert.equal(auto.chooseInput([a,b]),'a');
  assert.equal(auto.chooseInput([a,b],'b'),'b');
  auto.detach();auto.attach(b,[a,b]);router.setMappings([one(b)]);auto.remember();
  assert.equal(auto.chooseInput([a,b]),null);
  assert.equal(auto.chooseInput([a]),'a');
});

test('Two identical MIDI inputs disable automatic restore and do not overwrite the saved profile',()=>{
  const store=storage(),a={id:'a',name:'DDJ-FLX4'},b={id:'b',name:'DDJ-FLX4'};
  const router=new MidiRouter(targets),auto=new MidiAutoMapper({router,storage:store});
  auto.attach(a,[a]);router.setMappings([one(a)]);auto.remember();
  assert.equal(auto.chooseInput([a,b]),null);
  const ambiguous=auto.attach(b,[a,b]);
  assert.equal(ambiguous.ambiguous,true);
  assert.equal(router.mappings.length,0);
  router.setMappings([one(b)]);auto.remember();auto.detach();
  assert.equal(auto.attach(a,[a]).restored,true);
  assert.equal(router.mappings[0].deviceId,'a');
  assert.match(auto.statusText(),/saved user mappings/);
});

test('Existing single-file user mappings migrate and retarget without guessing Note/CC',()=>{
  const source={id:'legacy',name:'DDJ-FLX4 MIDI'};
  const router=new MidiRouter(targets);router.setMappings([one(source)]);
  const auto=new MidiAutoMapper({router,storage:storage()});
  const current={id:'new-browser-id',name:'DDJ-FLX4'};
  const status=auto.attach(current);
  assert.equal(status.restored,true);
  assert.equal(router.mappings[0].deviceId,current.id);
  assert.equal(router.mappings[0].number,36);
});

test('Exact legacy port id remains usable when the device display label changes',()=>{
  const old={id:'stable-id',name:'Controller'},fresh={id:'stable-id',name:'New driver name'};
  const router=new MidiRouter(targets);router.setMappings([one(old)]);
  const auto=new MidiAutoMapper({router,storage:storage()});
  assert.equal(auto.attach(fresh).restored,true);
  assert.equal(router.mappings[0].deviceName,fresh.name);
});

test('Corrupt persisted profiles cannot cause unvalidated actions or crash MIDI Learn',()=>{
  const store=storage(),input={id:'safe',name:'DDJ-FLX4'};
  store.setItem('vector-midi-auto-profiles-v1',JSON.stringify({
    format:'vector-midi-auto-profiles',version:1,profiles:[{
      fingerprint:midiFingerprint(input),name:'DDJ-FLX4',
      mappings:[{type:'note',channel:0,number:36,target:'nonexistent',mode:'button'}]
    }]
  }));
  const router=new MidiRouter(targets);
  const auto=new MidiAutoMapper({router,storage:store});
  const status=auto.attach(input);
  assert.ok(status.error);
  assert.equal(router.mappings.length,0);
  assert.match(auto.statusText(),/invalid/);
});

test('MIDI connection prefers a uniquely saved input and recovers after hotplug with a new id',async()=>{
  const a={id:'a',name:'Audio MIDI',state:'connected',async open(){},async close(){}},
    b={id:'b',name:'Controller',state:'connected',async open(){},async close(){}};
  const access={inputs:new Map([['a',a],['b',b]]),onstatechange:null};
  const c=new MidiConnection({requestAccess:async()=>access,
    chooseInput:inputs=>inputs.find(p=>p.name.includes('Controller'))?.id||null});
  await c.connect();
  assert.equal(c.port,b);
  b.state='disconnected';access.inputs.delete('b');access.onstatechange({port:b});
  assert.equal(c.port,null);
  const replacement={id:'b-replugged',name:'Controller',state:'connected',
    async open(){},async close(){}};
  access.inputs.set(replacement.id,replacement);
  access.onstatechange({port:replacement});
  await tick();
  assert.equal(c.port,replacement);
  await c.disconnect();
});

test('Real MIDI panel restores learned controls and suggests model after a reconnect',async t=>{
  const {$,document}=await domFixture(t);
  renderMixerLayout(document,['a','b','c','d']);
  const input={id:'old',name:'DDJ-FLX4 MIDI',manufacturer:'Pioneer DJ',
    state:'connected',async open(){},async close(){}},errors=[];
  const access={inputs:new Map([[input.id,input]]),onstatechange:null,outputs:new Map()};
  navigator.requestMIDIAccess=async()=>access;
  navigator.permissions={query:async()=>({state:'granted'})};
  mountMidi({beforeConnect:async()=>{},notify:()=>{},onError:error=>errors.push(error)});
  await $('#midi-connect').onclick();
  assert.equal($('#rbx-pack-model').value,'ddj-flx4');
  assert.match($('#midi-autodetect').textContent,/DDJ-FLX4/);
  $('#midi-target').value='mix.master';$('#midi-target').onchange();
  $('#midi-pickup').checked=false;
  await $('#midi-learn').onclick();
  input.onmidimessage({data:new Uint8Array([0xb0,7,0])});
  assert.equal($('#midi-mappings').rows.length,1);
  assert.equal($('#master').value,'0.75');
  input.onmidimessage({data:new Uint8Array([0xb0,7,127])});
  assert.equal($('#master').value,'1');
  input.state='disconnected';access.inputs.delete(input.id);
  access.onstatechange({port:input});
  assert.equal(input.onmidimessage,null);
  const newPort={id:'new',name:'DDJ-FLX4 MIDI',manufacturer:'Pioneer DJ',
    state:'connected',async open(){},async close(){}};
  access.inputs.set(newPort.id,newPort);
  access.onstatechange({port:newPort});
  await tick();
  assert.equal(typeof newPort.onmidimessage,'function');
  assert.match($('#midi-autodetect').textContent,/restored automatically/);
  $('#master').value='0.75';
  newPort.onmidimessage({data:new Uint8Array([0xb0,7,127])});
  assert.equal($('#master').value,'1');
  assert.equal(errors.length,0);
  await $('#midi-disconnect').onclick();
});
