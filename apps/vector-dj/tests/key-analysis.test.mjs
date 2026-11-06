import test from 'node:test';import assert from 'node:assert/strict';
import {estimateMusicalKey,classifyChroma} from '../public/key-analysis.js';
const sr=24000;
function synth(chords,{noise=false}={}){const length=sr*12,right=new Float32Array(length),left=new Float32Array(length);let rng=9;for(let i=0;i<length;i++){if(noise){rng=(Math.imul(rng,1664525)+1013904223)|0;right[i]=rng/2147483648*.3;continue;}const notes=chords[Math.floor(i/(3*sr))%chords.length];for(const midi of notes)right[i]+=.16*Math.sin(2*Math.PI*440*2**((midi-69)/12)*i/sr);}return {sampleRate:sr,length,numberOfChannels:2,getChannelData:i=>i?right:left};}
const immediate={yieldControl:async()=>{}};
test('Key suggestion recognizes synthetic major and minor chord progressions in right-only audio',async()=>{
 for(const [expected,chords] of [['C',[[60,64,67],[65,69,72],[67,71,74],[60,64,67]]],['Am',[[57,60,64],[62,65,69],[64,67,71],[57,60,64]]],['G',[[55,59,62],[60,64,67],[62,66,69],[55,59,62]]]]){const result=await estimateMusicalKey(synth(chords),immediate);assert.equal(result?.key,expected);assert.ok(result.margin>=.04);}
});
test('Key suggestion declines silence, broadband noise and a lone tone',async()=>{
 const length=sr*8,silence={sampleRate:sr,length,numberOfChannels:1,getChannelData:()=>new Float32Array(length)};assert.equal(await estimateMusicalKey(silence,immediate),null);assert.equal(await estimateMusicalKey(synth([],{noise:true}),immediate),null);assert.equal(await estimateMusicalKey(synth([[69]]),immediate),null);assert.throws(()=>classifyChroma([1,2]),/Invalid/);
});
