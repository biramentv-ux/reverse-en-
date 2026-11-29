import {pathToFileURL} from 'node:url';

const EXPECTED_HEADERS=Object.freeze({
  'x-content-type-options':'nosniff',
  'x-frame-options':'DENY'
});
export const PUBLIC_RELEASE_PATHS=Object.freeze([
  ['/', 'text/html', /DYRAKARMY|FarsT/i],
  ['/site.css','text/css',/body|font|:root/i],
  ['/studio/','text/html',/VECTOR.*DJ/i],
  ['/studio/app.js','javascript',/AudioEngine|import /],
  ['/studio/mobile.html','text/html',/mobile-offer/],
  ['/studio/remote-mobile.js','javascript',/RemotePeer/],
  ['/studio/engine.js','javascript',/class Deck|class AudioEngine/],
  ['/studio/service-worker.js','javascript',/vector-studio-shell-v\d+/],
  ['/studio/web-app-shell.json','json',/"files"/],
  ['/studio/manifest.webmanifest','json',/"start_url"/]
]);
export const NON_PUBLIC_PATHS=Object.freeze([
  '/desktop/main.cjs',
  '/apps/vector-dj/desktop/main.cjs',
  '/apps/vector-dj/README.md',
  '/studio/.env',
  '/studio/qa.js'
]);

export function validatePublicOrigin(value,{allowHttp=false}={}){
  let uri;
  try{uri=new URL(value);}catch{throw Error('Enter a complete HTTPS deployment URL');}
  if(uri.protocol!=='https:'&&!(allowHttp&&uri.protocol==='http:'))
    throw Error('Public deployment must be served over HTTPS');
  if(uri.username||uri.password||uri.search||uri.hash||!uri.pathname.endsWith('/'))
    throw Error('Provide the public site base URL with a trailing slash, without credentials, query or fragment');
  if(!allowHttp&&(/^(localhost|127\.0\.0\.1)$/.test(uri.hostname)))
    throw Error('Local addresses cannot be a public deployment target');
  return uri;
}

export async function checkPublicRelease(origin,{fetcher=fetch,allowHttp=false,provider='auto'}={}){
  const root=validatePublicOrigin(origin,{allowHttp});
  if(!['auto','vercel','github-pages'].includes(provider))throw Error('Unsupported public hosting provider');
  // GitHub Pages cannot set Permissions-Policy or X-Frame-Options. Report
  // missing headers as WARN there, not as a false release failure.
  // Custom Pages domains must be specified explicitly via --provider=github-pages.
  const host=provider==='auto'?(root.hostname.endsWith('.github.io')?'github-pages':'vercel'):provider;
  const warnings=[],checks=[],errors=[];
  const check=(label,ok,details='',warnOnly=false)=>{
    const item={label,pass:!!ok,warning:!ok&&warnOnly,details:String(details).slice(0,400)};
    checks.push(item);
    if(!ok)(warnOnly?warnings:errors).push(label+': '+item.details);
  };
  async function request(path){
    const uri=new URL(path.slice(1),root);
    const response=await fetcher(uri,{redirect:'manual',signal:AbortSignal.timeout(12000)});
    const data=await response.text();
    if(data.length>3_000_000)throw Error('Unexpectedly large public asset');
    return {uri,response,data};
  }
  try{
    for(const [path,type,expression] of PUBLIC_RELEASE_PATHS){
      try{
        const {response,data}=await request(path);
        const valid=response.status===200&&
          (response.headers.get('content-type')||'').includes(type)&&
          expression.test(data);
        check('public '+path,valid,'HTTP '+response.status+', type '+
          (response.headers.get('content-type')||'none')+
          ', expected content '+(expression.test(data)?'present':'missing'));
        if(path==='/'){
          for(const [name,value]of Object.entries(EXPECTED_HEADERS))
            check('HTTP security '+name,response.headers.get(name)===value,
              'expected '+value+', found '+(response.headers.get(name)||'missing'),
              host==='github-pages');
          const permissions=response.headers.get('permissions-policy')||'';
          check('browser microphone consent policy',
            permissions.includes('microphone=(self)')&&permissions.includes('camera=()'),
            permissions||'missing',host==='github-pages');
        }
      }catch(error){check('public '+path,false,error.message);}
    }
    for(const path of NON_PUBLIC_PATHS){
      try{
        const {response}=await request(path);
        check('private path '+path,[403,404].includes(response.status),
          'expected 403/404, found '+response.status);
      }catch(error){check('private path '+path,false,error.message);}
    }
    try{
      const {data}=await request('/studio/web-app-shell.json');
      const manifest=JSON.parse(data),names=manifest.files;
      check('PWA allowlist and local import boundaries',
        manifest.version===1&&Array.isArray(names)&&names.length>=90&&
        new Set(names).size===names.length&&
        // The Service Worker is fetched and updated separately. It must NOT
        // be part of the offline shell's precached asset allowlist.
        ['app.js','engine.js','dvs-worklet.js','web-pwa.js','mobile.html','remote-mobile.js',
         'remote-peer.js','remote-protocol.js','manifest.webmanifest'].every(x=>names.includes(x))&&
        !names.includes('service-worker.js')&&
        names.every(x=>!x.includes('desktop/')&&!x.includes('.env')&&!x.includes('private')),
        'allowlisted '+(names?.length??0)+' static app assets');
      const {data:sw}=await request('/studio/service-worker.js');
      check('PWA service worker scope isolated to studio',
        sw.includes('self.registration.scope')&&/vector-studio-shell-v\d+/.test(sw),
        'Expected studio-relative cache and a versioned service worker');
    }catch(error){check('PWA validation',false,error.message);}
  }catch(error){check('public release requests',false,error.message);}
  return {origin:root.href,hosting:host,ok:errors.length===0,
    passed:checks.filter(x=>x.pass).length,failed:errors.length,
    warningCount:warnings.length,checks,errors,warnings};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const origin=process.argv[2];
  const provider=(process.argv[3]||'--provider=auto').replace(/^--provider=/,'');
  if(!origin){console.error('Usage: node scripts/check-public-release.mjs https://PUBLIC-BASE-URL/ [--provider=vercel|github-pages]');process.exitCode=2;}
  else checkPublicRelease(origin,{provider}).then(report=>{
    for(const c of report.checks)console.log((c.pass?'PASS':c.warning?'WARN':'FAIL')+' '+c.label+' · '+c.details);
    console.log('PUBLIC-DEPLOYMENT-REPORT '+JSON.stringify({origin:report.origin,hosting:report.hosting,passed:report.passed,
      failed:report.failed,warnings:report.warningCount,ok:report.ok}));
    if(!report.ok)process.exitCode=1;
  }).catch(error=>{console.error('Public verification failed:',error.message);process.exitCode=1;});
}
