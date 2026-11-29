// Independent rekordbox-inspired FX, using VECTOR's real Web Audio processors.
// This is not AlphaTheta DSP, a compatible preset or a hardware implementation.
import {BrowserFxProcessor} from './traktor-fx-web.js';

export const BEAT_FX=Object.freeze({
  ECHO:'Delay',DELAY:'Delay T3',REVERB:'Reverb',FLANGER:'Flanger',PHASER:'Phaser',FILTER:'Filter',GATE:'Gater'
});
export const COLOR_FX=Object.freeze({
  FILTER:null,'DUB ECHO':'Dual Delay',SPACE:'Reverb',CRUSH:'Modern Krush',JET:'Flanger',NOISE:'Noise'
});
export const PAD_PRESETS=Object.freeze([
  {name:'ECHO 1/2',fx:'ECHO',beats:.5},
  {name:'ECHO 1',fx:'ECHO',beats:1},
  {name:'DELAY 1/4',fx:'DELAY',beats:.25},
  {name:'DELAY 1',fx:'DELAY',beats:1},
  {name:'REVERB',fx:'REVERB',beats:1},
  {name:'FILTER',fx:'FILTER',beats:1},
  {name:'FLANGER',fx:'FLANGER',beats:1},
  {name:'GATE',fx:'GATE',beats:.25},
  {name:'ECHO 1/8',fx:'ECHO',beats:.125},
  {name:'ECHO 3/4',fx:'ECHO',beats:.75},
  {name:'DELAY 1/2',fx:'DELAY',beats:.5},
  {name:'PHASER',fx:'PHASER',beats:1},
  {name:'REVERB WIDE',fx:'REVERB',beats:1},
  {name:'FILTER SWEEP',fx:'FILTER',beats:.5},
  {name:'FLANGER FAST',fx:'FLANGER',beats:.25},
  {name:'GATE 1/2',fx:'GATE',beats:.5}
]);
export const BEAT_CHOICES=Object.freeze([.125,.25,.5,.75,1,1.5,4]);
export const PAD_PRESETS_BANK2=Object.freeze(PAD_PRESETS.map((item,index)=>{
  const beats=BEAT_CHOICES[(index+2)%BEAT_CHOICES.length];
  return {name:item.fx+' '+beats+' BEAT',fx:item.fx,beats};
}));
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const finite=(n,a,b,label)=>{
  if(typeof n!=='number'||!Number.isFinite(n)||n<a||n>b)throw RangeError('Invalid '+label);
  return n;
};
const setAudio=(param,value,ctx)=>{
  const t=ctx.currentTime;param.cancelScheduledValues(t);param.setTargetAtTime(value,t,.015);
};
function effectSettings(fx,beats){
  const idx=BEAT_CHOICES.indexOf(beats);
  const rate=(idx<0?4:idx)+.5;
  return [fx==='FILTER'?.15:.55,fx==='GATE'?.65:.38,rate/7];
}
export class RekordboxInspiredFx {
  constructor(ctx){
    if(!ctx?.createGain||!ctx?.createBiquadFilter)throw Error('A real Web Audio context is required');
    this.ctx=ctx;this.input=ctx.createGain();this.output=ctx.createGain();
    this.colorFilter=ctx.createBiquadFilter();this.colorFilter.type='lowpass';this.colorFilter.frequency.value=20000;
    // Genuine neutral center bypass: never force a 20 Hz high-pass on a dry mix.
    this.colorBypass=ctx.createGain();this.colorBypass.gain.value=1;
    this.colorFilterPass=ctx.createGain();this.colorFilterPass.gain.value=0;
    this.color=new BrowserFxProcessor(ctx,{type:'mixer'});
    this.beat=new BrowserFxProcessor(ctx);this.beatFx2=new BrowserFxProcessor(ctx);this.pad=new BrowserFxProcessor(ctx);
    this.input.connect(this.colorFilter);this.input.connect(this.colorBypass);
    this.colorFilter.connect(this.colorFilterPass);
    this.colorFilterPass.connect(this.color.input);this.colorBypass.connect(this.color.input);
    this.color.output.connect(this.beat.input);this.beat.output.connect(this.beatFx2.input);
    this.beatFx2.output.connect(this.pad.input);
    this.pad.output.connect(this.output);
    this.tempo=120;this.colorName='FILTER';this.colorPosition=0;
    this.beatState={name:'ECHO',beats:1,wet:.4,enabled:false};
    this.beatStates=[{...this.beatState},{...this.beatState}];
    this.padBanks=[PAD_PRESETS.map(x=>({...x})),PAD_PRESETS_BANK2.map(x=>({...x}))];
    this.padActive=null;
    this.setColor('FILTER',0);
    this.setBeat(this.beatState);
  }
  setTempo(bpm){
    finite(bpm,1,400,'tempo');this.tempo=bpm;
    for(const processor of [this.beat,this.beatFx2,this.color,this.pad])processor.setTempo(bpm);
  }
  setBeat(settings,unit=0){
    if(![0,1].includes(unit))throw RangeError('Invalid Beat FX unit');
    const next={...this.beatStates[unit],...settings};
    if(!Object.hasOwn(BEAT_FX,next.name))throw RangeError('Unknown Beat FX');
    if(!BEAT_CHOICES.includes(next.beats))throw RangeError('Unsupported beat division');
    finite(next.wet,0,1,'Beat FX level');next.enabled=!!next.enabled;
    const processor=unit===0?this.beat:this.beatFx2;
    processor.select(BEAT_FX[next.name]);
    processor.setParameters(effectSettings(next.name,next.beats));
    processor.setAmount(next.wet);processor.setTempo(this.tempo);
    processor.setEnabled(next.enabled);
    this.beatStates[unit]=next;if(unit===0)this.beatState=next;
    return {...next};
  }
  setColor(name,position){
    if(!Object.hasOwn(COLOR_FX,name))throw RangeError('Unknown Sound Color FX');
    finite(position,-1,1,'COLOR knob');
    this.colorName=name;this.colorPosition=position;
    const amount=Math.abs(position);
    const filterEnabled=name==='FILTER'&&amount>.002;
    setAudio(this.colorBypass.gain,filterEnabled?0:1,this.ctx);
    setAudio(this.colorFilterPass.gain,filterEnabled?1:0,this.ctx);
    if(name==='FILTER'){
      this.color.setEnabled(false);
      this.colorFilter.type=position<0?'lowpass':'highpass';
      const cutoff=amount<.002?(position<0?20000:20):
        position<0?Math.max(90,20000*Math.pow(0.01,amount)):
        Math.min(10000,20*Math.pow(200,amount));
      setAudio(this.colorFilter.frequency,cutoff,this.ctx);
      setAudio(this.colorFilter.Q,.7+amount*3.5,this.ctx);
    }else{
      this.colorFilter.type='lowpass';
      setAudio(this.colorFilter.frequency,20000,this.ctx);
      this.color.select(COLOR_FX[name]);
      this.color.setParameters([position<0?.18:.74,.32,.5]);
      this.color.setAmount(amount*.8);
      this.color.setTempo(this.tempo);
      this.color.setEnabled(amount>.002);
    }
    return {name,position};
  }
  getPad(bank,index){
    if(![0,1].includes(bank)||!Number.isInteger(index)||index<0||index>=16)throw RangeError('Invalid pad address');
    return {...this.padBanks[bank][index]};
  }
  configurePad(bank,index,{fx,beats}){
    this.getPad(bank,index);
    if(!Object.hasOwn(BEAT_FX,fx)||!BEAT_CHOICES.includes(beats))throw RangeError('Invalid pad effect or beat division');
    this.padBanks[bank][index]={name:fx+' '+beats+' BEAT',fx,beats};
    return this.getPad(bank,index);
  }
  pressPad(index,{bank=0,owner='pointer'}={}){
    if(!Number.isInteger(index)||index<0||index>=16||![0,1].includes(bank))
      throw RangeError('Invalid pad address');
    const preset=this.padBanks[bank][index];
    if(this.padActive) this.releasePad();
    this.pad.select(BEAT_FX[preset.fx]);
    this.pad.setTempo(this.tempo);this.pad.setParameters(effectSettings(preset.fx,preset.beats));
    this.pad.setAmount(.65);this.pad.setEnabled(true);
    this.padActive={index,bank,owner,preset};
    return {...this.padActive};
  }
  releasePad(owner=null){
    if(!this.padActive || owner!==null&&this.padActive.owner!==owner)return false;
    this.pad.setEnabled(false);this.padActive=null;return true;
  }
  clear(){this.releasePad();this.setBeat({enabled:false},0);this.setBeat({enabled:false},1);this.setColor('FILTER',0);}
  state(){return {tempo:this.tempo,beat:{...this.beatState},beatUnits:this.beatStates.map(x=>({...x})),
    color:{name:this.colorName,position:this.colorPosition},pad:this.padActive&&{...this.padActive}};}
  dispose(){
    this.releasePad();
    for(const processor of [this.color,this.beat,this.beatFx2,this.pad])processor.dispose();
    this.input.disconnect();this.output.disconnect();this.colorFilter.disconnect();
    this.colorBypass.disconnect();this.colorFilterPass.disconnect();
  }
}
