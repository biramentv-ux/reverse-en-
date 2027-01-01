import test from 'node:test';
import assert from 'node:assert/strict';
import {SessionRecovery,validateSession,captureSession} from '../public/session-recovery.js';

const snapshot=()=>({version:1,savedAt:123,
  decks:[{trackId:'track-1',position:2.3,rate:1,keyLocked:false,cueEnabled:true,
    loop:{start:2,end:4},controls:{high:0,mid:0,low:0,filter:50,volume:.8,fxEcho:0,fxRoom:0}},null,null,null],
  mixer:{master:.7,crossfade:.5,cueLevel:.6,cueMix:0,assignments:['left','right','left','right'],syncLeader:'a'}
});
class Storage {
  constructor(){this.map=new Map();this.reject=false;}
  getItem(k){return this.map.get(k)||null;}
  setItem(k,v){if(this.reject)throw Error('QuotaExceededError');this.map.set(k,v);}
  removeItem(k){this.map.delete(k);}
}
test('Valid snapshots round-trip; malformed, untrusted and unsupported data is rejected',()=>{
  const raw=snapshot();
  assert.deepEqual(validateSession(raw),raw);
  assert.equal(validateSession({...raw,version:9}),null);
  assert.equal(validateSession({...raw,decks:raw.decks.slice(0,3)}),null);
  assert.equal(validateSession({...raw,decks:raw.decks.map(x=>x&&{...x,rate:2.01})}),null);
  assert.equal(validateSession({...raw,decks:raw.decks.map(x=>x&&{...x,rate:1.3,keyLocked:true})}),null);
  assert.equal(validateSession({...raw,decks:raw.decks.map(x=>x&&{...x,loop:{start:4,end:2}})}),null);
  assert.equal(validateSession({...raw,mixer:{...raw.mixer,assignments:['unknown','right','left','right']}}),null);
  assert.equal(validateSession({...raw,decks:[null,null,null,null]}),null);
});
test('Retains usable prior recovery after corruption or interrupted write',()=>{
  const storage=new Storage(),store=new SessionRecovery(storage,{now:()=>100}),s=snapshot();
  assert.equal(store.save(s),true);
  assert.equal(store.read().savedAt,100);
  store.now=()=>200;assert.equal(store.save(s),true);
  storage.setItem(store.key,'{broken');
  assert.equal(store.read().savedAt,100);
  assert.equal(store.clear(),true);
  assert.equal(store.read(),null);
});
test('Unavailable or full storage is a non-fatal failure',()=>{
  const storage=new Storage(),store=new SessionRecovery(storage,{now:()=>100});
  storage.reject=true;
  assert.equal(store.save(snapshot()),false);
  assert.equal(store.read(),null);
  assert.equal(new SessionRecovery(null).save(snapshot()),false);
});
test('Captures transports without audio buffers, filesystem paths or autoplay flags',()=>{
  const audio={buffer:{duration:60},position:()=>12.5,rateAtTime:()=>1.05,keyLocked:true,cueEnabled:false,loop:null};
  const root={querySelector:selector=>({'#volume-a':{value:'.7'},'#sync-master':{value:'b'}}[selector]||{value:'0.5'})};
  const engine={ctx:{currentTime:2},decks:[audio],masterLevel:.75,fade:.5,cueLevel:.6,cueMix:0,assignments:['left','right','left','right']};
  const decks=[{id:'a',track:{id:'a1'},loading:false,root},{track:null},{track:null},{track:null}];
  const captured=captureSession(decks,engine,root);
  assert.equal(captured.decks[0].position,12.5);
  assert.equal(captured.decks[0].rate,1.05);
  assert.equal(captured.decks[0].trackId,'a1');
  assert.equal(captured.decks[0].controls.volume,.7);
  assert.equal(captured.decks[0].keyLocked,true);
  assert.equal(captured.decks[0].buffer,undefined);
  assert.equal(captured.decks[0].playing,undefined);
});

test('A pending track decode never captures a partial recovery snapshot',()=>{
  const audio={buffer:{duration:60},position:()=>12.5,rateAtTime:()=>1,keyLocked:false,cueEnabled:false,loop:null};
  const root={querySelector:()=>null};
  const engine={ctx:{currentTime:2},decks:[audio],masterLevel:.75,fade:.5,cueLevel:.6,cueMix:0,assignments:['left','right','left','right']};
  const decks=[{id:'a',track:{id:'a1'},loading:false,root},{track:null,loading:true},{track:null},{track:null}];
  assert.equal(captureSession(decks,engine,root),null);
  decks[1].loading=false;
  assert.equal(captureSession(decks,engine,root).decks[0].trackId,'a1');
});

test('Recovery uses the last completed primary write when the wall clock rolls backward',()=>{
  const storage=new Storage(),store=new SessionRecovery(storage,{now:()=>200});
  const first=snapshot(),second=snapshot(),third=snapshot();
  second.decks[0].position=8;
  third.decks[0].position=10;
  assert.equal(store.save(first),true);
  store.now=()=>100;
  assert.equal(store.save(second),true);
  assert.equal(store.read().decks[0].position,8);
  assert.equal(store.read().savedAt,100);
  store.now=()=>50;
  assert.equal(store.save(third),true);
  assert.equal(store.read().decks[0].position,10);
  // A later corrupt primary recovers the immediately preceding successful save,
  // not the oldest snapshot with the largest wall-clock timestamp.
  storage.setItem(store.key,'{broken');
  assert.equal(store.read().decks[0].position,8);
  assert.equal(store.read().savedAt,100);
});
