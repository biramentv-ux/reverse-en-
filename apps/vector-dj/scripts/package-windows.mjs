import {packager} from '@electron/packager';
import {mkdtemp, mkdir, cp, readFile, writeFile, readdir, stat, statfs} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
// Packager extracts a runtime template and then copies it to the output. Check
// both locations before running tests or creating a staging directory.
async function directoryBytes(dir){let total=0;for(const entry of await readdir(dir,{withFileTypes:true})){const name=path.join(dir,entry.name);if(entry.isDirectory())total+=await directoryBytes(name);else if(entry.isFile())total+=(await stat(name)).size;}return total;}
const runtimeBytes=await directoryBytes(path.join(root,'../../node_modules/electron/dist'));
const requiredBytes=2*runtimeBytes+64*1024*1024;
for(const target of [root,tmpdir()]){const disk=await statfs(target),free=Number(disk.bavail)*Number(disk.bsize);if(free<requiredBytes)throw new Error(`Not enough disk space for Windows packaging at ${target}: need approximately ${Math.ceil(requiredBytes/1048576)} MiB free, have ${Math.floor(free/1048576)} MiB. Free space before retrying.`);}
execFileSync(process.execPath,['--test','--test-concurrency=2',...(await readdir(path.join(root,'tests'))).filter(n=>n.endsWith('.test.mjs')).map(n=>path.join(root,'tests',n))],{stdio:'inherit'});
// Building Windows from the target OS is required for the real Win32 native
// mixer. This bundle must not silently ship a web-only audio backend.
if(process.platform!=='win32')throw Error('Native Windows Electron packaging requires a Windows host with CMake/MSVC.');
const nativeBuild=path.join(root,'native','build');
execFileSync('cmake',['-S',path.join(root,'native'),'-B',nativeBuild],{stdio:'inherit'});
execFileSync('cmake',['--build',nativeBuild,'--config','Release','--target','vector_wasapi_probe'],{stdio:'inherit'});
const nativeExe=path.join(nativeBuild,'Release','vector_wasapi_probe.exe');
await stat(nativeExe); // Fail closed when native binary is absent.
const pkg=JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
const host=JSON.parse(await readFile(path.join(root,'../../package.json'),'utf8'));
const stamp=new Date().toISOString().replace(/[:.]/g,'-');
const output=path.join(root,'dist',`windows-${pkg.version}-${stamp}`);
const staging=await mkdtemp(path.join(tmpdir(),'vector-desktop-'));
for(const name of ['desktop','public','README.md','docs']) await cp(path.join(root,name),path.join(staging,name),{recursive:true});
await writeFile(path.join(staging,'package.json'),JSON.stringify({name:pkg.name,productName:'VECTOR DJ Studio',author:'VECTOR DJ Studio',version:pkg.version,main:'desktop/main.cjs',private:true},null,2));
const [build]=await packager({dir:staging,out:output,name:'VECTOR DJ Studio',platform:'win32',arch:'x64',electronVersion:host.devDependencies.electron,asar:true,extraResource:[nativeExe],overwrite:false,prune:false,appVersion:pkg.version});
const files=[];
async function inventory(folder){for(const entry of await readdir(folder,{withFileTypes:true})){const p=path.join(folder,entry.name);if(entry.isDirectory())await inventory(p);else files.push({path:path.relative(build,p).replaceAll('\\','/'),sha256:createHash('sha256').update(await readFile(p)).digest('hex')});}}
await inventory(build);
const result={builtAt:stamp,version:pkg.version,electronVersion:host.devDependencies.electron,executable:path.join(build,'VECTOR DJ Studio.exe'),signed:false,files};
await writeFile(path.join(output,'build-manifest.json'),JSON.stringify(result,null,2));
await mkdir(path.join(root,'output'),{recursive:true});
await writeFile(path.join(root,'output/latest-windows-build.json'),JSON.stringify(result,null,2));
console.log(`Windows executable: ${result.executable}`);

