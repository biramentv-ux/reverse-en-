// VECTOR-ABS-1: clean-room, original 48k stereo audio timecode.
// NO compatibility with Serato Noisemap, Traktor, rekordbox or xwax media.
// Two- or four-cycle quadrature FSK per 48-sample symbol. A frame encodes
// sync16 + absolute media counter32 + CRC8 => 56ms position intervals at 1x.
// Needs native line-in/cut control media for physical use; synthetic test only.
export const ABS_RATE=48000,ABS_SYMBOL=48,ABS_SYNC=0xd35a,ABS_BITS=56;
export const ABS_FRAME_SAMPLES=ABS_SYMBOL*ABS_BITS,ABS_MAX_MS=3600000;
export const ABS_MAX_COUNTER=Math.floor(ABS_MAX_MS/56);
const tableCache=new Map();
function waves(n){
  let table=tableCache.get(n);if(table)return table;
  table=[2,4].map(cycles=>{
    const sin=new Float64Array(n),cos=new Float64Array(n);
    for(let i=0;i<n;i++){const angle=2*Math.PI*cycles*i/n;sin[i]=Math.sin(angle);cos[i]=Math.cos(angle);}
    return {sin,cos};
  });
  tableCache.set(n,table);return table;
}
export function crc8(sequence){
  if(!Number.isInteger(sequence)||sequence<0||sequence>0xffffffff)throw RangeError('Invalid sequence');
  let crc=0xa7;
  for(let i=3;i>=0;i--){
    crc^=(sequence>>>i*8)&255;
    for(let j=0;j<8;j++)crc=(crc&128)?((crc<<1)^7)&255:(crc<<1)&255;
  }
  return crc;
}
export function absFrameBits(counter){
  if(!Number.isInteger(counter)||counter<0||counter>ABS_MAX_COUNTER)
    throw RangeError('VECTOR-ABS counter exceeds one-hour control-media limit.');
  const bits=new Uint8Array(ABS_BITS);
  for(let i=0;i<16;i++)bits[i]=(ABS_SYNC>>>(15-i))&1;
  for(let i=0;i<32;i++)bits[16+i]=(counter>>>(31-i))&1;
  const crc=crc8(counter);
  for(let i=0;i<8;i++)bits[48+i]=(crc>>>(7-i))&1;
  return bits;
}
export function generateVectorAbs({firstCounter=0,frames=8,amplitude=.24}={}){
  if(!Number.isInteger(frames)||frames<1||frames>300||
     !Number.isInteger(firstCounter)||firstCounter<0||
     firstCounter+frames-1>ABS_MAX_COUNTER||
     !Number.isFinite(amplitude)||amplitude<.08||amplitude>.8)
    throw Error('Invalid VECTOR-ABS generator parameters.');
  const left=new Float32Array(frames*ABS_FRAME_SAMPLES),right=new Float32Array(left.length);
  const table=waves(ABS_SYMBOL);
  for(let f=0;f<frames;f++){
    const bits=absFrameBits(firstCounter+f);
    for(let b=0;b<ABS_BITS;b++){
      const {sin,cos}=table[bits[b]],start=(f*ABS_BITS+b)*ABS_SYMBOL;
      for(let i=0;i<ABS_SYMBOL;i++){
        left[start+i]=amplitude*sin[i];right[start+i]=amplitude*cos[i];
      }
    }
  }
  return {left,right,sampleRate:ABS_RATE};
}
function demodulate(left,right,start,length){
  const table=waves(length);
  const energies=[0,0];let rms=0,leftPower=0,rightPower=0,cross=0;
  for(let channel=0;channel<2;channel++){
    const {sin,cos}=table[channel];
    let ls=0,lc=0,rs=0,rc=0;
    for(let i=0;i<length;i++){
      const l=left[start+i],r=right[start+i];
      if(!Number.isFinite(l)||!Number.isFinite(r)||Math.abs(l)>.98||Math.abs(r)>.98)return null;
      ls+=l*sin[i];lc+=l*cos[i];rs+=r*sin[i];rc+=r*cos[i];
      if(channel===0){rms+=l*l+r*r;leftPower+=l*l;rightPower+=r*r;cross+=l*r;}
    }
    energies[channel]=(ls*ls+lc*lc+rs*rs+rc*rc)/(length*length);
  }
  const strong=Math.max(...energies),weak=Math.min(...energies);
  if(rms/(2*length)<.001||leftPower<.35*rightPower||
     rightPower<.35*leftPower||Math.abs(cross)>Math.sqrt(leftPower*rightPower)*.50||
     strong<.001||strong<weak*2.25)return null;
  return {bit:energies[1]>energies[0]?1:0,certainty:1-weak/strong};
}
function decodeBits(bits,start,reversed){
  if(start+ABS_BITS>bits.length)return null;
  const at=i=>bits[reversed?start+ABS_BITS-1-i:start+i];
  for(let i=0;i<16;i++)if(at(i)!==((ABS_SYNC>>>(15-i))&1))return null;
  let counter=0;
  for(let i=16;i<48;i++)counter=(counter*2+at(i))>>>0;
  if(counter>ABS_MAX_COUNTER)return null;
  let checksum=0;for(let i=48;i<56;i++)checksum=checksum*2+at(i);
  return crc8(counter)===checksum?counter:null;
}
export class VectorAbsDecoder{
  constructor({sampleRate=ABS_RATE,candidates=[
    48,48/1.02,48/.98,48/1.05,48/.95,48/1.10,48/.90,48/1.15,48/.85
  ]}={}){
    if(sampleRate!==ABS_RATE||!Array.isArray(candidates)||!candidates.length||
       candidates.length>16||candidates.some(n=>!Number.isFinite(n)||n<32||n>72))
      throw Error('VECTOR-ABS needs 48k stereo and bounded input pitch candidates.');
    this.candidates=[...new Set(candidates)];this.reset();
  }
  reset(){
    this.left=new Float32Array(0);this.right=new Float32Array(0);
    this.base=0;this.locked=false;this.last=null;this.samples=0;
    this.recentByCounter=new Map();
  }
  push(left,right){
    if(!(left instanceof Float32Array)||!(right instanceof Float32Array)||
       left.length!==right.length||left.length>8192)
      throw Error('VECTOR-ABS expects matching Float32 stereo PCM blocks <= 8192 frames.');
    if(!left.length)return [];
    const total=this.left.length+left.length;
    const lhs=new Float32Array(total),rhs=new Float32Array(total);
    lhs.set(this.left);lhs.set(left,this.left.length);
    rhs.set(this.right);rhs.set(right,this.right.length);
    const drop=Math.max(0,total-12000);
    this.left=drop?lhs.slice(drop):lhs;this.right=drop?rhs.slice(drop):rhs;
    this.base+=drop;this.samples+=left.length;
    if(this.left.length<ABS_BITS*35)return [];
    const matches=[];
    const candidates=this.last?.locked?[this.last.symbolFrames]:this.candidates;
    for(const length of candidates)for(let offset=0;offset<Math.ceil(length);offset++){
      const bits=[],confidence=[];
      for(let k=0;;k++){
        const start=Math.round(offset+k*length);
        const end=Math.round(offset+(k+1)*length);
        if(end>this.left.length)break;
        const value=demodulate(this.left,this.right,start,end-start);
        bits.push(value?.bit??-1);confidence.push(value?.certainty??0);
      }
      for(let k=0;k+ABS_BITS<=bits.length;k++){
        const forward=decodeBits(bits,k,false);
        const backward=forward===null?decodeBits(bits,k,true):null;
        const counter=forward??backward;
        if(counter===null)continue;
        const quality=confidence.slice(k,k+ABS_BITS).reduce((s,v)=>s+v,0)/ABS_BITS;
        if(quality<.77)continue;
        const ending=this.base+Math.round(offset+(k+ABS_BITS)*length);
        matches.push({source:'vector-abs-v1',counter,positionMs:counter*56,
          rate:(forward!==null?1:-1)*ABS_SYMBOL/length,
          direction:forward!==null?'forward':'reverse',quality,
          endFrame:ending,symbolFrames:length});
      }
    }
    matches.sort((a,b)=>a.endFrame-b.endFrame||b.quality-a.quality||
      Math.abs(a.symbolFrames-48)-Math.abs(b.symbolFrames-48));
    const out=[];
    for(const packet of matches){
      const key=packet.counter+':'+packet.direction;
      const seen=this.recentByCounter.get(key);
      if(seen!==undefined&&Math.abs(seen-packet.endFrame)<ABS_FRAME_SAMPLES*3)continue;
      this.recentByCounter.set(key,packet.endFrame);
      const previous=this.last;
      this.locked=false;
      if(previous){
        const jump=packet.counter-previous.counter;
        const physical=packet.endFrame-previous.endFrame;
        const sign=packet.direction==='forward'?1:-1;
        if(packet.direction===previous.direction&&jump*sign>=1&&jump*sign<=4&&
           physical>0&&physical<15000){
          this.locked=true;
          packet.rate=sign*Math.max(.5,Math.min(2,Math.abs(jump*ABS_FRAME_SAMPLES/physical)));
        }
      }
      packet.locked=this.locked;
      this.last=packet;out.push(packet);
    }
    if(this.recentByCounter.size>1000)this.recentByCounter.clear();
    if(!out.length&&this.last?.locked&&
       this.base+this.left.length-this.last.endFrame>ABS_FRAME_SAMPLES*3){
      // A changed playback speed or needle jump needs fresh CRC acquisition,
      // never extrapolation from the last valid absolute position.
      this.last.locked=false;this.locked=false;
    }
    return out;
  }
}
export function encodeVectorAbsWav({firstCounter=0,frames=40}={}){
  const {left,right}=generateVectorAbs({firstCounter,frames});
  const bytes=new Uint8Array(44+left.length*4),view=new DataView(bytes.buffer);
  function text(i,value){for(const c of value)bytes[i++]=c.charCodeAt(0);}
  text(0,'RIFF');view.setUint32(4,bytes.length-8,true);text(8,'WAVE');
  text(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);
  view.setUint16(22,2,true);view.setUint32(24,ABS_RATE,true);
  view.setUint32(28,ABS_RATE*4,true);view.setUint16(32,4,true);
  view.setUint16(34,16,true);text(36,'data');view.setUint32(40,left.length*4,true);
  for(let i=0;i<left.length;i++){
    view.setInt16(44+i*4,Math.round(left[i]*32767),true);
    view.setInt16(46+i*4,Math.round(right[i]*32767),true);
  }
  return bytes;
}
