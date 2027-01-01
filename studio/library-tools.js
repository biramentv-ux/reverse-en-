// Library maintenance: folder and drag-and-drop import, batch analysis and column sorting.
export const AUDIO_NAME=/\.(mp3|wav|ogg|flac|m4a|aac|aiff?|webm)$/i;
export const audioFiles=files=>files.filter(file=>AUDIO_NAME.test(file.name)||/^audio\//.test(file.type||''));

// Walks dropped folders; readEntries returns results in batches until it is empty.
export async function droppedFiles(transfer){
  const entries=Array.from(transfer.items||[],item=>item.webkitGetAsEntry?.()).filter(Boolean);
  if(!entries.length)return audioFiles(Array.from(transfer.files||[]));
  const out=[];
  const walk=async entry=>{
    if(entry.isFile){out.push(await new Promise((resolve,reject)=>entry.file(resolve,reject)));return;}
    const reader=entry.createReader();
    for(;;){
      const batch=await new Promise((resolve,reject)=>reader.readEntries(resolve,reject));
      if(!batch.length)break;
      for(const child of batch)await walk(child);
    }
  };
  for(const entry of entries)await walk(entry);
  return audioFiles(out);
}

export const SORT_COLUMNS=Object.freeze({
  title:t=>t.title||'',genre:t=>t.genre||t.rekordbox?.attributes?.Genre||'',
  album:t=>t.album||t.rekordbox?.attributes?.Album||'',rating:t=>Number(t.rating)||0,
  bpm:t=>Number(t.bpm)||0,time:t=>Number(t.duration)||0
});
// sort is "column" for ascending and "-column" for descending.
export function sortTracks(list,sort){
  const down=sort.startsWith('-'),value=SORT_COLUMNS[down?sort.slice(1):sort];
  if(!value)return list;
  return list.sort((a,b)=>{
    const x=value(a),y=value(b),order=typeof x==='number'?x-y:x.localeCompare(y);
    return down?-order:order;
  });
}
export const nextSort=(sort,column)=>sort===column?'-'+column:sort==='-'+column?'default':column;

export function mountLibraryImport({document:doc,onFiles,onError}){
  const window=doc.defaultView,actions=doc.querySelector('.library-actions');
  const input=doc.createElement('input');input.type='file';input.hidden=true;input.multiple=true;input.id='folder-input';
  input.setAttribute('webkitdirectory','');
  const button=doc.createElement('button');button.type='button';button.id='import-folder';button.className='quiet';button.textContent='＋ Folder';
  button.onclick=()=>input.click();
  input.onchange=async()=>{const files=audioFiles([...input.files]);input.value='';try{await onFiles(files);}catch(error){onError(error);}};
  actions.append(button,input);
  const carriesFiles=event=>Array.from(event.dataTransfer?.types||[]).includes('Files');
  window.addEventListener('dragover',event=>{if(carriesFiles(event))event.preventDefault();});
  window.addEventListener('drop',async event=>{
    if(!carriesFiles(event))return;
    event.preventDefault();
    try{const files=await droppedFiles(event.dataTransfer);if(files.length)await onFiles(files);}catch(error){onError(error);}
  });
}

// Fills missing or estimated BPM and missing keys; locked grids are never touched.
export function mountBatchAnalysis({document:doc,getTracks,decode,estimateBpm,estimateKey,hasKey,capture=()=>null,save,onDone,onError}){
  const actions=doc.querySelector('.library-actions');
  const button=doc.createElement('button');button.type='button';button.id='analyze-library';button.className='quiet';button.textContent='ANALYZE LIST';
  button.title='Analyzes BPM and key for the tracks currently listed. Estimates: verify before relying on them.';
  let running=false,stop=false;
  button.onclick=async()=>{
    if(running){stop=true;return;}
    const queue=getTracks().filter(t=>!t.seed&&t.blob&&(!hasKey(t)||!t.gridLock&&(!t.bpm||t.estimated&&!t.analyzed)));
    running=true;stop=false;let done=0,failed=0;
    try{
      for(const track of queue){
        if(stop)break;
        button.textContent=`STOP · ${done+failed+1}/${queue.length}`;
        try{
          const snapshot=capture(track);
          const buffer=await decode(track),changes={analyzed:true};
          if(!track.gridLock&&(!track.bpm||track.estimated)){const bpm=await estimateBpm(buffer);if(bpm){changes.bpm=bpm;changes.estimated=true;}}
          if(!hasKey(track)){const key=await estimateKey(buffer);if(key)changes.musicalKey=key.key;}
          await save(track,changes,snapshot);done++;
        }catch(error){failed++;console.warn('Analysis skipped',track.title,error.message);}
      }
      onDone(`Analyzed ${done} track${done===1?'':'s'}${failed?` · ${failed} failed`:''}${stop?' · stopped':''}.`);
    }catch(error){onError(error);}
    finally{running=false;button.textContent='ANALYZE LIST';}
  };
  actions.append(button);
}
