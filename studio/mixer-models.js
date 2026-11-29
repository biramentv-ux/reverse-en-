// Independent approximations of six EQ curves and three filter responses.
// These names are reference categories, NOT NI/Allen & Heath/Pioneer DSP clones.
export const EQ_MODELS=Object.freeze({
  Classic:{low:250,mid:1000,midQ:.7,hiMid:2400,high:4000,range:12},
  P600:{low:180,mid:1050,midQ:.85,hiMid:2600,high:4200,range:12},
  NUO:{low:220,mid:1200,midQ:1.15,hiMid:3000,high:4500,range:11},
  Xone:{low:170,mid:550,midQ:.9,hiMid:2600,high:5500,range:12},
  'Z ISO':{low:220,mid:920,midQ:1.35,hiMid:2900,high:4400,range:12},
  P800:{low:260,mid:1500,midQ:.95,hiMid:3500,high:5000,range:12}
});
export const FILTER_MODELS=Object.freeze({
  Ladder:{q:2.2,stages:2,depth:1.8},
  Xone:{q:.6,stages:1,depth:1.1},
  Z:{q:1.05,stages:2,depth:1.5}
});
const exists=(map,key)=>Object.prototype.hasOwnProperty.call(map,key);
export function validateMixerModels(value){
  if(!value||!exists(EQ_MODELS,value.eq)||!exists(FILTER_MODELS,value.filter)||
     !Array.isArray(value.positions)||value.positions.length!==4||
     value.positions.some(v=>typeof v!=='number'||!Number.isFinite(v)||v< -1||v>1)||
     !Array.isArray(value.midHigh)||value.midHigh.length!==4||
     value.midHigh.some(v=>typeof v!=='number'||!Number.isFinite(v)||v< -24||v>12))
    throw Error('Invalid mixer model preferences');
  return {eq:value.eq,filter:value.filter,positions:[...value.positions],midHigh:[...value.midHigh]};
}
export const DEFAULT_MIXER_MODELS=Object.freeze({
  eq:'Classic',filter:'Xone',positions:[0,0,0,0],midHigh:[0,0,0,0]
});
export const MIXER_MODELS_KEY='vector-mixer-models-v1';
export function readMixerModels(storage){
  try{const raw=storage?.getItem(MIXER_MODELS_KEY);if(raw)return validateMixerModels(JSON.parse(raw));}
  catch{}
  return validateMixerModels(DEFAULT_MIXER_MODELS);
}
export function applyMixerModel(deck,state,index){
  const valid=validateMixerModels(state),profile=EQ_MODELS[valid.eq],filter=FILTER_MODELS[valid.filter];
  if(!Number.isInteger(index)||index<0||index>=4)throw RangeError('Invalid mixer channel');
  if(!deck?.midHigh||!deck?.modeFilter1||!deck?.modeFilter2)throw Error('Mixer audio nodes are missing');
  const now=deck.ctx.currentTime;
  const move=(p,v)=>{p.cancelScheduledValues(now);p.setTargetAtTime(v,now,.015);};
  move(deck.low.frequency,profile.low);move(deck.mid.frequency,profile.mid);
  move(deck.mid.Q,profile.midQ);move(deck.midHigh.frequency,profile.hiMid);
  move(deck.high.frequency,profile.high);
  move(deck.midHigh.gain,valid.eq==='Xone'?valid.midHigh[index]:0);
  const pos=valid.positions[index],abs=Math.abs(pos);
  const active=abs>.005;
  const type=pos<0?'lowpass':'highpass';
  deck.modeFilter1.type=active?type:'allpass';
  deck.modeFilter2.type=active&&filter.stages===2?type:'allpass';
  const cutoff=!active?14000:pos<0?
    Math.max(65,19000*Math.pow(.008,abs*filter.depth)):
    Math.min(13000,20*Math.pow(600,abs*filter.depth));
  move(deck.modeFilter1.frequency,cutoff);
  move(deck.modeFilter2.frequency,cutoff);
  move(deck.modeFilter1.Q,filter.q);move(deck.modeFilter2.Q,filter.q*.65);
  return {eq:valid.eq,filter:valid.filter,position:pos,hiMid:valid.midHigh[index],cutoff};
}
