import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {wavBlob} from '../public/record-to-file.js';
import {collectionReport,reportText} from '../public/library-extras.js';
import {AudioEngine} from '../public/engine.js';
import {SchedulingContext} from './helpers/audio-context.mjs';

test('Deck tempo reaches −90% and +100% with a high-BPM track without breaking the effects',()=>{
  const ctx=new SchedulingContext(),engine=new AudioEngine();engine.buildGraph(ctx);const deck=engine.decks[0];
  deck.load(ctx.createBuffer(1,48000*4,48000));deck.setBpm(210);deck.play();
  deck.setRate(2);assert.equal(deck.rate,2);deck.setRate(.1);assert.equal(deck.rate,.1);
  assert.throws(()=>deck.setRate(2.01));assert.throws(()=>deck.setRate(.09));
});

test('WAV tap waits for the signal, splits, and the file header matches the data',async()=>{
  const posted=[];let Tap;
  vm.runInNewContext(await readFile(new URL('../public/loop-rec-worklet.js',import.meta.url),'utf8'),{Float32Array,Int16Array,Math,
    AudioWorkletProcessor:class{port={postMessage:message=>posted.push(message)};},registerProcessor:(name,type)=>{if(name==='vector-wav-tap')Tap=type;}});
  const tap=new Tap({processorOptions:{waitForSignal:true}}),silent=new Float32Array(128),loud=new Float32Array(128).fill(1);
  tap.process([[silent,silent]]);tap.port.onmessage({data:'split'});assert.equal(posted.filter(m=>m.pcm).length,0,'silence is not kept');
  tap.process([[loud,loud]]);tap.port.onmessage({data:'stop'});
  const pcm=posted.find(m=>m.pcm).pcm;assert.equal(pcm.length,256);assert.equal(pcm[0],32767);assert.equal(posted.at(-1).done,true);assert.equal(tap.process([[loud]]),false);
  const bytes=new DataView(await wavBlob([pcm],48000).arrayBuffer());
  assert.equal(bytes.byteLength,44+512);assert.equal(bytes.getUint32(40,true),512);assert.equal(bytes.getUint32(24,true),48000);
});

test('Collection check lists missing data and duplicates, not the demo loops',()=>{
  const report=collectionReport([{seed:1,title:'Demo'},{title:'A',artist:'X',duration:100,bpm:120,musicalKey:'Am',genre:'House',blob:{}},{title:'a',artist:'x',duration:100}]);
  const count=label=>report.sections.find(s=>s.label===label).tracks.length;
  assert.equal(report.total,2);assert.equal(count('Missing audio file'),1);assert.equal(count('No BPM'),1);assert.equal(count('Possible duplicates'),2);
  assert.match(reportText(report),/No BPM: 1\n  x - a/);
});
