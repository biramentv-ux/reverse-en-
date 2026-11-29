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
      if(this.device!==device||this.records.length>=128)return;
      const data=event.data;
      if(!data||typeof data.byteLength!=='number')return;
      const count=Math.min(data.byteLength,64);
      const bytes=[];
      for(let i=0;i<count;i++)bytes.push(data.getUint8(i));
      const record=Object.freeze({reportId:event.reportId,bytes,
        truncated:data.byteLength>64});
      this.records.push(record);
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
