// Open-format portable music export. NOT AlphaTheta/Pioneer Device Library, OneLibrary,
// PRO DJ LINK or authorized CloudDirectPlay. Copies ONLY user-owned local File/Blob data.
export const PORTABLE_LIMITS=Object.freeze({tracks:200,fileBytes:256*1024*1024,totalBytes:1024*1024*1024});
const cleanText=(value,limit=120)=>String(value??'').normalize('NFC')
  .replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,limit);
export function portableFileName(name,index){
  if(!Number.isInteger(index)||index<1||index>PORTABLE_LIMITS.tracks)throw Error('Invalid export index.');
  const original=String(name||'audio.bin').split(/[\\/]/).at(-1)||'audio.bin';
  const ext=/\.([a-z0-9]{2,5})$/i.exec(original)?.[1]?.toLowerCase()||'bin';
  const base=original.replace(/\.[a-z0-9]{2,5}$/i,'')
    .normalize('NFC').replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g,'-')
    .replace(/^\.+/,'').trim().replace(/[. ]+$/,'').slice(0,70)||'track';
  return String(index).padStart(3,'0')+'-'+base+'.'+ext;
}
export function planPortableExport(tracks,playlist=null){
  if(!Array.isArray(tracks)||tracks.length>5003)throw Error('Invalid source collection.');
  if(playlist!==null&&(!Array.isArray(playlist.trackIds)||playlist.trackIds.length>5000))
    throw Error('Invalid selected playlist.');
  const byId=new Map(tracks.map(t=>[String(t?.id??''),t])),requested=playlist?
    playlist.trackIds.map(String):tracks.map(t=>String(t?.id??''));
  const seen=new Set(),entries=[],omitted=[];let totalBytes=0;
  for(const id of requested){
    if(!id||seen.has(id))continue;
    seen.add(id);
    const track=byId.get(id),blob=track?.blob;
    if(!track||!(blob instanceof Blob)||!Number.isFinite(blob.size)||
       blob.size<1||blob.size>PORTABLE_LIMITS.fileBytes){
      omitted.push({id,reason:track?'No supported local audio file':'Track missing from collection'});
      continue;
    }
    if(entries.length>=PORTABLE_LIMITS.tracks)throw Error('Export up to 200 tracks per package.');
    totalBytes+=blob.size;
    if(totalBytes>PORTABLE_LIMITS.totalBytes)throw Error('Portable package exceeds 1 GiB.');
    const filename=portableFileName(blob.name||track.filename||track.title||'track.bin',entries.length+1);
    const duration=Number(track.duration),bpm=Number(track.bpm);
    entries.push({
      id,blob,filename,relativePath:'MUSIC/'+filename,
      title:cleanText(track.title),artist:cleanText(track.artist),
      duration:Number.isFinite(duration)&&duration>=0?Math.floor(duration):0,
      bpm:Number.isFinite(bpm)&&bpm>=40&&bpm<=300?bpm:null,
      key:cleanText(track.musicalKey||track.rekordbox?.attributes?.Tonality,32),
      cues:Array.isArray(track.cues)?track.cues.slice(0,16)
        .map(x=>Number.isFinite(x)&&x>=0?x:null):[]
    });
  }
  if(!entries.length)throw Error('Select songs with user-imported local audio files. Demo/streamed tracks cannot be exported.');
  const playlistName=cleanText(playlist?.name||'ORBIT Collection',80)||'ORBIT Collection';
  const m3u='#EXTM3U\n'+entries.map(e=>
    '#EXTINF:'+e.duration+','+(e.artist?e.artist+' - ':'')+(e.title||e.filename)+'\n'+e.relativePath).join('\n')+'\n';
  const manifest=JSON.stringify({format:'orbit-portable',version:1,
    warning:'Open-format music backup ONLY. Not an AlphaTheta/Pioneer USB Device Library, OneLibrary or CDJ-ready export.',
    playlist:playlistName,tracks:entries.map(({id,filename,relativePath,title,artist,duration,bpm,key,cues})=>
      ({id,filename,relativePath,title,artist,duration,bpm,key,cues}))},null,2);
  return {entries,omitted,totalBytes,playlistName,m3u,manifest};
}
const isMissing=e=>e?.name==='NotFoundError';
async function writeNewFile(dir,name,blob){
  // Existing files are never opened for writing. A caller-created unique subfolder
  // prevents overwriting files in the user's chosen directory.
  let alreadyExists=false;
  try{await dir.getFileHandle(name,{create:false});alreadyExists=true;}
  catch(e){if(!isMissing(e))throw e;}
  if(alreadyExists)throw Error('Export destination already contains '+name);
  const handle=await dir.getFileHandle(name,{create:true});
  const writable=await handle.createWritable();
  try{await writable.write(blob);await writable.close();}
  catch(e){try{await writable.abort?.();}catch{}throw e;}
}
export async function writePortableDirectory(directory,plan,{folderName,onProgress=()=>{}}={}){
  if(!directory||typeof directory.getDirectoryHandle!=='function')throw Error('Choose an export directory.');
  if(!plan?.entries?.length||!plan.m3u||!plan.manifest)throw Error('Invalid portable export plan.');
  if(!/^ORBIT_SET_[a-zA-Z0-9_-]{8,40}$/.test(folderName||''))
    throw Error('Choose a uniquely named ORBIT export folder.');
  // This is an explicit user-selected folder; do NOT modify other directories.
  let exists=false;
  try{await directory.getDirectoryHandle(folderName,{create:false});exists=true;}
  catch(e){if(!isMissing(e))throw e;}
  if(exists)throw Error('Export folder already exists. Choose a new unique name.');
  const target=await directory.getDirectoryHandle(folderName,{create:true});
  const music=await target.getDirectoryHandle('MUSIC',{create:true});
  for(let i=0;i<plan.entries.length;i++){
    const entry=plan.entries[i];
    if(!(entry.blob instanceof Blob))throw Error('Export plan contains missing local media.');
    await writeNewFile(music,entry.filename,entry.blob);
    onProgress(i+1,plan.entries.length);
  }
  await writeNewFile(target,'playlist.m3u8',new Blob([plan.m3u],{type:'audio/x-mpegurl'}));
  await writeNewFile(target,'ORBIT_metadata.json',new Blob([plan.manifest],{type:'application/json'}));
  return {folderName,copied:plan.entries.length,totalBytes:plan.totalBytes,omitted:plan.omitted.length};
}
