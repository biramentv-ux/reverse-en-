import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {REKORDBOX_CONTROLLER_PACKS,REKORDBOX_COMPATIBLE_UNITS,
  REKORDBOX_MIDI_LEARN_GUIDE,REKORDBOX_LEARNING_FORMAT,
  getRekordboxPack,rekordboxLayout,exportRekordboxLearningPack,
  matchRekordboxControllerName,createRekordboxProgrammableMap}
  from '../public/rekordbox-mapping-packs.js';
import {MidiRouter} from '../public/midi-router.js';
import {midiTargets} from '../public/midi-targets.js';
import {renderMixerLayout} from '../public/mixer-layout.js';
import {domFixture} from './helpers/dom.mjs';

test('43 actual rekordbox-listed devices with category-specific honest mapping gates',()=>{
  assert.equal(REKORDBOX_CONTROLLER_PACKS.length,43);
  assert.equal(new Set(REKORDBOX_CONTROLLER_PACKS.map(x=>x.id)).size,43);
  assert.equal(REKORDBOX_CONTROLLER_PACKS.filter(x=>x.family==='controller').length,13);
  assert.equal(REKORDBOX_CONTROLLER_PACKS.filter(x=>x.family==='all-in-one').length,8);
  assert.equal(REKORDBOX_CONTROLLER_PACKS.filter(x=>x.family==='player').length,9);
  assert.equal(REKORDBOX_CONTROLLER_PACKS.filter(x=>x.family==='mixer').length,13);
  assert.match(REKORDBOX_COMPATIBLE_UNITS,/rekordbox.com/);
  assert.match(REKORDBOX_MIDI_LEARN_GUIDE,/rekordbox7/);
  for(const model of REKORDBOX_CONTROLLER_PACKS){
    assert.ok(model.source===REKORDBOX_COMPATIBLE_UNITS);
    assert.ok(model.decks.every(x=>['a','b','c','d'].includes(x)));
    assert.ok(['learn-required','protocol-gated'].includes(model.status));
    const steps=rekordboxLayout(model.id);
    assert.ok(steps.length<=128,model.id);
    if(model.family==='controller')assert.ok(steps.length>0,model.id);
    else{assert.equal(model.status,'protocol-gated');assert.equal(steps.length,0);}
    const payload=JSON.parse(exportRekordboxLearningPack(model.id));
    assert.equal(payload.format,REKORDBOX_LEARNING_FORMAT);
    assert.equal(payload.controls.length,steps.length);
    assert.match(payload.note,/not.*factory|no official factory/i);
    for(const row of payload.controls){
      assert.ok(['button','continuous'].includes(row.kind));
      assert.equal('channel' in row,false);
      assert.equal('number' in row,false);
    }
  }
  assert.equal(getRekordboxPack('ddj-flx4').name,'DDJ-FLX4');
  assert.equal(getRekordboxPack('xdj-az').status,'protocol-gated');
  assert.throws(()=>getRekordboxPack('../../creds'),/Unknown/);
});
test('all controls actually exist as correctly typed VECTOR MIDI targets',async t=>{
  const {document}=await domFixture(t);
  renderMixerLayout(document,['a','b','c','d']);
  const actual=new Map(midiTargets(document).map(x=>[x.id,x]));
  for(const profile of REKORDBOX_CONTROLLER_PACKS){
    for(const row of rekordboxLayout(profile.id)){
      const target=actual.get(row.target);
      assert.ok(target,profile.id+': missing '+row.target);
      assert.equal(target.kind,row.kind,profile.id+': '+row.target);
    }
  }
  assert.equal(rekordboxLayout('ddj-flx4').length,65);
  assert.equal(rekordboxLayout('ddj-flx10').length,123);
  assert.equal(rekordboxLayout('ddj-xp2').length,44);
});
test('explicit user-programmable references produce real MidiRouter 2- and 4-deck mappings',async t=>{
  const {document}=await domFixture(t);
  renderMixerLayout(document,['a','b','c','d']);
  for(const [fourDecks,count] of [[false,48],[true,94]]){
    const router=new MidiRouter(midiTargets(document));
    const data=createRekordboxProgrammableMap({id:'physical-input',name:'User-configured controller'},{fourDecks});
    assert.equal(JSON.parse(data).format,'vector-midi');
    router.importText(data);
    assert.equal(router.mappings.length,count);
    assert.ok(router.mappings.every(x=>x.deviceId==='physical-input'));
    assert.ok(router.mappings.some(x=>x.target==='deck.a.play'&&x.type==='note'&&x.number===36));
    assert.ok(router.mappings.some(x=>x.target==='mix.master'&&x.channel===0&&x.number===51));
    const other=router.handle({id:'other-midi'},[0x90,36,127]);
    assert.equal(other.kind,'unmapped','cannot drive a different physical input');
    if(fourDecks)assert.ok(router.mappings.some(x=>x.target==='deck.d.cue8'));
  }
  assert.throws(()=>createRekordboxProgrammableMap({id:'',name:''}),/Connect/);
});
test('USB MIDI model suggestions only inspect port names and never authorize hardware',()=>{
  assert.equal(matchRekordboxControllerName('Pioneer DJ DDJ-FLX4 USB MIDI').id,'ddj-flx4');
  assert.equal(matchRekordboxControllerName('AlphaTheta DDJ-GRV6').id,'ddj-grv6');
  assert.equal(matchRekordboxControllerName('PIONEER DDJ-FLX6-GT MIDI').id,'ddj-flx6-gt');
  assert.equal(matchRekordboxControllerName('Traktor Kontrol S4'),null);
  assert.equal(matchRekordboxControllerName('../../'),null);
  assert.equal(matchRekordboxControllerName('x'.repeat(500)),null);
});
test('new catalog is in the offline web shell and browser application',async()=>{
  const read=name=>readFile(new URL(name,new URL('../public/',import.meta.url)),'utf8');
  const [manifest,worker,ui]=await Promise.all([
    read('web-app-shell.json'),read('service-worker.js'),read('midi-ui.js')]);
  const files=JSON.parse(manifest).files;
  assert.equal(files.length,135);
  for(const file of ['rekordbox-mapping-packs.js','rekordbox-mapping-ui.js']){
    assert.ok(files.includes(file),file);
    assert.ok(worker.includes('"'+file+'"'),file);
  }
  assert.match(ui,/mountRekordboxMappingPacks/);
  assert.match(worker,/vector-studio-shell-v38/);
});
