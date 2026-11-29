/* Independent sample-buffer DJ FX engine for VECTOR.
   These are creative approximations of the named effect families and DO NOT
   implement proprietary Native Instruments algorithms or identical presets.
   AudioWorklet executes in the audio render thread, no network/DOM access. */
const MODES=new Set(['Digital LoFi','Beatmasher 2','Reverse Grain','Turntable FX',
  'Transpose Stretch','BeatSlicer Buffer','Auto Bouncer','Bouncer',
  'LaserSlicer','Bass-o-Matic','Strrretch (Slow)','Strrretch (Fast)']);
const clamp=(value,min=0,max=1)=>Math.max(min,Math.min(max,Number(value)||0));
const mod=(value,n)=>((value%n)+n)%n;
class VectorBufferFx extends AudioWorkletProcessor {
  constructor(options){
    super();
    const mode=options?.processorOptions?.mode;
    if(!MODES.has(mode))throw Error('Unknown buffer FX worklet mode');
    this.mode=mode;this.params=[.5,.5,.5];this.bpm=120;this.enabled=false;
    this.counter=0;this.captured=0;this.samples=null;this.length=0;
    this.position=0;this.modeStart=0;this.speedPhase=0;
    this.port.onmessage=message=>{
      const data=message.data||{};
      if(data.type==='configure'){
        if(MODES.has(data.mode)&&data.mode!==this.mode){this.mode=data.mode;this.reset();}
        if(Array.isArray(data.params)&&data.params.length===3&&
          data.params.every(Number.isFinite))this.params=data.params.map(x=>clamp(x));
        if(Number.isFinite(data.bpm)&&data.bpm>0)this.bpm=clamp(data.bpm,30,300);
      }else if(data.type==='trigger'){
        this.enabled=true;this.reset();
      }else if(data.type==='release'){
        this.enabled=false;this.reset();
      }
    };
  }
  reset(){this.counter=0;this.captured=0;this.samples=null;this.position=0;this.speedPhase=0;this.modeStart=0;this.hold=null;}
  prepare(){
    const beat=Math.max(32,Math.round(sampleRate*60/this.bpm));
    const twoBars=this.mode==='BeatSlicer Buffer';
    const target=Math.min(Math.round(sampleRate*8),beat*(twoBars?8:4));
    this.length=Math.max(256,target);
    this.samples=[new Float32Array(this.length),new Float32Array(this.length)];
    this.position=0;this.counter=0;this.captured=0;
  }
  sourceIndex(n,beat,params){
    const len=this.length,p=params,phase=this.modeStart++;
    if(this.mode==='Beatmasher 2'){
      const size=Math.max(16,Math.floor(beat*(.0625+p[2]*1.9375)));
      const rotation=Math.floor(p[1]*Math.floor(len/Math.max(1,beat/2)))*(beat/2);
      return mod(Math.floor(rotation)+mod(phase,size),len);
    }
    if(this.mode==='BeatSlicer Buffer'){
      const width=Math.max(32,Math.floor(beat/4));
      const steps=Math.max(1,Math.floor(len/width));
      const step=Math.floor(phase/width)%steps;
      const style=Math.floor(p[1]*5),pattern=Math.floor(p[2]*4);
      const mapped=mod(step*(style+1)+Math.floor(step/(pattern+1))*(pattern+1),steps);
      const buzz=1+Math.floor(p[0]*9);
      return mod(mapped*width+Math.floor(mod(phase,width)*buzz)%width,len);
    }
    if(this.mode==='LaserSlicer'||this.mode==='Bass-o-Matic'){
      const triplet=this.mode==='Bass-o-Matic';
      const division=triplet?3:4;
      const width=Math.max(16,Math.floor(beat/(division*(1+Math.floor(p[0]*6)))));
      const chunks=Math.max(1,Math.floor(len/width));
      const sequence=Math.floor(phase/width);
      const scramble=triplet?(sequence*3+Math.floor(sequence/3)*7):
        (sequence*5+Math.floor(sequence/2)*11);
      const slice=mod(scramble+Math.floor(p[1]*chunks),chunks);
      const flutter=triplet?1+Math.floor(p[2]*6):1+Math.floor(p[2]*11);
      return mod(slice*width+Math.floor(mod(phase*flutter,width)),len);
    }
    if(this.mode==='Strrretch (Slow)'||this.mode==='Strrretch (Fast)'){
      const fast=this.mode==='Strrretch (Fast)';
      const speed=fast?Math.max(.02,1.35-1.25*p[0]):Math.max(.02,1-.9*p[0]);
      const grain=Math.max(64,Math.floor(sampleRate*(.015+.085*(1-p[1]))));
      const step=Math.floor(phase/grain)*grain;
      return mod(step+Math.floor(mod(phase*speed,grain)),len);
    }
    if(this.mode==='Reverse Grain'){
      const size=Math.max(64,Math.round(sampleRate*(.015+p[1]*.49)));
      const speed=.15+p[2]*1.85;
      const cycle=Math.floor(phase/size)*size;
      return mod(cycle+size-1-Math.floor(mod(phase*speed,size)),len);
    }
    if(this.mode==='Transpose Stretch'){
      const stretch=.18+(1-p[0])*1.82;
      const semitones=(p[2]-.5)*24;
      const speed=stretch*Math.pow(2,semitones/12);
      const grain=Math.max(64,Math.round(sampleRate*(.005+p[1]*.28)));
      return mod(Math.floor(phase/grain)*grain+Math.floor(mod(phase*speed,grain)),len);
    }
    if(this.mode==='Turntable FX'){
      // A variable-speed braking/rewind transport on the captured audio.
      const fade=Math.min(1,phase/(Math.max(.1,.05+p[2]*2)*sampleRate));
      const speed=Math.max(.02,1-fade*(.65+.34*p[0]));
      this.speedPhase+=speed*(p[0]>.7?-1:1);
      return mod(Math.floor(this.speedPhase),len);
    }
    if(this.mode==='Auto Bouncer'){
      const width=Math.max(32,Math.floor(beat/(2+Math.floor(p[1]*7))));
      const step=Math.floor(phase/width),patterns=[1,2,4,3,8];
      const pattern=patterns[Math.min(4,Math.floor(p[2]*5))];
      const snap=mod(step*pattern,Math.max(1,Math.floor(len/width)));
      return mod(snap*width+mod(phase,width),len);
    }
    if(this.mode==='Bouncer'){
      const slice=Math.max(64,Math.floor(beat/(2+Math.floor(p[2]*12))));
      const speed=Math.pow(2,(p[0]-.5)*2);
      const offset=Math.floor((1-p[1])*Math.floor(len/4));
      return mod(offset+mod(Math.floor(phase*speed),slice),len);
    }
    return mod(n,len);
  }
  process(inputs,outputs){
    const input=inputs[0]||[],output=outputs[0]||[];
    const frames=output[0]?.length||128;
    if(!this.samples)this.prepare();
    const p=this.params;
    const beat=Math.max(32,Math.round(sampleRate*60/this.bpm));
    for(let i=0;i<frames;i++){
      if(!this.enabled){
        for(let ch=0;ch<output.length;ch++)output[ch][i]=input[ch]?.[i]||0;
        continue;
      }
      if(this.mode==='Digital LoFi'){
        // Real audio-thread sample hold + bit-depth reduction.
        const period=Math.max(1,Math.floor(1+Math.pow(p[2],2)*(sampleRate/100-1)));
        const bits=Math.max(2,Math.round(16-p[0]*14)),quant=Math.pow(2,bits-1);
        if(!this.hold||this.counter%period===0){
          this.hold=[clamp(input[0]?.[i]??0,-1,1),
            clamp(input[1]?.[i]??input[0]?.[i]??0,-1,1)];
        }
        for(let ch=0;ch<output.length;ch++){
          output[ch][i]=Math.round(this.hold[Math.min(ch,1)]*quant)/quant;
        }
        this.counter++;
        continue;
      }
      if(this.captured<this.length){
        for(let ch=0;ch<2;ch++){
          this.samples[ch][this.captured]=input[ch]?.[i]??input[0]?.[i]??0;
        }
        for(let ch=0;ch<output.length;ch++)output[ch][i]=input[ch]?.[i]||0;
        this.captured++;this.counter++;
        continue;
      }
      const position=this.sourceIndex(this.counter,beat,p);
      const edge=Math.min(position,this.length-position-1);
      const ramp=Math.min(1,edge/(sampleRate*.006)+.15);
      for(let ch=0;ch<output.length;ch++){
        const sample=this.samples[Math.min(ch,1)][position]||0;
        output[ch][i]=sample*ramp;
      }
      this.counter++;
    }
    return true;
  }
}
registerProcessor('vector-traktor-buffer',VectorBufferFx);
