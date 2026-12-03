import {cp,mkdir,rm,readdir,readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildPages} from '../../../scripts/build-pages.mjs';

const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
export async function bundleAndroidAssets({root=repo,target=path.join(root,'apps/vector-dj/mobile/android/app/src/main/assets/www')}={}){
  const source=path.join(root,'_site');
  const result=await buildPages({repoRoot:root,outDir:source});
  const required=['studio/index.html','studio/mobile.html','studio/remote-mobile.js',
    'studio/remote-peer.js','studio/remote-protocol.js','studio/remote-desktop.js',
    'studio/traktor-reference.css','studio/traktor-reference.js',
    'studio/traktor-video-reference.css','studio/traktor-video-reference.js',
    'studio/estella-ui-kit.js','studio/estella-performance-hud.js','studio/estella-performance-hud.css',
    'studio/rekordbox-seven.css','studio/rekordbox-seven.js',
    'studio/midi-auto-detect.js','studio/midi-auto-ui.js','studio/midi-factory-profiles.js','studio/ni-hardware-acceptance.js'];
  for(const filename of required){
    if(!(await stat(path.join(source,filename))).isFile())throw Error('Missing mobile asset: '+filename);
  }
  await rm(target,{recursive:true,force:true});await mkdir(target,{recursive:true});
  for(const name of ['index.html','site.css','favicon.svg','robots.txt','sitemap.xml'])
    await cp(path.join(source,name),path.join(target,name));
  await cp(path.join(source,'studio'),path.join(target,'studio'),{recursive:true});
  const shell=JSON.parse(await readFile(path.join(target,'studio/web-app-shell.json'),'utf8'));
  if(!shell.files.includes('mobile.html')||!shell.files.includes('remote-peer.js'))
    throw Error('Offline manifest does not contain the mobile controller');
  return {studioAssets:result.studioAssets,target,entries:await readdir(target)};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))
  bundleAndroidAssets().then(result=>console.log(JSON.stringify(result,null,2)))
    .catch(error=>{console.error(error);process.exitCode=1;});
