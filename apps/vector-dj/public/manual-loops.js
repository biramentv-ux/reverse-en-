import {quantizeTrackPosition,trackGrid} from './beatgrid.js';
export function mountManualLoop(root,{getDeck,getTrack,onChange=()=>{},onError=()=>{}}) {
  let start=null;
  const panel=document.createElement('div');panel.className='manual-loop';
  const input=document.createElement('button'),output=document.createElement('button'),reloop=document.createElement('button'),half=document.createElement('button'),double=document.createElement('button'),status=document.createElement('output');
  input.type=output.type=reloop.type='button';input.textContent='IN';output.textContent='OUT';reloop.textContent='RELOOP';
  input.setAttribute('aria-label','Set manual loop IN');output.setAttribute('aria-label','Set manual loop OUT');status.setAttribute('aria-label','Manual loop IN position');
  reloop.setAttribute('aria-label','Recall last loop');input.disabled=output.disabled=reloop.disabled=true;
  half.type=double.type='button';half.textContent='½ LOOP';double.textContent='2× LOOP';half.setAttribute('aria-label','Halve active loop');double.setAttribute('aria-label','Double active loop');half.disabled=double.disabled=true;
  const refresh=()=>{status.textContent=start===null?'Set IN, then OUT':`IN ${start.toFixed(3)} s`;};
  const position=()=>{const deck=getDeck(),track=getTrack();if(!deck?.buffer||!track)throw new Error('Load a track first.');return track.quantize&&track.bpm?quantizeTrackPosition(track,deck.position(),deck.buffer.duration):deck.position();};
  input.onclick=()=>{try{const deck=getDeck(),point=position();if(point>=deck.buffer.duration)throw new Error('Loop IN must be before the track end.');start=point;refresh();}catch(error){onError(error);}};
  output.onclick=()=>{try{if(start===null)throw new Error('Set loop IN first.');const end=position();if(end-start<.01)throw new Error('Loop OUT must be at least 10 ms after IN.');const region={start,end},deck=getDeck(),previous=deck.source;if(!deck.setLoopRegion(region,{restart:true}))throw new Error('Loop is outside the loaded audio.');onChange(previous);}catch(error){onError(error);}};
  reloop.onclick=()=>{try{const deck=getDeck(),previous=deck.source;if(!deck.reloop())throw new Error('Create or recall a loop first.');onChange(previous);}catch(error){onError(error);}};
  for(const [button,factor] of [[half,.5],[double,2]])button.onclick=()=>{try{const deck=getDeck(),previous=deck.source;if(!deck.resizeLoop(factor))throw new Error('No active loop or resized loop is outside the audio.');onChange(previous);}catch(error){onError(error);}};
  // Fine move of one loop edge: 1/32 beat when the track has a BPM, otherwise 10 ms.
  const nudges=[['IN ◀','start',-1],['IN ▶','start',1],['OUT ◀','end',-1],['OUT ▶','end',1]].map(([label,edge,direction])=>{
    const button=document.createElement('button');button.type='button';button.className='loop-nudge';button.textContent=label;button.disabled=true;
    button.setAttribute('aria-label',`Move loop ${edge==='start'?'IN':'OUT'} ${direction<0?'earlier':'later'}`);
    button.onclick=()=>{try{
      const deck=getDeck(),track=getTrack();if(!deck?.loop||!track)throw new Error('No active loop.');
      const bpm=trackGrid(track,deck.loop[edge]).bpm,step=bpm?60/bpm/32:.01,region={...deck.loop};region[edge]+=direction*step;
      region.start=Math.max(0,region.start);region.end=Math.min(deck.buffer.duration,region.end);
      if(region.end-region.start<.01)throw new Error('The loop cannot be shorter than 10 ms.');
      const previous=deck.source;if(!deck.setLoopRegion(region,{wrap:true}))throw new Error('Could not move the loop edge.');onChange(previous);
    }catch(error){onError(error);}};
    return button;
  });
  panel.append(input,output,reloop,half,double,...nudges,status);root.append(panel);refresh();
  return {reset(){start=null;refresh();}};
}
