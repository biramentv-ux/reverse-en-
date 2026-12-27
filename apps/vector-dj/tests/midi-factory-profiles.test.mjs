import test from 'node:test';
import assert from 'node:assert/strict';
import {MidiRouter} from '../public/midi-router.js';
import {FLX4_PROFILE,FLX4_MIDI_SOURCE,factoryProfileForPort,
  buildFlx4MidiMappings,installFlx4MidiMappings} from '../public/midi-factory-profiles.js';
import {mountMidi} from '../public/midi-ui.js';
import {renderMixerLayout} from '../public/mixer-layout.js';
import {domFixture} from './helpers/dom.mjs';

const flx=id=>({id,name:'DDJ-FLX4 MIDI',manufacturer:'Pioneer DJ',
  portName:'DDJ-FLX4 MIDI',state:'connected',async open(){},async close(){}});
const generic={id:'generic',name:'Generic MIDI',manufacturer:'Test',portName:'Generic MIDI'};
const row=(deviceId,number,extra={})=>({deviceId,deviceName:'Mixer',
  type:'cc',channel:0,number,target:'gain',mode:'absolute',resolution:14,
  pickup:false,invert:false,step:.01,...extra});
function rig(){
  let gain=.5,presses=0;
  const router=new MidiRouter([
    {id:'gain',kind:'continuous',get:()=>gain,set:v=>{gain=v;},available:()=>true},
    {id:'play',kind:'button',run:()=>presses++,available:()=>true}
  ]);
  return {router,get gain(){return gain;},get presses(){return presses;}};
}
test('14-bit CC input waits for paired MSB+LSB and preserves full 0–16383 precision',()=>{
  const a=rig(),device={id:'unit'};
  a.router.setMappings([row(device.id,19)]);
  assert.equal(a.router.handle(device,[0xb0,19,64]).kind,'cc14-wait');
  assert.equal(a.gain,.5,'no premature 7-bit fader jump');
  const done=a.router.handle(device,[0xb0,51,1]);
  assert.equal(done.kind,'applied');
  assert.equal(a.gain,8193/16383);
  assert.equal(a.router.handle(device,[0xb0,51,127]).kind,'cc14-wait');
  assert.equal(a.gain,8193/16383);
  assert.equal(a.router.handle(device,[0xb0,19,0]).kind,'applied');
  assert.equal(a.gain,127/16383,'LSB-first order also supported');
  assert.equal(a.router.handle({id:'other'},[0xb0,19,127]).kind,'unmapped');
  a.router.resetInput(device.id);
  assert.equal(a.router.handle(device,[0xb0,51,100]).kind,'cc14-wait');
});
test('14-bit CC pair conflicts and invalid types reject atomically',()=>{
  const a=rig(),base=row('unit',19);
  a.router.setMappings([base]);
  const before=a.router.exportText();
  for(const conflict of [
    {...base,number:51,resolution:7},
    {...base,type:'note',number:19},
    {...base,mode:'relative-offset'},
    {...base,number:32},
    {...base,resolution:10}
  ]){
    if(conflict.type==='note')assert.throws(()=>a.router.setMappings([conflict]));
    else if(conflict.number===51)assert.throws(()=>a.router.setMappings([base,conflict]),/same physical/);
    else assert.throws(()=>a.router.setMappings([conflict]));
    assert.equal(a.router.exportText(),before);
  }
  const restored=rig();restored.router.importText(before);
  assert.equal(restored.router.mappings[0].resolution,14);
  assert.equal(restored.router.handle({id:'unit'},[0xb0,19,127]).kind,'cc14-wait');
  assert.equal(restored.router.handle({id:'unit'},[0xb0,51,127]).kind,'applied');
  assert.equal(restored.gain,1);
});
test('official DDJ-FLX4 profile has documented 2-deck MIDI addresses and no guessed jog commands',()=>{
  const unit=flx('one'),rows=buildFlx4MidiMappings(unit);
  assert.equal(FLX4_PROFILE.provenance,'manufacturer-published-midi-input-v1.0');
  assert.match(FLX4_MIDI_SOURCE,/pioneerdj.*ddj-flx4.*pdf/);
  assert.equal(rows.length,45);
  const find=(channel,type,number)=>rows.find(r=>r.channel===channel&&
    r.type===type&&r.number===number);
  assert.equal(find(0,'note',11).target,'deck.a.play');
  assert.equal(find(1,'note',12).target,'deck.b.cue');
  assert.equal(find(0,'note',88).target,'deck.a.sync');
  assert.equal(find(6,'cc',8).target,'mix.master');
  assert.equal(find(6,'cc',31).target,'mix.crossfade');
  assert.equal(find(0,'cc',0).target,'deck.a.tempo');
  assert.equal(find(1,'cc',7).target,'deck.b.high');
  assert.equal(find(6,'cc',23).target,'deck.a.filter');
  assert.equal(find(6,'cc',24).target,'deck.b.filter');
  assert.equal(find(7,'note',0).target,'deck.a.cue1');
  assert.equal(find(9,'note',7).target,'deck.b.cue8');
  assert.ok(rows.filter(r=>r.type==='cc').every(r=>r.resolution===14&&r.pickup));
  assert.ok(!rows.some(r=>/jog|scratch/i.test(r.target)));
  assert.equal(factoryProfileForPort(generic),null);
  assert.equal(factoryProfileForPort(flx('2')).id,'ddj-flx4');
});
test('factory subset installs atomically, keeps unrelated controllers and rejects duplicate inputs',()=>{
  const one=flx('usb1'),two=flx('usb2');
  const targets=[...new Set(buildFlx4MidiMappings(one).map(r=>r.target))].map(id=>({
    id,kind:/\.(play|cue\d*|loopIn|loopOut|loop4|sync|pfl)$/.test(id)
      ?'button':'continuous',available:()=>true,run:()=>{},get:()=>.5,set:()=>{}
  }));
  const router=new MidiRouter([...targets,{id:'other',kind:'button',run:()=>{}}]);
  const prior={deviceId:'other-usb',deviceName:'Other unit',type:'note',channel:0,number:5,
    target:'other',mode:'button'};
  router.setMappings([prior]);
  const result=installFlx4MidiMappings({port:one,inputs:[one],router});
  assert.equal(result.applied,45);
  assert.equal(result.preserved,1);
  assert.equal(router.mappings.length,46);
  assert.ok(router.mappings.some(m=>m.deviceId==='other-usb'));
  assert.throws(()=>installFlx4MidiMappings({port:one,inputs:[one,two],router}),/Duplicate or ambiguous/);
  assert.throws(()=>installFlx4MidiMappings({port:generic,inputs:[generic],router}),/No documented/);
  assert.equal(router.mappings.length,46);
});
test('DDJ-FLX4 panel can apply manufacturer MIDI baseline only after explicit confirmation',async t=>{
  const {$,document}=await domFixture(t);renderMixerLayout(document,['a','b','c','d']);
  const unit=flx('flx-usb'),other=generic,errors=[];
  const access={inputs:new Map([[unit.id,unit]]),outputs:new Map(),onstatechange:null};
  navigator.requestMIDIAccess=async()=>access;
  navigator.permissions={query:async()=>({state:'granted'})};
  let allow=false,calls=0;
  document.defaultView.confirm=()=>{calls++;return allow;};
  const ui=mountMidi({beforeConnect:async()=>{},notify:()=>{},onError:e=>errors.push(e)});
  assert.equal($('#midi-auto-factory').disabled,true,'no MIDI access before Connect');
  await $('#midi-connect').onclick();
  assert.equal($('#midi-auto-factory').disabled,false);
  assert.match($('#midi-factory-note').textContent,/14-bit/);
  $('#midi-auto-factory').click();
  assert.equal(calls,1);
  assert.equal($('#midi-mappings').rows.length,0,'declined factory map leaves state unchanged');
  allow=true;$('#midi-auto-factory').click();
  assert.equal($('#midi-mappings').rows.length,45);
  assert.match($('#midi-auto-feedback').textContent,/45 manufacturer-documented/);
  assert.match($('#midi-auto-feedback').textContent,/NOT 100%/);
  assert.equal($('#midi-auto-badge').textContent,'MODEL SUGGESTED','not automatically trusted');
  const fader=$('#volume-a'),initial=Number(fader.value);
  unit.onmidimessage({data:new Uint8Array([0xb0,19,0])});
  unit.onmidimessage({data:new Uint8Array([0xb0,51,0])});
  assert.equal(Number(fader.value),initial,'pickup prevents jumping from software fader');
  unit.onmidimessage({data:new Uint8Array([0xb0,19,127])});
  unit.onmidimessage({data:new Uint8Array([0xb0,51,127])});
  assert.equal(Number(fader.value),1);
  assert.equal(errors.length,0);
  await ui.disconnect();
});

// A factory-mapped high-resolution fader occupies both physical CC numbers.
// Learning it must consume a complete pair rather than overwrite only one byte.
for (const order of ['msb-first','lsb-first']) test(`MIDI Learn remaps a 14-bit fader safely (${order})`,()=>{
  const unit={id:'unit'},other={id:'other'}; let oldGain=.5,newGain=.25,oldPresses=0;
  const router=new MidiRouter([
    {id:'gain',kind:'continuous',get:()=>oldGain,set:v=>oldGain=v},
    {id:'newGain',kind:'continuous',get:()=>newGain,set:v=>newGain=v},
    {id:'play',kind:'button',run:()=>oldPresses++}
  ]);
  const prior=row(unit.id,19),unrelated=row(other.id,19);
  router.setMappings([prior,unrelated]);router.learn('newGain',{pickup:false,mode:'absolute'});
  const pair=order==='msb-first'?[[0xb0,19,64],[0xb0,51,1]]:[[0xb0,51,1],[0xb0,19,64]];
  assert.equal(router.handle(unit,pair[0]).kind,'learn-wait');
  assert.equal(router.learning.targetId,'newGain');
  assert.equal(router.mappings.find(m=>m.deviceId===unit.id).target,'gain');
  const learned=router.handle(unit,pair[1]);
  assert.equal(learned.kind,'learned');assert.equal(learned.mapping.number,19);assert.equal(learned.mapping.resolution,14);
  assert.equal(router.learning,null);assert.equal(oldGain,.5);assert.equal(newGain,.25);assert.equal(oldPresses,0);
  assert.deepEqual(router.mappings.find(m=>m.deviceId===other.id),unrelated);
  assert.equal(router.handle(unit,[0xb0,51,127]).kind,'cc14-wait');assert.equal(newGain,.25);
  assert.equal(router.handle(unit,[0xb0,19,127]).kind,'applied');assert.equal(newGain,1);assert.equal(oldGain,.5);
});
test('Learning a mapped high-resolution fader as a button or relative encoder leaves its pair intact',()=>{
  const a=rig(),unit={id:'unit'},prior=row(unit.id,19);
  a.router.setMappings([prior]);const before=a.router.exportText();
  for(const [target,options] of [['play',{}],['gain',{mode:'relative-twos'}]]){
    a.router.learn(target,options);
    for(const data of [[0xb0,51,127],[0xb0,19,127]])assert.equal(a.router.handle(unit,data).kind,'learn-wait');
    assert.equal(a.router.exportText(),before);assert.equal(a.gain,.5);assert.equal(a.presses,0);
    assert.equal(a.router.learning.targetId,target);a.router.cancelLearn();
  }
  a.router.learn('play');assert.equal(a.router.handle(unit,[0x90,60,127]).kind,'learned');assert.equal(a.presses,0);
  assert.equal(a.router.mappings.find(m=>m.number===19).resolution,14);
});
test('Learned 14-bit soft takeover uses the exact capture position and discards canceled halves',()=>{
  const a=rig(),unit={id:'unit'};a.router.setMappings([row(unit.id,19)]);
  a.router.learn('gain',{pickup:true});assert.equal(a.router.handle(unit,[0xb0,19,10]).kind,'learn-wait');
  a.router.cancelLearn();a.router.learn('gain',{pickup:true});
  assert.equal(a.router.handle(unit,[0xb0,51,127]).kind,'learn-wait','canceled MSB must not complete new capture');
  assert.equal(a.router.handle(unit,[0xb0,19,10]).kind,'learned');assert.equal(a.gain,.5);
  assert.equal(a.router.handle(unit,[0xb0,19,100]).kind,'cc14-wait');
  assert.equal(a.router.handle(unit,[0xb0,51,0]).kind,'applied','first movement crossed software gain');
  assert.equal(a.gain,12800/16383);
});
test('MIDI panel remaps a factory 14-bit control without capture motion or orphaned mappings',async t=>{
  const {$,document}=await domFixture(t);renderMixerLayout(document,['a','b','c','d']);
  const unit=flx('flx-learn'),errors=[],access={inputs:new Map([[unit.id,unit]]),outputs:new Map(),onstatechange:null};
  navigator.requestMIDIAccess=async()=>access;navigator.permissions={query:async()=>({state:'granted'})};
  document.defaultView.confirm=()=>true;
  const ui=mountMidi({beforeConnect:async()=>{},notify:()=>{},onError:e=>errors.push(e)});
  await $('#midi-connect').onclick();$('#midi-auto-factory').click();
  const old=$('#volume-a'),master=$('#master'),initialOld=old.value,initialMaster=master.value;
  $('#midi-target').value='mix.master';$('#midi-target').onchange();$('#midi-pickup').checked=false;
  await $('#midi-learn').onclick();
  unit.onmidimessage({data:new Uint8Array([0xb0,51,0])});assert.match($('#midi-feedback').textContent,/both bytes/);
  assert.equal(master.value,initialMaster);assert.equal(old.value,initialOld);
  unit.onmidimessage({data:new Uint8Array([0xb0,19,0])});assert.match($('#midi-feedback').textContent,/Mapped Master/);
  assert.equal(master.value,initialMaster);assert.equal(old.value,initialOld);
  const rows=JSON.parse(localStorage.getItem('vector-midi-mapping')).mappings;
  assert.equal(rows.length,45);const mapped=rows.find(m=>m.channel===0&&m.number===19&&m.type==='cc');
  assert.equal(mapped.target,'mix.master');assert.equal(mapped.resolution,14);
  unit.onmidimessage({data:new Uint8Array([0xb0,19,127])});assert.equal(master.value,initialMaster);
  unit.onmidimessage({data:new Uint8Array([0xb0,51,127])});assert.equal(master.value,'1');assert.equal(old.value,initialOld);
  assert.deepEqual(errors,[]);await ui.disconnect();
});