import test from 'node:test';
import assert from 'node:assert/strict';
import {AudioEngine} from '../public/engine.js';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {domFixture} from './helpers/dom.mjs';
import {memoryMarks,recallMemory,renderMemory,writeMemory,deleteMemory} from '../public/memory-cues.js';
import {exportRekordboxXml,parseRekordboxXml} from '../public/rekordbox-xml.js';
import {DOMParser} from '@xmldom/xmldom';

test('Concurrent memory edits on two decks cannot delete a shifted row while saving',async t=>{
  const {document}=await domFixture(t,'<div id="a"></div><div id="b"></div>');
  const track={duration:10,rekordbox:{marks:[{Num:'-1',Type:'0',Start:'1',Name:'First'},{Num:'-1',Type:'0',Start:'2',Name:'Second'}]}};
  const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);engine.decks.forEach(d=>d.load(ctx.createBuffer(1,480000,48000)));
  let release;const saving=new Promise(resolve=>{release=resolve;});let error='';
  const a=document.querySelector('#a'),b=document.querySelector('#b');renderMemory(a,track,engine.decks[0],()=>{},()=>saving,e=>{error=e.message;});renderMemory(b,track,engine.decks[1],()=>{},()=>saving,e=>{error=e.message;});
  const first=a.querySelector('.memory-row button:last-child'),stale=b.querySelector('.memory-row button:last-child');
  const pending=first.onclick();await stale.onclick();assert.match(error,/still saving/);assert.deepEqual(track.rekordbox.marks.map(m=>m.Name),['Second']);release();await pending;
});

test('Authoring preserves source attributes, enforces ten marks, and exports edited cues and loops',()=>{
  const track={id:'local',location:'file://localhost/C:/Music/test.wav',title:'Test',duration:10,bpm:120,cues:[],rekordbox:{marks:[{Num:'0',Type:'0',Start:'1',Name:'Hot'},{Num:'-1',Type:'4',Start:'2',End:'4',Red:'255'}]}};
  writeMemory(track,{index:1,start:3,name:'Updated'});assert.equal(track.rekordbox.marks[1].End,undefined);assert.equal(track.rekordbox.marks[1].Red,'255');
  writeMemory(track,{start:5,end:7,name:'Loop'});
  for(let i=0;i<8;i++)writeMemory(track,{start:i/10});
  const before=JSON.stringify(track);assert.throws(()=>writeMemory(track,{start:9}),/10 memory/);assert.equal(JSON.stringify(track),before);
  assert.throws(()=>writeMemory(track,{index:0,start:1}),/no longer/);assert.throws(()=>deleteMemory(track,0),/no longer/);assert.throws(()=>writeMemory(track,{index:1,start:8,end:7}),/outside/);
  deleteMemory(track,3);assert.equal(track.rekordbox.marks[0].Name,'Hot');
  const restored=parseRekordboxXml(exportRekordboxXml([track]),DOMParser).tracks[0];
  assert.ok(restored.rekordbox.marks.some(m=>m.Name==='Updated'&&m.Start==='3'&&m.Type==='0'&&m.Red==='255'));
  assert.ok(restored.rekordbox.marks.some(m=>m.Name==='Loop'&&m.Start==='5'&&m.End==='7'));
});

test('Memory editor saves a live loop, edits it to a cue, reports invalid input and removes it',async t=>{
  const {document}=await domFixture(t,'<div id="memory"></div>');
  const track={duration:10},ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const deck=engine.decks[0];deck.load(ctx.createBuffer(2,480000,48000));deck.loop={start:2,end:4};
  const root=document.querySelector('#memory');let changes=0,error='';
  const render=()=>renderMemory(root,track,deck,()=>{},async()=>{changes++;render();},e=>{error=e.message;});render();
  await root.querySelector('button').onclick();assert.equal(changes,1);assert.equal(memoryMarks(track)[0].end,4);
  let row=root.querySelector('.memory-row');row.querySelector('[aria-label="Memory name"]').value='Intro';row.querySelector('[aria-label="Memory start seconds"]').value='3';row.querySelector('[aria-label="Memory loop end seconds"]').value='';await row.querySelectorAll('button')[1].onclick();
  assert.equal(memoryMarks(track)[0].name,'Intro');assert.equal(memoryMarks(track)[0].end,null);
  row=root.querySelector('.memory-row');row.querySelector('[aria-label="Memory start seconds"]').value='';await row.querySelectorAll('button')[1].onclick();assert.match(error,/Enter/);assert.equal(changes,2);
  await row.querySelectorAll('button')[2].onclick();assert.equal(memoryMarks(track).length,0);assert.equal(changes,3);
});

test('Memory recall pauses actual transport, replaces the old loop and resumes the saved region',()=>{
  const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);
  const deck=engine.decks[0];deck.load(ctx.createBuffer(2,480000,48000));deck.play();ctx.currentTime=1;
  recallMemory(deck,{start:2,end:4});assert.equal(deck.playing,false);assert.equal(deck.position(),2);assert.deepEqual(deck.loop,{start:2,end:4});
  deck.play();ctx.currentTime=4;assert.equal(deck.position(),3);
  recallMemory(deck,{start:6,end:null});assert.equal(deck.playing,false);assert.equal(deck.position(),6);assert.equal(deck.loop,null);
  deck.play();assert.throws(()=>recallMemory(deck,{start:8,end:11}),/outside/);assert.equal(deck.playing,true);
});

test('Reloop recalls beat and memory regions, survives OFF, and clears on track replacement',()=>{
  const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const deck=engine.decks[0];deck.load(ctx.createBuffer(1,480000,48000));
  deck.seek(1);assert.equal(deck.setLoop(4,120),true);deck.setLoop(0,120);deck.seek(7);assert.equal(deck.reloop(),true);assert.deepEqual(deck.loop,{start:1,end:3});assert.equal(deck.position(),1);
  recallMemory(deck,{start:4,end:5.5});deck.setLoop(0,120);deck.seek(8);assert.equal(deck.reloop(),true);assert.deepEqual(deck.loop,{start:4,end:5.5});assert.equal(deck.position(),4);
  deck.load(ctx.createBuffer(1,480000,48000));assert.equal(deck.reloop(),false);assert.equal(deck.loop,null);
});

test('Imported memory UI orders valid points, excludes hot cues and invalid loops, and treats names as text',async t=>{
  const {document}=await domFixture(t,'<div id="memory"></div>');
  const marks=[{Type:'4',Num:'-1',Start:'4',End:'6',Name:'<img onerror=alert(1)>'},{Type:'0',Num:'-1',Start:'1,5'}, {Type:'0',Num:'0',Start:'2'}, {Type:'4',Num:'-1',Start:'8',End:'7'}, {Type:'0',Num:'-1',Start:''}];
  const track={duration:10,rekordbox:{marks}},before=JSON.stringify(track);
  assert.deepEqual(memoryMarks(track).map(m=>m.start),[1.5,4]);
  const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const deck=engine.decks[0];deck.load(ctx.createBuffer(2,480000,48000));
  const root=document.querySelector('#memory');let recalled=0;renderMemory(root,track,deck,()=>recalled++);
  assert.equal(root.querySelectorAll('.memory-row').length,2);assert.equal(root.querySelector('img'),null);
  root.querySelectorAll('.memory-row button')[3].click();assert.equal(recalled,1);assert.equal(deck.position(),4);assert.deepEqual(deck.loop,{start:4,end:6});assert.equal(JSON.stringify(track),before);
});

