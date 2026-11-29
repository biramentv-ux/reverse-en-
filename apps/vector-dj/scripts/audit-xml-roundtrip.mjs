// No network calls, no overwrites. Strict, independently verifiable semantic
// XML round-trip audit. It DOES NOT claim binary-lossless Rekordbox XML fidelity.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {DOMParser} from '@xmldom/xmldom';
import {parseRekordboxXml,materializeLibrary,exportRekordboxXml} from '../public/rekordbox-xml.js';

const KNOWN_TAGS=new Set(['DJ_PLAYLISTS','PRODUCT','COLLECTION','TRACK','TEMPO','POSITION_MARK','PLAYLISTS','NODE']);
const stable=value=>JSON.stringify(value);
const marker=mark=>[
  mark.Type||'',mark.Num||'',Number(mark.Start||0),Number(mark.End||0),
  mark.Name||'',mark.Red||'',mark.Green||'',mark.Blue||''
];
function canonicalMarkers(marks){
  return marks.map(marker).map(stable).sort();
}
const compare=(a,b)=>stable(a)===stable(b);
const sha=value=>createHash('sha256').update(value).digest('hex');

export async function auditXmlRoundTrip(source,Parser=DOMParser){
  if(typeof source!=='string')throw new TypeError('Expected XML string');
  const before=parseRekordboxXml(source,Parser);
  const library=await materializeLibrary(before);
  const exported=exportRekordboxXml(library.tracks,library.playlists);
  const after=parseRekordboxXml(exported,Parser);
  const discrepancies=[];
  const beforeByLocation=new Map(before.tracks.map(t=>[t.location,t]));
  const afterByLocation=new Map(after.tracks.map(t=>[t.location,t]));
  for(const [location,original] of beforeByLocation){
    const next=afterByLocation.get(location);
    if(!next){discrepancies.push({kind:'lost_track',location});continue;}
    const fields=['title','artist','album','genre','label','comments','year','rating','duration','bpm','gridAnchor'];
    for(const field of fields)
      if(!compare(original[field],next[field]))
        discrepancies.push({kind:'track_field_changed',location,field});
    if(!compare(original.cues,next.cues))
      discrepancies.push({kind:'hot_cues_changed',location});
    if(!compare(original.hotLoops,next.hotLoops))
      discrepancies.push({kind:'hot_loops_changed',location});
    if(!compare(original.rekordbox.tempos,next.rekordbox.tempos))
      discrepancies.push({kind:'tempo_markers_changed',location});
    if(!compare(canonicalMarkers(original.rekordbox.marks),canonicalMarkers(next.rekordbox.marks)))
      discrepancies.push({kind:'position_markers_changed',location});
    for(const [key,value] of Object.entries(original.rekordbox.attributes)){
      if(key==='TrackID')continue; // Export intentionally reassigns unique IDs.
      if(key==='AverageBpm'||key==='TotalTime')continue; // Numeric canonicalization.
      if(next.rekordbox.attributes[key]!==value)
        discrepancies.push({kind:'attribute_changed',location,attribute:key});
    }
  }
  if(before.tracks.length!==after.tracks.length)
    discrepancies.push({kind:'track_count_changed'});
  if(!compare(before.playlists,after.playlists))
    discrepancies.push({kind:'playlist_references_changed'});
  const document=new Parser().parseFromString(source,'application/xml');
  const tags=Array.from(document.getElementsByTagName('*')).map(x=>x.tagName);
  const unknownTags=[...new Set(tags.filter(x=>!KNOWN_TAGS.has(x)))];
  if(unknownTags.length)discrepancies.push({kind:'unsupported_xml_elements',names:unknownTags});
  const folderNodes=Array.from(document.getElementsByTagName('NODE')).filter(x=>
    x.getAttribute('Type')==='0'&&x.getAttribute('Name')!=='ROOT');
  if(folderNodes.length)discrepancies.push({kind:'nested_folder_structure_flattened',count:folderNodes.length});
  return {
    compatible:discrepancies.length===0,
    limitations:['XML reserialized: byte-equivalence not guaranteed',
      'TrackID values can be renumbered',
      'Playlist folder structure and unknown nested elements are not losslessly preserved',
      'This does not certify imports by an external Rekordbox version'],
    source_sha256:sha(source),export_sha256:sha(exported),
    tracks_before:before.tracks.length,tracks_after:after.tracks.length,
    playlists_before:before.playlists.length,playlists_after:after.playlists.length,
    differences:discrepancies,warnings:before.warnings,
    exported
  };
}
async function cli(args){
  let input='',reportPath='',xmlPath='';
  for(let i=0;i<args.length;i++){
    if(args[i]==='--input')input=args[++i];
    else if(args[i]==='--report')reportPath=args[++i];
    else if(args[i]==='--write-xml')xmlPath=args[++i];
    else throw Error('Usage: node scripts/audit-xml-roundtrip.mjs --input source.xml [--report audit.json] [--write-xml checked.xml]');
  }
  if(!input)throw Error('A local --input XML file is required');
  const inputPath=path.resolve(input);
  for(const name of [reportPath,xmlPath])if(name&&path.resolve(name)===inputPath)
    throw Error('Refusing to overwrite source XML');
  if(reportPath&&xmlPath&&path.resolve(reportPath)===path.resolve(xmlPath))
    throw Error('Output report and XML destinations must be different');
  const text=await readFile(inputPath,'utf8');
  const result=await auditXmlRoundTrip(text);
  const {exported,...details}=result;
  if(reportPath)await writeFile(reportPath,JSON.stringify(details,null,2)+'\n',{flag:'wx'});
  else console.log(JSON.stringify(details,null,2));
  if(xmlPath&&result.compatible)await writeFile(xmlPath,exported,{flag:'wx'});
  if(!result.compatible){
    process.stderr.write('XML round-trip has losses; any requested XML output was withheld.\n');
    process.exitCode=2;
  }
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===path.resolve(process.argv[1]))
  cli(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=2;});
