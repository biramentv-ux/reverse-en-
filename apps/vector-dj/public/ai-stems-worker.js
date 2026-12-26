// Runs HTDemucs off the main thread so the decks and UI stay responsive.
import {createOnnxSession,separateWithOnnx,installedModel,DECK_MODEL,DECK_MAX_SECONDS,AI_STRIDE,AI_RATE} from './ai-stems-onnx.js';

self.onmessage=async({data:{left,right}})=>{
  let session=null;
  try{
    const bytes=await installedModel();if(!bytes)throw Error('The AI model is not installed.');
    const attestation={schema:'vector-model-attestation-v1',model:DECK_MODEL.name,sha256:DECK_MODEL.sha256,
      weightsLicense:'MIT (as declared on the model card)',licenseEvidence:DECK_MODEL.page,localUseAuthorized:true,redistributionAuthorized:false};
    const created=await createOnnxSession({name:DECK_MODEL.name,size:bytes.byteLength,arrayBuffer:async()=>bytes},{attestation});
    session=created.session;
    const result=await separateWithOnnx({left,right,ort:created.ort,session,maxSeconds:DECK_MAX_SECONDS,
      maxChunks:Math.ceil(DECK_MAX_SECONDS*AI_RATE/AI_STRIDE)+1,
      onProgress:p=>self.postMessage({type:'progress',done:p.completed,total:p.total,provider:created.provider})});
    self.postMessage({type:'done',stems:result.stems},Object.values(result.stems).flat().map(channel=>channel.buffer));
  }catch(error){self.postMessage({type:'error',message:String(error?.message||error)});}
  finally{try{await session?.release?.();}catch{}}
};
