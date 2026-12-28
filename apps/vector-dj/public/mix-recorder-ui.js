// Master mix recording: in memory, or streamed straight to a file for long sets.
import {StreamingRecorderSink} from './record-to-file.js';

export function mountMixRecorder({document,window,engine,action,notify,time}){
  const $=selector=>document.querySelector(selector);
  let recorder=null,recordingStarting=false,recordStarted=0,recordingUrl=null,recordLimitTimer;
  let pendingFileSink=null,activeFileWriter=null,recordingFilePicking=false;
  function recordingMime(){
    if(!window.MediaRecorder)throw new Error('Recording is not supported in this browser. Try current Chrome.');
    const mime=['audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus'].find(t=>window.MediaRecorder.isTypeSupported(t));
    if(!mime)throw new Error('No supported recording codec. Try current Chrome.');
    return mime;
  }
  async function recordMix(selectedMime){
    if(recorder?.state==='recording') {$('#record').disabled=true;recorder.stop();return;}
    if(recorder||recordingStarting)return;
    if(recordingUrl){if(!$('#recording-dialog').open)$('#recording-dialog').showModal();notify('Save or discard the current recording before starting another.');return;}
    recordingStarting=true;$('#record').disabled=true;
    try{await engine.init();}finally{recordingStarting=false;$('#record').disabled=false;}
    if(!engine.recordBus?.stream)throw new Error('Recording output is unavailable on this audio device.');
    const mime=selectedMime||recordingMime();
    const chunks=[];let recordingFailed=false;
    const streamToFile=pendingFileSink;
    pendingFileSink=null;
    activeFileWriter=streamToFile?new StreamingRecorderSink(streamToFile):null;
    recorder=new window.MediaRecorder(engine.recordBus.stream,{mimeType:mime});
    recorder.ondataavailable=e=>{
      if(!e.data.size)return;
      if(activeFileWriter){
        try{activeFileWriter.append(e.data);}
        catch(error){
          recordingFailed=true;
          notify('Disk recording was interrupted: '+error.message);
          if(recorder?.state==='recording')recorder.stop();
        }
      }else chunks.push(e.data);
    };
    recorder.onerror=()=>{recordingFailed=true;$('#record').disabled=true;notify('Recording failed. Checking whether any partial audio can be saved.');};
    recorder.onstop=async()=>{
      clearTimeout(recordLimitTimer);
      const writer=activeFileWriter;activeFileWriter=null;
      if(writer){
        try {
          if(recordingFailed)throw new Error('MediaRecorder stopped with an error.');
          const result=await writer.finish();
          notify('60-minute file recording saved: '+result.chunks+' chunks, '+
            (result.bytes/1048576).toFixed(1)+' MiB. Verify the file with FFprobe.');
        }catch(error){
          await writer.abort();
          notify('Disk recording failed: '+error.message+'. Do not use this file as verified evidence.');
        }finally{
          recorder=null;$('#record').disabled=false;$('#record').classList.remove('active');
          $('#record-label').textContent='Record mix';$('#record-hour').disabled=false;
        }
        return;
      }
      const blob=new Blob(chunks,{type:mime});
      recorder=null;$('#record').disabled=false;$('#record').classList.remove('active');$('#record-label').textContent='Record mix';$('#record-hour').disabled=false;
      if(!blob.size){notify('No audio data was recorded. Please try again.');return;}
      if(recordingUrl) URL.revokeObjectURL(recordingUrl);
      recordingUrl=URL.createObjectURL(blob);$('#recording-preview').src=recordingUrl;$('#recording-download').href=recordingUrl;
      $('#recording-download').download=`vector-mix-${new Date().toISOString().replace(/[:.]/g,'-')}.${mime.includes('ogg')?'ogg':'webm'}`;
      $('#recording-size').textContent=`${recordingFailed?'INCOMPLETE RECORDING · ':''}${time((performance.now()-recordStarted)/1000)} · ${(blob.size/1024/1024).toFixed(2)} MB · ${mime.includes('ogg')?'OGG':'WebM'} / Opus`;
      $('#recording-dialog').showModal();
    };
    try{recorder.start(1000);}
    catch(error){
      recorder=null;$('#record').disabled=false;
      if(activeFileWriter){await activeFileWriter.abort();activeFileWriter=null;}
      throw error;
    }
    recordStarted=performance.now();$('#record').classList.add('active');
    $('#record-hour').disabled=true;
    notify(activeFileWriter?'Recording directly to file. Click Stop to finish, max 60 minutes.':'Recording master into browser memory. Click Stop to save your mix.');
    const maxMinutes=streamToFile?60:20;
    recordLimitTimer=setTimeout(()=>{
      if(recorder?.state==='recording'){
        $('#record').disabled=true;recorder.stop();
        notify(maxMinutes+' minute recording limit reached. Finalizing audio.');
      }
    },maxMinutes*60*1000);
  }
  $('#record').onclick=action(async()=>{if(!recordingFilePicking)await recordMix();});
  $('#record-hour').onclick=action(async()=>{
    if(recorder||recordingStarting||recordingFilePicking||pendingFileSink||recordingUrl)
      throw new Error('Finish or save the current recording before starting a file session.');
    if(typeof window.showSaveFilePicker!=='function')
      throw new Error('Direct-to-file recording needs File System Access API in a secure desktop browser, such as Chrome or Edge.');
    // Select the actual encoder before the picker creates a file, and reuse it for the recorder.
    const mime=recordingMime(),container=mime.split(';',1)[0],extension=container==='audio/ogg'?'ogg':'webm';
    recordingFilePicking=true;$('#record').disabled=true;$('#record-hour').disabled=true;
    try{
      const handle=await window.showSaveFilePicker({
        suggestedName:'vector-master-60min-'+new Date().toISOString().slice(0,10)+'.'+extension,
        types:[{description:(extension==='ogg'?'OGG':'WebM')+' recording',accept:{[container]:['.'+extension]}}]
      });
      pendingFileSink=await handle.createWritable();
      await recordMix(mime);
      if(!recorder)throw new Error('Recording could not start. The output file was not accepted.');
    }finally{
      if(!recorder){
        try{await pendingFileSink?.abort();}catch{}
        if(activeFileWriter){await activeFileWriter.abort();activeFileWriter=null;}
        pendingFileSink=null;
        $('#record').disabled=false;$('#record-hour').disabled=false;
      }
      recordingFilePicking=false;
    }
  });
  $('#close-recording').onclick=()=>{$('#recording-preview').pause();$('#recording-dialog').close();};
  $('#recording-dialog').addEventListener('close',()=>{$('#recording-preview').pause();$('#recording-discard-confirmation').hidden=true;});
  $('#recording-discard').onclick=()=>{if(recordingUrl){$('#recording-discard-confirmation').hidden=false;$('#recording-discard-cancel').focus();}};
  $('#recording-discard-cancel').onclick=()=>{$('#recording-discard-confirmation').hidden=true;$('#recording-discard').focus();};
  $('#recording-discard-confirm').onclick=()=>{if(!recordingUrl)return;$('#recording-preview').pause();$('#recording-preview').removeAttribute('src');$('#recording-download').removeAttribute('href');URL.revokeObjectURL(recordingUrl);recordingUrl=null;$('#recording-dialog').close();notify('In-app recording discarded. Any downloaded file is unchanged.');};
  return {
    tick(){if(recorder?.state==='recording')$('#record-label').textContent=`Stop · ${time((performance.now()-recordStarted)/1000)}`;},
    // A take in progress blocks restoring sessions and backups.
    isRecording:()=>!!(recorder||recordingStarting||recordingFilePicking),
    hasUnsaved:()=>!!(recorder||recordingStarting||recordingFilePicking||recordingUrl)
  };
}
