// Read-only, standards-based M3U/M3U8 playlist migration.
// Serato DJ Pro exports session History to M3U, but its private _Serato_
// DatabaseV2 / .crate / .subcrate formats are deliberately not parsed.
export const M3U_MAX_BYTES=1024*1024;
export const M3U_MAX_ENTRIES=5000;
function clean(value){
  return String(value||'').normalize('NFC').trim().toLocaleLowerCase('en-US');
}
export function trackFileBase(path){
  if(typeof path!=='string'||path.length>4096)return '';
  let input=path.trim();
  if(/^https?:\/\//i.test(input)||/^ftp:\/\//i.test(input))return '';
  if(/^file:\/\//i.test(input)){
    try{input=decodeURIComponent(new URL(input).pathname);}catch{return '';}
  }
  const result=input.split(/[\\/]/).filter(Boolean).at(-1)||'';
  // A local filesystem name may literally contain # or ?. For file: URLs,
  // URL.pathname strips real fragments BEFORE percent-decoding, so encoded
  // hashes remain part of the filename. Never truncate a decoded basename.
  return clean(result);
}
export function parseM3U(text){
  if(typeof text!=='string'||new TextEncoder().encode(text).length>M3U_MAX_BYTES)
    throw Error('M3U playlist exceeds the 1 MiB safety limit');
  const lines=text.replace(/^\uFEFF/,'').split(/\r\n|\n|\r/);
  const entries=[];let display=null;
  for(const raw of lines){
    const line=raw.trim();
    if(!line)continue;
    if(line.startsWith('#')){
      if(/^#EXTINF:/i.test(line)){
        const comma=line.indexOf(',');
        display=comma>=0?line.slice(comma+1).trim().slice(0,200):null;
      }
      continue;
    }
    if(/[\u0000-\u001f\u007f]/.test(line)||line.length>4096)
      throw Error('M3U contains an invalid path');
    if(/^https?:\/\//i.test(line)||/^ftp:\/\//i.test(line))
      throw Error('M3U network URLs are not supported; only local song references are accepted');
    if(!trackFileBase(line))throw Error('M3U contains a missing or invalid filename');
    entries.push({path:line,file:trackFileBase(line),display});
    display=null;
    if(entries.length>M3U_MAX_ENTRIES)
      throw Error('M3U has more than 5000 entries');
  }
  if(!entries.length)throw Error('No local playlist entries in M3U');
  return entries;
}
export function matchM3U(entries,tracks){
  if(!Array.isArray(entries)||!Array.isArray(tracks))throw TypeError('Invalid playlist or local tracks');
  const matched=[],unmatched=[],ambiguous=[];
  for(const entry of entries){
    const byFile=tracks.filter(t=>{
      const candidates=[t?.location,t?.filename,t?.fileName,t?.blob?.name];
      return candidates.some(s=>s&&trackFileBase(s)===entry.file);
    });
    let selected=byFile;
    let method='local-filename';
    if(!byFile.length&&entry.display){
      const title=entry.display.split(/\s+-\s+/);
      if(title.length>=2){
        const artist=clean(title.shift()),song=clean(title.join(' - '));
        selected=tracks.filter(t=>clean(t.artist)===artist&&clean(t.title)===song);
        method='exact-artist-title';
      }
    }
    if(selected.length===1)matched.push({trackId:selected[0].id,
      title:selected[0].title,file:entry.file,method});
    else if(selected.length>1)ambiguous.push(entry);
    else unmatched.push(entry);
  }
  return {matched,unmatched,ambiguous,entryCount:entries.length,
    // Preserve original order and duplicate occurrences, never guess the file.
    trackIds:matched.map(item=>item.trackId)};
}
export function validateM3UPlaylistName(value){
  if(typeof value!=='string')throw TypeError('Invalid playlist name');
  const result=value.trim().replace(/[\u0000-\u001f\u007f]/g,' ');
  if(!result||result.length>52)throw Error('M3U crate name must be 1–52 characters');
  return result;
}

const oneLine=value=>String(value??'').replace(/[\u0000-\u001f\u007f]+/g,' ').trim();
// A browser never learns where a file lives on disk: use the imported library path when there is one, else the file name.
function playlistPath(track){
  try{const uri=new URL(track.location);if(uri.protocol==='file:')return oneLine(decodeURIComponent(uri.pathname).replace(/^\/([A-Za-z]:)/,'$1'));}catch{}
  return oneLine(track.blob?.name||`${track.artist||'Unknown'} - ${track.title}`);
}
export function playlistM3U8(tracks){
  return '#EXTM3U\n'+tracks.map(t=>`#EXTINF:${Math.round(t.duration||0)},${oneLine(t.artist)} - ${oneLine(t.title)}\n${playlistPath(t).replace(/^#/,'./#')}\n`).join('');
}
export function playlistText(tracks){
  return tracks.map((t,i)=>`${i+1}. ${oneLine(t.artist)} - ${oneLine(t.title)}${t.bpm?` [${t.bpm} BPM]`:''}\n`).join('');
}
