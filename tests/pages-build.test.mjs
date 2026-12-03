import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,readdir,rm,symlink,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {buildPages,DOMAIN} from '../scripts/build-pages.mjs';

async function fixture(t){
  const root=await mkdtemp(path.join(tmpdir(),'dyrakarmy-pages-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  await mkdir(path.join(root,'site'),{recursive:true});
  for(const name of ['index.html','site.css','favicon.svg','robots.txt','sitemap.xml'])
    await writeFile(path.join(root,'site',name),'landing '+name);
  const app=path.join(root,'apps/vector-dj/public');
  await mkdir(path.join(app,'vendor/soundtouch-2.1.1'),{recursive:true});
  await writeFile(path.join(app,'index.html'),'<a href="/">VECTOR</a><script type="module" src="app.js"></script>');
  await writeFile(path.join(app,'app.js'),"import {go} from './pitch.js';");
  await writeFile(path.join(app,'pitch.js'),"export const go=new URL('./vendor/soundtouch-2.1.1/orbit-pitch-processor.js', import.meta.url);");
  await writeFile(path.join(app,'style.css'),'body{}');
  await writeFile(path.join(app,'audio-settings.css'),'');
  await writeFile(path.join(app,'midi-dialog.html'),'<dialog></dialog>');
  await writeFile(path.join(app,'mobile.html'),'<title>VECTOR DJ Mobile</title><script type="module" src="remote-mobile.js"></script>');
  await writeFile(path.join(app,'mobile.css'),'body{}');
  await writeFile(path.join(app,'remote-mobile.js'),"import {RemotePeer} from './remote-peer.js';");
  await writeFile(path.join(app,'remote-peer.js'),"import './remote-protocol.js'; export const RemotePeer=true;");
  await writeFile(path.join(app,'remote-protocol.js'),'export const ok=true;');
  await writeFile(path.join(app,'remote-desktop.js'),"import './remote-peer.js';");
  await writeFile(path.join(app,'traktor-mapping-packs.js'),'export const packs=[];');
  await writeFile(path.join(app,'traktor-mapping-ui.js'),"import './traktor-mapping-packs.js';");
  await writeFile(path.join(app,'rekordbox-mapping-packs.js'),'export const packs=[];');
  await writeFile(path.join(app,'rekordbox-mapping-ui.js'),"import './rekordbox-mapping-packs.js';");
  await writeFile(path.join(app,'rekordbox-seven.js'),'export const design=true;');
  await writeFile(path.join(app,'rekordbox-seven.css'),'body{}');
  await writeFile(path.join(app,'traktor-reference.js'),'export const version=1;');
  await writeFile(path.join(app,'traktor-reference.css'),'body{}');
  await writeFile(path.join(app,'traktor-video-reference.css'),'body{}');
  await writeFile(path.join(app,'traktor-video-reference.js'),"import './traktor-reference.js';");
  await writeFile(path.join(app,'estella-ui-kit.js'),'export const kit=true;');
  await writeFile(path.join(app,'estella-performance-hud.js'),"import './estella-ui-kit.js';");
  await writeFile(path.join(app,'estella-performance-hud.css'),'body{}');
  await writeFile(path.join(app,'controller-hardware.js'),'export class MidiLedFeedback{}');
  await writeFile(path.join(app,'controller-hardware-ui.js'),"import './controller-hardware.js';");
  await writeFile(path.join(app,'midi-auto-detect.js'),'export const detector=true;');
  await writeFile(path.join(app,'midi-auto-ui.js'),"import './midi-auto-detect.js';");
  await writeFile(path.join(app,'midi-factory-profiles.js'),"import './midi-auto-detect.js';");
  await writeFile(path.join(app,'ni-hardware-acceptance.js'),"import './traktor-mapping-packs.js';");
  await writeFile(path.join(app,'qa.html'),'<html>internal test</html>');
  await writeFile(path.join(app,'qa.js'),'console.log("internal test");');
  await writeFile(path.join(app,'vendor/soundtouch-2.1.1/orbit-pitch-processor.js'),'// licensed');
  await writeFile(path.join(app,'vendor/soundtouch-2.1.1/LICENSE'),'MIT');
  await writeFile(path.join(app,'web-pwa.js'),'export const available=true;');
  await writeFile(path.join(app,'web-pwa.css'),'body{}');
  await writeFile(path.join(app,'service-worker.js'),'self.addEventListener("install",()=>{});');
  await writeFile(path.join(app,'icon-192.png'),'fake test icon');
  await writeFile(path.join(app,'icon-512.png'),'fake test icon');
  await writeFile(path.join(app,'manifest.webmanifest'),JSON.stringify({
    start_url:'./',scope:'./',icons:[{sizes:'192x192',src:'./icon-192.png'},{sizes:'512x512',src:'./icon-512.png'}]
  }));
  await writeFile(path.join(app,'web-app-shell.json'),JSON.stringify({version:1,files:[
    'index.html','mobile.html','mobile.css','remote-mobile.js','remote-desktop.js','remote-peer.js','remote-protocol.js','traktor-mapping-packs.js','traktor-mapping-ui.js','rekordbox-mapping-packs.js','rekordbox-mapping-ui.js','rekordbox-seven.js','rekordbox-seven.css','traktor-reference.js','traktor-reference.css','traktor-video-reference.css','traktor-video-reference.js','estella-ui-kit.js','estella-performance-hud.js','estella-performance-hud.css','controller-hardware.js','controller-hardware-ui.js','midi-auto-detect.js','midi-auto-ui.js','midi-factory-profiles.js','ni-hardware-acceptance.js','app.js','pitch.js','web-pwa.js','web-app-shell.json','manifest.webmanifest','icon-192.png','icon-512.png'
  ]}));
  return {root,app};
}
test('Pages builder publishes landing and functional studio assets but not QA-only files',async t=>{
  const {root}=await fixture(t);
  const report=await buildPages({repoRoot:root});
  assert.equal(report.domain,DOMAIN);
  assert.equal((await readFile(path.join(root,'_site/CNAME'),'utf8')).trim(),'dyrakarmy.eu');
  assert.match(await readFile(path.join(root,'_site/studio/index.html'),'utf8'),/href="\.\.\/"/);
  assert.equal((await readdir(path.join(root,'_site/studio'))).includes('qa.js'),false);
  assert.equal((await readdir(path.join(root,'_site/studio'))).includes('qa.html'),false);
  assert.match(await readFile(path.join(root,'_site/studio/vendor/soundtouch-2.1.1/LICENSE'),'utf8'),/MIT/);
  await readFile(path.join(root,'_site/.nojekyll'));
  assert.ok((await readdir(path.join(root,'_site/studio'))).includes('manifest.webmanifest'));
  assert.ok((await readdir(path.join(root,'_site/studio'))).includes('service-worker.js'));
  assert.ok((await readdir(path.join(root,'_site/studio'))).includes('mobile.html'));
  assert.ok((await readdir(path.join(root,'_site/studio'))).includes('remote-peer.js'));
  assert.ok((await readdir(path.join(root,'_site/studio'))).includes('traktor-mapping-packs.js'));
  assert.ok((await readdir(path.join(root,'_site/studio'))).includes('rekordbox-mapping-packs.js'));
  assert.ok((await readdir(path.join(root,'_site/studio'))).includes('rekordbox-seven.js'));
  assert.ok((await readdir(path.join(root,'_site/studio'))).includes('rekordbox-seven.css'));
  assert.ok((await readdir(path.join(root,'_site/studio'))).includes('controller-hardware-ui.js'));
  assert.ok((await readdir(path.join(root,'_site/studio'))).includes('midi-auto-detect.js'));
  assert.ok((await readdir(path.join(root,'_site/studio'))).includes('midi-auto-ui.js'));
  assert.ok((await readdir(path.join(root,'_site/studio'))).includes('midi-factory-profiles.js'));
  assert.ok((await readdir(path.join(root,'_site/studio'))).includes('ni-hardware-acceptance.js'));
  assert.ok((await readdir(path.join(root,'_site/studio'))).includes('traktor-reference.js'));
  assert.ok((await readdir(path.join(root,'_site/studio'))).includes('traktor-video-reference.css'));
  assert.ok((await readdir(path.join(root,'_site/studio'))).includes('traktor-video-reference.js'));
  for(const name of ['estella-ui-kit.js','estella-performance-hud.js','estella-performance-hud.css'])
    assert.ok((await readdir(path.join(root,'_site/studio'))).includes(name));
  assert.match(await readFile(path.join(root,'_site/studio/web-app-shell.json'),'utf8'),/icon-512.png/);
});
test('Builder fails on missing imports rather than silently shipping a broken DJ UI',async t=>{
  const {root,app}=await fixture(t);
  await writeFile(path.join(app,'app.js'),"import './missing.js';");
  await assert.rejects(()=>buildPages({repoRoot:root}),/Missing imported asset/);
});
test('Builder refuses to write outside the project or into source',async t=>{
  const {root}=await fixture(t);
  await assert.rejects(()=>buildPages({repoRoot:root,outDir:path.dirname(root)}),/Publish output/);
  await assert.rejects(()=>buildPages({repoRoot:root,outDir:path.join(root,'site','danger')}),/Publish output/);
});
test('Builder rejects symbolic links in web assets before publication',async t=>{
  const {root,app}=await fixture(t);
  try{await symlink(path.join(app,'app.js'),path.join(app,'other.js'));}
  catch(error){if(['EPERM','EACCES','ENOTSUP'].includes(error.code))return;throw error;}
  await assert.rejects(()=>buildPages({repoRoot:root}),/symbolic links/);
});

test('Pages builder rejects an offline asset list referring to an unpublished file',async t=>{
  const {root,app}=await fixture(t);
  await writeFile(path.join(app,'web-app-shell.json'),JSON.stringify({version:1,files:['index.html','app.js','web-pwa.js','web-app-shell.json','manifest.webmanifest','icon-192.png','icon-512.png','internal-secrets.json']}));
  await assert.rejects(()=>buildPages({repoRoot:root}),/unpublished PWA shell asset/);
});
