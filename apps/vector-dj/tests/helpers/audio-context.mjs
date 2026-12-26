// Scheduling double only: these tests make no claim about rendered audio quality.
class Param {
  constructor(){this.value=0;this.events=[];}
  setTargetAtTime(value,time,constant){this.value=value;this.events.push({value,time,constant});}
  setValueAtTime(value,time){this.value=value;this.events.push({value,time});}
  linearRampToValueAtTime(value,time){this.value=value;this.events.push({value,time,ramp:true});}
  cancelScheduledValues(time){this.events=this.events.filter(e=>e.time<time);}
}
class Node {
  constructor(){this.connections=[];for(const key of ['gain','frequency','Q','threshold','knee','ratio','attack','release','delayTime','playbackRate'])this[key]=new Param();}
  connect(...target){this.connections.push(target);return target[0];}
  disconnect(){this.connections=[];}
  start(...args){this.started=args;}
  stop(time){this.stopped=time;}
}
export class SchedulingContext {
  constructor(){this.currentTime=0;this.sampleRate=48000;this.state='running';this.destination=new Node();this.sources=[];this.audioWorklet={addModule:async()=>{}};}
  async resume(){}
  createGain(){return new Node();}
  createDynamicsCompressor(){return new Node();}
  createAnalyser(){return new Node();}
  createMediaStreamDestination(){const node=new Node();node.stream={};return node;}
  createChannelMerger(){return new Node();}
  createChannelSplitter(){return new Node();}
  createBiquadFilter(){return new Node();}
  createDelay(){return new Node();}
  createConvolver(){return new Node();}
  createOscillator(){return new Node();}
  createWaveShaper(){return new Node();}
  createBufferSource(){const node=new Node();this.sources.push(node);return node;}
  createBuffer(channels,length,sampleRate){const data=Array.from({length:channels},()=>new Float32Array(length));return {numberOfChannels:channels,length,sampleRate,duration:length/sampleRate,getChannelData:i=>data[i],copyToChannel:(values,i,offset=0)=>data[i].set(values,offset)};}
}
