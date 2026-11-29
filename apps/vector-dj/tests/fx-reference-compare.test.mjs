import test from 'node:test';
import assert from 'node:assert/strict';
import {decodePcm16Wav,comparePcm16Wav} from '../scripts/fx-reference-compare.mjs';

function wav({frames=8192,rate=16000,channels=2,shift=0,distortion=0}={}){
  const buffer=new ArrayBuffer(44+frames*channels*2),v=new DataView(buffer);
  const four=(offset,t)=>{for(let i=0;i<4;i++)v.setUint8(offset+i,t.charCodeAt(i));};
  four(0,'RIFF');v.setUint32(4,buffer.byteLength-8,true);four(8,'WAVE');
  four(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);
  v.setUint16(22,channels,true);v.setUint32(24,rate,true);
  v.setUint32(28,rate*channels*2,true);v.setUint16(32,channels*2,true);
  v.setUint16(34,16,true);four(36,'data');v.setUint32(40,frames*channels*2,true);
  const source=index=>{
    if(index<0||index>=frames)return 0;
    const phase=index*.043+index*index*.000001;
    return (Math.sin(phase)+.36*Math.sin(index*.089)+.11*Math.cos(index*.213))*.36*
      (.3+.7*Math.sin(index*.00041));
  };
  for(let i=0;i<frames;i++)for(let ch=0;ch<channels;ch++){
    const index=i-shift;
    const signal=source(index)*(ch===0?1:.7);
    const distorted=Math.max(-1,Math.min(1,signal*(1+distortion)));
    v.setInt16(44+(i*channels+ch)*2,Math.round(distorted*32767),true);
  }
  return new Uint8Array(buffer);
}
test('Identical Traktor and VECTOR PCM16 capture has zero error and exact sample parity',()=>{
  const buffer=wav();
  const result=comparePcm16Wav(buffer,new Uint8Array(buffer),{maxShiftMs:15});
  assert.equal(result.exactParity,true);
  assert.equal(result.rmsError,0);
  assert.equal(result.maxAbsError,0);
  assert.equal(result.alignmentSamples,0);
  assert.equal(result.checkedSamples,2*8192);
  assert.equal(result.correlation,1);
  assert.equal(result.signalToErrorDb,null);
});
test('A delayed capture reports alignment instead of concealing the timing offset',()=>{
  const original=wav(),delayed=wav({shift:62});
  const result=comparePcm16Wav(original,delayed,{maxShiftMs:10});
  assert.ok(Math.abs(result.alignmentSamples-62)<2,
    'expected +62 samples but measured '+result.alignmentSamples);
  assert.equal(result.exactParity,false);
  assert.ok(result.overlapFraction>.98);
});
test('Gain mismatch is reported with nonzero RMS error rather than silently normalized',()=>{
  const original=wav(),changed=wav({distortion:.32});
  const result=comparePcm16Wav(original,changed,{maxShiftMs:0});
  assert.equal(result.exactParity,false);
  assert.ok(result.rmsError>.03);
  assert.ok(result.maxAbsError>.03);
  assert.ok(result.signalToErrorDb<40);
});
test('Malformed, truncated and incompatible reference WAVs fail closed',()=>{
  const original=wav(),otherRate=wav({rate:22050});
  assert.throws(()=>comparePcm16Wav(original,otherRate),/Sample rates/);
  assert.throws(()=>decodePcm16Wav(new Uint8Array(5)),/missing or too large/);
  const corrupted=original.slice();corrupted[4]^=1;
  assert.throws(()=>decodePcm16Wav(corrupted),/RIFF byte count/);
  assert.throws(()=>comparePcm16Wav(original,original,{maxShiftMs:200}),/0–100 ms/);
});
