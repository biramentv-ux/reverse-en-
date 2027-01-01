import {audioContextReport,audioReportText} from './audio-diagnostics.js';
// Device selection is explicitly initiated in the Audio dialog. No microphone
// access is requested, and device identifiers are not stored.
export function mountAudioOutputs({engine,root,modeSelect,notify,onError,mediaDevices=navigator.mediaDevices}){
 const section=document.createElement('section');section.className='separate-outputs';section.innerHTML='<h3>Separate output devices</h3><p class="guide-note">Choose two different physical devices for stereo master and headphone preview. Timing and latency depend on the devices. ASIO and multichannel channel routing are not supported.</p><button type="button" class="audio-refresh">Find output devices</button><label class="setting-label">Master device<select class="audio-master" aria-label="Master audio device"></select></label><label class="setting-label">Headphone device<select class="audio-headphones" aria-label="Headphone audio device"></select></label><button type="button" class="audio-apply">Use separate devices</button><button type="button" class="audio-stop">Stop separate output</button><p class="audio-device-status" role="status">Find output devices to begin.</p>';
 root.append(section);
 const diagnostics=document.createElement('section');
 diagnostics.className='audio-diagnostics';
 diagnostics.innerHTML='<h3>Audio engine diagnostics</h3><p class="guide-note">Reported browser/Electron latency. This is not a physical loopback, ASIO, or dropout measurement.</p><button type="button" class="audio-diagnostics-refresh">Check audio engine</button><p role="status" class="audio-diagnostics-status">No audio measurements yet.</p>';
 root.append(diagnostics);
 const diagnosticsButton=diagnostics.querySelector('.audio-diagnostics-refresh');
 const diagnosticsStatus=diagnostics.querySelector('.audio-diagnostics-status');
 diagnosticsButton.onclick=async()=>{
   diagnosticsButton.disabled=true;
   try{
     await engine.init();
     diagnosticsStatus.textContent=audioReportText(audioContextReport(engine.ctx));
   }catch(error){
     diagnosticsStatus.textContent='Audio engine unavailable: '+(error.message||String(error));
     onError(error);
   }finally{diagnosticsButton.disabled=false;}
 };
 const $=selector=>section.querySelector(selector),master=$('.audio-master'),cue=$('.audio-headphones'),refresh=$('.audio-refresh'),apply=$('.audio-apply'),stop=$('.audio-stop'),status=$('.audio-device-status');
 const dual=document.createElement('option');dual.value='dual';dual.textContent='Separate devices · master / headphones';dual.disabled=true;modeSelect.append(dual);
 let devices=[],pending=Promise.resolve(),busy=false,deviceRevision=0;
 function render(){const active=!!engine.cuePlayer;refresh.disabled=busy||active||!mediaDevices?.enumerateDevices;master.disabled=cue.disabled=busy||active||devices.length<2;apply.disabled=busy||active||devices.length<2;stop.disabled=busy||!active;modeSelect.disabled=busy;modeSelect.value=engine.outputMode;}
 function enqueue(fn){const task=pending.catch(()=>{}).then(async()=>{busy=true;render();try{return await fn();}finally{busy=false;render();}});pending=task;return task;}
 function safe(fn){return (...args)=>enqueue(()=>fn(...args)).catch(error=>{status.textContent=error.message;onError(error);});}
 function fill(select){const previous=select.value;select.replaceChildren();for(const [i,device] of devices.entries()){const option=document.createElement('option');option.value=device.deviceId;option.textContent=device.label||`Output ${i+1}`;select.append(option);}if(devices.some(device=>device.deviceId===previous))select.value=previous;}
 refresh.onclick=safe(async()=>{const revision=deviceRevision;const all=await mediaDevices.enumerateDevices();if(revision!==deviceRevision)return;devices=all.filter(device=>device.kind==='audiooutput'&&device.deviceId&&!['default','communications'].includes(device.deviceId));fill(master);fill(cue);if(devices.length>1&&master.value===cue.value)cue.selectedIndex=1;status.textContent=devices.length<2?'Two distinct selectable outputs are required.':`${devices.length} outputs found. Choose master and headphones.`;});
 apply.onclick=safe(async()=>{const masterId=master.value,cueId=cue.value,revision=deviceRevision;if(!devices.some(d=>d.deviceId===masterId)||!devices.some(d=>d.deviceId===cueId))throw new Error('Refresh the device list and choose two outputs.');await engine.init();if(revision!==deviceRevision)throw new Error('A device changed. Refresh the device list.');await engine.startSeparateOutputs(masterId,cueId);status.textContent='Separate outputs active. Test levels before mixing.';notify('Separate master and headphone outputs enabled.');});
 stop.onclick=safe(async()=>{await engine.stopSeparateOutputs();status.textContent='Separate output stopped.';notify('Stereo output restored.');});
 const switchMode=mode=>enqueue(async()=>{if(mode==='dual')throw new Error('Use the separate devices button to select outputs.');if(engine.cuePlayer)await engine.stopSeparateOutputs();engine.setOutputMode(mode);status.textContent='Separate output is off.';});
 const onDeviceChange=()=>{deviceRevision++;devices=[];fill(master);fill(cue);status.textContent='A device changed. Refresh the device list.';render();if(!engine.cuePlayer&&!engine.outputSwitching&&!busy)return;enqueue(async()=>{if(engine.cuePlayer){await engine.stopSeparateOutputs();status.textContent='A device changed. Separate output stopped; refresh the list.';notify(status.textContent);}}).catch(error=>{status.textContent=error.message;onError(error);});};
 mediaDevices?.addEventListener?.('devicechange',onDeviceChange);window.addEventListener('pagehide',()=>mediaDevices?.removeEventListener?.('devicechange',onDeviceChange),{once:true});render();return {switchMode};
}
