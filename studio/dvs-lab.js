// Original VECTOR stereo-quadrature timecode diagnostic.
// Explicitly NOT a Serato Noisemap decoder. It never infers absolute vinyl position.
// Only user-supplied, known quadrature stereo control tones are supported.
export const DVS_NOMINAL_HZ=1000;
export const DVS_MIN_RMS=.018;
export const DVS_MIN_COHERENCE=.91;
export const DVS_WINDOW=2048;
export const DVS_RATE_MIN=.84;
export const DVS_RATE_MAX=1.16;

export class QuadratureSignalMeter {
  constructor(sampleRate,{windowSamples=DVS_WINDOW,nominalHz=DVS_NOMINAL_HZ}={}){
    if(!Number.isFinite(sampleRate)||sampleRate<8000||sampleRate>384000||
       !Number.isInteger(windowSamples)||windowSamples<128||windowSamples>16384||
       !Number.isFinite(nominalHz)||nominalHz<100||nominalHz>=sampleRate/4)
      throw RangeError('Invalid quadrature meter configuration');
    this.sampleRate=sampleRate;this.windowSamples=windowSamples;
    this.nominalHz=nominalHz;
    this.previous=null;this.reset();
  }
  reset(){
    this.n=0;this.left2=0;this.right2=0;this.cross=0;
    this.dot=0;this.vectorMagnitude=0;this.clipped=0;this.pairs=0;
  }
  push(left,right){
    if(!(left instanceof Float32Array||ArrayBuffer.isView(left))||
       !(right instanceof Float32Array||ArrayBuffer.isView(right))||
       left.length!==right.length)
      throw TypeError('DVS diagnostic requires matching stereo PCM arrays');
    let result=null;
    for(let i=0;i<left.length;i++){
      const l=left[i],r=right[i];
      if(!Number.isFinite(l)||!Number.isFinite(r)){
        this.previous=null;this.reset();continue;
      }
      this.left2+=l*l;this.right2+=r*r;
      if(Math.abs(l)>=.995||Math.abs(r)>=.995)this.clipped++;
      const previous=this.previous;
      if(previous){
        const cross=previous.l*r-previous.r*l;
        const dot=previous.l*l+previous.r*r;
        const magnitude=Math.hypot(previous.l,previous.r)*Math.hypot(l,r);
        this.cross+=cross;this.dot+=dot;this.vectorMagnitude+=magnitude;
        this.pairs++;
      }
      this.previous={l,r};this.n++;
      if(this.n>=this.windowSamples){
        const leftRms=Math.sqrt(this.left2/this.n);
        const rightRms=Math.sqrt(this.right2/this.n);
        const coherence=this.vectorMagnitude>0?
          Math.min(1,Math.hypot(this.cross,this.dot)/this.vectorMagnitude):0;
        const hz=this.pairs>0&&this.vectorMagnitude>0?
          Math.atan2(this.cross,this.dot)*this.sampleRate/(2*Math.PI):0;
        const rate=hz/this.nominalHz;
        const direction=rate>.01?'forward':rate<-.01?'reverse':'stationary';
        const valid=leftRms>=DVS_MIN_RMS&&rightRms>=DVS_MIN_RMS&&
          leftRms<.95&&rightRms<.95&&this.clipped===0&&
          coherence>=DVS_MIN_COHERENCE&&Math.abs(rate)>=.65&&
          Math.abs(rate)<=1.5;
        result={valid,source:'generic-quadrature',hz,rate,direction,
          rmsLeft:leftRms,rmsRight:rightRms,coherence,
          clipped:this.clipped,frames:this.n};
        this.reset();
      }
    }
    return result;
  }
}

// A deliberate, opt-in forward REL *tempo follower* for VECTOR's own tones.
// There is no backwards scratch or ABS position tracking in this module.
// Safe failure: a missing / invalid signal disarms, leaving the deck playing.
export class DvsTempoFollower {
  constructor({getDeck,onStatus=()=>{},clock=()=>performance.now()}={}){
    if(typeof getDeck!=='function')throw Error('DVS follower needs an actual VECTOR deck');
    this.getDeck=getDeck;this.onStatus=onStatus;this.clock=clock;
    this.enabled=false;this.index=0;this.baseRate=1;this.smoothed=null;
    this.lastApply=-Infinity;this.badFrames=0;
  }
  arm(index){
    if(!Number.isInteger(index)||index<0||index>3)throw RangeError('Invalid DVS deck');
    const deck=this.getDeck(index);
    if(!deck?.buffer||!deck.playing)throw Error('Load and play a deck before enabling DVS tempo follow');
    if(deck.keyLocked||deck.loop||deck.nudge||deck.scheduledRates?.length)
      throw Error('DVS tempo follow requires playback without Key Lock, active loop or tempo automation');
    this.index=index;this.baseRate=deck.rateAtTime(deck.ctx.currentTime);
    if(!Number.isFinite(this.baseRate)||this.baseRate<=0)throw Error('Invalid deck tempo');
    this.enabled=true;this.badFrames=0;this.smoothed=null;this.lastApply=-Infinity;
    this.onStatus('DVS REL tempo follow armed. Forward motion only.');return true;
  }
  disarm(reason='DVS control off'){
    const was=this.enabled;this.enabled=false;this.smoothed=null;this.badFrames=0;
    if(was)this.onStatus(reason);return was;
  }
  process(packet){
    if(!this.enabled)return false;
    const deck=this.getDeck(this.index);
    if(!deck?.playing||!deck?.buffer||deck.keyLocked||deck.loop||deck.nudge||
       deck.scheduledRates?.length){
      this.disarm('Deck transport changed; DVS follow stopped.');return false;
    }
    if(!packet?.valid||packet.direction!=='forward'||
       !Number.isFinite(packet.rate)||packet.rate<DVS_RATE_MIN||packet.rate>DVS_RATE_MAX){
      if(++this.badFrames>=3)this.disarm(packet?.direction==='reverse'?
        'Reverse signal detected; backwards playback is not supported.':'Control signal lost or out of safe speed range.');
      return false;
    }
    this.badFrames=0;
    this.smoothed=this.smoothed===null?packet.rate:this.smoothed*.75+packet.rate*.25;
    const now=this.clock();
    if(!Number.isFinite(now)||now-this.lastApply<120)return false;
    this.lastApply=now;
    const rate=Math.min(DVS_RATE_MAX,Math.max(DVS_RATE_MIN,this.smoothed));
    if(Math.abs(deck.rateAtTime(deck.ctx.currentTime)-rate)<.003)return false;
    deck.setRate(rate);return true;
  }
}


// RELATIVE-only, user-armed generic quadrature signal to the genuine native
// signed-speed scratch transport. Not a proprietary timecode/ABS decoder.
// Never invokes browser subprocess APIs. Bridge must come from Electron preload.
export class NativeQuadratureScratchFollower {
  constructor({bridge,clock=()=>performance.now(),onStatus=()=>{}}={}){
    if(typeof bridge?.snapshot!=='function'||typeof bridge?.control!=='function')
      throw Error('Native relative scratch needs the Electron control bridge.');
    this.bridge=bridge;this.clock=clock;this.onStatus=onStatus;
    this.enabled=false;this.deck=-1;this.bad=0;this.last=-Infinity;this.busy=false;
  }
  async arm(deck,packet){
    if(!Number.isInteger(deck)||deck<0||deck>3||!packet?.valid||
       !Number.isFinite(packet.rate)||Math.abs(packet.rate)>.01&&Math.abs(packet.rate)>2)
      throw Error('Use a readable quadrature input signal and valid native deck.');
    const state=await this.bridge.snapshot();
    if(!state?.available||!state.running||deck>=state.deckCount)
      throw Error('Start the native WAV session before arming relative scratch.');
    this.deck=deck;this.enabled=true;this.bad=0;this.last=-Infinity;
    this.onStatus('Native REL signed-speed scratch armed. No absolute vinyl position.');
    return true;
  }
  async disarm(reason='Native scratch released'){
    const was=this.enabled;this.enabled=false;this.bad=0;
    if(was){
      try{await this.bridge.control({action:'scratchOff',deck:this.deck});}
      catch{/* Native process may already be terminated. */}
      this.onStatus(reason);
    }
    return was;
  }
  async process(packet){
    if(!this.enabled||this.busy)return false;
    if(!packet?.valid||!Number.isFinite(packet.rate)||
       Math.abs(packet.rate)>2||packet.coherence<.91||packet.clipped!==0){
      if(++this.bad>=3)await this.disarm('Native DVS input lost or invalid; scratch released.');
      return false;
    }
    this.bad=0;
    const now=this.clock();
    if(!Number.isFinite(now)||now-this.last<40)return false;
    this.last=now;
    this.busy=true;
    try{
      await this.bridge.control({action:'scratch',deck:this.deck,
        value:Math.round(packet.rate*1000)/1000});
      return true;
    }catch{
      await this.disarm('Native session stopped; scratch released.');
      return false;
    }finally{this.busy=false;}
  }
}


// Original VECTOR-ABS-1 position follower. Opt-in Electron transport only.
// Requires consecutive CRC-validated digital timecode packets from a dedicated
// off-AudioWorklet Web Worker. Commercial vinyl code is NOT understood.
export class NativeVectorAbsFollower{
  constructor({bridge,clock=()=>performance.now(),onStatus=()=>{},
    offsetMs=0}={}){
    if(typeof bridge?.snapshot!=='function'||typeof bridge?.control!=='function')
      throw Error('VECTOR ABS requires a native Electron bridge.');
    if(!Number.isFinite(offsetMs)||offsetMs<0||offsetMs>400)
      throw RangeError('DVS latency calibration must be 0..400ms.');
    this.bridge=bridge;this.clock=clock;this.onStatus=onStatus;
    this.offsetMs=offsetMs;this.enabled=false;this.deck=-1;
    this.last=-Infinity;this.lastCounter=null;this.lastDirection=null;
    this.bad=0;this.busy=false;
  }
  async arm(deck,packet){
    if(!Number.isInteger(deck)||deck<0||deck>3||
       packet?.source!=='vector-abs-v1'||!packet.locked||
       !Number.isSafeInteger(packet.positionMs)||packet.positionMs<0||
       packet.positionMs>3600000||!Number.isFinite(packet.rate)||
       Math.abs(packet.rate)>.01&&Math.abs(packet.rate)>2)
      throw Error('CRC-locked VECTOR-ABS digital control media are required.');
    const state=await this.bridge.snapshot();
    if(!state?.available||!state.running||deck>=state.deckCount)
      throw Error('Start the target native WAV deck before arming VECTOR ABS.');
    this.deck=deck;this.enabled=true;this.bad=0;this.last=-Infinity;
    this.lastCounter=null;this.lastDirection=null;
    this.onStatus('VECTOR ABS armed (independent protocol, not vendor vinyl).');
    return true;
  }
  async disarm(reason='VECTOR ABS released'){
    const was=this.enabled;this.enabled=false;this.bad=0;
    if(was){
      try{await this.bridge.control({action:'scratchOff',deck:this.deck});}
      catch{/* Native session may already have exited. */}
      this.onStatus(reason);
    }
    return was;
  }
  async process(packet){
    if(!this.enabled||this.busy)return false;
    if(packet?.source!=='vector-abs-v1'||!packet.locked||
       !Number.isInteger(packet.counter)||!Number.isSafeInteger(packet.positionMs)||
       !Number.isFinite(packet.rate)||Math.abs(packet.rate)>.01&&Math.abs(packet.rate)>2||
       packet.quality<.77){
      if(++this.bad>=3)await this.disarm('Invalid VECTOR-ABS timecode lock.');
      return false;
    }
    const direction=packet.rate<0?-1:1;
    if(this.lastCounter!==null){
      const step=(packet.counter-this.lastCounter)*direction;
      if(this.lastDirection!==direction||step<1||step>4){
        await this.disarm('Lost VECTOR-ABS sequence/direction synchronization.');
        return false;
      }
    }
    this.bad=0;
    const now=this.clock();
    if(!Number.isFinite(now)||now-this.last<30)return false;
    const adjusted=Math.round(packet.positionMs+this.offsetMs*packet.rate);
    if(adjusted<0||adjusted>3600000){
      await this.disarm('VECTOR-ABS position reached native media limits.');return false;
    }
    this.last=now;this.lastCounter=packet.counter;this.lastDirection=direction;
    this.busy=true;
    try{
      await this.bridge.control({action:'absPosition',deck:this.deck,
        positionMs:adjusted,rate:Math.round(packet.rate*1000)/1000});
      return true;
    }catch{
      await this.disarm('VECTOR-ABS transport unavailable.');
      return false;
    }finally{this.busy=false;}
  }
}
