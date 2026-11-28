// Export already-decoded local stem buffers as 16-bit stereo PCM WAV.
// No network, no codec or cloud dependencies.
const MAX_FRAMES=44100*120;
export function encodeStemWav(buffer){
  if(!buffer||buffer.numberOfChannels!==2||!Number.isInteger(buffer.length)||
     buffer.length<1||buffer.length>MAX_FRAMES||
     !Number.isInteger(buffer.sampleRate)||buffer.sampleRate<8000||buffer.sampleRate>192000)
    throw Error('Choose a stereo stem up to 120 seconds.');
  const frames=buffer.length,rate=buffer.sampleRate,bytes=frames*4;
  const data=new Uint8Array(44+bytes),view=new DataView(data.buffer);
  const fourcc=(offset,value)=>{for(let i=0;i<4;i++)data[offset+i]=value.charCodeAt(i);};
  fourcc(0,'RIFF');view.setUint32(4,data.length-8,true);fourcc(8,'WAVE');
  fourcc(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);
  view.setUint16(22,2,true);view.setUint32(24,rate,true);
  view.setUint32(28,rate*4,true);view.setUint16(32,4,true);
  view.setUint16(34,16,true);fourcc(36,'data');view.setUint32(40,bytes,true);
  const left=buffer.getChannelData(0),right=buffer.getChannelData(1);
  if(left.length!==frames||right.length!==frames)throw Error('Broken decoded stem');
  for(let i=0;i<frames;i++){
    for(let ch=0;ch<2;ch++){
      const value=ch===0?left[i]:right[i];
      if(!Number.isFinite(value))throw Error('Stem contains invalid audio samples');
      const clamped=Math.max(-1,Math.min(1,value));
      view.setInt16(44+i*4+ch*2,clamped<0?Math.round(clamped*32768):Math.round(clamped*32767),true);
    }
  }
  return new Blob([data],{type:'audio/wav'});
}
