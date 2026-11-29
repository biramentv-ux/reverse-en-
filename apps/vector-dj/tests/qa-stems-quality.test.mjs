import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {auditStemsQuality,readQaWav} from '../scripts/qa-stems-quality.mjs';

async function saveWav(filename,fn,{frames=44100,rate=44100}={}){
 const samples=Buffer.alloc(frames*8);
 for(let i=0;i<frames;i++){
   const n=fn(i);
   samples.writeFloatLE(n,i*8);
   samples.writeFloatLE(n,i*8+4);
 }
 const b=Buffer.alloc(44);
 b.write('RIFF');b.writeUInt32LE(samples.length+36,4);
 b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
 b.writeUInt16LE(3,20);b.writeUInt16LE(2,22);b.writeUInt32LE(rate,24);
 b.writeUInt32LE(rate*8,28);b.writeUInt16LE(8,32);b.writeUInt16LE(32,34);
 b.write('data',36);b.writeUInt32LE(samples.length,40);
 await writeFile(filename,Buffer.concat([b,samples]));
}
test('Four-stem offline QA reconstructs local WAV and requires independent ground truth for SDR claims',async t=>{
 const folder=await mkdtemp(path.join(tmpdir(),'vector-stems-qa-'));
 t.after(()=>rm(folder,{recursive:true,force:true}));
 const roles=['drums','bass','other','vocals'];
 const fn=roles.map((_,i)=>frame=>0.12*Math.sin(frame/(17+13*i)));
 const estimated={};
 for(let i=0;i<roles.length;i++){
   estimated[roles[i]]=path.join(folder,roles[i]+'.wav');
   await saveWav(estimated[roles[i]],fn[i]);
 }
 const mix=path.join(folder,'mix.wav');
 await saveWav(mix,i=>fn.reduce((sum,role)=>sum+role(i),0));
 const report=await auditStemsQuality({
   mix,estimated,reference:estimated,minimumSiSdrDb:20,maximumResidualDb:-65
 });
 assert.equal(report.passed,true,JSON.stringify(report));
 assert.equal(report.quality_verified_with_references,true);
 assert.ok(report.relative_mix_residual_db<-90);
 assert.ok(Object.values(report.per_stem_si_sdr_db).every(value=>value>=20));
 assert.equal(JSON.stringify(report).includes(folder),false);
 const blind=await auditStemsQuality({mix,estimated,maximumResidualDb:-65});
 assert.equal(blind.quality_verified_with_references,false);
 assert.equal(blind.per_stem_si_sdr_db,null);
 const bad=path.join(folder,'bad-vocal.wav');
 await saveWav(bad,()=>0);
 const failed=await auditStemsQuality({
   mix,estimated:{...estimated,vocals:bad},reference:estimated,
   minimumSiSdrDb:20,maximumResidualDb:-65
 });
 assert.equal(failed.passed,false);
 assert.ok(failed.failures.includes('mix_reconstruction_failed'));
 assert.ok(failed.failures.includes('reference_si_sdr_below_threshold'));
});
test('Stem quality tool refuses invalid sample rate and silent mix',async t=>{
 const folder=await mkdtemp(path.join(tmpdir(),'vector-stems-malformed-'));
 t.after(()=>rm(folder,{recursive:true,force:true}));
 const bad=path.join(folder,'bad.wav');
 await saveWav(bad,i=>Math.sin(i/100)*.1,{rate:48000});
 await assert.rejects(readQaWav(bad),/44.1 kHz/);
 const silent=path.join(folder,'silent.wav');
 await saveWav(silent,()=>0);
 const estimated=Object.fromEntries(['drums','bass','other','vocals'].map(role=>[role,silent]));
 await assert.rejects(auditStemsQuality({mix:silent,estimated}),/silent/);
});
