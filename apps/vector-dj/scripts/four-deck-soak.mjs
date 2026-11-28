// Opt-in 60-minute software soak. Four different synthesized frequency
// tracks are encoded to WAV/MP3/FLAC/AIFF by FFmpeg, then played/recorded
// via the real Electron AudioEngine. No copyrighted fixtures are bundled.
import {spawn,spawnSync} from 'node:child_process';
import {mkdir,stat,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const formats=['wav','mp3','flac','aiff'];
const tones={wav:220,mp3:330,flac:440,aiff:550};
const codecs={wav:'pcm_s16le',mp3:'libmp3lame',flac:'flac',aiff:'pcm_s16be'};
export function parseSoakArgs(args){
  const params=new Map();
  for(let i=0;i<args.length;i++){
    const key=args[i];
    if(!['--seconds','--out','--fixtures-only'].includes(key)||params.has(key))
      throw Error('Usage: [--seconds 3600] [--out DIR] [--fixtures-only]');
    if(key==='--fixtures-only'){params.set(key,true);continue;}
    const value=args[++i];if(!value)throw Error('Missing value after '+key);
    params.set(key,value);
  }
  const seconds=Number(params.get('--seconds')||3600);
  if(!Number.isInteger(seconds)||seconds<10||seconds>7200)
    throw Error('Duration must be from 10 to 7200 seconds.');
  return {
    seconds,out:path.resolve(params.get('--out')||path.join(project,'output','soak')),
    fixturesOnly:!!params.get('--fixtures-only')
  };
}
export function makeToneArgs(format,filename){
  if(!formats.includes(format))throw Error('Invalid synthetic input format');
  return [
    '-hide_banner','-loglevel','error','-nostdin','-n',
    '-f','lavfi','-i','sine=frequency='+tones[format]+':sample_rate=44100:duration=30',
    '-ac','2','-c:a',codecs[format],filename
  ];
}
async function run(){
  const opts=parseSoakArgs(process.argv.slice(2));
  await mkdir(opts.out,{recursive:true});
  const inputs={};
  for(const fmt of formats){
    const filename=path.join(opts.out,'synthetic-'+tones[fmt]+'hz.'+fmt);
    const cmd=spawnSync('ffmpeg',makeToneArgs(fmt,filename),{
      encoding:'utf8',timeout:120000,maxBuffer:500000
    });
    if(cmd.error||cmd.status!==0)
      throw Error('Failed to create '+fmt+' fixture: '+(cmd.error?.message||cmd.stderr||'exit '+cmd.status));
    const file=await stat(filename);
    if(!file.isFile()||file.size<128)
      throw Error('Synthetic input is missing or truncated: '+fmt);
    inputs[fmt]=filename;
  }
  await writeFile(path.join(opts.out,'soak-fixtures.json'),JSON.stringify({
    schema:1,kind:'generated-test-signals',generatedAt:new Date().toISOString(),
    codecs,frequenciesHz:tones,inputs,intendedSeconds:opts.seconds,
    warning:'Generated signals, not real licensed music. Cannot certify physical analog dropouts.'
  },null,2)+'\n',{flag:'wx'});
  if(opts.fixturesOnly){
    console.log('Created synthetic inputs in '+opts.out+'; no audio soak was run.');
    return;
  }
  const command=process.platform==='win32'?'npm.cmd':'npm';
  const args=['run','qa:fourdeck','--',...formats.flatMap(fmt=>['--'+fmt,inputs[fmt]]),
    '--seconds',String(opts.seconds),'--out',opts.out];
  const result=await new Promise((resolve,reject)=>{
    const child=spawn(command,args,{cwd:project,stdio:'inherit',
      shell:process.platform==='win32'});
    child.on('error',reject);
    child.on('exit',(code,signal)=>signal?reject(Error('QA interrupted by '+signal)):resolve(code));
  });
  if(result!==0)throw Error('Real Electron soak failed with exit code '+result);
  console.log('Software soak passed; verify four-deck-report.json and the hardware-limited evidence labels.');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))
  run().catch(error=>{console.error(error.stack||error.message);process.exitCode=1;});
