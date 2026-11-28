import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeStemWav} from '../public/stem-wav-export.js';

function buffer(samples,rate=44100){
 const left=Float32Array.from(samples),right=Float32Array.from(samples,v=>-v);
 return {sampleRate:rate,length:left.length,numberOfChannels:2,
   getChannelData:channel=>channel===0?left:right};
}
test('WAV exporter creates standard little-endian PCM16 RIFF stereo with consistent data length',async()=>{
 const wav=encodeStemWav(buffer([0,1,-1,.5]));
 assert.equal(wav.size,60);
 const b=new DataView(await wav.arrayBuffer()),s=new Uint8Array(b.buffer);
 const four=(i)=>String.fromCharCode(...s.slice(i,i+4));
 assert.equal(four(0),'RIFF');assert.equal(four(8),'WAVE');
 assert.equal(four(12),'fmt ');assert.equal(four(36),'data');
 assert.equal(b.getUint32(4,true),52);
 assert.equal(b.getUint16(22,true),2);
 assert.equal(b.getUint32(24,true),44100);
 assert.equal(b.getUint32(40,true),16);
 assert.equal(b.getInt16(44,true),0);assert.equal(b.getInt16(50,true),-32768);
 assert.equal(b.getInt16(48,true),32767);assert.equal(b.getInt16(52,true),-32768);
});
test('WAV exporter rejects invalid rate, channel count, lengths and NaN samples',()=>{
 assert.throws(()=>encodeStemWav({...buffer([0]),sampleRate:0}),/stereo stem/);
 assert.throws(()=>encodeStemWav({...buffer([0]),numberOfChannels:1}),/stereo stem/);
 assert.throws(()=>encodeStemWav(buffer([Number.NaN])),/invalid audio/);
});
