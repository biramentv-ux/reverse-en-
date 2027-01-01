import {quantizedSampleStart,syncRate,PADS_PER_BANK,SAMPLER_BANKS,SEQ_STEPS} from './sampler.js';
import {registerPitch} from './pitch.js';
import {saveRecording,loadRecording,deleteRecording} from './loop-rec.js';
export function mountSampler({engine,getTracks,decodeTrack,notify,onError,getClock=()=>null}){
  const $=s=>document.querySelector(s),pads=[...document.querySelectorAll('.sample-pad')];
  const TOTAL=PADS_PER_BANK*SAMPLER_BANKS,per=value=>Array(TOTAL).fill(value),emptyPattern=()=>Array.from({length:TOTAL},()=>Array(SEQ_STEPS).fill(false));
  let assignments=per(null),epoch=0,formInitialized=false,bank=0,pattern=emptyPattern(),levels=per(1),sequence=null;const generations=per(0),gateSerial=per(0),busy=per(false),pendingLoads=per(null),heldPointers=per(null),gateOwners=per(null),loadedKeys=per(''),signatures=Array(PADS_PER_BANK).fill('');
  const at=p=>bank*PADS_PER_BANK+p,padName=i=>'ABCD'[Math.floor(i/PADS_PER_BANK)]+(i%PADS_PER_BANK+1),selected=()=>at(Number($('#sample-target').value));
  const make=(tag,props={},...children)=>{const node=Object.assign(document.createElement(tag),props);node.append(...children);return node;};
  const modeLabel=document.createElement('label');modeLabel.textContent='MODE';const mode=document.createElement('select');mode.id='sample-mode';mode.setAttribute('aria-label','Sample playback mode');for(const [value,label] of [['one-shot','One shot'],['loop','Loop toggle'],['gate','Gate (hold)']]){const option=document.createElement('option');option.value=value;option.textContent=label;mode.append(option);}modeLabel.append(mode);$('#sample-load').before(modeLabel);
  const quantizeLabel=document.createElement('label');quantizeLabel.textContent='QUANTIZE';const quantize=document.createElement('select');quantize.id='sample-quantize';quantize.setAttribute('aria-label','Sample launch quantize to the sync leader');for(const [value,label] of [['0','Off'],['1','1 beat'],['4','1 bar']]){const option=document.createElement('option');option.value=value;option.textContent=label;quantize.append(option);}quantizeLabel.append(quantize);$('#sampler-stop').before(quantizeLabel);
  const syncLabel=document.createElement('label');syncLabel.textContent='LOOP SYNC';const sync=document.createElement('select');sync.id='sample-sync';sync.setAttribute('aria-label','Loop tempo sync with key lock');for(const [value,label] of [['off','Off'],['keylock','Key lock']]){const option=document.createElement('option');option.value=value;option.textContent=label;sync.append(option);}syncLabel.append(sync);$('#sampler-stop').before(syncLabel);
  function launchTime(lead=0){const now=engine.ctx.currentTime,beats=Number(quantize.value);if(!beats)return now;const clock=getClock();if(!clock){notify('Quantize needs a playing SYNC LEADER with a BPM. The sample was not delayed.');return now;}return quantizedSampleStart(now+lead,clock.bpm,clock.downbeatTime,beats);}
  const level=make('input',{id:'sample-level',type:'range',min:'0',max:'1',step:'0.01',value:'1'});level.setAttribute('aria-label','Selected sample pad level');$('#sample-load').before(make('label',{},'PAD LEVEL',level));
  const bankButtons=Array.from({length:SAMPLER_BANKS},(_,b)=>make('button',{type:'button',className:'sample-bank',textContent:'BANK '+'ABCD'[b]}));
  const banks=make('div',{className:'sample-banks'},...bankButtons);banks.setAttribute('role','group');banks.setAttribute('aria-label','Sampler bank');$('.sample-pads').before(banks);
  const play=make('button',{type:'button',id:'seq-play',textContent:'▶ SEQ'}),clearSteps=make('button',{type:'button',id:'seq-clear',textContent:'CLEAR BANK STEPS'}),seqBpm=make('input',{id:'seq-bpm',type:'number',min:'40',max:'300',step:'0.1',value:'120'}),seqStatus=make('output',{id:'seq-status'});
  const cells=Array.from({length:PADS_PER_BANK},(_,p)=>Array.from({length:SEQ_STEPS},(_,s)=>make('button',{type:'button',className:'seq-step'+(s%4?'':' beat')})));
  const grid=make('div',{className:'seq-grid'},...cells.map((row,p)=>make('div',{className:'seq-row'},make('span',{textContent:'0'+(p+1)}),...row)));
  $('.sample-assignment').before(make('details',{className:'sample-sequencer'},make('summary',{textContent:'SEQUENCER · 16 STEPS'}),make('div',{className:'seq-controls'},play,make('label',{},'BPM',seqBpm),clearSteps,seqStatus),grid));
  const hint=$('.sampler-hint');if(hint)hint.textContent='One shot: click to retrigger · Loop: click to start or stop · Gate: hold to play · Shift-click to clear · Z / X / C / V';
  const safe=fn=>(...args)=>Promise.resolve().then(()=>fn(...args)).catch(onError);
  const key=a=>a?`${a.trackId}|${a.start}|${a.duration}`:'';
  try{
    const saved=JSON.parse(localStorage.getItem('vector-sampler-state')||'null');
    if(saved?.slots)assignments=Array.from({length:TOTAL},(_,i)=>{const a=saved.slots[i];return a&&typeof a.trackId==='string'&&Number.isFinite(a.start)&&a.start>=0&&Number.isFinite(a.duration)&&a.duration>=.05&&a.duration<=30?{trackId:a.trackId,start:a.start,duration:a.duration,mode:['loop','gate'].includes(a.mode)?a.mode:'one-shot'}:null;});
    if(Number.isFinite(saved?.volume)&&saved.volume>=0&&saved.volume<=1)$('#sampler-volume').value=saved.volume;
    if(['master','headphones'].includes(saved?.route))$('#sampler-route').value=saved.route;
    if(['0','1','4'].includes(saved?.quantize))quantize.value=saved.quantize;
    if(saved?.sync==='keylock')sync.value='keylock';
    if(Array.isArray(saved?.levels))levels=levels.map((_,i)=>{const v=saved.levels[i];return Number.isFinite(v)&&v>=0&&v<=1?v:1;});
    if(Array.isArray(saved?.pattern))pattern=pattern.map((row,i)=>row.map((_,s)=>saved.pattern[i]?.[s]===true));
    if(Number.isInteger(saved?.bank)&&saved.bank>=0&&saved.bank<SAMPLER_BANKS)bank=saved.bank;
    if(Number.isFinite(saved?.seqBpm)&&saved.seqBpm>=40&&saved.seqBpm<=300)seqBpm.value=String(saved.seqBpm);
  }catch{/* Session defaults remain available when browser storage is blocked. */}
  function save(){try{localStorage.setItem('vector-sampler-state',JSON.stringify({slots:assignments,volume:Number($('#sampler-volume').value),route:$('#sampler-route').value,quantize:quantize.value,sync:sync.value,levels,pattern,bank,seqBpm:Number(seqBpm.value)}));}catch{notify('Sampler settings remain in this session; browser storage is unavailable.');}}
  function apply(){if(!engine.sampler)return;engine.sampler.setVolume(Number($('#sampler-volume').value));engine.sampler.setRoute($('#sampler-route').value);levels.forEach((v,i)=>engine.sampler.setPadLevel(i,v));}
  function showAssignment(){const a=assignments[selected()];level.value=String(levels[selected()]);mode.value=a?.mode||'one-shot';if(a){$('#sample-source').value=a.trackId;$('#sample-start').value=a.start;$('#sample-length').value=a.duration;}}
  function refreshSources(){
    const select=$('#sample-source'),selected=select.value;
    select.replaceChildren(...getTracks().map(track=>{const option=document.createElement('option');option.value=track.id;option.textContent=track.title;return option;}));
    if(getTracks().some(t=>t.id===selected))select.value=selected;
    if(!formInitialized&&getTracks().length){showAssignment();formInitialized=true;}
    $('#sample-load').disabled=getTracks().length===0;render();
  }
  // Returns the tempo pair for a synced start, or null (with the reason) for a plain loop.
  async function syncPlan(i){
    if(sync.value!=='keylock')return null;
    const sourceBpm=getTracks().find(t=>t.id===assignments[i].trackId)?.bpm,clock=getClock();
    const skip=reason=>{notify(`Loop sync skipped: ${reason} The loop plays at its own tempo.`);return null;};
    if(!clock)return skip('play a SYNC LEADER with a BPM.');
    if(!sourceBpm)return skip('the sample track has no BPM.');
    if(syncRate(clock.bpm,sourceBpm)===null)return skip('the tempos differ by more than 16%.');
    if(engine.sampler.slots[i].buffer.duration<60/sourceBpm*.98)return skip('the sample is shorter than one beat.');
    try{await registerPitch(engine.ctx);}catch(error){return skip(error.message);}
    return {sourceBpm};
  }
  function render(){
    if(engine.sampler?.slots.some(slot=>slot.voice?.sourceBpm)){const clock=getClock();if(clock)engine.sampler.follow(clock.bpm);}
    pads.forEach((pad,p)=>{
      const i=at(p),a=assignments[i];
      const slot=engine.sampler?.slots[i],playing=!!slot?.voice&&engine.ctx.currentTime>=slot.voice.when&&engine.ctx.currentTime<slot.voice.end;
      const queued=!!slot?.voice&&engine.ctx.currentTime<slot.voice.when;
      const signature=`${i}|${key(a)}|${a?.mode}|${busy[i]}|${playing}|${queued}|${!!slot?.buffer}|${getTracks().length}`;
      if(signatures[p]===signature)return;signatures[p]=signature;
      pad.classList.toggle('loaded',!!a);pad.classList.toggle('playing',playing);pad.classList.toggle('queued',queued);pad.disabled=busy[i]&&a?.mode!=='gate';pad.setAttribute('aria-busy',String(busy[i]));
      pad.setAttribute('aria-label',a?`Play sample pad ${p+1}`:`Sample pad ${p+1}: empty`);pad.setAttribute('aria-pressed',String(playing));
      pad.querySelector(':scope>span').textContent=padName(i);
      pad.querySelector('.sample-name').textContent=busy[i]?'Loading…':a?(getTracks().find(t=>t.id===a.trackId)?.title||(a.trackId==='loop-rec'&&slot?.name)||'Source unavailable'):'Load a sample';
      pad.querySelector('.sample-meta').textContent=a?`${a.duration.toFixed(2)}s · ${a.mode==='loop'?'LOOP':a.mode==='gate'?'GATE':'ONE SHOT'} · ${queued?'QUEUED':slot?.buffer?'READY':'SAVED'}`:'ONE SHOT';
    });
    bankButtons.forEach((button,b)=>{button.setAttribute('aria-pressed',String(b===bank));button.classList.toggle('active',b===bank);});
    cells.forEach((row,p)=>row.forEach((cell,s)=>{const on=pattern[at(p)][s];cell.classList.toggle('on',on);cell.setAttribute('aria-pressed',String(on));cell.setAttribute('aria-label',`Sequencer pad ${padName(at(p))} step ${s+1}`);}));
    $('#sampler-volume-value').textContent=`${Math.round(Number($('#sampler-volume').value)*100)}%`;
  }
  async function ensureLoaded(i,share=false){
    const a=assignments[i];if(!a)throw new Error('Choose a source track and load a sample into this pad.');
    if(engine.sampler?.slots[i].buffer&&loadedKeys[i]===key(a))return true;
    if(busy[i])return share&&pendingLoads[i]?.generation===generations[i]?pendingLoads[i].promise:false;
    if(a.trackId==='loop-rec'){
      await engine.init();const stored=await loadRecording(i,engine.ctx);
      if(!stored)throw new Error('The recorded loop is no longer stored in this browser.');
      if(assignments[i]!==a)return false;
      apply();engine.sampler.assign(i,stored.buffer,{name:stored.name});loadedKeys[i]=key(a);signatures.fill('');render();return true;
    }
    const track=getTracks().find(t=>t.id===a.trackId);if(!track)throw new Error('The sample source is missing from this browser library.');
    const generation=generations[i];busy[i]=true;render();
    const pending={generation,promise:null};pendingLoads[i]=pending;pending.promise=(async()=>{try{
      const buffer=await decodeTrack(track);if(generation!==generations[i]||assignments[i]!==a)return false;
      apply();const region=engine.sampler.assign(i,buffer,{start:a.start,duration:a.duration,name:track.title});a.start=region.start;a.duration=region.duration;loadedKeys[i]=key(a);save();return true;
    }finally{if(pendingLoads[i]===pending)pendingLoads[i]=null;if(generation===generations[i])busy[i]=false;render();}})();return pending.promise;
  }
  async function trigger(i,source='direct'){
    const gate=assignments[i]?.mode==='gate',serial=gate?++gateSerial[i]:null;if(gate)gateOwners[i]=source;
    const before=epoch,generation=generations[i];if(!assignments[i]){$('#sample-target').value=String(i%PADS_PER_BANK);showAssignment();notify('Choose a source track and click Load sample.');return;}
    if(await ensureLoaded(i,gate)){if(before!==epoch||generation!==generations[i]||gate&&serial!==gateSerial[i])return;await engine.init();if(before!==epoch||generation!==generations[i]||gate&&serial!==gateSerial[i])return;apply();const loop=assignments[i].mode==='loop',voice=engine.sampler.slots[i].voice;if(loop&&voice?.loop&&voice.stopAt===undefined)engine.sampler.stop(i,voice.when>engine.ctx.currentTime?engine.ctx.currentTime:launchTime());else{const plan=loop?await syncPlan(i):null;if(before!==epoch||generation!==generations[i])return;const clock=plan&&getClock();if(clock)engine.sampler.triggerSynced(i,launchTime(.1),{sourceBpm:plan.sourceBpm,leaderBpm:clock.bpm});else engine.sampler.trigger(i,launchTime(),{loop});}render();if(engine.sampler.route==='headphones'&&engine.outputMode!=='split')notify('Sampler is routed to headphones. Enable split cable in Audio settings to hear it.');}
  }
  function release(i,source=null){if(source==='pointer'||source===null)heldPointers[i]=null;if(assignments[i]?.mode!=='gate'||source!==null&&gateOwners[i]!==source)return;gateOwners[i]=null;generations[i]++;busy[i]=false;engine.sampler?.stop(i);render();}
  function stopAll(){stopSequence();epoch++;heldPointers.fill(null);gateOwners.fill(null);engine.sampler?.stopAll();render();}
  pads.forEach((pad,p)=>{
    let held=null; // the pad that the current pointer or key press started, even if the bank changes
    const endPointer=event=>{if(held===null||heldPointers[held]===null||event.pointerId!==heldPointers[held])return;release(held,'pointer');};
    pad.onpointerdown=event=>{const i=at(p);if(assignments[i]?.mode==='gate'&&!event.shiftKey&&event.button===0&&heldPointers[i]===null){held=i;heldPointers[i]=event.pointerId;pad.setPointerCapture?.(event.pointerId);trigger(i,'pointer').catch(onError);}};
    pad.onpointerup=endPointer;pad.onpointercancel=endPointer;pad.onlostpointercapture=endPointer;
    pad.onkeydown=event=>{const i=at(p);if(assignments[i]?.mode==='gate'&&(event.key===' '||event.key==='Enter')){event.preventDefault();if(!event.repeat){held=i;trigger(i,'pad-key').catch(onError);}}};
    pad.onkeyup=event=>{if(held!==null&&assignments[held]?.mode==='gate'&&(event.key===' '||event.key==='Enter')){event.preventDefault();release(held,'pad-key');}};
    pad.addEventListener('sampler-trigger',event=>trigger(at(p),`midi:${event.detail}`).catch(onError));
    pad.addEventListener('sampler-release',event=>releaseAll(p,`midi:${event.detail}`));
    pad.onclick=event=>{
      const i=at(p);
      if(event.shiftKey){heldPointers[i]=null;gateOwners[i]=null;generations[i]++;busy[i]=false;if(assignments[i]?.trackId==='loop-rec')deleteRecording(i).catch(onError);assignments[i]=null;loadedKeys[i]='';engine.sampler?.clear(i);save();render();return;}
      if(assignments[i]?.mode==='gate'&&event.detail>0)return;
      return trigger(i).catch(onError);
    };
  });
  // A release belongs to whichever bank the press started in.
  function releaseAll(p,source=null){for(let b=0;b<SAMPLER_BANKS;b++)release(b*PADS_PER_BANK+p,source);}
  function selectBank(next){
    if(next===bank)return;for(let p=0;p<PADS_PER_BANK;p++)if(gateOwners[at(p)]!==null)release(at(p));
    bank=next;signatures.fill('');showAssignment();save();render();
  }
  bankButtons.forEach((button,b)=>{button.onclick=()=>selectBank(b);});
  const ready=i=>!!assignments[i]&&loadedKeys[i]===key(assignments[i])&&!!engine.sampler?.slots[i].buffer;
  const load=i=>{if(assignments[i]&&!ready(i))ensureLoaded(i,true).catch(onError);};
  // Schedules steps slightly ahead on the audio clock. With a SYNC LEADER every step sits on its grid.
  function tick(){
    if(!sequence||!engine.ctx)return;const now=engine.ctx.currentTime,clock=getClock(),bpm=clock?.bpm||Number(seqBpm.value);
    if(!(bpm>=40&&bpm<=300))return;const period=15/bpm;
    while(sequence.next<now+.12){
      let when=sequence.next;if(clock)when=clock.downbeatTime+Math.round((when-clock.downbeatTime)/period)*period;
      if(when>=now-.02)for(let p=0;p<PADS_PER_BANK;p++){const i=at(p);if(pattern[i][sequence.step]&&ready(i))engine.sampler.hit(i,when);}
      sequence.next=when+period;sequence.step=(sequence.step+1)%SEQ_STEPS;
    }
    seqStatus.textContent=clock?`SYNC ${bpm.toFixed(1)}`:`FREE ${bpm.toFixed(1)}`;
  }
  function stopSequence(){if(!sequence)return;clearInterval(sequence.timer);sequence=null;play.textContent='▶ SEQ';play.setAttribute('aria-pressed','false');seqStatus.textContent='';}
  async function startSequence(){
    const run=sequence={next:Infinity,step:0,timer:null},before=epoch;play.textContent='■ SEQ';play.setAttribute('aria-pressed','true');seqStatus.textContent='LOADING';
    try{
      await engine.init();
      await Promise.all(assignments.map((a,i)=>a&&pattern[i].some(Boolean)?ensureLoaded(i,true).catch(onError):null)); // one missing source must not block the rest
    }catch(error){if(sequence===run)stopSequence();throw error;}
    if(sequence!==run||before!==epoch)return;apply();
    const clock=getClock(),now=engine.ctx.currentTime+.05;run.next=clock?quantizedSampleStart(now,clock.bpm,clock.downbeatTime,4):now;
    run.timer=setInterval(()=>{try{tick();}catch(error){stopSequence();onError(error);}},25);run.timer.unref?.();tick();
  }
  play.onclick=safe(()=>sequence?stopSequence():startSequence());
  clearSteps.onclick=()=>{for(let p=0;p<PADS_PER_BANK;p++)pattern[at(p)].fill(false);save();render();};
  seqBpm.onchange=save;
  cells.forEach((row,p)=>row.forEach((cell,s)=>{cell.onclick=()=>{const i=at(p);pattern[i][s]=!pattern[i][s];if(pattern[i][s]&&sequence)load(i);save();render();};}));
  level.oninput=()=>{levels[selected()]=Number(level.value);apply();save();};
  $('#sample-load').onclick=safe(async()=>{
    const i=selected(),track=getTracks().find(t=>t.id===$('#sample-source').value);if(!track)throw new Error('Choose a track from your collection.');
    const start=Number($('#sample-start').value),duration=Number($('#sample-length').value);
    if(!Number.isFinite(start)||start<0||start>=track.duration||!Number.isFinite(duration)||duration<.05||duration>30)throw new Error('Choose a start inside the track and a length from 0.05 to 30 seconds.');
    if(busy[i])return;
    heldPointers[i]=null;gateOwners[i]=null;generations[i]++;assignments[i]={trackId:track.id,start,duration,mode:mode.value};loadedKeys[i]='';engine.sampler?.stop(i);render();
    if(await ensureLoaded(i))notify(`Sample loaded into pad ${padName(i)}. Click the pad to play.`);
  });
  $('#sample-target').onchange=showAssignment;
  mode.onchange=()=>{const i=selected(),a=assignments[i];if(a){heldPointers[i]=null;gateOwners[i]=null;generations[i]++;busy[i]=false;a.mode=mode.value;engine.sampler?.stop(i);save();render();}};
  $('#sampler-stop').onclick=stopAll;
  $('#sampler-volume').oninput=()=>{apply();save();render();};
  quantize.onchange=save;sync.onchange=save;
  $('#sampler-route').onchange=()=>{apply();save();if($('#sampler-route').value==='headphones'&&engine.outputMode!=='split')notify('Headphone routing uses split output. Choose it in Audio settings.');};
  // A recorded loop has no library track behind it.
  function addRecording(i,buffer,name){
    apply();const region=engine.sampler.assign(i,buffer,{name});
    heldPointers[i]=null;gateOwners[i]=null;generations[i]++;busy[i]=false;signatures[i]='';
    assignments[i]={trackId:'loop-rec',start:region.start,duration:region.duration,mode:'loop'};loadedKeys[i]=key(assignments[i]);save();render();
    saveRecording(i,engine.sampler.slots[i].buffer,name).catch(()=>notify('The loop plays now, but browser storage could not keep it.'));
  }
  // First unassigned pad, starting with the visible bank. A saved pad whose audio is not decoded yet is not free.
  function freePad(){for(let n=0;n<TOTAL;n++){const i=(bank*PADS_PER_BANK+n)%TOTAL;if(!assignments[i])return i;}return -1;}
  render();return {addRecording,refreshSources,render,tick,freePad,padName,bank:()=>bank,
    trigger:(p,source)=>trigger(at(p),source),release:releaseAll,stopAll};
}
