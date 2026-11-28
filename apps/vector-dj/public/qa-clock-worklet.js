// Audio-thread callback continuity probe used ONLY by the real Electron
// acceptance harness. A passing result never proves physical DAC output.
class VectorClockHealth extends AudioWorkletProcessor {
  constructor(){
    super();
    this.lastFrame=null;this.lastLength=0;this.blocks=0;this.frames=0;
    this.discontinuities=0;this.maxUnexpectedJump=0;this.nextReport=48000;
    this.port.onmessage=event=>{
      if(event.data?.type==='snapshot')this.postReport();
    };
  }
  postReport(){
    this.port.postMessage({type:'clock-health',blocks:this.blocks,frames:this.frames,
      discontinuities:this.discontinuities,maxUnexpectedJump:this.maxUnexpectedJump});
    this.nextReport=this.frames+48000;
  }
  process(inputs,outputs){
    const block=outputs[0]?.[0]?.length||128;
    const frame=currentFrame;
    if(this.lastFrame!==null){
      const expected=this.lastFrame+this.lastLength;
      if(frame!==expected){
        this.discontinuities++;
        this.maxUnexpectedJump=Math.max(this.maxUnexpectedJump,Math.abs(frame-expected));
      }
    }
    this.lastFrame=frame;this.lastLength=block;this.frames+=block;this.blocks++;
    for(const bus of outputs)for(const channel of bus)channel.fill(0);
    if(this.frames>=this.nextReport)this.postReport();
    return true;
  }
}
registerProcessor('vector-clock-health',VectorClockHealth);
