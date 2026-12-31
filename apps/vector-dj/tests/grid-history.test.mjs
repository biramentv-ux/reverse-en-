import test from 'node:test';
import assert from 'node:assert/strict';
import {GridHistory} from '../public/beatgrid.js';
test('grid undo walks back through BPM and anchor edits',()=>{
  const history=new GridHistory(),track={id:'a',bpm:64,gridAnchor:.5,estimated:true};
  history.observe(track);assert.equal(history.undo(track),false);
  Object.assign(track,{bpm:128,estimated:false});history.observe(track);
  track.gridAnchor=.75;
  assert.equal(history.undo(track),true);assert.equal(track.gridAnchor,.5);assert.equal(track.bpm,128);
  assert.equal(history.undo(track),true);assert.equal(track.bpm,64);assert.equal(track.estimated,true);
  assert.equal(history.depth(track),0);
});
test('grid undo keeps tracks apart and limits its depth',()=>{
  const history=new GridHistory(2),a={id:'a',bpm:100},b={id:'b',bpm:90};
  history.observe(a);history.observe(b);
  for(const bpm of [101,102,103]){a.bpm=bpm;history.observe(a);}
  assert.equal(history.depth(a),2);assert.equal(history.depth(b),0);
});
