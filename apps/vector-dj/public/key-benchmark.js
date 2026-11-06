import {estimateMusicalKey} from './key-analysis.js';
import {keyRelationship,parseMusicalKey} from './harmonic-key.js';
const results=[],ctx=new OfflineAudioContext(1,1,48000),files=await (await fetch('/benchmark-manifest.json')).json();
for(const file of files){
 let row={id:file.id,reference:file.reference};try{if(!parseMusicalKey(file.reference))throw new Error('Unsupported reference key.');const response=await fetch(`/benchmark-media/${encodeURIComponent(file.id)}.mp3`);if(!response.ok)throw new Error('Audio unavailable.');const data=await response.arrayBuffer(),buffer=await ctx.decodeAudioData(data),start=performance.now(),result=await estimateMusicalKey(buffer);row={...row,duration:buffer.duration,suggestion:result?.key??null,relationship:result?keyRelationship(file.reference,result.key):'abstained',elapsedMs:Math.round(performance.now()-start),score:result?.score??null,margin:result?.margin??null};}catch(error){row.error=error.message;}
 results.push(row);console.log('VECTOR_KEY_BENCH_PROGRESS:'+JSON.stringify(row));await new Promise(resolve=>setTimeout(resolve,0));
}
console.log('VECTOR_KEY_BENCH_RESULT:'+JSON.stringify(results));
