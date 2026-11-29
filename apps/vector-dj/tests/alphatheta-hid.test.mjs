import test from 'node:test';
import assert from 'node:assert/strict';
import {AlphaThetaHidProbe,ALPHATHETA_VENDOR_IDS,ALPHATHETA_HID_FORMAT,
  HID_BUTTON_FORMAT,HidButtonBridge,parseHidButtonProfile}
  from '../public/controller-hardware.js';
import {mountTraktorMappingPacks} from '../public/traktor-mapping-ui.js';
import {mountControllerHardware} from '../public/controller-hardware-ui.js';
import {MidiRouter} from '../public/midi-router.js';
import {midiTargets} from '../public/midi-targets.js';
import {domFixture,tick} from './helpers/dom.mjs';

function mockDevice({vendorId=0x2b73,productId=0x0123}={}){
  const listeners=new Map(),activity=[];
  const device={vendorId,productId,productName:'Test AlphaTheta HID',
    serialNumber:'PRIVATE-SERIAL-DO-NOT-EXPORT',
    opened:false,
    async open(){this.opened=true;activity.push('open');},
    async close(){this.opened=false;activity.push('close');},
    addEventListener(key,cb){listeners.set(key,cb);},
    removeEventListener(key){listeners.delete(key);},
    sendReport(){throw Error('Never send HID outputs');},
    sendFeatureReport(){throw Error('Never send feature reports');}};
  return {device,listeners,activity};
}
test('No automatic HID permission, two proven vendor filters and zero output commands',async()=>{
  assert.deepEqual(ALPHATHETA_VENDOR_IDS,[0x2b73,0x08e4]);
  const d=mockDevice(),calls=[];
  const hid={async requestDevice(options){calls.push(options);return[d.device];}};
  const probe=new AlphaThetaHidProbe({hid});
  assert.equal(calls.length,0,'construction never requests hardware');
  assert.equal(probe.device,null);
  const chosen=await probe.connect();
  assert.deepEqual(calls,[{filters:[{vendorId:0x2b73},{vendorId:0x08e4}]}]);
  assert.equal(chosen.readOnly,true);
  assert.equal(chosen.verified,false);
  assert.equal(d.listeners.has('inputreport'),true);
  const report=new Uint8Array(150).fill(0x41);
  for(let i=0;i<200;i++)
    d.listeners.get('inputreport')({reportId:5,data:new DataView(report.buffer)});
  assert.equal(probe.records.length,128);
  assert.equal(probe.records[0].bytes.length,64);
  assert.equal(probe.records[0].truncated,true);
  const exported=probe.exportText();
  assert.equal(exported.includes('PRIVATE-SERIAL'),false);
  const data=JSON.parse(exported);
  assert.equal(data.format,ALPHATHETA_HID_FORMAT);
  assert.equal(data.protocolDecoded,false);
  assert.equal(data.verified,false);
  assert.equal(data.readOnly,true);
  assert.equal(data.reports.length,128);
  await probe.disconnect();
  assert.equal(d.device.opened,false);
  assert.equal(d.listeners.size,0);
  assert.deepEqual(d.activity,['open','close']);
});
test('Unrelated USB vendors, invalid product IDs and unavailable WebHID fail closed',async()=>{
  await assert.rejects(()=>new AlphaThetaHidProbe({hid:null}).connect(),/unavailable/);
  for(const options of [{vendorId:1,productId:123},{vendorId:0x2b73,productId:-1}]){
    const d=mockDevice(options);
    const probe=new AlphaThetaHidProbe({hid:{requestDevice:async()=>[d.device]}});
    await assert.rejects(()=>probe.connect(),/does not match/);
    assert.equal(d.activity.length,0);
  }
});
test('Hardware lab exposes separate opt-in AlphaTheta capture; recording never starts itself',async t=>{
  const {$,document}=await domFixture(t);
  const d=mockDevice();
  let requests=0;
  Object.defineProperty(document.defaultView.navigator,'hid',{
    configurable:true,value:{requestDevice:async()=>{requests++;return[d.device];}}
  });
  const router=new MidiRouter(midiTargets(document));
  const connection={port:null,access:null,inputs:()=>[]};
  const packs=mountTraktorMappingPacks({document,router,connection});
  const lab=mountControllerHardware({document,router,connection});
  assert.ok($('#alphatheta-hid-lab'));
  assert.equal(requests,0);
  assert.equal($('#alphatheta-hid-export').disabled,true);
  $('#alphatheta-hid-open').click();
  await tick();
  assert.equal(requests,1);
  assert.equal($('#alphatheta-hid-open').disabled,true);
  assert.equal($('#alphatheta-hid-export').disabled,false);
  assert.match($('#alphatheta-hid-status').textContent,/Unverified hardware/);
  d.listeners.get('inputreport')({reportId:9,data:new DataView(new Uint8Array([4,5,6]).buffer)});
  assert.match($('#alphatheta-hid-last').textContent,/04 05 06/);
  $('#alphatheta-hid-close').click();
  await tick();
  assert.equal(d.device.opened,false);
  await lab.close();
  assert.equal($('#alphatheta-hid-lab'),null);
  packs.close();
});

test('strict user-authored report bit mapping drives real VECTOR button targets only when armed',()=>{
  const calls=[],target={id:'deck.a.play',kind:'button',available:()=>true,
    run:key=>calls.push(['run',key]),release:key=>calls.push(['release',key])};
  let now=1000;
  const bridge=new HidButtonBridge({targets:[target],clock:()=>now});
  const physical={vendorId:0x2b73,productId:0x0123};
  const profile=JSON.stringify({format:HID_BUTTON_FORMAT,version:1,
    vendorId:physical.vendorId,productId:physical.productId,
    routes:[{reportId:1,byteOffset:0,mask:4,activeHigh:true,target:'deck.a.play'}]});
  const zero={reportId:1,bytes:[0]},pressed={reportId:1,bytes:[4]};
  assert.equal(bridge.handle(pressed),0,'disabled bridge never plays music');
  assert.equal(bridge.arm(profile,physical),1);
  assert.equal(bridge.handle(zero),0,'baseline input report never triggers audio');
  assert.equal(bridge.handle(pressed),1);
  assert.equal(bridge.handle(pressed),0,'held control never retriggers action');
  assert.equal(bridge.handle(zero),0);
  assert.deepEqual(calls,[['run','hid:0'],['release','hid:0']]);
  bridge.disarm();
  assert.equal(bridge.handle(pressed),0,'disarm immediately disables input actions');
  assert.equal(bridge.armed,false);
});
test('HID input mapping rejects unknown targets, forged VID/PID, duplicate bits and raw packet paths',()=>{
  const physical={vendorId:0x2b73,productId:0x0001};
  const targets=[{id:'deck.a.cue',kind:'button',run:()=>{}}];
  const row={reportId:5,byteOffset:0,mask:2,activeHigh:false,target:'deck.a.cue'};
  const text=value=>JSON.stringify({format:HID_BUTTON_FORMAT,version:1,
    vendorId:physical.vendorId,productId:physical.productId,routes:value});
  assert.equal(parseHidButtonProfile(text([row]),physical,targets).length,1);
  assert.throws(()=>parseHidButtonProfile(text([{...row,target:'native.deck.a.toggle'}]),physical,targets),/Unsafe/);
  assert.throws(()=>parseHidButtonProfile(text([{...row,mask:3}]),physical,targets),/Unsafe/);
  assert.throws(()=>parseHidButtonProfile(text([row,row]),physical,targets),/Duplicate/);
  assert.throws(()=>parseHidButtonProfile(text([row]),{vendorId:0x08e4,productId:1},targets),/must match/);
  assert.throws(()=>parseHidButtonProfile(text([row]),{vendorId:0x2b73,productId:5},targets),/must match/);
  assert.throws(()=>parseHidButtonProfile('not json',physical,targets),/not valid JSON/);
});
