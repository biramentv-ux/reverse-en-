// Optional neural source separation for a user-supplied, authorised HTDemucs
// 4-stem ONNX model. No model weights or audio are uploaded by this code.
// Requires onnxruntime-web. Input/output tensors: mix [1,2,343980],
// stems [1,4,2,343980], 44.1 kHz. Row order drums/bass/other/vocals.
export const AI_RATE=44100;
export const AI_WINDOW=343980;
export const AI_OVERLAP=Math.floor(AI_WINDOW/4);
export const AI_STRIDE=AI_WINDOW-AI_OVERLAP;
export const AI_MAX_SECONDS=120;
export const AI_ROWS=Object.freeze(['drums','bass','other','vocals']);
export const AI_RUNTIME_URL='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.webgpu.bundle.min.mjs';
export const AI_WASM_URL='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';

export function validateModelFile(file){
  if(!file||typeof file.name!=='string'||!/\.onnx$/i.test(file.name)||
     !Number.isFinite(file.size)||file.size<1024||file.size>400*1024*1024)
    throw Error('Choose an authorised 4-stem HTDemucs ONNX model (1 KiB–400 MiB).');
  return file;
}
export function validateStereo(left,right,maxSeconds=AI_MAX_SECONDS){
  if(!(left instanceof Float32Array)||!(right instanceof Float32Array)||
     left.length!==right.length||left.length<44100||
     left.length>maxSeconds*AI_RATE)
    throw Error(`Choose 1–${maxSeconds} seconds of 44.1 kHz stereo audio for browser AI separation.`);
  if(!left.every(Number.isFinite)||!right.every(Number.isFinite))
    throw Error('Source audio has nonfinite samples.');
  return left.length;
}
export function modelRowToRole(index){
  if(!Number.isInteger(index)||index<0||index>=4)throw Error('Invalid model output role');
  return AI_ROWS[index];
}
function crossfadeWeight(offset){
  if(offset<AI_OVERLAP)return Math.max(1e-5,(offset+1)/(AI_OVERLAP+1));
  if(offset>=AI_WINDOW-AI_OVERLAP)return Math.max(1e-5,(AI_WINDOW-offset)/(AI_OVERLAP+1));
  return 1;
}
export async function separateWithOnnx({left,right,ort,session,signal=null,onProgress=()=>{},maxChunks=32,maxSeconds=AI_MAX_SECONDS}){
  const total=validateStereo(left,right,maxSeconds);
  if(!ort?.Tensor||!session?.run||!session?.inputNames?.length||!session?.outputNames?.length)
    throw Error('A compatible ONNX Runtime and HTDemucs session are required.');
  const chunks=Math.max(1,Math.ceil(Math.max(0,total-AI_WINDOW)/AI_STRIDE)+1);
  if(chunks>maxChunks)throw Error('Audio exceeds the allowed ONNX chunk count.');
  const stems=AI_ROWS.map(()=>[new Float32Array(total),new Float32Array(total)]);
  const weights=new Float32Array(total);
  const modelInput=new Float32Array(2*AI_WINDOW);
  for(let n=0;n<chunks;n++){
    if(signal?.aborted)throw new DOMException('AI separation cancelled','AbortError');
    const start=n*AI_STRIDE;
    if(start>=total)break;
    const count=Math.min(AI_WINDOW,total-start);
    modelInput.fill(0);
    modelInput.set(left.subarray(start,start+count),0);
    modelInput.set(right.subarray(start,start+count),AI_WINDOW);
    const feeds={[session.inputNames[0]]:new ort.Tensor('float32',modelInput,[1,2,AI_WINDOW])};
    const result=await session.run(feeds);
    const tensor=result[session.outputNames[0]];
    if(!tensor?.data||!(tensor.data instanceof Float32Array)||
       tensor.data.length!==4*2*AI_WINDOW)
      throw Error('ONNX model must output four stereo stems [1,4,2,343980].');
    const data=tensor.data;
    for(let i=0;i<count;i++){
      const w=crossfadeWeight(i);
      weights[start+i]+=w;
      for(let row=0;row<4;row++){
        stems[row][0][start+i]+=data[(row*2)*AI_WINDOW+i]*w;
        stems[row][1][start+i]+=data[(row*2+1)*AI_WINDOW+i]*w;
      }
    }
    onProgress({completed:n+1,total:chunks,secondsProcessed:Math.min(total,(start+count))/AI_RATE});
    await Promise.resolve();
  }
  for(let i=0;i<total;i++){
    const inv=1/Math.max(weights[i],1e-8);
    for(const row of stems){row[0][i]*=inv;row[1][i]*=inv;}
  }
  if(stems.some(pair=>pair.some(channel=>!channel.every(Number.isFinite))))
    throw Error('ONNX inference produced nonfinite stem samples.');
  return {sampleRate:AI_RATE,stems:Object.fromEntries(AI_ROWS.map((role,i)=>[role,stems[i]])),
    model:'user-supplied HTDemucs compatible ONNX',chunks};
}
export async function resampleToModelRate(buffer,OfflineContext,maxSeconds=AI_MAX_SECONDS){
  if(!buffer||!Number.isFinite(buffer.duration)||buffer.duration<1||
     buffer.duration>maxSeconds||buffer.numberOfChannels<1||buffer.numberOfChannels>2)
    throw Error(`AI source must be a mono/stereo track up to ${maxSeconds} seconds long.`);
  if(typeof OfflineContext!=='function')throw Error('OfflineAudioContext unavailable.');
  const frames=Math.round(buffer.duration*AI_RATE);
  const ctx=new OfflineContext(2,frames,AI_RATE);
  const source=ctx.createBufferSource();source.buffer=buffer;source.connect(ctx.destination);
  source.start(0);
  const output=await ctx.startRendering();
  if(output.numberOfChannels!==2||output.length!==frames)
    throw Error('Resampling produced an unsupported audio shape.');
  return {left:new Float32Array(output.getChannelData(0)),
    right:new Float32Array(output.getChannelData(1))};
}
export function stemBuffers(ctx,result){
  if(!ctx?.createBuffer||result?.sampleRate!==AI_RATE)throw Error('Invalid separated stems.');
  return ['vocals','drums','bass','other'].map(role=>{
    const pair=result.stems[role];
    if(!pair||pair.length!==2||pair[0].length!==pair[1].length)
      throw Error('Missing ONNX stem '+role);
    const audio=ctx.createBuffer(2,pair[0].length,AI_RATE);
    audio.getChannelData(0).set(pair[0]);audio.getChannelData(1).set(pair[1]);
    return audio;
  });
}
// Mandatory self-declared weight-rights and model integrity gate. It checks
// operator provenance but cannot adjudicate actual copyright/license rights.
export async function verifyModelAttestation(bytes,attestation,{digest=globalThis.crypto?.subtle?.digest?.bind(globalThis.crypto.subtle)}={}){
  if(!(bytes instanceof ArrayBuffer)||typeof digest!=='function')
    throw Error('Secure WebCrypto SHA-256 is required for model verification.');
  if(!attestation||attestation.schema!=='vector-model-attestation-v1'||
     typeof attestation.model!=='string'||!attestation.model.trim()||
     typeof attestation.sha256!=='string'||!/^[0-9a-f]{64}$/i.test(attestation.sha256)||
     typeof attestation.weightsLicense!=='string'||!attestation.weightsLicense.trim()||
     attestation.weightsLicense.toLowerCase()==='unknown'||
     typeof attestation.licenseEvidence!=='string'||
     !/^https:\/\/[^\s/]+\//.test(attestation.licenseEvidence)||
     attestation.localUseAuthorized!==true||
     typeof attestation.redistributionAuthorized!=='boolean')
    throw Error('Provide a valid explicit ONNX weight-license attestation before inference.');
  const hash=new Uint8Array(await digest('SHA-256',bytes));
  const actual=Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('');
  if(actual!==attestation.sha256.toLowerCase())
    throw Error('ONNX SHA-256 does not match the declared model hash.');
  return {verifiedHash:true,weightsLicense:attestation.weightsLicense,
    redistributionAttested:attestation.redistributionAuthorized,
    licensingVerifiedByIndependentAuthority:false};
}

export async function createOnnxSession(modelFile,{loadRuntime=()=>import(AI_RUNTIME_URL),
  preferWebGpu=true,attestation=null}={}){
  validateModelFile(modelFile);
  const model=await modelFile.arrayBuffer();
  const provenance=await verifyModelAttestation(model,attestation);
  const ort=await loadRuntime();
  if(!ort?.InferenceSession||!ort?.Tensor)throw Error('ONNX runtime could not be loaded');
  ort.env.wasm.wasmPaths=AI_WASM_URL;
  ort.env.wasm.numThreads=1; // Pages does not provide COOP/COEP shared-memory headers.
  let session,provider;
  if(preferWebGpu&&globalThis.navigator?.gpu){
    try{session=await ort.InferenceSession.create(model,{executionProviders:['webgpu']});provider='webgpu';}
    catch{/* Fallback below; report CPU/WASM accurately. */}
  }
  if(!session){session=await ort.InferenceSession.create(model,{executionProviders:['wasm']});provider='wasm';}
  return {ort,session,provider,provenance};
}

// One-click deck separation: a pinned model, downloaded once by the user's browser and checked by SHA-256.
export const DECK_MODEL=Object.freeze({
  name:'htdemucs_fp16weights.onnx',bytes:165612636,
  sha256:'d05c269d0178d2a72ad484b10b11dd370193fc923201c3b27a99f848745db70a',
  url:'https://huggingface.co/StemSplitio/htdemucs-onnx/resolve/main/htdemucs_fp16weights.onnx',
  page:'https://huggingface.co/StemSplitio/htdemucs-onnx'
});
export const DECK_MAX_SECONDS=480;
const MODEL_CACHE='vector-ai-models';
export async function installedModel(model=DECK_MODEL,storage=globalThis.caches){
  if(!storage)return null;const hit=await (await storage.open(MODEL_CACHE)).match(model.url);return hit?hit.arrayBuffer():null;
}
export async function installModel({model=DECK_MODEL,storage=globalThis.caches,fetchImpl=globalThis.fetch,digest=globalThis.crypto?.subtle,onProgress=()=>{}}={}){
  if(!storage||!digest)throw Error('Installing the AI model needs HTTPS or localhost.');
  const response=await fetchImpl(model.url);
  if(!response.ok||!response.body)throw Error(`Model download failed (HTTP ${response.status}).`);
  const bytes=new Uint8Array(model.bytes),reader=response.body.getReader();let at=0;
  for(;;){const {done,value}=await reader.read();if(done)break;if(at+value.length>bytes.length){await reader.cancel();throw Error('The downloaded model has an unexpected size.');}bytes.set(value,at);at+=value.length;onProgress(at/model.bytes);}
  if(at!==model.bytes)throw Error('The model download is incomplete.');
  const hash=Array.from(new Uint8Array(await digest.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(hash!==model.sha256)throw Error('The downloaded model failed the SHA-256 check and was not installed.');
  await (await storage.open(MODEL_CACHE)).put(model.url,new Response(bytes));
}
