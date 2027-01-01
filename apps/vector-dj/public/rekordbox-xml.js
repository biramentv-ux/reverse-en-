// Independently implemented from the public Pioneer XML playlist specification.
import {sourceHotLoops} from './hot-loops.js';
export const XML_LIMIT = 10 * 1024 * 1024;
const children = (node, name) => Array.from(node.childNodes || []).filter(n => n.nodeType === 1 && (!name || n.nodeName === name));
const attr = (node, name, fallback = '') => node.hasAttribute(name) ? node.getAttribute(name) : fallback;
const attributes = node => Object.fromEntries(Array.from(node.attributes || []).map(a => [a.name, a.value]));
const numeric = (node, key, fallback = 0) => {
  const value = attr(node, key);
  if (!value.trim()) return fallback;
  const n = Number(value.replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) throw new Error(`Invalid ${key}: ${value}`);
  return n;
};
export function parseRekordboxXml(text, Parser = globalThis.DOMParser) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > XML_LIMIT) throw new Error('XML must be under 10 MB.');
  if (/<!\s*(DOCTYPE|ENTITY)\b/i.test(text)) throw new Error('DTD and entity declarations are not supported.');
  const doc = new Parser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length || doc.documentElement?.nodeName !== 'DJ_PLAYLISTS') throw new Error('Select a valid Rekordbox DJ_PLAYLISTS XML export.');
  const collection = children(doc.documentElement, 'COLLECTION');
  if (collection.length !== 1) throw new Error('XML requires one COLLECTION.');
  const nodes = children(collection[0], 'TRACK');
  if (nodes.length > 5000) throw new Error('This build supports at most 5000 XML tracks.');
  const ids = new Map(), locations = new Map(), warnings = [];
  const tracks = nodes.map((node, index) => {
    const location = attr(node, 'Location'), sourceId = attr(node, 'TrackID');
    let uri;
    try { uri = new URL(location); } catch { throw new Error(`Track ${index + 1}: invalid Location.`); }
    if (uri.protocol !== 'file:' || !uri.pathname || uri.pathname.endsWith('/')) throw new Error(`Track ${index + 1}: expected a file URI.`);
    if ((sourceId && ids.has(sourceId)) || locations.has(location)) throw new Error('Duplicate TrackID or Location in XML.');
    const duration = numeric(node, 'TotalTime'), bpm = numeric(node, 'AverageBpm');
    const tempos = children(node, 'TEMPO').map(attributes), marks = children(node, 'POSITION_MARK').map(attributes);
    const cues = Array(8).fill(null), hotLoops=Array(8).fill(null), managedHotLoops=Array(8).fill(false);
    for (const mark of children(node, 'POSITION_MARK')) {
      const slot = Number(attr(mark, 'Num', '-1')), position = numeric(mark, 'Start');
      if (attr(mark, 'Type') === '0' && Number.isInteger(slot) && slot >= 0 && slot < 8 && (!duration || position <= duration)) cues[slot] = position;
      else if(attr(mark,'Type')!=='4'||slot<0||slot>=8) warnings.push(`Track ${index + 1}: a memory cue, loop or unsupported mark was retained as metadata only.`);
    }
    sourceHotLoops(marks,duration).forEach((loop,slot)=>{if(loop){cues[slot]=loop.start;hotLoops[slot]=loop;managedHotLoops[slot]=true;}});
    if(marks.some(m=>m.Type==='4'&&/^[0-7]$/.test(m.Num)&&!managedHotLoops[Number(m.Num)]))warnings.push(`Track ${index + 1}: a conflicting or invalid hot loop was retained as metadata only.`);
    const cueColors=Array(8).fill('');
    for(const mark of marks){const slot=Number(mark.Num??-1);if(Number.isInteger(slot)&&slot>=0&&slot<8&&cues[slot]!=null)cueColors[slot]=nearestCueColor(mark)||cueColors[slot];}
    let gridAnchor = 0;
    if (tempos.length === 1 && tempos[0].Metro === '4/4' && numeric(children(node, 'TEMPO')[0], 'Bpm') === bpm) gridAnchor = numeric(children(node, 'TEMPO')[0], 'Inizio');
    else if (tempos.length) warnings.push(`Track ${index + 1}: source tempo markers retained; variable 4/4 support is partial, and unsupported grids are not applied.`);
    if (bpm && (bpm < 40 || bpm > 300)) warnings.push(`Track ${index + 1}: BPM outside the engine range; set it manually.`);
    const track = { sourceId, location, title: attr(node, 'Name') || decodeURIComponent(uri.pathname.split('/').pop()), artist: attr(node, 'Artist'), bpm: bpm >= 40 && bpm <= 300 ? bpm : null, duration, cues, hotLoops, managedHotLoops, cueColors, gridAnchor, album:attr(node,'Album'), genre:attr(node,'Genre'), label:attr(node,'Label'), comments:attr(node,'Comments'), year:attr(node,'Year')?numeric(node,'Year'):null, rating:attr(node,'Rating')?Math.min(5,Math.round(numeric(node,'Rating')/51)):null, rekordbox: {attributes: attributes(node), tempos, marks} };
    if (sourceId) ids.set(sourceId, index);
    locations.set(location, index);
    return track;
  });
  const playlists = [];
  function visit(node, path, depth) {
    if (depth > 32) throw new Error('Playlist folders are too deeply nested.');
    const name = attr(node, 'Name', 'Untitled'), type = attr(node, 'Type');
    if (type === '0') { for (const next of children(node, 'NODE')) visit(next, name === 'ROOT' && !path.length ? [] : [...path, name], depth + 1); }
    else if (type === '1') {
      if (playlists.length >= 100) throw new Error('This build supports at most 100 XML playlists.');
      const keyType = attr(node, 'KeyType', '0');
      if (!['0', '1'].includes(keyType)) throw new Error('Unsupported playlist KeyType.');
      const lookup = keyType === '1' ? locations : ids;
      const indexes = children(node, 'TRACK').map(ref => {
        const key = attr(ref, 'Key');
        if (!lookup.has(key)) throw new Error(`Playlist ${name} references a missing track: ${key}`);
        return lookup.get(key);
      });
      playlists.push({name: [...path, name].join(' / '), indexes});
    } else throw new Error('Unknown playlist node type.');
  }
  for (const container of children(doc.documentElement, 'PLAYLISTS')) for (const node of children(container, 'NODE')) visit(node, [], 0);
  return {tracks, playlists, warnings: [...new Set(warnings)]};
}
// Traktor MUSICAL_KEY values: 0–11 major from C, 12–23 minor from C.
const NML_KEYS = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
const nmlKeyValue = text => {
  const match = /^([A-G])([#b]?)(m?)$/.exec(String(text || '').trim()); if (!match) return null;
  const semitone = ({C:0,D:2,E:4,F:5,G:7,A:9,B:11}[match[1]] + (match[2] === '#' ? 1 : match[2] === 'b' ? 11 : 0)) % 12;
  return semitone + (match[3] ? 12 : 0);
};
// Traktor collection.nml, mapped to the same structure as the Rekordbox import.
// rekordbox POSITION_MARK stores hot cue colors as RGB.
const CUE_RGB={red:[255,77,77],orange:[255,159,28],yellow:[255,214,10],green:[61,220,132],aqua:[46,196,230],blue:[77,124,255],purple:[176,124,255],pink:[255,111,181]};
const nearestCueColor=mark=>{
  const rgb=['Red','Green','Blue'].map(key=>mark[key]===undefined||mark[key]===''?NaN:Number(mark[key]));
  if(rgb.some(n=>!Number.isFinite(n)||n<0||n>255))return '';
  const distance=name=>CUE_RGB[name].reduce((sum,n,i)=>sum+(n-rgb[i])**2,0);
  return Object.keys(CUE_RGB).reduce((best,name)=>distance(name)<distance(best)?name:best);
};
export const NML_LIMIT = 50 * 1024 * 1024;
export function parseTraktorNml(text, Parser = globalThis.DOMParser) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > NML_LIMIT) throw new Error('NML must be under 50 MB.');
  if (/<!\s*(DOCTYPE|ENTITY)\b/i.test(text)) throw new Error('DTD and entity declarations are not supported.');
  const doc = new Parser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length || doc.documentElement?.nodeName !== 'NML') throw new Error('Select a valid Traktor collection.nml.');
  const collection = children(doc.documentElement, 'COLLECTION');
  if (collection.length !== 1) throw new Error('NML requires one COLLECTION.');
  const nodes = children(collection[0], 'ENTRY');
  if (nodes.length > 5000) throw new Error('This build supports at most 5000 tracks.');
  const first = (node, name) => children(node, name)[0];
  const read = (node, name, fallback = '') => node ? attr(node, name, fallback) : fallback;
  const keys = new Map(), locations = new Set(), warnings = [], tracks = [];
  nodes.forEach((node, index) => {
    const place = first(node, 'LOCATION'), file = read(place, 'FILE');
    if (!file) { warnings.push(`Track ${index + 1}: no file location; skipped.`); return; }
    const volume = read(place, 'VOLUME'), folders = read(place, 'DIR').split('/:').filter(Boolean);
    const prefix = /^[A-Za-z]:$/.test(volume) ? [volume] : folders[0] === 'Users' || !volume ? [] : ['Volumes', volume];
    const location = 'file://localhost/' + [...prefix, ...folders, file].map((part, i) => i === 0 && /^[A-Za-z]:$/.test(part) ? part : encodeURIComponent(part)).join('/');
    if (locations.has(location)) { warnings.push(`Track ${index + 1}: duplicate file; skipped.`); return; }
    const info = first(node, 'INFO'), tempo = first(node, 'TEMPO');
    const duration = info ? numeric(info, 'PLAYTIME_FLOAT') || numeric(info, 'PLAYTIME') : 0;
    const rawBpm = tempo ? numeric(tempo, 'BPM') : 0, bpm = rawBpm >= 40 && rawBpm <= 300 ? rawBpm : null;
    if (rawBpm && !bpm) warnings.push(`Track ${index + 1}: BPM outside the engine range; set it manually.`);
    const cues = Array(8).fill(null), hotLoops = Array(8).fill(null), managedHotLoops = Array(8).fill(false), marks = [], grids = [];
    let loadCue = null, fadeIn = null, fadeOut = null;
    const keyNode = first(node, 'MUSICAL_KEY'), keyValue = keyNode ? Number(attr(keyNode, 'VALUE', '-1')) : -1;
    const keyName = Number.isInteger(keyValue) && keyValue >= 0 && keyValue < 24 ? NML_KEYS[keyValue % 12] + (keyValue >= 12 ? 'm' : '') : read(info, 'KEY').slice(0, 32);
    for (const cue of children(node, 'CUE_V2')) {
      const type = attr(cue, 'TYPE'), slot = Number(attr(cue, 'HOTCUE', '-1'));
      // Traktor stores milliseconds; a grid marker can sit slightly before zero.
      const start = Math.max(0, Number(attr(cue, 'START', '0')) / 1000), length = Number(attr(cue, 'LEN', '0')) / 1000;
      if (!Number.isFinite(start) || duration && start > duration) continue;
      if (type === '4') grids.push(start);
      if (type === '3') loadCue = start;
      if (type === '1') fadeIn = start;
      if (type === '2') fadeOut = start;
      if (!Number.isInteger(slot) || slot < 0 || slot > 7) { if (!['1','2','3','4'].includes(type)) warnings.push(`Track ${index + 1}: memory cues and loops without a hot cue slot were not imported.`); continue; }
      const loop = type === '5' && length > 0;
      marks.push({Name: attr(cue, 'NAME'), Type: loop ? '4' : '0', Start: String(start), ...(loop ? {End: String(start + length)} : {}), Num: String(slot)});
      cues[slot] = start;
    }
    sourceHotLoops(marks, duration).forEach((loop, slot) => { if (loop) { cues[slot] = loop.start; hotLoops[slot] = loop; managedHotLoops[slot] = true; } });
    if (grids.length > 1) warnings.push(`Track ${index + 1}: several grid markers; only the first anchor was applied.`);
    const gridAnchor = grids.length ? Math.min(...grids) : 0;
    const year = Number(read(info, 'RELEASE_DATE').split('/')[0]) || null;
    keys.set(volume + read(place, 'DIR') + file, tracks.length);
    locations.add(location);
    tracks.push({sourceId: String(index + 1), location, title: attr(node, 'TITLE') || file, artist: attr(node, 'ARTIST'), bpm, duration, cues, hotLoops, managedHotLoops, gridAnchor, loadCue, fadeIn, fadeOut, ...(keyName ? {musicalKey: keyName} : {}),
      album: read(first(node, 'ALBUM'), 'TITLE'), genre: read(info, 'GENRE'), label: read(info, 'LABEL'), comments: read(info, 'COMMENT'), year,
      rating: read(info, 'RANKING') ? Math.min(5, Math.round(numeric(info, 'RANKING') / 51)) : null,
      rekordbox: {attributes: bpm ? {AverageBpm: String(bpm)} : {}, tempos: bpm ? [{Inizio: String(gridAnchor), Bpm: String(bpm), Metro: '4/4', Battito: '1'}] : [], marks}});
  });
  const playlists = [];
  function visit(node, path, depth) {
    if (depth > 32) throw new Error('Playlist folders are too deeply nested.');
    const name = attr(node, 'NAME', 'Untitled'), type = attr(node, 'TYPE');
    if (type === 'FOLDER') { for (const sub of children(node, 'SUBNODES')) for (const next of children(sub, 'NODE')) visit(next, name === '$ROOT' ? [] : [...path, name], depth + 1); }
    else if (type === 'PLAYLIST' && !name.startsWith('_')) {
      if (playlists.length >= 100) { warnings.push('Only the first 100 playlists were imported.'); return; }
      const references = children(node, 'PLAYLIST').flatMap(list => children(list, 'ENTRY')).map(entry => keys.get(read(first(entry, 'PRIMARYKEY'), 'KEY')));
      if (references.includes(undefined)) warnings.push(`Playlist ${name}: entries without a matching track were skipped.`);
      const full = [...path, name].join(' / ');
      if (playlists.some(p => p.name === full)) warnings.push(`Playlist ${full}: duplicate name skipped.`);
      else playlists.push({name: full, indexes: references.filter(i => i !== undefined)});
    }
  }
  for (const container of children(doc.documentElement, 'PLAYLISTS')) for (const node of children(container, 'NODE')) visit(node, [], 0);
  return {tracks, playlists, warnings: [...new Set(warnings)]};
}
// Writes a collection.nml with the fields this app can also import. Traktor identifies files by volume + folders + name.
export function exportTraktorNml(tracks, playlists = []) {
  if (!Array.isArray(tracks) || tracks.length > 5000 || !Array.isArray(playlists) || playlists.length > 100) throw new Error('Export supports 5000 tracks and 100 playlists.');
  const keys = new Map(), ms = seconds => (seconds * 1000).toFixed(6);
  const entries = tracks.map(track => {
    let uri; try { uri = new URL(track.location); } catch { throw new Error('Invalid export file location.'); }
    if (uri.protocol !== 'file:' || uri.pathname.endsWith('/')) throw new Error('Export requires file URIs.');
    const parts = uri.pathname.split('/').filter(Boolean).map(decodeURIComponent), file = parts.pop();
    let volume = '';
    if (/^[A-Za-z]:$/.test(parts[0])) volume = parts.shift();
    else if (parts[0] === 'Volumes' && parts.length > 1) volume = parts.splice(0, 2)[1];
    else volume = 'Macintosh HD';
    const dir = parts.map(part => '/:' + part).join('') + '/:';
    keys.set(track.id, volume + dir + file);
    const cue = (type, slot, start, length = 0, name = '') => element('CUE_V2', {NAME: name, TYPE: String(type), START: ms(start), LEN: ms(length), REPEATS: '-1', HOTCUE: String(slot)});
    let marks = track.bpm ? cue(4, -1, track.gridAnchor || 0, 0, 'AutoGrid') : '';
    if (track.loadCue > 0) marks += cue(3, -1, track.loadCue);
    if (track.fadeIn > 0) marks += cue(1, -1, track.fadeIn);
    if (track.fadeOut > 0) marks += cue(2, -1, track.fadeOut);
    for (let slot = 0; slot < 8; slot++) {
      const position = track.cues?.[slot]; if (position === null || position === undefined) continue;
      const loop = track.hotLoops?.[slot];
      const name = track.cueNames?.[slot] || '';
      marks += loop ? cue(5, slot, loop.start, loop.end - loop.start, name) : cue(0, slot, position, 0, name);
    }
    const info = {PLAYTIME: String(Math.floor(track.duration || 0)), PLAYTIME_FLOAT: (track.duration || 0).toFixed(6), GENRE: track.genre || '', LABEL: track.label || '', COMMENT: track.comments || ''};
    if (track.rating != null) info.RANKING = String(Math.round(track.rating * 51));
    if (track.year) info.RELEASE_DATE = `${track.year}/1/1`;
    const tonality = track.musicalKey ?? track.rekordbox?.attributes?.Tonality, keyValue = nmlKeyValue(tonality);
    if (tonality) info.KEY = String(tonality);
    return element('ENTRY', {TITLE: track.title, ARTIST: track.artist || ''},
      element('LOCATION', {DIR: dir, FILE: file, VOLUME: volume}) + element('ALBUM', {TITLE: track.album || ''}) + element('INFO', info) + (keyValue === null ? '' : element('MUSICAL_KEY', {VALUE: String(keyValue)})) +
      (track.bpm ? element('TEMPO', {BPM: Number(track.bpm).toFixed(6), BPM_QUALITY: '100'}) : '') + marks);
  }).join('');
  const leaf = playlist => {
    const references = playlist.trackIds.filter(id => keys.has(id)).map(id => element('ENTRY', {}, element('PRIMARYKEY', {TYPE: 'TRACK', KEY: keys.get(id)})));
    return element('NODE', {TYPE: 'PLAYLIST', NAME: playlist.name}, element('PLAYLIST', {ENTRIES: String(references.length), TYPE: 'LIST'}, references.join('')));
  };
  const branch = node => [...node.folders].map(([name, child]) => element('NODE', {TYPE: 'FOLDER', NAME: name}, element('SUBNODES', {COUNT: String(child.folders.size + child.items.length)}, branch(child)))).join('') + node.items.map(leaf).join('');
  const tree = playlistTree(playlists), nodes = branch(tree);
  const result = '<?xml version="1.0" encoding="UTF-8" standalone="no" ?>\n' + element('NML', {VERSION: '19'},
    element('HEAD', {COMPANY: 'www.native-instruments.com', PROGRAM: 'Traktor'}) + element('COLLECTION', {ENTRIES: String(tracks.length)}, entries) +
    element('PLAYLISTS', {}, element('NODE', {TYPE: 'FOLDER', NAME: '$ROOT'}, element('SUBNODES', {COUNT: String(tree.folders.size + tree.items.length)}, nodes)))) + '\n';
  if (new TextEncoder().encode(result).length > NML_LIMIT) throw new Error('Export NML exceeds 50 MB.');
  return result;
}
export async function materializeLibrary(parsed) {
  const tracks = await Promise.all(parsed.tracks.map(async t => {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t.location));
    const id = 'rb-' + Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
    const cueNames=(t.cues||[]).map((cue,slot)=>cue==null?'':String((t.rekordbox?.marks||[]).find(m=>Number(m.Num)===slot&&m.Name&&(m.Type==='0'||m.Type==='4'))?.Name||'').slice(0,40));
    return {...t, id, blob: null, favorite: false, estimated: false, ...(cueNames.some(Boolean)?{cueNames}:{})};
  }));
  return {tracks, playlists: parsed.playlists.map(p => ({name: p.name, trackIds: p.indexes.map(i => tracks[i].id)})), warnings: parsed.warnings};
}

const xmlEscape = value => String(value).replace(/[&<>"'\t\r\n]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;','\t':'&#9;','\r':'&#13;','\n':'&#10;'}[c]));
function element(name, attributes, content = null) {
  for(const value of Object.values(attributes))if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(String(value)))throw new Error('Metadata contains characters not allowed in XML.');
  const text=Object.entries(attributes).map(([key,value])=>{
    if(!/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(key))throw new Error('Invalid XML attribute name.');
    return ` ${key}="${xmlEscape(value)}"`;
  }).join('');
  return content===null?`<${name}${text}/>`:`<${name}${text}>${content}</${name}>`;
}
export function exportRekordboxXml(tracks, playlists = []) {
  if(!Array.isArray(tracks)||tracks.length>5000||!Array.isArray(playlists)||playlists.length>100)throw new Error('Export supports 5000 tracks and 100 playlists.');
  const ids=new Map(),locations=new Set();
  const collection=tracks.map((track,index)=>{
    if(!track.id||ids.has(track.id)||!track.location||locations.has(track.location))throw new Error('Export requires unique track IDs and file locations.');
    let location;try{location=new URL(track.location);}catch{throw new Error('Invalid export file location.');}
    if(location.protocol!=='file:'||location.pathname.endsWith('/'))throw new Error('Export requires file URIs.');
    if(!Number.isFinite(track.duration)||track.duration<0||track.bpm!==null&&(!Number.isFinite(track.bpm)||track.bpm<0))throw new Error('Invalid export duration or BPM.');
    if(track.cues?.slice(8).some(point=>point!=null)||track.hotLoops?.slice(8).some(loop=>loop!=null))throw new Error(`Track ${track.title||index+1} has hot cues 9–16. XML export of these slots is not verified; no file was exported.`);
    ids.set(track.id,String(index+1));locations.add(track.location);
    const attrs={...track.rekordbox?.attributes,TrackID:String(index+1),Name:track.title,Artist:track.artist||'',Location:track.location,TotalTime:String(Math.floor(track.duration)),AverageBpm:String(track.bpm||0),Album:track.album??track.rekordbox?.attributes?.Album??'',Genre:track.genre??track.rekordbox?.attributes?.Genre??'',Label:track.label??track.rekordbox?.attributes?.Label??'',Comments:track.comments??track.rekordbox?.attributes?.Comments??'',Year:String(track.year??track.rekordbox?.attributes?.Year??''),Rating:String(track.rating!=null?Math.round(track.rating*51):track.rekordbox?.attributes?.Rating??'')};
    if(Number.isInteger(track.playCount))attrs.PlayCount=String(track.playCount);
    if(/^\d{4}-\d{2}-\d{2}$/.test(track.addedAt||''))attrs.DateAdded=track.addedAt;
    if(typeof track.musicalKey==='string'){if(track.musicalKey.length>32||/[\x00-\x1f\x7f]/.test(track.musicalKey))throw new Error('Invalid musical key.');attrs.Tonality=track.musicalKey;}
    const sourceTempos=track.flexGrid?.length?track.flexGrid:track.rekordbox?.tempos||[];
    const tempos=sourceTempos.map(t=>({...t}));
    if(track.flexGrid?.length) {
      // Manual tempo markers are exported as they are.
    } else if(track.gridOverride) {
      if(!Number.isFinite(track.bpm)||track.bpm<=0||!Number.isFinite(track.gridAnchor)||track.gridAnchor<0||track.gridAnchor>track.duration)throw new Error('An edited beatgrid needs a valid BPM and anchor for export.');
      const beat=track.gridBeat??1;if(!Number.isInteger(beat)||beat<1||beat>4)throw new Error('An edited beatgrid needs a valid beat number.');
      tempos.splice(0,tempos.length,{Inizio:String(track.gridAnchor),Bpm:String(track.bpm),Metro:'4/4',Battito:String(beat)});
    } else if(tempos.length===1&&tempos[0].Metro==='4/4') {
      const originalBpm=Number(String(tempos[0].Bpm||'0').replace(',','.'));
      // Dynamic or unapplied grids retain their original source values.
      if(originalBpm===Number(track.rekordbox?.attributes?.AverageBpm?.replace(',','.')))Object.assign(tempos[0],{Bpm:String(track.bpm||originalBpm),Inizio:String(track.gridAnchor||0)});
    } else if(!tempos.length&&track.bpm)tempos.push({Inizio:String(track.gridAnchor||0),Bpm:String(track.bpm),Metro:'4/4',Battito:'1'});
    const sourceMarks=track.rekordbox?.marks||[];
    const marks=sourceMarks.filter(mark=>!(mark.Type==='0'&&Number.isInteger(Number(mark.Num))&&Number(mark.Num)>=0&&Number(mark.Num)<8)&&!(mark.Type==='4'&&/^[0-7]$/.test(mark.Num)&&track.managedHotLoops?.[Number(mark.Num)]===true)).map(mark=>({...mark}));
    for(let slot=0;slot<8;slot++){
      const position=track.cues?.[slot];if(position===null||position===undefined)continue;
      if(!Number.isFinite(position)||position<0||position>track.duration)throw new Error('A hot cue is outside the track.');
      const loop=track.hotLoops?.[slot];
      if(marks.some(mark=>mark.Type==='4'&&String(mark.Num)===String(slot)))throw new Error(`Hot cue ${slot+1} conflicts with a retained XML loop; resolve the source metadata before export.`);
      if(loop&&(!Number.isFinite(loop.start)||!Number.isFinite(loop.end)||loop.start!==position||loop.start<0||loop.end<=loop.start||loop.end>track.duration))throw new Error('A hot loop is outside the track.');
      const source=sourceMarks.find(mark=>mark.Type===(loop?'4':'0')&&Number(mark.Num)===slot);
      const mark={...source,Name:track.cueNames?.[slot]??source?.Name??'',Type:loop?'4':'0',Start:String(position),...(loop?{End:String(loop.end)}:{}),Num:String(slot)};
      // Keep the exact source RGB unless the color was changed here.
      const color=track.cueColors?.[slot];
      if(CUE_RGB[color]&&nearestCueColor(mark)!==color)[mark.Red,mark.Green,mark.Blue]=CUE_RGB[color].map(String);
      marks.push(mark);
    }
    return element('TRACK',attrs,tempos.map(t=>element('TEMPO',t)).join('')+marks.map(mark=>element('POSITION_MARK',mark)).join(''));
  }).join('');
  const names=new Set();
  for(const {name} of playlists){if(typeof name!=='string'||!name.trim()||names.has(name))throw new Error('Export playlists require unique non-empty names and ordered track IDs.');names.add(name);}
  const leaf=playlist=>{
    if(!Array.isArray(playlist.trackIds))throw new Error('Export playlists require unique non-empty names and ordered track IDs.');
    const references=playlist.trackIds.map(id=>{if(!ids.has(id))throw new Error(`Playlist ${playlist.name} contains a track without an exportable file location.`);return element('TRACK',{Key:ids.get(id)});}).join('');
    return element('NODE',{Type:'1',Name:playlist.name,KeyType:'0',Entries:String(playlist.trackIds.length)},references);
  };
  const branch=node=>[...node.folders].map(([name,child])=>element('NODE',{Type:'0',Name:name,Count:String(child.folders.size+child.items.length)},branch(child))).join('')+node.items.map(leaf).join('');
  const tree=playlistTree(playlists),nodes=branch(tree);
  const result='<?xml version="1.0" encoding="UTF-8"?>\n'+element('DJ_PLAYLISTS',{Version:'1.0.0'},element('PRODUCT',{Name:'VECTOR DJ',Version:'0.1.0',Company:'Independent'})+element('COLLECTION',{Entries:String(tracks.length)},collection)+element('PLAYLISTS',{},element('NODE',{Type:'0',Name:'ROOT',Count:String(tree.folders.size+tree.items.length)},nodes)))+'\n';
  if(new TextEncoder().encode(result).length>XML_LIMIT)throw new Error('Export XML exceeds 10 MB.');
  return result;
}

// "Folder / Sub / Name" playlist names become real folders in exported libraries.
function playlistTree(playlists){
  const root={folders:new Map(),items:[]};
  for(const playlist of playlists){
    const parts=playlist.name.split(' / '),name=parts.pop();let node=root;
    for(const part of parts){if(!node.folders.has(part))node.folders.set(part,{folders:new Map(),items:[]});node=node.folders.get(part);}
    node.items.push({...playlist,name});
  }
  return root;
}
