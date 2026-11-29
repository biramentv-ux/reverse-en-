// Independent VECTOR master loudness control using existing Web Audio limiter.
// Not iZotope Ozone, not true-peak oversampled limiting, no Ozone presets.
export const MASTER_MAX_KEY='vector-master-max-v1';
export function validateMasterMax(value){
  if(!value||typeof value.enabled!=='boolean'||!['transparent','punch'].includes(value.character)||
     !Number.isFinite(value.boost)||value.boost<0||value.boost>12||
     !Number.isFinite(value.ceiling)||value.ceiling< -12||value.ceiling> -.3)
    throw Error('Invalid master maximizer settings');
  return {enabled:value.enabled,character:value.character,
    boost:value.boost,ceiling:value.ceiling};
}
export const DEFAULT_MASTER_MAX=Object.freeze({
  enabled:false,character:'transparent',boost:0,ceiling:-1
});
export function readMasterMax(storage){
  try{const text=storage?.getItem(MASTER_MAX_KEY);if(text)return validateMasterMax(JSON.parse(text));}
  catch{}
  return {...DEFAULT_MASTER_MAX};
}
export class MasterMaximizer{
  constructor(engine){
    if(!engine?.ctx||!engine?.master||!engine?.limiter)
      throw Error('Web Audio master and compressor required');
    this.engine=engine;
    this.state={...DEFAULT_MASTER_MAX};
    this.apply();
  }
  configure(options){
    this.state=validateMasterMax({...this.state,...options});
    this.apply();
    return {...this.state};
  }
  apply(){
    const {engine}=this,{ctx,limiter,master}=engine,now=ctx.currentTime;
    const {enabled,boost,ceiling,character}=this.state;
    const drive=enabled?Math.pow(10,boost/20):1;
    const set=(param,value)=>{
      param.cancelScheduledValues(now);param.setTargetAtTime(value,now,.015);
    };
    set(master.gain,engine.masterLevel*drive);
    set(limiter.threshold,enabled?ceiling:-3);
    set(limiter.knee,enabled?0:0);
    set(limiter.ratio,enabled?(character==='punch'?20:16):20);
    set(limiter.attack,enabled?(character==='punch'?.002:.004):.003);
    set(limiter.release,enabled?(character==='punch'?.09:.22):.15);
  }
}
