// Non-destructive single-file audio edit: trim + fades -> standalone PCM WAV.
// Original user audio remains unmodified; no remote service, no proprietary DSP.
export function validateEditRange(buffer,start,end,fadeIn=0,fadeOut=0){
  const rate=Number(buffer?.sampleRate),length=Number(buffer?.length);
  const channels=Number(buffer?.numberOfChannels);
  if(!Number.isInteger(rate)||rate<8000||rate>192000||
     !Number.isInteger(length)||length<1||![1,2].includes(channels)||
     !buffer?.getChannelData)throw Error('Select a decoded mono/stereo audio track.');
  const duration=length/rate,s=Number(start),e=Number(end),
    fi=Number(fadeIn),fo=Number(fadeOut);
  if(!Number.isFinite(s)||!Number.isFinite(e)||s<0||e>duration||e<=s)
    throw Error('Select a valid start and end within the track.');
  if(e-s>120||e-s<1/rate)throw Error('Export between one sample and 120 seconds.');
  if(!Number.isFinite(fi)||!Number.isFinite(fo)||fi<0||fo<0||fi>30||fo>30||
     fi+fo>e-s)throw Error('Fades must fit in the selected segment, each no longer than 30s.');
  return {rate,length,channels,from:Math.floor(s*rate),
    to:Math.min(length,Math.ceil(e*rate)),fadeInFrames:Math.round(fi*rate),
    fadeOutFrames:Math.round(fo*rate)};
}
export function renderEditWav(buffer,start,end,fadeIn=0,fadeOut=0){
  const plan=validateEditRange(buffer,start,end,fadeIn,fadeOut);
  const {rate,channels,from,to,fadeInFrames,fadeOutFrames}=plan;
  const frames=to-from;
  if(frames*4>100*1024*1024)throw Error('Selected WAV exceeds the render memory budget.');
  const source=Array.from({length:channels},(_,ch)=>buffer.getChannelData(ch));
  if(source.some(data=>!data||data.length<to))throw Error('Invalid source audio channels.');
  const bytes=new ArrayBuffer(44+frames*4),view=new DataView(bytes);
  const tag=(at,text)=>{for(let i=0;i<text.length;i++)view.setUint8(at+i,text.charCodeAt(i));};
  tag(0,'RIFF');view.setUint32(4,bytes.byteLength-8,true);
  tag(8,'WAVE');tag(12,'fmt ');view.setUint32(16,16,true);
  view.setUint16(20,1,true);view.setUint16(22,2,true);
  view.setUint32(24,rate,true);view.setUint32(28,rate*4,true);
  view.setUint16(32,4,true);view.setUint16(34,16,true);
  tag(36,'data');view.setUint32(40,frames*4,true);
  for(let i=0;i<frames;i++){
    const gainIn=fadeInFrames>0?Math.min(1,i/fadeInFrames):1;
    const gainOut=fadeOutFrames>0?Math.min(1,(frames-1-i)/fadeOutFrames):1;
    const gain=Math.max(0,Math.min(gainIn,gainOut));
    for(let channel=0;channel<2;channel++){
      const v=source[Math.min(channel,channels-1)][from+i]*gain;
      if(!Number.isFinite(v))throw Error('The source audio has non-finite samples.');
      const clamped=Math.max(-1,Math.min(1,v));
      view.setInt16(44+i*4+channel*2,Math.round(clamped*(clamped<0?32768:32767)),true);
    }
  }
  return new Blob([bytes],{type:'audio/wav'});
}
export const EDIT_FILE_LIMIT=64*1024*1024;
export function validateEditFile(file){
  if(!file||typeof file.arrayBuffer!=='function'||!Number.isFinite(file.size)||
     file.size<1||file.size>EDIT_FILE_LIMIT)
    throw Error('Choose an audio file between 1 byte and 64 MiB.');
  if(!/\.(?:wav|aiff?|mp3|flac|m4a|ogg)$/i.test(file.name||''))
    throw Error('Choose an audio file in a format supported by your browser.');
  return true;
}
