// VECTOR DJ original Scratch Banks. Not Serato's proprietary bank/file format.
// Each bank contains eight *track references*; no audio data or Serato tags stored.
export const SCRATCH_BANKS_KEY='vector-serato-inspired-scratch-banks-v1';
export const SCRATCH_BANK_COUNT=4;
export const SCRATCH_PADS=8;
const MAX_TRACK_ID=200;
const has=(object,key)=>Object.prototype.hasOwnProperty.call(object,key);
export function validateScratchAssignment(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||
     typeof value.trackId!=='string'||value.trackId.length<1||
     value.trackId.length>MAX_TRACK_ID||/[\u0000-\u001f\u007f]/u.test(value.trackId)||
     !Number.isInteger(value.cueIndex)||value.cueIndex< -1||value.cueIndex>15||
     typeof value.keyLock!=='boolean'||typeof value.repeat!=='boolean')
    throw Error('Invalid Scratch Bank assignment');
  return {trackId:value.trackId,cueIndex:value.cueIndex,keyLock:value.keyLock,repeat:value.repeat};
}
export function defaultScratchBanks(){
  return {version:1,banks:Array.from({length:SCRATCH_BANK_COUNT},()=>Array(SCRATCH_PADS).fill(null))};
}
export function validateScratchBanks(value){
  if(!value||value.version!==1||!Array.isArray(value.banks)||
    value.banks.length!==SCRATCH_BANK_COUNT)throw Error('Invalid VECTOR Scratch Banks file');
  return {version:1,banks:value.banks.map((bank,index)=>{
    if(!Array.isArray(bank)||bank.length!==SCRATCH_PADS)throw Error('Invalid Scratch Bank '+index);
    return bank.map(item=>item===null?null:validateScratchAssignment(item));
  })};
}
export function readScratchBanks(storage){
  try{
    const raw=storage?.getItem(SCRATCH_BANKS_KEY);
    if(raw&&raw.length<=32768)return validateScratchBanks(JSON.parse(raw));
  }catch{}
  return defaultScratchBanks();
}
export function scratchStartPosition(track,assignment){
  const item=validateScratchAssignment(assignment);
  if(!track||track.id!==item.trackId)throw Error('Scratch Bank track ID mismatch');
  if(item.cueIndex<0)return 0;
  const start=track.cues?.[item.cueIndex];
  if(typeof start!=='number'||!Number.isFinite(start)||start<0||
    !(Number.isFinite(track.duration)&&start<track.duration-.005))
    throw Error('This Scratch Bank cue is missing or outside the linked track');
  return start;
}
export class ScratchBankStore{
  constructor(storage){this.storage=storage||null;this.value=readScratchBanks(this.storage);}
  snapshot(){return validateScratchBanks(this.value);}
  get(bank,pad){
    this.check(bank,pad);
    const item=this.value.banks[bank][pad];
    return item?{...item}:null;
  }
  check(bank,pad){
    if(!Number.isInteger(bank)||bank<0||bank>=SCRATCH_BANK_COUNT||
       !Number.isInteger(pad)||pad<0||pad>=SCRATCH_PADS)
      throw RangeError('Invalid Scratch Bank pad');
  }
  write(value){
    const normalized=validateScratchBanks(value);
    // Do not claim a durable save if localStorage setItem threw.
    if(this.storage)this.storage.setItem(SCRATCH_BANKS_KEY,JSON.stringify(normalized));
    this.value=normalized;
    return this.snapshot();
  }
  set(bank,pad,value){
    this.check(bank,pad);
    const next=this.snapshot();
    next.banks[bank][pad]=value===null?null:validateScratchAssignment(value);
    this.write(next);
    return this.get(bank,pad);
  }
  importJson(json){
    if(typeof json!=='string'||json.length>32768)throw Error('Scratch Banks JSON too large');
    return this.write(JSON.parse(json));
  }
  exportJson(){return JSON.stringify(this.snapshot(),null,2);}
}
export class ScratchBankSession{
  constructor(){this.active=Array(4).fill(null);this.previous=Array(4).fill(null);}
  check(index){if(!Number.isInteger(index)||index<0||index>=4)throw RangeError('Invalid deck index');}
  load(index,assignment,previous){
    this.check(index);
    const saved=validateScratchAssignment(assignment);
    if(!this.active[index]&&previous?.trackId)
      this.previous[index]={trackId:String(previous.trackId),position:Number(previous.position)||0};
    this.active[index]={...saved};
    return {...this.active[index]};
  }
  restore(index){
    this.check(index);
    return this.previous[index]?{...this.previous[index]}:null;
  }
  reset(index){this.check(index);this.active[index]=null;this.previous[index]=null;}
  activeFor(index,trackId){
    this.check(index);const assignment=this.active[index];
    return assignment?.trackId===trackId?{...assignment}:null;
  }
}
