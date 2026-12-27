// Captures an exact span of audio-clock frames from its input and posts it back once.
class VectorLoopRecorder extends AudioWorkletProcessor{
  constructor({processorOptions:{startFrame,frames}}){
    super();this.start=startFrame;this.frames=frames;this.data=[new Float32Array(frames),new Float32Array(frames)];this.done=false;
  }
  process([input]){
    if(this.done)return false;
    const block=128,from=Math.max(0,this.start-currentFrame),at=currentFrame+from-this.start;
    if(from<block){
      const count=Math.min(block-from,this.frames-at);
      for(let side=0;side<2;side++){const channel=input[side]??input[0];if(channel&&count>0)this.data[side].set(channel.subarray(from,from+count),at);}
      if(at+count>=this.frames){this.done=true;this.port.postMessage(this.data,this.data.map(c=>c.buffer));return false;}
    }
    return true;
  }
}
registerProcessor('vector-loop-recorder',VectorLoopRecorder);
