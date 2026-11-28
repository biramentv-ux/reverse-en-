import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const source=new URL('../public/qa-clock-worklet.js',import.meta.url);
function loadProbe(){
  let klass;const reports=[];
  const sandbox={
    AudioWorkletProcessor:class{constructor(){this.port={onmessage:null,
      postMessage:report=>reports.push(report)};}},
    registerProcessor(name,type){assert.equal(name,'vector-clock-health');klass=type;},
    currentFrame:0
  };
  return readFile(source,'utf8').then(code=>{
    vm.runInNewContext(code,sandbox);
    return {sandbox,instance:new klass(),reports};
  });
}
test('Audio-thread probe reports contiguous 128-frame callbacks without discontinuities',async()=>{
  const {sandbox,instance,reports}=await loadProbe();
  const output=[[new Float32Array(128).fill(1)]];
  for(let index=0;index<400;index++){
    sandbox.currentFrame=index*128;
    assert.equal(instance.process([],output),true);
  }
  assert.equal(output[0][0].every(x=>x===0),true);
  assert.equal(instance.frames,51200);
  assert.equal(instance.discontinuities,0);
  assert.ok(reports.some(x=>x.frames>=48000));
  instance.port.onmessage({data:{type:'snapshot'}});
  assert.equal(reports.at(-1).discontinuities,0);
});
test('Audio-thread probe records a missed callback window as a discontinuity',async()=>{
  const {sandbox,instance,reports}=await loadProbe();
  const output=[[new Float32Array(128)]];
  instance.process([],output);
  sandbox.currentFrame=256;instance.process([],output);
  sandbox.currentFrame=384;instance.process([],output);
  assert.equal(instance.discontinuities,1);
  assert.equal(instance.maxUnexpectedJump,128);
  instance.port.onmessage({data:{type:'snapshot'}});
  assert.equal(reports.at(-1).discontinuities,1);
});
