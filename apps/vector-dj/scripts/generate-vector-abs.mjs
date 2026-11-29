#!/usr/bin/env node
// ORIGINAL VECTOR-ABS-1 media generator. No copyrighted/third-party timecode.
// Be safe: never connect a control tone to PA speakers or audience monitors.
import {open} from 'node:fs/promises';
import {resolve} from 'node:path';
import {encodeVectorAbsWav,ABS_FRAME_SAMPLES,ABS_RATE,ABS_MAX_COUNTER} from '../public/dvs-abs-codec.js';
function parse(args){
 const obj={};
 for(let i=0;i<args.length;i++){
   const key=args[i];
   if(!['--out','--seconds','--start-seconds'].includes(key)||!args[i+1]||key in obj)
     throw Error('Usage: node scripts/generate-vector-abs.mjs --out control.wav --seconds 60 [--start-seconds 0]');
   obj[key]=args[++i];
 }
 if(!obj['--out']||!/^[0-9]+$/.test(obj['--seconds']||'' )||
    (obj['--start-seconds']&&!/^[0-9]+$/.test(obj['--start-seconds'])))
   throw Error('Select an output path and integer seconds.');
 const seconds=Number(obj['--seconds']),start=Number(obj['--start-seconds']||0);
 if(!Number.isSafeInteger(seconds)||seconds<1||seconds>3600||
    !Number.isSafeInteger(start)||start<0||start>3550||start+seconds>3600)
   throw Error('VECTOR-ABS duration and start must fit the one-hour maximum.');
 const first=Math.floor(start*1000/56);
 const count=Math.ceil(seconds*1000/56);
 if(first+count-1>ABS_MAX_COUNTER)throw Error('Timecode frame counter outside supported media.');
 const output=resolve(obj['--out']);
 if(!/\.wav$/i.test(output))throw Error('Expected .wav output.');
 return {output,first,count};
}
async function main(){
 const {output,first,count}=parse(process.argv.slice(2));
 const file=await open(output,'wx'); // Never overwrite an existing recording.
 try{
   const header=new Uint8Array(encodeVectorAbsWav({firstCounter:first,frames:1}).slice(0,44));
   const view=new DataView(header.buffer);
   view.setUint32(4,36+count*ABS_FRAME_SAMPLES*4,true);
   view.setUint32(40,count*ABS_FRAME_SAMPLES*4,true);
   await file.write(header);
   for(let i=0;i<count;i+=160){
     const frames=Math.min(160,count-i);
     const wav=encodeVectorAbsWav({firstCounter:first+i,frames});
     await file.write(wav.subarray(44));
   }
   console.log(JSON.stringify({schema:'vector-abs-generator-v1',frames:count,
     durationSeconds:count*ABS_FRAME_SAMPLES/ABS_RATE,bytes:44+count*ABS_FRAME_SAMPLES*4,
     source:'original-vector-abs-1',mediaReady:true,
     vendorTimecodeCompatible:false},null,2));
 }finally{await file.close();}
}
main().catch(()=>{console.error('VECTOR-ABS generator failed: invalid input or output path.');process.exitCode=2;});
