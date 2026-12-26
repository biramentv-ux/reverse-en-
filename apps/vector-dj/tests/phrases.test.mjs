import test from 'node:test';
import assert from 'node:assert/strict';
import {estimatePhrases} from '../public/beatgrid.js';

test('Loudness blocks become intro, build, drop and outro',()=>{
  const rate=1000,block=16000,levels=[.2,.6,1,1,.2]; // 120 BPM: 32 beats = 16 s
  const samples=Float32Array.from({length:block*levels.length},(_,i)=>levels[Math.floor(i/block)]);
  const phrases=estimatePhrases(samples,rate,120);
  assert.deepEqual(phrases.map(p=>p.name),['intro','build','drop','outro']);
  assert.deepEqual([phrases[2].start,phrases[2].end],[32,64]);assert.deepEqual(estimatePhrases(samples,rate,0),[]);
});
