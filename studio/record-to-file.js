// Bounded, sequential browser MediaRecorder chunk writer for hour-long sets.
// File System Access API is supported only in eligible secure-context browsers.
export class StreamingRecorderSink{
  constructor(writable,{maxPendingBytes=32*1024*1024}={}){
    if(!writable||typeof writable.write!=='function'||typeof writable.close!=='function')
      throw Error('A writable output file is required.');
    this.writable=writable;this.maxPendingBytes=maxPendingBytes;
    this.pendingBytes=0;this.bytes=0;this.chunks=0;
    this.chain=Promise.resolve();this.error=null;this.closed=false;
  }
  append(blob){
    if(this.closed||this.error)throw this.error||new Error('Recording output is closed');
    if(!blob?.size)return;
    if(!Number.isFinite(blob.size)||blob.size<0||
       blob.size>this.maxPendingBytes||
       this.pendingBytes+blob.size>this.maxPendingBytes){
      this.error=new Error('Recording file writer is too slow: pending chunks exceed memory limit.');
      throw this.error;
    }
    this.pendingBytes+=blob.size;
    this.chain=this.chain.then(async()=>{
      const data=await blob.arrayBuffer();
      await this.writable.write(data);
      this.bytes+=blob.size;this.chunks++;
      this.pendingBytes-=blob.size;
    }).catch(error=>{this.error=error;throw error;});
    this.chain.catch(()=>{}); // The final close awaits this exact failure.
  }
  async finish(){
    if(this.closed)throw Error('Recording file already finalized');
    this.closed=true;
    await this.chain;
    if(this.error)throw this.error;
    if(!this.bytes)throw Error('No audio chunks were recorded.');
    await this.writable.close();
    return {bytes:this.bytes,chunks:this.chunks};
  }
  async abort(){
    this.closed=true;
    try{await this.chain;}catch{}
    try{await this.writable.abort?.();}catch{}
  }
}
// Stereo 16-bit PCM chunks (interleaved Int16Array) to a WAV file.
export function wavBlob(chunks,sampleRate){
  const bytes=chunks.reduce((sum,chunk)=>sum+chunk.byteLength,0),header=new DataView(new ArrayBuffer(44));
  const text=(at,value)=>{for(let i=0;i<value.length;i++)header.setUint8(at+i,value.charCodeAt(i));};
  text(0,'RIFF');header.setUint32(4,36+bytes,true);text(8,'WAVE');text(12,'fmt ');header.setUint32(16,16,true);
  header.setUint16(20,1,true);header.setUint16(22,2,true);header.setUint32(24,sampleRate,true);header.setUint32(28,sampleRate*4,true);
  header.setUint16(32,4,true);header.setUint16(34,16,true);text(36,'data');header.setUint32(40,bytes,true);
  return new Blob([header.buffer,...chunks],{type:'audio/wav'});
}
