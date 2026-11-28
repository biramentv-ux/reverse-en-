import {beatPhase,trackGrid} from './beatgrid.js';

// Adaptive, explicitly opt-in control plane. Keeps a loaded four-deck group
// phase/tempo-aligned after a seek, loop wrap, or tempo marker change.
// This may reschedule an audio source. It is NOT a gapless sample-domain PLL.
export function assessSyncDrift({leaderPosition,leaderRate,leaderGrid,
  followerPosition,followerRate,followerGrid,toleranceMs=20}){
  if(![leaderPosition,leaderRate,followerPosition,followerRate,toleranceMs].every(Number.isFinite)||
    leaderRate<=0||followerRate<=0||toleranceMs<0||!leaderGrid||!followerGrid)
    throw Error('Invalid adaptive sync state.');
  const lead=trackGrid(leaderGrid,leaderPosition),follow=trackGrid(followerGrid,followerPosition);
  if(!Number.isFinite(lead.bpm)||lead.bpm<=0||
     !Number.isFinite(follow.bpm)||follow.bpm<=0)
    throw Error('The decks have invalid beatgrid data.');
  const desiredRate=leaderRate*lead.bpm/follow.bpm;
  if(desiredRate<.84-1e-9||desiredRate>1.16+1e-9)
    return {supported:false,reason:'tempo-range',desiredRate};
  const leaderPhase=beatPhase(leaderPosition,lead.bpm,lead.anchor);
  const followerPhase=beatPhase(followerPosition,follow.bpm,follow.anchor);
  const phase=((followerPhase-leaderPhase+1.5)%1)-.5;
  const phaseErrorMs=Math.abs(phase)*60/(lead.bpm*leaderRate)*1000;
  const rateError=Math.abs(desiredRate-followerRate);
  return {supported:true,phaseErrorMs,rateError,desiredRate,
    needsCorrection:phaseErrorMs>toleranceMs||rateError>.0015};
}
export class AdaptiveSyncSupervisor {
  constructor({engine,getTracks,getLeaderIndex,onUpdate=()=>{},
    toleranceMs=20,cooldownSeconds=1}={}){
    if(!engine||typeof getTracks!=='function'||typeof getLeaderIndex!=='function')
      throw Error('Adaptive sync needs an engine and four-deck state.');
    this.engine=engine;this.getTracks=getTracks;this.getLeaderIndex=getLeaderIndex;
    this.onUpdate=onUpdate;this.toleranceMs=toleranceMs;this.cooldownSeconds=cooldownSeconds;
    this.enabled=false;this.lastCorrection=-Infinity;
    this.stats={checks:0,corrections:0,skipped:0,unsupported:0,lastError:null};
  }
  start(){this.enabled=true;this.lastCorrection=-Infinity;}
  stop(){this.enabled=false;}
  tick(){
    if(!this.enabled||!this.engine.ctx||!Number.isFinite(this.engine.ctx.currentTime))
      return null;
    const now=this.engine.ctx.currentTime;
    const states=this.getTracks(),leaderIndex=this.getLeaderIndex();
    const leaderState=states?.[leaderIndex],leader=this.engine.decks?.[leaderIndex];
    if(!leaderState?.track||!leader?.buffer||!leader.playing)return null;
    const lp=leader.positionAtTime(now),lr=leader.rateAtTime(now);
    const actions=[];
    this.stats.checks++;
    for(let i=0;i<this.engine.decks.length;i++){
      if(i===leaderIndex)continue;
      const state=states[i],deck=this.engine.decks[i];
      if(!state?.track||!deck?.buffer||!deck.playing)continue;
      if(this.engine.tempoFollows?.has(deck))continue;
      try{
        const drift=assessSyncDrift({
          leaderPosition:lp,leaderRate:lr,leaderGrid:leaderState.track,
          followerPosition:deck.positionAtTime(now),followerRate:deck.rateAtTime(now),
          followerGrid:state.track,toleranceMs:this.toleranceMs
        });
        if(!drift.supported){this.stats.unsupported++;continue;}
        if(drift.needsCorrection)actions.push({index:i,grid:state.track,errorMs:drift.phaseErrorMs});
      }catch(error){this.stats.skipped++;this.stats.lastError=String(error.message||error);}
    }
    if(!actions.length)return {corrected:0};
    if(now-this.lastCorrection<this.cooldownSeconds){
      this.stats.skipped+=actions.length;return {corrected:0,reason:'cooldown'};
    }
    try{
      this.engine.syncBatch(actions.map(({index,grid})=>({index,grid})),
        leaderState.track,leaderIndex);
      this.lastCorrection=now;this.stats.corrections+=actions.length;
      this.onUpdate({corrected:actions.length,
        maximumDetectedPhaseMs:Math.max(...actions.map(a=>a.errorMs)),
        at:now});
      return {corrected:actions.length};
    }catch(error){
      this.lastCorrection=now;this.stats.lastError=String(error.message||error);
      this.onUpdate({error:this.stats.lastError,at:now});
      return {corrected:0,reason:'unsupported-transition'};
    }
  }
}
