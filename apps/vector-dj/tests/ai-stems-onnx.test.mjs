import test from 'node:test';
import assert from 'node:assert/strict';
import {
 AI_WINDOW,AI_STRIDE,AI_RATE,AI_MAX_SECONDS,AI_ROWS,
 validateModelFile,validateStereo,separateWithOnnx,stemBuffers
} from '../public/ai-stems-onnx.js';

const makeSession=(rowValues,events=[])=>({
 inputNames:['mix'],outputNames:['stems'],
 async run(feeds){
   assert.deepEqual(feeds.mix.dims,[1,2,AI_WINDOW]);
   events.push(feeds.mix.data[0]);
   const data=new Float32Array(4*2*AI_WINDOW);
   for(let row=0;row<4;row++){
     data.fill(rowValues[row],row*2*AI_WINDOW,(row+1)*2*AI_WINDOW);
   }
   return {stems:{data,dims:[1,4,2,AI_WINDOW]}};
 }
});
const fakeOrt={Tensor:class{constructor(type,data,dims){
  assert.equal(type,'float32');this.type=type;this.data=data.slice();this.dims=dims;
}}};
test('Real model tensor interface reconstructs four consistent stem rows across overlapping chunks',async()=>{
  const frames=AI_WINDOW+AI_STRIDE;
  const left=new Float32Array(frames).fill(.25);
  const right=new Float32Array(frames).fill(-.25);
  const events=[],progress=[];
  const result=await separateWithOnnx({
    left,right,session:makeSession([.1,.2,.3,.4],events),ort:fakeOrt,
    onProgress:p=>progress.push(p)
  });
  assert.equal(result.chunks,2);
  assert.deepEqual(AI_ROWS,['drums','bass','other','vocals']);
  assert.equal(progress.length,2);
  assert.equal(progress[1].completed,2);
  assert.deepEqual(events,[.25,.25]);
  for(const [i,role] of AI_ROWS.entries()){
    const pair=result.stems[role];
    for(const offset of [0,1,AI_STRIDE-1,AI_STRIDE,AI_WINDOW-1,frames-1]){
      assert.ok(Math.abs(pair[0][offset]-(i+1)/10)<1e-5,role+' '+offset);
      assert.ok(Math.abs(pair[1][offset]-(i+1)/10)<1e-5,role+' '+offset);
    }
  }
});
test('ONNX separation validates source, model shape and cancellation',async()=>{
  assert.throws(()=>validateModelFile({name:'m.onnx',size:2}),/authorised/);
  assert.throws(()=>validateStereo(new Float32Array(5),new Float32Array(5)),/1–120/);
  const left=new Float32Array(AI_RATE),right=new Float32Array(AI_RATE);
  await assert.rejects(separateWithOnnx({left,right,ort:fakeOrt,
    session:{inputNames:['mix'],outputNames:['stems'],async run(){return{stems:{data:new Float32Array(4)}};}}}),/four stereo stems/);
  await assert.rejects(separateWithOnnx({left,right,ort:fakeOrt,
    session:makeSession([0,0,0,0]),signal:{aborted:true}}),/cancelled/);
});
test('Four separated arrays are usable as individual 44.1 kHz Web Audio buffers',()=>{
  const length=AI_RATE;
  const data=Object.fromEntries(AI_ROWS.map((role,i)=>[role,[
    new Float32Array(length).fill(i/10),new Float32Array(length).fill(-i/10)
  ]]));
  const fakeCtx={createBuffer(channels,frames,rate){
    assert.deepEqual([channels,frames,rate],[2,length,AI_RATE]);
    const arrays=[new Float32Array(frames),new Float32Array(frames)];
    return {sampleRate:rate,length:frames,numberOfChannels:channels,
      getChannelData(index){return arrays[index];}};
  }};
  const buffers=stemBuffers(fakeCtx,{sampleRate:AI_RATE,stems:data});
  assert.equal(buffers.length,4);
  assert.ok(Math.abs(buffers[0].getChannelData(0)[1]-.3)<1e-5); // vocals row 3
});
