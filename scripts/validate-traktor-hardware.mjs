// Hardware certification is evidence-driven. Synthetic MIDI/HID tests are never
// promoted to real-device support, and list entries are never marketing claims.
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {TRAKTOR_CONTROLLER_PACKS} from '../apps/vector-dj/public/traktor-mapping-packs.js';
export const HARDWARE_ACCEPTANCE_FORMAT='vector-traktor-hardware-acceptance';
const sha=value=>typeof value==='string'&&/^[0-9a-f]{64}$/i.test(value);
const date=value=>typeof value==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(value)&&
  !Number.isNaN(Date.parse(value+'T00:00:00Z'));
export function auditHardwareAcceptance(data){
  if(data?.format!==HARDWARE_ACCEPTANCE_FORMAT||data.version!==1||
     data.vendorId!=='0x17CC'||!Array.isArray(data.devices))
    throw Error('Invalid hardware acceptance inventory');
  const known=new Set(TRAKTOR_CONTROLLER_PACKS.map(d=>d.id));
  const seen=new Set();
  let verified=0,untested=0,inProgress=0;
  for(const row of data.devices){
    if(!row||!known.has(row.id)||seen.has(row.id))
      throw Error('Unknown or duplicate NI controller model '+row?.id);
    seen.add(row.id);
    if(!['UNTESTED','IN_PROGRESS','VERIFIED'].includes(row.status))
      throw Error('Invalid acceptance state for '+row.id);
    for(const name of ['physicalDeviceTested','midiInputVerified','ledOutputVerified','hidOutputVerified'])
      if(typeof row[name]!=='boolean')throw Error('Missing '+name+' for '+row.id);
    if(row.status==='UNTESTED'){
      untested++;
      if(row.physicalDeviceTested||row.midiInputVerified||row.ledOutputVerified||
         row.hidOutputVerified||row.evidence!==null||row.reportDate!==null)
        throw Error('Unverified claims for untested '+row.id);
    }else if(row.status==='IN_PROGRESS'){
      inProgress++;
      if(row.midiInputVerified||row.ledOutputVerified||row.hidOutputVerified)
        throw Error('Use VERIFIED only after verified physical evidence for '+row.id);
      if(row.evidence!==null)throw Error('Partial evidence must not masquerade as verification');
    }else{
      verified++;
      if(!row.physicalDeviceTested||
         (!row.midiInputVerified&&!row.hidOutputVerified)||
         !row.firmware||!row.hardwareRevision||!row.operatingSystem||
         !date(row.reportDate)||
         !row.evidence||typeof row.evidence!=='object'||
         row.evidence.kind!=='physical-device'||
         !sha(row.evidence.sha256)||
         !/^docs\/hardware-evidence\/[a-z0-9._/-]+\.json$/i.test(row.evidence.reportPath||''))
        throw Error('Physical device verification is incomplete for '+row.id);
    }
  }
  if(seen.size!==known.size||[...known].some(id=>!seen.has(id)))
    throw Error('Every tracked Traktor profile needs exactly one acceptance record');
  return Object.freeze({format:HARDWARE_ACCEPTANCE_FORMAT,total:seen.size,
    verified,inProgress,untested,
    userFacingVerified:verified===known.size,
    physicalHardwareQAComplete:verified===known.size,
    note:'UNTESTED/IN_PROGRESS devices are not plug-and-play-certified.'});
}
const direct=process.argv[1]&&fileURLToPath(import.meta.url)===path.resolve(process.argv[1]);
if(direct){
  const input=path.resolve(process.argv[2]||'docs/TRAKTOR_HARDWARE_ACCEPTANCE.json');
  const output=process.argv[3]||null;
  try{
    const report=auditHardwareAcceptance(JSON.parse(await readFile(input,'utf8')));
    if(output)await writeFile(output,JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify(report,null,2));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
