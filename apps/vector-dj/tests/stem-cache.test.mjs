import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {stemKey,saveStems,loadStems} from '../public/ai-stems-onnx.js';

function storage(){const map=new Map();return {map,open:async()=>({
  match:async k=>map.get(k)?.clone(),put:async(k,v)=>{map.set(k,v);},delete:async k=>map.delete(k),keys:async()=>[...map.keys()]})};}
const stems=()=>Object.fromEntries(['vocals','drums','bass','other'].map((role,r)=>[role,[new Float32Array([0,.25*(r+1),-1.5]),new Float32Array([.5,-.5,0])]]));
const buffer=values=>({sampleRate:48000,length:values.length,numberOfChannels:1,getChannelData:()=>Float32Array.from(values)});

test('Cached stems round-trip in order, including peaks above 1',async()=>{
  const store=storage(),input=stems();await saveStems('https://k/1',input,{storage:store});
  const output=await loadStems('https://k/1',{storage:store});
  for(const role of Object.keys(input))for(const side of [0,1])input[role][side].forEach((v,i)=>assert.ok(Math.abs(output[role][side][i]-v)<1e-4));
  assert.equal(await loadStems('https://k/missing',{storage:store}),null);
});
test('The cache keeps only the newest entries',async()=>{
  const store=storage();for(const n of [1,2,3])await saveStems('https://k/'+n,stems(),{storage:store,limit:2});
  assert.deepEqual([...store.map.keys()],['https://k/2','https://k/3']);
});
test('The key follows the audio content',async()=>{
  const key=v=>stemKey(buffer(v),{digest:webcrypto.subtle});
  assert.equal(await key([1,2]),await key([1,2]));assert.notEqual(await key([1,2]),await key([1,3]));
});
