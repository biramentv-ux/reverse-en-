import test from 'node:test';
import assert from 'node:assert/strict';
import {NI_VENDOR_ID,LED_FORMAT,statefulLedSelector,ledState,validateLedProfile,
  learnedLedProfile,MidiLedFeedback,NativeInstrumentsHidProbe} from '../public/controller-hardware.js';

const profile=routes=>JSON.stringify({format:LED_FORMAT,version:1,routes});
const route=(target='deck.a.play',type='note',number=36)=>({
  target,type,channel:0,number,on:127,off:0
});
test('LED feedback has a strict schema and cannot transmit arbitrary vendor, SysEx or file commands',()=>{
  assert.match(statefulLedSelector('deck.a.play'),/#deck-a/);
  assert.match(statefulLedSelector('deck.d.loop4'),/data-beats="4"/);
  assert.equal(statefulLedSelector('native.deck.a.toggle'),null);
  assert.equal(statefulLedSelector('deck.a.sync'),null);
  assert.equal(statefulLedSelector('__proto__'),null);
  assert.equal(validateLedProfile(profile([route()])).length,1);
  for(const bad of [
    [],[route('deck.a.cue')],[{...route(),number:255}],[{...route(),channel:16}],
    [{...route(),type:'sysex'}],[{...route(),type:'hid'}],
    [{...route(),on:-1}],[{...route(),off:127}],
    [route(),route('deck.a.play','note',37)],
    [route(),route('deck.b.play','note',36)],
    Array.from({length:65},(_,i)=>route('deck.a.play','note',i))
  ])assert.throws(()=>validateLedProfile(profile(bad)));
  assert.throws(()=>validateLedProfile('{"x":'),/valid LED profile/);
  assert.throws(()=>validateLedProfile('x'.repeat(30001)),/too large/);
});
test('LED mapping is derived only from learned stateful, user-selected MIDI input addresses',()=>{
  const map=[
    {deviceId:'physical-a',target:'deck.a.play',mode:'button',type:'note',channel:0,number:36},
    {deviceId:'physical-a',target:'deck.a.cue',mode:'button',type:'note',channel:0,number:40},
    {deviceId:'physical-b',target:'deck.b.play',mode:'button',type:'note',channel:1,number:36},
    {deviceId:'physical-a',target:'deck.a.pfl',mode:'button',type:'cc',channel:0,number:15},
    {deviceId:'physical-a',target:'deck.a.volume',mode:'absolute',type:'cc',channel:0,number:20}
  ];
  const result=JSON.parse(learnedLedProfile(map,'physical-a'));
  assert.match(result.notice,/UNVERIFIED/);
  assert.equal(result.routes.length,2);
  assert.deepEqual(result.routes.map(x=>x.target),['deck.a.play','deck.a.pfl']);
  assert.equal(validateLedProfile(JSON.stringify(result)).length,2);
  assert.equal(JSON.parse(learnedLedProfile(map,'physical-b')).routes.length,1);
});
test('LED output is off by default, sends state changes only, rate-limits and darkens on revocation',async()=>{
  const state=new Map([['#deck-a .play','true'],['#deck-a .pfl','false']]);
  const document={querySelector:s=>state.has(s)?{getAttribute:k=>k==='aria-pressed'?state.get(s):null}:null};
  const out={id:'usb-output',state:'connected',opened:0,messages:[],async open(){this.opened++;},send(v){this.messages.push([...v]);}};
  let listener=null,now=1000,stopped=0;
  const feedback=new MidiLedFeedback({document,clock:()=>now,
    timer:fn=>{listener=fn;return 1;},cancelTimer:()=>{stopped++;}});
  assert.equal(feedback.active,false);
  assert.equal(out.messages.length,0);
  await feedback.start(out,[route(),route('deck.a.pfl','cc',32)]);
  assert.equal(feedback.active,true);
  assert.deepEqual(out.messages,[[0x90,36,127],[0xb0,32,0]]);
  listener();
  assert.equal(out.messages.length,2,'unchanged state never retransmits');
  state.set('#deck-a .play','false');listener();
  assert.deepEqual(out.messages.at(-1),[0x90,36,0]);
  state.set('#deck-a .play','true');listener();
  assert.deepEqual(out.messages.at(-1),[0x90,36,127]);
  await feedback.stop();
  assert.deepEqual(out.messages.at(-1),[0x90,36,0]);
  assert.equal(feedback.active,false);
  assert.equal(stopped,1);
  assert.equal(out.opened,1);
  await feedback.stop();
  assert.equal(out.messages.length,5,'repeated stop must not transmit');
});
test('Missing aria-pressed never produces guessed state or MIDI LED command',async()=>{
  const document={querySelector:()=>({getAttribute:()=>null})};
  assert.equal(ledState(document,'deck.a.play'),null);
  const out={id:'no',state:'connected',async open(){},send(){throw Error('must not send');}};
  const feedback=new MidiLedFeedback({document,timer:()=>99,cancelTimer:()=>{}});
  await feedback.start(out,[route()]);
  feedback.tick();
  await feedback.stop();
});
test('HID probe requests NI vendor explicitly and never writes output reports',async()=>{
  const calls=[],listeners=new Map(),device={
    vendorId:NI_VENDOR_ID,productId:0x1720,productName:'Synthetic S4 MK3',
    opened:false,async open(){this.opened=true;calls.push('open');},
    async close(){this.opened=false;calls.push('close');},
    addEventListener(name,fn){listeners.set(name,fn);},
    removeEventListener(name){listeners.delete(name);},
    sendReport(){throw Error('HID output is prohibited');},
    sendFeatureReport(){throw Error('HID output is prohibited');}
  };
  const hid={async requestDevice(options){calls.push(options);return[device];}};
  const probe=new NativeInstrumentsHidProbe({hid});
  assert.equal(probe.records.length,0);
  assert.equal(calls.length,0,'never requests device at import or constructor time');
  const meta=await probe.connect();
  assert.equal(meta.productId,0x1720);
  assert.deepEqual(calls[0],{filters:[{vendorId:NI_VENDOR_ID}]});
  assert.ok(listeners.has('inputreport'));
  for(let k=0;k<132;k++){
    const raw=new Uint8Array([1,2,k%255,4]);
    listeners.get('inputreport')({reportId:3,data:new DataView(raw.buffer)});
  }
  assert.equal(probe.records.length,128);
  const payload=JSON.parse(probe.exportText());
  assert.equal(payload.verified,false);
  assert.equal(payload.device.productId,0x1720);
  assert.deepEqual(payload.reports[0].bytes,[1,2,0,4]);
  assert.equal(calls.filter(x=>typeof x==='string'&&x.includes('send')).length,0);
  await probe.disconnect();
  assert.equal(listeners.size,0);
  assert.equal(device.opened,false);
});
test('HID probe rejects non-NI hardware and cannot open without WebHID',async()=>{
  const probe=new NativeInstrumentsHidProbe({hid:null});
  await assert.rejects(()=>probe.connect(),/unsupported/);
  const wrong=new NativeInstrumentsHidProbe({hid:{requestDevice:async()=>[{vendorId:1}]}});
  await assert.rejects(()=>wrong.connect(),/Not a Native Instruments/);
  assert.equal(wrong.device,null);
});
