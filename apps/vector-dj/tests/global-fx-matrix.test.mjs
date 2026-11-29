import test from 'node:test';
import assert from 'node:assert/strict';
import {
 GlobalFxMatrix,defaultGlobalFxState,validateGlobalFxState,
 parseGlobalFxPreset,serializeGlobalFxState,globalFxUnitActive,
 GLOBAL_FX_STORAGE_KEY
} from '../public/global-fx-matrix.js';

function fakeContext(){
  const param=n=>({
    value:n,cancelScheduledValues(){},
    setTargetAtTime(value){assert.ok(Number.isFinite(value));this.value=value;}
  });
  let count=0;
  const node=type=>({
    id:++count,type,connections:[],
    connect(target){this.connections.push(target);return target;},
    disconnect(){this.connections=[];}
  });
  const ctx={currentTime:12,sampleRate:44100,
    createGain(){return {...node('gain'),gain:param(1)};},
    createDelay(){return {...node('delay'),delayTime:param(.125)};},
    createBiquadFilter(){return {...node('biquad'),type:'lowpass',frequency:param(200),
      gain:param(0),Q:param(1)};},
    createConvolver(){return {...node('convolver'),buffer:null};},
    createWaveShaper(){return {...node('shaper'),curve:null,oversample:'none'};},
    createOscillator(){return {...node('lfo'),frequency:param(2),type:'sine',start(){},stop(){}};},
    createBufferSource(){return {...node('buffer-source'),buffer:null,loop:false,
      start(){},stop(){}};},
    createBuffer(channels,frames){
      const arr=Array.from({length:channels},()=>new Float32Array(frames));
      return {getChannelData:index=>arr[index]};
    }
  };
  return {ctx,node};
}
function engineFixture(){
  const {ctx,node}=fakeContext(),master=node('master');
  const decks=Array.from({length:4},()=>({
    bpm:125,rateAtTime:()=>1,
    traktorFx:{output:node('legacy-fx-out')},level:node('deck-level'),
    cueSend:node('cue-send'),blend:node('fader')}
  ));
  for(const d of decks){
    d.traktorFx.output.connect(d.level);d.traktorFx.output.connect(d.cueSend);
    d.blend.connect(master);
  }
  return {ctx,decks,master};
}
test('Preset schema validates all four global FX units and preserves safe roundtrip',()=>{
  const defaults=defaultGlobalFxState();
  assert.equal(defaults.units.length,4);
  assert.equal(GLOBAL_FX_STORAGE_KEY,'vector-dj-global-fx-v1');
  assert.deepEqual(parseGlobalFxPreset(serializeGlobalFxState(defaults)),defaults);
  assert.equal(globalFxUnitActive(defaults.units[0]),true);
  assert.equal(globalFxUnitActive(defaults.units[3]),false);
  defaults.units[0].mode='group';
  defaults.units[0].slots[1]={name:'Beatmasher 2',enabled:true,amount:.8,
    params:[.5,.45,.25]};
  defaults.units[1].routing='post-fader';
  defaults.units[2].routing='aux-send';
  defaults.units[3].decks=[true,true,true,true];
  assert.deepEqual(validateGlobalFxState(defaults),defaults);
});
test('Invalid imports, unknown names, schema downgrades and loose inputs are rejected',()=>{
  const preset=defaultGlobalFxState();
  assert.throws(()=>parseGlobalFxPreset('not JSON'),/invalid JSON/);
  assert.throws(()=>parseGlobalFxPreset('x'.repeat(65537)),/65536/);
  assert.throws(()=>validateGlobalFxState({...preset,schema:2}),/schema 1/);
  assert.throws(()=>validateGlobalFxState({...preset,units:preset.units.slice(1)}),/exactly four/);
  preset.units[1].routing='hardware-external-send';
  assert.throws(()=>validateGlobalFxState(preset),/invalid global FX unit/);
  preset.units[1].routing='insert';
  preset.units[1].slots[0].name='<svg/onload=alert(1)>';
  assert.throws(()=>validateGlobalFxState(preset),/invalid effect slot/);
  preset.units[1].slots[0].name='Delay';
  preset.units[1].slots[0].amount=Number.NaN;
  assert.throws(()=>validateGlobalFxState(preset),/invalid effect slot/);
  preset.units[1].slots[0].amount=.5;
  preset.units[1].mode='single';preset.units[1].slots[1].enabled=true;
  assert.throws(()=>validateGlobalFxState(preset),/FX2\/3 must be disabled/);
});
test('Each unit independently routes A-D, without duplicating dry paths',()=>{
  const engine=engineFixture();
  const matrix=new GlobalFxMatrix(engine);
  assert.equal(matrix.paths.length,4);
  assert.ok(matrix.paths.every(unit=>unit.length===4));
  for(const unit of matrix.paths)for(const path of unit){
    const state=path.snapshot();
    assert.equal(state.insert.bypass,1);
    assert.equal(state.post.bypass,1);
    assert.equal(state.insert.feed,0);
    assert.equal(state.post.feed,0);
    assert.equal(state.auxSend,0);
    assert.equal(state.auxReturn,0);
  }
  const preset=matrix.export();
  preset.units[0].decks=[true,false,true,false];
  matrix.setState(preset);
  const a=matrix.paths[0][0].snapshot(),b=matrix.paths[0][1].snapshot(),
    c=matrix.paths[0][2].snapshot();
  assert.equal(a.insert.bypass,0);assert.equal(a.insert.feed,1);
  assert.equal(b.insert.bypass,1);assert.equal(b.insert.feed,0);
  assert.equal(c.insert.bypass,0);assert.equal(c.insert.feed,1);
  assert.equal(a.post.bypass,1);assert.equal(a.post.feed,0);
  assert.equal(a.auxSend,0);assert.equal(a.auxReturn,0);
  // Connecting each deck through the FX chain must preserve PFL path.
  for(const deck of engine.decks){
    assert.equal(deck.traktorFx.output.connections.length,1);
    assert.equal(deck.blend.connections.length,5); // post path + 4 aux taps
  }
});
test('Post-fader and internal aux return are mutually exclusive, send is wet only',()=>{
  const matrix=new GlobalFxMatrix(engineFixture());
  const state=matrix.export();
  state.units[0].decks=[true,false,false,false];
  state.units[0].routing='post-fader';
  matrix.setState(state);
  const path=matrix.paths[0][0];
  assert.equal(path.snapshot().post.feed,1);
  assert.equal(path.snapshot().post.bypass,0);
  assert.equal(path.snapshot().insert.bypass,1);
  assert.equal(path.snapshot().auxSend,0);
  state.units[0].routing='aux-send';
  matrix.setState(state);
  assert.equal(path.snapshot().post.feed,0);
  assert.equal(path.snapshot().post.bypass,1);
  assert.equal(path.snapshot().auxSend,1);
  assert.equal(path.snapshot().auxReturn,1);
  assert.equal(path.rack.sendOnly,true);
  assert.equal(path.rack.slots[0].wetOnly,true);
  assert.equal(path.rack.slots[0].dry.gain.value,0);
  state.units[0].decks=[false,false,false,false];
  matrix.setState(state);
  assert.equal(path.snapshot().auxReturn,0);
  assert.equal(path.snapshot().auxSend,0);
  assert.equal(path.rack.sendOnly,false);
});
test('One global state controls all assigned deck processors and survives preset export',()=>{
  const engine=engineFixture(),matrix=new GlobalFxMatrix(engine);
  const state=matrix.export(),unit=state.units[2];
  unit.mode='group';unit.routing='insert';unit.decks=[true,true,true,true];
  unit.slots[0]={name:'Filter',enabled:true,amount:.6,params:[.2,.7,.8]};
  unit.slots[1]={name:'Flanger',enabled:true,amount:.4,params:[.7,.6,.3]};
  unit.slots[2]={name:'Ring Modulator',enabled:true,amount:.2,params:[.8,.5,.6]};
  matrix.setState(state);
  for(const path of matrix.paths[2]){
    assert.equal(path.active,true);
    assert.equal(path.rack.mode,'group');
    assert.deepEqual(path.rack.slots.map(slot=>slot.name),
      ['Filter','Flanger','Ring Modulator']);
    assert.equal(path.rack.mixer.enabled,false);
  }
  const snapshot=matrix.export();
  const clone=JSON.parse(serializeGlobalFxState(snapshot));
  assert.deepEqual(snapshot,clone);
  snapshot.units[2].decks[0]=false;
  assert.equal(matrix.export().units[2].decks[0],true);
  assert.throws(()=>matrix.setUnit(4,unit),/1 to 4/);
});
