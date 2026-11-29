import test from 'node:test';
import assert from 'node:assert/strict';
import {QuadratureSignalMeter,DvsTempoFollower,DVS_WINDOW} from '../public/dvs-lab.js';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {AudioEngine} from '../public/engine.js';
function signal(hz,{sampleRate=48000,n=DVS_WINDOW,amplitude=.35,reverse=false}={}){
  const left=new Float32Array(n),right=new Float32Array(n);
  for(let i=0;i<n;i++){
    const phase=(reverse?-1:1)*2*Math.PI*hz*i/sampleRate;
    left[i]=Math.cos(phase)*amplitude;right[i]=Math.sin(phase)*amplitude;
  }
  return {left,right};
}
test('Generic DVS stereo quadrature derives real forward speed, amplitude and coherence',()=>{
  const meter=new QuadratureSignalMeter(48000);
  const {left,right}=signal(1045);
  const packet=meter.push(left,right);
  assert.ok(packet?.valid);
  assert.equal(packet.source,'generic-quadrature');
  assert.ok(Math.abs(packet.hz-1045)<1);
  assert.ok(Math.abs(packet.rate-1.045)<.001);
  assert.equal(packet.direction,'forward');
  assert.ok(packet.coherence>.999);
  assert.ok(Math.abs(packet.rmsLeft-.2475)<.005);
  assert.equal(packet.clipped,0);
});
test('Generic DVS meter detects reverse motion for display, never infers ABS position',()=>{
  const meter=new QuadratureSignalMeter(48000);
  const {left,right}=signal(1000,{reverse:true});
  const packet=meter.push(left,right);
  assert.ok(packet.valid);
  assert.equal(packet.direction,'reverse');
  assert.ok(packet.rate<-.99);
  assert.equal(Object.hasOwn(packet,'absolutePosition'),false);
});
test('Generic DVS rejects silence, mono duplication, clipping and low-speed controls',()=>{
  const stereo=signal(1000);
  assert.equal(new QuadratureSignalMeter(48000).push(new Float32Array(DVS_WINDOW),
    new Float32Array(DVS_WINDOW)).valid,false);
  assert.equal(new QuadratureSignalMeter(48000).push(stereo.left,stereo.left).valid,false);
  assert.equal(new QuadratureSignalMeter(48000).push(signal(1000,{amplitude:1.1}).left,
    signal(1000,{amplitude:1.1}).right).valid,false);
  const slower=signal(550);
  assert.equal(new QuadratureSignalMeter(48000).push(slower.left,slower.right).valid,false);
  assert.throws(()=>new QuadratureSignalMeter(0),/Invalid/);
  assert.throws(()=>new QuadratureSignalMeter(48000).push(new Float32Array(10),
    new Float32Array(20)),/matching stereo/);
});
test('Generic DVS meter streams multiple windows without conflating partial input',()=>{
  const meter=new QuadratureSignalMeter(48000),{left,right}=signal(1000);
  assert.equal(meter.push(left.subarray(0,300),right.subarray(0,300)),null);
  assert.equal(meter.push(left.subarray(300,1200),right.subarray(300,1200)),null);
  const packet=meter.push(left.subarray(1200),right.subarray(1200));
  assert.ok(packet.valid);
});
test('DVS REL forward follow controls only one opted-in deck and disarms on signal loss',()=>{
  const engine=new AudioEngine();engine.buildGraph(new SchedulingContext());
  const first=engine.decks[0],other=engine.decks[1];
  first.load(engine.ctx.createBuffer(1,48000*6,48000));first.play();
  other.load(engine.ctx.createBuffer(1,48000*6,48000));other.play();
  let now=1000;const statuses=[];
  const follow=new DvsTempoFollower({getDeck:i=>engine.decks[i],clock:()=>now,
    onStatus:x=>statuses.push(x)});
  assert.equal(follow.arm(0),true);
  assert.equal(follow.process({valid:true,direction:'forward',rate:1.05}),true);
  assert.ok(Math.abs(first.rate-1.05)<.001);
  assert.equal(other.rate,1,'other decks are never modified');
  now+=40;assert.equal(follow.process({valid:true,direction:'forward',rate:1.07}),false);
  now+=150;assert.equal(follow.process({valid:true,direction:'forward',rate:1.07}),true);
  assert.ok(first.rate>1.05&&first.rate<1.07);
  for(let i=0;i<3;i++)follow.process({valid:false,direction:'stationary'});
  assert.equal(follow.enabled,false);
  assert.equal(first.playing,true,'signal loss must not stop a live deck');
  assert.ok(statuses.some(x=>x.includes('signal lost')||x.includes('Control signal lost')));
});
test('DVS REL cannot arm a stopped deck or emulate reverse timecode scratching',()=>{
  const engine=new AudioEngine();engine.buildGraph(new SchedulingContext());
  const deck=engine.decks[0];
  assert.throws(()=>new DvsTempoFollower({getDeck:i=>engine.decks[i]}).arm(0),/Load and play/);
  deck.load(engine.ctx.createBuffer(1,48000*3,48000));deck.play();
  const follow=new DvsTempoFollower({getDeck:i=>engine.decks[i]});
  follow.arm(0);
  for(let i=0;i<3;i++)follow.process({valid:true,direction:'reverse',rate:-1});
  assert.equal(follow.enabled,false);
  assert.equal(deck.playing,true);
  assert.equal(deck.rate,1);
  deck.keyLocked=true;
  assert.throws(()=>follow.arm(0),/Key Lock/);
});

test('DVS REL disarms rather than clearing newly scheduled tempo-follow events',()=>{
  const engine=new AudioEngine();engine.buildGraph(new SchedulingContext());
  const deck=engine.decks[0];deck.load(engine.ctx.createBuffer(1,48000*6,48000));deck.play();
  let now=0;
  const follow=new DvsTempoFollower({getDeck:i=>engine.decks[i],clock:()=>now});
  follow.arm(0);
  const scheduled={time:engine.ctx.currentTime+1,rate:1.04};
  deck.scheduledRates.push(scheduled);
  now=500;
  assert.equal(follow.process({valid:true,direction:'forward',rate:1.05}),false);
  assert.equal(follow.enabled,false);
  assert.deepEqual(deck.scheduledRates,[scheduled],
    'A newly requested sync schedule must not be erased by old DVS control');
  assert.equal(deck.rate,1);
});
