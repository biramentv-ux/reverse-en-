import {cp,mkdir,readFile,rm,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {buildPages} from '../../../scripts/build-pages.mjs';

const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
export async function bundleIosAssets({root=repo,target=path.join(root,'apps/vector-dj/mobile/ios/VectorMobile/www')}={}){
  const output=path.join(root,'_site');
  const built=await buildPages({repoRoot:root,outDir:output});
  const source=path.join(output,'studio');
  for(const name of ['index.html','mobile.html','app.js','traktor-reference.css',
    'traktor-reference.js','traktor-video-reference.css','traktor-video-reference.js','estella-ui-kit.js','estella-performance-hud.js','estella-performance-hud.css','rekordbox-mapping-packs.js','rekordbox-mapping-ui.js','midi-auto-detect.js','midi-auto-ui.js','midi-factory-profiles.js','ni-hardware-acceptance.js','rekordbox-seven.css','rekordbox-seven.js','remote-mobile.js','web-app-shell.json']){
    if(!(await stat(path.join(source,name))).isFile())throw Error('Missing iOS asset: '+name);
  }
  const manifest=JSON.parse(await readFile(path.join(source,'web-app-shell.json'),'utf8'));
  if(manifest.files.length!==145)throw Error('Unexpected packaged shell: '+manifest.files.length);
  if(manifest.files.some(x=>x.includes('..')||x.startsWith('/')))
    throw Error('Unsafe file in iOS web shell');
  await rm(target,{recursive:true,force:true});
  await mkdir(target,{recursive:true});
  await cp(source,path.join(target,'studio'),{recursive:true,force:false});
  return {target,studioAssets:built.studioAssets,offlineShellFiles:manifest.files.length,
    defaultPage:'vectorstudio://app/studio/index.html',
    remotePage:'vectorstudio://app/studio/mobile.html'};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))
  bundleIosAssets().then(result=>console.log(JSON.stringify(result,null,2)))
    .catch(error=>{console.error(error);process.exitCode=1;});
