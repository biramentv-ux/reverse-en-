import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,webcrypto} from 'node:crypto';
import {NativeQuadratureScratchFollower} from '../public/dvs-lab.js';
import {verifyModelAttestation,createOnnxSession} from '../public/ai-stems-onnx.js';
import {readFile} from 'node:fs/promises';

test('Native signed REL scratch plays reverse and disarms on invalid quadrature input',async()=>{
 let now=1000;
 const sent=[],status=[];
 const bridge={
  snapshot:async()=>({available:true,running:true,deckCount:2}),
  control:async command=>{sent.push(command);return {accepted:true};}
 };
 const follower=new NativeQuadratureScratchFollower({
  bridge,clock:()=>now,onStatus:message=>status.push(message)
 });
 const packet={valid:true,rate:-1.17,coherence:.995,clipped:0};
 await follower.arm(1,packet);
 assert.equal(await follower.process(packet),true);
 assert.deepEqual(sent[0],{action:'scratch',deck:1,value:-1.17});
 now+=15;assert.equal(await follower.process(packet),false);
 now+=50;assert.equal(await follower.process({...packet,rate:.65}),true);
 assert.deepEqual(sent[1],{action:'scratch',deck:1,value:.65});
 for(let i=0;i<3;i++)await follower.process({...packet,valid:false});
 assert.equal(follower.enabled,false);
 assert.deepEqual(sent[2],{action:'scratchOff',deck:1});
 assert.match(status.at(-1),/lost/);
 await assert.rejects(
  new NativeQuadratureScratchFollower({bridge:{snapshot:async()=>({running:false}),
    control:async()=>{}}}).arm(0,packet),/native WAV session/
 );
 assert.equal(await follower.disarm(),false);
});
test('DVS follower refuses browser-only mode and never grants input capture',()=>{
 assert.throws(()=>new NativeQuadratureScratchFollower({}),/Electron/);
});
test('ONNX browser session requires exact operator SHA-256 and specific weights license',async()=>{
 const bytes=new Uint8Array(4096).fill(34);
 const model={name:'operator.onnx',size:bytes.length,arrayBuffer:async()=>bytes.buffer.slice(0)};
 const attestation={schema:'vector-model-attestation-v1',model:'operator test',
  sha256:createHash('sha256').update(bytes).digest('hex'),
  weightsLicense:'Operator-test-license',licenseEvidence:'https://example.org/weights/license',
  localUseAuthorized:true,redistributionAuthorized:false};
 const digest=(algorithm,buffer)=>webcrypto.subtle.digest(algorithm,buffer);
 const verified=await verifyModelAttestation(bytes.buffer,attestation,{digest});
 assert.equal(verified.verifiedHash,true);
 assert.equal(verified.licensingVerifiedByIndependentAuthority,false);
 await assert.rejects(verifyModelAttestation(bytes.buffer,
  {...attestation,sha256:'0'.repeat(64)},{digest}),/SHA-256/);
 await assert.rejects(verifyModelAttestation(bytes.buffer,
  {...attestation,weightsLicense:'unknown'},{digest}),/license attestation/);
 await assert.rejects(verifyModelAttestation(bytes.buffer,
  {...attestation,localUseAuthorized:false},{digest}),/license attestation/);
 await assert.rejects(verifyModelAttestation(bytes.buffer,null,{digest}),/license attestation/);
 let inferenceCreates=0;
 const runtime={Tensor:class {},env:{wasm:{}},InferenceSession:{
  create:async()=>{inferenceCreates++;return {run:async()=>{},inputNames:['input'],outputNames:['output']};}
 }};
 await assert.rejects(createOnnxSession(model,{
  attestation:{...attestation,sha256:'f'.repeat(64)},loadRuntime:async()=>runtime
 }),/SHA-256/);
 assert.equal(inferenceCreates,0,'Runtime cannot execute an unverified ONNX blob');
 const previous=globalThis.crypto;
 Object.defineProperty(globalThis,'crypto',{configurable:true,value:webcrypto});
 try{
  const result=await createOnnxSession(model,{
    attestation,preferWebGpu:false,loadRuntime:async()=>runtime
  });
  assert.equal(result.provider,'wasm');
  assert.equal(result.provenance.verifiedHash,true);
  assert.equal(inferenceCreates,1);
 }finally{Object.defineProperty(globalThis,'crypto',{configurable:true,value:previous});}
});
test('ASIO defaults remain off and SDK is never vendored into the public CI/release',async()=>{
 const [cm,source,signing]=await Promise.all([
  readFile(new URL('../native/CMakeLists.txt',import.meta.url),'utf8'),
  readFile(new URL('../native/src/asio_probe.cpp',import.meta.url),'utf8'),
  readFile(new URL('../scripts/sign-windows-release.ps1',import.meta.url),'utf8')
 ]);
 assert.match(cm,/option\(VECTOR_ENABLE_EXTERNAL_ASIO[^\n]* OFF\)/);
 assert.match(cm,/VECTOR_ASIO_LICENSE_ACK/);
 assert.match(cm,/VECTOR_ASIO_SDK_ROOT/);
 assert.match(source,/ASIOCreateBuffers/);
 assert.match(source,/ASIOStart/);
 assert.match(source,/ASIOStop/);
 assert.match(signing,/Get-AuthenticodeSignature/);
});
