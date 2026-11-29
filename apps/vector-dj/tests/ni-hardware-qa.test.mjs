import test from 'node:test';
import assert from 'node:assert/strict';
import {niHardwareCatalog,HARDWARE_GATES,HARDWARE_QA_FORMAT,
  NiHardwareQaStore,validateHardwareObservation,previewNativeFeedback}
  from '../public/ni-hardware-acceptance.js';
import {domFixture,tick} from './helpers/dom.mjs';
import {mountTraktorMappingPacks} from '../public/traktor-mapping-ui.js';
import {mountControllerHardware} from '../public/controller-hardware-ui.js';
import {MidiRouter} from '../public/midi-router.js';
import {midiTargets} from '../public/midi-targets.js';

const observed=(patch={})=>({
  modelId:'s4-mk3',gate:'jog-touch',result:'pass',firmware:'1.4.0',
  note:'Synthetic fixture: jog moves forward and backward, audio output monitored.',
  source:'operator-measured',measuredAt:'2026-11-29',
  vendorId:6092,productId:5920,...patch
});
const memory=()=>{
  const data=new Map();return {
    getItem:key=>data.get(key)||null,
    setItem:(key,value)=>data.set(key,value)
  };
};
test('every NI catalog model has an explicit unverified compatibility report, never guessed factory bytes',()=>{
  const list=niHardwareCatalog();
  assert.equal(list.length,18);
  assert.equal(new Set(list.map(x=>x.id)).size,18);
  assert.equal(list.find(x=>x.id==='s4-mk3').inputMode,'native-hid-required');
  assert.equal(HARDWARE_GATES.length,10);
  assert.ok(list.every(x=>x.factoryHidMap===false&&x.factoryNhlMap===false&&
    x.certifiedMotor===false&&x.verifiedAudioCue===false&&x.physicalQa===false));
});
test('QA store accepts only exact VID/PID operator measured reports and still refuses certification',()=>{
  const storage=memory(),store=new NiHardwareQaStore({storage});
  assert.equal(store.records.length,0);
  const saved=store.record(observed());
  assert.equal(saved.modelId,'s4-mk3');
  assert.equal(store.records.length,1);
  const report=store.report('s4-mk3',5920,'1.4.0');
  assert.equal(report.format,HARDWARE_QA_FORMAT);
  assert.equal(report.operatorPass,1);
  assert.equal(report.tested,1);
  assert.equal(report.independentlyVerified,false);
  assert.equal(report.manufacturerCertified,false);
  assert.equal(report.realMotorOutputEnabled,false);
  assert.equal(report.realHidDisplayOutputEnabled,false);
  assert.equal(report.multiChannelCueRoutingVerified,false);
  assert.equal(new NiHardwareQaStore({storage}).report('s4-mk3',5920,'1.4.0').operatorPass,1);
  store.record(observed({result:'fail',note:'Physical user observation fails'}));
  assert.equal(store.records.length,1,'same gate overwrites older evidence for matching firmware');
  assert.equal(store.report('s4-mk3',5920,'1.4.0').operatorPass,0);
  assert.equal(store.report('s4-mk3',7,'1.4.0').tested,0);
  assert.equal(store.report('s4-mk3',5920,'2.0.0').tested,0);
  for(const bad of [
    {modelId:'unknown'},{vendorId:0x2b73},{productId:-1},
    {result:'automatic-pass'},{gate:'hacked'},{note:''},{firmware:''},
    {source:'factory-certified'},{measuredAt:'yesterday'}
  ])assert.throws(()=>validateHardwareObservation(observed(bad)));
});
test('no local storage means QA observations roll back without suggesting hardware success',()=>{
  const store=new NiHardwareQaStore({storage:{
    getItem:()=>null,setItem:()=>{throw Error('denied');}
  }});
  assert.throws(()=>store.record(observed()),/persist/);
  assert.equal(store.report('s4-mk3').tested,0);
  assert.throws(()=>store.report('unsupported-controller'),/Unknown/);
});
test('motor/LED/display preview is pure data and cannot send output packets',()=>{
  const state={'#deck-a .play':'true','#deck-a .pfl':'false'};
  const document={querySelector:key=>state[key]?{
    getAttribute:k=>k==='aria-pressed'?state[key]:null}:null};
  const preview=previewNativeFeedback(document,{rpm:33.333,deck:'a'});
  assert.equal(preview.platterRpm,33.333);
  assert.deepEqual(preview.leds,{play:true,pfl:false});
  assert.equal(preview.motorOutputSent,false);
  assert.equal(preview.hidOutputSent,false);
  assert.equal(preview.audioOutputChanged,false);
  state['#deck-a .play']='false';
  assert.equal(previewNativeFeedback(document,{rpm:45,deck:'a'}).platterRpm,0);
  for(const bad of [{rpm:70},{rpm:-4},{rpm:NaN},{deck:'z'}])
    assert.throws(()=>previewNativeFeedback(document,bad));
});
test('hardware QA UI is non-actuating by default and logs only manual measurements on chosen NI HID',async t=>{
  const {$,document}=await domFixture(t),events=new Map();
  const previous=Object.getOwnPropertyDescriptor(globalThis,'isSecureContext');
  Object.defineProperty(globalThis,'isSecureContext',{value:true,configurable:true});
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'isSecureContext',previous);
    else delete globalThis.isSecureContext;});
  let writes=0,allow=false,opened=false;
  const physical={vendorId:6092,productId:5920,productName:'Synthetic NI Controller',
    opened:false,async open(){opened=true;this.opened=true;},async close(){this.opened=false;},
    addEventListener:(type,fn)=>events.set(type,fn),
    removeEventListener:type=>events.delete(type),
    sendReport:()=>{writes++},sendFeatureReport:()=>{writes++}
  };
  Object.defineProperty(document.defaultView.navigator,'hid',{value:{
    requestDevice:async()=>[physical]
  },configurable:true});
  document.defaultView.confirm=()=>allow;
  const router=new MidiRouter(midiTargets(document));
  const connection={port:null,access:null,inputs:()=>[]};
  const lib=mountTraktorMappingPacks({document,router,connection});
  const lab=mountControllerHardware({document,router,connection,clock:{running:false}});
  t.after(async()=>{await lab.close();lib.close();});
  assert.equal(writes,0);
  assert.equal(opened,false);
  assert.ok($('#vector-native-hardware-qa'));
  assert.equal($('#vector-qa-model').options.length,18);
  $('#vector-qa-model').value='s4-mk3';
  $('#vector-qa-preview').click();
  assert.match($('#vector-qa-preview-status').textContent,/motorOutputSent/);
  assert.equal(writes,0);
  $('#vector-qa-gate').value='led-output';
  $('#vector-qa-result').value='pass';
  $('#vector-qa-firmware').value='1.1';
  $('#vector-qa-notes').value='Observed on my device with physical LED test';
  $('#vector-qa-record').click();
  assert.match($('#vector-qa-status').textContent,/Connect your OWN NI HID/);
  $('#vector-hid-open').click();await tick();
  assert.equal(opened,true);
  assert.equal(lab.qaStore.records.length,0);
  $('#vector-qa-record').click();
  assert.equal(lab.qaStore.records.length,0,'cancelled consent is not a test pass');
  allow=true;$('#vector-qa-record').click();
  assert.equal(lab.qaStore.records.length,1);
  assert.equal(lab.qaStore.records[0].productId,5920);
  assert.equal(writes,0,'QA and virtual motor NEVER call sendReport');
  assert.match($('#vector-qa-status').textContent,/NOT independently verified/);
});
