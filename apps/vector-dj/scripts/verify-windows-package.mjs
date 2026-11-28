import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {lstat, readdir, readFile, realpath, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const isHash = text => typeof text === 'string' && /^[a-f0-9]{64}$/i.test(text);
const validRelative = name => typeof name === 'string' && name.length > 0 && !name.includes('\\') && !name.startsWith('/') && !/^[a-z]:/i.test(name) && name.split('/').every(part => part !== '' && part !== '.' && part !== '..' && !part.endsWith('.') && !part.endsWith(' '));

async function inventory(root) {
  const entries = [];
  async function scan(directory, prefix = '') {
    for (const entry of await readdir(directory, {withFileTypes:true})) {
      if(entry.isSymbolicLink()) throw new Error(`Symbolic link is forbidden in package: ${prefix}${entry.name}`);
      const relative = prefix + entry.name, absolute = path.join(directory, entry.name);
      if(entry.isDirectory()) await scan(absolute, relative + '/');
      else if(entry.isFile()) entries.push(relative.replaceAll('\\','/'));
      else throw new Error(`Unsupported package entry: ${relative}`);
    }
  }
  await scan(root);
  return entries.sort();
}
async function hashFile(file) {
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
export async function verifyPackage(packageDirectory, manifestFile) {
  const root=await realpath(packageDirectory);
  if(!(await lstat(root)).isDirectory()) throw new Error('Package must be a directory');
  const manifest=JSON.parse(await readFile(manifestFile,'utf8'));
  if(!manifest || !Array.isArray(manifest.files) || !manifest.files.length || !manifest.version || manifest.signed !== false)
    throw new Error('Manifest must list files, a version and explicitly declare unsigned build. Signed builds require separate certificate attestation.');
  const expected=new Map(),casefold=new Set();
  for(const file of manifest.files){
    if(!file || !validRelative(file.path) || !isHash(file.sha256)) throw new Error('Invalid manifest path or SHA-256');
    const folded=file.path.toLowerCase();
    if(expected.has(file.path)||casefold.has(folded))throw new Error('Duplicate or case-colliding manifest entry');
    expected.set(file.path,file.sha256.toLowerCase());casefold.add(folded);
  }
  if(![...expected.keys()].some(p=>p.toLowerCase().endsWith('/vector dj studio.exe')||p.toLowerCase()==='vector dj studio.exe'))
    throw new Error('Main Windows executable not listed');
  const actual=await inventory(root),extra=actual.filter(p=>!expected.has(p)),missing=[...expected.keys()].filter(p=>!actual.includes(p));
  const mismatches=[];
  for(const file of actual){if(!expected.has(file))continue;
    const actualHash=await hashFile(path.join(root,...file.split('/')));
    if(actualHash!==expected.get(file)) mismatches.push({file,expected:expected.get(file),actual:actualHash});
  }
  return {schema:1,package:root,manifest:path.resolve(manifestFile),version:String(manifest.version),integrity:!extra.length&&!missing.length&&!mismatches.length?'PASS':'FAIL',extra,missing,mismatches,filesVerified:actual.length-extra.length,signatureStatus:'NOT_VERIFIED',cleanWindowsInstall:'NOT_VERIFIED',updateRollback:'NOT_VERIFIED',note:'Hash comparison is not Authenticode verification and does not validate installation, execution or updates.'};
}
async function main(argv){
  const args=new Map();for(let i=0;i<argv.length;i+=2){if(!['--package','--manifest','--report'].includes(argv[i])||!argv[i+1]||args.has(argv[i]))throw new Error('Usage: --package DIR --manifest FILE [--report FILE]');args.set(argv[i],argv[i+1]);}
  if(!args.get('--package')||!args.get('--manifest'))throw new Error('Missing --package or --manifest');
  const report=await verifyPackage(args.get('--package'),args.get('--manifest'));
  if(args.get('--report'))await writeFile(args.get('--report'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));if(report.integrity!=='PASS')process.exitCode=1;
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===path.resolve(process.argv[1]))main(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=2;});
