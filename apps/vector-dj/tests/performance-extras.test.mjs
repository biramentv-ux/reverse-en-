import test from 'node:test';
import assert from 'node:assert/strict';
import {HistoryLog,PrepareList,captureRegion} from '../public/performance-extras.js';
import {validateRemixSet,defaultRemixSet} from '../public/remix-grid.js';
const storage=()=>{const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};};
test('History is grouped by date, survives reload and ignores resume',()=>{
  const store=storage();let now=new Date(2026,11,27,21,5);
  const log=new HistoryLog(store,()=>now);
  const instance={};
  assert.equal(log.add({id:'a',title:'One',artist:'X'},instance),true);
  assert.equal(log.add({id:'a',title:'One'},instance),false);
  now=new Date(2026,11,28,1,0);log.add({id:'b',title:'Two'},{});
  const again=new HistoryLog(store);
  assert.deepEqual(again.dates(),['2026-12-28','2026-12-27']);
  assert.equal(again.text('2026-12-27'),'1. 21:05 X - One');
});
test('Preparation list toggles and persists',()=>{
  const store=storage(),list=new PrepareList(store);
  assert.equal(list.toggle('a'),true);assert.equal(new PrepareList(store).has('a'),true);
  assert.equal(list.toggle('a'),false);
});
test('Capture takes the loop or four beats',()=>{
  assert.deepEqual(captureRegion({position:2,bpm:120,duration:60}),{start:2,duration:2});
  assert.deepEqual(captureRegion({loop:{start:4,end:5},position:2,duration:60}),{start:4,duration:1});
  assert.equal(captureRegion({position:60,bpm:120,duration:60}),null);
});
test('Old 16-cell Remix Sets load into four pages',()=>{
  const old=defaultRemixSet();for(const slot of old.slots){slot.cells=Array(16).fill(null);delete slot.filter;}
  const next=validateRemixSet(old);
  assert.equal(next.slots[0].cells.length,64);assert.equal(next.slots[0].filter,0);
});
