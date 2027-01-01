export class MidiConnection{
  constructor({requestAccess,onMessage=()=>{},onChange=()=>{},onReset=()=>{},onError=()=>{}}={}){
    this.requestAccess=requestAccess||((options)=>{if(!globalThis.navigator?.requestMIDIAccess)throw new Error('Web MIDI is not available in this browser. Try current Chrome.');return navigator.requestMIDIAccess(options);});
    this.onMessage=onMessage;this.onChange=onChange;this.onReset=onReset;this.onError=onError;this.access=null;this.port=null;this.pending=false;this.selecting=false;this.epoch=0;this.selectionEpoch=0;this.selectedId='';this.portOperations=Promise.resolve();
  }
  inputs(){return this.access?[...this.access.inputs.values()].filter(p=>p.state==='connected').map(p=>({id:p.id,name:[p.manufacturer,p.name].filter(Boolean).join(' · ')||p.id,manufacturer:p.manufacturer||'',portName:p.name||p.id})):[];}
  snapshot(){return {pending:this.pending,selecting:this.selecting,connected:!!this.access,selectedId:this.port?.id||'',inputs:this.inputs()};}
  change(){this.onChange(this.snapshot());}
  async connect(){
    if(this.pending||this.access)return;const epoch=++this.epoch;this.pending=true;this.change();
    try{
      const access=await this.requestAccess({sysex:false,software:false});if(epoch!==this.epoch)return;
      this.access=access;this.pending=false;
      access.onstatechange=event=>{
        if(access!==this.access)return;
        const stale=this.port&&(this.port.state==='disconnected'||access.inputs.get(this.port.id)!==this.port)?this.port:null;
        if(stale){
          stale.onmidimessage=null;this.port=null;this.selectionEpoch++;this.onReset(stale.id);
          // A replacement may have the same ID while the old object still
          // reports connected. Close only that revoked object before reopening.
          if(stale.state==='connected')this.queuePortOperation(()=>stale.close()).catch(this.onError);
        }
        this.change();
        if((stale||event.port?.id===this.selectedId)&&access.inputs.get(this.selectedId)?.state==='connected'&&!this.port&&!this.selecting)this.select(this.selectedId).catch(this.onError);
      };
      this.change();const available=this.inputs();if(available.length===1)await this.select(available[0].id);
    }catch(error){if(epoch!==this.epoch)return;this.pending=false;this.change();throw error;}
  }
  // One physical input object may be reused across reconnects. Serialize its
  // open/close operations, while epochs revoke handlers immediately.
  queuePortOperation(operation){
    const queued=this.portOperations.then(operation);
    this.portOperations=queued.catch(()=>{});
    return queued;
  }
  async select(id){
    const access=this.access;if(!access)throw new Error('Connect MIDI first.');const candidate=access.inputs.get(id);if(!candidate||candidate.state!=='connected')throw new Error('This MIDI input is unavailable.');
    const epoch=++this.selectionEpoch,old=this.port;this.port=null;this.selectedId=id;this.selecting=true;this.change();
    const isCurrent=()=>epoch===this.selectionEpoch&&this.access===access&&access.inputs.get(id)===candidate&&candidate.state==='connected';
    if(old){old.onmidimessage=null;this.onReset(old.id);}
    try{
      await this.queuePortOperation(async()=>{
        if(old)await old.close();
        if(!isCurrent())return;
        await candidate.open();
        if(!isCurrent()){await candidate.close();return;}
        this.port=candidate;candidate.onmidimessage=event=>{if(isCurrent()&&this.port===candidate){const info=this.inputs().find(p=>p.id===candidate.id)||{id:candidate.id,name:candidate.name||candidate.id};this.onMessage(info,event.data);}};
      });
    }finally{
      if(epoch===this.selectionEpoch)this.selecting=false;
      this.change();
      // A replacement can arrive while open() is pending, when the
      // statechange callback cannot start another selection. Recover only the
      // still-selected, currently connected replacement from this access map.
      const replacement=this.access===access&&access.inputs.get(id);
      if(epoch===this.selectionEpoch&&!this.port&&!this.selecting&&this.selectedId===id&&replacement&&replacement!==candidate&&replacement.state==='connected')this.select(id).catch(this.onError);
    }
  }
  async disconnect(){
    this.epoch++;this.selectionEpoch++;this.pending=false;this.selecting=false;if(this.access)this.access.onstatechange=null;
    const port=this.port;this.port=null;this.access=null;this.selectedId='';if(port){port.onmidimessage=null;this.onReset(port.id);try{await this.queuePortOperation(()=>port.close());}catch(error){this.onError(error);}}this.change();
  }
}


// MIDI 1.0 System Real-Time transport; 24 timing pulses per quarter note.
// This intentionally does not impersonate Ableton Link or control other DJ apps.
export const MIDI_CLOCK=Object.freeze({
  pulse:0xf8,start:0xfa,continue:0xfb,stop:0xfc,ppqn:24
});

export class MidiClockOutput {
  constructor({now=()=>performance.now(),setTimer=(fn,ms)=>setInterval(fn,ms),
    clearTimer=id=>clearInterval(id),onError=()=>{},onState=()=>{},
    aheadMs=110,intervalMs=20}={}){
    this.now=now;this.setTimer=setTimer;this.clearTimer=clearTimer;
    this.onError=onError;this.onState=onState;
    this.aheadMs=aheadMs;this.intervalMs=intervalMs;
    this.port=null;this.running=false;this.timer=null;
    this.bpm=120;this.nextTick=0;this.lastPump=0;this.pulses=0;
  }
  attach(port){
    if(this.running)throw Error('Stop MIDI clock before switching outputs.');
    if(!port||typeof port.send!=='function'||typeof port.clear!=='function')
      throw Error('Select a supported MIDI output port.');
    if(port.state==='disconnected')throw Error('MIDI output was unplugged.');
    this.port=port;this.onState(this.snapshot());
  }
  snapshot(){return {active:this.running,portId:this.port?.id||'',bpm:this.bpm,pulses:this.pulses};}
  start(bpm){
    if(!this.port)throw Error('Select a MIDI output before starting clock.');
    if(this.running)throw Error('MIDI clock is already running.');
    if(!Number.isFinite(bpm)||bpm<40||bpm>300)throw Error('MIDI clock tempo must be 40–300 BPM.');
    if(this.port.state==='disconnected')throw Error('MIDI output was unplugged.');
    const now=this.now();
    this.bpm=bpm;this.pulses=0;this.nextTick=now+8;this.lastPump=now;
    this.port.send([MIDI_CLOCK.start],now);
    this.running=true;
    try{
      this.pump();
      // pump() can stop synchronously if the first pulse fails.
      if(this.running)this.timer=this.setTimer(()=>this.pump(),this.intervalMs);
    }catch(error){this.stop();throw error;}
    this.onState(this.snapshot());
  }
  setTempo(bpm){
    if(!Number.isFinite(bpm)||bpm<40||bpm>300)throw Error('MIDI clock tempo must be 40–300 BPM.');
    if(this.bpm===bpm)return;
    this.bpm=bpm;
    if(this.running){
      // Avoid stale future pulses when changing tempo. Rephase immediately.
      try{
        this.port.clear();this.nextTick=this.now()+8;this.lastPump=this.now();
        this.pump();
      }catch(error){this.stop();this.onError(error);}
    }
    this.onState(this.snapshot());
  }
  pump(){
    if(!this.running)return;
    if(!this.port||this.port.state==='disconnected'){
      this.stop({sendStop:false});
      this.onError(new Error('MIDI clock halted: output disconnected.'));
      return;
    }
    const now=this.now();
    // A suspended or busy browser cannot maintain reliable MIDI clock.
    if(now-this.lastPump>500||now-this.nextTick>60){
      this.stop();
      this.onError(new Error('MIDI clock halted after browser timer underrun. Restart with the tab visible.'));
      return;
    }
    this.lastPump=now;
    const period=60000/(this.bpm*MIDI_CLOCK.ppqn);
    let count=0;
    try{
      while(this.nextTick<=now+this.aheadMs){
        if(++count>32)throw Error('MIDI clock scheduler exceeded its safe batch limit.');
        this.port.send([MIDI_CLOCK.pulse],this.nextTick);
        this.nextTick+=period;this.pulses++;
      }
    }catch(error){this.stop();this.onError(error);}
  }
  stop({sendStop=true}={}){
    const running=this.running,port=this.port;
    this.running=false;
    if(this.timer!==null){this.clearTimer(this.timer);this.timer=null;}
    if(port&&running){
      try{port.clear();}catch(error){this.onError(error);}
      if(sendStop&&port.state!=='disconnected')
        try{port.send([MIDI_CLOCK.stop],this.now());}catch(error){this.onError(error);}
    }
    this.onState(this.snapshot());return running;
  }
  detach(){this.stop();this.port=null;this.onState(this.snapshot());}
}

// Passive tempo monitor, not Ableton Link and not automatic playback control.
// Reads actual incoming MIDI Clock timestamps from a user-selected input.
export const MIDI_CLOCK_INPUT_TIMEOUT_MS=500;
export class MidiClockMonitor {
  constructor(){this.reset();}
  clearEstimate(){this.intervals=[];this.lastValidInterval=null;this.bpm=null;this.locked=false;}
  reset(){this.lastPulse=null;this.running=false;this.clearEstimate();}
  // Silence may arrive without a Stop message (unplugged cable, stalled clock).
  // Do not preserve a BPM or transport claim without recent pulse evidence.
  expire(time){
    if(!Number.isFinite(time)||this.lastPulse===null||time-this.lastPulse<MIDI_CLOCK_INPUT_TIMEOUT_MS)return false;
    this.reset();return true;
  }
  observe(data,time){
    if(!data||data.length!==1||!Number.isFinite(time))return false;
    const kind=data[0];
    if(kind===MIDI_CLOCK.start||kind===MIDI_CLOCK.continue){
      this.reset();this.running=true;return true;
    }
    if(kind===MIDI_CLOCK.stop){this.reset();return true;}
    if(kind!==MIDI_CLOCK.pulse)return false;
    this.expire(time);
    if(this.lastPulse!==null){
      const dt=time-this.lastPulse;
      // Isolated outliers do not lose the median lock, but a sustained stream
      // of rejected intervals is not evidence that the old tempo is valid.
      // Apply the expiry before accepting a new interval as well.
      if(this.lastValidInterval!==null&&time-this.lastValidInterval>=MIDI_CLOCK_INPUT_TIMEOUT_MS)
        this.clearEstimate();
      if(dt<=0)this.clearEstimate();
      else if(dt>=5&&dt<=80){
        this.lastValidInterval=time;
        this.intervals.push(dt);if(this.intervals.length>48)this.intervals.shift();
        if(this.intervals.length>=24){
          // Median is resistant to occasional late MIDI callbacks.
          const sorted=[...this.intervals].sort((a,b)=>a-b);
          const mid=Math.floor(sorted.length/2),period=sorted.length%2?sorted[mid]:
            (sorted[mid-1]+sorted[mid])/2;
          const value=60000/(MIDI_CLOCK.ppqn*period);
          this.locked=value>=40&&value<=300;
          this.bpm=this.locked?value:null;
        }
      }
    }
    this.lastPulse=time;
    return true;
  }
  snapshot(){return {running:this.running,locked:this.locked,bpm:this.bpm,
    samples:this.intervals.length,receiving:this.lastPulse!==null};}
}
