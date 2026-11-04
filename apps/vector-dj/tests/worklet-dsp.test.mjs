import test from 'node:test';
import assert from 'node:assert/strict';
// Execute the shipped processor's real DSP. Only the host's worklet registration
// and message port are substituted; no signal processing is mocked.
test('Shipped worklet preserves stereo pitch at both tempo limits and emits finite audio',async t=>{
  const names=['AudioWorkletProcessor','registerProcessor','sampleRate'];
  const old=new Map(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));let Processor;
  globalThis.sampleRate=48000;
  globalThis.AudioWorkletProcessor=class {constructor(){this.messages=[];this.port={postMessage:message=>this.messages.push(message)};}};
  globalThis.registerProcessor=(name,type)=>{assert.equal(name,'orbit-pitch-processor');Processor=type;};
  t.after(()=>{for(const [name,descriptor] of old)if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];});
  await import('../public/vendor/soundtouch-2.1.1/orbit-pitch-processor.js');
  assert.deepEqual(Processor.parameterDescriptors.map(p=>p.name),['pitch','pitchSemitones','playbackRate']);
  const neutral={pitch:new Float32Array([1]),pitchSemitones:new Float32Array([0]),playbackRate:new Float32Array([1])};
  const runtime=new Processor({processorOptions:{interpolationStrategy:'linear'}});
  const logs=[],info=console.info;console.info=(...args)=>logs.push(args);t.after(()=>{console.info=info;});
  const processRuntime=()=>{
    const input=Float32Array.from({length:128},(_,i)=>.1*Math.sin(i/10)),output=[new Float32Array(128),new Float32Array(128)];
    assert.equal(runtime.process([[input,input]],[output],neutral),true);assert.ok(output.every(channel=>channel.every(Number.isFinite)));
  };
  for(const strategy of ['linear','lanczos','not-registered']){
    runtime.port.onmessage({data:{type:'set-interpolation-strategy',strategy}});processRuntime();
  }
  runtime.port.onmessage({data:{type:'set-interpolation-strategy-params',params:{}}});processRuntime();
  runtime.port.onmessage({data:{type:'set-stretch-parameters',params:{overlapMs:12,quickSeek:false}}});processRuntime();
  assert.ok(logs.some(args=>String(args[0]).includes('Failed to switch')));
  const fallback=new Processor({processorOptions:{interpolationStrategy:'unknown'}});assert.equal(fallback.process([],[[]],neutral),true);
  assert.ok(logs.some(args=>String(args[0]).includes('falling back')||args.some(arg=>String(arg).includes('falling back'))));
  console.info=info;
  for(const type of ['fifo','circular']){
    const silent=new Processor({processorOptions:{sampleBufferType:type}});
    assert.equal(silent.process([],[[]],neutral),true);
    assert.equal(silent.process([[]],[[new Float32Array(128)]],neutral),true);
    silent.port.onmessage({data:{type:'set-stretch-parameters',params:{sequenceMs:30,seekWindowMs:10,overlapMs:8,quickSeek:true}}});
    for(let block=0;block<80;block++){
      const output=new Float32Array(512);silent.process([[new Float32Array(512)]],[[output]],neutral);
      assert.ok(output.every(value=>value===0),'Silent input produced non-zero samples');
    }
    silent.port.onmessage({data:{type:'ignored-message'}});
  }
  for(const rate of [.84,1,1.16]){
    const processor=new Processor({processorOptions:{stretchParameters:{sequenceMs:30,seekWindowMs:10,overlapMs:8,quickSeek:false}}});
    const params={pitch:new Float32Array([1]),pitchSemitones:new Float32Array([0]),playbackRate:new Float32Array([rate])};
    let squares=0,count=0,crossings=0,previous=0,rightSquares=0;
    for(let block=0;block<1000;block++){
      const left=Float32Array.from({length:128},(_,i)=>.2*Math.sin(2*Math.PI*440*rate*(block*128+i)/48000));
      const right=Float32Array.from(left,value=>value*.5),out=[new Float32Array(128),new Float32Array(128)];
      assert.equal(processor.process([[left,right]],[out],params),true);
      assert.ok(out.every(channel=>channel.every(Number.isFinite)));
      if(block>200)for(let i=0;i<128;i++){const value=out[0][i];squares+=value*value;rightSquares+=out[1][i]**2;if(previous<=0&&value>0)crossings++;previous=value;count++;}
    }
    const hz=crossings*48000/count,rms=Math.sqrt(squares/count);
    assert.ok(Math.abs(hz-440)<5,`rate ${rate}: ${hz} Hz`);assert.ok(rms>.05&&rms<.2,`rate ${rate}: RMS ${rms}`);
    assert.ok(Math.abs(Math.sqrt(rightSquares/squares)-.5)<.02,'Stereo channel ratio changed');assert.ok(processor.messages.some(m=>m.type==='metrics'));
  }
});
