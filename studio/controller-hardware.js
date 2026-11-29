// Generic Web MIDI LED feedback and read-only NI HID capture.
// No guessed NI factory output packets, no SysEx, no WebHID output reports.
export const NI_VENDOR_ID = 0x17cc;
export const LED_FORMAT = 'vector-midi-led-v1';
const MAX_ROUTES = 64;
const LED_TARGET = /^deck\.([abcd])\.(play|pfl|key|loop(?:1|2|4|8|16|32|64)|fx[123]\.toggle|fxMixer\.toggle)$/;
const UINT7 = value => Number.isInteger(value) && value >= 0 && value <= 127;

export function statefulLedSelector(target){
  if(typeof target!=='string')return null;
  const match=LED_TARGET.exec(target);
  if(!match)return null;
  const [,deck,action]=match;
  const root='#deck-'+deck;
  const selectors={
    play:'.play',pfl:'.pfl',key:'.key-lock','fxMixer.toggle':'.tfx-mixer-on',
    'fx1.toggle':'.tfx-slot[data-fx-slot="0"] .tfx-on',
    'fx2.toggle':'.tfx-slot[data-fx-slot="1"] .tfx-on',
    'fx3.toggle':'.tfx-slot[data-fx-slot="2"] .tfx-on'
  };
  if(action.startsWith('loop'))return root+' .loop-button[data-beats="'+action.slice(4)+'"]';
  return root+' '+selectors[action];
}
export function ledState(document,target){
  const selector=statefulLedSelector(target);
  if(!selector)return null;
  const element=document.querySelector(selector);
  if(!element)return null;
  const pressed=element.getAttribute('aria-pressed');
  // Never guess status from styling or label text; missing state means no output.
  return pressed==='true'?true:pressed==='false'?false:null;
}
export function validateLedProfile(text){
  if(typeof text!=='string'||text.length>30000)throw Error('LED profile is too large');
  let value;
  try{value=JSON.parse(text);}catch{throw Error('Paste valid LED profile JSON');}
  if(value?.format!==LED_FORMAT||value.version!==1||!Array.isArray(value.routes)||
      value.routes.length>MAX_ROUTES)throw Error('Invalid VECTOR LED profile');
  const destinations=new Set(),targets=new Set();
  const routes=value.routes.map(input=>{
    if(!input||typeof input!=='object'||!statefulLedSelector(input.target)||
       !['note','cc'].includes(input.type)||!Number.isInteger(input.channel)||
       input.channel<0||input.channel>15||!UINT7(input.number)||
       !UINT7(input.on)||!UINT7(input.off)||input.on===input.off)
      throw Error('LED mapping contains an invalid target, MIDI message or value');
    const address=[input.type,input.channel,input.number].join(':');
    if(destinations.has(address)||targets.has(input.target))
      throw Error('LED mapping contains a duplicate target or output address');
    destinations.add(address);targets.add(input.target);
    return Object.freeze({target:input.target,type:input.type,channel:input.channel,
      number:input.number,on:input.on,off:input.off});
  });
  if(!routes.length)throw Error('LED mapping has no routes');
  return Object.freeze(routes);
}
export function learnedLedProfile(mappings,deviceId){
  if(!Array.isArray(mappings)||typeof deviceId!=='string'||!deviceId)
    throw Error('Connect a MIDI input before deriving LED outputs');
  const targets=new Set(),destinations=new Set(),routes=[];
  for(const mapping of mappings){
    if(mapping.deviceId!==deviceId||mapping.mode!=='button'||
       !['note','cc'].includes(mapping.type)||!statefulLedSelector(mapping.target))continue;
    const source=[mapping.type,mapping.channel,mapping.number].join(':');
    if(targets.has(mapping.target)||destinations.has(source))continue;
    targets.add(mapping.target);destinations.add(source);
    routes.push({target:mapping.target,type:mapping.type,channel:mapping.channel,
      number:mapping.number,on:127,off:0});
    if(routes.length>=MAX_ROUTES)break;
  }
  return JSON.stringify({format:LED_FORMAT,version:1,
    notice:'UNVERIFIED: copied input Note/CC addresses as output LED candidates. Inspect and confirm with your hardware manual before sending.',
    routes},null,2);
}

export class MidiLedFeedback {
  constructor({document,clock=()=>Date.now(),timer=(fn,ms)=>setInterval(fn,ms),
    cancelTimer=id=>clearInterval(id),onError=()=>{}}={}){
    this.document=document;this.now=clock;this.timer=timer;this.cancelTimer=cancelTimer;
    this.onError=onError;this.port=null;this.routes=[];this.last=new Map();
    this.ticker=null;this.generation=0;this.sent=0;this.windowStart=0;
  }
  get active(){return this.port!==null;}
  get outputId(){return this.port?.id||null;}
  async start(port,routes){
    if(this.active)await this.stop();
    if(!port||typeof port.send!=='function'||port.state==='disconnected')
      throw Error('Select a connected MIDI output');
    // Revalidate the exact data being sent, even when caller supplied an array.
    const validated=validateLedProfile(JSON.stringify({format:LED_FORMAT,version:1,routes}));
    await port.open();
    if(port.state==='disconnected')throw Error('MIDI output disconnected');
    this.port=port;this.routes=validated;this.last.clear();
    this.windowStart=this.now();this.sent=0;
    const generation=++this.generation;
    this.ticker=this.timer(()=>{if(generation===this.generation)this.tick();},120);
    this.tick();
  }
  transmit(route,on){
    if(!this.port||this.port.state==='disconnected')return false;
    const now=this.now();
    if(now-this.windowStart>=1000){this.windowStart=now;this.sent=0;}
    if(this.sent>=64)return false;
    const status=(route.type==='note'?0x90:0xb0)|route.channel;
    this.port.send([status,route.number,on?route.on:route.off]);this.sent++;
    return true;
  }
  tick(){
    if(!this.port)return;
    if(this.port.state==='disconnected'){this.stop({darken:false}).catch(this.onError);return;}
    let count=0;
    for(const route of this.routes){
      if(count>=12)break;
      const next=ledState(this.document,route.target);
      if(next===null||this.last.get(route.target)===next)continue;
      try{
        if(!this.transmit(route,next))break;
        this.last.set(route.target,next);count++;
      }catch(error){this.stop({darken:false}).catch(this.onError);this.onError(error);return;}
    }
  }
  async stop({darken=true}={}){
    const port=this.port,routes=this.routes;
    this.generation++;
    if(this.ticker!==null){this.cancelTimer(this.ticker);this.ticker=null;}
    if(!port)return;
    if(darken&&port.state!=='disconnected'){
      for(const route of routes){
        if(this.last.get(route.target)!==true)continue;
        try{port.send([(route.type==='note'?0x90:0xb0)|route.channel,route.number,route.off]);}
        catch(error){this.onError(error);}
      }
    }
    this.port=null;this.routes=[];this.last.clear();
    // Do not close shared Web MIDI output ports: MIDI clock may own the same MIDIAccess.
  }
}

// HID is intentionally diagnostic only: no sendReport(), sendFeatureReport(),
// unknown report decoding, device guessing or unsolicited permission requests.
export class NativeInstrumentsHidProbe {
  constructor({hid=globalThis.navigator?.hid,onRecord=()=>{}}={}){
    this.hid=hid;this.onRecord=onRecord;this.device=null;this.records=[];
    this.listener=null;this.epoch=0;
  }
  async connect(){
    if(!this.hid?.requestDevice)throw Error('WebHID is unsupported in this browser');
    if(this.device)throw Error('Disconnect the current HID capture first');
    const epoch=++this.epoch;
    // Must be called synchronously within the user click event.
    const choice=await this.hid.requestDevice({filters:[{vendorId:NI_VENDOR_ID}]});
    if(epoch!==this.epoch||!Array.isArray(choice)||!choice.length)return null;
    const device=choice[0];
    if(device.vendorId!==NI_VENDOR_ID)throw Error('Not a Native Instruments USB device');
    await device.open();
    if(epoch!==this.epoch){await device.close();return null;}
    this.records=[];this.device=device;
    this.listener=event=>{
      if(this.device!==device)return;
      const data=event.data;
      if(!data||typeof data.byteLength!=='number')return;
      const count=Math.min(data.byteLength,64);
      const bytes=[];
      for(let i=0;i<count;i++)bytes.push(data.getUint8(i));
      if(!Number.isInteger(event.reportId)||event.reportId<0||event.reportId>255)return;
      const record=Object.freeze({reportId:event.reportId,bytes,
        truncated:data.byteLength>64});
      // Diagnostic storage is bounded, but HID control input must keep
      // working after 128 reports. Never cut off live input with capture cap.
      if(this.records.length<128)this.records.push(record);
      this.onRecord(record,this.records.length);
    };
    device.addEventListener('inputreport',this.listener);
    return {vendorId:device.vendorId,productId:device.productId,
      productName:String(device.productName||'Unknown').slice(0,120)};
  }
  exportText(){
    const device=this.device;
    return JSON.stringify({format:'vector-ni-hid-diagnostics',version:1,verified:false,
      device:device?{vendorId:device.vendorId,productId:device.productId,
        productName:String(device.productName||'').slice(0,120)}:null,
      note:'Read-only sampled reports, not decoded commands or an authorized output protocol.',
      reports:this.records.slice()},null,2);
  }
  async disconnect(){
    ++this.epoch;
    const device=this.device;
    this.device=null;
    if(device){
      if(this.listener)device.removeEventListener('inputreport',this.listener);
      this.listener=null;
      if(device.opened)await device.close();
    }
  }
}


// Read-only, explicit user-consented WebHID diagnostics for Pioneer DJ and
// AlphaTheta hardware. No vendor report parsing, MIDI/HID output or PRO DJ LINK
// network transport. 0x2B73 is an AlphaTheta USB vendor ID; 0x08E4 covers
// legacy Pioneer DJ Corporation models. Neither proves a specific product.
export const ALPHATHETA_VENDOR_IDS=Object.freeze([0x2b73,0x08e4]);
export const ALPHATHETA_HID_FORMAT='vector-alphatheta-hid-input-diagnostics';
const MAX_REPORTS=128,MAX_BYTES=64;
export class AlphaThetaHidProbe {
  constructor({hid=globalThis.navigator?.hid,onRecord=()=>{}}={}){
    this.hid=hid;this.onRecord=onRecord;this.device=null;
    this.records=[];this.listener=null;this.epoch=0;
  }
  async connect(){
    if(!this.hid?.requestDevice)throw Error('WebHID is unavailable: use a compatible secure desktop browser.');
    if(this.device)throw Error('Disconnect the previous AlphaTheta device first.');
    const generation=++this.epoch;
    // requestDevice must only run inside a genuine user click handler.
    const selected=await this.hid.requestDevice({
      filters:ALPHATHETA_VENDOR_IDS.map(vendorId=>({vendorId}))
    });
    if(generation!==this.epoch||!Array.isArray(selected)||selected.length===0)return null;
    const device=selected[0];
    if(!ALPHATHETA_VENDOR_IDS.includes(device?.vendorId)||
       !Number.isInteger(device?.productId)||
       device.productId<0||device.productId>0xffff)
      throw Error('Selected USB HID device does not match a supported vendor ID.');
    await device.open();
    if(generation!==this.epoch){await device.close();return null;}
    this.device=device;this.records=[];
    this.listener=event=>{
      if(this.device!==device||this.records.length>=MAX_REPORTS)return;
      const data=event?.data;
      if(!data||!Number.isInteger(data.byteLength)||data.byteLength<=0)return;
      if(!Number.isInteger(event.reportId)||event.reportId<0||event.reportId>255)return;
      const length=Math.min(data.byteLength,MAX_BYTES),bytes=[];
      for(let i=0;i<length;i++)bytes.push(data.getUint8(i));
      const sample=Object.freeze({reportId:event.reportId,bytes,
        truncated:data.byteLength>MAX_BYTES});
      this.records.push(sample);
      this.onRecord(sample,this.records.length);
    };
    device.addEventListener('inputreport',this.listener);
    return Object.freeze({vendorId:device.vendorId,productId:device.productId,
      name:String(device.productName||'Unknown Pioneer DJ / AlphaTheta device').slice(0,90),
      verified:false,readOnly:true});
  }
  exportText(){
    const device=this.device;
    // Intentionally omit serial number, port path, labels, network IDs, timestamps.
    return JSON.stringify({format:ALPHATHETA_HID_FORMAT,version:1,
      readOnly:true,verified:false,protocolDecoded:false,
      device:device?{
        vendorId:device.vendorId,productId:device.productId,
        productName:String(device.productName||'').slice(0,90)}:null,
      evidence:'Raw input bytes require manual analysis on an authorized device; not manufacturer mapping or PRO DJ LINK integration.',
      reports:this.records.slice(0,MAX_REPORTS)
    },null,2);
  }
  async disconnect(){
    ++this.epoch;
    const device=this.device;
    this.device=null;
    if(device){
      if(this.listener)device.removeEventListener('inputreport',this.listener);
      this.listener=null;
      if(device.opened)await device.close();
    }
  }
}


// Operator-calibrated HID input buttons. No manufacturer report offsets guessed.
// Explicit consented USB input can invoke ONLY known transport/cue actions
// after the operator loads a VID/PID-bound profile and separately arms it.
export const HID_BUTTON_FORMAT='vector-hid-input-buttons-v1';
const HID_BUTTON_TARGET=/^deck\.([abcd])\.(play|cue|sync|pfl|key|loopOff|loop(?:1|2|4|8|16|32|64)|cue(?:[1-9]|1[0-6]))$/;
export function parseHidButtonProfile(json,device,targets){
  if(typeof json!=='string'||json.length>16000)throw Error('HID input profile is invalid or oversized');
  let data;try{data=JSON.parse(json);}catch{throw Error('HID input profile is not valid JSON');}
  if(data?.format!==HID_BUTTON_FORMAT||data.version!==1||
     !ALPHATHETA_VENDOR_IDS.includes(data.vendorId)||
     data.vendorId!==device?.vendorId||data.productId!==device?.productId||
     !Array.isArray(data.routes)||data.routes.length<1||data.routes.length>32)
    throw Error('HID profile must match a chosen, authorized AlphaTheta/Pioneer USB device and contain 1–32 routes');
  const available=new Map(targets.map(x=>[x.id,x])),inputKeys=new Set(),targetIds=new Set();
  return Object.freeze(data.routes.map(row=>{
    if(!row||typeof row!=='object'||
       !Number.isInteger(row.reportId)||row.reportId<0||row.reportId>255||
       !Number.isInteger(row.byteOffset)||row.byteOffset<0||row.byteOffset>=64||
       ![1,2,4,8,16,32,64,128].includes(row.mask)||
       typeof row.activeHigh!=='boolean'||
       !HID_BUTTON_TARGET.test(row.target)||available.get(row.target)?.kind!=='button')
      throw Error('Unsafe HID input route: only verified report bits and deck buttons are allowed');
    const key=[row.reportId,row.byteOffset,row.mask].join(':');
    if(inputKeys.has(key)||targetIds.has(row.target))throw Error('Duplicate HID source bit or deck action');
    inputKeys.add(key);targetIds.add(row.target);
    return Object.freeze({reportId:row.reportId,byteOffset:row.byteOffset,mask:row.mask,
      activeHigh:row.activeHigh,target:row.target});
  }));
}
export class HidButtonBridge {
  constructor({targets,clock=()=>Date.now()}={}){
    this.targets=new Map((targets||[]).map(x=>[x.id,x]));
    this.clock=clock;this.routes=[];this.values=new Map();this.armed=false;
    this.device=null;this.actionCount=0;this.windowStart=0;
  }
  arm(json,device){
    this.disarm();
    const routes=parseHidButtonProfile(json,device,[...this.targets.values()]);
    this.routes=routes;this.device={vendorId:device.vendorId,productId:device.productId};
    this.armed=true;this.windowStart=this.clock();this.actionCount=0;
    return routes.length;
  }
  handle(record){
    if(!this.armed||!record||!Array.isArray(record.bytes))return 0;
    let applied=0,now=this.clock();
    if(now-this.windowStart>=1000){this.windowStart=now;this.actionCount=0;}
    for(const [index,route] of this.routes.entries()){
      if(route.reportId!==record.reportId||route.byteOffset>=record.bytes.length)continue;
      const value=record.bytes[route.byteOffset];
      if(!Number.isInteger(value)||value<0||value>255)continue;
      const pressed=Boolean(value&route.mask)===route.activeHigh;
      const prior=this.values.get(index);
      this.values.set(index,pressed);
      if(prior===undefined||prior===pressed)continue; // first sample only calibrates.
      const target=this.targets.get(route.target),key='hid:'+index;
      if(!target)continue;
      if(!pressed){if(prior)target.release?.(key);continue;}
      if(this.actionCount>=20||target.available&&!target.available())continue;
      target.run(key);this.actionCount++;applied++;
    }
    return applied;
  }
  disarm(){
    for(const [index,down] of this.values)if(down){
      this.targets.get(this.routes[index]?.target)?.release?.('hid:'+index);
    }
    this.armed=false;this.routes=[];this.values.clear();this.device=null;
  }
}

// Operator-calibrated Native Instruments HID INPUT bridge for native-mode
// controllers (including models without ordinary MIDI mode). No built-in
// factory report offsets, NHL handshakes, HID writes or privileged drivers.
// This must be armed by the operator for the exact selected NI VID:PID.
export const NI_NATIVE_HID_FORMAT='vector-ni-native-hid-controls-v1';
const NI_HID_BUTTON_TARGET=
  /^deck\.[abcd]\.(?:play|cue|sync|pfl|key|loop(?:Off|In|Out|1|2|4|8|16|32|64)|cue(?:[1-9]|1[0-6])|fx[123]\.toggle|fxMixer\.toggle|jump(?:Back|Forward)(?:4|16))$/;
const safeHidBit=row=>row&&Number.isInteger(row.reportId)&&row.reportId>=0&&row.reportId<=255&&
  Number.isInteger(row.byteOffset)&&row.byteOffset>=0&&row.byteOffset<64&&
  [1,2,4,8,16,32,64,128].includes(row.mask)&&typeof row.activeHigh==='boolean';
const hidBitKey=row=>[row.reportId,row.byteOffset,row.mask].join(':');
const clamp01=v=>Math.max(0,Math.min(1,v));
const hidError=()=>Error('NI native HID profile must use measured inputs from this exact NI VID:PID.');

export function parseNiNativeHidProfile(text,device,targets){
  if(typeof text!=='string'||!text.length||text.length>18000)throw Error('Invalid NI HID profile length');
  let value;try{value=JSON.parse(text);}catch{throw Error('NI HID profile is not JSON');}
  if(value?.format!==NI_NATIVE_HID_FORMAT||value.version!==1||
      device?.vendorId!==NI_VENDOR_ID||value.vendorId!==NI_VENDOR_ID||
      !Number.isInteger(device.productId)||device.productId<0||device.productId>65535||
      value.productId!==device.productId||!Array.isArray(value.buttons)||
      !Array.isArray(value.jogs)||value.buttons.length+value.jogs.length<1||
      value.buttons.length>32||value.jogs.length>4)
    throw hidError();
  const available=new Map((targets||[]).map(t=>[t.id,t]));
  const sources=new Set(),deckJogs=new Set(),jogSources=new Set(),usedTargets=new Set();
  const shift=value.shift===null||value.shift===undefined?null:value.shift;
  if(shift!==null){
    if(!safeHidBit(shift))throw Error('Invalid NI HID SHIFT report bit');
    sources.add(hidBitKey(shift));
  }
  const buttons=value.buttons.map(row=>{
    if(!safeHidBit(row)||!NI_HID_BUTTON_TARGET.test(row.target)||
       available.get(row.target)?.kind!=='button'||
       row.shiftTarget!==undefined&&(!shift||!NI_HID_BUTTON_TARGET.test(row.shiftTarget)||
         available.get(row.shiftTarget)?.kind!=='button'))
      throw Error('NI HID button route must target a known VECTOR deck action');
    const key=hidBitKey(row);
    if(sources.has(key)||usedTargets.has(row.target))throw Error('Duplicate NI HID button or SHIFT bit');
    sources.add(key);usedTargets.add(row.target);
    return Object.freeze({reportId:row.reportId,byteOffset:row.byteOffset,
      mask:row.mask,activeHigh:row.activeHigh,target:row.target,
      shiftTarget:row.shiftTarget||null});
  });
  const jogs=value.jogs.map(row=>{
    if(!row||!Number.isInteger(row.reportId)||row.reportId<0||row.reportId>255||
       !Number.isInteger(row.byteOffset)||row.byteOffset<0||row.byteOffset>62||
       !['little','big'].includes(row.endian)||
       !/^native\.deck\.[abcd]\.scratchSpeed$/.test(row.target)||
       available.get(row.target)?.kind!=='continuous'||
       !Number.isInteger(row.ticksPerSecond)||row.ticksPerSecond<64||
       row.ticksPerSecond>200000||
       !Number.isInteger(row.maxDelta)||row.maxDelta<1||row.maxDelta>32767||
       !Number.isInteger(row.idleMs)||row.idleMs<80||row.idleMs>500)
      throw Error('NI HID jog requires a measured 16-bit absolute counter and native scratch target');
    const off=row.target.replace('.scratchSpeed','.scratchOff');
    if(available.get(off)?.kind!=='button')throw Error('Native scratch OFF target is unavailable');
    const deck=row.target.split('.')[2],key=row.reportId+':'+row.byteOffset;
    const occupied=[row.reportId+':'+row.byteOffset,row.reportId+':'+(row.byteOffset+1)];
    if(deckJogs.has(deck)||occupied.some(v=>jogSources.has(v))||
       [...sources].some(v=>occupied.some(k=>v.startsWith(k+':'))))
      throw Error('NI HID jog overlaps another route or deck');
    deckJogs.add(deck);for(const key of occupied)jogSources.add(key);
    return Object.freeze({reportId:row.reportId,byteOffset:row.byteOffset,
      endian:row.endian,target:row.target,off,ticksPerSecond:row.ticksPerSecond,
      maxDelta:row.maxDelta,idleMs:row.idleMs});
  });
  return Object.freeze({vendorId:NI_VENDOR_ID,productId:device.productId,shift:shift?
    Object.freeze({...shift}):null,buttons:Object.freeze(buttons),jogs:Object.freeze(jogs)});
}

// Only accepts raw reports already received through an explicitly consented
// NativeInstrumentsHidProbe. First sample calibrates and does not play audio.
export class NativeTraktorHidBridge {
  constructor({targets,clock=()=>Date.now(),schedule=(fn,ms)=>setTimeout(fn,ms),
    cancel=id=>clearTimeout(id)}={}){
    this.targets=new Map((targets||[]).map(t=>[t.id,t]));this.clock=clock;
    this.schedule=schedule;this.cancel=cancel;this.armed=false;this.profile=null;
    this.pressed=new Map();this.active=new Map();this.jogState=new Map();
    this.shift=false;this.actionWindowStart=0;this.actions=0;
  }
  arm(text,device){
    this.disarm();
    const profile=parseNiNativeHidProfile(text,device,[...this.targets.values()]);
    this.profile=profile;this.armed=true;this.actionWindowStart=this.clock();
    this.actions=0;return {
      buttons:profile.buttons.length,jogs:profile.jogs.length,shift:!!profile.shift,
      vendorId:profile.vendorId,productId:profile.productId
    };
  }
  bit(record,row){
    if(!record||row.reportId!==record.reportId||row.byteOffset>=record.bytes.length)return null;
    const byte=record.bytes[row.byteOffset];
    if(!Number.isInteger(byte)||byte<0||byte>255)return null;
    return Boolean(byte&row.mask)===row.activeHigh;
  }
  stopJog(row){
    const state=this.jogState.get(row.target);
    if(!state)return;
    if(state.timer!==null){this.cancel(state.timer);state.timer=null;}
    if(state.active){
      const target=this.targets.get(row.target),off=this.targets.get(row.off);
      if(target?.available?.())target.set(.5);
      if(off?.available?.())off.run('ni-hid-idle:'+row.target);
    }
    state.active=false;state.raw=null;state.pending=0;
  }
  handle(record){
    if(!this.armed||!record||!Array.isArray(record.bytes)||
       record.bytes.length>64||record.truncated)return {buttons:0,jogs:0};
    let buttons=0,jogs=0;
    const now=this.clock();
    if(now-this.actionWindowStart>=1000){
      this.actionWindowStart=now;this.actions=0;
    }
    if(this.profile.shift){
      const state=this.bit(record,this.profile.shift);
      if(state!==null)this.shift=state;
    }
    for(let i=0;i<this.profile.buttons.length;i++){
      const row=this.profile.buttons[i],down=this.bit(record,row);
      if(down===null)continue;
      const previous=this.pressed.get(i);
      if(previous===undefined){this.pressed.set(i,down);continue;}
      if(previous===down)continue;
      this.pressed.set(i,down);
      if(!down){
        const active=this.active.get(i);
        if(active)this.targets.get(active)?.release?.('ni-hid:'+i);
        this.active.delete(i);continue;
      }
      const id=this.shift&&row.shiftTarget?row.shiftTarget:row.target;
      const target=this.targets.get(id);
      if(this.actions>=24||target?.available&&!target.available())continue;
      target.run('ni-hid:'+i);this.active.set(i,id);this.actions++;buttons++;
    }
    for(const row of this.profile.jogs){
      if(row.reportId!==record.reportId||row.byteOffset+1>=record.bytes.length)continue;
      const low=record.bytes[row.byteOffset],high=record.bytes[row.byteOffset+1];
      if(!Number.isInteger(low)||!Number.isInteger(high)||low<0||low>255||
         high<0||high>255)continue;
      const raw=row.endian==='little'?(low|(high<<8)):((low<<8)|high);
      let state=this.jogState.get(row.target);
      if(!state){state={raw,last:now,lastSent:now,pending:0,active:false,timer:null};
        this.jogState.set(row.target,state);continue;}
      const dt=now-state.last;
      if(dt<=0||dt>250){this.stopJog(row);state.raw=raw;state.last=now;state.lastSent=now;continue;}
      const delta=((raw-state.raw+32768+65536)%65536)-32768;
      state.raw=raw;state.last=now;
      if(Math.abs(delta)>row.maxDelta){this.stopJog(row);state.raw=raw;state.last=now;state.lastSent=now;continue;}
      state.pending+=delta;
      if(now-state.lastSent<25)continue; // 40Hz maximum native scratch updates.
      const elapsed=Math.max(1,now-state.lastSent),ticks=state.pending;
      state.pending=0;state.lastSent=now;
      if(!ticks)continue;
      const target=this.targets.get(row.target);
      if(!target?.available?.())continue; // Native audio is not enabled.
      const signedSpeed=Math.max(-2,Math.min(2,ticks*1000/(elapsed*row.ticksPerSecond)));
      target.set(clamp01((signedSpeed+2)/4));
      state.active=true;jogs++;
      if(state.timer!==null)this.cancel(state.timer);
      state.timer=this.schedule(()=>{if(this.armed)this.stopJog(row);},row.idleMs);
    }
    return {buttons,jogs};
  }
  disarm(){
    for(const [i,target] of this.active)
      this.targets.get(target)?.release?.('ni-hid:'+i);
    if(this.profile)for(const row of this.profile.jogs)this.stopJog(row);
    this.armed=false;this.profile=null;this.pressed.clear();this.active.clear();
    this.jogState.clear();this.shift=false;this.actions=0;
  }
}
