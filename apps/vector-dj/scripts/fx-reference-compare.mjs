// Sound parity is measured against user-authorised WAV captures.
// This tool never downloads/embeds Traktor recordings or proprietary code.
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const fail=message=>{throw Error('FX audio reference: '+message);};
export function decodePcm16Wav(bytes){
  const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
  if(b.length<44||b.length>120*192000*4+4096)fail('WAV file is missing or too large');
  const v=new DataView(b.buffer,b.byteOffset,b.byteLength);
  const tag=at=>String.fromCharCode(...b.subarray(at,at+4));
  if(tag(0)!=='RIFF'||tag(8)!=='WAVE')fail('Only RIFF WAVE is supported');
  const advertised=v.getUint32(4,true)+8;
  if(advertised!==b.length)fail('RIFF byte count does not match file length');
  let fmt=null,data=null,pos=12;
  while(pos+8<=b.length){
    const type=tag(pos),n=v.getUint32(pos+4,true),start=pos+8,end=start+n;
    if(end>b.length)fail('Truncated WAV chunk');
    if(type==='fmt '){
      if(n<16||fmt)fail('Invalid or duplicate fmt chunk');
      fmt={format:v.getUint16(start,true),channels:v.getUint16(start+2,true),
        rate:v.getUint32(start+4,true),block:v.getUint16(start+12,true),
        bits:v.getUint16(start+14,true)};
    }else if(type==='data'){
      if(data)fail('Duplicate WAV data');
      data={start,end,bytes:n};
    }
    pos=end+(n%2);
  }
  if(pos!==b.length||!fmt||!data)fail('Incomplete WAV stream');
  if(fmt.format!==1||fmt.bits!==16||![1,2].includes(fmt.channels)||
     !Number.isInteger(fmt.rate)||fmt.rate<8000||fmt.rate>192000||
     fmt.block!==fmt.channels*2||data.bytes%fmt.block)
    fail('Use uncompressed mono/stereo 16-bit PCM WAV at the original sample rate');
  const frames=data.bytes/fmt.block;
  if(frames<100||frames>fmt.rate*120)fail('Audio length must be 100 frames to 120 seconds');
  const channels=Array.from({length:fmt.channels},()=>new Float32Array(frames));
  for(let i=0;i<frames;i++)for(let ch=0;ch<fmt.channels;ch++)
    channels[ch][i]=v.getInt16(data.start+i*fmt.block+ch*2,true)/32768;
  return {sampleRate:fmt.rate,frames,channels};
}
function correspondence(a,b,shift,stride=1,limit=0){
  const start=Math.max(0,-shift),end=Math.min(a.frames,b.frames-shift);
  if(end-start<100)return null;
  let ab=0,a2=0,b2=0,count=0;
  const step=Math.max(1,stride);
  for(let i=start;i<end;i+=step){
    for(let ch=0;ch<a.channels.length;ch++){
      const x=a.channels[ch][i],y=b.channels[ch][i+shift];
      ab+=x*y;a2+=x*x;b2+=y*y;count++;
    }
    if(limit>0&&count>=limit)break;
  }
  if(a2<1e-14||b2<1e-14)return null;
  return {r:ab/Math.sqrt(a2*b2),start,end,count};
}
export function comparePcm16Wav(reference,candidate,{maxShiftMs=30}={}){
  const a=decodePcm16Wav(reference),b=decodePcm16Wav(candidate);
  if(a.sampleRate!==b.sampleRate||a.channels.length!==b.channels.length)
    fail('Sample rates and channel counts must match; convert both files with FFmpeg first');
  if(!Number.isFinite(maxShiftMs)||maxShiftMs<0||maxShiftMs>100)
    fail('Maximum alignment window must be 0–100 ms');
  const maxShift=Math.round(a.sampleRate*maxShiftMs/1000);
  const stride=Math.max(1,Math.floor(Math.min(a.frames,b.frames)/4096));
  const step=Math.max(1,Math.floor(maxShift/32));
  let best=null;
  const score=shift=>{
    const info=correspondence(a,b,shift,stride,8192);
    if(!info)return;
    const candidate={shift,correlation:info.r};
    if(!best||candidate.correlation>best.correlation+1e-7||
      (Math.abs(candidate.correlation-best.correlation)<1e-7&&
        Math.abs(shift)<Math.abs(best.shift)))best=candidate;
  };
  score(0);
  for(let shift=-maxShift;shift<=maxShift;shift+=step)score(shift);
  score(maxShift);
  const center=best?.shift??0;
  for(let shift=Math.max(-maxShift,center-step);
      shift<=Math.min(maxShift,center+step);shift++)score(shift);
  if(!best)fail('Silence or insufficient reference material');
  const {start,end}=correspondence(a,b,best.shift);
  const overlap=end-start,channels=a.channels.length;
  let error2=0,signal2=0,candidate2=0,maxAbsError=0,exact=0;
  for(let i=start;i<end;i++)for(let ch=0;ch<channels;ch++){
    const x=a.channels[ch][i],y=b.channels[ch][i+best.shift],d=x-y;
    error2+=d*d;signal2+=x*x;candidate2+=y*y;
    maxAbsError=Math.max(maxAbsError,Math.abs(d));
    if(d===0)exact++;
  }
  const samples=overlap*channels;
  const rmsError=Math.sqrt(error2/samples);
  const snrDb=error2===0?null:10*Math.log10(signal2/error2);
  const aligned=correspondence(a,b,best.shift,1);
  const exactParity=best.shift===0&&a.frames===b.frames&&exact===samples;
  return {
    sampleRate:a.sampleRate,channels,referenceFrames:a.frames,candidateFrames:b.frames,
    checkedFrames:overlap,overlapFraction:overlap/Math.max(a.frames,b.frames),
    alignmentSamples:best.shift,alignmentMs:1000*best.shift/a.sampleRate,
    rmsReference:Math.sqrt(signal2/samples),rmsCandidate:Math.sqrt(candidate2/samples),
    rmsError,maxAbsError,correlation:aligned.r,
    signalToErrorDb:snrDb,exactMatchingSamples:exact,checkedSamples:samples,
    exactParity,meaning:'Exact PCM16 sample parity only; does not certify NI DSP equivalence'
  };
}
function parseArguments(args){
  const values=new Map();
  for(let i=0;i<args.length;i++){
    const key=args[i];
    if(!['--reference','--vector','--out','--max-shift-ms','--report-only'].includes(key)||
       values.has(key))fail('Unknown or repeated argument: '+key);
    if(key==='--report-only'){values.set(key,true);continue;}
    if(i+1===args.length||args[i+1].startsWith('--'))fail('Missing value after '+key);
    values.set(key,args[++i]);
  }
  if(!values.has('--reference')||!values.has('--vector'))
    fail('Usage: --reference TRAKTOR.wav --vector VECTOR.wav [--max-shift-ms 30] [--out result.json] [--report-only]');
  return values;
}
async function run(){
  const p=parseArguments(process.argv.slice(2));
  const result=comparePcm16Wav(
    await readFile(p.get('--reference')),
    await readFile(p.get('--vector')),
    {maxShiftMs:p.has('--max-shift-ms')?Number(p.get('--max-shift-ms')):30}
  );
  const json=JSON.stringify({...result,referenceSource:'user-supplied licensed recording',
    candidateSource:'user-supplied VECTOR recording'},null,2)+'\n';
  if(p.has('--out'))await writeFile(p.get('--out'),json,{flag:'wx'});
  console.log(json);
  if(!result.exactParity&&!p.get('--report-only'))process.exitCode=2;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))
  run().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
