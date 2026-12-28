// Overview and detail waveform painting for one deck.
import {waveformGridLines,waveformGridWindow,tempoMarkers} from './beatgrid.js';

export const CUE_COLORS={red:'#ff4d4d',orange:'#ff9f1c',yellow:'#ffd60a',green:'#3ddc84',aqua:'#2ec4e6',blue:'#4d7cff',purple:'#b07cff',pink:'#ff6fb5'};
const PHRASE_COLORS={intro:'#4b7bd1',verse:'#6a6f78',build:'#d9a520',drop:'#e0524a',break:'#3fa96b',outro:'#7a5fc0'};

export function createWaveformPainter({document,engine,devicePixelRatio=()=>globalThis.devicePixelRatio||1}){
  const $=(selector,root)=>root.querySelector(selector);
  function drawWave(d, index, audioTime=engine.ctx?.currentTime||0) {
    const canvas = $('.waveform', d.root), width = canvas.clientWidth, height = canvas.clientHeight, ratio = devicePixelRatio();
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) { canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio); }
    const c = canvas.getContext('2d'); c.setTransform(ratio,0,0,ratio,0,0); c.clearRect(0,0,width,height);
    const color = ['#a9e755','#62bbf4','#edb48b','#bba4f4'][index];
    const traktorAmplitudePalette=document.body.dataset.djSkin==='traktor';
    c.strokeStyle = '#28313b'; c.lineWidth=1;
    for (let i=1;i<8;i++) { c.beginPath();c.moveTo(width*i/8,0);c.lineTo(width*i/8,height);c.stroke(); }
    c.beginPath();c.moveTo(0,height/2);c.lineTo(width,height/2);c.stroke();
    if (!d.track) return;
    const deck = engine.decks[index], pos = deck.positionAtTime(audioTime), fraction = pos / d.track.duration, peaks = d.track.peaks || [];
    for(const phrase of d.phrases||[]){c.fillStyle=PHRASE_COLORS[phrase.name];c.fillRect(phrase.start/d.track.duration*width,height-4,Math.max(1,(phrase.end-phrase.start)/d.track.duration*width-1),4);}
    c.fillStyle='#ff8ad8';for(const v of d.track.vocals||[])c.fillRect(v.start/d.track.duration*width,0,Math.max(1,(v.end-v.start)/d.track.duration*width),3);
    if(d.track.mixPoint!=null){c.fillStyle='#ffffff';c.fillRect(d.track.mixPoint/d.track.duration*width,0,2,height);c.font='8px Consolas';c.fillText('MIX',d.track.mixPoint/d.track.duration*width+4,height-6);}
    if(d.track.bpm){
      const key=[d.track.bpm,d.track.gridAnchor,d.track.gridBeat,d.track.gridOverride,d.track.duration];
      if(!d.gridCache||key.some((v,i)=>v!==d.gridCache.key[i])||d.gridCache.tempos!==tempoMarkers(d.track))d.gridCache={key,tempos:tempoMarkers(d.track),lines:waveformGridLines(d.track,d.track.duration)};
      for(const line of d.gridCache.lines){const x=line.time/d.track.duration*width;c.strokeStyle=line.major?'#6d7b8a':'#303b46';c.beginPath();c.moveTo(x,0);c.lineTo(x,height);c.stroke();}
    }
    if (deck.loop) { c.fillStyle = color+'18'; c.fillRect(deck.loop.start/d.track.duration*width,0,(deck.loop.end-deck.loop.start)/d.track.duration*width,height); }
    for (let x=0;x<width;x+=3) {
      const peak = peaks[Math.floor(x / width * peaks.length)] || 0;
      // Traktor-themed colors are based on peak AMPLITUDE ONLY; they do not
      // pretend to be NI's frequency-domain Spectrum or RX Stems analysis.
      const visual = peak>.72?'#fb945f':peak>.42?'#e755ac':peak>.20?'#696afb':'#3ed4fa';
      c.fillStyle = traktorAmplitudePalette ? (x/width < fraction?visual:'#6e7480') :
        x/width < fraction ? color : ['#52693d','#355a73','#715643','#58496f'][index];
      const h = Math.max(1, peak * height * .9); c.fillRect(x, (height-h)/2,2,h);
    }
    d.track.cues.forEach((point, i) => { if (point == null) return; const x=point/d.track.duration*width;c.fillStyle=CUE_COLORS[d.track.cueColors?.[i]]||color;c.fillRect(x,0,CUE_COLORS[d.track.cueColors?.[i]]?2:1,height);c.font='8px Consolas';c.fillText(String(i+1),x+3,9); });
    if(Number.isFinite(d.cuePoint)){const x=Math.min(width-2,Math.max(0,d.cuePoint/d.track.duration*width));c.fillStyle='#ffad4d';c.fillRect(x,0,2,height);c.font='9px Consolas';c.fillText('CUE',x+3,height-3);}
    c.fillStyle='#f2f7ff';c.fillRect(Math.min(width-1,fraction*width),0,1,height);
  }
  function drawDetail(d,index,audioTime){
    const canvas=$('.detail-wave',d.root),width=canvas.clientWidth,height=canvas.clientHeight,ratio=devicePixelRatio();
    if(canvas.width!==Math.round(width*ratio)||canvas.height!==Math.round(height*ratio)){canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);}
    const c=canvas.getContext('2d');c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,width,height);if(!d.track||!width||!height)return;
    const deck=engine.decks[index],position=deck.positionAtTime(audioTime),span=d.detailSeconds||8,start=position-span/2,end=position+span/2,duration=deck.buffer.duration,peaks=d.detailPeaks||[],color=['#a9e755','#62bbf4','#edb48b','#bba4f4'][index];
    const traktorAmplitudePalette=document.body.dataset.djSkin==='traktor';
    if(deck.loop){const left=Math.max(0,(deck.loop.start-start)/span*width),right=Math.min(width,(deck.loop.end-start)/span*width);if(right>left){c.fillStyle=color+'18';c.fillRect(left,0,right-left,height);}}
    for(const line of waveformGridWindow(d.track,duration,start,end)){const x=(line.time-start)/span*width;c.strokeStyle=line.major?'#8594a4':'#394656';c.beginPath();c.moveTo(x,0);c.lineTo(x,height);c.stroke();}
    for(let x=0;x<width;x+=2){const at=start+x/width*span;if(at<0||at>=duration)continue;const first=Math.max(0,Math.floor(at/duration*peaks.length)),last=Math.min(peaks.length,Math.max(first+1,Math.ceil((at+2*span/width)/duration*peaks.length)));let peak=0;for(let i=first;i<last;i++)peak=Math.max(peak,peaks[i]||0);c.fillStyle=traktorAmplitudePalette?(at<position?(peak>.72?'#fb945f':peak>.42?'#e755ac':peak>.20?'#696afb':'#3ed4fa'):'#677486'):(at<position?color:['#52693d','#355a73','#715643','#58496f'][index]);const h=Math.max(1,peak*height*.88);c.fillRect(x,(height-h)/2,1.5,h);}
    d.track.cues.forEach((point,i)=>{if(point==null||point<start||point>end)return;const x=(point-start)/span*width;c.fillStyle=CUE_COLORS[d.track.cueColors?.[i]]||color;c.fillRect(x,0,CUE_COLORS[d.track.cueColors?.[i]]?2:1,height);c.font='8px Consolas';c.fillText(String(i+1),x+2,9);});
    if(Number.isFinite(d.cuePoint)&&d.cuePoint>=start&&d.cuePoint<=end){const x=(d.cuePoint-start)/span*width;c.fillStyle='#ffad4d';c.fillRect(x,0,2,height);c.font='9px Consolas';c.fillText('CUE',x+3,height-3);}
    c.fillStyle='#f2f7ff';c.fillRect(width/2,0,1,height);
  }
  return {drawWave,drawDetail};
}
