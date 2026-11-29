import {QuadratureSignalMeter} from './dvs-lab.js';
// Input-only analysis, zeroed output. Never route control vinyl into headphones/master.
// No Serato NoiseMap decoding; generic two-channel quadrature diagnostic ONLY.
class VectorDvsDiagnosticProcessor extends AudioWorkletProcessor {
  constructor(){
    super();
    this.meter=new QuadratureSignalMeter(sampleRate);
    this.active=true;
    this.port.onmessage=event=>{
      if(event.data?.type==='stop'){this.active=false;this.meter.reset();}
    };
  }
  process(inputs,outputs){
    for(const output of outputs)for(const channel of output)channel.fill(0);
    if(!this.active)return false;
    const channels=inputs[0];
    if(channels?.length>=2){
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
