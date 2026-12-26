import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture,tick} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {AudioEngine} from '../public/engine.js';
import {mountScratchBanks} from '../public/serato-scratch-banks-ui.js';
import {mountCueEdits} from '../public/serato-cue-edits-ui.js';
function makeEngine(){const e=new AudioEngine();e.buildGraph(new SchedulingContext());return e;}
test('Scratch Banks UI assigns sample, loads A at selected cue, repeats, and restores last deck position',async t=>{
  const {$,document}=await domFixture(t,'<section class="library"></section>');
  const engine=makeEngine();
  const original={id:'original',title:'Original mix',artist:'DJ',duration:8,cues:[1],seed:1};
  const scratch={id:'scratch',title:'Scratch phrase',artist:'DJ',duration:8,cues:[1.5],seed:2};
  const current=[original,null,null,null],tracks=[original,scratch];
  engine.decks[0].load(engine.ctx.createBuffer(1,48000*8,48000));
  engine.decks[0].seek(.8);
  let loads=0;
  const ui=mountScratchBanks({document,getTracks:()=>tracks,
    getDeckTrack:index=>current[index],getDeck:index=>engine.decks[index],
    loadTrack:async(track,index)=>{
      if(engine.decks[index].playing)return false;
      engine.decks[index].load(engine.ctx.createBuffer(1,48000*8,48000));
      current[index]=track;loads++;return true;
    }});
  assert.equal(document.querySelectorAll('.scratch-pad').length,16);
  $('#scratch-track').value='scratch';
  $('#scratch-start').value='0';
  $('#scratch-repeat').checked=true;
  $('#scratch-assign').click();
  assert.equal(ui.store.get(0,0).cueIndex,0);
  $('.scratch-pad[data-deck="0"][data-pad="0"]').click();
  await tick();await tick();await tick();
  assert.equal(loads,1);
  assert.equal(current[0].id,'scratch');
  assert.ok(Math.abs(engine.decks[0].position()-1.5)<.001);
  assert.deepEqual(ui.session.restore(0),{trackId:'original',position:.8});
  const deck=engine.decks[0];deck.play();
  const ended=deck.source;engine.ctx.currentTime=1;
  ended.onended();
  assert.equal(deck.playing,false);
  assert.equal(ui.onDeckEnded(0),true);
  assert.equal(deck.playing,true);
  assert.ok(Math.abs(deck.position()-1.5)<.01);
  $('.scratch-pad[data-deck="0"][data-pad="0"]').click();
  await tick();assert.equal(loads,1,'Playing deck cannot be overwritten by a scratch pad');
  deck.pause();
  $('.scratch-restore[data-deck="0"]').click();
  await tick();await tick();await tick();
  assert.equal(current[0].id,'original');
  assert.ok(Math.abs(deck.position()-.8)<.01);
  assert.equal(ui.session.restore(0),null);
  ui.destroy();
});
test('Scratch Banks UI rejects missing source/cue without stopping an existing deck',async t=>{
  const {$,document}=await domFixture(t,'<section class="library"></section>');
  const engine=makeEngine(),missing={id:'xml',title:'XML only',duration:8,cues:[]};
  let loads=0;
  const ui=mountScratchBanks({document,getTracks:()=>[missing],
    getDeckTrack:()=>null,getDeck:i=>engine.decks[i],
    loadTrack:async()=>{loads++;return true;}});
  assert.equal($('#scratch-assign').disabled,true);
  const state=ui.store.snapshot();
  state.banks[0][0]={trackId:'xml',cueIndex:-1,keyLock:false,repeat:false};
  $('#scratch-json').value=JSON.stringify(state);
  $('#scratch-import').click();
  $('.scratch-pad[data-deck="0"][data-pad="0"]').click();
  await tick();
  assert.equal(loads,0);
  assert.match($('#scratch-status').textContent,/missing|re-link/i);
  ui.destroy();
});
test('Cue Edit UI records actual Hot Cues, stores them and replays with live deck clock',async t=>{
  const {$,document}=await domFixture(t,'<div class="deck"><div class="transport"></div></div>');
  const engine=makeEngine(),deck=engine.decks[0];
  const song={id:'audio',title:'Audio',duration:9,bpm:120,cues:[2,5]};
  deck.load(engine.ctx.createBuffer(1,48000*9,48000));deck.play();
  const ui=mountCueEdits({root:$('.deck'),letter:'A',getDeck:()=>deck,getTrack:()=>song});
  $('.flip-record').click();
  assert.ok(ui.automation.recording);
  deck.seek(2);assert.equal(ui.captureCue(song,0),true);
  engine.ctx.currentTime=.5;
  deck.seek(5);assert.equal(ui.captureCue(song,1),true);
  engine.ctx.currentTime=.65;
  $('.flip-snap').checked=true;$('.flip-stop').click();
  assert.equal(ui.automation.draft.length,1);
  $('.flip-name').value='Custom re-edit';
  $('.flip-loop').checked=true;
  $('.flip-save').click();
  assert.equal(ui.store.list('audio').length,1);
  assert.equal(ui.store.list('audio')[0].loop,true);
  $('.flip-start').click();
  assert.ok(Math.abs(deck.position()-2)<.02);
  engine.ctx.currentTime=1.16;
  ui.tick();
  assert.ok(Math.abs(deck.position()-5)<.02);
  $('.flip-on').click();
  assert.equal(ui.automation.playback,null);
  assert.equal(deck.playing,true);
  $('.flip-delete').click();
  assert.equal(ui.store.list('audio').length,0);
  ui.destroy();
});

test('Scratch Bank can quick-load persisted assignment before Web Audio initialization',async t=>{
  const {$,document}=await domFixture(t,'<section class="library"></section>');
  const engine=new AudioEngine(),song={id:'fresh',title:'Fresh sample',seed:1,duration:8,cues:[1]};
  let initializations=0,loads=0,current=null;
  const ui=mountScratchBanks({document,getTracks:()=>[song],
    getDeckTrack:()=>current,getDeck:index=>engine.decks[index],
    ensureAudio:async()=>{if(!engine.ctx){engine.buildGraph(new SchedulingContext());initializations++;}},
    loadTrack:async(track,index)=>{
      loads++;engine.decks[index].load(engine.ctx.createBuffer(1,48000*8,48000));
      current=track;return true;
    }});
  $('#scratch-track').value='fresh';$('#scratch-assign').click();
  assert.equal(engine.decks.length,0);
  $('.scratch-pad[data-deck="0"][data-pad="0"]').click();
  await tick();await tick();await tick();
  assert.equal(initializations,1);
  assert.equal(loads,1);
  assert.equal(current.id,'fresh');
  assert.equal(engine.decks[0].playing,false);
  ui.destroy();
});
test('Normal library loading resets stale Scratch Bank restore target',async t=>{
  const {$,document}=await domFixture(t,'<section class="library"></section>');
  const engine=makeEngine();
  const tracks=['original','scratch-a','manual','scratch-b'].map(id=>({
    id,title:id,seed:1,duration:8,cues:[.2]
  }));
  let current=tracks[0];
  const deck=engine.decks[0];
  deck.load(engine.ctx.createBuffer(1,48000*8,48000));deck.seek(.4);
  const actualLoad=async(track,index)=>{
    if(deck.playing)return false;
    deck.load(engine.ctx.createBuffer(1,48000*8,48000));current=track;
    return true;
  };
  const ui=mountScratchBanks({document,getTracks:()=>tracks,
    getDeckTrack:()=>current,getDeck:()=>deck,loadTrack:actualLoad});
  $('#scratch-track').value='scratch-a';$('#scratch-assign').click();
  await ui.load(0,0);
  assert.equal(ui.session.restore(0).trackId,'original');
  await actualLoad(tracks[2],0);
  deck.seek(1.25);
  ui.onExternalDeckLoad(0);
  assert.equal(ui.session.restore(0),null,'External track load invalidates stale original');
  $('#scratch-edit-pad').value='1';
  $('#scratch-edit-pad').dispatchEvent(new window.Event('change'));
  $('#scratch-track').value='scratch-b';$('#scratch-assign').click();
  await ui.load(0,1);
  assert.deepEqual(ui.session.restore(0),{trackId:'manual',position:1.25});
  assert.equal(await ui.restore(0),true);
  assert.equal(current.id,'manual');
  assert.ok(Math.abs(deck.position()-1.25)<.01);
  ui.destroy();
});
test('Cue Edit UI newly saved selection displays its own name and Loop state',async t=>{
  const {$,document}=await domFixture(t,'<div class="deck"><div class="transport"></div></div>');
  const engine=makeEngine(),deck=engine.decks[0],track={id:'two-edits',duration:9,bpm:120,cues:[1,2]};
  deck.load(engine.ctx.createBuffer(1,48000*9,48000));deck.play();
  const ui=mountCueEdits({root:$('.deck'),letter:'A',getDeck:()=>deck,getTrack:()=>track});
  $('.flip-record').click();deck.seek(1);ui.captureCue(track,0);
  engine.ctx.currentTime=.3;$('.flip-stop').click();
  $('.flip-name').value='First';$('.flip-loop').checked=false;$('.flip-save').click();
  assert.equal(ui.store.list(track.id).length,1);
  $('.flip-record').click();deck.seek(2);ui.captureCue(track,1);
  engine.ctx.currentTime=.7;$('.flip-stop').click();
  $('.flip-name').value='Second';$('.flip-loop').checked=true;$('.flip-save').click();
  const edits=ui.store.list(track.id);
  assert.equal(edits.length,2);
  assert.equal($('.flip-select').value,edits[1].id);
  assert.equal($('.flip-name').value,'Second');
  assert.equal($('.flip-loop').checked,true);
  $('.flip-save').click();
  assert.equal(ui.store.list(track.id)[1].name,'Second',
    'Saving the same clip again must not replace its metadata with the first edit');
  ui.destroy();
});

test('Cue Edit transport indicators reflect actual arm, playback, stop and track replacement immediately',async t=>{
  const {$,document}=await domFixture(t,'<div class="deck"><div class="transport"></div></div>');
  const engine=makeEngine(),deck=engine.decks[0];
  let track={id:'first',duration:9,bpm:120,cues:[1]};
  deck.load(engine.ctx.createBuffer(1,48000*9,48000));deck.play();
  const ui=mountCueEdits({root:$('.deck'),letter:'A',getDeck:()=>deck,getTrack:()=>track});
  ui.store.save(track.id,{id:'saved',name:'Saved',length:1,loop:false,events:[{at:0,target:1,loop:null}]});
  ui.refresh();
  const assertState=(recording,playing)=>{
    assert.equal(!!ui.automation.recording,recording);
    assert.equal(!!ui.automation.playback,playing);
    assert.equal($('.flip-record').classList.contains('recording'),recording);
    assert.equal($('.flip-on').classList.contains('active'),playing);
    assert.equal($('.flip-on').getAttribute('aria-pressed'),String(playing));
  };
  $('.flip-start').click();assertState(false,true);
  $('.flip-record').click();assertState(true,false);
  $('.flip-start').click();assertState(false,true);
  $('.flip-stop').click();assertState(false,false);
  const stopped=$('.flip-status').textContent;ui.tick();assert.equal($('.flip-status').textContent,stopped);
  $('.flip-record').click();assertState(true,false);
  track={id:'replacement',duration:9,bpm:120,cues:[1]};ui.refresh();assertState(false,false);
  ui.destroy();
});

test('Scratch Bank preserves previous deck when post-decode Key Lock fails',async t=>{
  const {$,document}=await domFixture(t,'<section class="library"></section>');
  const engine=makeEngine(),deck=engine.decks[0];
  const original={id:'original',title:'Original',seed:1,duration:8,cues:[]};
  const scratch={id:'scratch',title:'Scratch',seed:1,duration:8,cues:[1]};
  let current=original;const errors=[];
  deck.load(engine.ctx.createBuffer(1,48000*8,48000));deck.seek(.75);
  deck.setKeyLock=async()=>{throw Error('key lock unavailable');};
  const ui=mountScratchBanks({document,getTracks:()=>[original,scratch],
    getDeckTrack:()=>current,getDeck:()=>deck,onError:e=>errors.push(e),
    loadTrack:async track=>{deck.load(engine.ctx.createBuffer(1,48000*8,48000));current=track;return true;}});
  ui.store.set(0,0,{trackId:scratch.id,cueIndex:0,keyLock:!deck.keyLocked,repeat:true});
  ui.refresh();
  assert.equal(await ui.load(0,0),false);
  assert.equal(current.id,scratch.id);
  assert.match($('#scratch-status').textContent,/audio loaded, but setup was incomplete/);
  assert.equal(errors.length,1);
  assert.deepEqual(ui.session.restore(0),{trackId:original.id,position:.75});
  assert.equal(ui.onDeckEnded(0),false,'Failed setup does not arm repeat');
  assert.equal(await ui.restore(0),true);
  assert.equal(current.id,original.id);
  assert.ok(Math.abs(deck.position()-.75)<.001);
  ui.destroy();
});
