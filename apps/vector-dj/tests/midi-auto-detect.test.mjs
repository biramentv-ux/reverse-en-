import test from 'node:test';
import assert from 'node:assert/strict';
import {identifyMidiController,midiSignature,TrustedMidiControllerStore,
  AUTO_MIDI_FORMAT,AUTO_MIDI_KEY,learnedCoverage} from '../public/midi-auto-detect.js';

const port=(id,name,manufacturer='Pioneer DJ')=>({id,name,manufacturer,portName:name});
const mapping=(id,number,target='deck.a.play')=>({deviceId:id,deviceName:'USB MIDI',
  type:'note',channel:0,number,target,mode:'button',pickup:false,invert:false,step:.01});
function storage(){const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};}
function router(initial=[]){
  return {mappings:[...initial],learning:null,setMappings(m){
    assert.ok(m.length<=128);
    for(const row of m){assert.match(row.target,/^(deck|mix)\./);assert.match(row.deviceId,/./);}
    this.mappings=[...m];
  }};
}
test('MIDI names identify specific DDJ revisions and NI models, never fabricate factory mappings',()=>{
  assert.equal(identifyMidiController(port('usb1','DDJ-FLX4 MIDI')).id,'ddj-flx4');
  assert.equal(identifyMidiController(port('usb2','DDJ-FLX6-GT')).id,'ddj-flx6-gt');
  assert.equal(identifyMidiController(port('usb3','TRAKTOR KONTROL S4 MK3','Native Instruments')).id,'s4-mk3');
  assert.equal(identifyMidiController(port('usb3','TRAKTOR KONTROL S4 MK3','Native Instruments')).learningSupported,false);
  assert.equal(identifyMidiController(port('x','generic USB controller')),null);
  assert.equal(identifyMidiController(port('x','TRAKTOR KONTROL S4','Native Instruments')),null);
  assert.equal(identifyMidiController(port('x','XDJ-AZ')).learningSupported,false);
  assert.equal(identifyMidiController(port('x','DDJ-FLX4')).confidence,'port-name-only');
});
test('same hardware name signature stable when browser changes port IDs; distinct devices are isolated',()=>{
  const a=port('win:1','DDJ-FLX4 MIDI'),b=port('win:999','DDJ-FLX4 MIDI');
  assert.equal(midiSignature(a),midiSignature(b));
  assert.notEqual(midiSignature(a),midiSignature(port('2','DDJ-FLX10')));
  assert.equal(midiSignature({name:'x'}),null);
});
test('manual trust/restore keeps other devices, preserves exact learned Note/CC and handles reconnect',()=>{
  const disk=storage(),store=new TrustedMidiControllerStore({storage:disk});
  const before=port('original-id','DDJ-FLX4 MIDI');
  const remembered=[mapping(before.id,41),mapping(before.id,42,'deck.b.cue')];
  assert.equal(store.trust(before,remembered).mappings.length,2);
  assert.equal(JSON.parse(disk.getItem(AUTO_MIDI_KEY)).format,AUTO_MIDI_FORMAT);
  const next=port('new-id','DDJ-FLX4 MIDI');
  const existing=router([...remembered,mapping('other-id',31,'deck.c.play')]);
  assert.equal(store.restore(next,existing,[next,port('other-id','DDJ-FLX10')]).changed,true);
  assert.deepEqual(existing.mappings.map(m=>[m.deviceId,m.number]),
    [['other-id',31],['new-id',41],['new-id',42]]);
  assert.equal(store.restore(next,existing,[next]).changed,false,'no destructive repeat on statechange');
  assert.equal(new TrustedMidiControllerStore({storage:disk}).entry(next).portId,next.id);
  assert.equal(store.forget(next),true);
  assert.equal(store.entry(next),null);
});
test('duplicate hardware name, untrained controller and corrupted saved data never authorize auto-restoring',()=>{
  const disk=storage(),store=new TrustedMidiControllerStore({storage:disk});
  const a=port('one','DDJ-FLX4 MIDI'),b=port('two','DDJ-FLX4 MIDI');
  assert.throws(()=>store.trust(a,[]),/Teach at least one/);
  store.trust(a,[mapping(a.id,41)]);
  const target=router();
  assert.throws(()=>store.restore(b,target,[a,b]),/Ambiguous/);
  assert.deepEqual(target.mappings,[]);
  disk.setItem(AUTO_MIDI_KEY,'{"format":"wrong","devices":[{"id":"spoof"}]}');
  assert.equal(new TrustedMidiControllerStore({storage:disk}).devices.length,0);
});
test('coverage counts only suggested VECTOR targets, never claims physical feature completeness',()=>{
  const device=port('1','DDJ-FLX4 MIDI');
  const identified=identifyMidiController(device);
  const cov=learnedCoverage(device,router([mapping('1',36),mapping('1',37,'deck.a.cue')]),identified);
  assert.ok(cov.targetCount>40);
  assert.equal(cov.covered,2);
  assert.equal(cov.percent,Math.round(200/cov.targetCount));
  assert.match(cov.meaning,/NOT a physical/);
});
