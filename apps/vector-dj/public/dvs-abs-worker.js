// Dedicated Worker: all VECTOR-ABS demod/CRC processing runs off the
// real-time AudioWorklet. No network, music uploads or proprietary decoders.
import {VectorAbsDecoder} from './dvs-abs-codec.js';
let decoder=null;
self.onmessage=event=>{
  const data=event.data;
  if(data?.type==='reset'){
    decoder=new VectorAbsDecoder({sampleRate:data.sampleRate});
    self.postMessage({type:'ready',source:'vector-abs-v1'});
  }else if(data?.type==='pcm'&&decoder){
    try{
      for(const packet of decoder.push(data.left,data.right)){
        if(packet.locked&&Math.abs(packet.rate)<=2)
          self.postMessage({type:'abs-position',...packet});
      }
    }catch{
      decoder.reset();
      self.postMessage({type:'abs-unlocked',reason:'Invalid stereo timecode PCM'});
    }
  }else if(data?.type==='stop')decoder=null;
};
