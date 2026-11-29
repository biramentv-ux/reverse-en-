import test from 'node:test';
import assert from 'node:assert/strict';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {AudioEngine} from '../public/engine.js';
import {ScratchBankStore,ScratchBankSession,defaultScratchBanks,
  validateScratchBanks,scratchStartPosition} from '../public/serato-scratch-banks.js';
import {CueEditStore,CueEditAutomation,snapCueEditLength,
  validateCueEdit,validateCueEditCollection} from '../public/serato-cue-edits.js';
function engine(){const result=new AudioEngine();result.buildGraph(new SchedulingContext());return result;}
test('Scratch Banks provide four validated eight-slot local banks and atomic imports',()=>{
  const storage={value:null,getItem(){return this.value;},setItem(_,value){this.value=value;}};
  const store=new ScratchBankStore(storage);
  assert.equal(store.snapshot().banks.length,4);
  assert.equal(store.snapshot().banks.every(bank=>bank.length===8),true);
  const assigned={trackId:'local:001',cueIndex:3,keyLock:true,repeat:false};
  store.set(1,4,assigned);
  assigned.trackId='tampered';
  assert.equal(store.get(1,4).trackId,'local:001');
  assert.equal(new ScratchBankStore(storage).get(1,4).cueIndex,3);
  assert.throws(()=>store.set(1,8,assigned),/Invalid Scratch Bank pad/);
  assert.throws(()=>store.set(1,5,{...assigned,cueIndex:16}),/Invalid Scratch Bank assignment/);
  const backup=store.exportJson();
  assert.throws(()=>store.importJson('{"version":1,"banks":[null]}'),/Invalid VECTOR/);
  assert.equal(store.get(1,4).trackId,'local:001');
  store.importJson(backup);
  assert.equal(store.get(1,4).trackId,'local:001');
  assert.throws(()=>validateScratchBanks({...defaultScratchBanks(),banks:[[],[],[],[]]}),/Invalid Scratch Bank/);
});
test('Scratch Bank cue is validated before any destructive load',()=>{
  const track={id:'a',duration:12,cues:[.25,6,null]};
  const base={trackId:'a',cueIndex:1,keyLock:false,repeat:false};
  assert.equal(scratchStartPosition(track,base),6);
  assert.equal(scratchStartPosition(track,{...base,cueIndex:-1}),0);
  assert.throws(()=>scratchStartPosition(track,{...base,cueIndex:2}),/missing or outside/);
  assert.throws(()=>scratchStartPosition({...track,id:'b'},base),/mismatch/);
});
test('Scratch Bank session restores original track after multiple bank loads',()=>{
  const session=new ScratchBankSession();
  const a={trackId:'scratch-a',cueIndex:-1,keyLock:false,repeat:false};
  session.load(0,a,{trackId:'original',position:9.4});
  session.load(0,{...a,trackId:'scratch-b'},{trackId:'scratch-a',position:1});
  assert.deepEqual(session.restore(0),{trackId:'original',position:9.4});
  assert.equal(session.activeFor(0,'scratch-b').trackId,'scratch-b');
  assert.equal(session.activeFor(0,'original'),null);
  session.reset(0);
  assert.equal(session.restore(0),null);
});
test('Cue Edit metadata is strictly validated, serializable, and limited',()=>{
  const storage={value:null,getItem(){return this.value;},setItem(_,value){this.value=value;}};
  const store=new CueEditStore(storage);
  const base={id:'edit1',name:'Intro cut',length:2,loop:true,
    events:[{at:0,target:1},{at:1,target:3}]};
  store.save('track1',base);
  assert.equal(new CueEditStore(storage).list('track1')[0].name,'Intro cut');
  assert.equal(store.list('track1')[0].events[1].target,3);
  const copied=store.exportJson();
  assert.throws(()=>store.importJson('{"version":1,"tracks":[{"trackId":"a","edits":[{"id":"bad"}]}]}'),/Invalid/);
  assert.equal(store.list('track1').length,1);
  assert.equal(store.importJson(copied),1);
  assert.equal(store.delete('track1','edit1'),true);
  assert.equal(store.list('track1').length,0);
  assert.throws(()=>validateCueEdit({...base,events:[{at:.1,target:1}]}),/time zero/);
  assert.throws(()=>validateCueEdit({...base,events:[{at:0,target:2},{at:1,target:3},{at:.5,target:4}]}),/timeline/);
  assert.throws(()=>validateCueEditCollection({version:1,tracks:[{trackId:'a',edits:[base,base]}]}),/Duplicate/);
  assert.equal(snapCueEditLength(.7,120),1);
});
test('Audio-clock Cue Edit capture and replay perform actual deck seeks',()=>{
  const e=engine(),deck=e.decks[0];
  const track={id:'original',duration:12,bpm:120,cues:[2,6]};
  deck.load(e.ctx.createBuffer(1,48000*12,48000));deck.play();
  e.ctx.currentTime=1;
  const store=new CueEditStore(),flip=new CueEditAutomation({getDeck:()=>deck,getTrack:()=>track,store});
  assert.equal(flip.arm(),true);
  deck.seek(track.cues[0]);assert.equal(flip.captureCue(2),true);
  e.ctx.currentTime=1.5;
  deck.seek(track.cues[1]);assert.equal(flip.captureCue(6),true);
  e.ctx.currentTime=1.75;
  const draft=flip.stopRecord({snap:true});
  assert.equal(draft.events.length,2);
  assert.equal(draft.length,1);
  const edit=flip.save({id:'clip',name:'Verse edit',loop:true});
  assert.equal(edit.loop,true);
  flip.start(edit.id);
  assert.ok(Math.abs(deck.position()-2)<.02);
  e.ctx.currentTime=2.26;
  assert.equal(flip.tick(),true);
  assert.ok(Math.abs(deck.position()-6)<.02,'Second recorded cue must seek audible deck');
  e.ctx.currentTime=2.8;
  flip.tick();
  assert.ok(Math.abs(deck.position()-2)<.02,'Loop returns to first recorded cue');
  flip.stop();
  assert.equal(flip.playback,null);
  assert.equal(deck.playing,true,'Stopping automation must not pause music');
});
test('Cue Edit rejects mismatched or missing tracks, and clears state safely',()=>{
  const e=engine(),deck=e.decks[0],track={id:'a',duration:7,bpm:123};
  deck.load(e.ctx.createBuffer(1,48000*7,48000));
  const flip=new CueEditAutomation({getDeck:()=>deck,getTrack:()=>track});
  assert.throws(()=>flip.arm(),/play a track/);
  deck.play();flip.arm();assert.equal(flip.captureCue(3),true);
  e.ctx.currentTime=.5;flip.stopRecord();
  flip.save({id:'edit1'});
  track.id='different';
  assert.throws(()=>flip.start('edit1'),/not found/);
  track.id='a';
  flip.start('edit1');
  track.id='different';
  assert.equal(flip.tick(),false);
  assert.equal(flip.playback,null);
  flip.reset();assert.equal(flip.recording,null);
});

test('Cue Edit stores and replays recorded Hot Loop actions as real loop transports',()=>{
  const e=engine(),deck=e.decks[0],track={id:'loop-track',duration:9,bpm:120};
  const buffer=e.ctx.createBuffer(1,48000*9,48000);
  deck.load(buffer);deck.play();
  const flip=new CueEditAutomation({getDeck:()=>deck,getTrack:()=>track});
  e.ctx.currentTime=.5;
  flip.arm();
  deck.setLoopRegion({start:2,end:3},{restart:true});
  assert.equal(flip.captureCue(2,deck.loop),true);
  e.ctx.currentTime=1;
  deck.setLoopRegion(null);deck.seek(6);
  assert.equal(flip.captureCue(6,deck.loop),true);
  e.ctx.currentTime=1.2;flip.stopRecord();
  const edit=flip.save({id:'recorded-loop',name:'Real hot loop'});
  assert.deepEqual(edit.events[0].loop,{start:2,end:3});
  assert.equal(edit.events[1].loop,null);
  deck.setLoopRegion(null);deck.seek(.5);
  flip.start('recorded-loop');
  assert.deepEqual(deck.loop,{start:2,end:3},
    'Replaying the first Hot Loop action must wrap from 2s to 3s');
  e.ctx.currentTime=1.72;
  assert.equal(flip.tick(),true);
  assert.equal(deck.loop,null,'Non-loop cue event must clear the recorded loop');
  assert.ok(Math.abs(deck.position()-6)<.02);
  assert.throws(()=>validateCueEdit({...edit,events:[{at:0,target:2,loop:{start:3,end:2}}]}),
    /Hot Loop/);
});
