import {DvsTempoFollower,NativeQuadratureScratchFollower,NativeVectorAbsFollower} from './dvs-lab.js';
// Browser DVS lab for independently generated quadrature control signals.
// This does not read Serato's proprietary Noisemap and is NOT Serato DVS support.
export function mountDvsLab({document:doc=document,root,engine,ensureAudio,
  mediaDevices=doc.defaultView?.navigator?.mediaDevices,onError=()=>{}}){
  if(!root||!engine||typeof ensureAudio!=='function')
    throw Error('DVS Lab requires an audio settings panel and VECTOR AudioEngine');
  const el=doc.createElement('section');
  el.className='vector-dvs-lab';
  el.innerHTML='<h3>DVS INPUT LAB · INDEPENDENT CONTROL SIGNAL</h3>'+
    '<p>Supports generic 1 kHz quadrature REL and, in Electron only, independent VECTOR-ABS-1 digital timecode from your own 48 kHz media. Vendor Serato/Traktor/Rekordbox records, absolute position formats and certified hardware are NOT supported. Capture is muted from master/cue.</p>'+
    '<div class="dvs-controls"><button class="dvs-refresh" type="button">FIND INPUTS</button>'+
    '<label>INPUT <select class="dvs-device" aria-label="DVS stereo input device"></select></label>'+
    '<button class="dvs-start" type="button">START MONITOR</button>'+
    '<button class="dvs-stop" type="button" disabled>STOP INPUT</button></div>'+
    '<div class="dvs-controls"><label>DECK <select class="dvs-deck"><option value="0">A</option>'+
    '<option value="1">B</option><option value="2">C</option><option value="3">D</option></select></label>'+
    '<label>MODE <select class="dvs-mode"><option value="monitor">MONITOR ONLY</option>'+
    '<option value="rel">REL · FORWARD TEMPO FOLLOW (TEST)</option>'+
    '<option value="native" disabled>NATIVE REL · REVERSE SCRATCH (BETA)</option>'+
    '<option value="abs" disabled>VECTOR ABS · ORIGINAL TIMECODE (BETA)</option></select></label>'+
    '<button class="dvs-arm" type="button" disabled>ARM REL</button>'+
    '<button class="dvs-disarm" type="button" disabled>DISARM</button></div>'+
    '<div class="dvs-meters" aria-label="Live control signal diagnostics">'+
    '<output class="dvs-left">LEFT —</output><output class="dvs-right">RIGHT —</output>'+
    '<output class="dvs-rate">SPEED —</output><output class="dvs-quality">QUALITY —</output></div>'+
    '<output class="dvs-status" role="status" aria-live="polite">Input capture OFF. No permission requested.</output>'+
    '<details><summary>HARDWARE & LICENSE CHECKLIST</summary>'+
    '<button type="button" class="dvs-hardware">CHECK BROWSER CAPABILITIES</button>'+
    '<output class="dvs-hardware-status" role="status">No device inspection yet. Nothing will be activated or unlocked.</output>'+
    '<p>Web MIDI Learn, standard audio I/O, and browser permissions are independent of Serato-supported controller lists. ASIO, exclusive low-latency drivers, licensed FX, Pitch ’n Time DJ and automatic USB controller certification are not provided.</p></details>';
  root.append(el);
  const $=q=>el.querySelector(q);
  let stream=null,source=null,processor=null,silence=null,active=false,busy=false;
  let devices=[],recentPacket=null,lastMessageAt=0,disposed=false,watchdog=null;
  let absWorker=null,recentAbsPacket=null,lastAbsAt=0;
  const follower=new DvsTempoFollower({getDeck:i=>engine.decks[i],
    onStatus:message=>status(message)});
  const nativeBridge=doc.defaultView?.vectorNative;
  const nativeScrub=nativeBridge?.snapshot&&nativeBridge?.control?
    new NativeQuadratureScratchFollower({bridge:nativeBridge,onStatus:message=>status(message)}):null;
  const absFollower=nativeScrub&&typeof doc.defaultView?.Worker==='function'?
    new NativeVectorAbsFollower({bridge:nativeBridge,onStatus:message=>status(message)}):null;
  $('.dvs-mode').querySelector('option[value=native]').disabled=!nativeScrub;
  $('.dvs-mode').querySelector('option[value=abs]').disabled=!absFollower;
  function status(message){if(!disposed)$('.dvs-status').textContent=String(message);}
  function render(){
    $('.dvs-start').disabled=busy||active||!mediaDevices?.getUserMedia||
      !doc.defaultView?.AudioWorkletNode;
    $('.dvs-stop').disabled=busy||!active;
    $('.dvs-refresh').disabled=busy||!mediaDevices?.enumerateDevices;
    $('.dvs-device').disabled=busy||active;
    const mode=$('.dvs-mode').value;
    $('.dvs-arm').textContent=mode==='abs'?'ARM VECTOR ABS':
      mode==='native'?'ARM NATIVE REL':'ARM REL';
    $('.dvs-arm').disabled=busy||!active||follower.enabled||
      !!nativeScrub?.enabled||!!absFollower?.enabled||
      !['rel','native','abs'].includes(mode)||
      (mode==='abs'&&!absWorker);
    $('.dvs-disarm').disabled=busy||(!follower.enabled&&!nativeScrub?.enabled&&!absFollower?.enabled);
  }
  async function refreshDevices(){
    const list=await mediaDevices?.enumerateDevices?.();
    if(!list)throw Error('Browser audio input enumeration unavailable');
    devices=list.filter(item=>item.kind==='audioinput');
    const select=$('.dvs-device'),wanted=select.value;
    select.replaceChildren();
    for(const [i,device] of devices.entries()){
      const option=doc.createElement('option');
      option.value=device.deviceId;option.textContent=device.label||'Input '+(i+1);
      select.append(option);
    }
    if(devices.some(item=>item.deviceId===wanted))select.value=wanted;
    status(devices.length?devices.length+' input device(s). Select a stereo line input.':
      'No browser audio input devices were exposed.');
    render();return devices.length;
  }
  function stop(){
    follower.disarm('DVS input stopped. Deck transport is unchanged.');
    void nativeScrub?.disarm('Native DVS capture stopped.');
    void absFollower?.disarm('Original timecode input stopped.');
    if(absWorker){absWorker.postMessage({type:'stop'});absWorker.terminate();absWorker=null;}
    recentAbsPacket=null;lastAbsAt=0;
    if(watchdog!==null){doc.defaultView?.clearInterval?.(watchdog);watchdog=null;}
    if(processor){
      try{processor.port.postMessage({type:'stop'});}catch{}
      processor.port.onmessage=null;
    }
    for(const node of [source,processor,silence])try{node?.disconnect();}catch{}
    stream?.getTracks?.().forEach(track=>track.stop());
    stream=null;source=null;processor=null;silence=null;recentPacket=null;active=false;
    $('.dvs-left').textContent='LEFT —';$('.dvs-right').textContent='RIGHT —';
    $('.dvs-rate').textContent='SPEED —';$('.dvs-quality').textContent='QUALITY —';
    if(!disposed){status('Capture stopped. Microphone/line input tracks released.');render();}
  }
  const safe=callback=>(...args)=>Promise.resolve().then(()=>callback(...args)).catch(error=>{
    status(error.message||String(error));onError(error);
  });
  function configureAbs(){
    if(absWorker){absWorker.postMessage({type:'stop'});absWorker.terminate();absWorker=null;}
    recentAbsPacket=null;lastAbsAt=0;
    if(!active||!processor)return;
    if($('.dvs-mode').value==='abs'){
      if(!absFollower)throw Error('VECTOR ABS requires local Electron and Worker support.');
      if(engine.ctx.sampleRate!==48000)
        throw Error('VECTOR-ABS-1 requires 48 kHz stereo capture. Change audio device rate.');
      const win=doc.defaultView;
      absWorker=new win.Worker(new URL('./dvs-abs-worker.js',import.meta.url),{type:'module'});
      absWorker.onerror=()=>{
        void absFollower.disarm('VECTOR ABS decoder worker failed.');
        if(absWorker){absWorker.terminate();absWorker=null;}
        render();
      };
      absWorker.onmessage=event=>{
        if(!active||disposed||event.data?.type!=='abs-position')return;
        recentAbsPacket=event.data;lastAbsAt=Date.now();
        $('.dvs-rate').textContent='VECTOR ABS '+event.data.direction.toUpperCase()+
          ' '+event.data.rate.toFixed(2)+'x';
        $('.dvs-quality').textContent='CRC LOCK · MEDIA '+(event.data.positionMs/1000).toFixed(2)+'s';
        if(absFollower?.enabled)void absFollower.process(event.data);
        render();
      };
      absWorker.postMessage({type:'reset',sampleRate:48000});
      processor.port.postMessage({type:'abs-mode',enabled:true});
      status('VECTOR ABS detector active. Only original VECTOR-ABS-1 audio control media.');
    }else processor.port.postMessage({type:'abs-mode',enabled:false});
    render();
  }

  async function start(){
    if(active||busy)return false;
    if(!mediaDevices?.getUserMedia||!doc.defaultView?.AudioWorkletNode)
      throw Error('This browser does not support stereo input and AudioWorklet');
    busy=true;render();let captured=null,localSource=null,localProcessor=null,localSilence=null;
    try{
      await ensureAudio();const ctx=engine.ctx;
      if(!ctx?.audioWorklet?.addModule||!ctx.createMediaStreamSource)
        throw Error('AudioWorklet or line input capture unavailable');
      await ctx.audioWorklet.addModule(new URL('./dvs-worklet.js',import.meta.url));
      const choice=$('.dvs-device').value;
      const audio={channelCount:{ideal:2},echoCancellation:false,
        noiseSuppression:false,autoGainControl:false};
      if(choice)audio.deviceId={ideal:choice};
      captured=await mediaDevices.getUserMedia({audio,video:false});
      localSource=ctx.createMediaStreamSource(captured);
      localProcessor=new doc.defaultView.AudioWorkletNode(ctx,'vector-dvs-diagnostic-v1',{
        numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]});
      localSilence=ctx.createGain();localSilence.gain.value=0;
      localSource.connect(localProcessor);localProcessor.connect(localSilence);
      localSilence.connect(ctx.destination);
      stream=captured;source=localSource;processor=localProcessor;silence=localSilence;
      active=true;lastMessageAt=Date.now();
      // Audio device unplug, interrupted capture and browser suspension must
      // never leave a stale DVS tempo control armed on a playing deck.
      watchdog=doc.defaultView?.setInterval?.(()=>{
        if(active&&Date.now()-lastMessageAt>750){
          if(follower.enabled)follower.disarm('DVS signal timed out; live tempo follow disarmed.');
          if(nativeScrub?.enabled)void nativeScrub.disarm('DVS input timed out; scratch OFF.');
        }
        if(active&&absFollower?.enabled&&Date.now()-lastAbsAt>750)
          void absFollower.disarm('VECTOR ABS timecode input timed out.');
        render();
      },250)??null;
      captured.getTracks().forEach(track=>{
        track.addEventListener?.('ended',()=>{
          if(active)stop();
        },{once:true});
      });
      localProcessor.port.onmessage=event=>{
        if(!active||disposed)return;
        if(event.data?.type==='abs-pcm'){
          if(absWorker)absWorker.postMessage({type:'pcm',left:event.data.left,right:event.data.right},
            [event.data.left.buffer,event.data.right.buffer]);
          return;
        }
        if(event.data?.type!=='signal')return;
        const packet=event.data;recentPacket=packet;lastMessageAt=Date.now();
        $('.dvs-left').textContent='LEFT '+(packet.rmsLeft*100).toFixed(1)+'%';
        $('.dvs-right').textContent='RIGHT '+(packet.rmsRight*100).toFixed(1)+'%';
        $('.dvs-rate').textContent=packet.valid?
          packet.direction.toUpperCase()+' '+(packet.hz||0).toFixed(0)+' Hz · '+
          (Math.abs(packet.rate)*100).toFixed(1)+'%':'SPEED — UNREADABLE';
        $('.dvs-quality').textContent='COHERENCE '+(packet.coherence*100).toFixed(1)+
          '% · CLIPPED '+packet.clipped;
        if(follower.enabled)follower.process(packet);
        if(nativeScrub?.enabled)void nativeScrub.process(packet);
        render();
      };
      configureAbs();
      status($('.dvs-mode').value==='abs'?
        'Custom VECTOR ABS PCM monitor running; not licensed vendor vinyl.':
        'Input monitor running. Generic quadrature signal only; not Noisemap decoding.');
      return true;
    }catch(error){
      // Startup may fail after capture was already activated (e.g. 44.1k
      // hardware in VECTOR-ABS 48k-only mode): release worker, tracks and
      // all handlers instead of leaving a stale armed device.
      stop();
      for(const node of [localSource,localProcessor,localSilence])try{node?.disconnect();}catch{}
      captured?.getTracks?.().forEach(track=>track.stop());
      throw error;
    }finally{busy=false;render();}
  }
  async function checkHardware(){
    const nav=doc.defaultView?.navigator;
    const kinds=await mediaDevices?.enumerateDevices?.()||[];
    const inputs=kinds.filter(d=>d.kind==='audioinput').length;
    const outputs=kinds.filter(d=>d.kind==='audiooutput').length;
    const report={secureContext:!!doc.defaultView?.isSecureContext,
      mediaCapture:!!mediaDevices?.getUserMedia,
      audioWorklet:!!doc.defaultView?.AudioWorkletNode,
      webMIDI:typeof nav?.requestMIDIAccess==='function',
      outputsSelectable:typeof doc.createElement('audio').setSinkId==='function',
      detectedInputs:inputs,detectedOutputs:outputs,seratoCertified:false,
      nativeAsio:false,noisemapDecoder:false};
    $('.dvs-hardware-status').textContent=JSON.stringify(report,null,2);
    return report;
  }
  $('.dvs-refresh').onclick=safe(refreshDevices);
  $('.dvs-start').onclick=safe(start);
  $('.dvs-stop').onclick=stop;
  $('.dvs-mode').onchange=()=>{
    const mode=$('.dvs-mode').value;
    if(mode!=='rel')follower.disarm('REL tempo follow disarmed.');
    if(mode!=='native')void nativeScrub?.disarm('Native REL scratch disabled.');
    if(mode!=='abs')void absFollower?.disarm('VECTOR ABS disabled.');
    try{configureAbs();}catch(error){status(error.message);onError(error);}
    render();
  };
  $('.dvs-arm').onclick=safe(async()=>{
    const mode=$('.dvs-mode').value;
    const index=Number($('.dvs-deck').value);
    if(mode==='abs'){
      if(!absFollower||!recentAbsPacket?.locked||Date.now()-lastAbsAt>500)
        throw Error('Two consecutive CRC-valid VECTOR ABS position frames are required.');
      await absFollower.arm(index,recentAbsPacket);
    }else{
      if(!active||Date.now()-lastMessageAt>500||!recentPacket?.valid)
        throw Error('A readable live quadrature signal is required before arming');
      if(mode==='native'){
      if(!nativeScrub)throw Error('Native scratch requires Windows Electron.');
      await nativeScrub.arm(index,recentPacket);
    }else{
      if(recentPacket.direction!=='forward')throw Error('REL forward tempo cannot reverse.');
      follower.arm(index);
      }
    }
    render();
  });
  $('.dvs-disarm').onclick=()=>{follower.disarm();void nativeScrub?.disarm();
    void absFollower?.disarm();render();};
  $('.dvs-hardware').onclick=safe(checkHardware);
  const win=doc.defaultView;
  const pagehide=()=>stop(),visibility=()=>{
    if(doc.visibilityState==='hidden'){
      if(follower.enabled)follower.disarm('Background tab: REL tempo follow disarmed.');
      if(nativeScrub?.enabled)void nativeScrub.disarm('Background tab: native scratch OFF.');
      if(absFollower?.enabled)void absFollower.disarm('Background tab: original ABS OFF.');
      render();
    }
  };
  win?.addEventListener?.('pagehide',pagehide);
  doc.addEventListener('visibilitychange',visibility);
  render();
  return {element:el,refreshDevices,start,stop,checkHardware,follower,
    nativeScrub,absFollower,
    getState:()=>({active,busy,armed:follower.enabled||
      !!nativeScrub?.enabled||!!absFollower?.enabled,recentPacket,recentAbsPacket}),
    destroy:()=>{stop();disposed=true;win?.removeEventListener?.('pagehide',pagehide);
      doc.removeEventListener('visibilitychange',visibility);el.remove();}};
}
