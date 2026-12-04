import {cp, lstat, mkdir, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const DOMAIN = 'dyrakarmy.eu';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function publishable(relative) {
  const name=path.posix.basename(relative);
  if(relative.startsWith('vendor/')) return relative.startsWith('vendor/soundtouch-2.1.1/') &&
    (name==='LICENSE'||name==='NOTICE.txt'||name.endsWith('.js'));
  if(relative.includes('/'))return false;
  if(name==='index.html'||name==='midi-dialog.html'||name==='mobile.html'||name==='manifest.webmanifest'||name==='web-app-shell.json'||/^icon-(?:192|512)\.png$/.test(name))return true;
  if(name.endsWith('.css'))return true;
  if(name.endsWith('.js'))return !(/(?:^qa(?:-|\.)|(?:-qa|-benchmark|-probe|-metrics)(?:-|\.|$)|^memory-qa|^fourdeck-qa|^performance-qa|^realtime-analysis-qa)/.test(name));
  return false;
}

async function walk(root,relative='',collected=[]) {
  const entries=await readdir(path.join(root,relative),{withFileTypes:true});
  for(const item of entries) {
    const rel=path.posix.join(relative,item.name),src=path.join(root,rel);
    const info=await lstat(src);
    if(info.isSymbolicLink())throw new Error('GitHub Pages cannot publish symbolic links: '+rel);
    if(info.isDirectory())await walk(root,rel,collected);
    else if(info.isFile()&&publishable(rel))collected.push(rel);
  }
  return collected.sort();
}

export async function buildPages({repoRoot=ROOT,outDir=path.join(repoRoot,'_site')}={}) {
  const root=path.resolve(repoRoot),out=path.resolve(outDir);
  if(out===root||!out.startsWith(root+path.sep)||out.startsWith(path.join(root,'site')+path.sep)||
     out.startsWith(path.join(root,'apps','vector-dj','public')+path.sep))
    throw new Error('Publish output must be inside the repository and outside source directories.');
  const source=path.join(root,'site'),runtime=path.join(root,'apps','vector-dj','public');
  const siteEntries=(await readdir(source)).filter(name=>['index.html','site.css','favicon.svg','robots.txt','sitemap.xml'].includes(name));
  if(siteEntries.length!==5)throw new Error('Missing one or more required landing-page assets.');
  for(const name of siteEntries)if((await lstat(path.join(source,name))).isSymbolicLink())throw new Error('Landing-page symbolic links are unsupported');
  const assets=await walk(runtime);
  const required=['index.html','mobile.html','mobile.css','remote-mobile.js','remote-desktop.js','remote-peer.js','remote-protocol.js','app.js','pitch.js','style.css','audio-settings.css','vendor/soundtouch-2.1.1/orbit-pitch-processor.js',
    'web-pwa.js','web-pwa.css','traktor-mapping-packs.js','traktor-mapping-ui.js','rekordbox-mapping-packs.js','rekordbox-mapping-ui.js','rekordbox-seven.css','rekordbox-seven.js','traktor-reference.css','traktor-reference.js','traktor-video-reference.css','traktor-video-reference.js','estella-ui-kit.js','estella-performance-hud.js','estella-performance-hud.css','controller-hardware.js','controller-hardware-ui.js','ni-hardware-acceptance.js','midi-auto-detect.js','midi-auto-ui.js','midi-factory-profiles.js','service-worker.js','web-app-shell.json','manifest.webmanifest','icon-192.png','icon-512.png'];
  for(const name of required)if(!assets.includes(name))throw new Error('Missing runtime asset: '+name);
  const shell=JSON.parse(await readFile(path.join(runtime,'web-app-shell.json'),'utf8'));
  if(shell.version!==1||!Array.isArray(shell.files)||!shell.files.length||shell.files.length>145)
    throw new Error('Invalid offline web shell manifest');
  const declared=new Set();
  for(const filename of shell.files){
    if(typeof filename!=='string'||filename.includes('\\')||filename.startsWith('/')||
       filename.split('/').some(part=>!part||part==='.'||part==='..')||
       declared.has(filename)||!assets.includes(filename))
      throw new Error('Unsafe, duplicate or unpublished PWA shell asset: '+filename);
    declared.add(filename);
  }
  for(const name of ['index.html','mobile.html','remote-peer.js','remote-mobile.js','rekordbox-mapping-packs.js','rekordbox-mapping-ui.js','traktor-reference.css','traktor-reference.js','rekordbox-seven.css','rekordbox-seven.js','midi-auto-detect.js','midi-auto-ui.js','midi-factory-profiles.js','ni-hardware-acceptance.js','web-pwa.js','web-app-shell.json','manifest.webmanifest','icon-192.png','icon-512.png'])
    if(!declared.has(name))throw new Error('PWA shell is missing required asset: '+name);
  const webManifest=JSON.parse(await readFile(path.join(runtime,'manifest.webmanifest'),'utf8'));
  if(webManifest.start_url!=='./'||webManifest.scope!=='./'||
     !webManifest.icons?.some(icon=>icon.sizes==='192x192'&&icon.src==='./icon-192.png')||
     !webManifest.icons?.some(icon=>icon.sizes==='512x512'&&icon.src==='./icon-512.png'))
    throw new Error('Invalid installable PWA manifest');

  await rm(out,{recursive:true,force:true});await mkdir(path.join(out,'studio'),{recursive:true});
  for(const name of siteEntries)await cp(path.join(source,name),path.join(out,name));
  for(const name of assets) {
    const dest=path.join(out,'studio',name);
    await mkdir(path.dirname(dest),{recursive:true});
    await cp(path.join(runtime,name),dest);
  }
  const indexPath=path.join(out,'studio','index.html');
  const original=await readFile(indexPath,'utf8');
  if(!original.includes('href="/"'))throw new Error('Unexpected brand link in studio index; refusing to publish untested path layout');
  await writeFile(indexPath,original.replace('href="/"','href="../"'));
  const pitch=await readFile(path.join(out,'studio','pitch.js'),'utf8');
  if(!pitch.includes("new URL('./vendor/soundtouch-2.1.1/orbit-pitch-processor.js', import.meta.url)"))
    throw new Error('Keylock AudioWorklet must use a module-relative URL for /studio/ deployment');
  await writeFile(path.join(out,'CNAME'),DOMAIN+'\n');
  await writeFile(path.join(out,'.nojekyll'),'');
  // Fail closed on missing relative JS module imports in the published web app.
  for(const name of assets.filter(name=>name.endsWith('.js'))) {
    const code=await readFile(path.join(out,'studio',name),'utf8');
    for(const match of code.matchAll(/(?:\bfrom\s*|\bimport\s*)['"](\.\/[^'"]+\.js)['"]/g)) {
      const candidate=path.posix.normalize(path.posix.join(path.posix.dirname(name),match[1]));
      if(!assets.includes(candidate))throw new Error('Missing imported asset '+candidate+' from '+name);
    }
  }
  return {domain:DOMAIN,files:assets.length+siteEntries.length+2,studioAssets:assets.length,output:out};
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url))
  buildPages().then(report=>console.log(JSON.stringify(report,null,2))).catch(error=>{
    console.error(error.stack||error.message);process.exitCode=1;
  });
