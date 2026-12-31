import test from 'node:test';
import assert from 'node:assert/strict';
import {audioFiles,droppedFiles,sortTracks,nextSort} from '../public/library-tools.js';
import {crossfade} from '../public/dsp.js';

test('dropped folders are walked and only audio is kept',async()=>{
  assert.deepEqual(audioFiles([{name:'a.FLAC'},{name:'cover.jpg'}]).map(f=>f.name),['a.FLAC']);
  const file=name=>({isFile:true,file:done=>done({name})});
  let batches=[[file('one.mp3'),file('notes.txt')],[file('two.wav')],[]];
  const folder={isFile:false,createReader:()=>({readEntries:done=>done(batches.shift())})};
  const out=await droppedFiles({items:[{webkitGetAsEntry:()=>folder}]});
  assert.deepEqual(out.map(f=>f.name),['one.mp3','two.wav']);
});
test('columns sort both ways and then return to the default order',()=>{
  const list=[{title:'b',rating:1},{title:'a',rating:5}];
  assert.equal(sortTracks([...list],'title')[0].title,'a');
  assert.equal(sortTracks([...list],'-rating')[0].rating,5);
  assert.equal(nextSort('default','bpm'),'bpm');
  assert.equal(nextSort('bpm','bpm'),'-bpm');
  assert.equal(nextSort('-bpm','bpm'),'default');
});
test('crossfader curves keep both ends and differ in the middle',()=>{
  assert.deepEqual(crossfade(.5,'linear'),[.5,.5]);
  assert.deepEqual(crossfade(.5,'cut'),[1,1]);
  assert.deepEqual(crossfade(0,'cut'),[1,0]);
  assert.ok(Math.abs(crossfade(.5)[0]-Math.SQRT1_2)<1e-9);
});

test('channel fader curves keep the ends and differ in the middle',async()=>{
  const {faderGain,FADER_CURVES}=await import('../public/dsp.js');
  for(const curve of FADER_CURVES){assert.equal(faderGain(0,curve),0);assert.equal(faderGain(1,curve),1);}
  assert.equal(faderGain(.5),.5);assert.equal(faderGain(.5,'smooth'),.25);assert.ok(faderGain(.25,'sharp')===.5);
});
