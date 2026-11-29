import test from 'node:test';
import assert from 'node:assert/strict';
import {TRAKTOR_CONTROLLER_PACKS,traktorLayout,getTraktorPack,
  exportTraktorLearningPack,createReferenceMidiMap,NI_MIDI_GUIDE} from '../public/traktor-mapping-packs.js';
import {MidiRouter} from '../public/midi-router.js';
import {midiTargets} from '../public/midi-targets.js';
import {renderMixerLayout} from '../public/mixer-layout.js';
import {domFixture} from './helpers/dom.mjs';
test('18 named NI model packs have explicit MIDI-mode documentation and honest verification status',()=>{
  assert.equal(TRAKTOR_CONTROLLER_PACKS.length,18);
  assert.equal(new Set(TRAKTOR_CONTROLLER_PACKS.map(x=>x.id)).size,18);
  for(const pack of TRAKTOR_CONTROLLER_PACKS){
    assert.equal(pack.source,NI_MIDI_GUIDE);
    assert.ok(pack.midiMode.length>10);
    assert.ok(['learn-required','native-protocol-required'].includes(pack.status));
    assert.ok(traktorLayout(pack.id).length<=128);
  }
  assert.equal(getTraktorPack('s4-mk3').status,'native-protocol-required');
  assert.equal(traktorLayout('s4-mk3').length,0);
  assert.throws(()=>traktorLayout('../secret'),/Unknown/);
});
test('Model packs only declare target intents, never invent official factory MIDI values',()=>{
  for(const pack of TRAKTOR_CONTROLLER_PACKS){
    const data=JSON.parse(exportTraktorLearningPack(pack.id));
    assert.equal(data.format,'vector-traktor-learning-pack');
    assert.equal(data.version,1);
    assert.equal(data.controls.length,traktorLayout(pack.id).length);
    assert.match(data.warning,/not verified factory MIDI/i);
    for(const row of data.controls){
      assert.ok(['button','continuous'].includes(row.kind));
      assert.equal(typeof row.control,'string');
      assert.equal('number' in row,false);
      assert.equal('channel' in row,false);
    }
  }
});
test('All profile controls resolve to the supported VECTOR MIDI targets',async t=>{
  const {document}=await domFixture(t);
  renderMixerLayout(document,['a','b','c','d']);
  const targets=new Map(midiTargets(document).map(x=>[x.id,x]));
  for(const pack of TRAKTOR_CONTROLLER_PACKS){
    for(const row of traktorLayout(pack.id)){
      const actual=targets.get(row.target);
      assert.ok(actual,pack.id+': missing '+row.target);
      assert.equal(actual.kind,row.kind,pack.id+' '+row.target);
    }
  }
});
test('Programmable reference pack imports under existing router schema and is bound to selected device',async t=>{
  const {document}=await domFixture(t);
  renderMixerLayout(document,['a','b','c','d']);
  const router=new MidiRouter(midiTargets(document));
  const payload=createReferenceMidiMap({id:'physical-123',name:'Test MIDI input'});
  const parsed=JSON.parse(payload);
  assert.equal(parsed.format,'vector-midi');
  router.importText(payload);
  assert.equal(router.mappings.length,48);
  assert.ok(router.mappings.every(m=>m.deviceId==='physical-123'));
  assert.ok(router.mappings.some(m=>m.target==='deck.a.play'&&m.number===36&&m.type==='note'));
  assert.ok(router.mappings.some(m=>m.target==='mix.master'&&m.number===51&&m.type==='cc'));
  assert.equal(router.handle({id:'other',name:'Other'},[0x90,36,127]).kind,'unmapped');
  assert.equal(router.handle({id:'physical-123',name:'Test MIDI input'},[0x90,36,127]).kind,'unavailable');
  const four=new MidiRouter(midiTargets(document));
  four.importText(createReferenceMidiMap({id:'four',name:'Four deck'},{fourDecks:true}));
  assert.equal(four.mappings.length,94);
  assert.ok(four.mappings.some(x=>x.target==='deck.d.cue8'));
  assert.throws(()=>createReferenceMidiMap({id:'',name:'bad'}),/Choose/);
});
