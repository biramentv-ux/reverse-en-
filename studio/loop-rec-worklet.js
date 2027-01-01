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
// Streams the master as 16-bit stereo PCM. It can wait for the first audible frame before it keeps anything.
const BLOCK=8192;
class VectorWavTap extends AudioWorkletProcessor{
  constructor({processorOptions:{waitForSignal=false,threshold=.003}={}}){
    super();this.waiting=waitForSignal;this.threshold=threshold;this.data=new Int16Array(BLOCK*2);this.frames=0;this.done=false;
    this.port.onmessage=({data})=>{
      if(data==='split'){this.flush();this.port.postMessage({split:true});}
      if(data==='stop'){this.flush();this.done=true;this.port.postMessage({done:true});}
    };
  }
  flush(){if(!this.frames)return;const pcm=this.data.slice(0,this.frames*2);this.frames=0;this.port.postMessage({pcm},[pcm.buffer]);}
  process([input]){
    if(this.done)return false;
    const left=input[0],right=input[1]??input[0];if(!left)return true;
    for(let i=0;i<left.length;i++){
      if(this.waiting){if(Math.abs(left[i])<this.threshold&&Math.abs(right[i])<this.threshold)continue;this.waiting=false;this.port.postMessage({signal:true});}
      for(const [side,sample] of [[0,left[i]],[1,right[i]]]){const v=Math.max(-1,Math.min(1,sample));this.data[this.frames*2+side]=v<0?v*32768:v*32767;}
      if(++this.frames===BLOCK)this.flush();
    }
    return true;
  }
}
registerProcessor('vector-wav-tap',VectorWavTap);
