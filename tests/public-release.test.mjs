import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validatePublicOrigin,checkPublicRelease,
  PUBLIC_RELEASE_PATHS,NON_PUBLIC_PATHS} from '../scripts/check-public-release.mjs';

const content=new Map([
  ['/','<!doctype html><h1>DYRAKARMY STUDIO</h1>'],
  ['/site.css',':root { color: red; }'],
  ['/studio/','<!doctype html><title>VECTOR DJ</title>'],
  ['/studio/app.js',"import {AudioEngine} from './engine.js';"],
  ['/studio/mobile.html','<title>VECTOR DJ Mobile</title><textarea id="mobile-offer"></textarea>'],
  ['/studio/remote-mobile.js',"import {RemotePeer} from './remote-peer.js';"],
  ['/studio/engine.js','export class Deck {}'],
  ['/studio/service-worker.js',"const VERSION='vector-studio-shell-v29';self.registration.scope;"],
  ['/studio/web-app-shell.json',JSON.stringify({version:1,files:[
    ...Array.from({length:91},(_,i)=>'asset'+i+'.js'),
    'app.js','engine.js','dvs-worklet.js','web-pwa.js','mobile.html','remote-mobile.js',
    'remote-peer.js','remote-protocol.js','manifest.webmanifest'
  ]})],
  ['/studio/manifest.webmanifest','{"start_url":"./","scope":"./"}']
]);
function fakeFetch(uri,{badHeaders=false,leak=false,broken=false}={}){
  const pathname=new URL(uri).pathname;
  if(leak&&pathname==='/studio/qa.js')return new Response('private',{status:200});
  const value=content.get(pathname);
  if(value===undefined)return new Response('not found',{status:404});
  let type=pathname.endsWith('.css')?'text/css':
    pathname.endsWith('.js')?'text/javascript':
    pathname.endsWith('.json')?'application/json':
    pathname.endsWith('.webmanifest')?'application/manifest+json':'text/html';
  const headers={'Content-Type':type};
  if(!badHeaders){
    headers['X-Content-Type-Options']='nosniff';
    headers['X-Frame-Options']='DENY';
    headers['Permissions-Policy']='camera=(), geolocation=(), microphone=(self)';
  }
  if(broken&&pathname==='/studio/engine.js')
    return new Response('not built',{status:404,headers});
  return new Response(value,{status:200,headers});
}
test('Public release URL only accepts an uncredentialed HTTPS origin',()=>{
  assert.equal(validatePublicOrigin('https://studio.example.com/').origin,'https://studio.example.com');
  assert.equal(validatePublicOrigin('https://biramentv-ux.github.io/reverse-en-/').pathname,
    '/reverse-en-/','GitHub Pages project deployments need a base path');
  for(const unsafe of ['http://studio.example.com/','https://user:pass@studio.example.com/',
    'https://studio.example.com/foo','https://studio.example.com/?token=foo',
    'https://studio.example.com/#token','http://127.0.0.1:3000/','invalid']){
    assert.throws(()=>validatePublicOrigin(unsafe));
  }
  assert.equal(validatePublicOrigin('http://127.0.0.1:4318/',{allowHttp:true}).protocol,'http:');
});
test('Live verification succeeds only when public app, cache and isolation all work',async()=>{
  const result=await checkPublicRelease('https://dj.example.com/',{
    fetcher:uri=>fakeFetch(uri)
  });
  assert.equal(result.ok,true,JSON.stringify(result.errors));
  assert.ok(result.passed>=PUBLIC_RELEASE_PATHS.length+NON_PUBLIC_PATHS.length+4);
  assert.equal(result.failed,0);
});
test('Public checks detect inaccessible app files, private asset leaks and missing hardening',async()=>{
  const inaccessible=await checkPublicRelease('https://dj.example.com/',{
    fetcher:uri=>fakeFetch(uri,{broken:true})
  });
  assert.equal(inaccessible.ok,false);
  assert.ok(inaccessible.errors.some(x=>x.includes('engine.js')));
  const leaked=await checkPublicRelease('https://dj.example.com/',{
    fetcher:uri=>fakeFetch(uri,{leak:true})
  });
  assert.equal(leaked.ok,false);
  assert.ok(leaked.errors.some(x=>x.includes('private path')));
  const notHardened=await checkPublicRelease('https://dj.example.com/',{
    fetcher:uri=>fakeFetch(uri,{badHeaders:true})
  });
  assert.equal(notHardened.ok,false);
  assert.ok(notHardened.errors.some(x=>x.includes('security')));
});
test('Static hosting config deploys generated _site only, preserving local permissions',async()=>{
  const config=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8'));
  assert.equal(config.outputDirectory,'_site');
  assert.equal(config.framework,null);
  assert.equal(config.installCommand,'');
  assert.match(config.buildCommand,/node scripts\/build-pages\.mjs/);
  assert.match(config.buildCommand,/node --test tests\/pages-build\.test\.mjs/);
  assert.equal(config.public??false,false);
  assert.ok(config.headers.some(x=>x.source==='/studio/service-worker.js'&&
    x.headers.some(h=>h.key==='Cache-Control'&&h.value.includes('must-revalidate'))));
  const global=config.headers.find(x=>x.source==='/(.*)');
  assert.match(global.headers.find(h=>h.key==='Permissions-Policy').value,/microphone=\(self\)/);
  assert.match(global.headers.find(h=>h.key==='Permissions-Policy').value,/camera=\(\)/);
});

test('Public release checker accepts the real checked-in 142-asset PWA manifest',async()=>{
  const actual=JSON.parse(await readFile(
    new URL('../apps/vector-dj/public/web-app-shell.json',import.meta.url),'utf8'));
  assert.equal(actual.files.length,142);
  assert.equal(actual.files.includes('service-worker.js'),false,
    'The worker updates itself and must not be cached inside its own offline shell');
  const result=await checkPublicRelease('https://dj.example.com/',{
    fetcher:uri=>{
      if(new URL(uri).pathname==='/studio/web-app-shell.json')
        return new Response(JSON.stringify(actual),{status:200,headers:{
          'Content-Type':'application/json'}});
      return fakeFetch(uri);
    }
  });
  assert.equal(result.ok,true,JSON.stringify(result.errors));
  assert.equal(result.failed,0);
});

test('GitHub Pages custom/project hosts succeed with absent unconfigurable response headers',async()=>{
  const seen=[];
  const result=await checkPublicRelease('https://biramentv-ux.github.io/reverse-en-/',{
    fetcher:uri=>{
      const original=new URL(uri);
      seen.push(original.pathname);
      const pathname=original.pathname.replace(/^\/reverse-en-/,'')||'/';
      return fakeFetch(new URL(pathname,'https://dj.example.com/'),{badHeaders:true});
    }
  });
  assert.equal(result.ok,true,JSON.stringify(result.errors));
  assert.equal(result.hosting,'github-pages');
  assert.ok(result.warningCount>=3,
    'Pages cannot be configured to emit the Vercel security headers; warn explicitly');
  assert.ok(seen.includes('/reverse-en-/studio/'));
  assert.ok(seen.includes('/reverse-en-/studio/service-worker.js'));
  assert.ok(seen.includes('/reverse-en-/desktop/main.cjs'));
  const customDomain=await checkPublicRelease('https://my-pages-domain.example/',{
    provider:'github-pages',fetcher:uri=>fakeFetch(uri,{badHeaders:true})
  });
  assert.equal(customDomain.ok,true);
  assert.ok(customDomain.warningCount>=3);
  const wrongHost=await checkPublicRelease('https://vercel-app.example/',{
    provider:'vercel',fetcher:uri=>fakeFetch(uri,{badHeaders:true})
  });
  assert.equal(wrongHost.ok,false,'Vercel can emit required headers and must enforce them');
});
