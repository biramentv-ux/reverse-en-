import {createPackage} from '@electron/asar';
import {cp,link,mkdir,mkdtemp,readFile,readdir,stat,writeFile} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const baseline=path.join(root,'dist/windows-0.1.0-2026-11-05T13-01-08-082Z');
const source=path.join(baseline,'VECTOR DJ Studio-win32-x64');
const previous=JSON.parse(await readFile(path.join(baseline,'build-manifest.json'),'utf8'));
const pkg=JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
if(previous.version!==pkg.version||previous.electronVersion!=='45.1.0')throw new Error('Baseline package version differs; use the full packager.');
function digest(file){return new Promise((resolve,reject)=>{const hash=createHash('sha256'),stream=createReadStream(file);stream.on('data',data=>hash.update(data));stream.on('error',reject);stream.on('end',()=>resolve(hash.digest('hex')));});}
for(const entry of previous.files){const file=path.resolve(source,entry.path);if(!file.startsWith(source+path.sep)||await digest(file)!==entry.sha256)throw new Error(`Baseline mismatch: ${entry.path}`);}
execFileSync(process.execPath,['--test','--test-concurrency=2',...(await readdir(path.join(root,'tests'))).filter(n=>n.endsWith('.test.mjs')).map(n=>path.join(root,'tests',n))],{stdio:'inherit'});
const stamp=new Date().toISOString().replace(/[:.]/g,'-'),out=path.join(root,'dist',`windows-linked-${pkg.version}-${stamp}`),build=path.join(out,'VECTOR DJ Studio-win32-x64'),stage=await mkdtemp(path.join(tmpdir(),'vector-linked-app-'));
for(const name of ['desktop','public','README.md','docs'])await cp(path.join(root,name),path.join(stage,name),{recursive:true});
await writeFile(path.join(stage,'package.json'),JSON.stringify({name:pkg.name,productName:'VECTOR DJ Studio',author:'VECTOR DJ Studio',version:pkg.version,main:'desktop/main.cjs',private:true},null,2));
for(const entry of previous.files){if(entry.path==='resources/app.asar')continue;const target=path.join(build,entry.path);await mkdir(path.dirname(target),{recursive:true});await link(path.join(source,entry.path),target);}
await mkdir(path.join(build,'resources'),{recursive:true});await createPackage(stage,path.join(build,'resources/app.asar'));
const files=[];for(const entry of previous.files){const file=path.join(build,entry.path);files.push({path:entry.path,sha256:await digest(file),sharedRuntime:entry.path!=='resources/app.asar'});}
const result={builtAt:stamp,version:pkg.version,electronVersion:previous.electronVersion,executable:path.join(build,'VECTOR DJ Studio.exe'),signed:false,sharedRuntimeWith:source,warning:'Runtime files are hard links to the baseline package; editing a shared file changes both. Copy the whole folder to another location for independent files.',files};
await writeFile(path.join(out,'build-manifest.json'),JSON.stringify(result,null,2));await writeFile(path.join(root,'output/latest-linked-windows-build.json'),JSON.stringify(result,null,2));console.log(`Windows executable: ${result.executable}`);
