import {TRAKTOR_CONTROLLER_PACKS} from './traktor-mapping-packs.js';
import {matchRekordboxControllerName} from './rekordbox-mapping-packs.js';

// Device names are a hint, not proof of factory MIDI addresses or HID support.
const compact=value=>String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const safeName=input=>String(input?.name||'').slice(0,300);
const PROFILE_KEY='vector-midi-auto-profiles-v1';
const MAX_PROFILES=64;

export function detectMidiController(input){
  const name=safeName(input),normalized=compact(name);
  if(!normalized)return null;
  const rekordbox=matchRekordboxControllerName(name);
  if(rekordbox)return {brand:'rekordbox',id:rekordbox.id,name:rekordbox.name,
    status:rekordbox.status,verifiedFactoryMap:false};
  const niHint=/traktor|kontrol|native\s*instruments/i.test(name);
  if(!niHint)return null;
  const matches=TRAKTOR_CONTROLLER_PACKS.filter(pack=>{
    const model=compact(pack.name).replace(/^traktorkontrol/,'');
    return model.length>=3&&normalized.includes(model);
  }).sort((a,b)=>b.id.length-a.id.length);
  const ni=matches[0];
  return ni?{brand:'traktor',id:ni.id,name:ni.name,status:ni.status,
    verifiedFactoryMap:false}:null;
}

export function midiFingerprint(input){
  const detected=detectMidiController(input);
  if(detected)return detected.brand+':'+detected.id;
  // Remove only well-known *port* suffixes; never infer hardware commands.
  const name=safeName(input).replace(/(?:\s|\(|\[|-)*(?:midi\s*)?(?:input|in|port)\s*\d+\s*[)\]]?$/i,'')
    .replace(/\s+MIDI(?:\s+IN)?$/i,'');
  const key=compact(name);
  return key?'generic:'+key:null;
}

const cloneMappings=(mappings,input)=>mappings.map(m=>({
  ...m,deviceId:input.id,deviceName:input.name
}));
const savedMappings=mappings=>mappings.map(({deviceId,deviceName,...rest})=>rest);

export class MidiAutoMapper{
  constructor({router,storage=globalThis.localStorage,onStatus=()=>{}}={}){
    if(!router)throw Error('MIDI auto mapping requires a router.');
    this.router=router;this.storage=storage;this.onStatus=onStatus;
    this.bank=new Map();this.active=null;this.lastFingerprint=null;this.suspended=false;this.lastStatus=null;
    this.legacyMappings=this.router.mappings.map(mapping=>({...mapping}));
    this.readProfiles();this.migrateLegacyMappings();
  }
  readProfiles(){
    try{
      const raw=this.storage?.getItem(PROFILE_KEY);
      if(!raw||raw.length>2000000)return;
      const doc=JSON.parse(raw);
      if(doc?.format!=='vector-midi-auto-profiles'||doc.version!==1||
         !Array.isArray(doc.profiles)||doc.profiles.length>MAX_PROFILES)return;
      for(const entry of doc.profiles){
        if(!entry||typeof entry.fingerprint!=='string'||entry.fingerprint.length>350||
           !Array.isArray(entry.mappings)||entry.mappings.length>128)continue;
        this.bank.set(entry.fingerprint,{name:String(entry.name||'').slice(0,160),
          mappings:entry.mappings});
      }
    }catch{/* Storage is optional. Manual MIDI Learn still works. */}
  }
  migrateLegacyMappings(){
    // The previous single JSON stored per-port ids. Preserve each unambiguous
    // device's learned commands before switching between controllers.
    const groups=new Map();
    for(const entry of this.router.mappings){
      const fingerprint=midiFingerprint({name:entry.deviceName});
      if(!fingerprint)continue;
      if(!groups.has(fingerprint))groups.set(fingerprint,{ids:new Set(),mappings:[]});
      const group=groups.get(fingerprint);group.ids.add(entry.deviceId);group.mappings.push(entry);
    }
    let migrated=false;
    for(const [key,group] of groups){
      if(group.ids.size!==1||this.bank.has(key))continue;
      this.bank.set(key,{name:group.mappings[0].deviceName,
        mappings:savedMappings(group.mappings)});
      migrated=true;
    }
    if(migrated)this.writeProfiles();
  }
  writeProfiles(){
    try{
      const profiles=[...this.bank].map(([fingerprint,p])=>({
        fingerprint,name:p.name,mappings:p.mappings
      }));
      this.storage?.setItem(PROFILE_KEY,JSON.stringify({
        format:'vector-midi-auto-profiles',version:1,profiles
      }));
    }catch{/* Restricted or full storage must not break MIDI. */}
  }
  chooseInput(inputs,selectedId=''){
    if(!Array.isArray(inputs)||!inputs.length)return null;
    if(selectedId&&inputs.some(input=>input.id===selectedId))return selectedId;
    if(selectedId&&this.lastFingerprint){
      const matches=inputs.filter(input=>midiFingerprint(input)===this.lastFingerprint);
      if(matches.length===1)return matches[0].id;
    }
    const saved=inputs.filter(input=>
      (this.bank.get(midiFingerprint(input))?.mappings?.length||0)>0);
    // Replugging never silently switches to an unrelated last remaining port.
    if(selectedId)return saved.length===1?saved[0].id:null;
    if(inputs.length===1)return inputs[0].id;
    // Never silently pick between two identical controllers or two profiles.
    return saved.length===1?saved[0].id:null;
  }
  describe(input){
    const match=detectMidiController(input),fingerprint=midiFingerprint(input);
    return {match,fingerprint,hasSaved:this.bank.has(fingerprint),
      count:this.bank.get(fingerprint)?.mappings.length||0};
  }
  attach(input,inputs=[input]){
    if(!input?.id||!input?.name)return null;
    const key=midiFingerprint(input);
    if(!key)return null;
    if(this.active?.id===input.id&&this.active.key===key)return this.lastStatus;
    this.detach();
    const duplicate=inputs.filter(row=>midiFingerprint(row)===key).length>1;
    this.active={id:input.id,key,name:input.name,ambiguous:duplicate};
    this.lastFingerprint=key;
    const detected=detectMidiController(input),stored=this.bank.get(key);
    const legacy=this.legacyMappings.filter(mapping=>mapping.deviceId===input.id);
    let restored=false,error=null;
    this.suspended=true;
    try{
      if(!duplicate&&(stored||legacy.length)){
        // A stable per-device profile wins; retain exact-port legacy backups.
        // All stored rows are revalidated by MidiRouter; never trust localStorage.
        this.router.setMappings(cloneMappings(stored?.mappings||legacy,input));
        restored=true;
      }else{
        // No factory Note/CC can be inferred from a USB device name.
        this.router.setMappings([]);
      }
    }catch(e){
      error=e;
      this.router.setMappings([]);
    }finally{this.suspended=false;}
    if(restored&&!stored&&legacy.length)this.remember();
    const status={input,detected,restored,
      count:restored?this.router.mappings.length:0,ambiguous:duplicate,error};
    this.lastStatus=status;this.onStatus(status);
    return status;
  }
  remember(){
    if(this.suspended||!this.active||this.active.ambiguous)return;
    const {id,key,name}=this.active;
    const own=this.router.mappings.filter(m=>m.deviceId===id);
    // Bound total profile count and preserve a profile for this active unit.
    if(!this.bank.has(key)&&this.bank.size>=MAX_PROFILES){
      const oldest=this.bank.keys().next().value;
      this.bank.delete(oldest);
    }
    this.bank.set(key,{name,mappings:savedMappings(own)});
    this.writeProfiles();
    if(this.lastStatus){
      this.lastStatus={...this.lastStatus,count:own.length,restored:false};
      this.onStatus(this.lastStatus);
    }
  }
  detach(){
    if(this.active){this.remember();this.lastFingerprint=this.active.key;}
    this.active=null;this.lastStatus=null;
  }
  statusText(status=this.lastStatus){
    if(!status)return 'No controller selected. Connect MIDI to detect the device.';
    if(status.ambiguous)return 'Multiple identical MIDI inputs detected. Automatic mapping disabled for safety; select and learn the correct port manually.';
    if(status.error)return 'Saved MIDI profile is invalid. Automatic restore was skipped; use MIDI Learn or import a backup.';
    const label=status.detected?status.detected.name:'Unknown / programmable MIDI device';
    const suffix=status.count
      ?status.count+' saved user mappings '+(status.restored?'restored automatically.':'active.')
      :'No verified Note/CC profile saved. Use MIDI Learn or an explicitly configured reference map.';
    const protocol=status.detected&&status.detected.status!=='learn-required'
      ?' This model may require a dedicated native/HID protocol.':'';
    return 'Detected: '+label+' · '+suffix+protocol;
  }
}
