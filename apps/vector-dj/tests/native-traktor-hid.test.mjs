import test from 'node:test';
import assert from 'node:assert/strict';
import {NI_VENDOR_ID,NI_NATIVE_HID_FORMAT,parseNiNativeHidProfile,
  NativeTraktorHidBridge,NativeInstrumentsHidProbe}
  from '../public/controller-hardware.js';

const device={vendorId:NI_VENDOR_ID,productId:0x1720,productName:'Operator test S4 MK3'};
const bit=(offset,mask,target,shiftTarget)=>({
  reportId:1,byteOffset:offset,mask,activeHigh:true,target,...(shiftTarget?{shiftTarget}:{})
});
const jog={reportId:2,byteOffset:0,endian:'little',
  target:'native.deck.a.scratchSpeed',ticksPerSecond:1000,maxDelta:2000,idleMs:120};
const profile=(options={})=>JSON.stringify({
  format:NI_NATIVE_HID_FORMAT,version:1,vendorId:NI_VENDOR_ID,
  productId:device.productId,buttons:[bit(0,1,'deck.a.play','deck.a.fx1.toggle')],
  shift:{reportId:1,byteOffset:0,mask:4,activeHigh:true},jogs:[jog],
  ...options
});
function rig(){
  const events=[],releases=[],set=[],timers=new Map();
  let now=0,next=0,nativeReady=true;
  const ids=['deck.a.play','deck.a.fx1.toggle','deck.a.sync','native.deck.a.scratchOff'];
  const targets=ids.map(id=>({id,kind:'button',available:()=>nativeReady,
    run:k=>events.push([id,k]),release:k=>releases.push([id,k])}));
  targets.push({id:'native.deck.a.scratchSpeed',kind:'continuous',
    available:()=>nativeReady,get:()=>.5,set:value=>set.push(value)});
  const bridge=new NativeTraktorHidBridge({targets,clock:()=>now,
    schedule:(fn,ms)=>{const id=++next;timers.set(id,{fn,ms});return id;},
    cancel:id=>timers.delete(id)});
  return {bridge,events,releases,set,timers,get now(){return now;},
    set now(value){now=value;},set nativeReady(value){nativeReady=value;}};
}
const report=(reportId,bytes)=>({reportId,bytes,truncated:false});

test('NI native profiles require NI VID and exact PID, tested target schema and no guessed layout',()=>{
  const t=rig(),all=[...t.bridge.targets.values()];
  const parsed=parseNiNativeHidProfile(profile(),device,all);
  assert.equal(parsed.buttons.length,1);assert.equal(parsed.jogs.length,1);
  assert.equal(parsed.shift.mask,4);
  for(const [payload,selected] of [
    [profile(),{...device,productId:42}],
    [profile({vendorId:0x2b73}),device],
    [profile({buttons:[bit(0,4,'deck.a.play')]}),device],
    [profile({buttons:[bit(0,1,'deck.a.play','__proto__')]}),device],
    [profile({buttons:[bit(0,1,'deck.a.play'),bit(0,1,'deck.a.sync')]}),device],
    [profile({buttons:[bit(0,1,'deck.a.play')],jogs:[{...jog,byteOffset:0,reportId:1}]}),device],
    [profile({jogs:[{...jog,target:'native.deck.b.scratchSpeed'}]}),device],
    [profile({jogs:[{...jog,endian:'auto'}]}),device],
    [profile({jogs:[{...jog,maxDelta:40000}]}),device],
    [profile({jogs:[jog,{...jog,target:'native.deck.b.scratchSpeed'}]}),device]
  ])assert.throws(()=>parseNiNativeHidProfile(payload,selected,all));
  assert.throws(()=>parseNiNativeHidProfile('not json',device,all),/not JSON/);
  assert.throws(()=>parseNiNativeHidProfile(profile().repeat(200),device,all),/length/);
});
test('NI buttons baseline, press/release, SHIFT reassignment and disarm release work',()=>{
  const t=rig();t.bridge.arm(profile({jogs:[]}),device);
  assert.equal(t.bridge.handle(report(1,[0])).buttons,0);
  assert.equal(t.events.length,0,'baseline HID state has no side-effects');
  assert.equal(t.bridge.handle(report(1,[1])).buttons,1);
  assert.equal(t.events[0][0],'deck.a.play');
  t.bridge.handle(report(1,[5])); // SHIFT engages while PLAY remains physically down
  assert.equal(t.events.length,1,'SHIFT must not re-trigger a held control');
  t.bridge.handle(report(1,[4])); // release button, keep SHIFT
  assert.equal(t.releases[0][0],'deck.a.play');
  t.bridge.handle(report(1,[5])); // press while SHIFT active
  assert.equal(t.events[1][0],'deck.a.fx1.toggle');
  t.bridge.disarm();
  assert.equal(t.releases.at(-1)[0],'deck.a.fx1.toggle');
  assert.equal(t.bridge.armed,false);
  assert.deepEqual(t.bridge.handle(report(1,[1])),{buttons:0,jogs:0});
});
test('native HID jog measures signed 16-bit wheel velocity, wraps, times out and stops scratch',()=>{
  const t=rig();t.bridge.arm(profile({buttons:[],shift:null}),device);
  assert.deepEqual(t.bridge.handle(report(2,[254,255])),{buttons:0,jogs:0});
  assert.equal(t.set.length,0);
  t.now=30;
  assert.equal(t.bridge.handle(report(2,[18,0])).jogs,1,'16-bit wrap from 65534 to 18 is 20 ticks');
  assert.ok(t.set[0]>.5&&t.set[0]<.8,'forward jog gives bounded positive scratch speed');
  assert.equal(t.timers.size,1);
  t.now=60;
  assert.equal(t.bridge.handle(report(2,[254,255])).jogs,1);
  assert.ok(t.set.at(-1)<.5,'backward jog reverses native scratch transport');
  const callback=[...t.timers.values()][0].fn;
  callback();
  assert.equal(t.set.at(-1),.5,'idle watchdog neutralizes the native scratch slider');
  assert.equal(t.events.at(-1)[0],'native.deck.a.scratchOff');
  assert.equal(t.timers.size,0);
  t.bridge.disarm();assert.equal(t.timers.size,0);
});
test('jog hard jumps, malformed HID reports and unavailable audio never trigger scratch',()=>{
  const t=rig();t.bridge.arm(profile({buttons:[],shift:null,
    jogs:[{...jog,maxDelta:100}]}),device);
  t.bridge.handle(report(2,[0,0]));
  t.now=40;t.bridge.handle(report(2,[0,32]));
  assert.equal(t.set.length,0,'outlier must be discarded');
  t.nativeReady=false;t.now=80;t.bridge.handle(report(2,[2,32]));
  assert.equal(t.set.length,0);
  assert.deepEqual(t.bridge.handle({reportId:2,bytes:[10],truncated:true}),{buttons:0,jogs:0});
  assert.deepEqual(t.bridge.handle({reportId:2,bytes:new Array(65).fill(0)}),{buttons:0,jogs:0});
  t.bridge.disarm();assert.equal(t.events.length,0);
});
test('NI HID diagnostics cap memory at 128 but keep delivering live reports for native mapping',async()=>{
  const listeners=new Map();let received=0,closed=false;
  const dev={...device,opened:false,async open(){this.opened=true;},
    async close(){closed=true;this.opened=false;},
    addEventListener:(x,fn)=>listeners.set(x,fn),
    removeEventListener:x=>listeners.delete(x),
    sendReport:()=>{throw Error('Cannot write HID')},
    sendFeatureReport:()=>{throw Error('Cannot write HID')}
  };
  const probe=new NativeInstrumentsHidProbe({hid:{
    requestDevice:async()=>[dev]},onRecord:()=>received++});
  await probe.connect();
  for(let i=0;i<160;i++){
    const a=new Uint8Array([i&255,0]);
    listeners.get('inputreport')({reportId:1,data:new DataView(a.buffer)});
  }
  assert.equal(probe.records.length,128);
  assert.equal(received,160,'live events continue after the diagnostic capture fills');
  assert.equal(JSON.parse(probe.exportText()).reports.length,128);
  await probe.disconnect();assert.equal(closed,true);
});

test('native HID button event flood cannot exceed 24 actions per second',()=>{
  const t=rig();t.bridge.arm(profile({jogs:[],shift:null,
    buttons:[bit(0,1,'deck.a.play')]}),device);
  t.bridge.handle(report(1,[0])); // baseline
  for(let i=0;i<100;i++){
    t.bridge.handle(report(1,[1]));t.bridge.handle(report(1,[0]));
  }
  assert.equal(t.events.length,24);
  t.now=1050;
  t.bridge.handle(report(1,[1]));
  assert.equal(t.events.length,25,'new 1-second window restores control');
  t.bridge.disarm();
});
