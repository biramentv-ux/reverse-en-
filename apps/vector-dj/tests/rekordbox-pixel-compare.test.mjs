import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeRgbaPng,decodePng,comparePng}
  from '../../../scripts/compare-rekordbox-pixels.mjs';
const frame=(r,g,b)=>encodeRgbaPng({width:3,height:2,rgba:new Uint8Array(
  Array.from({length:6},()=>[r,g,b,255]).flat())});
test('exact screenshot pixel identity only when supplied images exactly agree',()=>{
  const a=frame(31,80,142);
  const result=comparePng(a,a);
  assert.equal(result.exactPixelParity,true);
  assert.equal(result.changedPixels,0);
  assert.equal(result.meanAbsoluteError,0);
  assert.equal(result.psnrDb,null);
  assert.equal(decodePng(result.diffPng).width,3);
});
test('different screenshots yield measured mismatch, heatmap and non-certified status',()=>{
  const a=frame(31,80,142),b=frame(32,80,142);
  const r=comparePng(a,b);
  assert.equal(r.changedPixels,6);
  assert.equal(r.changedPercent,100);
  assert.equal(r.maxChannelError,1);
  assert.equal(r.exactPixelParity,false);
  assert.equal(decodePng(r.diffPng).rgba[0],255);
  const fuzzy=comparePng(a,b,{tolerance:2});
  assert.equal(fuzzy.changedPixels,0);
  assert.equal(fuzzy.exactPixelParity,false,
    'pixel equality cannot be claimed with any non-zero tolerance');
});
test('viewport mismatch, bad CRC and unsupported tolerance all fail closed',()=>{
  const png=frame(22,33,44);
  const smaller=encodeRgbaPng({width:2,height:2,rgba:new Uint8Array(16)});
  assert.throws(()=>comparePng(png,smaller),/Viewport dimensions differ/);
  assert.throws(()=>comparePng(png,png,{tolerance:33}),/Tolerance/);
  const corrupted=Buffer.from(png);corrupted[15]^=1;
  assert.throws(()=>decodePng(corrupted),/CRC|dimensions/);
  assert.throws(()=>decodePng(Buffer.from('not png')),/Invalid/);
});
