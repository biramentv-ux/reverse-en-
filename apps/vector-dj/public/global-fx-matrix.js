// VECTOR global FX routing. Original DSP only; no Native Instruments code.
// One GLOBAL control state drives independent per-deck processor instances.
// This preserves channel faders and avoids merging deck audio before inserts.
import {BrowserFxRack} from './traktor-fx-web.js';
import {DECK_FX_BY_NAME,MIXER_FX_BY_NAME} from './traktor-fx-catalog.js';

export const GLOBAL_FX_SCHEMA=1;
export const GLOBAL_FX_STORAGE_KEY='vector-dj-global-fx-v1';
export const GLOBAL_FX_ROUTES=Object.freeze(['insert','post-fader','aux-send']);
export const GLOBAL_FX_MODES=Object.freeze(['single','group']);
const unitSlot=()=>({name:'',enabled:false,amount:.5,params:[.5,.5,.5]});
const value=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1;
const plain=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
const error=message=>{throw new Error('FX preset: '+message);};
const copy=x=>JSON.parse(JSON.stringify(x));
function validSlot(input,n){
  if(!plain(input)||typeof input.name!=='string'||
     (input.name!==''&&!DECK_FX_BY_NAME.has(input.name))||
     typeof input.enabled!=='boolean'||!value(input.amount)||
     !Array.isArray(input.params)||input.params.length!==3||
     !input.params.every(value))error('invalid effect slot '+n);
  return {name:input.name,enabled:input.enabled,
    amount:input.amount,params:[...input.params]};
}
function validUnit(input,index){
  if(!plain(input)||!GLOBAL_FX_ROUTES.includes(input.routing)||
     !GLOBAL_FX_MODES.includes(input.mode)||
     !Array.isArray(input.decks)||input.decks.length!==4||
     !input.decks.every(x=>typeof x==='boolean')||
     !Array.isArray(input.slots)||input.slots.length!==3||
     !plain(input.mixer)||typeof input.mixer.name!=='string'||
     !MIXER_FX_BY_NAME.has(input.mixer.name)||
     typeof input.mixer.enabled!=='boolean'||!value(input.mixer.amount))
      error('invalid global FX unit '+(index+1));
  const slots=input.slots.map((s,i)=>validSlot(s,i));
  if(input.mode==='single'&&slots.slice(1).some(s=>s.enabled))
    error('FX2/3 must be disabled in Single mode');
  return {routing:input.routing,mode:input.mode,decks:[...input.decks],slots,
    mixer:{name:input.mixer.name,enabled:input.mixer.enabled,amount:input.mixer.amount}};
}
export function defaultGlobalFxState(){
  const units=Array.from({length:4},()=>({
    routing:'insert',mode:'single',decks:[false,false,false,false],
    slots:[unitSlot(),unitSlot(),unitSlot()],
    mixer:{name:'Filter',enabled:false,amount:.5}
  }));
  units[0].slots[0]={name:'Delay',enabled:true,amount:.4,params:[.5,.4,.5]};
  units[1].slots[0]={name:'Reverb',enabled:true,amount:.3,params:[.25,.85,.5]};
  return {schema:GLOBAL_FX_SCHEMA,units};
}
export function validateGlobalFxState(input){
  if(!plain(input)||input.schema!==GLOBAL_FX_SCHEMA||
      !Array.isArray(input.units)||input.units.length!==4)
    error('expected schema 1 with exactly four FX units');
  return {schema:GLOBAL_FX_SCHEMA,units:input.units.map(validUnit)};
}
export function parseGlobalFxPreset(text){
  if(typeof text!=='string'||text.length>65536||!text.trim())
    error('JSON must be 1–65536 bytes');
  let input;try{input=JSON.parse(text);}catch{error('invalid JSON');}
  return validateGlobalFxState(input);
}
export function serializeGlobalFxState(state){
  return JSON.stringify(validateGlobalFxState(state));
}
export function globalFxUnitActive(unit){
  return unit.slots.some((slot,i)=>(unit.mode==='group'||i===0)&&slot.enabled&&!!slot.name)||
    unit.mixer.enabled;
}
function gain(ctx,number=1){
  const node=ctx.createGain();node.gain.value=number;return node;
}
function updateGain(ctx,node,n){
  if(!Number.isFinite(n)||n<0||n>1)throw Error('Bad global FX routing gain');
  const at=ctx.currentTime;
  node.gain.cancelScheduledValues(at);
  node.gain.setTargetAtTime(n,at,.015);
}
function section(ctx,fxInput,fxOutput){
  const input=gain(ctx),output=gain(ctx),bypass=gain(ctx,1),
    feed=gain(ctx,0),fxReturn=gain(ctx,0);
  input.connect(bypass);bypass.connect(output);
  input.connect(feed);feed.connect(fxInput);
  fxOutput.connect(fxReturn);fxReturn.connect(output);
  return {input,output,bypass,feed,fxReturn};
}
export class DeckGlobalFxPath {
  constructor(ctx,master){
    this.ctx=ctx;this.master=master;this.rack=new BrowserFxRack(ctx);
    this.insert=section(ctx,this.rack.input,this.rack.output);
    this.post=section(ctx,this.rack.input,this.rack.output);
    this.auxSend=gain(ctx,0);this.auxSend.connect(this.rack.input);
    this.auxReturn=gain(ctx,0);this.rack.output.connect(this.auxReturn);
    this.auxReturn.connect(master);
    this.active=false;this.routing='insert';this.assigned=false;
  }
  configure(unit,assigned,bpm=120){
    const enabled=assigned&&globalFxUnitActive(unit);
    this.rack.setMode(unit.mode);
    for(let i=0;i<3;i++){
      const slot=unit.slots[i];
      this.rack.configure(i,{...slot,
        enabled:slot.enabled&&(unit.mode==='group'||i===0)});
    }
    this.rack.configureMixer(unit.mixer);
    this.rack.setTempo(bpm);
    this.rack.setSendOnly(enabled&&unit.routing==='aux-send');
    this.routing=unit.routing;this.assigned=assigned;this.active=enabled;
    const insert=enabled&&unit.routing==='insert';
    const post=enabled&&unit.routing==='post-fader';
    const send=enabled&&unit.routing==='aux-send';
    updateGain(this.ctx,this.insert.bypass,insert?0:1);
    updateGain(this.ctx,this.insert.feed,insert?1:0);
    updateGain(this.ctx,this.insert.fxReturn,insert?1:0);
    updateGain(this.ctx,this.post.bypass,post?0:1);
    updateGain(this.ctx,this.post.feed,post?1:0);
    updateGain(this.ctx,this.post.fxReturn,post?1:0);
    updateGain(this.ctx,this.auxSend,send?1:0);
    updateGain(this.ctx,this.auxReturn,send?1:0);
  }
  snapshot(){
    const keys=['bypass','feed','fxReturn'];
    const section=s=>Object.fromEntries(keys.map(key=>[key,s[key].gain.value]));
    return {assigned:this.assigned,active:this.active,routing:this.routing,
      insert:section(this.insert),post:section(this.post),
      auxSend:this.auxSend.gain.value,auxReturn:this.auxReturn.gain.value};
  }
}
export class GlobalFxMatrix {
  constructor(engine,state=defaultGlobalFxState()){
    if(!engine?.ctx||!Array.isArray(engine.decks)||engine.decks.length!==4||
       !engine.master)throw Error('Global FX routing requires four initialized decks');
    this.engine=engine;this.ctx=engine.ctx;
    this.state=defaultGlobalFxState();
    // A persistent unit configuration is global. The AUDIO processors are
    // per-deck to keep individual volume/crossfader and PFL routing intact.
    this.paths=Array.from({length:4},()=>[]);
    this.install();
    this.setState(state);
  }
  install(){
    const ctx=this.ctx;
    this.engine.decks.forEach((deck,index)=>{
      for(let unit=0;unit<4;unit++)
        this.paths[unit][index]=new DeckGlobalFxPath(ctx,this.engine.master);
      // Rebuild the three existing edges with four pre-fader and four
      // post-fader insertion points. The channel tap and return stay isolated.
      const effectOutput=deck.rekordboxFx?.output||deck.traktorFx.output;
      deck.traktorFx.output.disconnect();
      deck.rekordboxFx?.output.disconnect();
      deck.blend.disconnect();
      // Real decks route Beat/Color/Pad DSP into global FX. Independent
      // offline test fixtures may expose only the legacy Traktor rack.
      if(deck.rekordboxFx)deck.traktorFx.output.connect(deck.rekordboxFx.input);
      let previous=effectOutput;
      for(let unit=0;unit<4;unit++){
        const step=this.paths[unit][index].insert;
        previous.connect(step.input);previous=step.output;
      }
      previous.connect(deck.level);
      previous.connect(deck.cueSend); // PFL carries insert FX, not post FX.
      previous=deck.blend;
      for(let unit=0;unit<4;unit++){
        const step=this.paths[unit][index].post;
        previous.connect(step.input);previous=step.output;
      }
      previous.connect(this.engine.master);
      for(let unit=0;unit<4;unit++)
        deck.blend.connect(this.paths[unit][index].auxSend);
    });
  }
  setState(next){
    const validated=validateGlobalFxState(next),previous=this.state;
    try{
      this.apply(validated);
      this.state=validated;
    }catch(error){
      try{this.apply(previous);}catch{}
      throw error;
    }
    return this.export();
  }
  apply(state){
    state.units.forEach((unit,i)=>unit.decks.forEach((assigned,d)=>{
      const deck=this.engine.decks[d],bpm=deck.bpm*
        (typeof deck.rateAtTime==='function'?deck.rateAtTime(this.ctx.currentTime):1);
      this.paths[i][d].configure(unit,assigned,
        Number.isFinite(bpm)&&bpm>0?bpm:120);
    }));
  }
  setUnit(index,input){
    if(!Number.isInteger(index)||index<0||index>3)
      throw Error('Global FX unit must be 1 to 4');
    const next=this.export();
    next.units[index]=validUnit(input,index);
    return this.setState(next);
  }
  updateTempo(deckIndex){
    if(!Number.isInteger(deckIndex)||deckIndex<0||deckIndex>3)
      throw Error('Unknown FX deck');
    const deck=this.engine.decks[deckIndex],bpm=deck.bpm*deck.rateAtTime(this.ctx.currentTime);
    if(!Number.isFinite(bpm)||bpm<=0)return;
    this.paths.forEach((paths)=>paths[deckIndex].rack.setTempo(Math.min(400,Math.max(40,bpm))));
  }
  export(){return copy(this.state);}
}
