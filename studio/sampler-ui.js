import {quantizedSampleStart,syncRate} from './sampler.js';
import {registerPitch} from './pitch.js';
import {saveRecording,loadRecording,deleteRecording} from './loop-rec.js';
export function mountSampler({engine,getTracks,decodeTrack,notify,onError,getClock=()=>null}){
  const $=s=>document.querySelector(s),pads=[...document.querySelectorAll('.sample-pad')];
  let assignments=Array(4).fill(null),epoch=0,formInitialized=false;const generations=[0,0,0,0],gateSerial=[0,0,0,0],busy=[false,false,false,false],pendingLoads=Array(4).fill(null),heldPointers=Array(4).fill(null),gateOwners=Array(4).fill(null),loadedKeys=Array(4).fill(''),signatures=Array(4).fill('');
  const modeLabel=document.createElement('label');modeLabel.textContent='MODE';const mode=document.createElement('select');mode.id='sample-mode';mode.setAttribute('aria-label','Sample playback mode');for(const [value,label] of [['one-shot','One shot'],['loop','Loop toggle'],['gate','Gate (hold)']]){const option=document.createElement('option');option.value=value;option.textContent=label;mode.append(option);}modeLabel.append(mode);$('#sample-load').before(modeLabel);
  const quantizeLabel=document.createElement('label');quantizeLabel.textContent='QUANTIZE';const quantize=document.createElement('select');quantize.id='sample-quantize';quantize.setAttribute('aria-label','Sample launch quantize to the sync leader');for(const [value,label] of [['0','Off'],['1','1 beat'],['4','1 bar']]){const option=document.createElement('option');option.value=value;option.textContent=label;quantize.append(option);}quantizeLabel.append(quantize);$('#sampler-stop').before(quantizeLabel);
  const syncLabel=document.createElement('label');syncLabel.textContent='LOOP SYNC';const sync=document.createElement('select');sync.id='sample-sync';sync.setAttribute('aria-label','Loop tempo sync with key lock');for(const [value,label] of [['off','Off'],['keylock','Key lock']]){const option=document.createElement('option');option.value=value;option.textContent=label;sync.append(option);}syncLabel.append(sync);$('#sampler-stop').before(syncLabel);
  function launchTime(lead=0){const now=engine.ctx.currentTime,beats=Number(quantize.value);if(!beats)return now;const clock=getClock();if(!clock){notify('Quantize needs a playing SYNC LEADER with a BPM. The sample was not delayed.');return now;}return quantizedSampleStart(now+lead,clock.bpm,clock.downbeatTime,beats);}
  const hint=$('.sampler-hint');if(hint)hint.textContent='One shot: click to retrigger · Loop: click to start or stop · Gate: hold to play · Shift-click to clear · Z / X / C / V';
  const safe=fn=>(...args)=>Promise.resolve().then(()=>fn(...args)).catch(onError);
  const key=a=>a?`${a.trackId}|${a.start}|${a.duration}`:'';
  try{
    const saved=JSON.parse(localStorage.getItem('vector-sampler-state')||'null');
    if(saved?.slots)assignments=Array.from({length:4},(_,i)=>{const a=saved.slots[i];return a&&typeof a.trackId==='string'&&Number.isFinite(a.start)&&a.start>=0&&Number.isFinite(a.duration)&&a.duration>=.05&&a.duration<=30?{trackId:a.trackId,start:a.start,duration:a.duration,mode:['loop','gate'].includes(a.mode)?a.mode:'one-shot'}:null;});
    if(Number.isFinite(saved?.volume)&&saved.volume>=0&&saved.volume<=1)$('#sampler-volume').value=saved.volume;
    if(['master','headphones'].includes(saved?.route))$('#sampler-route').value=saved.route;
    if(['0','1','4'].includes(saved?.quantize))quantize.value=saved.quantize;
    if(saved?.sync==='keylock')sync.value='keylock';
  }catch{/* Session defaults remain available when browser storage is blocked. */}
  function save(){try{localStorage.setItem('vector-sampler-state',JSON.stringify({slots:assignments,volume:Number($('#sampler-volume').value),route:$('#sampler-route').value,quantize:quantize.value,sync:sync.value}));}catch{notify('Sampler settings remain in this session; browser storage is unavailable.');}}
  function apply(){if(!engine.sampler)return;engine.sampler.setVolume(Number($('#sampler-volume').value));engine.sampler.setRoute($('#sampler-route').value);}
  function showAssignment(){const a=assignments[Number($('#sample-target').value)];mode.value=a?.mode||'one-shot';if(a){$('#sample-source').value=a.trackId;$('#sample-start').value=a.start;$('#sample-length').value=a.duration;}}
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
    assignments.forEach((a,i)=>{
      const slot=engine.sampler?.slots[i],playing=!!slot?.voice&&engine.ctx.currentTime>=slot.voice.when&&engine.ctx.currentTime<slot.voice.end;
      const queued=!!slot?.voice&&engine.ctx.currentTime<slot.voice.when;
      const signature=`${key(a)}|${a?.mode}|${busy[i]}|${playing}|${queued}|${!!slot?.buffer}|${getTracks().length}`;
      if(signatures[i]===signature)return;signatures[i]=signature;
      pads[i].classList.toggle('loaded',!!a);pads[i].classList.toggle('playing',playing);pads[i].classList.toggle('queued',queued);pads[i].disabled=busy[i]&&a?.mode!=='gate';pads[i].setAttribute('aria-busy',String(busy[i]));
      pads[i].setAttribute('aria-label',a?`Play sample pad ${i+1}`:`Sample pad ${i+1}: empty`);pads[i].setAttribute('aria-pressed',String(playing));
      pads[i].querySelector('.sample-name').textContent=busy[i]?'Loading…':a?(getTracks().find(t=>t.id===a.trackId)?.title||(a.trackId==='loop-rec'&&slot?.name)||'Source unavailable'):'Load a sample';
      pads[i].querySelector('.sample-meta').textContent=a?`${a.duration.toFixed(2)}s · ${a.mode==='loop'?'LOOP':a.mode==='gate'?'GATE':'ONE SHOT'} · ${queued?'QUEUED':slot?.buffer?'READY':'SAVED'}`:'ONE SHOT';
    });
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
      apply();engine.sampler.assign(i,stored.buffer,{name:stored.name});loadedKeys[i]=key(a);signatures[i]='';render();return true;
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
    const before=epoch,generation=generations[i];if(!assignments[i]){$('#sample-target').value=String(i);notify('Choose a source track and click Load sample.');return;}
    if(await ensureLoaded(i,gate)){if(before!==epoch||generation!==generations[i]||gate&&serial!==gateSerial[i])return;await engine.init();if(before!==epoch||generation!==generations[i]||gate&&serial!==gateSerial[i])return;apply();const loop=assignments[i].mode==='loop',voice=engine.sampler.slots[i].voice;if(loop&&voice?.loop&&voice.stopAt===undefined)engine.sampler.stop(i,voice.when>engine.ctx.currentTime?engine.ctx.currentTime:launchTime());else{const plan=loop?await syncPlan(i):null;if(before!==epoch||generation!==generations[i])return;const clock=plan&&getClock();if(clock)engine.sampler.triggerSynced(i,launchTime(.1),{sourceBpm:plan.sourceBpm,leaderBpm:clock.bpm});else engine.sampler.trigger(i,launchTime(),{loop});}render();if(engine.sampler.route==='headphones'&&engine.outputMode!=='split')notify('Sampler is routed to headphones. Enable split cable in Audio settings to hear it.');}
  }
  function release(i,source=null){if(source==='pointer'||source===null)heldPointers[i]=null;if(assignments[i]?.mode!=='gate'||source!==null&&gateOwners[i]!==source)return;gateOwners[i]=null;generations[i]++;busy[i]=false;engine.sampler?.stop(i);render();}
  function stopAll(){epoch++;heldPointers.fill(null);gateOwners.fill(null);engine.sampler?.stopAll();render();}
  pads.forEach((pad,i)=>{const endPointer=event=>{if(heldPointers[i]===null||event.pointerId!==heldPointers[i])return;release(i,'pointer');};pad.onpointerdown=event=>{if(assignments[i]?.mode==='gate'&&!event.shiftKey&&event.button===0&&heldPointers[i]===null){heldPointers[i]=event.pointerId;pad.setPointerCapture?.(event.pointerId);trigger(i,'pointer').catch(onError);}};pad.onpointerup=endPointer;pad.onpointercancel=endPointer;pad.onlostpointercapture=endPointer;pad.onkeydown=event=>{if(assignments[i]?.mode==='gate'&&(event.key===' '||event.key==='Enter')){event.preventDefault();if(!event.repeat)trigger(i,'pad-key').catch(onError);}};pad.onkeyup=event=>{if(assignments[i]?.mode==='gate'&&(event.key===' '||event.key==='Enter')){event.preventDefault();release(i,'pad-key');}};pad.addEventListener('sampler-trigger',event=>trigger(i,`midi:${event.detail}`).catch(onError));pad.addEventListener('sampler-release',event=>release(i,`midi:${event.detail}`));pad.onclick=event=>{
    if(event.shiftKey){heldPointers[i]=null;gateOwners[i]=null;generations[i]++;busy[i]=false;if(assignments[i]?.trackId==='loop-rec')deleteRecording(i).catch(onError);assignments[i]=null;loadedKeys[i]='';engine.sampler?.clear(i);save();render();return;}
    if(assignments[i]?.mode==='gate'&&event.detail>0)return;
    return trigger(i).catch(onError);
  };});
  $('#sample-load').onclick=safe(async()=>{
    const i=Number($('#sample-target').value),track=getTracks().find(t=>t.id===$('#sample-source').value);if(!track)throw new Error('Choose a track from your collection.');
    const start=Number($('#sample-start').value),duration=Number($('#sample-length').value);
    if(!Number.isFinite(start)||start<0||start>=track.duration||!Number.isFinite(duration)||duration<.05||duration>30)throw new Error('Choose a start inside the track and a length from 0.05 to 30 seconds.');
    if(busy[i])return;
    heldPointers[i]=null;gateOwners[i]=null;generations[i]++;assignments[i]={trackId:track.id,start,duration,mode:mode.value};loadedKeys[i]='';engine.sampler?.stop(i);render();
    if(await ensureLoaded(i))notify(`Sample loaded into pad ${i+1}. Click the pad to play.`);
  });
  $('#sample-target').onchange=showAssignment;
  mode.onchange=()=>{const i=Number($('#sample-target').value),a=assignments[i];if(a){heldPointers[i]=null;gateOwners[i]=null;generations[i]++;busy[i]=false;a.mode=mode.value;engine.sampler?.stop(i);save();render();}};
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
  render();return {addRecording,refreshSources,render,trigger,release,stopAll};
}
