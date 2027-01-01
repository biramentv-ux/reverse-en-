import { positionAt } from './dsp.js';
import { beatLoop, syncPlan, trackGrid,tempoMarkers} from './beatgrid.js';
import { planTempoFollow, planFourDeckAlignment } from './sync-schedule.js';
import {registerPitch,paddedPitchBuffer,pitchNode,pitchLatency,PITCH_PREROLL,PITCH_PREFIX} from './pitch.js';
import {DeckEffects,echoSeconds} from './effects.js';
import {BrowserFxRack} from './traktor-fx-web.js';
import {RekordboxInspiredFx} from './rekordbox-fx.js';
import {GlobalFxMatrix,defaultGlobalFxState} from './global-fx-matrix.js';
import {Sampler} from './sampler.js';
import {PatternPlayer} from './pattern-player.js';
import {PreviewDeck} from './preview-deck.js';
import {RemixGrid} from './remix-grid.js';
import {MasterMaximizer} from './master-maximizer.js';
import {DECK_IDS,DEFAULT_ASSIGNMENTS,channelBlend} from './mixer-routing.js';

function levelValue(value) {
  const n=Number(value);
  if(!Number.isFinite(n)||n<0||n>1)throw new Error('Audio level must be between 0 and 1.');
  return n;
}

// Echo and FX accept a narrower tempo span than the ±100% pitch fader can reach.
const fxTempo=bpm=>Math.min(400,Math.max(40,bpm));
export class AudioEngine {
  constructor() { this.ctx = null; this.decks = []; this.assignments=[...DEFAULT_ASSIGNMENTS];this.masterLevel = 0.75; this.fade = 0.5; this.outputMode = 'stereo'; this.cueLevel = 0.6; this.cueMix=0; this.cuePlayer=null;this.masterSinkId='';this.outputSwitching=false; this.tempoFollows = new Map(); }
  async init() {
    if (!this.ctx) this.buildGraph(new AudioContext({ latencyHint: 'interactive',sampleRate:48000 }));
    if(this.ctx.audioWorklet&&!this.fxBufferWorkletPromise){
      this.fxBufferWorkletPromise=this.ctx.audioWorklet.addModule(
        new URL('./traktor-buffer-worklet.js',import.meta.url)
      ).then(()=>true).catch(error=>{
        console.warn('Buffer FX unavailable on this browser:',error);
        return false;
      });
    }
    if(this.fxBufferWorkletPromise)await this.fxBufferWorkletPromise;
    if(this.pendingGlobalFxState){
      const saved=this.pendingGlobalFxState;
      this.pendingGlobalFxState=null;
      try{
        this.globalFx?.setState(saved);
        globalThis.dispatchEvent?.(new CustomEvent('vector-global-fx-restored',{
          detail:{unitCount:this.globalFx.state.units.length}
        }));
      }catch(error){
        // An unsupported FX worklet or corrupted preset must not prevent
        // basic music playback. The caller may reconfigure the FX manually.
        console.warn('Stored FX routing could not be restored:',error);
        this.onError?.(error);
      }
    }
    await this.ctx.resume();
    if (this.ctx.state !== 'running') throw new Error('Audio is suspended. Click Play again.');
  }
  buildGraph(context) {
      if (this.ctx) throw new Error('Audio graph already initialized');
      this.ctx = context;
      const c = context;
      this.master = c.createGain(); this.master.gain.value = this.masterLevel;
      this.limiter = c.createDynamicsCompressor();
      this.limiter.threshold.value = -3; this.limiter.knee.value = 0; this.limiter.ratio.value = 20;
      this.limiter.attack.value = 0.003; this.limiter.release.value = 0.15;
      this.meter = c.createAnalyser(); this.meter.fftSize = 256;
      this.recordBus = c.createMediaStreamDestination?.() || null;
      this.master.connect(this.limiter); this.limiter.connect(this.meter);
      if (this.recordBus) this.limiter.connect(this.recordBus);
      this.stereoGate = c.createGain(); this.stereoGate.gain.value = 1;
      this.splitGate = c.createGain(); this.splitGate.gain.value = 0;
      this.cueBus = c.createGain(); this.cueVolume = c.createGain(); this.cueVolume.gain.value = this.cueLevel;
      this.cuePflMix=c.createGain();this.cuePflMix.gain.value=1-this.cueMix;this.cueMasterMix=c.createGain();this.cueMasterMix.gain.value=this.cueMix;
      this.cueBus.connect(this.cuePflMix);this.cuePflMix.connect(this.cueVolume);this.meter.connect(this.cueMasterMix);this.cueMasterMix.connect(this.cueVolume);
      this.cueStream=c.createMediaStreamDestination?.()||null;if(this.cueStream)this.cueVolume.connect(this.cueStream);
      // Explicit mono downmix avoids dropping one channel of stereo tracks.
      this.monoMaster = c.createGain(); this.monoMaster.channelCount = 1; this.monoMaster.channelCountMode = 'explicit';
      this.monoCue = c.createGain(); this.monoCue.channelCount = 1; this.monoCue.channelCountMode = 'explicit';
      this.splitMerger = c.createChannelMerger(2);
      this.meter.connect(this.stereoGate); this.stereoGate.connect(c.destination);
      this.meter.connect(this.monoMaster); this.monoMaster.connect(this.splitMerger, 0, 1);
      this.cueVolume.connect(this.monoCue); this.monoCue.connect(this.splitMerger, 0, 0);
      this.splitMerger.connect(this.splitGate); this.splitGate.connect(c.destination);
      this.decks = DECK_IDS.map(()=>new Deck(this)); this.setCrossfade(this.fade);
      this.globalFx = new GlobalFxMatrix(this,defaultGlobalFxState());
      this.sampler=new Sampler(this);
      this.pattern=new PatternPlayer(this);
      this.preview=new PreviewDeck(this);
      this.maximizer=new MasterMaximizer(this);
       this.remix=new RemixGrid(this);
      this.setOutputMode(this.outputMode);
      // Called only after every Web Audio bus/DSP node has been installed.
      // Optional app hook restores persisted control state even for sample-only starts.
      this.onGraphReady?.(this);
  }
  setOutputMode(mode) {
    if (!['stereo', 'split', 'dual'].includes(mode)) throw new Error('Unknown audio output mode');
    if(this.cuePlayer&&mode!=='dual')throw new Error('Stop separate outputs before changing routing.');
    this.outputMode = mode;
    if (!this.ctx) return;
    this.stereoGate.gain.setTargetAtTime(mode !== 'split' ? 1 : 0, this.ctx.currentTime, 0.015);
    this.splitGate.gain.setTargetAtTime(mode === 'split' ? 1 : 0, this.ctx.currentTime, 0.015);
  }
  async startSeparateOutputs(masterId,cueId,makePlayer=()=>document.createElement('audio')) {
    if(!this.ctx||typeof this.ctx.setSinkId!=='function'||!this.cueStream?.stream)throw new Error('Separate audio outputs are unavailable in this environment.');
    if(this.outputSwitching||this.cuePlayer)throw new Error('Stop the current separate output before changing devices.');
    if(typeof masterId!=='string'||typeof cueId!=='string'||!masterId||!cueId||masterId===cueId||['default','communications'].includes(masterId)||['default','communications'].includes(cueId))throw new Error('Choose two different specific audio devices.');
    this.outputSwitching=true;let player,masterChanged=false;const previousMode=this.outputMode,previousSink=this.masterSinkId;
    try{
      player=makePlayer();if(typeof player.setSinkId!=='function')throw new Error('Separate headphone output is unavailable.');
      player.volume=0;player.srcObject=this.cueStream.stream;await player.setSinkId(cueId);await player.play();
      if(previousMode==='split'){this.splitGate.gain.cancelScheduledValues(this.ctx.currentTime);this.splitGate.gain.setValueAtTime(0,this.ctx.currentTime);}
      await this.ctx.setSinkId(masterId);masterChanged=true;this.setOutputMode('dual');player.volume=1;this.masterSinkId=masterId;this.cuePlayer=player;
    }catch(error){
      if(player){try{player.volume=0;player.pause();player.srcObject=null;}catch{}}this.cuePlayer=null;
      if(masterChanged){try{await this.ctx.setSinkId(previousSink);this.masterSinkId=previousSink;}catch{this.masterSinkId=masterId;error=new Error('Headphone output stopped, but the master could not return to its previous device.');}}
      try{this.setOutputMode(previousMode);}catch{this.outputMode=previousMode;}throw error;
    }finally{this.outputSwitching=false;}
  }
  async stopSeparateOutputs() {
    if(this.outputSwitching)throw new Error('Audio output change is still in progress.');
    const player=this.cuePlayer;if(!player)return false;this.outputSwitching=true;
    try{player.volume=0;player.pause();player.srcObject=null;this.cuePlayer=null;this.setOutputMode('stereo');
      try{await this.ctx.setSinkId('');this.masterSinkId='';}catch{throw new Error('Headphone output stopped, but the master could not return to the default device.');}
      return true;
    }finally{this.outputSwitching=false;}
  }
  setCueMix(value) {this.cueMix=levelValue(value);if(this.ctx){this.cuePflMix.gain.setTargetAtTime(1-this.cueMix,this.ctx.currentTime,.015);this.cueMasterMix.gain.setTargetAtTime(this.cueMix,this.ctx.currentTime,.015);}}
  setCueLevel(value) { this.cueLevel = levelValue(value); if (this.ctx) this.cueVolume.gain.setTargetAtTime(this.cueLevel, this.ctx.currentTime, 0.015); }
  setCrossfade(x) {channelBlend('left',x);this.fade=Math.max(0,Math.min(1,Number(x)));if(!this.ctx)return;this.decks.forEach((deck,index)=>deck.blend.gain.setTargetAtTime(channelBlend(this.assignments[index],this.fade,this.curve),this.ctx.currentTime,.015));}
  setCrossfadeCurve(curve){if(!['smooth','linear','cut'].includes(curve))throw new Error('Unknown crossfader curve.');this.curve=curve;this.setCrossfade(this.fade);}
  setDeckAssignment(index,assignment){if(!Number.isInteger(index)||index<0||index>=DECK_IDS.length)throw new Error('Unknown mixer channel.');const gain=channelBlend(assignment,this.fade,this.curve);this.assignments[index]=assignment;if(this.ctx)this.decks[index].blend.gain.setTargetAtTime(gain,this.ctx.currentTime,.015);}
  // Talkover lowers the decks (not the microphone or sampler) while active.
  setDucked(ducked){for(const deck of this.decks)deck.duck?.gain.setTargetAtTime(ducked?.25:1,this.ctx.currentTime,ducked?.03:.25);}
  setMaster(value) { this.masterLevel = levelValue(value); if(this.maximizer)this.maximizer.apply();else if(this.master)this.master.gain.setTargetAtTime(this.masterLevel,this.ctx.currentTime,.015); }
  // Follow only while both transports remain unchanged. This deliberately
  // rejects unsupported transitions before changing either deck.
  startTempoFollow(index, followerGrid, leaderGrid, leaderIndex=index===0?1:0) {
    if (index===leaderIndex) throw new Error('Choose a different sync leader.');
    const follower=this.decks[index],leader=this.decks[leaderIndex];
    if (!follower?.buffer || !leader?.buffer || !follower.playing || !leader.playing)
      throw new Error('Play both loaded decks before following tempo.');
    if (follower.loop || leader.loop || follower.keyLocked || leader.keyLocked || leader.scheduledRates.length)
      throw new Error('Tempo follow requires decks without loops, key lock, or scheduled leader changes.');
    const now=this.ctx.currentTime, start=Math.max(now+.025,leader.started,follower.started);
    const lp=leader.positionAtTime(start),fp=follower.positionAtTime(start),leaderRate=leader.rateAtTime(start);
    const horizon=Math.max((leader.buffer.duration-lp)/leaderRate,(follower.buffer.duration-fp)/.84)+1;
    if(horizon>3600)throw new Error('Tempo follow supports tracks up to one hour.');
    const plan=planTempoFollow({leader:{...leaderGrid,duration:leader.buffer.duration},follower:{...followerGrid,duration:follower.buffer.duration},leaderPosition:lp,followerPosition:fp,leaderRate,startTime:start,horizon});
    if(plan.stopped!=='end-of-track'||plan.events.length>32)throw new Error('This beatgrid cannot be followed continuously.');
    if(this.tempoFollows.has(follower))throw new Error('This deck is already following a leader.');
    if(this.tempoFollows.has(leader)||[...this.tempoFollows.values()].some(link=>link.leader===follower))
      throw new Error('A tempo follower cannot also be a leader.');
    follower.scheduleRateChanges(plan.events);
    this.tempoFollows.set(follower,{leader,follower});
    return plan;
  }
  stopTempoFollow(follower=null) {
    const links=follower?[this.tempoFollows.get(follower)].filter(Boolean):[...this.tempoFollows.values()];
    for(const link of links)this.tempoFollows.delete(link.follower);
    for(const link of links)if(link.follower.playing && link.follower.source)
      link.follower.setRate(link.follower.rateAtTime(this.ctx.currentTime));
    return links.length>0;
  }
  transportChanged(deck) {
    const links=[...this.tempoFollows.values()].filter(link=>deck===link.leader || deck===link.follower);
    for(const link of links)this.stopTempoFollow(link.follower);
    for(const link of links)this.onTempoFollowStopped?.(link,deck);
  }
  syncBatch(followers,leaderGrid,leaderIndex) {
    if(!this.ctx||!Array.isArray(followers)||!Number.isInteger(leaderIndex))
      throw new Error('Start audio and select a valid sync leader.');
    const master=this.decks[leaderIndex];
    if(!master?.buffer||!master.playing)
      throw new Error('Play a loaded sync leader before aligning all decks.');
    if(!followers.length||followers.length>3)
      throw new Error('Select one to three loaded follower decks.');
    const maxPreroll=followers.some(({index})=>this.decks[index]?.keyLocked)?PITCH_PREROLL:0;
    const when=Math.ceil(Math.max(this.ctx.currentTime+.035+maxPreroll,master.started+.035)*
      this.ctx.sampleRate)/this.ctx.sampleRate;
    if(!master.loop&&master.positionAtTime(when)>=master.buffer.duration-.001)
      throw new Error('The sync leader is ending.');
    const states=followers.map(({index,grid})=>{
      const deck=this.decks[index];
      if(!deck?.buffer||!grid)throw new Error('Load each follower audio and beatgrid.');
      return {index,track:grid,position:deck.positionAtTime(when),
        duration:deck.buffer.duration,loop:deck.loop};
    });
    const plans=planFourDeckAlignment({
      leader:{index:leaderIndex,track:leaderGrid,playing:master.playing,
        position:master.positionAtTime(when),rate:master.rateAtTime(when)},
      followers:states,when
    });
    // Nothing has been rescheduled until this point. Every follower starts
    // on the same future sample-clock timestamp.
    for(const plan of plans){
      const deck=this.decks[plan.index];
      deck.pause(when);
      deck.offset=plan.position;
      deck.rate=plan.rate;
      deck.play(when);
    }
    return {when,plans};
  }

  syncTo(index, followerGrid, masterGrid,masterIndex=index===0?1:0) {
    if(index===masterIndex)throw new Error('Choose a different sync leader for this deck.');
    const follower = this.decks[index], master = this.decks[masterIndex];
    if (!follower?.buffer || !master?.buffer) throw new Error('Load both decks first.');
    if (!master.playing) throw new Error('Play the other deck first. Beat sync starts or aligns this deck to it.');
    const when = Math.max(this.ctx.currentTime + .025 + (follower.keyLocked?PITCH_PREROLL:0),master.started+.025);
    if (!master.loop && master.positionAtTime(when) >= master.buffer.duration - .001) throw new Error('The other deck is ending.');
    const followerPosition=follower.positionAtTime(when),masterPosition=master.positionAtTime(when);
    const followerSegment=trackGrid(followerGrid,followerPosition),masterSegment=trackGrid(masterGrid,masterPosition);
    let segment=null;if(followerSegment.dynamic){const markers=tempoMarkers(followerGrid).map(m=>Number(String(m.Inizio).replace(',','.'))),next=markers.find(t=>t>followerPosition);segment={start:followerSegment.anchor===markers[0]?0:followerSegment.anchor,end:next??follower.buffer.duration};}
    // Opt-in half or double time when the plain tempo ratio is out of reach (87 BPM against 174 BPM).
    const ratio=masterSegment.bpm*master.rateAtTime(when)/followerSegment.bpm;
    const multiple=follower.halfDoubleSync?[1,.5,2].find(m=>ratio*m>=.84&&ratio*m<=1.16)??1:1;
    const plan = syncPlan({followerPosition,followerBpm:followerSegment.bpm,
      followerAnchor:followerSegment.anchor,duration:follower.buffer.duration,loop:follower.loop,segment,
      masterPosition,masterBpm:masterSegment.bpm*multiple,masterAnchor:masterSegment.anchor,masterRate:master.rateAtTime(when)});
    const targetSegment=trackGrid(followerGrid,plan.position);
    if(followerSegment.dynamic&&(targetSegment.anchor!==followerSegment.anchor||targetSegment.bpm!==followerSegment.bpm))throw new Error('Sync crosses a tempo marker. Seek nearer to the target beat and try again.');
    if (plan.rate < .84 - 1e-9 || plan.rate > 1.16 + 1e-9) throw new Error('Tempo difference exceeds the ±16% range.');
    follower.pause(when); follower.offset = plan.position; follower.rate = plan.rate; follower.play(when);
    return {...plan, when};
  }
}
export class Deck {
  constructor(engine) {
    this.engine = engine; this.ctx = engine.ctx; this.buffer = null; this.source = null;
    this.playing = false; this.offset = 0; this.started = 0; this.rate = 1; this.loop = null; this.lastLoop = null; this.endedSource = null;
    this.keyLocked=false;this.pitchBuffer=null;this.voice=null;this.voices=new Set();
    this.bpm=120;this.scheduledRates=[];this.nudge=null;
    this.keyShift=0;this.autoGain=false;this.gainDb=0;
    this.timeline=[{at:0,offset:0,rate:1,loop:null,playing:false}];
    const c = this.ctx;
    this.trim = c.createGain();
    this.low = c.createBiquadFilter(); this.low.type = 'lowshelf'; this.low.frequency.value = 250;
    this.mid = c.createBiquadFilter(); this.mid.type = 'peaking'; this.mid.frequency.value = 1000; this.mid.Q.value = 0.7;
    this.midHigh = c.createBiquadFilter();this.midHigh.type='peaking';this.midHigh.frequency.value=2400;this.midHigh.Q.value=1;this.midHigh.gain.value=0;
    this.high = c.createBiquadFilter(); this.high.type = 'highshelf'; this.high.frequency.value = 4000;
    this.filter = c.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 20000;
    this.modeFilter1=c.createBiquadFilter();this.modeFilter1.type='allpass';this.modeFilter1.frequency.value=14000;
    this.modeFilter2=c.createBiquadFilter();this.modeFilter2.type='allpass';this.modeFilter2.frequency.value=14000;
    this.level = c.createGain(); this.level.gain.value = 0.8;
    this.cueSend = c.createGain(); this.cueSend.gain.value = 0; this.cueEnabled = false;
    this.blend = c.createGain(); this.meter = c.createAnalyser(); this.meter.fftSize = 256;
    this.trim.connect(this.low);this.low.connect(this.mid);this.mid.connect(this.midHigh);this.midHigh.connect(this.high);
    this.high.connect(this.filter);
    this.fx=new DeckEffects(c);this.traktorFx=new BrowserFxRack(c);this.rekordboxFx=new RekordboxInspiredFx(c);
    this.filter.connect(this.modeFilter1);this.modeFilter1.connect(this.modeFilter2);
    this.modeFilter2.connect(this.fx.input);this.fx.output.connect(this.traktorFx.input);
    this.traktorFx.output.connect(this.rekordboxFx.input);this.rekordboxFx.output.connect(this.level);
    this.duck=c.createGain();
    this.level.connect(this.meter);this.meter.connect(this.duck);this.duck.connect(this.blend);this.blend.connect(engine.master);
    this.rekordboxFx.output.connect(this.cueSend); this.cueSend.connect(engine.cueBus);
  }
  setCue(enabled) { this.cueEnabled = !!enabled; this.cueSend.gain.setTargetAtTime(enabled ? 1 : 0, this.ctx.currentTime, .015); }
  stateAt(when){for(let i=this.timeline.length-1;i>=0;i--)if(this.timeline[i].at<=when)return this.timeline[i];return this.timeline[0];}
  recordState(at,offset,playing,rate=this.rate,loop=this.loop){this.timeline=this.timeline.filter(s=>s.at<at);this.timeline.push({at,offset,playing,rate,loop:loop?{...loop}:null});if(this.timeline.length>64)this.timeline.splice(0,this.timeline.length-64);}
  rateAtTime(when){return this.stateAt(when).rate;}
  positionAtTime(when) { const state=this.stateAt(when);return this.buffer ? positionAt(state.offset,state.playing?when-state.at:0,state.rate,this.buffer.duration,state.loop) : 0; }
  position() { return this.positionAtTime(this.ctx.currentTime); }
  load(buffer) { this.pause();for(const voice of this.voices){voice.gain.gain.cancelScheduledValues(this.ctx.currentTime);voice.gain.gain.setValueAtTime(0,this.ctx.currentTime);voice.source.stop(this.ctx.currentTime);}this.fx.clear();this.buffer = buffer;this.stems=null;this.keyShift=0;this.peakRms=null;this.setGainDb(this.autoGain?this.autoGainDb():0); this.offset = 0; this.rate = 1; this.loop = null;this.lastLoop=null;this.pitchBuffer=this.keyLocked?paddedPitchBuffer(this.ctx,buffer):null;this.recordState(this.ctx.currentTime,0,false); }
  setGainDb(db){
    if(!Number.isFinite(db)||db<-12||db>12)throw new Error('Gain must be between -12 and +12 dB.');
    this.gainDb=db;this.trim.gain.setTargetAtTime(this.censored?0:10**(db/20),this.ctx.currentTime,.01);
  }
  setCensored(on){
    if(!!on===!!this.censored)return;
    this.censored=!!on;this.trim.gain.setTargetAtTime(on?0:10**((this.gainDb||0)/20),this.ctx.currentTime,.004);
  }
  // Brings the track to about -14 dBFS RMS without pushing its sample peak past full scale.
  autoGainDb(){
    if(!this.buffer?.getChannelData)return 0;
    if(!this.peakRms){
      let peak=0,sum=0,count=0;
      for(let c=0;c<this.buffer.numberOfChannels;c++){const data=this.buffer.getChannelData(c);for(let i=0;i<data.length;i+=4){const v=Math.abs(data[i]);if(v>peak)peak=v;sum+=v*v;count++;}}
      this.peakRms={peak,rms:Math.sqrt(sum/Math.max(1,count))};
    }
    const {peak,rms}=this.peakRms;if(rms<1e-5)return 0;
    return Math.max(-12,Math.min(12,-14-20*Math.log10(rms),-20*Math.log10(Math.max(peak,1e-5))));
  }
  setAutoGain(enabled){this.autoGain=!!enabled;this.setGainDb(this.autoGain?this.autoGainDb():0);}
  // Semitone transpose; runs in the key lock processor, so key lock must be on.
  setKeyShift(semitones){
    if(!Number.isInteger(semitones)||semitones<-6||semitones>6)throw new Error('Key shift must be -6 to +6 semitones.');
    if(semitones&&!this.keyLocked)throw new Error('Turn on KEY (key lock) before shifting the key.');
    this.keyShift=semitones;
    for(const voice of this.voices)voice.processor?.parameters.get('pitchSemitones').setValueAtTime(semitones,this.ctx.currentTime);
  }
  setBpm(bpm){if(!Number.isFinite(bpm)||bpm<=0)throw new Error('Invalid track BPM.');this.bpm=bpm;this.refreshScheduledEcho();this.traktorFx.setTempo(fxTempo(this.bpm*this.rateAtTime(this.ctx.currentTime)));this.rekordboxFx.setTempo(fxTempo(this.bpm*this.rateAtTime(this.ctx.currentTime)));}
  refreshScheduledEcho(){const now=this.ctx.currentTime;this.scheduledRates=this.scheduledRates.filter(event=>event.time>now);this.fx.setTiming(fxTempo(this.bpm*this.rateAtTime(now)));this.traktorFx.setTempo(fxTempo(this.bpm*this.rateAtTime(now)));this.rekordboxFx.setTempo(fxTempo(this.bpm*this.rateAtTime(now)));for(const event of this.scheduledRates)this.fx.setTiming(fxTempo(event.followerBpm*event.rate),this.fx.beats,event.time);this.fx.bpm=this.bpm*this.rateAtTime(now);
    const index=this.engine.decks.indexOf(this);
    if(index>=0)this.engine.globalFx?.updateTempo(index);
  }
  async setKeyLock(enabled){
    if(this.playing)throw new Error('Pause this deck before changing key lock.');
    if(enabled&&(this.rate<.84-1e-9||this.rate>1.16+1e-9))throw new Error('Set the tempo within ±16% before turning on key lock.');
    if(enabled)await registerPitch(this.ctx);
    if(this.playing)throw new Error('Pause this deck before changing key lock.');
    // The tempo control can change while the AudioWorklet module is loading.
    if(enabled&&(this.rate<.84-1e-9||this.rate>1.16+1e-9))throw new Error('Set the tempo within ±16% before turning on key lock.');
    if(!this.buffer)throw new Error('Load a track first.');
    this.pitchBuffer=enabled?paddedPitchBuffer(this.ctx,this.stems?.buffer??this.buffer):null;this.keyLocked=!!enabled;if(!enabled)this.keyShift=0;
  }
  // Four pre-separated stems travel as one 8-channel buffer (L/R per stem), so every transport
  // feature (cue, loop, sync, key lock) moves them together. The track buffer stays as the reference.
  attachStems(buffers){
    if(this.playing)throw new Error('Pause this deck before loading stems.');
    if(!this.buffer)throw new Error('Load the original track first.');
    if(!Array.isArray(buffers)||buffers.length!==4||buffers.some(b=>!b||![1,2].includes(b.numberOfChannels)))throw new Error('Choose four mono or stereo stems.');
    if(buffers.some(b=>b.sampleRate!==this.buffer.sampleRate||Math.abs(b.duration-this.buffer.duration)>.1))throw new Error('Every stem must be as long as the loaded track (within 0.1 s).');
    const mixed=this.ctx.createBuffer(8,this.buffer.length,this.buffer.sampleRate);
    buffers.forEach((b,i)=>{for(let side=0;side<2;side++)mixed.copyToChannel(b.getChannelData(Math.min(side,b.numberOfChannels-1)).subarray(0,this.buffer.length),i*2+side);});
    this.stems={buffer:mixed,levels:[1,1,1,1],muted:[false,false,false,false],solo:-1};
    if(this.keyLocked)this.pitchBuffer=paddedPitchBuffer(this.ctx,mixed);
  }
  detachStems(){
    if(this.playing)throw new Error('Pause this deck before removing stems.');
    this.stems=null;if(this.keyLocked)this.pitchBuffer=paddedPitchBuffer(this.ctx,this.buffer);
  }
  stemGain(i){const s=this.stems;return s.muted[i]||s.solo>=0&&s.solo!==i?0:s.levels[i];}
  setStem(i,{level,muted,solo}={}){
    if(!this.stems||!Number.isInteger(i)||i<0||i>3)throw new Error('Load stems first.');
    if(level!==undefined){if(!Number.isFinite(level)||level<0||level>1)throw new Error('Stem level must be between 0 and 1.');this.stems.levels[i]=level;}
    if(muted!==undefined)this.stems.muted[i]=!!muted;
    if(solo!==undefined)this.stems.solo=solo?i:-1;
    for(const voice of this.voices)voice.stemGains?.forEach((node,channel)=>node.gain.setTargetAtTime(this.stemGain(channel>>1),this.ctx.currentTime,.008));
  }
  stemMix(source){
    const splitter=this.ctx.createChannelSplitter(8),merger=this.ctx.createChannelMerger(2);source.connect(splitter);
    const gains=Array.from({length:8},(_,channel)=>{const node=this.ctx.createGain();node.gain.value=this.stemGain(channel>>1);splitter.connect(node,channel);node.connect(merger,0,channel%2);return node;});
    return {output:merger,gains,nodes:[splitter,merger,...gains]};
  }
  scheduleEnd(voice,at=this.ctx.currentTime){
    if(voice!==this.voice)return;
    const gain=voice.gain.gain;gain.cancelScheduledValues(at);
    gain.setValueAtTime(at<voice.when?0:gain.value,at);
    if(at<voice.when){gain.setValueAtTime(0,voice.when);gain.linearRampToValueAtTime(1,voice.when+.008);}
    else if(at<voice.when+.008)gain.linearRampToValueAtTime(1,voice.when+.008);
    if(this.loop)return;
    const end=at+(this.buffer.duration-this.positionAtTime(at))/this.rateAtTime(at);
    voice.end=end;gain.setValueAtTime(1,Math.max(voice.when+.008,end-.008));gain.linearRampToValueAtTime(0,Math.max(voice.when+.009,end));
    voice.source.stop(end+.025);
  }
  play(when = this.ctx.currentTime) {
    if (!this.buffer || this.playing) return;
    this.endedSource = null;
    if (this.offset >= this.buffer.duration - 0.001) this.offset = 0;
    const s = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    const latency=this.keyLocked?pitchLatency(this.rate):0,preroll=this.keyLocked?PITCH_PREROLL:0;
    const processor=this.keyLocked?pitchNode(this.ctx,this.rate):null;
    if(processor&&this.keyShift)processor.parameters.get('pitchSemitones').value=this.keyShift;
    s.buffer = this.keyLocked?this.pitchBuffer:this.stems?.buffer??this.buffer; s.playbackRate.value = this.rate;
    const prefix=this.keyLocked?PITCH_PREFIX:0;
    if (this.loop) { s.loop = true; s.loopStart = prefix+this.loop.start; s.loopEnd = prefix+this.loop.end; }
    const mix=this.stems?this.stemMix(s):null,output=mix?.output??s;
    if(processor){output.connect(processor);processor.connect(gain);}else output.connect(gain);
    gain.connect(this.trim);
    when = Math.max(when, this.ctx.currentTime+preroll);
    this.fx.setTiming(fxTempo(this.bpm*this.rate),this.fx.beats,when);
    gain.gain.setValueAtTime(0, this.ctx.currentTime); gain.gain.setValueAtTime(0, when); gain.gain.linearRampToValueAtTime(1, when + 0.008);
    this.source = s; this.sourceGain = gain; this.started = when; this.playing = true;
    const voice={source:s,gain,processor,when,stemGains:mix?.gains};this.voice=voice;this.voices.add(voice);this.recordState(when,this.offset,true);
    if(processor)processor.onprocessorerror=()=>{if(this.voice===voice&&this.ctx.state!=='closed'){this.pause();this.keyLocked=false;this.pitchBuffer=null;this.engine.onError?.(new Error('Key lock stopped because the audio processor failed. This deck is paused; reload or play with key lock off.'));}};
    s.onended = () => {s.disconnect();mix?.nodes.forEach(node=>node.disconnect());gain.disconnect();if(processor){processor.disconnect();processor.port.close();}this.voices.delete(voice);if(this.source===s){this.engine.transportChanged(this);const nudge=this.nudge;this.nudge=null;this.rate=nudge?.baseRate??this.rateAtTime(this.ctx.currentTime);this.scheduledRates=[];this.fx.setTiming(fxTempo(this.bpm*this.rate));this.playing=false;this.offset=this.buffer.duration;this.source=null;this.voice=null;this.endedSource=s;this.recordState(this.ctx.currentTime,this.offset,false);this.engine.onDeckEnded?.(this);}};
    s.start(when-preroll,Math.max(0,prefix+this.offset-(preroll-latency)*this.rate));
    if(processor)this.scheduleEnd(voice,when);
  }
  pause(when = this.ctx.currentTime) {
    this.endedSource = null;
    if(this.nudge)this.endNudge();
    this.engine.transportChanged(this);
    when = Math.max(when, this.ctx.currentTime);
    this.offset = this.positionAtTime(when);this.rate=this.rateAtTime(when); this.playing = false;this.scheduledRates=[];this.fx.setTiming(fxTempo(this.bpm*this.rate),this.fx.beats,when);
    this.recordState(when,this.offset,false);
    for(const voice of this.voices){voice.gain.gain.cancelScheduledValues(this.ctx.currentTime);voice.gain.gain.setValueAtTime(voice.gain.gain.value,Math.max(this.ctx.currentTime,when-.008));voice.gain.gain.linearRampToValueAtTime(0,when+.008);voice.source.stop(when+.025);}
    this.source=null;this.voice=null;
  }
  seek(position) {
    if (!this.buffer) return;
    const playing = this.playing; this.pause();
    this.offset = Math.max(0, Math.min(this.buffer.duration, position));
    if (this.loop && (this.offset < this.loop.start || this.offset >= this.loop.end)) this.loop = null;
    this.recordState(this.ctx.currentTime,this.offset,false);
    if (playing && this.offset < this.buffer.duration - .001) this.play();
  }
  // Key lock was measured only for ±16%; without it the deck accepts −90%…+100%.
  rateLimits(){return this.keyLocked?[.84,1.16]:[.1,2];}
  setRate(rate) {
    const [low,high]=this.rateLimits();
    if(!Number.isFinite(rate)||rate<low-1e-9||rate>high+1e-9)throw new Error(this.keyLocked?'Tempo is outside the supported ±16% key lock range.':'Tempo is outside the supported −90% to +100% range.');
    this.nudge=null;
    this.engine.transportChanged(this);
    if(this.playing&&this.keyLocked&&this.voice?.when>this.ctx.currentTime){const when=this.voice.when,position=this.position();this.pause();this.offset=position;this.rate=rate;this.recordState(this.ctx.currentTime,position,false);this.play(when);return;}
    this.scheduledRates=[];const rawWhen=this.ctx.currentTime,when=this.playing&&this.keyLocked?Math.max(this.started,rawWhen+pitchLatency(rate)):Math.max(this.started,rawWhen);
    const position=this.positionAtTime(when);this.rate=rate;this.offset=position;this.started=when;
    this.recordState(when,position,this.playing);
    this.fx.setTiming(fxTempo(this.bpm*rate),this.fx.beats,when);
    if (this.source) {this.source.playbackRate.cancelScheduledValues(rawWhen);this.source.playbackRate.setValueAtTime(rate,rawWhen);if(this.voice.processor){const param=this.voice.processor.parameters.get('playbackRate');param.cancelScheduledValues(rawWhen);param.setValueAtTime(rate,rawWhen);this.scheduleEnd(this.voice,when);}}
  }
  beginNudge(direction,source) {
    if(!this.playing||!this.source||this.ctx.currentTime<this.started||![1,-1].includes(direction)||typeof source!=='string'||!source||this.nudge)return false;
    const baseRate=this.rateAtTime(this.ctx.currentTime),rate=Math.max(this.rateLimits()[0],Math.min(this.rateLimits()[1],baseRate+direction*.03));if(Math.abs(rate-baseRate)<1e-9)return false;
    this.setRate(rate);this.nudge={source,baseRate,direction};return true;
  }
  endNudge(source) {
    const active=this.nudge;if(!active||(source!==undefined&&source!==active.source))return false;
    this.nudge=null;this.setRate(active.baseRate);return true;
  }
  scheduleRateChanges(events){
    if(!this.playing||!this.source||this.keyLocked||this.loop)throw new Error('Scheduled tempo changes require a playing deck without key lock or loop.');
    if(!Array.isArray(events)||!events.length||events.length>32)throw new Error('Choose 1–32 scheduled tempo changes.');
    let last=-Infinity;for(const event of events){if(!Number.isFinite(event?.time)||event.time<this.ctx.currentTime||event.time<this.started||event.time<=last||!Number.isFinite(event.rate)||event.rate<.84-1e-9||event.rate>1.16+1e-9)throw new Error('Invalid scheduled tempo change.');last=event.time;}
    const first=events[0].time,base=this.stateAt(first);let at=first,pos=this.positionAtTime(first),rate=base.rate;const states=[];
    for(const event of events){const followerBpm=event.followerBpm??this.bpm;echoSeconds(followerBpm*event.rate,this.fx.beats);pos=positionAt(pos,event.time-at,rate,this.buffer.duration,null);if(pos>=this.buffer.duration-1e-6)throw new Error('Scheduled tempo change is past the end of the track.');states.push({at:event.time,offset:pos,rate:event.rate,followerBpm});at=event.time;rate=event.rate;}
    this.source.playbackRate.cancelScheduledValues(first);for(const state of states){this.source.playbackRate.setValueAtTime(state.rate,state.at);this.recordState(state.at,state.offset,true,state.rate,null);}
    this.scheduledRates=[...this.scheduledRates.filter(event=>event.time<first),...states.map(state=>({time:state.at,rate:state.rate,followerBpm:state.followerBpm}))];this.refreshScheduledEcho();
  }
  setLoop(beats, bpm, anchor = 0) {
    if (!this.buffer) return false;
    const region = beats ? beatLoop(this.position(), bpm, anchor, beats, this.buffer.duration) : null;
    if (beats && !region) return false;
    return this.setLoopRegion(region);
  }
  setLoopRegion(region,{restart=false,wrap=false,position}={}) {
    if(!this.buffer)return false;
    if(region&&(!Number.isFinite(region.start)||!Number.isFinite(region.end)||region.start<0||region.end>this.buffer.duration||region.end-region.start<1/this.ctx.sampleRate))return false;
    if(position!==undefined&&(!region||!Number.isFinite(position)||position<region.start||position>=region.end))return false;
    const playing = this.playing; this.pause();
    this.loop = region?{start:region.start,end:region.end}:null;
    if(region)this.lastLoop={...this.loop};
    if (region) this.offset = position!==undefined?position:restart?region.start:wrap?region.start+((this.offset-region.start)%(region.end-region.start)+(region.end-region.start))%(region.end-region.start):Math.max(region.start, Math.min(this.offset, region.end - 1e-6));
    this.recordState(this.ctx.currentTime,this.offset,false);
    if (playing) this.play();
    return true;
  }
  resizeLoop(factor){
    if(!this.loop||![.5,2].includes(factor))return false;
    const {start,end}=this.loop;return this.setLoopRegion({start,end:start+(end-start)*factor},{wrap:true});
  }
  reloop(){return this.lastLoop?this.setLoopRegion(this.lastLoop,{restart:true}):false;}
}
