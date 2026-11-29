// Offline provenance gate for a user-supplied local ONNX model.
// It verifies an operator's hash/rights declaration. It CANNOT adjudicate
// copyright or certify that a model is valid HTDemucs graph/inference.
import {createReadStream} from 'node:fs';
import {readFile,stat,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const HASH=/^[a-f0-9]{64}$/i;
const LICENSE=/^[A-Za-z0-9.+_ -]{2,100}$/;
export async function auditLocalOnnxModel(modelPath,attestationPath){
  if(typeof modelPath!=='string'||!modelPath.toLowerCase().endsWith('.onnx'))
    throw Error('Provide a local .onnx file.');
  const info=await stat(modelPath);
  if(!info.isFile()||info.size<1024||info.size>400*1024*1024)
    throw Error('Local ONNX file must be between 1 KiB and 400 MiB.');
  const source=JSON.parse(await readFile(attestationPath,'utf8'));
  if(!source||source.schema!=='vector-model-attestation-v1'||
     typeof source.sha256!=='string'||!HASH.test(source.sha256)||
     typeof source.model!=='string'||!source.model.trim()||
     typeof source.weightsLicense!=='string'||!LICENSE.test(source.weightsLicense)||
     source.weightsLicense.toLowerCase()==='unknown'||
     typeof source.licenseEvidence!=='string'||source.licenseEvidence.length>2048||
     !/^https:\/\/[^/\s]+\/\S+/.test(source.licenseEvidence)||
     source.localUseAuthorized!==true||
     typeof source.redistributionAuthorized!=='boolean')
    throw Error('Incomplete or unverified rights declaration. Weights require their own explicit license evidence.');
  const h=createHash('sha256');
  for await(const part of createReadStream(modelPath))h.update(part);
  const digest=h.digest('hex');
  if(digest!==source.sha256.toLowerCase())
    throw Error('ONNX digest does not match the operator attestation.');
  return {
    schema:'vector-model-audit-v1', verifiedHash:true, measuredBytes:info.size,
    sha256:digest,model:source.model.slice(0,160),
    weightsLicense:source.weightsLicense,licenseEvidence:source.licenseEvidence,
    localUseAttested:true,redistributionAttested:source.redistributionAuthorized,
    limitations:[
      'Self-declared rights evidence only, not a legal license audit',
      'Does not validate ONNX node shapes, quality or inference',
      'Does not automatically grant redistribution permission'
    ]
  };
}
async function cli(args){
  let model='',attestation='',report='';
  for(let i=0;i<args.length;i++){
    if(args[i]==='--model')model=args[++i];
    else if(args[i]==='--attestation')attestation=args[++i];
    else if(args[i]==='--report')report=args[++i];
    else throw Error('Usage: node scripts/audit-local-onnx.mjs --model X.onnx --attestation rights.json [--report audit.json]');
  }
  if(!model||!attestation)throw Error('Model and attestation paths are required');
  if(report&&[model,attestation].some(x=>path.resolve(x)===path.resolve(report)))
    throw Error('Refusing to overwrite ONNX or attestation source');
  const result=await auditLocalOnnxModel(model,attestation);
  if(report)await writeFile(report,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  else process.stdout.write(JSON.stringify(result,null,2)+'\n');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))
  cli(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=2;});
