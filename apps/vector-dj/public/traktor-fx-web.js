// Independent Web Audio DSP inspired by Traktor's documented effect families.
// This is NOT NI source code, a licensed Traktor plugin, or sound-identical
// reproduction. Specialized buffer effects are not silently faked.
import {DECK_FX_BY_NAME,MIXER_FX_BY_NAME} from './traktor-fx-catalog.js';
const clamp=(n,min=0,max=1)=>Math.max(min,Math.min(max,Number(n)||0));
const hz=(a,b,t)=>a*Math.pow(b/a,clamp(t));
const toNumber=x=>Number.isFinite(Number(x))?Number(x):0;
let irCache=new WeakMap();
function roomImpulse(ctx,seconds=1.7,decay=4.5){
  let rooms=irCache.get(ctx);if(!rooms)irCache.set(ctx,rooms=new Map());
  const id=seconds+':'+decay;if(rooms.has(id))return rooms.get(id);
  const rate=ctx.sampleRate||48000,len=Math.ceil(rate*seconds);
  const buffer=ctx.createBuffer(2,len,rate);let seed=348719;
  for(let c=0;c<2;c++){
    const data=buffer.getChannelData(c);
    for(let i=0;i<len;i++){
      seed=(Math.imul(seed,1664525)+1013904223)|0;
      const t=i/rate;
      data[i]=(seed/2147483648)*Math.exp(-decay*t)*(1-.5*t/seconds);
    }
  }
  rooms.set(id,buffer);return buffer;
}
// Effects with their own topology; everything that feeds back passes through a DelayNode and stays below unity.
function buildVariant(fx,kind){
  const ctx=fx.ctx,keep=node=>{fx.audioNodes.push(node);return node;};
  const filter=(type,q)=>{const f=keep(ctx.createBiquadFilter());f.type=type;if(q!==undefined)f.Q.value=q;return f;};
  const amp=value=>keep(gain(ctx,value)),delay=max=>keep(ctx.createDelay(max));
  const chain=(...nodes)=>{nodes.reduce((a,b)=>(a.connect(b),b));return nodes;};
  const lfo=type=>{const o=ctx.createOscillator();o.type=type;o.start();fx.sources.push(o);return o;};
  const input=amp(1),output=amp(1);let units;
  if(kind==='delay-pingpong'){
    const tone=filter('lowpass',-3),left=delay(8),right=delay(8),toRight=amp(.4),toLeft=amp(.4),merger=keep(ctx.createChannelMerger(2));
    chain(input,tone,left,toRight,right,toLeft,left);
    left.connect(merger,0,0);right.connect(merger,0,1);merger.connect(output);
    units={tone,left,right,toRight,toLeft};
  }else if(kind==='delay-ramp'){
    const tone=filter('lowpass',-3),line=delay(8),feedback=amp(.5),ramp=lfo('sawtooth'),depth=amp(0);
    chain(input,tone,line,output);chain(line,feedback,tone);chain(ramp,depth);depth.connect(line.delayTime);
    units={tone,line,feedback,ramp,depth};
  }else if(kind==='reverb-ice'){
    const conv=keep(ctx.createConvolver());conv.buffer=roomImpulse(ctx,2.6,2.2);
    const loop=delay(1),color=filter('bandpass',4),icing=amp(.5);
    chain(input,conv,output);chain(conv,loop,color,icing,loop);icing.connect(output);
    units={conv,loop,color,icing};
  }else if(kind==='reverb-t3'){
    const high=filter('highpass'),low=filter('lowpass'),pre=delay(1),conv=keep(ctx.createConvolver());
    conv.buffer=roomImpulse(ctx,3.2,1.5);chain(input,high,low,pre,conv,output);
    units={high,low,pre,conv};
  }else if(kind==='flanger-flux'){
    const line=delay(.05),feedback=amp(.5),sweep=lfo('triangle'),depth=amp(.0002);
    chain(input,line,output);chain(line,feedback,line);chain(sweep,depth);depth.connect(line.delayTime);input.connect(output);
    units={line,feedback,sweep,depth};
  }else if(kind==='phaser-flux'){
    const stages=Array.from({length:6},()=>filter('allpass')),loop=delay(.05),feedback=amp(.4);
    chain(input,...stages,output);chain(stages.at(-1),loop,feedback,stages[0]);input.connect(output);
    units={stages,loop,feedback};
  }else{
    // 24 dB per octave: two identical stages in series.
    const lows=[filter('lowpass'),filter('lowpass')];
    if(kind==='filter92'){
      const highs=[filter('highpass'),filter('highpass')];chain(input,...highs,...lows,output);units={highs,lows};
    }else{
      const sweep=lfo(kind==='filter92-pulse'?'square':'triangle'),depth=amp(400);
      chain(input,...lows,output);chain(sweep,depth);for(const f of lows)depth.connect(f.frequency);
      units={lows,sweep,depth};
    }
  }
  // Resonant variants turn themselves down so they stay near the level of the dry signal.
  units.output=output;fx.units=units;fx.fxInput=input;fx.fxOutput=output;
}
function applyVariant(fx,kind){
  const ctx=fx.ctx,p=fx.params,u=fx.units,beat=60/fx.bpm,to=(param,value)=>set(param,value,ctx);
  const division=[1/8,1/4,1/2,3/4,1,3/2,4][Math.min(6,Math.floor(p[2]*7))];
  if(kind==='delay-pingpong'){
    const seconds=Math.min(7.5,Math.max(.009,beat*division));
    to(u.left.delayTime,seconds);to(u.right.delayTime,seconds);
    to(u.toRight.gain,.05+p[1]*.75);to(u.toLeft.gain,.05+p[1]*.75);to(u.tone.frequency,hz(250,15000,1-p[0]));
  }else if(kind==='delay-ramp'){
    // The delay time slides from long to short, once every DURATION beats.
    const base=Math.min(3.5,Math.max(.02,beat*division));
    to(u.line.delayTime,base);to(u.depth.gain,-base*.8);
    to(u.ramp.frequency,1/(beat*(1+Math.round(p[1]*15))));to(u.tone.frequency,hz(250,15000,1-p[0]));
  }else if(kind==='reverb-ice'){
    to(u.icing.gain,.1+p[0]*.82);to(u.color.frequency,hz(700,9000,p[1]));to(u.loop.delayTime,.015+p[2]*.18);
  }else if(kind==='reverb-t3'){
    to(u.low.frequency,hz(350,18000,p[0]));to(u.high.frequency,hz(25,1000,p[1]));to(u.pre.delayTime,p[2]*.25);
  }else if(kind==='flanger-flux'){
    to(u.feedback.gain,p[0]*.88);to(u.output.gain,.5*(1-p[0]*.6));to(u.line.delayTime,1/hz(60,1500,p[1]));
    to(u.depth.gain,p[2]*.0004);to(u.sweep.frequency,.05+p[2]*.4);
  }else if(kind==='phaser-flux'){
    to(u.feedback.gain,p[0]*.82);to(u.output.gain,.5*(1-p[0]*.55));
    u.stages.forEach((f,i)=>{to(f.frequency,Math.min(16000,hz(120,3000,p[1])*Math.pow(1+p[2],i)));to(f.Q,.7);});
    to(u.loop.delayTime,.003);
  }else if(kind==='filter92'){
    for(const f of u.highs){to(f.frequency,hz(20,7000,p[0]));to(f.Q,p[1]*3);}
    for(const f of u.lows){to(f.frequency,hz(250,20000,p[2]));to(f.Q,p[1]*3);}
    to(u.output.gain,1-p[1]*.55);
  }else{
    const rates=[.25,.5,1,2,4],base=hz(180,9000,p[0]),pulse=kind==='filter92-pulse';
    for(const f of u.lows){to(f.frequency,base);to(f.Q,(pulse?p[1]:p[2])*4);}
    to(u.output.gain,1-(pulse?p[1]:p[2])*.6);
    // D/RNG sets depth; SHAPE picks the LFO speed per beat (Pulse: AMT is depth, SOFTEN the speed).
    to(u.depth.gain,base*.9*(pulse?p[2]:p[0]));to(u.sweep.frequency,fx.bpm/60*rates[Math.min(4,Math.floor((pulse?p[0]:p[1])*5))]);
  }
}
const VARIANTS=new Set(['delay-pingpong','delay-ramp','reverb-ice','reverb-t3','flanger-flux','phaser-flux','filter92','filter92-lfo','filter92-pulse']);
function set(param,value,ctx){
  const when=ctx.currentTime;
  if(!Number.isFinite(value))throw Error('Invalid DSP parameter value');
  param.cancelScheduledValues(when);
  param.setTargetAtTime(value,when,.016);
}
function gain(ctx,amount=1){const node=ctx.createGain();node.gain.value=amount;return node;}
function noise(ctx){
  const buffer=ctx.createBuffer(1,Math.ceil(ctx.sampleRate),ctx.sampleRate),data=buffer.getChannelData(0);
  let state=13579;
  for(let i=0;i<data.length;i++){
    state=(Math.imul(state,1103515245)+12345)|0;
    data[i]=(state/2147483648)*.5;
  }
  const src=ctx.createBufferSource();src.buffer=buffer;src.loop=true;src.start();
  return src;
}
function shaper(ctx,kind,amount){
  const node=ctx.createWaveShaper();const curve=new Float32Array(4096);
  const drive=1+amount*22;const bits=Math.max(2,Math.round(16-amount*14));
  for(let i=0;i<curve.length;i++){
    const x=(i/(curve.length-1))*2-1;
    curve[i]=kind==='lofi'?Math.round(x*Math.pow(2,bits-1))/Math.pow(2,bits-1):
      Math.tanh(drive*x)/Math.tanh(drive);
  }
  node.curve=curve;node.oversample=kind==='lofi'?'none':'2x';return node;
}
export class BrowserFxProcessor {
  constructor(ctx,{type='deck'}={}){
    this.ctx=ctx;this.type=type;this.input=gain(ctx);this.output=gain(ctx);
    this.dry=gain(ctx,1);this.wet=gain(ctx,0);this.input.connect(this.dry);
    this.dry.connect(this.output);this.wet.connect(this.output);
    this.enabled=false;this.name='';this.amount=0;this.params=[.5,.5,.5];this.bpm=120;
    this.audioNodes=[];this.sources=[];this.fxInput=null;this.fxOutput=null;this.wetOnly=false;
  }
  select(name){
    const catalog=this.type==='mixer'?MIXER_FX_BY_NAME:DECK_FX_BY_NAME;
    if(name&&!catalog.has(name))throw Error('Unknown effect: '+name);
    if(name&&catalog.get(name).status==='pending-worklet')
      throw Error(name+' requires an audio-buffer worklet and is not available yet.');
    if(name===this.name)return;
    this.disposeGraph();
    this.enabled=false;
    this.name=name||'';
    if(!name){this.apply();return;}
    const entry=catalog.get(name);
    const ctx=this.ctx,kind=entry.kind;
    let first=null,last=null;
    const connect=(node)=>{
      this.audioNodes.push(node);
      if(!first)first=node;
      if(last)last.connect(node);
      last=node;return node;
    };
    const src=source=>{this.sources.push(source);return source;};
    if(VARIANTS.has(kind)){
      buildVariant(this,kind);
    }else if(kind==='delay'){
      const filter=connect(ctx.createBiquadFilter());
      filter.type='lowpass';
      const delay=connect(ctx.createDelay(8));
      const feedback=gain(ctx,.38);
      delay.connect(feedback);feedback.connect(filter);
      this.audioNodes.push(feedback);
      this.units={filter,delay,feedback};
    }else if(kind==='reverb'){
      const high=connect(ctx.createBiquadFilter());high.type='highpass';
      const low=connect(ctx.createBiquadFilter());low.type='lowpass';
      const pre=connect(ctx.createDelay(1));
      const conv=connect(ctx.createConvolver());conv.buffer=roomImpulse(ctx);
      this.units={high,low,pre,conv};
    }else if(['flanger','flanger-pulse'].includes(kind)){
      const delay=connect(ctx.createDelay(.5));
      const oscillator=src(ctx.createOscillator());
      oscillator.type=kind==='flanger-pulse'?'square':'sine';
      const mod=gain(ctx,.004);oscillator.connect(mod);mod.connect(delay.delayTime);
      const feedback=gain(ctx,.3);
      delay.connect(feedback);feedback.connect(delay);
      oscillator.start();
      this.audioNodes.push(mod,feedback);
      this.units={delay,oscillator,mod,feedback};
    }else if(kind==='phaser'||kind==='phaser-pulse'){
      const stages=[];
      for(let i=0;i<4;i++){const f=connect(ctx.createBiquadFilter());f.type='allpass';stages.push(f);}
      const oscillator=src(ctx.createOscillator());
      oscillator.type=kind==='phaser-pulse'?'triangle':'sine';
      const modulators=stages.map((f,i)=>{
        const mod=gain(ctx,70*(i+1));
        oscillator.connect(mod);mod.connect(f.frequency);this.audioNodes.push(mod);
        return mod;
      });
      oscillator.start();
      this.units={stages,oscillator,modulators};
    }else if(['filter','filter-lfo','filter-pulse','peak'].includes(kind)){
      const firstFilter=connect(ctx.createBiquadFilter());
      const second=kind==='filter'?connect(ctx.createBiquadFilter()):null;
      this.units={firstFilter,second};
      if(kind==='filter-lfo'||kind==='filter-pulse'){
        const oscillator=src(ctx.createOscillator());
        oscillator.type=kind==='filter-pulse'?'sawtooth':'triangle';
        const mod=gain(ctx,400);
        oscillator.connect(mod);mod.connect(firstFilter.frequency);oscillator.start();
        this.audioNodes.push(mod);Object.assign(this.units,{oscillator,mod});
      }
    }else if(kind==='formant'){
      const branches=[ctx.createBiquadFilter(),ctx.createBiquadFilter(),ctx.createBiquadFilter()];
      const mix=gain(ctx,.5);
      for(const f of branches){f.type='bandpass';f.connect(mix);this.audioNodes.push(f);}
      first=mix;last=mix;
      this.units={branches,mix};this.fxInput=gain(ctx);
      this.fxInput.connect(branches[0]);this.fxInput.connect(branches[1]);this.fxInput.connect(branches[2]);
      this.audioNodes.push(this.fxInput);
    }else if(kind==='ring'){
      const modulated=connect(gain(ctx,.5));
      const oscillator=src(ctx.createOscillator());oscillator.type='sine';
      const amplitude=gain(ctx,.5);oscillator.connect(amplitude);amplitude.connect(modulated.gain);
      oscillator.start();this.audioNodes.push(amplitude);
      this.units={modulated,oscillator,amplitude};
    }else if(kind==='drive'||kind==='lofi'){
      const tone=connect(ctx.createBiquadFilter());tone.type='lowpass';
      const shape=connect(shaper(ctx,kind,.5));
      this.units={tone,shape,kind};
    }else if(kind==='gate'){
      const gate=connect(gain(ctx,.5));
      const oscillator=src(ctx.createOscillator());oscillator.type='square';
      const depth=gain(ctx,.48);oscillator.connect(depth);depth.connect(gate.gain);
      oscillator.start();this.audioNodes.push(depth);
      this.units={gate,oscillator,depth};
    }else if(kind==='macro'){
      const filter=connect(ctx.createBiquadFilter());
      const drive=connect(shaper(ctx,'drive',.5));
      const delay=connect(ctx.createDelay(3));
      const tone=connect(ctx.createBiquadFilter());tone.type='lowpass';
      const feedback=gain(ctx,.28);
      delay.connect(feedback);feedback.connect(delay);
      const gate=connect(gain(ctx,.78));
      const lfo=src(ctx.createOscillator());
      const modulation=gain(ctx,200);
      lfo.connect(modulation);modulation.connect(filter.frequency);
      lfo.start();this.audioNodes.push(feedback,modulation);
      this.units={filter,drive,delay,tone,feedback,gate,lfo,modulation};
    }else if(kind==='buffer'){
      if(!ctx.audioWorklet||typeof globalThis.AudioWorkletNode!=='function')
        throw Error('This browser cannot run AudioWorklet buffer effects.');
      const processor=connect(new globalThis.AudioWorkletNode(ctx,'vector-traktor-buffer',{
        numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],
        processorOptions:{mode:name}
      }));
      this.units={processor};
    }else if(kind==='noise'){
      // Noise Mixer FX is intentionally a generated source, not a pass-through.
      const buffer=src(noise(ctx)),filter=ctx.createBiquadFilter();
      filter.type='highpass';buffer.connect(filter);filter.connect(this.wet);
      this.audioNodes.push(filter);this.units={noise:buffer,filter};
      this.apply();return;
    }else throw Error('Missing native DSP graph for '+name);
    if(!this.fxInput){this.fxInput=first;this.fxOutput=last;}
    if(this.fxInput)this.input.connect(this.fxInput);
    if(this.fxOutput)this.fxOutput.connect(this.wet);
    this.apply();
  }
  setWetOnly(value){this.wetOnly=!!value;this.apply();}
  setEnabled(value){
    const next=!!value;
    if(next!==this.enabled&&this.units?.processor)
      this.units.processor.port.postMessage({type:next?'trigger':'release'});
    this.enabled=next;this.apply();
  }
  setAmount(value){if(!Number.isFinite(Number(value)))throw Error('Invalid wet amount');this.amount=clamp(value);this.apply();}
  setParameters(params){
    if(!Array.isArray(params)||params.length!==3||params.some(x=>!Number.isFinite(Number(x))))
      throw Error('FX parameters must be three finite 0..1 numbers.');
    this.params=params.map(x=>clamp(x));this.apply();
  }
  setTempo(bpm){if(!Number.isFinite(bpm)||bpm<=0||bpm>400)throw Error('Invalid FX tempo');this.bpm=bpm;this.apply();}
  apply(){
    const ctx=this.ctx,p=this.params,w=this.enabled&&this.name?this.amount:0,u=this.units;
    // Linear mixing deliberately matches the rest of the existing FX chain.
    set(this.dry.gain,w>0&&this.wetOnly?0:1-w,ctx);
    set(this.wet.gain,w,ctx);
    if(!this.name||!u)return;
    const kind=(this.type==='mixer'?MIXER_FX_BY_NAME:DECK_FX_BY_NAME).get(this.name).kind;
    if(VARIANTS.has(kind))applyVariant(this,kind);
    else if(kind==='delay'){
      const bars=[1/32,1/16,1/8,3/16,1/4,3/8,1];
      const beats=this.name==='Dotted Delay'?0.75:this.name==='Dual Delay'?1.5:
        this.name==='Tape Delay'?Math.max(.0625,2-p[2]*1.85):4*bars[Math.min(6,Math.floor(p[2]*7))];
      const seconds=Math.min(7.5,Math.max(.009,60/this.bpm*beats));
      set(u.delay.delayTime,seconds,ctx);
      set(u.feedback.gain,Math.min(.8,.05+p[1]*.68),ctx);
      set(u.filter.frequency,hz(250,15000,1-p[0]),ctx);
    }else if(kind==='reverb'){
      set(u.high.frequency,hz(25,1000,p[0]),ctx);
      set(u.low.frequency,hz(350,18000,p[1]),ctx);
      if(u.pre)set(u.pre.delayTime,this.name==='Reverb'&&this.type==='deck'?p[2]*.12:0,ctx);
    }else if(kind==='flanger'||kind==='flanger-pulse'){
      // SPRD/SHAPE widens the sweep, FEEDB is the resonance, RATE/AMNT the speed.
      set(u.delay.delayTime,.006+.018*(p[0]??.5),ctx);
      set(u.mod.gain,.0005+.0055*(p[0]??.5),ctx);
      set(u.feedback.gain,.82*(p[1]??.4),ctx);
      set(u.oscillator.frequency,.04+Math.pow(p[2]??.3,2)*12,ctx);
    }else if(kind==='phaser'||kind==='phaser-pulse'){
      u.stages.forEach((f,i)=>{
        set(f.frequency,hz(180,3500,p[0])*(1+i*.27),ctx);
        set(f.Q,.3+p[1]*11,ctx);
      });
      set(u.oscillator.frequency,.05+p[2]*7,ctx);
    }else if(kind==='filter'){
      if(u.second){
        u.firstFilter.type='highpass';u.second.type='lowpass';
        set(u.firstFilter.frequency,hz(20,7000,p[0]),ctx);
        set(u.second.frequency,hz(250,20000,p[2]),ctx);
        set(u.firstFilter.Q,.7+p[1]*15,ctx);
        set(u.second.Q,.7+p[1]*15,ctx);
      }else{
        u.firstFilter.type='lowpass';
        set(u.firstFilter.frequency,hz(70,18000,1-p[2]),ctx);
      }
    }else if(kind==='filter-lfo'||kind==='filter-pulse'){
      u.firstFilter.type='lowpass';
      set(u.firstFilter.frequency,hz(180,9000,p[0]),ctx);
      set(u.firstFilter.Q,.4+p[1]*14,ctx);
      set(u.mod.gain,150+p[2]*3000,ctx);
      set(u.oscillator.frequency,this.bpm/60*(.25+p[0]*7),ctx);
    }else if(kind==='peak'){
      u.firstFilter.type='peaking';
      set(u.firstFilter.frequency,hz(150,12000,p[1]),ctx);
      set(u.firstFilter.Q,.3+p[0]*14,ctx);
      set(u.firstFilter.gain,p[2]*16,ctx);
    }else if(kind==='formant'){
      const vowels=[[800,1250,2600],[400,1700,2600],[300,2200,3000],[450,800,2600],[350,650,2200]];
      const index=Math.min(4,Math.floor(p[1]*5));
      u.branches.forEach((f,i)=>{set(f.frequency,vowels[index][i],ctx);set(f.Q,2+p[0]*19,ctx);});
    }else if(kind==='ring'){
      set(u.oscillator.frequency,hz(100,8371,p[2]),ctx);
      u.oscillator.type=p[1]>.66?'square':'sine';
      set(u.modulated.gain,.5*(1-p[0]),ctx);
      set(u.amplitude.gain,.5+.5*p[0],ctx);
    }else if(kind==='drive'||kind==='lofi'){
      set(u.tone.frequency,hz(450,18000,p[0]),ctx);
      u.shape.curve=shaper(ctx,kind,p[2]).curve;
    }else if(kind==='gate'){
      set(u.oscillator.frequency,Math.min(32,this.bpm/60*(1+Math.round(p[2]*15))),ctx);
      set(u.depth.gain,.45+p[1]*.05,ctx);
    }else if(kind==='macro'){
      // Seven macro presets are independent creative combinations. Their
      // single knob controls filter sweep, coloration, delay and movement.
      // These do not replicate NI's proprietary macro mappings.
      const profiles={
        Wormhole:{filter:'bandpass',base:150,top:12000,drive:.4,delay:.5,lfo:1.2,feedback:.62},
        GranuPhase:{filter:'allpass',base:220,top:6000,drive:.12,delay:.35,lfo:4.2,feedback:.45},
        PolarWind:{filter:'highpass',base:90,top:9000,drive:.07,delay:.25,lfo:.6,feedback:.15},
        EventHorizon:{filter:'lowpass',base:80,top:15500,drive:.32,delay:.75,lfo:.15,feedback:.74},
        Zzzurp:{filter:'bandpass',base:500,top:11500,drive:.9,delay:.13,lfo:8,feedback:.31},
        FlightTest:{filter:'notch',base:320,top:10000,drive:.14,delay:1.5,lfo:2.4,feedback:.68},
        DarkMatter:{filter:'lowpass',base:90,top:4500,drive:1,delay:.4,lfo:.08,feedback:.22}
      };
      const profile=profiles[this.name];
      if(!profile)throw Error('Unimplemented macro FX '+this.name);
      const intensity=p[0],motion=p[1],feedbackAmount=p[2];
      u.filter.type=profile.filter;
      set(u.filter.frequency,hz(profile.base,profile.top,intensity),ctx);
      set(u.filter.Q,.5+intensity*12,ctx);
      set(u.delay.delayTime,Math.min(2.5,
        Math.max(.008,(60/this.bpm)*profile.delay*(1-.5*intensity))),ctx);
      set(u.tone.frequency,hz(350,17000,1-intensity*.75),ctx);
      set(u.feedback.gain,Math.min(.78,.05+profile.feedback*feedbackAmount),ctx);
      set(u.gate.gain,Math.max(.18,1-intensity*.55),ctx);
      set(u.modulation.gain,35+motion*1200,ctx);
      set(u.lfo.frequency,Math.min(18,profile.lfo*(.3+motion*2)),ctx);
      u.drive.curve=shaper(ctx,'drive',Math.min(1,profile.drive*intensity)).curve;
    }else if(kind==='buffer'){
      u.processor.port.postMessage({type:'configure',mode:this.name,
        params:[...p],bpm:this.bpm});
    }else if(kind==='noise'){
      set(u.filter.frequency,hz(150,8500,p[0]),ctx);
    }
  }
  disposeGraph(){
    try{this.input.disconnect();}catch{}
    this.input.connect(this.dry);
    try{this.wet.disconnect();}catch{}
    this.wet.connect(this.output);
    for(const src of this.sources){try{src.stop();}catch{}try{src.disconnect();}catch{}}
    for(const node of this.audioNodes){try{node.disconnect();}catch{}}
    this.sources=[];this.audioNodes=[];this.units=null;this.fxInput=null;this.fxOutput=null;
  }
  dispose(){
    this.disposeGraph();this.input.disconnect();this.dry.disconnect();
    this.wet.disconnect();this.output.disconnect();
  }
}
export class BrowserFxRack {
  constructor(ctx){
    this.ctx=ctx;this.input=gain(ctx);this.output=gain(ctx);
    this.slots=[0,1,2].map(()=>new BrowserFxProcessor(ctx));
    this.mixer=new BrowserFxProcessor(ctx,{type:'mixer'});
    let last=this.input;
    for(const slot of this.slots){last.connect(slot.input);last=slot.output;}
    last.connect(this.mixer.input);this.mixer.output.connect(this.output);
    this.mode='single';this.sendOnly=false;
  }
  setSendOnly(enabled){
    this.sendOnly=!!enabled;
    for(const node of [...this.slots,this.mixer])node.setWetOnly(false);
    if(this.sendOnly){
      // Only the last enabled serial processor contributes processed audio.
      // This prevents parallel AUX routing from doubling the original track.
      const active=[...this.slots,this.mixer].filter(node=>node.enabled&&node.name);
      if(active.length)active.at(-1).setWetOnly(true);
    }
  }
  setMode(mode){
    if(!['single','group'].includes(mode))throw Error('FX mode must be single or group');
    this.mode=mode;
    if(mode==='single'){
      for(const slot of this.slots.slice(1))slot.setEnabled(false);
    }
  }
  configure(index,{name='',enabled=false,amount=.5,params=[.5,.5,.5]}={}){
    if(!Number.isInteger(index)||index<0||index>=3)throw Error('Invalid FX slot');
    if(this.mode==='single'&&index!==0&&enabled)
      throw Error('Additional FX slots require group mode');
    const slot=this.slots[index];
    slot.select(name);slot.setParameters(params);slot.setAmount(amount);slot.setEnabled(enabled);
    this.setSendOnly(this.sendOnly);
  }
  configureMixer({name='Filter',enabled=false,amount=.5}={}){
    this.mixer.select(name);
    this.mixer.setParameters([amount,amount,amount]);this.mixer.setAmount(amount);
    this.mixer.setEnabled(enabled);this.setSendOnly(this.sendOnly);
  }
  setTempo(bpm){for(const effect of [...this.slots,this.mixer])effect.setTempo(bpm);}
  clear(){for(const slot of this.slots){slot.setEnabled(false);slot.setAmount(0);}this.mixer.setEnabled(false);}
  dispose(){for(const slot of [...this.slots,this.mixer])slot.dispose();this.input.disconnect();this.output.disconnect();}
}
