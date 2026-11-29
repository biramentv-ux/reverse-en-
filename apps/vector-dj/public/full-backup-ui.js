import {createFullBackup,restoreFullBackup} from './full-backup.js';
import {withCrateLock} from './crate-store.js';

// The full archive is intentionally opt-in. It does not silently merge
// playlists into an existing collection, or discard another tab's edits.
export function mountFullBackup({getDatabase,getStorage,isBusy=()=>false,
  setBusy=()=>{},canRestore=()=>true,onRestored=()=>{},notify=()=>{}}){
  const panel=document.querySelector('#full-backup-tools');
  if(!panel)return null;
  const $=selector=>panel.querySelector(selector);
  const exportButton=$('#export-full-library'),
    importInput=$('#import-full-library'),
    status=$('#full-backup-status');
  if(!exportButton||!importInput||!status)throw Error('Incomplete full library backup controls');
  const report=message=>{status.textContent=message;notify(message);};
  let working=false,url=null;
  const run=async(task)=>{
    if(working||isBusy())throw Error('Wait for current library operation to finish.');
    working=true;setBusy(true);exportButton.disabled=true;importInput.disabled=true;
    try {return await task();}
    finally {working=false;setBusy(false);exportButton.disabled=false;importInput.disabled=false;}
  };
  exportButton.addEventListener('click',async()=>{
    try{
      await run(async()=>{
        const db=getDatabase();
        if(!db)throw Error('IndexedDB unavailable: cannot export a complete library.');
        report('Preparing complete backup and checking audio SHA-256…');
        const {file,trackCount,audioBytes}=await withCrateLock(()=>createFullBackup(db,getStorage()));
        const filename='vector-library-'+new Date().toISOString().slice(0,10)+'.vectorbackup';
        if(typeof window.showSaveFilePicker==='function'){
          const handle=await window.showSaveFilePicker({
            suggestedName:filename,
            types:[{description:'VECTOR complete backup',accept:{'application/octet-stream':['.vectorbackup']}}]
          });
          const writable=await handle.createWritable();
          try{
            for await(const chunk of file.stream())await writable.write(chunk);
            await writable.close();
          }catch(error){await writable.abort().catch(()=>{});throw error;}
        }else{
          if(url)URL.revokeObjectURL(url);
          url=URL.createObjectURL(file);
          const anchor=document.createElement('a');
          anchor.href=url;anchor.download=filename;anchor.style.display='none';
          document.body.append(anchor);anchor.click();anchor.remove();
        }
        report('Backup ready: '+trackCount+' saved tracks, '+(audioBytes/1048576).toFixed(1)+
          ' MiB of original audio, playlists, MIDI, sampler, Scratch Banks, Cue Edits and session settings. Verify the downloaded file.');
      });
    }catch(error){report(error?.name==='AbortError'?'Backup cancelled.':'Backup failed: '+error.message);}
  });
  importInput.addEventListener('change',async event=>{
    const file=event.target.files?.[0];
    if(!file)return;
    try{
      await run(async()=>{
        if(!canRestore())throw Error('Unload all decks before restoring a library.');
        const db=getDatabase();
        if(!db)throw Error('IndexedDB unavailable. Restore was not started.');
        if(!window.confirm('Restore only into an EMPTY browser library. Existing tracks and saved settings are NEVER overwritten. All audio and metadata SHA-256 must validate. Continue?'))
          return;
        report('Verifying archive, audio hashes and empty library…');
        const result=await withCrateLock(()=>restoreFullBackup(db,getStorage(),file));
        report('Restored '+result.trackCount+' tracks and '+(result.audioBytes/1048576).toFixed(1)+
          ' MiB of audio. Reloading library.');
        await onRestored(result);
      });
    }catch(error){report('Restore refused: '+error.message);}
    finally{event.target.value='';}
  });
  window.addEventListener('pagehide',()=>{if(url)URL.revokeObjectURL(url);});
  return {exportButton,importInput,status};
}
