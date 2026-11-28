import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {stat,writeFile} from 'node:fs/promises';
import {execFileSync,spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const CODEC_CHECKS = {
  wav: codec => /^pcm_/.test(codec),
  mp3: codec => codec === 'mp3',
  flac: codec => codec === 'flac',
  aiff: codec => /^pcm_/.test(codec)
};
export function assessMediaProbe(probe, format) {
  const streams = Array.isArray(probe?.streams) ? probe.streams : [];
  const stream = streams.find(item => item.codec_type === 'audio');
  const duration = Number(probe?.format?.duration ?? stream?.duration);
  const channels = Number(stream?.channels);
  const sampleRate = Number(stream?.sample_rate);
  const codec = String(stream?.codec_name || '');
  const pass = !!stream && Number.isFinite(duration) && duration >= 1 &&
    Number.isInteger(channels) && channels >= 1 && channels <= 8 &&
    Number.isFinite(sampleRate) && sampleRate >= 8000 && sampleRate <= 192000 &&
    (!format || CODEC_CHECKS[format]?.(codec) === true);
  return {codec,channels,sampleRate,durationSeconds:duration,pass};
}
export function parseSilenceDetect(log) {
  const starts = [...log.matchAll(/silence_start:\s*(-?\d+(?:\.\d+)?)/g)].map(match => Number(match[1]));
  const ends = [...log.matchAll(/silence_end:\s*(\d+(?:\.\d+)?)\s*\|\s*silence_duration:\s*(\d+(?:\.\d+)?)/g)]
    .map(match => ({end:Number(match[1]),duration:Number(match[2])}));
  return {
    silentWindows:ends.map((item,i)=>({start:starts[i] ?? Math.max(0,item.end-item.duration),end:item.end,duration:item.duration})),
    unclosedSilenceStarts:starts.slice(ends.length)
  };
}
async function hashFile(filepath) {
  const hash = createHash('sha256');
  for await(const chunk of createReadStream(filepath)) hash.update(chunk);
  return hash.digest('hex');
}
function probeFile(filepath) {
  return JSON.parse(execFileSync('ffprobe',[
    '-v','error','-show_entries',
    'format=duration,size:stream=codec_type,codec_name,channels,sample_rate,duration',
    '-of','json',filepath
  ],{encoding:'utf8',timeout:30000,maxBuffer:2000000}));
}
export async function verifyMix({inputs,recording,seconds,silenceDetect=true}) {
  const formats = ['wav','mp3','flac','aiff'];
  if(!inputs || !formats.every(type=>typeof inputs[type]==='string' && inputs[type]))
    throw new Error('Provide one WAV, MP3, FLAC and AIFF input file');
  if(typeof recording!=='string'||!recording||!Number.isFinite(seconds)||seconds<5||seconds>14400)
    throw new Error('Provide an output recording and a duration of 5–14400 seconds');
  const sourceFiles = [];
  for(const format of formats) {
    const filepath=path.resolve(inputs[format]),info=await stat(filepath);
    if(!info.isFile())throw new Error('Input is not a file: '+format);
    sourceFiles.push({format,path:filepath,bytes:info.size,sha256:await hashFile(filepath),
      ...assessMediaProbe(probeFile(filepath),format)});
  }
  const outputPath=path.resolve(recording);
  const outputInfo=await stat(outputPath),output=assessMediaProbe(probeFile(outputPath));
  const durationWithinTolerance=output.pass && Math.abs(output.durationSeconds-seconds)<=Math.max(2,seconds*.02);
  let silenceDiagnostics={silentWindows:[],unclosedSilenceStarts:[]};
  if(silenceDetect){
    const result=spawnSync('ffmpeg',[
      '-hide_banner','-nostdin','-i',outputPath,
      '-af','silencedetect=noise=-50dB:d=0.10','-f','null','-'
    ],{encoding:'utf8',timeout:Math.max(120000,Math.ceil(seconds*1000*.5)),maxBuffer:8000000});
    if(result.error)throw result.error;
    if(result.status!==0)throw new Error('FFmpeg audio inspection failed');
    silenceDiagnostics=parseSilenceDetect(result.stderr||'');
  }
  const pass=sourceFiles.every(file=>file.pass) && output.pass && durationWithinTolerance && outputInfo.size>1024;
  return {
    schema:1,checkedAt:new Date().toISOString(),result:pass?'STRUCTURAL_PASS':'FAIL',
    expectedSeconds:seconds,expectedFormats:formats,inputs:sourceFiles,
    recording:{path:outputPath,bytes:outputInfo.size,sha256:await hashFile(outputPath),...output,durationWithinTolerance},
    silenceDiagnostics,
    qualityClaims:{fileDecode:'METADATA_ONLY',fourDeckPlayback:'NOT_VERIFIED',
      signalDropoutFree:'NOT_VERIFIED',hardwareLatency:'NOT_MEASURED',
      masterCueDrift:'NOT_MEASURED',recordingProvenance:'NOT_VERIFIED'},
    limits:'This report alone does not verify that the DJ application played each source, nor certify dropout-free hardware output.'
  };
}
async function cli(args) {
  const parameters=new Map();
  const valid=['--wav','--mp3','--flac','--aiff','--recording','--seconds','--report'];
  for(let i=0;i<args.length;i+=2){
    if(!valid.includes(args[i])||!args[i+1]||parameters.has(args[i]))
      throw new Error('Usage: --wav FILE --mp3 FILE --flac FILE --aiff FILE --recording FILE --seconds N [--report FILE]');
    parameters.set(args[i],args[i+1]);
  }
  const inputs=Object.fromEntries(['wav','mp3','flac','aiff'].map(x=>[x,parameters.get('--'+x)]));
  const report=await verifyMix({inputs,recording:parameters.get('--recording'),seconds:Number(parameters.get('--seconds'))});
  if(parameters.has('--report'))await writeFile(parameters.get('--report'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
  if(report.result!=='STRUCTURAL_PASS')process.exitCode=1;
}
if(process.argv[1] && fileURLToPath(import.meta.url)===path.resolve(process.argv[1]))
  cli(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=2;});
