import test from 'node:test';
import assert from 'node:assert/strict';
import {TRAKTOR_DECK_FX,TRAKTOR_MIXER_FX,DECK_FX_BY_NAME,availableDeckFx,catalogStats}
  from '../public/traktor-fx-catalog.js';
import {BrowserFxRack,BrowserFxProcessor} from '../public/traktor-fx-web.js';

function ctxFixture(){
  const param=value=>({value,
    cancelScheduledValues(){},
    setTargetAtTime(next){if(!Number.isFinite(next))throw Error('nonfinite audio param');this.value=next;}});
  const node=()=>({connections:[],connect(dest){this.connections.push(dest);return dest;},
    disconnect(){this.connections=[];}});
  return {
    currentTime:1,sampleRate:1000,
    createGain(){return {...node(),gain:param(1)};},
    createBiquadFilter(){return {...node(),type:'lowpass',frequency:param(350),Q:param(1),gain:param(0)};},
    createDelay(){return {...node(),delayTime:param(0)};},
    createChannelMerger(){return node();},
    createConvolver(){return {...node(),buffer:null};},
    createWaveShaper(){return {...node(),curve:null,oversample:'none'};},
    createOscillator(){return {...node(),type:'sine',frequency:param(1),start(){},stop(){}};},
    createBufferSource(){return {...node(),buffer:null,loop:false,start(){},stop(){}};},
    createBuffer(channels,length){const data=Array.from({length:channels},()=>new Float32Array(length));
      return {length,numberOfChannels:channels,getChannelData:i=>data[i]};}
  };
}
test('Official effect reference contains 43 deck names, 9 mixer choices, no duplicates',()=>{
  const stats=catalogStats();
  assert.deepEqual(stats,{deckFx:43,mixerFx:9,enabledDeckFx:43,workletFx:12,sourceVerifiedReference:31,historicalCandidates:12});
  assert.equal(DECK_FX_BY_NAME.size,43);
  assert.equal(new Set(TRAKTOR_MIXER_FX.map(x=>x.id)).size,9);
  assert.equal(TRAKTOR_DECK_FX.filter(x=>x.kind==='buffer').length,12);
  assert.equal(DECK_FX_BY_NAME.get('Beatmasher 2').status,'buffer-worklet-approximation');
  assert.equal(DECK_FX_BY_NAME.get('Digital LoFi').status,'buffer-worklet-approximation');
  for(const effect of TRAKTOR_DECK_FX){
    assert.equal(effect.params.length,3,effect.id);
    if(effect.status==='historical-macro-approximation')
      assert.match(effect.source,/techtools.zendesk.com/);
    else assert.match(effect.source,/docs.native-instruments.com|native-instruments.com/);
  }
});
test('Every 43-name catalog effect builds a real original Web Audio processing path and can be bypassed',()=>{
  const context=ctxFixture(),fx=new BrowserFxProcessor(context);
  const previous=globalThis.AudioWorkletNode;
  context.audioWorklet={};
  globalThis.AudioWorkletNode=class {
    constructor(_context,name,opts){
      assert.equal(name,'vector-traktor-buffer');
      assert.ok(opts.processorOptions.mode);
      this.connections=[];this.port={messages:[],postMessage:message=>this.port.messages.push(message)};
    }
    connect(target){this.connections.push(target);}
    disconnect(){this.connections=[];}
  };
  try{
  for(const effect of availableDeckFx()){
    fx.select(effect.id);fx.setParameters([.23,.67,.91]);
    fx.setAmount(.65);fx.setEnabled(true);fx.setTempo(128);
    assert.ok(fx.audioNodes.length+fx.sources.length>0,effect.id);
    assert.equal(fx.dry.gain.value,.35,effect.id);
    assert.equal(fx.wet.gain.value,.65,effect.id);
    fx.setEnabled(false);
    assert.equal(fx.wet.gain.value,0,effect.id);
  }
  fx.select('Beatmasher 2');
  assert.equal(fx.name,'Beatmasher 2');
  assert.throws(()=>fx.select('unknown name'),/Unknown effect/);
  fx.dispose();
  }finally{globalThis.AudioWorkletNode=previous;}
});
test('No deck effect is a copy of another: every one builds its own graph or settings',()=>{
  const context=ctxFixture(),fx=new BrowserFxProcessor(context);
  const signature=name=>{
    fx.select(name);fx.setTempo(128);fx.setParameters([.3,.6,.8]);
    return JSON.stringify([...fx.sources,...fx.audioNodes].map(n=>[n.type,n.frequency?.value,n.Q?.value,n.gain?.value,n.delayTime?.value,n.buffer?.length,n.connections.length]));
  };
  const effects=TRAKTOR_DECK_FX.filter(e=>e.kind!=='buffer');
  const seen=new Map();
  for(const effect of effects){
    const id=signature(effect.id);
    assert.equal(seen.get(id),undefined,`${effect.id} duplicates ${seen.get(id)}`);
    seen.set(id,effect.id);
  }
  fx.dispose();
});
test('Group FX chains three independent slots, mixers support all nine available choices',()=>{
  const context=ctxFixture(),fx=new BrowserFxRack(context);
  assert.throws(()=>fx.configure(1,{name:'Flanger',enabled:true}),/require group mode/);
  fx.setMode('group');
  fx.configure(0,{name:'Flanger',enabled:true,amount:.6});
  fx.configure(1,{name:'Delay T3',enabled:true,amount:.45});
  fx.configure(2,{name:'Filter LFO',enabled:true,amount:.3});
  assert.ok(fx.slots.every(slot=>slot.enabled));
  for(const e of TRAKTOR_MIXER_FX){
    fx.configureMixer({name:e.id,enabled:true,amount:.4});
    assert.equal(fx.mixer.name,e.id);
    assert.equal(fx.mixer.wet.gain.value,.4);
  }
  fx.setTempo(134);
  assert.equal(fx.slots[0].bpm,134);
  fx.setMode('single');
  assert.equal(fx.slots[1].enabled,false);
  assert.equal(fx.slots[2].enabled,false);
  fx.clear();
  assert.ok(fx.slots.every(s=>!s.enabled));
  assert.equal(fx.mixer.enabled,false);
  fx.dispose();
});
test('Bad values and invalid slot indices are rejected before touching a sound graph',()=>{
 const fx=new BrowserFxRack(ctxFixture());
 assert.throws(()=>fx.setMode('unsupported'),/FX mode/);
 assert.throws(()=>fx.configure(-1,{}),/Invalid FX slot/);
 assert.throws(()=>fx.setTempo(0),/Invalid FX tempo/);
 assert.throws(()=>fx.slots[0].setParameters([NaN,0,0]),/three finite/);
 assert.throws(()=>fx.slots[0].setAmount(NaN),/Invalid wet amount/);
 fx.dispose();
});

// Worklet-based buffering is tested separately with actual processor hooks.
