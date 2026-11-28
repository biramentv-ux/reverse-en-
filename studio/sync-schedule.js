import {beatPhase,trackGrid} from './beatgrid.js';

// Plans beat-aligned tempo changes in audio-clock time. It does not start or
// alter a deck; callers must invalidate a plan after transport changes.
export function planTempoFollow({leader,follower,leaderPosition,followerPosition,leaderRate=1,startTime=0,horizon=30}){
  if(![leaderPosition,followerPosition,leaderRate,startTime,horizon].every(Number.isFinite)||leaderPosition<0||followerPosition<0||leaderRate<=0||startTime<0||horizon<=0||horizon>3600)throw new Error('Invalid sync schedule input.');
  if(!Number.isFinite(leader?.duration)||!Number.isFinite(follower?.duration)||leaderPosition>=leader.duration||followerPosition>=follower.duration)throw new Error('Both tracks need valid remaining audio.');
  const end=startTime+horizon,events=[];let time=startTime,lp=leaderPosition,fp=followerPosition;
  const markers=track=>{const grid=trackGrid(track,0),source=track.rekordbox?.tempos||[];if(!grid.dynamic&&!track.gridOverride&&source.length>1)throw new Error('Unsupported variable beatgrid.');return grid.dynamic?source.map(m=>Number(String(m.Inizio).replace(',','.'))):[];};
  const lm=markers(leader),fm=markers(follower);
  for(let step=0;step<10000&&time<end-1e-9;step++){
    const lg=trackGrid(leader,lp+1e-9),fg=trackGrid(follower,fp+1e-9);
    if(!Number.isFinite(lg.bpm)||lg.bpm<=0||!Number.isFinite(fg.bpm)||fg.bpm<=0)throw new Error('Both decks need valid beatgrids.');
    const phaseError=Math.abs(beatPhase(lp,lg.bpm,lg.anchor)-beatPhase(fp,fg.bpm,fg.anchor));if(Math.min(phaseError,1-phaseError)>1e-6)throw new Error('Deck beat phases must already be aligned.');
    const rate=leaderRate*lg.bpm/fg.bpm;if(rate<.84-1e-9||rate>1.16+1e-9)return {events,stopped:'tempo-range',at:time};
    events.push({time,rate,followerBpm:fg.bpm,leaderPosition:lp,followerPosition:fp});
    const ln=lm.find(x=>x>lp+1e-8),fn=fm.find(x=>x>fp+1e-8),ld=ln===undefined?Infinity:(ln-lp)/leaderRate,fd=fn===undefined?Infinity:(fn-fp)/rate,remaining=Math.min((leader.duration-lp)/leaderRate,(follower.duration-fp)/rate),dt=Math.min(ld,fd,remaining,end-time);
    if(!Number.isFinite(dt)||dt<=0)throw new Error('Invalid sync transition.');
    if(time+dt>=end-1e-9)return {events,stopped:'horizon',at:end};
    if(remaining<=dt+1e-9)return {events,stopped:'end-of-track',at:time+dt};
    // XML markers may be off the preceding beat grid. Seamless following
    // cannot be promised at such a discontinuity without a phase jump.
    const aligned=(pos,anchor,bpm)=>Math.abs((pos-anchor)*bpm/60-Math.round((pos-anchor)*bpm/60))<1e-6;
    if(ld<=dt+1e-8&&!aligned(ln,lg.anchor,lg.bpm)||fd<=dt+1e-8&&!aligned(fn,fg.anchor,fg.bpm))return {events,stopped:'phase-discontinuity',at:time+dt};
    lp+=dt*leaderRate;fp+=dt*rate;time+=dt;
  }
  throw new Error('Too many sync transitions.');
}
