// Build the macOS desktop binary from the exact VECTOR source. This is
// packaging only. Signing and notarization are separate protected release gates.
import {packager} from '@electron/packager';
import {cp,mkdtemp,mkdir,readFile,rm,stat,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export async function packageMacOS(arch){
  if(process.platform!=='darwin')throw Error('macOS packages must be built on a macOS runner.');
  if(!['x64','arm64'].includes(arch))throw Error('Unsupported macOS architecture.');
  const pkg=JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
  const host=JSON.parse(await readFile(path.join(root,'../../package.json'),'utf8'));
  const staging=await mkdtemp(path.join(tmpdir(),'vector-macos-'));
  const output=path.join(root,'dist','macos-'+arch);
  try {
    for(const name of ['desktop','public','README.md','docs'])
      await cp(path.join(root,name),path.join(staging,name),{recursive:true});
    await writeFile(path.join(staging,'package.json'),JSON.stringify({
      name:pkg.name,productName:'VECTOR DJ Studio',version:pkg.version,
      main:'desktop/main.cjs',private:true
    },null,2));
    await mkdir(output,{recursive:true});
    const [bundle]=await packager({dir:staging,out:output,name:'VECTOR DJ Studio',
      platform:'darwin',arch,electronVersion:host.devDependencies.electron,
      asar:true,prune:false,overwrite:false,appVersion:pkg.version});
    const app=path.join(bundle,'VECTOR DJ Studio.app');
    await stat(path.join(app,'Contents','Resources','app.asar'));
    const result={platform:'darwin',arch,app,version:pkg.version,
      electronVersion:host.devDependencies.electron,signed:false,notarized:false};
    await writeFile(path.join(output,'macos-unsigned-manifest.json'),JSON.stringify(result,null,2)+'\n');
    console.log(JSON.stringify(result,null,2));
    return result;
  }finally{await rm(staging,{recursive:true,force:true});}
}
const direct=process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url);
if(direct)packageMacOS(process.argv[2]==='--arch'?process.argv[3]:'')
  .catch(error=>{console.error(error);process.exitCode=1;});
