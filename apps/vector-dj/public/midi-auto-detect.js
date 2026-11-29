// Consent-based automatic recognition and restoration of user-LEARNED MIDI mappings.
// Official vendor device compatibility never means verified factory addresses.
import {TRAKTOR_CONTROLLER_PACKS,traktorLayout} from './traktor-mapping-packs.js';
import {REKORDBOX_CONTROLLER_PACKS,rekordboxLayout} from './rekordbox-mapping-packs.js';
export const AUTO_MIDI_FORMAT='vector-trusted-midi-controllers';
export const AUTO_MIDI_KEY='vector-midi-trusted-controllers-v1';
const MAX_DEVICES=16;
const clean=s=>String(s||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,'');
const normalize=s=>String(s||'').trim().replace(/\s+/g,' ').slice(0,160);
const modelRules=[
  ...TRAKTOR_CONTROLLER_PACKS.map(p=>({vendor:'traktor',...p,layout:traktorLayout(p.id)})),
  ...REKORDBOX_CONTROLLER_PACKS.map(p=>({vendor:'rekordbox',...p,layout:rekordboxLayout(p.id)}))
].map(p=>{
  const token=p.vendor==='traktor'?
    p.id.replace(/-mk(\d)/g,'mk$1').replace(/-/g,''):
    p.id.replace(/-/g,'');
  return {...p,token};
}).sort((a,b)=>b.token.length-a.token.length);
export function midiSignature(port){
  if(!port||typeof port.id!=='string'||!port.id)return null;
  const manufacturer=normalize(port.manufacturer);
  const name=normalize(port.portName||port.name);
  if(!name||name.length<3)return null;
  return clean(manufacturer)+'|'+clean(name);
}
export function identifyMidiController(port){
  if(!port||typeof port.id!=='string')return null;
  const label=clean([port.manufacturer,port.portName||port.name].filter(Boolean).join(' '));
  if(!label)return null;
  // Explicit model tokens: never select a revision from a generic series name.
  const candidates=modelRules.filter(p=>{
    let model=p.token;
    // Do not confuse DDJ-FLX6 with DDJ-FLX6-GT, or XDJ with CDJ.
    if(!label.includes(model))return false;
    if(p.vendor==='traktor'){
      return /nativeinstruments|traktor|kontrol/.test(label) ||
        /(s[23458]mk[123]|x1mk[123]|z1mk[12]|f1|z2|d2|mx2)/.test(model);
    }
    return true;
  });
  if(!candidates.length)return null;
  const longest=candidates[0],tied=candidates.filter(p=>p.token.length===longest.token.length);
  if(tied.length>1)return null;
  // Avoid identifying revision-less names as a precise unsupported revision.
  if(longest.vendor==='traktor'&&longest.id.includes('-mk')&&
    !label.includes(longest.id.replace('-mk','mk').replace(/-/g,'')))return null;
  const supported=longest.layout.length>0&&longest.status==='learn-required';
  return Object.freeze({
    id:longest.id,name:longest.name,library:longest.vendor,status:longest.status,
    softwareTargets:longest.layout.length,confidence:'port-name-only',
    learningSupported:supported,
    warning:'Port name is a suggestion, not VID/PID validation, factory MIDI addresses or physical certification.'
  });
}
function validRegistry(value){
  if(!value||value.format!==AUTO_MIDI_FORMAT||value.version!==1||
    !Array.isArray(value.devices)||value.devices.length>MAX_DEVICES)return false;
  return value.devices.every(row=>row&&typeof row.signature==='string'&&
    row.signature.length>3&&row.signature.length<=321&&
    typeof row.manufacturer==='string'&&typeof row.name==='string'&&
    Array.isArray(row.mappings)&&row.mappings.length>0&&row.mappings.length<=128&&
    typeof row.portId==='string'&&row.portId.length>0&&row.portId.length<=256);
}
export class TrustedMidiControllerStore {
  constructor({storage}={}){
    this.storage=storage;this.devices=[];
    try{
      const raw=storage?.getItem(AUTO_MIDI_KEY);
      if(raw&&raw.length<160000){
        const registry=JSON.parse(raw);
        if(validRegistry(registry))this.devices=registry.devices;
      }
    }catch{/* invalid/unavailable storage never authorizes auto mapping */}
  }
  persist(){
    try{this.storage?.setItem(AUTO_MIDI_KEY,JSON.stringify({
      format:AUTO_MIDI_FORMAT,version:1,devices:this.devices
    }));return true;}catch{return false;}
  }
  entry(port){const sig=midiSignature(port);
    return sig?this.devices.find(x=>x.signature===sig)||null:null;
  }
  matching(inputs,port){
    const sig=midiSignature(port);
    return sig!==null&&inputs.filter(x=>midiSignature(x)===sig).length===1;
  }
  trust(port,mappings){
    const sig=midiSignature(port);
    if(!sig)throw Error('Select a connected MIDI device with a stable manufacturer/model name.');
    const mine=mappings.filter(x=>x.deviceId===port.id);
    if(!mine.length)throw Error('Teach at least one REAL MIDI control before trusting this device.');
    if(mine.length>128)throw Error('Too many mapped controls.');
    const entry={signature:sig,manufacturer:normalize(port.manufacturer),
      name:normalize(port.portName||port.name),portId:port.id,mappings:mine};
    const previous=this.devices;
    this.devices=this.devices.filter(x=>x.signature!==sig);
    this.devices.push(entry);
    if(this.devices.length>MAX_DEVICES)this.devices.shift();
    if(!this.persist()){
      this.devices=previous;
      throw Error('Cannot save trusted MIDI mapping in local browser storage.');
    }
    return entry;
  }
  update(port,mappings){
    if(!this.entry(port))return false;
    const mine=mappings.filter(x=>x.deviceId===port.id);
    if(!mine.length){this.forget(port);return false;} // Deleted mappings must never resurrect.
    this.trust(port,mappings);return true;
  }
  forget(port){
    const sig=midiSignature(port);if(!sig)return false;
    const before=this.devices.length;
    this.devices=this.devices.filter(x=>x.signature!==sig);
    this.persist();return before!==this.devices.length;
  }
  restore(port,router,inputs){
    const saved=this.entry(port);
    if(!saved)throw Error('No user-verified learning profile exists for this device.');
    if(!this.matching(inputs,port))
      throw Error('Ambiguous or duplicate MIDI input identity. Select and verify manually.');
    if(router.learning)throw Error('Finish MIDI Learn before restoring a trusted mapping.');
    if(saved.portId!==port.id&&inputs.some(x=>x.id===saved.portId&&
       midiSignature(x)!==midiSignature(port)))
      throw Error('Previous port ID is now used by another controller. Refusing to overwrite its mapping.');
    // Validate all restored routes using the real router. Untrusted name strings do
    // not bypass the existing target/mode/duplicate/128-map checks.
    const rebind=saved.mappings.map(m=>({...m,deviceId:port.id,
      deviceName:[port.manufacturer,port.portName||port.name].filter(Boolean).join(' · ')}));
    // On port-id churn, remove old routes for exactly this remembered prior id.
    // Never remove routes of an unrelated attached controller.
    const oldSources=new Set(saved.mappings.map(m=>JSON.stringify([m.type,m.channel,m.number])));
    const keep=router.mappings.filter(m=>m.deviceId!==port.id&&
      !(m.deviceId===saved.portId&&oldSources.has(JSON.stringify([m.type,m.channel,m.number]))));
    const next=[...keep,...rebind];
    if(next.length>128)throw Error('Existing mappings + trusted controls exceed 128. Export a backup first.');
    const before=JSON.stringify(router.mappings);
    if(JSON.stringify(next)===before)return {changed:false,count:rebind.length};
    router.setMappings(next);
    saved.portId=port.id;saved.mappings=rebind;
    this.persist();
    return {changed:true,count:rebind.length};
  }
}
export function learnedCoverage(port,router,profile){
  const ids=new Set(router.mappings.filter(m=>m.deviceId===port?.id).map(m=>m.target));
  const targets=profile?.learningSupported?
    (profile.library==='traktor'?traktorLayout(profile.id):rekordboxLayout(profile.id)):[];
  return {mapped:ids.size,targetCount:targets.length,covered:targets.filter(x=>ids.has(x.target)).length,
    percent:targets.length?Math.round(100*targets.filter(x=>ids.has(x.target)).length/targets.length):null,
    meaning:'Percentage of suggested VECTOR software targets, NOT a physical controller compatibility certification.'};
}
