import {TRAKTOR_CONTROLLER_PACKS} from './traktor-mapping-packs.js';
import {ledState} from './controller-hardware.js';

// One hardware profile per NI catalog model; no fictitious factory HID
// offsets, NHL motor output or multi-channel audio routing.
export const HARDWARE_QA_FORMAT='vector-ni-hardware-qa-v1';
export const HARDWARE_QA_KEY='vector-ni-qa-local-v1';
export const HARDWARE_GATES=Object.freeze([
  Object.freeze({id:'identity',name:'Exact device identity / firmware'}),
  Object.freeze({id:'hid-buttons',name:'Native HID transport / SHIFT / pad input'}),
  Object.freeze({id:'jog-touch',name:'Jog touch / direction / scratch latency'}),
  Object.freeze({id:'led-output',name:'Physical LED feedback / color'}),
  Object.freeze({id:'display',name:'Physical display pixels / metadata'}),
  Object.freeze({id:'motor-haptics',name:'Motorized jog / haptic feedback'}),
  Object.freeze({id:'audio-master',name:'WASAPI or ASIO master output channels'}),
  Object.freeze({id:'audio-cue',name:'Independent cue / headphone channels'}),
  Object.freeze({id:'disconnect',name:'USB disconnect / reconnect / fail-safe'}),
  Object.freeze({id:'physical-soak',name:'30-minute physical-device soak test'})
]);
const GATES=new Set(HARDWARE_GATES.map(x=>x.id));
const MODELS=new Set(TRAKTOR_CONTROLLER_PACKS.map(x=>x.id));
const clean=s=>typeof s==='string'?s.trim().slice(0,240):'';
const safeVersion=s=>typeof s==='string'&&s.length<=80&&
  /^[a-zA-Z0-9.()_+ -]*$/.test(s);
export function niHardwareCatalog(){
  return TRAKTOR_CONTROLLER_PACKS.map(p=>Object.freeze({
    id:p.id,name:p.name,inputMode:p.status==='native-protocol-required'?
      'native-hid-required':'midi-learn-or-native-hid',
    factoryHidMap:false,factoryNhlMap:false,
    certifiedMotor:false,verifiedAudioCue:false,physicalQa:false,
    note:'Source catalog only. No device-specific factory HID/NHL bytes or physical approval.'
  }));
}
export function validateHardwareObservation(input){
  if(!input||!MODELS.has(input.modelId)||!GATES.has(input.gate)||
     !['pass','fail','blocked'].includes(input.result)||
     !safeVersion(input.firmware)||!input.firmware.trim()||
     typeof input.note!=='string'||input.note.length>240||
     typeof input.source!=='string'||input.source!=='operator-measured'||
     typeof input.measuredAt!=='string'||!/^\d{4}-\d\d-\d\d$/.test(input.measuredAt)||
     input.vendorId!==6092||!Number.isInteger(input.productId)||
     input.productId<0||input.productId>65535)
    throw Error('Hardware observation requires a known NI model, exact USB VID/PID, firmware and measured result.');
  if(input.result==='pass'&&!clean(input.note))
    throw Error('A passing physical hardware observation must include test evidence notes.');
  return Object.freeze({modelId:input.modelId,gate:input.gate,result:input.result,
    firmware:input.firmware.trim(),note:clean(input.note),source:'operator-measured',
    measuredAt:input.measuredAt,vendorId:6092,productId:input.productId});
}
export class NiHardwareQaStore{
  constructor({storage}={}){
    this.storage=storage;this.records=[];
    try{
      const raw=storage?.getItem(HARDWARE_QA_KEY);
      if(!raw||raw.length>32000)return;
      const data=JSON.parse(raw);
      if(data?.format!==HARDWARE_QA_FORMAT||data.version!==1||
         !Array.isArray(data.records)||data.records.length>180)return;
      this.records=data.records.map(validateHardwareObservation);
    }catch{this.records=[];} // Malformed storage must not claim certification.
  }
  record(row){
    const observed=validateHardwareObservation(row),prior=this.records;
    this.records=[...this.records.filter(x=>!(x.modelId===observed.modelId&&
      x.productId===observed.productId&&x.firmware===observed.firmware&&
      x.gate===observed.gate)),observed].slice(-180);
    try{
      if(!this.storage)throw Error('Browser local storage unavailable');
      this.storage.setItem(HARDWARE_QA_KEY,JSON.stringify({
        format:HARDWARE_QA_FORMAT,version:1,records:this.records}));
    }catch(error){this.records=prior;throw Error('Could not persist local physical QA observation');}
    return observed;
  }
  forModel(modelId,productId=null,firmware=null){
    return this.records.filter(x=>x.modelId===modelId&&
      (productId===null||x.productId===productId)&&
      (firmware===null||x.firmware===firmware));
  }
  report(modelId,productId=null,firmware=null){
    if(!MODELS.has(modelId))throw Error('Unknown NI hardware model');
    const model=niHardwareCatalog().find(x=>x.id===modelId);
    const observations=this.forModel(modelId,productId,firmware);
    const byGate=new Map(observations.map(x=>[x.gate,x]));
    const gates=HARDWARE_GATES.map(g=>({
      ...g,operatorResult:byGate.get(g.id)?.result||'not-tested',
      evidence:byGate.get(g.id)?.note||''
    }));
    return Object.freeze({
      format:HARDWARE_QA_FORMAT,version:1,model,productId,firmware,
      gates,operatorPass:gates.filter(x=>x.operatorResult==='pass').length,
      tested:gates.filter(x=>x.operatorResult!=='not-tested').length,
      independentlyVerified:false,manufacturerCertified:false,
      realMotorOutputEnabled:false,realHidDisplayOutputEnabled:false,
      multiChannelCueRoutingVerified:false,
      warning:'Operator observations do not establish factory NHL or 100% physical certification.'
    });
  }
}
// UI-only motor/display/LED simulation: no sendReport or hardware commands.
// An intentionally neutral default prevents false "motor-ready" claims.
export function previewNativeFeedback(document,{rpm=33.333,deck='a'}={}){
  if(!['a','b','c','d'].includes(deck)||!Number.isFinite(rpm)||
     rpm<0||rpm>45)throw Error('Virtual platter preview requires deck A-D and 0–45 RPM');
  const play=ledState(document,'deck.'+deck+'.play');
  const pfl=ledState(document,'deck.'+deck+'.pfl');
  return Object.freeze({
    format:'vector-native-feedback-preview-v1',deck,
    leds:{play,pfl},platterRpm:play===true?rpm:0,
    display:'DECK '+deck.toUpperCase()+' · '+(play===true?'PLAY':
      play===false?'PAUSED':'STATE UNKNOWN'),
    motorOutputSent:false,hidOutputSent:false,audioOutputChanged:false,
    warning:'UI simulation only: NI proprietary output report IDs and motor driver are not verified.'
  });
}
