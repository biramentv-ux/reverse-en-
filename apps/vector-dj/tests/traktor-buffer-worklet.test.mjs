import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const script=new URL('../public/traktor-buffer-worklet.js',import.meta.url);
const modes=['LaserSlicer','Bass-o-Matic','Strrretch (Slow)','Strrretch (Fast)','Digital LoFi','Beatmasher 2','Reverse Grain','Turntable FX','Transpose Stretch',
 'BeatSlicer Buffer','Auto Bouncer','Bouncer'];
async function fixture(){
  let Processor,registered;
  const scriptBody=await readFile(script,'utf8');
  vm.runInNewContext(scriptBody,{
    sampleRate:2000,
    AudioWorkletProcessor:class{
      constructor(){this.port={onmessage:null,postMessage(){}};}
    },
    registerProcessor(name,cls){registered=name;Processor=cls;},
    Float32Array,Set,Math,Number,Error
  });
  assert.equal(registered,'vector-traktor-buffer');
  return Processor;
}
test('All twelve specialty effects have independent real-time AudioWorklet modes',async()=>{
 const Processor=await fixture();
 for(const mode of modes){
   const dsp=new Processor({processorOptions:{mode}});
   dsp.port.onmessage({data:{type:'configure',mode,params:[.5,.65,.82],bpm:300}});
   dsp.port.onmessage({data:{type:'trigger'}});
   let nonzero=0,different=0,checked=0;
   for(let block=0;block<64;block++){
     const input=[new Float32Array(128),new Float32Array(128)];
     const output=[new Float32Array(128),new Float32Array(128)];
     for(let i=0;i<128;i++){
       const index=block*128+i;
       const sample=Math.sin(index*.031)*(0.3+0.7*Math.sin(index*.00091));
       input[0][i]=sample;
       input[1][i]=sample*.75;
     }
     assert.equal(dsp.process([[...input]],[[...output]]),true);
     for(let i=0;i<128;i++){
       assert.ok(Number.isFinite(output[0][i]),mode);
       assert.ok(Number.isFinite(output[1][i]),mode);
       if(block>40){checked++;
         if(Math.abs(output[0][i])>1e-4)nonzero++;
         if(Math.abs(output[0][i]-input[0][i])>.005)different++;
       }
     }
   }
   assert.ok(checked>0);
   assert.ok(nonzero>checked*.1,'effect must emit real audio: '+mode);
   assert.ok(different>checked*.1,'effect must alter captured audio: '+mode);
 }
});
test('Buffer effect passes audio through while disabled, trigger and release reset safely',async()=>{
 const Processor=await fixture();
 const effect=new Processor({processorOptions:{mode:'Beatmasher 2'}});
 const input=[new Float32Array(128).fill(.17),new Float32Array(128).fill(-.32)];
 const output=[new Float32Array(128),new Float32Array(128)];
 assert.equal(effect.process([input],[output]),true);
 assert.equal(output[0][0],input[0][0]);
 assert.equal(output[1][127],input[1][127]);
 effect.port.onmessage({data:{type:'trigger'}});
 assert.equal(effect.process([input],[output]),true);
 assert.equal(effect.enabled,true);
 effect.port.onmessage({data:{type:'release'}});
 assert.equal(effect.enabled,false);
 assert.equal(effect.samples,null);
 assert.equal(effect.process([input],[output]),true);
 assert.equal(output[0][90],input[0][90]);
});
