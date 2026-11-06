import test from 'node:test';
import assert from 'node:assert/strict';
import {trackGrid,quantizeTrackPosition,beatLoopForTrack,waveformGridLines,waveformGridWindow,sourceGridSettings} from '../public/beatgrid.js';
import {AudioEngine} from '../public/engine.js';
import {SchedulingContext} from './helpers/audio-context.mjs';
test('Variable XML grids select the local tempo and quantize near a tempo boundary',()=>{
  const track={bpm:120,gridAnchor:0,rekordbox:{tempos:[{Inizio:'0',Bpm:'120',Metro:'4/4'},{Inizio:'3.2',Bpm:'150',Metro:'4/4'}]}};
  assert.deepEqual(trackGrid(track,3.3),{bpm:150,anchor:3.2,dynamic:true});
  assert.equal(quantizeTrackPosition(track,3.13,10),3.2);assert.equal(quantizeTrackPosition(track,3.61,10),3.6);
  track.gridOverride=true;assert.equal(trackGrid(track,4).dynamic,false);delete track.gridOverride;
  track.rekordbox.tempos[1].Metro='3/4';assert.equal(trackGrid(track,4).dynamic,false);assert.equal(quantizeTrackPosition(track,3.61,10),3.5);
});
test('Tempo markers at or beyond the known track end are not applied',()=>{
  const track={duration:10,bpm:120,gridAnchor:.25,rekordbox:{tempos:[{Inizio:'0',Bpm:'120',Metro:'4/4'},{Inizio:'10',Bpm:'150',Metro:'4/4'}]}};
  assert.deepEqual(trackGrid(track,9),{bpm:120,anchor:.25,dynamic:false});track.rekordbox.tempos[1].Inizio='11';assert.equal(trackGrid(track,9).dynamic,false);
  track.rekordbox.tempos[1].Inizio='9.99';assert.equal(trackGrid(track,9.995).dynamic,true);
});
test('Restore original XML grid requires supported source data and preserves it on failure',()=>{
  const track={duration:10,bpm:130,gridAnchor:2,gridOverride:true,rekordbox:{attributes:{AverageBpm:'120'},tempos:[{Inizio:'1',Bpm:'120',Metro:'4/4'},{Inizio:'5',Bpm:'125',Metro:'4/4'}]}};
  assert.deepEqual(sourceGridSettings(track),{bpm:120,gridAnchor:0,gridOverride:false});
  track.rekordbox.tempos[1].Metro='3/4';const before=JSON.stringify(track);assert.throws(()=>sourceGridSettings(track),/unsupported/);assert.equal(JSON.stringify(track),before);
  track.rekordbox.tempos.pop();assert.deepEqual(sourceGridSettings(track),{bpm:120,gridAnchor:1,gridOverride:false});
});
test('Waveform beat lines change spacing at the exact tempo marker and obey bounds',()=>{
  const track={bpm:120,rekordbox:{tempos:[{Inizio:'0',Bpm:'120',Metro:'4/4'},{Inizio:'1.2',Bpm:'150',Metro:'4/4'}]}};
  const lines=waveformGridLines(track,2);assert.deepEqual(lines.map(v=>Number(v.time.toFixed(2))),[0,.5,1,1.2,1.6,2]);
  assert.equal(lines[3].major,true);assert.equal(waveformGridLines(track,2,3).length,3);
  track.gridOverride=true;assert.deepEqual(waveformGridLines(track,2).map(v=>v.time),[0,.5,1,1.5,2]);
});
test('XML beat numbers determine bar markers for each dynamic and fixed grid segment',()=>{
  const track={bpm:120,rekordbox:{tempos:[{Inizio:'0',Bpm:'120',Metro:'4/4',Battito:'3'},{Inizio:'1.2',Bpm:'150',Metro:'4/4',Battito:'2'}]}};
  const lines=waveformGridLines(track,3);assert.equal(lines.find(l=>l.time===0).major,false);assert.equal(lines.find(l=>l.time===1).major,true);assert.equal(lines.find(l=>l.time===1.2).major,false);assert.equal(lines.find(l=>Math.abs(l.time-2.4)<1e-9).major,true);
  track.rekordbox.tempos.pop();const fixed=waveformGridLines(track,2);assert.equal(fixed[0].major,false);assert.equal(fixed.find(l=>l.time===1).major,true);track.gridOverride=true;assert.equal(waveformGridLines(track,2)[0].major,true);
});
test('Long waveforms retain beat lines through the end rather than truncating at the first 5000',()=>{
  const lines=waveformGridLines({bpm:120},3600);assert.ok(lines.length<=5000);assert.ok(lines.at(-1).time>3598);assert.equal(lines[0].time,0);
  assert.deepEqual(waveformGridLines({bpm:120},3600,0),[]);
});
test('Beat loops follow local tempo across a marker and reject incomplete loops at EOF',()=>{
  const track={bpm:120,rekordbox:{tempos:[{Inizio:'0',Bpm:'120',Metro:'4/4'},{Inizio:'3.2',Bpm:'150',Metro:'4/4'}]}};
  const local=beatLoopForTrack(track,3.61,2,10);assert.ok(Math.abs(local.start-3.6)<1e-9);assert.ok(Math.abs(local.end-4.4)<1e-9);
  const crossing=beatLoopForTrack(track,3.01,2,10);assert.ok(Math.abs(crossing.start-3)<1e-9);assert.ok(Math.abs(crossing.end-3.6)<1e-9);assert.equal(beatLoopForTrack(track,9.9,2,10),null);
  track.gridOverride=true;assert.deepEqual(beatLoopForTrack(track,3.61,2,10),{start:3.5,end:4.5});
});
test('Multi-segment loops count marker beats, handle aligned markers and keep transport looping',()=>{
  const track={duration:10,bpm:120,rekordbox:{tempos:[{Inizio:'0',Bpm:'120',Metro:'4/4'},{Inizio:'1',Bpm:'150',Metro:'4/4'},{Inizio:'1.6',Bpm:'100',Metro:'4/4'}]}};
  const region=beatLoopForTrack(track,.51,4,10);assert.ok(Math.abs(region.start-.5)<1e-9);assert.ok(Math.abs(region.end-2.2)<1e-9);
  const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const deck=engine.decks[0];deck.load(ctx.createBuffer(1,480000,48000));deck.seek(.51);assert.equal(deck.setLoopRegion(region),true);deck.play();assert.deepEqual(deck.loop,region);assert.equal(deck.source.loop,true);assert.equal(deck.source.loopStart,region.start);assert.equal(deck.source.loopEnd,region.end);
});
test('Fractional and long loops use the current beatgrid and respect the track end',()=>{
 const fixed={bpm:120},variable={duration:10,bpm:120,rekordbox:{tempos:[{Inizio:'0',Bpm:'120',Metro:'4/4'},{Inizio:'3.2',Bpm:'150',Metro:'4/4'}]}};
 assert.deepEqual(beatLoopForTrack(fixed,1.1,.125,10),{start:1,end:1.0625});const small=beatLoopForTrack(variable,3.61,.5,10);assert.ok(Math.abs(small.start-3.6)<1e-9);assert.ok(Math.abs(small.end-3.8)<1e-9);const transition=beatLoopForTrack(variable,3.01,.5,10);assert.ok(Math.abs(transition.end-3.1)<1e-9);assert.equal(beatLoopForTrack(fixed,1,32,10),null);assert.equal(beatLoopForTrack(variable,1,64,10),null);
});
test('Explicit Quantize controls loop start and integrates tempo across markers',()=>{
 const track={duration:10,bpm:120,rekordbox:{tempos:[{Inizio:'0',Bpm:'120',Metro:'4/4'},{Inizio:'3.2',Bpm:'150',Metro:'4/4'}]}};
 const exact=beatLoopForTrack(track,3.1,1,10,{quantize:false});assert.equal(exact.start,3.1);assert.ok(Math.abs(exact.end-3.52)<1e-9);
 const quantized=beatLoopForTrack(track,3.14,.5,10,{quantize:true});assert.equal(quantized.start,3.2);assert.ok(Math.abs(quantized.end-3.4)<1e-9);
 assert.equal(beatLoopForTrack(track,9.9,1,10,{quantize:false}),null);
});
test('One-shot sync uses local segment tempos and respects overrides',()=>{
  const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const buffer=ctx.createBuffer(1,480000,48000);
  const a=engine.decks[0],b=engine.decks[1];a.load(buffer);b.load(buffer);a.seek(4);b.seek(4);a.play();
  const master={bpm:90,rekordbox:{tempos:[{Inizio:'0',Bpm:'90',Metro:'4/4'},{Inizio:'3',Bpm:'120',Metro:'4/4'}]}};
  const follower={bpm:90,rekordbox:{tempos:[{Inizio:'0',Bpm:'90',Metro:'4/4'},{Inizio:'3',Bpm:'125',Metro:'4/4'}]}};
  const plan=engine.syncTo(1,follower,master,0);assert.ok(Math.abs(plan.rate-.96)<1e-9);
  b.pause();follower.gridOverride=true;assert.throws(()=>engine.syncTo(1,follower,master,0),/16%/);
});
test('Sync rejects crossing a tempo marker without changing a playing loop or its rate',()=>{
  const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const buffer=ctx.createBuffer(1,480000,48000),master=engine.decks[0],follower=engine.decks[1];master.load(buffer);follower.load(buffer);
  const grid={duration:10,bpm:120,rekordbox:{tempos:[{Inizio:'0',Bpm:'120',Metro:'4/4'},{Inizio:'3.2',Bpm:'150',Metro:'4/4'}]}};
  master.seek(4.25);master.play();follower.seek(3.165);follower.setLoopRegion({start:3,end:3.6});follower.play();const originalSource=follower.source,originalLoop={...follower.loop},originalRate=follower.rate;
  assert.throws(()=>engine.syncTo(1,grid,{bpm:120,gridAnchor:0},0),/Not enough audio/);assert.equal(follower.source,originalSource);assert.deepEqual(follower.loop,originalLoop);assert.equal(follower.rate,originalRate);assert.equal(follower.playing,true);
});
test('Sync chooses a valid beat in the current tempo segment when the nearest one crosses a marker',()=>{
  const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const buffer=ctx.createBuffer(1,480000,48000),master=engine.decks[0],follower=engine.decks[1];master.load(buffer);follower.load(buffer);
  const grid={duration:10,bpm:120,rekordbox:{tempos:[{Inizio:'0',Bpm:'120',Metro:'4/4'},{Inizio:'3.2',Bpm:'150',Metro:'4/4'}]}};master.seek(4.25);master.play();follower.seek(3.19);
  const plan=engine.syncTo(1,grid,{bpm:120,gridAnchor:0},0);assert.ok(plan.position<3.2);assert.ok(Math.abs(plan.position-2.775)<1e-9);assert.equal(follower.playing,true);
});

test('Detailed waveform keeps all local beats on long tracks and across tempo boundaries',()=>{
  const long={bpm:120,duration:7200};assert.ok(waveformGridLines(long,long.duration).length<14401);assert.deepEqual(waveformGridWindow(long,long.duration,3500,3502).map(x=>x.time),[3500,3500.5,3501,3501.5,3502]);
  const variable={bpm:120,duration:20,rekordbox:{tempos:[{Inizio:'0',Bpm:'120',Metro:'4/4'},{Inizio:'1.2',Bpm:'150',Metro:'4/4'}]}};assert.deepEqual(waveformGridWindow(variable,20,.75,2).map(x=>Number(x.time.toFixed(2))),[1,1.2,1.6,2]);assert.deepEqual(waveformGridWindow(variable,20,-5,-1),[]);
});
