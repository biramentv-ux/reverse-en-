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
