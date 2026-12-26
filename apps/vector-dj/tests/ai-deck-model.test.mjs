import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,webcrypto} from 'node:crypto';
import {installModel,installedModel,DECK_MODEL,validateStereo} from '../public/ai-stems-onnx.js';

const payload=new Uint8Array([1,2,3,4,5]);
const model={url:'https://example.test/m.onnx',bytes:5,sha256:createHash('sha256').update(payload).digest('hex')};
function storage(){const map=new Map();return {map,open:async()=>({match:async key=>map.get(key)?.clone(),put:async(key,value)=>{map.set(key,value);}})};}
const serve=bytes=>async()=>new Response(bytes);
test('A verified download is installed and read back',async()=>{
  const store=storage();assert.equal(await installedModel(model,store),null);
  await installModel({model,storage:store,fetchImpl:serve(payload),digest:webcrypto.subtle});
  assert.deepEqual(new Uint8Array(await installedModel(model,store)),payload);
});
test('Wrong content, short or oversized downloads are not installed',async()=>{
  for(const [bytes,reason] of [[[9,9,9,9,9],/SHA-256/],[[1,2],/incomplete/],[[1,2,3,4,5,6],/size/]]){
    const store=storage();await assert.rejects(installModel({model,storage:store,fetchImpl:serve(new Uint8Array(bytes)),digest:webcrypto.subtle}),reason);assert.equal(store.map.size,0);
  }
});
test('Pinned model is well formed and the deck length limit is opt-in',()=>{
  assert.match(DECK_MODEL.sha256,/^[0-9a-f]{64}$/);
  const long=new Float32Array(44100*121);assert.throws(()=>validateStereo(long,long),/120 seconds/);assert.equal(validateStereo(long,long,480),long.length);
});
