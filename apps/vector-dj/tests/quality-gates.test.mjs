import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp, mkdir, writeFile, rm, symlink} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {verifyPackage} from '../scripts/verify-windows-package.mjs';
import {assessMediaProbe,parseSilenceDetect} from '../scripts/verify-mix-recording.mjs';

const sha = x => createHash('sha256').update(x).digest('hex');
async function fixture(t) {
  const directory=await mkdtemp(path.join(os.tmpdir(),'vector-gate-'));
  const packageDir=path.join(directory,'package');
  await mkdir(packageDir);
  const file=path.join(packageDir,'VECTOR DJ Studio.exe');
  const data=Buffer.from('immutable acceptance fixture');
  await writeFile(file,data);
  const manifest=path.join(directory,'manifest.json');
  const value={version:'0.1.0',signed:false,files:[{path:'VECTOR DJ Studio.exe',sha256:sha(data)}]};
  await writeFile(manifest,JSON.stringify(value));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  return {directory,packageDir,file,manifest,value};
}
test('Release package integrity matches an untouched executable',async t=>{
  const x=await fixture(t),report=await verifyPackage(x.packageDir,x.manifest);
  assert.equal(report.integrity,'PASS');assert.equal(report.signatureStatus,'NOT_VERIFIED');
});
test('Modified executable cannot pass verification',async t=>{
  const x=await fixture(t);await writeFile(x.file,'tampered');
  const report=await verifyPackage(x.packageDir,x.manifest);
  assert.equal(report.integrity,'FAIL');assert.equal(report.mismatches.length,1);
});
test('Unlisted files, missing files and links cannot pass release gate',async t=>{
  const x=await fixture(t);await writeFile(path.join(x.packageDir,'extra.dll'),'extra');
  assert.equal((await verifyPackage(x.packageDir,x.manifest)).integrity,'FAIL');
  await rm(path.join(x.packageDir,'extra.dll'));await rm(x.file);
  assert.equal((await verifyPackage(x.packageDir,x.manifest)).integrity,'FAIL');
  try {await symlink(x.manifest,path.join(x.packageDir,'escape'));}
  catch(error){if(['EPERM','EACCES','ENOTSUP'].includes(error.code))return;throw error;}
  await assert.rejects(()=>verifyPackage(x.packageDir,x.manifest),/Symbolic link/);
});
test('Traversals and forged signed manifests are rejected',async t=>{
  const x=await fixture(t);
  for(const mutation of [m=>m.files[0].path='../escape.exe',m=>m.signed=true]){
    const manifest=structuredClone(x.value);mutation(manifest);await writeFile(x.manifest,JSON.stringify(manifest));
    await assert.rejects(()=>verifyPackage(x.packageDir,x.manifest));
  }
});
const probe=(codec,duration=120)=>({format:{duration:String(duration)},streams:[{codec_type:'audio',codec_name:codec,sample_rate:'48000',channels:2}]});
test('WAV MP3 FLAC and AIFF verification checks actual stream codecs',()=>{
  for(const [format,codec] of [['wav','pcm_s16le'],['mp3','mp3'],['flac','flac'],['aiff','pcm_s16be']])
    assert.equal(assessMediaProbe(probe(codec),format).pass,true);
  assert.equal(assessMediaProbe(probe('mp3'),'flac').pass,false);
  assert.equal(assessMediaProbe(probe('mp3',0),'mp3').pass,false);
});
test('Silence analysis records diagnostics, not fictitious dropout evidence',()=>{
  const x=parseSilenceDetect('silence_start: 1.5\nsilence_end: 2.0 | silence_duration: 0.5');
  assert.equal(x.silentWindows.length,1);assert.equal(x.silentWindows[0].duration,0.5);
});
