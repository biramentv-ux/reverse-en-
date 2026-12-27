import test from 'node:test';
import assert from 'node:assert/strict';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {AudioEngine} from '../public/engine.js';
import {SmartPlaylistStore,validateSmartRule,validateSmartCollection,
  matchSmartPlaylist,smartPlaylistTracks} from '../public/smart-playlists.js';
import {RemixGrid,remixRegion,validateRemixSet,quantizedRemixTime,defaultRemixSet} from '../public/remix-grid.js';
import {FluxReverseController,reverseSlice,fluxReturnPosition} from '../public/flux-reverse.js';
import {EQ_MODELS,FILTER_MODELS,applyMixerModel,validateMixerModels,DEFAULT_MIXER_MODELS} from '../public/mixer-models.js';
import {MasterMaximizer} from '../public/master-maximizer.js';

function engine(){
  const e=new AudioEngine();e.buildGraph(new SchedulingContext());return e;
}
test('Smart Playlists AND/OR support validated BPM, genre, rating and linked audio',()=>{
  const tracks=[
    {title:'A',genre:'Techno',bpm:128,rating:4,seed:1,favorite:true},
    {title:'B',genre:'House',bpm:124,rating:5,blob:{size:1}},
    {title:'C',genre:'Techno',bpm:110,rating:1}
  ];
  const smart={id:'techno_fast',name:'Techno 120+',match:'all',rules:[
    {field:'genre',op:'contains',value:'Techno'},
    {field:'bpm',op:'gte',value:'120'},
    {field:'hasAudio',op:'isTrue',value:''}
  ]};
  assert.deepEqual(smartPlaylistTracks(tracks,smart).map(x=>x.title),['A']);
  const or={...smart,match:'any',rules:[{field:'bpm',op:'gte',value:'126'},
    {field:'rating',op:'gte',value:'5'}]};
  assert.deepEqual(smartPlaylistTracks(tracks,or).map(x=>x.title),['A','B']);
  assert.ok(matchSmartPlaylist(tracks[0],smart));
  assert.throws(()=>validateSmartRule({field:'bpm',op:'contains',value:'120'}),/not valid/);
  assert.throws(()=>validateSmartRule({field:'rating',op:'between',value:'5:2'}),/Invalid numeric/);
  assert.throws(()=>validateSmartCollection({version:1,playlists:[smart,smart]}),/Duplicate/);
  assert.throws(()=>validateSmartRule({field:'title',op:'equals',value:'A\nB'}),/printable/);
  const imported={title:'Import',rekordbox:{attributes:{Tonality:'8A'}}};
  const keyRule={id:'rekordbox_key',name:'Am',match:'all',
    rules:[{field:'musicalKey',op:'equals',value:'8a'}]};
  assert.ok(matchSmartPlaylist(imported,keyRule),
    'Smart key rules must resolve Rekordbox Tonality like the main library');

});
test('Smart Playlist Store saves and imports atomically',()=>{
  const storage={raw:null,getItem(){return this.raw;},setItem(_,value){this.raw=value;}};
  const store=new SmartPlaylistStore(storage);
  const item={id:'saved_rule',name:'Night Techno',match:'all',
    rules:[{field:'genre',op:'contains',value:'Techno'}]};
  store.upsert(item);assert.equal(store.all().length,1);
  const json=store.exportJson();
  assert.equal(new SmartPlaylistStore(storage).get('saved_rule').name,'Night Techno');
  assert.throws(()=>store.importJson('{"version":1,"playlists":[{"id":"bad"}]}'),/Invalid/);
  assert.equal(store.all().length,1);
  assert.equal(store.importJson(json).length,1);
  assert.equal(store.delete('saved_rule'),true);
  assert.deepEqual(store.all(),[]);
});
test('Remix Grid has four isolated slots with 16 real sample cells and quantized launches',()=>{
  const e=engine(),r=e.remix;
  assert.equal(r.slots.length,4);
  assert.ok(r.slots.every(s=>s.cells.length===64));
  const buffer=e.ctx.createBuffer(1,48000*3,48000);
  const data=buffer.getChannelData(0);
  for(let i=0;i<data.length;i++)data[i]=i/data.length;
  const clip=r.assign(0,5,buffer,{trackId:'local',name:'Loop',start:.25,duration:.7,mode:'loop',reverse:true});
  assert.ok(Math.abs(clip.duration-.7)<.01);
  const source=r.cell(0,5).audio.getChannelData(0);
  assert.ok(source[0]>source[source.length-1]);
  r.setDeck(1);
  assert.equal(r.slots[0].output.connections[0][0],r.slots[0].filter);
  assert.equal(r.slots[0].filter.connections[0][0],e.decks[1].level);
  assert.equal(r.slots[0].filter.connections[1][0],e.decks[1].cueSend);
  assert.equal(quantizedRemixTime(1.03,120,0,1),1.5);
  assert.throws(()=>r.setQuantize(.33),/Invalid Remix/);
  assert.throws(()=>remixRegion(buffer,2.99,1),/shorter/);
  assert.throws(()=>r.assign(0,64,buffer),/Invalid Remix cell/);
  const at=r.trigger(0,5,{owner:'pointer:7',bpm:120}).at;
  assert.equal(at,.5);
  assert.equal(r.slots[0].active.source.loop,true);
  const uninterrupted=r.slots[0].active;
  r.assign(0,6,buffer,{trackId:'another',name:'Prepared',duration:.5});
  assert.equal(r.slots[0].active,uninterrupted,
    'Loading another sample cell must not interrupt a live Remix loop');
  assert.equal(r.stop(0),true);
  assert.equal(r.slots[0].active,null);
  assert.equal(r.snapshot().slots[0].cells[5].name,'Loop');
  assert.equal(validateRemixSet(r.snapshot()).slots.length,4);
  assert.equal(defaultRemixSet().slots[0].cells.length,64);
  assert.throws(()=>validateRemixSet({...defaultRemixSet(),deck:7}),/Invalid VECTOR/);
});
test('Remix Gate release only affects matching owner and cancels scheduled clips',()=>{
  const e=engine(),r=e.remix,b=e.ctx.createBuffer(1,48000,48000);
  r.assign(2,3,b,{mode:'gate',start:0,duration:.5});
  const voice=r.trigger(2,3,{owner:'pointer:5'});
  assert.equal(r.release(2,'pointer:6'),false);
  assert.equal(r.release(2,'pointer:5'),true);
  assert.equal(r.slots[2].active,null);
  assert.ok(voice.source.stopped<voice.at);
});
test('Original EQ model selection changes real filter topology and fourth Xone band',()=>{
  const e=engine(),deck=e.decks[1];
  assert.equal(Object.keys(EQ_MODELS).length,6);
  assert.equal(Object.keys(FILTER_MODELS).length,3);
  assert.equal(deck.mid.connections[0][0],deck.midHigh);
  assert.equal(deck.filter.connections[0][0],deck.modeFilter1);
  const profile=applyMixerModel(deck,{eq:'Xone',filter:'Ladder',
    positions:[0,-.65,0,0],midHigh:[0,5,0,0]},1);
  assert.equal(profile.eq,'Xone');
  assert.equal(deck.midHigh.gain.value,5);
  assert.equal(deck.modeFilter1.type,'lowpass');
  assert.equal(deck.modeFilter2.type,'lowpass');
  applyMixerModel(deck,{eq:'Classic',filter:'Xone',
    positions:[0,0,0,0],midHigh:[0,0,0,0]},1);
  assert.equal(deck.midHigh.gain.value,0);
  assert.equal(deck.modeFilter1.type,'allpass');
  assert.equal(deck.modeFilter2.type,'allpass');
  assert.throws(()=>validateMixerModels({...DEFAULT_MIXER_MODELS,eq:'NI_SECRET'}),/Invalid mixer/);
});
test('Master Maximizer drives existing main and record limiter without bypassing cue bus',()=>{
  const e=engine();
  assert.ok(e.maximizer instanceof MasterMaximizer);
  assert.equal(e.maximizer.state.enabled,false);
  e.setMaster(.6);assert.equal(e.master.gain.value,.6);
  e.maximizer.configure({enabled:true,boost:6,ceiling:-.6,character:'punch'});
  assert.ok(e.master.gain.value>1);
  assert.equal(e.limiter.threshold.value,-.6);
  assert.equal(e.limiter.release.value,.09);
  assert.equal(e.master.connections[0][0],e.limiter);
  assert.equal(e.limiter.connections[0][0],e.meter);
  assert.throws(()=>e.maximizer.configure({boost:99}),/Invalid master/);
  e.maximizer.configure({enabled:false});
  assert.equal(e.master.gain.value,.6);
  assert.equal(e.limiter.threshold.value,-3);
});
test('Flux cue returns to virtual playhead; reverse produces actual reversed PCM',()=>{
  const e=engine(),deck=e.decks[0];
  const b=e.ctx.createBuffer(1,48000*6,48000);
  const d=b.getChannelData(0);
  for(let i=0;i<d.length;i++)d[i]=i/d.length;
  deck.load(b);deck.play();
  e.ctx.currentTime=1;
  const flux=new FluxReverseController(()=>deck);
  assert.equal(flux.beginCue(.2,'pointer:0'),false);
  flux.enable(true);assert.equal(flux.beginCue(.2,'pointer:0'),true);
  assert.ok(Math.abs(deck.position()-.2)<.03);
  e.ctx.currentTime=1.5;
  assert.equal(flux.release('pointer:1'),false);
  assert.equal(flux.release('pointer:0'),true);
  assert.ok(Math.abs(deck.position()-1.5)<.05);
  assert.equal(fluxReturnPosition(1,.5,1,6),1.5);
  const slice=reverseSlice(e.ctx,b,2,.5);
  assert.ok(slice.getChannelData(0)[0]>slice.getChannelData(0)[slice.length-1]);
  assert.equal(flux.beginReverse('keyboard'),true);
  e.ctx.currentTime=1.6;
  assert.equal(flux.release('keyboard'),true);
  assert.equal(deck.sourceGain.gain.value,1);
  flux.enable(false);flux.reset();
});


test('Flux restores the virtual timeline after temporary cue ends naturally',()=>{
  const e=engine(),deck=e.decks[0],b=e.ctx.createBuffer(1,48000*6,48000);
  deck.load(b);deck.play();
  e.ctx.currentTime=1;
  const flux=new FluxReverseController(()=>deck);
  flux.enable(true);
  assert.equal(flux.beginCue(5.95,'keyboard'),true);
  e.ctx.currentTime=1.2;
  const ended=deck.source;
  ended.onended();
  assert.equal(deck.playing,false);
  assert.equal(deck.endedSource,ended);
  e.ctx.currentTime=1.3;
  assert.equal(flux.release('keyboard'),true);
  assert.equal(deck.playing,true,'Flux must resume forward audio at its virtual position');
  assert.ok(Math.abs(deck.position()-1.3)<.02);
});
test('Flux does not restart a deck intentionally paused by its operator',()=>{
  const e=engine(),deck=e.decks[0],b=e.ctx.createBuffer(1,48000*6,48000);
  deck.load(b);deck.play();e.ctx.currentTime=.5;
  const flux=new FluxReverseController(()=>deck);flux.enable(true);
  assert.equal(flux.beginCue(5.9),true);
  deck.pause();
  assert.equal(flux.release(),true);
  assert.equal(deck.playing,false,'Manual pause must remain respected');
});

test('Reverse without Flux resumes at audible backward position after forward source ends',()=>{
  const e=engine(),deck=e.decks[0],audio=e.ctx.createBuffer(1,48000*10,48000);
  deck.load(audio);deck.play();e.ctx.currentTime=9;
  const reverse=new FluxReverseController(()=>deck);
  assert.equal(reverse.beginReverse('pointer:9'),true);
  const endedForward=deck.source;
  e.ctx.currentTime=10.1;
  endedForward.onended();
  assert.equal(deck.endedSource,endedForward);
  assert.equal(deck.playing,false);
  assert.equal(reverse.release('pointer:9'),true);
  assert.equal(deck.playing,true,'Audible reverse should not silence when forward source ended');
  assert.ok(Math.abs(deck.position()-7.9)<.03);
});
test('Explicit manual pause during Reverse is respected even when reverse is released',()=>{
  const e=engine(),deck=e.decks[0],audio=e.ctx.createBuffer(1,48000*10,48000);
  deck.load(audio);deck.play();e.ctx.currentTime=9;
  const reverse=new FluxReverseController(()=>deck);
  assert.equal(reverse.beginReverse(),true);
  deck.pause();e.ctx.currentTime=9.5;
  assert.equal(reverse.release(),true);
  assert.equal(deck.playing,false);
});

test('Smart numeric playlists reject missing bounds and do not treat absent tags as zero',()=>{
  const tracks=[
    {title:'zero',rating:0},{title:'zero string',rating:'0'},
    {title:'one',rating:1},{title:'blank',rating:' '},{title:'missing'},
    {title:'null',rating:null},{title:'boolean',rating:false},{title:'array',rating:[]},
    {title:'invalid',rating:'unknown'}
  ];
  const playlist={id:'rating_zero',name:'Unrated',match:'all',
    rules:[{field:'rating',op:'equals',value:'0'}]};
  assert.deepEqual(smartPlaylistTracks(tracks,playlist).map(t=>t.title),['zero','zero string']);
  assert.deepEqual(smartPlaylistTracks(tracks,{...playlist,rules:[{field:'rating',op:'between',value:' 0 : 1 '}]}).map(t=>t.title),
    ['zero','zero string','one']);
  for(const value of [':5',' : 5','0:','0:   ',':'])
    assert.throws(()=>validateSmartRule({field:'rating',op:'between',value}),/Invalid numeric/);
});
