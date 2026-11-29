import test from 'node:test';
import assert from 'node:assert/strict';
import {VectorAbsDecoder,generateVectorAbs,encodeVectorAbsWav,
  absFrameBits,crc8,ABS_FRAME_SAMPLES} from '../public/dvs-abs-codec.js';
function run(chunks,{size=2048}={}){
  const decoder=new VectorAbsDecoder(),results=[];
  for(let pos=0;pos<chunks.left.length;pos+=size)
    results.push(...decoder.push(chunks.left.subarray(pos,pos+size),
      chunks.right.subarray(pos,pos+size)));
  return results;
}
test('Independent VECTOR-ABS digital media encodes real absolute frame/time/CRC, no proprietary imports',()=>{
  const pcm=generateVectorAbs({firstCounter:100,frames:18});
  assert.equal(pcm.left.length,18*ABS_FRAME_SAMPLES);
  assert.equal(absFrameBits(100).length,56);
  assert.ok(Number.isInteger(crc8(100)));
  const packets=run(pcm);
  assert.deepEqual(packets.map(x=>x.counter),Array.from({length:18},(_,i)=>i+100));
  assert.equal(packets[0].locked,false);
  assert.ok(packets.slice(1).every(x=>x.locked&&x.direction==='forward'&&
    Math.abs(x.rate-1)<.015&&x.positionMs===x.counter*56));
  assert.equal(packets[1].source,'vector-abs-v1');
});
test('Reverse playback yields decoded descending absolute positions and negative signed speed',()=>{
 const pcm=generateVectorAbs({firstCounter:1000,frames:14});
 const reversed={left:pcm.left.slice().reverse(),right:pcm.right.slice().reverse()};
 const packets=run(reversed,{size:1024});
 assert.deepEqual(packets.map(x=>x.counter),
   Array.from({length:14},(_,i)=>1013-i));
 assert.ok(packets.slice(1).every(x=>x.locked&&x.rate<-.95&&x.rate> -1.05));
});
test('CRC and 2-channel coherence reject silence, one-channel, over-range audio and corrupt frames',()=>{
 const zero=new Float32Array(ABS_FRAME_SAMPLES*5);
 assert.deepEqual(run({left:zero,right:zero}),[]);
 const wave=generateVectorAbs({frames:10});
 assert.deepEqual(run({left:wave.left,right:new Float32Array(wave.left.length)}),[]);
 const corrupt={left:wave.left.slice(),right:wave.right.slice()};
 for(let i=0;i<250;i++){corrupt.left[3*ABS_FRAME_SAMPLES+i]=1.1;}
 const packets=run(corrupt);
 assert.ok(!packets.some(x=>x.counter===3));
 assert.throws(()=>new VectorAbsDecoder({sampleRate:44100}),/48k/);
 assert.throws(()=>absFrameBits(-1),/one-hour/);
 const bytes=encodeVectorAbsWav({frames:5});
 assert.equal(bytes.byteLength,44+5*ABS_FRAME_SAMPLES*4);
 assert.equal(new TextDecoder().decode(bytes.slice(0,4)),'RIFF');
});

test('Original ABS parser reacquires independent timecode at ±10% physical speed, both directions',()=>{
 const pcm=generateVectorAbs({firstCounter:250,frames:16});
 const convert=(array,velocity,reverse=false)=>{
   const output=new Float32Array(Math.floor(array.length/velocity));
   for(let i=0;i<output.length;i++){
     const cursor=i*velocity,index=Math.floor(cursor),alpha=cursor-index;
     output[i]=(array[index]||0)*(1-alpha)+(array[index+1]??array[index]??0)*alpha;
   }
   return reverse?output.reverse():output;
 };
 for(const rate of [.9,1.1])for(const reversed of [false,true]){
   const results=run({left:convert(pcm.left,rate,reversed),
     right:convert(pcm.right,rate,reversed)});
   assert.ok(results.length>=12,'Need most positions at '+rate);
   const locked=results.filter(x=>x.locked);
   assert.ok(locked.length>=11,'Need consecutive CRC lock at '+rate);
   assert.ok(locked.every(x=>Math.sign(x.rate)===(reversed?-1:1)));
 }
});
test('Reject mono duplicated cables, not only disconnected right channel',()=>{
 const pcm=generateVectorAbs({frames:6});
 assert.deepEqual(run({left:pcm.left,right:pcm.left}),[]);
});
