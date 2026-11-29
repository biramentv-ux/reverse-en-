// Offline, opt-in audio quality gate for *existing* four-stem separation.
// This DOES NOT run ONNX inference; it independently measures a user supplied
// separated WAV set, with optional ground-truth references. No network.
import {readFile,stat,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const roles=['drums','bass','other','vocals'];
const MAX_BYTES=128*1024*1024;
function u16(data,p){return data.readUInt16LE(p);}
function u32(data,p){return data.readUInt32LE(p);}
export async function readQaWav(filename){
 const info=await stat(filename);
 if(!info.isFile()||info.size<44||info.size>MAX_BYTES)throw Error('Invalid WAV size for offline QA.');
 const bytes=await readFile(filename);
 if(bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WAVE')
   throw Error('Expected RIFF/WAVE.');
 const end=u32(bytes,4)+8;
 if(end>bytes.length||end<44)throw Error('Invalid RIFF length.');
 let fmt=null,data=null;
 for(let p=12;p+8<=end;){
   const id=bytes.toString('ascii',p,p+4),length=u32(bytes,p+4),start=p+8;
   if(start+length>end)throw Error('Truncated WAV chunk.');
   if(id==='fmt '){
     if(fmt||length<16)throw Error('Invalid WAV fmt chunk.');
     fmt={code:u16(bytes,start),channels:u16(bytes,start+2),rate:u32(bytes,start+4),
       block:u16(bytes,start+12),bits:u16(bytes,start+14)};
   }
   if(id==='data'){
     if(data||!length)throw Error('Invalid WAV data chunk.');
     data={start,length};
   }
   p=start+length+(length&1);
 }
 if(!fmt||!data||fmt.channels!==2||fmt.rate!==44100||
    !((fmt.code===1&&fmt.bits===16)||(fmt.code===3&&fmt.bits===32))||
    fmt.block!==2*(fmt.bits/8)||data.length%fmt.block)
   throw Error('QA requires stereo 44.1 kHz PCM16 or float32 WAV.');
 const frames=data.length/fmt.block;
 if(frames<44100||frames>44100*120)throw Error('QA requires 1..120 seconds per WAV.');
 const l=new Float32Array(frames),r=new Float32Array(frames);
 for(let i=0;i<frames;i++){
   const at=data.start+i*fmt.block;
   const a=fmt.bits===16?bytes.readInt16LE(at)/32768:bytes.readFloatLE(at);
   const b=fmt.bits===16?bytes.readInt16LE(at+fmt.bits/8)/32768:
     bytes.readFloatLE(at+4);
   if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a)>1.1||Math.abs(b)>1.1)
     throw Error('WAV audio contains invalid or unexpectedly out-of-range samples.');
   l[i]=a;r[i]=b;
 }
 return {sampleRate:fmt.rate,frames,l,r};
}
function siSdr(reference,estimate){
 let dot=0,truth=0,estimated=0;
 for(let i=0;i<reference.frames;i++){
   for(const side of ['l','r']){
     const x=reference[side][i],y=estimate[side][i];
     dot+=x*y;truth+=x*x;estimated+=y*y;
   }
 }
 if(truth<1e-10)return null; // Silent reference: quality undefined.
 const target=dot*dot/truth,noise=Math.max(0,estimated-target);
 if(target<1e-16)return -120;
 return Math.max(-120,Math.min(120,10*Math.log10(target/Math.max(1e-14,noise))));
}
export async function auditStemsQuality(config,{load=readQaWav}={}){
 if(!config||typeof config!=='object'||!config.mix||!config.estimated)
   throw Error('Missing mix or estimated stem configuration.');
 const refs=config.reference;
 if(refs&&roles.some(role=>typeof refs[role]!=='string'))
   throw Error('All four ground-truth references must be provided together.');
 if(roles.some(role=>typeof config.estimated[role]!=='string'))
   throw Error('Exactly four estimated WAV stem paths are required.');
 const mix=await load(config.mix);
 const estimated={};
 for(const role of roles)estimated[role]=await load(config.estimated[role]);
 const known={mix,...estimated},refsRead={};
 if(refs)for(const role of roles){refsRead[role]=await load(refs[role]);known['reference_'+role]=refsRead[role];}
 for(const x of Object.values(known))
   if(x.sampleRate!==44100||x.frames!==mix.frames)
     throw Error('Stems/references must have exactly identical sample rate and frame count.');
 let signal=0,residual=0;
 for(let i=0;i<mix.frames;i++)for(const side of ['l','r']){
   let prediction=0;
   for(const role of roles)prediction+=estimated[role][side][i];
   const target=mix[side][i],error=target-prediction;
   signal+=target*target;residual+=error*error;
 }
 if(signal<1e-10)throw Error('Mix is silent: reconstruction is undefined.');
 const relativeErrorDb=Math.max(-120,10*Math.log10(
   Math.max(residual,1e-14)/signal));
 const metric=refs?Object.fromEntries(roles.map(role=>
   [role,siSdr(refsRead[role],estimated[role])])):null;
 const threshold=config.minimumSiSdrDb??null;
 const maxResidual=config.maximumResidualDb??null;
 if(threshold!==null&&(!refs||!Number.isFinite(threshold)||threshold<-100||threshold>100))
   throw Error('Minimum SI-SDR needs all references and a finite threshold.');
 if(maxResidual!==null&&(!Number.isFinite(maxResidual)||maxResidual<-120||maxResidual>30))
   throw Error('Residual threshold must be finite and in dB.');
 const reasons=[];
 if(maxResidual!==null&&relativeErrorDb>maxResidual)reasons.push('mix_reconstruction_failed');
 if(threshold!==null&&roles.some(role=>metric[role]===null||metric[role]<threshold))
   reasons.push('reference_si_sdr_below_threshold');
 return {
   schema:'vector-local-stem-qa-v1',offline:true,model_inference_performed:false,
   quality_verified_with_references:!!refs,
   sample_rate:mix.sampleRate,frames:mix.frames,
   relative_mix_residual_db:Number(relativeErrorDb.toFixed(3)),
   per_stem_si_sdr_db:metric&&Object.fromEntries(roles.map(role=>
     [role,metric[role]===null?null:Number(metric[role].toFixed(3))])),
   threshold_configuration:{minimumSiSdrDb:threshold,maximumResidualDb:maxResidual},
   passed:reasons.length===0,failures:reasons,
   limitations:['No ONNX inference or model license verification performed here',
     'Reconstruction is not a substitute for perceptual listening tests',
     'Without independent source references, separation quality is not verified',
     'Audio input files and track paths are not included in this report']
 };
}
async function cli(argv){
 let manifest='',report='';
 for(let i=0;i<argv.length;i++){
   if(argv[i]==='--manifest')manifest=argv[++i];
   else if(argv[i]==='--report')report=argv[++i];
   else throw Error('Usage: node scripts/qa-stems-quality.mjs --manifest local.json --report qa.json');
 }
 if(!manifest||!report)throw Error('Provide both --manifest and --report.');
 const input=path.resolve(manifest),output=path.resolve(report);
 if(input===output)throw Error('Refusing to overwrite the input manifest.');
 const config=JSON.parse(await readFile(input,'utf8')),root=path.dirname(input);
 const resolveFile=name=>{
   if(typeof name!=='string'||!name.trim())throw Error('Invalid WAV file location.');
   return path.resolve(root,name);
 };
 const estimated=Object.fromEntries(roles.map(role=>[role,resolveFile(config.estimated?.[role])]));
 const reference=config.reference?Object.fromEntries(roles.map(role=>
   [role,resolveFile(config.reference[role])])):null;
 if([resolveFile(config.mix),...Object.values(estimated),...Object.values(reference||{})].includes(output))
   throw Error('Refusing to overwrite input music.');
 const result=await auditStemsQuality({...config,mix:resolveFile(config.mix),estimated,reference});
 await writeFile(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
 if(!result.passed)process.exitCode=2;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))
 cli(process.argv.slice(2)).catch(error=>{
   // Do not leak private filenames, music metadata or user-specific paths.
   console.error('Stem QA failed: invalid, missing or incompatible local input.');
   process.exitCode=2;
 });
