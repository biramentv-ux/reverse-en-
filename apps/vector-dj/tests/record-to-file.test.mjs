import test from 'node:test';
import assert from 'node:assert/strict';
import {StreamingRecorderSink} from '../public/record-to-file.js';

function output(){
  const parts=[];let closed=false,aborted=false;
  return {
    get parts(){return parts;},
    get closed(){return closed;},
    get aborted(){return aborted;},
    async write(bytes){parts.push(new Uint8Array(bytes));},
    async close(){closed=true;},
    async abort(){aborted=true;}
  };
}
test('Hour-scale chunked media writing preserves ordered bytes and closes the output once',async()=>{
  const sink=output(),writer=new StreamingRecorderSink(sink);
  const expected=new Uint8Array(64*1024);
  for(let i=0;i<expected.length;i++)expected[i]=i%251;
  for(let n=0;n<100;n++)writer.append(new Blob([expected]));
  const summary=await writer.finish();
  assert.equal(summary.chunks,100);
  assert.equal(summary.bytes,expected.length*100);
  assert.equal(sink.parts.length,100);
  assert.deepEqual(sink.parts[0],expected);
  assert.deepEqual(sink.parts[99],expected);
  assert.equal(sink.closed,true);
  assert.equal(sink.aborted,false);
  assert.throws(()=>writer.append(new Blob([expected])),/closed/);
});
test('File output backpressure is bounded and a full queue is rejected before allocation',async()=>{
  let release;const hold=new Promise(resolve=>{release=resolve;});
  const writable={async write(){await hold;},async close(){},async abort(){}};
  const writer=new StreamingRecorderSink(writable,{maxPendingBytes:8});
  writer.append(new Blob([new Uint8Array(6)]));
  assert.throws(()=>writer.append(new Blob([new Uint8Array(6)])),/memory limit/);
  release();
  await assert.rejects(writer.finish(),/memory limit/);
});
test('File output errors surface on finish and an aborted file is not treated as a valid recording',async()=>{
  const sink={async write(){throw Error('disk full');},async close(){},async abort(){this.aborted=true;}};
  const writer=new StreamingRecorderSink(sink);
  writer.append(new Blob([new Uint8Array([1,2])]));
  await assert.rejects(writer.finish(),/disk full/);
  await writer.abort();
  assert.equal(sink.aborted,true);
  const empty=new StreamingRecorderSink(output());
  await assert.rejects(empty.finish(),/No audio chunks/);
});
