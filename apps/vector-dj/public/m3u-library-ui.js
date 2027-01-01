import {parseM3U,matchM3U,validateM3UPlaylistName,M3U_MAX_BYTES} from './m3u-library.js';
// A filename match does not describe the selected track's actual source.
// Capture only matched identities, including the immutable File/Blob reference;
// size/name/time alone cannot distinguish two different local audio files.
function matchedIdentities(result,tracks){
  const ids=new Set(result.trackIds),selected=new Map();
  for(const track of tracks){
    if(!ids.has(track?.id))continue;
    if(selected.has(track.id))return null; // Duplicate IDs cannot resolve a unique source.
    const path=track.location??null,blob=track.blob??null;
    selected.set(track.id,[track.id,path,typeof path==='string'?path.normalize('NFC'):path,
      track.filename??null,track.fileName??null,track.title??null,track.artist??null,
      track.seed??null,blob,blob?.name??null,blob?.size??null,blob?.type??null,blob?.lastModified??null]);
  }
  if(selected.size!==ids.size)return null;
  return [...ids].map(id=>selected.get(id));
}
function sameIdentities(previous,current){
  return previous!==null&&current!==null&&previous.length===current.length&&
    previous.every((fields,i)=>fields.every((field,j)=>Object.is(field,current[i][j])));
}
export function mountM3ULibrary({document:doc=document,getTracks,importPlaylist,onError=()=>{}}){
  if(typeof getTracks!=='function'||typeof importPlaylist!=='function')
    throw Error('M3U transfer needs a local collection and a crate importer');
  const anchor=doc.querySelector('.library');
  if(!anchor)throw Error('M3U transfer requires the library');
  const panel=doc.createElement('details');
  panel.className='vector-m3u-transfer';
  panel.innerHTML='<summary>IMPORT M3U HISTORY / STANDARD PLAYLIST</summary>'+
    '<p>Read-only migration from a Serato-exported History M3U or other local M3U/M3U8. No _Serato_ database, .crate, Serato tags or DRM are read. Import matches only songs already in this local browser library. Missing and ambiguous matches are skipped.</p>'+
    '<label>LOCAL M3U FILE<input class="m3u-file" type="file" accept=".m3u,.m3u8,audio/x-mpegurl,application/vnd.apple.mpegurl"></label>'+
    '<label>NEW VECTOR CRATE NAME<input class="m3u-name" maxlength="52" value="Imported DJ History"></label>'+
    '<button class="m3u-preview" type="button">PREVIEW MATCHES</button>'+
    '<button class="m3u-commit" type="button" disabled>CREATE CRATE FROM MATCHED TRACKS</button>'+
    '<output class="m3u-status" role="status" aria-live="polite">Select an exported local playlist; no library changes until confirmation.</output>'+
    '<ol class="m3u-preview-list"></ol>';
  anchor.before(panel);
  const $=s=>panel.querySelector(s);let preview=null,previewEntries=null,previewSignature=null,previewIdentities=null,busy=false,reading=false,generation=0;
  function status(message){$('.m3u-status').textContent=String(message);}
  function clearPreview(){
    preview=null;previewEntries=null;previewSignature=null;previewIdentities=null;$('.m3u-preview-list').replaceChildren();
  }
  function render(){
    $('.m3u-preview').disabled=busy||reading;
    $('.m3u-commit').disabled=busy||reading||!preview?.trackIds.length;
  }
  const safe=fn=>(...args)=>Promise.resolve().then(()=>fn(...args)).catch(error=>{
    status(error.message||String(error));onError(error);
  });
  async function inspect(text,token=generation){
    if(busy||token!==generation)return null;
    busy=true;clearPreview();render();
    try{
      const entries=Object.freeze(parseM3U(text).map(entry=>Object.freeze(entry))),tracks=getTracks(),result=matchM3U(entries,tracks);
      const identities=matchedIdentities(result,tracks);
      if(identities===null)throw Error('Local library has duplicate or missing matched track identity');
      // Ignore results when a different input was selected during file read.
      if(token!==generation)return null;
      preview=result;previewEntries=entries;previewSignature=JSON.stringify(result);previewIdentities=identities;
      const list=$('.m3u-preview-list');list.replaceChildren();
      for(const match of result.matched.slice(0,15)){
        const item=doc.createElement('li');item.textContent=match.title+' · '+match.method;
        list.append(item);
      }
      status('Entries '+result.entryCount+', exact matches '+result.matched.length+
        ', missing '+result.unmatched.length+', ambiguous '+result.ambiguous.length+
        '. No songs imported or modified yet.');
      return result;
    }finally{busy=false;render();}
  }
  $('.m3u-file').onchange=()=>{
    generation++;reading=false;clearPreview();
    status('Playlist selection changed. Preview the current file before importing.');render();
  };
  $('.m3u-preview').onclick=safe(async()=>{
    if(busy||reading)return;
    clearPreview();render();
    const file=$('.m3u-file').files?.[0];
    if(!file)throw Error('Choose a local .m3u or .m3u8 file');
    if(file.size>M3U_MAX_BYTES)throw Error('M3U file exceeds 1 MiB');
    // file.text() can resolve after the user has selected a new file.
    // A monotonic generation and identity check prevents importing stale A.
    const token=++generation;
    reading=true;status('Reading playlist…');render();
    try{
      const text=await file.text();
      if(token!==generation||file!==$('.m3u-file').files?.[0])return;
      await inspect(text,token);
    }catch(error){
      if(token===generation)throw error;
    }finally{
      if(token===generation){reading=false;render();}
    }
  });
  async function commit(){
    if(busy||reading||!preview?.trackIds.length)return false;
    const token=generation;
    busy=true;render();
    try{
      const name=validateM3UPlaylistName($('.m3u-name').value);
      // If the local library changed since preview, regenerate matches before
      // applying. Never create a misleading crate with stale track IDs.
      const tracks=getTracks(),approved=matchM3U(previewEntries,tracks);
      if(JSON.stringify(approved)!==previewSignature||!sameIdentities(previewIdentities,matchedIdentities(approved,tracks))){
        clearPreview();
        throw Error('Local library changed since preview; preview M3U again');
      }
      await importPlaylist({name,trackIds:approved.trackIds.slice()});
      const message='Created VECTOR crate "'+name+'" with '+approved.trackIds.length+
        ' matched entries. Original M3U and audio were not modified.';
      if(token===generation){status(message);clearPreview();}
      else if(panel.isConnected)status(message+' Playlist selection changed; preview the current file before importing.');
      return true;
    }finally{busy=false;render();}
  }
  $('.m3u-commit').onclick=safe(commit);
  render();
  return {element:panel,inspect,commit,getPreview:()=>preview,
    destroy:()=>{generation++;clearPreview();panel.remove();}};
}
