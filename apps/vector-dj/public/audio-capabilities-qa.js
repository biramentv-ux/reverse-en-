import {AudioEngine} from './engine.js';
const result={audioContextSink:typeof AudioContext.prototype.setSinkId==='function',mediaElementSink:typeof HTMLMediaElement.prototype.setSinkId==='function',enumerate:typeof navigator.mediaDevices?.enumerateDevices==='function',selectAudioOutput:typeof navigator.mediaDevices?.selectAudioOutput==='function'};
try{const list=await navigator.mediaDevices.enumerateDevices(),outputs=list.filter(device=>device.kind==='audiooutput'),specific=outputs.filter(d=>d.deviceId&&d.deviceId!=='default'&&d.deviceId!=='communications');result.outputCount=outputs.length;result.namedOutputs=outputs.filter(device=>device.label).length;result.specificOutputs=specific.length;
 const engine=new AudioEngine();await engine.init();engine.setMaster(0);engine.setCueLevel(0);
 try{await engine.ctx.setSinkId('');result.defaultMasterSink='ok';}catch(e){result.defaultMasterSink=e.name;}
 if(specific.length>=2){try{await engine.startSeparateOutputs(specific[0].deviceId,specific[1].deviceId);result.separateStart=engine.outputMode==='dual'&&engine.cuePlayer?.srcObject===engine.cueStream.stream?'ok':'unexpected';result.silentCuePlayback=engine.cuePlayer?.paused?'paused':'ok';await engine.stopSeparateOutputs();result.separateStop=engine.outputMode==='stereo'&&!engine.cuePlayer?'ok':'unexpected';}catch(e){result.separateError=e.name+': '+e.message;}}
 await engine.ctx.close();
}catch(error){result.enumerationError=error.name+': '+error.message;}console.log('VECTOR_AUDIO_CAPABILITIES:'+JSON.stringify(result));
