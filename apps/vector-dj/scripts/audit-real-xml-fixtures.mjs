// Local, private, opt-in real rekordbox XML regression corpus. Zero network
// access, no export overwrites and no track titles/paths in the report.
import {readFile,readdir,stat,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {auditXmlRoundTrip} from './audit-xml-roundtrip.mjs';

export async function auditRealXmlFolder(folder,{maxFixtures=32,maxBytes=128*1024*1024}={}){
  const files=(await readdir(folder,{withFileTypes:true}))
    .filter(x=>x.isFile()&&/\.xml$/i.test(x.name))
    .sort((a,b)=>a.name.localeCompare(b.name));
  if(files.length===0||files.length>maxFixtures)
    throw Error('Provide between 1 and '+maxFixtures+' exported XML files.');
  const result={schema:'vector-real-xml-regression-v1',total:files.length,
    compatible:0,failed:0,fixtures:[],
    limitations:['Only semantic VECTOR import/export/reimport checks',
      'This does not certify round-trip in a running rekordbox application',
      'Real exporter version/OS must be recorded independently']};
  for(let i=0;i<files.length;i++){
    // Symlinks and folders are intentionally rejected by isFile above.
    const filename=path.join(folder,files[i].name);
    const info=await stat(filename);
    if(!info.isFile()||info.size<=0||info.size>maxBytes)throw Error('XML fixture size outside permitted range.');
    const contents=await readFile(filename,'utf8');
    try{
      const audit=await auditXmlRoundTrip(contents);
      const counts={};
      for(const diff of audit.differences)
        counts[diff.kind]=(counts[diff.kind]||0)+1;
      const item={id:'xml-'+(i+1),source_sha256:audit.source_sha256,
        tracks_before:audit.tracks_before,tracks_after:audit.tracks_after,
        playlists_before:audit.playlists_before,playlists_after:audit.playlists_after,
        compatible:audit.compatible,issues:counts,warning_count:audit.warnings?.length||0};
      result.fixtures.push(item);
      if(audit.compatible)result.compatible++;
      else result.failed++;
    }catch(error){
      // Do not leak raw XML, file paths or song titles into CI logs/reports.
      result.fixtures.push({id:'xml-'+(i+1),compatible:false,parse_error:true});
      result.failed++;
    }
  }
  result.ok=result.failed===0;
  return result;
}
async function cli(args){
  let folder='',report='';
  for(let i=0;i<args.length;i++){
    if(args[i]==='--folder')folder=args[++i];
    else if(args[i]==='--report')report=args[++i];
    else throw Error('Usage: node scripts/audit-real-xml-fixtures.mjs --folder PRIVATE_EXPORTS --report audit.json');
  }
  if(!folder||!report)throw Error('Both --folder and --report are required.');
  const root=path.resolve(folder),destination=path.resolve(report);
  if(destination===root||destination.startsWith(root+path.sep))
    throw Error('Write the report outside the private XML corpus directory.');
  const result=await auditRealXmlFolder(root);
  await writeFile(destination,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  if(!result.ok)process.exitCode=2;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))
  cli(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=2;});
