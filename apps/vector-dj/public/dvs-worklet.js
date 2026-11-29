import {QuadratureSignalMeter} from './dvs-lab.js';
// Input-only analysis, zeroed output. Never route control vinyl into headphones/master.
// No Serato NoiseMap decoding; generic two-channel quadrature diagnostic ONLY.
class VectorDvsDiagnosticProcessor extends AudioWorkletProcessor {
  constructor(){
    super();
    this.meter=new QuadratureSignalMeter(sampleRate);
    this.active=true;
    this.absOn=false;this.absOffset=0;
    this.absLeft=new Float32Array(2048);this.absRight=new Float32Array(2048);
    this.port.onmessage=event=>{
      if(event.data?.type==='stop'){this.active=false;this.absOn=false;this.meter.reset();}
      if(event.data?.type==='abs-mode'){
        this.absOn=!!event.data.enabled;this.absOffset=0;this.meter.reset();
      }
    };
  }
  process(inputs,outputs){
    for(const output of outputs)for(const channel of output)channel.fill(0);
    if(!this.active)return false;
    const channels=inputs[0];
    if(channels?.length>=2){
      if(this.absOn&&sampleRate===48000){
        for(let i=0;i<channels[0].length;i++){
          this.absLeft[this.absOffset]=channels[0][i];
          this.absRight[this.absOffset]=channels[1][i];
          if(++this.absOffset===this.absLeft.length){
            const left=this.absLeft,right=this.absRight;
            this.port.postMessage({type:'abs-pcm',left,right},
              [left.buffer,right.buffer]);
            this.absLeft=new Float32Array(2048);
            this.absRight=new Float32Array(2048);
            this.absOffset=0;
          }
        }
        return true;
      }
      const packet=this.meter.push(channels[0],channels[1]);
      if(packet)this.port.postMessage({type:'signal',...packet});
    }else if(channels?.length===1){
      // Mono or duplicated input must not appear to be a valid control tone.
      const packet=this.meter.push(channels[0],channels[0]);
      if(packet)this.port.postMessage({type:'signal',...packet,valid:false,reason:'mono-input'});
    }
    return true;
  }
}
registerProcessor('vector-dvs-diagnostic-v1',VectorDvsDiagnosticProcessor);
