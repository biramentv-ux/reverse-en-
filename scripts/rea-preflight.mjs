import {existsSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const projectRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export function supportedReaNode(version){
  const match=/^v?(\d+)\.(\d+)\.(\d+)(?:$|[-+])/.exec(String(version));
  if(!match)return false;
  const [major,minor,patch]=match.slice(1).map(Number);
  const ge=(m,n,p)=>major>m||(major===m&&(minor>n||(minor===n&&patch>=p)));
  return major===22?ge(22,23,4):major===24?ge(24,22,1):major>=26?ge(26,12,1):false;
}
export function checkRea({root=projectRoot,nodeVersion=process.versions.node,env=process.env}={}){
  const rea=path.join(root,'tools','rea'),catalog=path.join(root,'tools','catalog.json');
  let expected=null;
  try {expected=JSON.parse(readFileSync(catalog,'utf8')).find(x=>x.name==='REA')?.commit||null;}catch{}
  const hasSource=existsSync(path.join(rea,'package.json'))&&existsSync(path.join(rea,'scripts','rea.mjs'));
  let actual=null;
  if(hasSource){try{actual=execFileSync('git',['-C',rea,'rev-parse','HEAD'],{encoding:'utf8',timeout:5000,stdio:['ignore','pipe','ignore']}).trim();}catch{}}
  const ghidra=env.GHIDRA_INSTALL_DIR||env.GHIDRA_HOME||null;
  const headless=ghidra&&['support/analyzeHeadless','support/analyzeHeadless.bat'].find(rel=>existsSync(path.join(ghidra,rel)));
  const checks={
    source:hasSource,
    revision:!!(expected&&actual&&actual===expected),
    node:supportedReaNode(nodeVersion),
    ghidra:!!headless
  };
  return {tool:'REA/Ghidra local preflight',checks,readyForDoctor:Object.values(checks).every(Boolean),
    pinnedCommit:expected,checkedOutCommit:actual,nodeVersion,ghidraHeadless:headless?path.join(ghidra,headless):null,
    next: !checks.source?'git submodule update --init -- tools/rea':!checks.revision?'Verify the pinned Git submodule revision':!checks.node?'Install a supported REA Node.js runtime':!checks.ghidra?'Set GHIDRA_INSTALL_DIR to the installed Ghidra directory':'Run REA doctor and an authorized sample analysis; this preflight does not prove operational integration.'};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const report=checkRea();
  console.log(process.argv.includes('--json')?JSON.stringify(report,null,2):`${report.tool}\n${Object.entries(report.checks).map(([key,ok])=>`${ok?'PASS':'MISSING'} ${key}`).join('\n')}\nNEXT: ${report.next}`);
  if(!report.readyForDoctor)process.exitCode=2;
}
