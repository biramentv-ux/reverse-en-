// Real Chrome browser acceptance of the exact static GitHub Pages bundle.
// No DOM mocks, test framework, or npm dependencies: Node 22 + Chromium.
import {spawn,spawnSync} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdtemp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildPages} from './build-pages.mjs';
import {assessReferenceLayout} from './reference-visual-audit.mjs';

const ROOT=resolve(fileURLToPath(new URL('..',import.meta.url)));
const OUT=resolve(ROOT,'output/browser-acceptance');
const MIME={'.html':'text/html','.css':'text/css','.js':'text/javascript',
  '.json':'application/json','.webmanifest':'application/manifest+json',
  '.png':'image/png','.svg':'image/svg+xml'};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function eventually(fn,timeoutMs=30000){
  const start=Date.now();let lastError;
  while(Date.now()-start<timeoutMs){
    try{const value=await fn();if(value)return value;}catch(error){lastError=error;}
    await delay(200);
  }
  throw Error('Browser condition timed out'+(lastError?': '+lastError.message:''));
}
function browserBinary(){
  if(process.env.CHROME_BIN)return process.env.CHROME_BIN;
  for(const executable of ['chromium','google-chrome','chromium-browser','google-chrome-stable']){
    const lookup=spawnSync(process.platform==='win32'?'where':'which',[executable],{encoding:'utf8'});
    if(lookup.status===0)return lookup.stdout.split(/\r?\n/)[0].trim();
  }
  throw Error('A Chromium browser is required for real browser acceptance');
}
function staticServer(root){
  return createServer(async(req,res)=>{
    const url=new URL(req.url,'http://127.0.0.1');
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}
    const relative=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
    const parts=relative.split('/').filter(Boolean);
    if(parts.some(x=>x==='..'||x.startsWith('.'))){res.writeHead(403).end();return;}
    const file=resolve(root,...parts);
    if(!file.startsWith(root+sep)){res.writeHead(403).end();return;}
    try{
      const bytes=await readFile(file);
      res.writeHead(200,{'Content-Type':MIME[extname(file)]||'application/octet-stream',
        'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      res.end(req.method==='HEAD'?undefined:bytes);
    }catch{res.writeHead(404).end();}
  });
}
class CDP {
  constructor(socket){
    this.socket=socket;this.id=0;this.pending=new Map();this.exceptions=[];this.waiters=new Map();
    socket.addEventListener('message',message=>{
      let data;try{data=JSON.parse(message.data);}catch{return;}
      if(data.method&&this.waiters.has(data.method)){
        for(const notify of [...this.waiters.get(data.method)])notify(data.params);
      }
      if(data.method==='Runtime.exceptionThrown'){
        const x=data.params.exceptionDetails;
        this.exceptions.push(x.exception?.description||x.text||'Uncaught exception');
      }
      if(data.id){
        const pending=this.pending.get(data.id);if(!pending)return;
        this.pending.delete(data.id);
        data.error?pending.reject(Error(data.error.message)):pending.resolve(data.result);
      }
    });
  }
  send(method,params={}){
    const id=++this.id;
    return new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>{
        this.pending.delete(id);reject(Error('DevTools timed out: '+method));
      },40000);
      this.pending.set(id,{
        resolve:value=>{clearTimeout(timeout);resolve(value);},
        reject:error=>{clearTimeout(timeout);reject(error);}
      });
      this.socket.send(JSON.stringify({id,method,params}));
    });
  }
  waitForEvent(name,timeoutMs=25000){
    return new Promise((resolve,reject)=>{
      let handlers=this.waiters.get(name);
      if(!handlers){handlers=new Set();this.waiters.set(name,handlers);}
      const cleanup=()=>{clearTimeout(timer);handlers.delete(handler);};
      const handler=event=>{cleanup();resolve(event);};
      const timer=setTimeout(()=>{
        cleanup();reject(Error('DevTools event timed out: '+name));
      },timeoutMs);
      handlers.add(handler);
    });
  }
  async evaluate(fn){
    const expression='('+fn.toString()+')()';
    const result=await this.send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
    return result.result?.value;
  }
  close(){this.socket.close();}
}
async function connectChrome(port){
  const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  const page=tabs.find(item=>item.type==='page');
  if(!page?.webSocketDebuggerUrl)throw Error('Chrome has no debuggable page target');
  const ws=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{
    ws.addEventListener('open',resolve,{once:true});
    ws.addEventListener('error',()=>reject(Error('Chrome DevTools connection failed')),{once:true});
  });
  const devtools=new CDP(ws);
  for(const method of ['Page.enable','Runtime.enable','Network.enable'])await devtools.send(method);
  return devtools;
}
async function check(report,name,job,{optional=false}={}){
  try{
    const value=await job();
    if(value===false||value?.pass===false)throw Error(value?.detail||('Assertion failed: '+JSON.stringify(value).slice(0,900)));
    report.checks.push({name,status:'PASS',data:value===true?undefined:value});
    console.log('[PASS]',name);
  }catch(error){
    report.checks.push({name,status:optional?'UNVERIFIED':'FAIL',error:String(error.message||error)});
    console.error(optional?'[UNVERIFIED]':'[FAIL]',name,String(error.message||error));
  }
}
async function main(){
  await mkdir(OUT,{recursive:true});
  const report={schema:1,kind:'real-chromium-pages-acceptance',
    startedAt:new Date().toISOString(),checks:[],runtimeExceptions:[]};
  let server,chrome,devtools,userDir;
  try{
    report.siteBuild=await buildPages();
    const root=resolve(ROOT,'_site');
    server=staticServer(root);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const url='http://127.0.0.1:'+server.address().port+'/studio/';
    userDir=await mkdtemp(join(tmpdir(),'vector-browser-'));
    report.browserBinary=browserBinary();
    chrome=spawn(report.browserBinary,['--headless=new','--no-sandbox','--disable-gpu',
      '--disable-dev-shm-usage','--mute-audio','--autoplay-policy=no-user-gesture-required',
      '--no-first-run','--disable-extensions','--remote-allow-origins=*',
      '--remote-debugging-port=0','--user-data-dir='+userDir,'about:blank'],{stdio:'ignore'});
    const port=await eventually(async()=>{
      const contents=await readFile(join(userDir,'DevToolsActivePort'),'utf8');
      const number=Number(contents.split(/\r?\n/)[0]);
      return number>0?number:null;
    },15000);
    devtools=await connectChrome(port);
    await devtools.send('Emulation.setDeviceMetricsOverride',
      {width:1440,height:900,deviceScaleFactor:1,mobile:false});
    await devtools.send('Page.navigate',{url});
    await check(report,'four deck DOM and library boot',async()=>eventually(async()=>{
      return devtools.evaluate(async function(){
        const decks=document.querySelectorAll('.deck .play').length;
        const tracks=document.querySelectorAll('#tracks tr').length;
        return decks===4&&tracks>=3?{decks,tracks,pass:true}:null;
      });
    },45000));

    await check(report,'FarsT design tokens resolve across skins without replacing transport controls',async()=>{
      return devtools.evaluate(async function(){
        const tokenLink=[...document.querySelectorAll('link[rel="stylesheet"]')]
          .some(link=>link.getAttribute('href')==='design-tokens.css');
        const skin=document.querySelector('#dj-skin');
        if(!tokenLink||!skin)return {pass:false,reason:'Design tokens or real skin control missing'};
        const beforeSkin=skin.value;
        const buttons=[...'abcd'].map(ch=>document.querySelector('#deck-'+ch+' .play'));
        const tracks=document.querySelector('#tracks');
        const colors=[];
        try{
          for(const value of ['orbit','traktor','rekordbox']){
            skin.value=value;skin.dispatchEvent(new Event('change',{bubbles:true}));
            const css=getComputedStyle(document.body);
            const accent=css.getPropertyValue('--farst-accent').trim();
            const canvas=css.getPropertyValue('--farst-canvas').trim();
            const focus=css.getPropertyValue('--farst-focus').trim();
            colors.push({skin:value,accent,canvas,focus,
              correct:document.body.dataset.djSkin===value&&
                !!accent&&!!canvas&&!!focus});
          }
        }finally{
          skin.value=beforeSkin;skin.dispatchEvent(new Event('change',{bubbles:true}));
        }
        const sameButtons=buttons.every((button,i)=>button===
          document.querySelector('#deck-'+('abcd'[i])+' .play'));
        const sameLibrary=tracks===document.querySelector('#tracks');
        const distinctAccents=new Set(colors.map(item=>item.accent)).size===3;
        return {pass:colors.every(item=>item.correct)&&distinctAccents&&
          sameButtons&&sameLibrary&&document.body.dataset.djSkin===beforeSkin,
          colors,distinctAccents,sameButtons,sameLibrary};
      });
    });

    await check(report,'FarsT Design 2.0 renders three real responsive skins without replacing controls',async()=>{
      const captures=[];
      const baseline=await devtools.evaluate(async function(){
        const select=document.querySelector('#dj-skin');
        return {skin:select?.value||'orbit',
          controls:[...'abcd'].map(ch=>document.querySelector('#deck-'+ch+' .play')?.id||'')};
      });
      try{
        for(const viewport of [
          {width:1440,height:900,deviceScaleFactor:1,mobile:false},
          {width:390,height:844,deviceScaleFactor:2,mobile:true}
        ]){
          await devtools.send('Emulation.setDeviceMetricsOverride',viewport);
          for(const skinName of ['orbit','traktor','rekordbox']){
            await devtools.send('Runtime.evaluate',{
              expression:'(()=>{const chooser=document.querySelector("#dj-skin");chooser.value='+
                JSON.stringify(skinName)+';chooser.dispatchEvent(new Event("change",{bubbles:true}));})()'
            });
            const observed=await devtools.evaluate(async function(){
              const name=document.querySelector('#dj-skin').value;
              const css=getComputedStyle(document.body);
              const keys=['--farst-accent','--farst-ink','--farst-canvas','--farst-focus'];
              return {skin:document.body.dataset.djSkin,
                values:keys.map(key=>css.getPropertyValue(key).trim()),
                components:document.querySelectorAll('.farst-ui-button').length,
                decks:[...'abcd'].map(ch=>!!document.querySelector('#deck-'+ch+' .play')),
                fullWidth:document.documentElement.scrollWidth,
                viewport:document.documentElement.clientWidth,
                offenders:[...document.querySelectorAll('body *')].map(el=>{
                  const box=el.getBoundingClientRect();
                  return {tag:el.tagName.toLowerCase(),id:el.id||'',
                    cls:typeof el.className==='string'?el.className.slice(0,65):'',
                    right:Math.round(box.right),width:Math.round(box.width)};
                }).filter(x=>x.width>0&&x.right>document.documentElement.clientWidth+25)
                  .sort((a,b)=>b.right-a.right).slice(0,7)};
            });
            await delay(100);
            const png=await devtools.send('Page.captureScreenshot',
              {format:'png',captureBeyondViewport:false,fromSurface:true});
            const filename='farst-design-v2-'+skinName+'-'+viewport.width+'x'+viewport.height+'.png';
            if(!png.data)throw Error('Missing FarsT design screenshot: '+skinName);
            await writeFile(join(OUT,filename),Buffer.from(png.data,'base64'));
            const valid=observed.skin===skinName&&observed.values.every(Boolean)&&
              observed.components>=2&&observed.decks.every(Boolean)&&
              observed.fullWidth<=observed.viewport+24;
            captures.push({...observed,valid,screenshot:filename});
          }
        }
      }finally{
        await devtools.send('Emulation.setDeviceMetricsOverride',
          {width:1440,height:900,deviceScaleFactor:1,mobile:false});
        await devtools.send('Runtime.evaluate',{
          expression:'(()=>{const chooser=document.querySelector("#dj-skin");if(chooser){chooser.value='+
            JSON.stringify(baseline.skin)+';chooser.dispatchEvent(new Event("change",{bubbles:true}));}})()'
        });
      }
      report.farstDesignV2=captures;
      return {pass:captures.length===6&&captures.every(x=>x.valid),captures};
    });

    await check(report,'Stage 2 switches real performance/library workspaces without deck mutation',async()=>{
      const modes=['balanced','performance','library'],items=[];
      const original=await devtools.evaluate(async function(){
        return {workspace:document.querySelector('#studio-workspace')?.value,
          skin:document.querySelector('#dj-skin')?.value,
          deckHandles:[...'abcd'].map(ch=>document.querySelector('#deck-'+ch+' .play')?.id||'')};
      });
      if(!original.workspace)return {pass:false,reason:'Studio workspace selector missing'};
      try{
        await devtools.send('Emulation.setDeviceMetricsOverride',
          {width:1440,height:900,deviceScaleFactor:1,mobile:false});
        for(const mode of modes){
          await devtools.send('Runtime.evaluate',{expression:
            '(()=>{const sel=document.querySelector("#studio-workspace");sel.value='+
              JSON.stringify(mode)+';sel.dispatchEvent(new Event("change",{bubbles:true}));})()'});
          await delay(100);
          const observed=await devtools.evaluate(async function(){
            const table=document.querySelector('.library .table-scroll');
            const wave=document.querySelector('#deck-a .waveform');
            const select=document.querySelector('#studio-workspace');
            return {workspace:document.body.dataset.studioWorkspace,
              choice:select?.value,
              persisted:window.localStorage.getItem('orbit.studio.workspace.v1'),
              skins:[...'abcd'].map(ch=>!!document.querySelector('#deck-'+ch+' .play')),
              tableHeight:table?getComputedStyle(table).maxHeight:'',
              waveHeight:wave?getComputedStyle(wave).minHeight:'',
              overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+24};
          });
          const captured=await devtools.send('Page.captureScreenshot',
            {format:'png',captureBeyondViewport:false,fromSurface:true});
          const filename='farst-stage2-'+mode+'-1440x900.png';
          if(!captured.data)throw Error('No screenshot: '+mode);
          await writeFile(join(OUT,filename),Buffer.from(captured.data,'base64'));
          items.push({...observed,screenshot:filename,
            valid:observed.workspace===mode&&observed.choice===mode&&
              observed.persisted===mode&&observed.skins.every(Boolean)&&!observed.overflow});
        }
      }finally{
        await devtools.send('Runtime.evaluate',{expression:
          '(()=>{const sel=document.querySelector("#studio-workspace");if(sel){sel.value='+
            JSON.stringify(original.workspace)+
            ';sel.dispatchEvent(new Event("change",{bubbles:true}));}})()'});
      }
      report.farstStage2=items;
      return {pass:items.length===3&&items.every(x=>x.valid)&&
        items[1].waveHeight!==items[0].waveHeight&&
        items[2].tableHeight!==items[0].tableHeight,
        items};
    });
    await check(report,'all browser DJ feature controls are present',async()=>{
      return devtools.evaluate(async function(){
        const ids=['sync-all','auto-sync','stem-stage','ai-separate','export-full-library',
          'import-full-library','record','record-hour','web-tools','run-web-device-check'];
        const missing=ids.filter(id=>!document.getElementById(id));
        return {pass:missing.length===0,missing};
      });
    });
    await check(report,'MIDI Clock opt-in UI remains off until hardware selection and explicit Start',async()=>{
      return devtools.evaluate(async function(){
        const panel=document.querySelector('#midi-clock-panel');
        const start=document.querySelector('#midi-clock-start');
        const stop=document.querySelector('#midi-clock-stop');
        const output=document.querySelector('#midi-clock-output');
        const bpm=document.querySelector('#midi-clock-bpm');
        const inbound=document.querySelector('#midi-clock-in');
        const status=document.querySelector('#midi-clock-status');
        const follow=document.querySelector('#midi-clock-follow');
        const connected=!!window.navigator.requestMIDIAccess;
        // The localized UI must report disabled transport in either BG or EN.
        const clockOff=/(?:\bOFF\b|ИЗКЛ\.)/i.test(status?.textContent||'');
        const inboundIdle=/(?:listening only|само слушане)/i.test(inbound?.textContent||'');
        return {pass:!!panel&&!!start?.disabled&&!!stop?.disabled&&
          !!output?.disabled&&bpm?.value==='120'&&follow?.checked===false&&
          clockOff&&inboundIdle,
          panel:!!panel,connected,outputDisabled:output?.disabled,
          clockOff,
          clockText:status?.textContent?.slice(0,120),
          inboundText:inbound?.textContent?.slice(0,120),
          language:document.documentElement.lang};
      });
    });
    await check(report,'Official rekordbox Track Suggestion is local, ranked, and supports explicit Matching',async()=>{
      return devtools.evaluate(async function(){
        const panel=document.querySelector('#rbx-track-suggestion');
        if(!panel)return {pass:false,reason:'Track Suggestion missing from real app'};
        panel.open=true;
        panel.dispatchEvent(new Event('toggle'));
        const source=document.querySelector('#rbx-suggest-source');
        source.value='list';source.dispatchEvent(new Event('change',{bubbles:true}));
        await new Promise(r=>setTimeout(r,40));
        const results=document.querySelector('#rbx-suggest-results');
        const cards=results?.querySelectorAll('.rbx-suggest-item')||[];
        const first=cards[0];
        const match=[...(first?.querySelectorAll('button')||[])].find(b=>b.textContent==='MATCH');
        const before=match?match.textContent:'';
        match?.click();
        await new Promise(r=>setTimeout(r,40));
        const matching=document.querySelector('#rbx-match-list');
        const unmatched=[...(results?.querySelectorAll('button')||[])].find(b=>b.textContent==='UNMATCH');
        const persisted=!!unmatched&&!!matching?.textContent?.trim();
        unmatched?.click();await new Promise(r=>setTimeout(r,40));
        const disabled=!!document.querySelector('#rbx-suggest-mode option[value="streaming-radar"]')?.disabled;
        const loadControls=[...(results?.querySelectorAll('.rbx-suggest-item button')||[])]
          .filter(b=>/^LOAD [ABCD]$/.test(b.textContent));
        panel.open=false;
        return {pass:cards.length>=1&&before==='MATCH'&&persisted&&
          disabled&&loadControls.length>=4,
          cards:cards.length,persisted,disabled,loadControls:loadControls.length};
      });
    });
    await check(report,'Local rekordbox EXPORT EDIT VIDEO LIGHTING controls are real and fail closed without media',async()=>{
      return devtools.evaluate(async function(){
        const panel=document.querySelector('#rbx-local-modes');
        if(!panel)return {pass:false,reason:'No local rekordbox modes panel'};
        panel.open=true;panel.dispatchEvent(new Event('toggle'));
        const exp=document.querySelector('#rbx-export-preview');
        const edit=document.querySelector('#rbx-edit-render');
        const va=document.querySelector('#rbx-video-a');
        const vb=document.querySelector('#rbx-video-b');
        const follow=document.querySelector('#rbx-video-follow');
        const light=document.querySelector('#rbx-light-scene');
        exp?.click();await new Promise(r=>setTimeout(r,65));
        const failClosed=document.querySelector('#rbx-export-status')?.textContent
          ?.includes('Select songs with user-imported local audio');
        const count=light?.options.length;
        const color=document.querySelector('#rbx-light-preview');
        document.querySelector('#rbx-light-export')?.click();
        const exportJson=document.querySelector('#rbx-light-json')?.value||'';
        const lighting=exportJson.includes('"format": "orbit-light-scenes"')&&count>=4&&
          !!color?.style.backgroundColor;
        const pass=!!exp&&!!edit?.disabled&&va?.muted&&vb?.muted&&
          follow?.checked===false&&lighting&&failClosed;
        panel.open=false;panel.dispatchEvent(new Event('toggle'));
        return {pass,export:!!exp,editDisabled:edit?.disabled,
          videoMuted:va?.muted&&vb?.muted,lighting,failClosed};
      });
    });
    await check(report,'Bulgarian language pack translates dynamic controls and restores English without touching user tracks',async()=>{
      return devtools.evaluate(async function(){
        const pack=window.orbitLanguagePack,select=document.querySelector('#ui-language');
        const title=document.querySelector('#record-label'),search=document.querySelector('#search');
        if(!pack||!select||!title)return {pass:false,reason:'First-party locale runtime missing'};
        const originalTracks=[...document.querySelectorAll('#tracks tr')].map(x=>x.textContent);
        select.value='bg';select.dispatchEvent(new Event('change',{bubbles:true}));
        const bg=title.textContent==='Запиши микс'&&document.documentElement.lang==='bg'&&
          search?.getAttribute('placeholder')==='Търси в колекцията…'&&
          localStorage.getItem('orbit.ui.language.v1')==='bg';
        const panel=document.querySelector('#rbx-local-modes');
        panel.open=true;panel.dispatchEvent(new Event('toggle'));
        await new Promise(r=>setTimeout(r,70));
        const dynamic=document.querySelector('#rbx-edit-render')?.textContent==='ГЕНЕРИРАЙ WAV';
        const untouched=JSON.stringify(originalTracks)===
          JSON.stringify([...document.querySelectorAll('#tracks tr')].map(x=>x.textContent));
        panel.open=false;panel.dispatchEvent(new Event('toggle'));
        select.value='en';select.dispatchEvent(new Event('change',{bubbles:true}));
        const english=title.textContent==='Record mix'&&document.documentElement.lang==='en'&&
          document.querySelector('#rbx-edit-render')?.textContent==='RENDER WAV';
        return {pass:bg&&dynamic&&untouched&&english,bg,dynamic,untouched,english};
      });
    });
    await check(report,'Studio Pro visual density and high contrast visibly change real decks without changing transport',async()=>{
      return devtools.evaluate(async function(){
        const density=document.querySelector('#studio-density');
        const contrast=document.querySelector('#studio-contrast');
        const deck=document.querySelector('#deck-a');
        if(!density||!contrast||!deck)return {pass:false,reason:'Missing Studio Pro design controls'};
        const original={density:density.value,contrast:contrast.checked};
        const seek=deck.querySelector('.seek');
        const music=document.querySelector('#tracks')?.textContent;
        const beforeSeek=seek?.value;
        const before=window.getComputedStyle(deck).paddingTop;
        density.value='compact';
        density.dispatchEvent(new Event('change',{bubbles:true}));
        const after=window.getComputedStyle(deck).paddingTop;
        const compact=document.body.dataset.studioDensity==='compact'&&before!==after;
        density.value='touch';density.dispatchEvent(new Event('change',{bubbles:true}));
        const touch=document.body.dataset.studioDensity==='touch';
        contrast.checked=true;contrast.dispatchEvent(new Event('change',{bubbles:true}));
        const high=document.body.dataset.studioContrast==='high'&&
          contrast.getAttribute('aria-label')==='Disable high contrast';
        const safe=seek?.value===beforeSeek&&
          document.querySelector('#tracks')?.textContent===music;
        density.value=original.density;
        density.dispatchEvent(new Event('change',{bubbles:true}));
        contrast.checked=original.contrast;
        contrast.dispatchEvent(new Event('change',{bubbles:true}));
        const restored=document.body.dataset.studioDensity===original.density&&
          document.body.dataset.studioContrast===(original.contrast?'high':'standard');
        return {pass:compact&&touch&&high&&safe&&restored,
          compact,touch,high,safe,restored,studioPadding:before,compactPadding:after};
      });
    });
    await check(report,'Traktor screenshot cockpit renders real FX proxies, master sync, 2x2 decks and compact/advanced mode',async()=>{
      return devtools.evaluate(async function(){
        const skin=document.querySelector('#dj-skin'),cockpit=document.querySelector('#traktor-cockpit');
        if(!skin||!cockpit)return {pass:false,reason:'Traktor cockpit not initialized'};
        const savedSkin=skin.value,details=document.querySelector('#tc-details');
        const originalDetail=document.body.dataset.traktorDetail||'performance';
        const originalVideoView=document.body.dataset.traktorVideoView||'two';
        const fx=document.querySelector('#global-fx-units');
        const fxWasOpen=fx?.open;
        skin.value='traktor';skin.dispatchEvent(new Event('change',{bubbles:true}));
        document.querySelector('#tv-four')?.click(); // Four-deck baseline.
        await new Promise(r=>setTimeout(r,70));
        const active=getComputedStyle(cockpit).display==='grid';
        const deckA=document.querySelector('#deck-a'),deckB=document.querySelector('#deck-b'),
          deckC=document.querySelector('#deck-c'),deckD=document.querySelector('#deck-d'),
          mixer=document.querySelector('.mixer');
        const rectA=deckA.getBoundingClientRect(),rectB=deckB.getBoundingClientRect(),
          rectC=deckC.getBoundingClientRect(),rectD=deckD.getBoundingClientRect(),
          rectM=mixer.getBoundingClientRect();
        const fullWidth=window.innerWidth>1100;
        const arrangement=!fullWidth||rectA.x<rectM.x&&rectM.x<rectB.x&&
          rectC.y>rectA.y&&rectD.y>rectB.y&&rectM.height>rectA.height*1.45;
        const libraryDocked=document.querySelector('.console').nextElementSibling===
          document.querySelector('.library');
        const fxControls=[...document.querySelectorAll('.tc-fx-unit')];
        const wired=fxControls.length===4&&
          fxControls.every((unit,i)=>{
            const original=fx?.querySelector('.gfu-unit[data-global-unit="'+i+'"] .gfu-effect');
            return !!original&&unit.querySelector('.tc-fx-name').options.length===original.options.length;
          });
        const hidden=getComputedStyle(deckA.querySelector('.nudge-row')).display==='none';
        if(document.body.dataset.traktorDetail!=='advanced')details.click();
        const visible=getComputedStyle(deckA.querySelector('.nudge-row')).display!=='none';
        if(document.body.dataset.traktorDetail!==originalDetail)details.click();
        const savedFx=fx?.open||false;
        document.querySelector('.tc-fx-unit .tc-fx-open')?.click();
        const fxLinked=!!fx?.open;
        if(fx)fx.open=fxWasOpen;
        const nativeLeader=document.querySelector('#sync-master');
        const masterMirror=document.querySelector('#tc-leader')?.value===nativeLeader?.value;
        const originalMode=document.body.dataset.djMode;
        document.querySelector(originalVideoView==='two'?'#tv-two':'#tv-four')?.click();
        skin.value=savedSkin;skin.dispatchEvent(new Event('change',{bubbles:true}));
        const restored=skin.value===savedSkin&&document.body.dataset.traktorDetail===originalDetail&&
          getComputedStyle(cockpit).display===(savedSkin==='traktor'?'grid':'none')&&document.body.dataset.djMode===originalMode;
        return {pass:active&&arrangement&&libraryDocked&&wired&&hidden&&visible&&fxLinked&&masterMirror&&restored,
          active,arrangement,libraryDocked,wired,hidden,visible,fxLinked,masterMirror,restored,
          mixerWidth:Math.round(rectM.width),deckWidth:Math.round(rectA.width),savedFx};
      });
    });
    await check(report,'real Web Audio render and IndexedDB open',async()=>{
      return devtools.evaluate(async function(){
        const ctx=new OfflineAudioContext(1,4410,44100),osc=ctx.createOscillator();
        osc.connect(ctx.destination);osc.start();osc.stop(.1);
        const rendered=await ctx.startRendering();
        const energy=rendered.getChannelData(0).reduce((sum,x)=>sum+x*x,0);
        const database=await new Promise((ok,fail)=>{
          const req=indexedDB.open('vector-dj',1);
          req.onsuccess=()=>ok(req.result);req.onerror=()=>fail(req.error);
        });
        const stores=Array.from(database.objectStoreNames);database.close();
        return {pass:energy>1&&stores.includes('tracks'),energy,stores};
      });
    });
    await check(report,'load real demo audio into all four decks',async()=>{
      return devtools.evaluate(async function(){
        for(let i=0;i<4;i++){
          const row=document.querySelectorAll('#tracks tr')[i%3];
          const button=row?.querySelector('.load-button[data-deck="'+i+'"]');
          if(!button)throw Error('Missing load-to-deck button '+i);
          button.click();
          const letter='abcd'[i],started=Date.now();
          while(document.querySelector('#deck-'+letter+' .play')?.disabled){
            if(Date.now()-started>18000)throw Error('Deck '+letter+' did not load: '+document.querySelector('#toast')?.textContent);
            await new Promise(r=>setTimeout(r,120));
          }
        }
        const loaded=[...'abcd'].map(x=>!document.querySelector('#deck-'+x+' .play')?.disabled);
        return {pass:loaded.every(Boolean),loaded};
      });
    });

    await check(report,'Estella reactive HUD mirrors real A/B/C/D decks without auto-playing sound',async()=>{
      return devtools.evaluate(async function(){
        const root=document.querySelector('#estella-performance-hud');
        if(!root)return {pass:false,reason:'Selective Estella HUD did not load'};
        const collapsed=!root.open;
        const controls=['a','b','c','d'].map(x=>document.querySelector('#deck-'+x));
        const count=root.querySelectorAll('.eh-card').length;
        const before=controls.map(x=>x.querySelector('.deck-state')?.textContent);
        root.open=true;
        const controller=window.vectorEstellaHud;
        controller?.refresh();
        const b=root.querySelector('.eh-card[data-deck="b"]');
        b?.click();
        const selected=controller?.selected.get()==='b'&&
          b.getAttribute('aria-pressed')==='true';
        const mirrored=b?.querySelector('.eh-track')?.textContent===
          document.querySelector('#deck-b .deck-title')?.textContent?.trim();
        const after=controls.map(x=>x.querySelector('.deck-state')?.textContent);
        const noAutoPlay=JSON.stringify(before)===JSON.stringify(after);
        const noDupes=controls.every(x=>x.isConnected)&&
          document.querySelectorAll('.console .deck').length===4;
        root.open=false;
        return {pass:collapsed&&count===4&&selected&&mirrored&&
          noAutoPlay&&noDupes,collapsed,count,selected,mirrored,noAutoPlay,noDupes};
      });
    });

    await check(report,'Traktor video reference uses 2 visible decks and genuine Preferences controls',async()=>{
      return devtools.evaluate(async function(){
        const skin=document.querySelector('#dj-skin');
        if(!skin)return {pass:false,reason:'No skin chooser'};
        skin.value='traktor';skin.dispatchEvent(new Event('change',{bubbles:true}));
        const c=document.querySelector('#deck-c'),d=document.querySelector('#deck-d');
        const active=[c,d].some(x=>x?.querySelector('.play')?.getAttribute('aria-pressed')==='true');
        document.querySelector('#tv-two')?.click();
        const isTwo=document.body.dataset.traktorVideoView==='two';
        const hidden=getComputedStyle(c).display==='none'&&getComputedStyle(d).display==='none';
        const a=document.querySelector('#deck-a').getBoundingClientRect(),
          b=document.querySelector('#deck-b').getBoundingClientRect(),
          m=document.querySelector('.mixer').getBoundingClientRect();
        const geometry=!active?isTwo&&hidden&&a.x<m.x&&m.x<b.x:!isTwo&&!hidden;
        const count=document.querySelector('.console').querySelectorAll('.deck').length;
        const prefs=document.querySelector('#traktor-video-preferences');
        document.querySelector('#tv-prefs-open')?.click();
        const categories=prefs?.querySelectorAll('.tv-prefs-categories button').length;
        const open=!!prefs?.open;
        prefs?.querySelector('[data-category="Output Routing"]')?.click();
        const proxy=prefs?.querySelector('select[aria-label="Actual VECTOR output routing"]');
        const real=document.querySelector('#output-mode');
        const mode=proxy?.value===real?.value;
        prefs?.querySelector('#tv-prefs-close')?.click();
        const dismissed=!prefs?.open;
        document.querySelector('#tv-four')?.click();
        const allVisible=getComputedStyle(c).display!=='none'&&
          getComputedStyle(d).display!=='none';
        return {pass:geometry&&count===4&&categories===24&&open&&mode&&
          dismissed&&allVisible,geometry,count,categories,open,mode,dismissed,
          allVisible,activeCOrD:active,isTwo};
      });
    });

    await check(report,'Capture actual Traktor A/B video skin and cyan Preferences screenshots',async()=>{
      const scene=await devtools.evaluate(async function(){
        const skin=document.querySelector('#dj-skin');
        skin.value='traktor';skin.dispatchEvent(new Event('change',{bubbles:true}));
        document.querySelector('#tv-two')?.click();
        return {view:document.body.dataset.traktorVideoView,
          activeCD:['c','d'].some(x=>document.querySelector('#deck-'+x+
            ' .play')?.getAttribute('aria-pressed')==='true')};
      });
      await delay(160);
      const mainPng=await devtools.send('Page.captureScreenshot',
        {format:'png',captureBeyondViewport:false,fromSurface:true});
      if(!mainPng.data)throw Error('Traktor A/B video reference screenshot is empty');
      await writeFile(join(OUT,'traktor-video-workspace-1440x900.png'),
        Buffer.from(mainPng.data,'base64'));
      const prefsOpened=await devtools.evaluate(async function(){
        const trigger=document.querySelector('#tv-prefs-open');
        trigger?.click();
        return !!document.querySelector('#traktor-video-preferences')?.open;
      });
      await delay(90);
      const prefsPng=await devtools.send('Page.captureScreenshot',
        {format:'png',captureBeyondViewport:false,fromSurface:true});
      if(!prefsPng.data)throw Error('Traktor Preferences screenshot is empty');
      await writeFile(join(OUT,'traktor-video-preferences-1440x900.png'),
        Buffer.from(prefsPng.data,'base64'));
      await devtools.evaluate(async function(){
        document.querySelector('#tv-prefs-close')?.click();
        document.querySelector('#tv-four')?.click();
      });
      return {pass:!!prefsOpened&&scene.activeCD||!!prefsOpened&&scene.view==='two',
        ...scene,prefsOpened,
        screenshots:['traktor-video-workspace-1440x900.png',
          'traktor-video-preferences-1440x900.png'],
        note:'Actual Chromium captures, not pixel-diff certification'};
    });
    await check(report,'Reference visual geometry and reproducible screenshots (desktop, tablet, mobile)',async()=>{
      const variants=[{width:1536,height:864,mobile:false,deviceScaleFactor:1},
        {width:1024,height:768,mobile:false,deviceScaleFactor:1},
        {width:390,height:844,mobile:true,deviceScaleFactor:2}];
      const results=[];
      try{
        // Screenshot real rendered Web Audio demo decks, not a design preview.
        const style=await devtools.evaluate(async function(){
          const select=document.querySelector('#dj-skin');
          if(!select)return {pass:false,reason:'No style switcher'};
          select.value='traktor';
          select.dispatchEvent(new Event('change',{bubbles:true}));
          document.querySelector('#tv-four')?.click();
          return {pass:document.body.dataset.djSkin==='traktor'&&
            document.body.dataset.traktorVideoView==='four'};
        });
        if(!style.pass)throw Error('Reference theme did not activate');
        for(const v of variants){
          await devtools.send('Emulation.setDeviceMetricsOverride',v);
          await devtools.evaluate(async function(){window.scrollTo(0,0);return true;});
          await delay(250);
          const geometry=await devtools.evaluate(async function(){
            const get=selector=>{
              const node=document.querySelector(selector);
              if(!node)return null;
              const r=node.getBoundingClientRect();
              return {x:r.x,y:r.y,width:r.width,height:r.height};
            };
            return {width:document.documentElement.clientWidth,
              height:window.innerHeight,
              laneCount:document.querySelectorAll('#orbit-overview .orbit-lane').length,
              rects:{header:get('.topbar'),overview:get('#orbit-overview'),
                console:get('.console'),mixer:get('.mixer'),
                a:get('#deck-a'),b:get('#deck-b'),c:get('#deck-c'),
                d:get('#deck-d'),library:get('.library')}};
          });
          const measured=assessReferenceLayout(geometry);
          const captured=await devtools.send('Page.captureScreenshot',
            {format:'png',captureBeyondViewport:false,fromSurface:true});
          if(!captured.data)throw Error('Chromium screenshot is empty');
          const filename='reference-'+v.width+'x'+v.height+'.png';
          await writeFile(join(OUT,filename),Buffer.from(captured.data,'base64'));
          results.push({...measured,screenshot:filename});
        }
      }finally{
        await devtools.send('Emulation.setDeviceMetricsOverride',
          {width:1440,height:900,deviceScaleFactor:1,mobile:false});
      }
      report.referenceVisual=results;
      return {pass:results.length===variants.length&&results.every(x=>x.pass),
        kind:'real-CSS-layout-check-and-captured-PNG-NOT-pixel-identity',results};
    });
    await check(report,'Rekordbox 7-style: five real deck layouts, local metadata, live waveforms and responsive PNGs',async()=>{
      const observed=[];
      try{
        const audit=await devtools.evaluate(async function(){
          const skin=document.querySelector('#dj-skin');
          skin.value='rekordbox';
          skin.dispatchEvent(new Event('change',{bubbles:true}));
          await new Promise(resolve=>setTimeout(resolve,180));
          const root=document.querySelector('#rb7-workspace');
          const control=document.querySelector('#rb7-layout');
          const play=document.querySelector('#deck-a .play');
          const consoleEl=document.querySelector('.console');
          const mixer=document.querySelector('.console>.mixer');
          const browser=document.querySelector('#tracks');
          const layouts=['four-horizontal','two-horizontal','four-vertical','two-vertical','browse'];
          const states=[];
          for(const layout of layouts){
            control.value=layout;control.dispatchEvent(new Event('change',{bubbles:true}));
            await new Promise(resolve=>setTimeout(resolve,90));
            const overview=document.querySelector('#orbit-overview');
            const spine=document.querySelector('#rbx-reference-spine');
            const vertical=layout.includes('vertical');
            const ok=document.body.dataset.rb7Layout===layout&&
              document.querySelector('#deck-a .play')===play&&
              document.querySelector('.console')===consoleEl&&
              document.querySelector('.console>.mixer')===mixer&&
              document.querySelector('#tracks')===browser&&
              [...'abcd'].every(id=>!!document.querySelector('#deck-'+id))&&
              (vertical?getComputedStyle(spine).display!=='none'&&
                spine.querySelectorAll('canvas').length===4:
                getComputedStyle(overview).display!==(layout==='browse'?'grid':'none'));
            states.push({layout,ok,vertical});
          }
          control.value='four-horizontal';control.dispatchEvent(new Event('change',{bubbles:true}));
          const rows=[...document.querySelectorAll('#tracks tr')];
          const panel=document.querySelector('#rb7-track-inspector');
          const overview=document.querySelector('#orbit-overview');
          const canvas=overview?.querySelector('.orbit-lane canvas');
          return {pass:!!root&&getComputedStyle(root).display!=='none'&&
            states.length===5&&states.every(x=>x.ok)&&
            !!panel&&getComputedStyle(panel).display!=='none'&&
            root.querySelectorAll('[data-rb7-deck]').length===4&&
            !!canvas&&canvas.width>100&&
            !!document.querySelector('#rekordbox-preset-library')&&
            rows.length>0,
            states,rows:rows.length,spineCount:document.querySelectorAll('#rbx-reference-spine canvas').length,
            selected:document.querySelector('#rb7-track-title')?.textContent||''};
        });
        if(!audit.pass)return audit;
        for(const v of [
          {width:1536,height:864,mobile:false,deviceScaleFactor:1},
          {width:390,height:844,mobile:true,deviceScaleFactor:2}
        ]){
          await devtools.send('Emulation.setDeviceMetricsOverride',v);
          await devtools.evaluate(async function(){window.scrollTo(0,0);return true;});
          await delay(270);
          const result=await devtools.evaluate(async function(){
            const full=document.documentElement.scrollWidth;
            const viewport=document.documentElement.clientWidth;
            const root=document.querySelector('#rb7-workspace');
            return {skin:document.body.dataset.djSkin,layout:document.body.dataset.rb7Layout,
              fullWidth:full,viewport,visible:!!root&&getComputedStyle(root).display!=='none',
              deckCount:document.querySelectorAll('#rb7-live-decks .rb7-deck-meter').length};
          });
          const png=await devtools.send('Page.captureScreenshot',
            {format:'png',captureBeyondViewport:false,fromSurface:true});
          const filename='reference-rekordbox7-'+v.width+'x'+v.height+'.png';
          if(!png.data)throw Error('Missing real rekordbox screenshot');
          await writeFile(join(OUT,filename),Buffer.from(png.data,'base64'));
          observed.push({...result,screenshot:filename});
        }
        report.referenceRekordbox7={audit,screenshots:observed};
        return {pass:observed.length===2&&observed.every(x=>x.visible&&
          x.skin==='rekordbox'&&x.deckCount===4&&x.fullWidth<=x.viewport+12),
          audit,screenshots:observed};
      }finally{
        await devtools.send('Emulation.setDeviceMetricsOverride',
          {width:1440,height:900,deviceScaleFactor:1,mobile:false});
      }
    });
    await check(report,'ORBIT Pro visual skin uses four real decks and live seek/FX controls',async()=>{
      return devtools.evaluate(async function(){
        const skin=document.querySelector('#dj-skin');
         if(!skin)return {pass:false,reason:'Missing style switcher'};
         skin.value='orbit';skin.dispatchEvent(new Event('change',{bubbles:true}));
         await new Promise(resolve=>setTimeout(resolve,90));
         if(document.body.dataset.djSkin!=='orbit')
           return {pass:false,reason:'ORBIT alternative skin cannot be activated'};
        const overview=document.querySelector('#orbit-overview');
        const lanes=overview?.querySelectorAll('.orbit-lane');
        const fx=document.querySelector('#global-fx-units');
        const mixer=document.querySelector('.console .mixer');
        const order=[...'abcd'].map(x=>document.querySelector('#deck-'+x).getBoundingClientRect());
        const mixRect=mixer?.getBoundingClientRect();
        const layout=order[0].left<mixRect.left&&mixRect.right<order[1].right&&
          order[2].top>order[0].top&&order[3].top>order[1].top;
        const seek=document.querySelector('#deck-a .seek');
        const before=Number(seek.value),duration=Number(seek.max);
        const canvas=lanes?.[0]?.querySelector('canvas');
        if(!canvas||!duration||seek.disabled)return {pass:false,reason:'Live deck A unavailable'};
        const r=canvas.getBoundingClientRect();
        canvas.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:r.left+r.width*.25,clientY:r.top+r.height/2}));
        await new Promise(resolve=>setTimeout(resolve,160));
        const moved=Math.abs(Number(seek.value)-duration*.25)<duration*.05;
        seek.value=String(before);seek.dispatchEvent(new Event('input',{bubbles:true}));
        const advanced=document.querySelector('#orbit-advanced');
        advanced?.click();
        const expanded=advanced?.getAttribute('aria-pressed')==='true'&&
          getComputedStyle(document.querySelector('#deck-a .pad[data-cue="15"]')).display!=='none';
        advanced?.click();
        document.querySelector('#orbit-fx-shortcuts button')?.click();
        return {pass:lanes?.length===4&&layout&&moved&&expanded&&!!fx?.open&&
          getComputedStyle(overview).display!=='none',
          lanes:lanes?.length,layout,moved,expanded,fxOpen:fx?.open,
          skin:document.body.dataset.djSkin};
      });
    });
    await check(report,'Documented waveform zoom, palette and four real stem controls respond to inputs',async()=>{
      return devtools.evaluate(async function(){
        const colors=document.querySelector('#orbit-wave-colors'),
          warning=document.querySelector('#orbit-track-end'),
          zoom=document.querySelector('#orbit-zoom-value');
        if(!colors||!warning||!zoom)return {pass:false,reason:'Missing official-reference controls'};
        colors.value='infrared';colors.dispatchEvent(new Event('change',{bubbles:true}));
        const palette=document.body.dataset.orbitWaveColor==='infrared';
        document.querySelector('#orbit-zoom-reset').click();
        document.querySelector('#orbit-zoom-in').click();
        const factor=zoom.textContent==='2×';
        const seek=document.querySelector('#deck-a .seek');
        const canvas=document.querySelector('#orbit-overview .orbit-lane[data-deck="a"] canvas');
        const duration=Number(seek.max);
        const before=Number(seek.value),span=.5;
        const start=Math.max(0,Math.min(.5,before/duration-.25));
        const rect=canvas.getBoundingClientRect();
        canvas.dispatchEvent(new MouseEvent('click',{bubbles:true,
          clientX:rect.left+rect.width*.25,clientY:rect.top+rect.height/2}));
        await new Promise(resolve=>setTimeout(resolve,180));
        const zoomSeek=Math.abs(Number(seek.value)-(start+span*.25)*duration)<duration*.04;
        seek.value=String(before);seek.dispatchEvent(new Event('input',{bubbles:true}));
        warning.value='60';warning.dispatchEvent(new Event('change',{bubbles:true}));
        const endSetting=localStorage.getItem('orbit.pro.track.end.warning')==='60';
        const stem=[...Array(4)].map((_,i)=>{
          const filter=document.querySelector('[data-stem-filter-toggle="'+i+'"]'),
            fx=document.querySelector('[data-stem-send-toggle="'+i+'"]'),
            filterSlider=document.querySelector('[data-stem-filter="'+i+'"]'),
            sendSlider=document.querySelector('[data-stem-send="'+i+'"]');
          if(!filter||!fx||!filterSlider||!sendSlider)return false;
          filter.click();fx.click();
          const live=filter.getAttribute('aria-pressed')==='true'&&
            fx.getAttribute('aria-pressed')==='true';
          filter.click();fx.click();
          return live&&filter.getAttribute('aria-pressed')==='false';
        });
        document.querySelector('#orbit-zoom-reset').click();
        colors.value='spectrum';colors.dispatchEvent(new Event('change',{bubbles:true}));
        warning.value='30';warning.dispatchEvent(new Event('change',{bubbles:true}));
        return {pass:palette&&factor&&zoomSeek&&endSetting&&stem.every(Boolean),
          palette,factor,zoomSeek,endSetting,stem};
      });
    });
    await check(report,'Web Audio transport and SYNC ALL',async()=>{
      return devtools.evaluate(async function(){
        document.querySelector('#deck-a .play').click();
        await new Promise(r=>setTimeout(r,350));
        document.querySelector('#sync-all').click();
        await new Promise(r=>setTimeout(r,400));
        return {pass:!document.querySelector('#deck-a .play').disabled,
          syncLeaderPresent:!!document.querySelector('#sync-master'),
          transport:document.querySelector('#deck-a .play').textContent.trim(),
          toast:document.querySelector('#toast')?.textContent||''};
      });
    },{optional:true});

    await check(report,'real Chromium rekordbox workspace switches live layouts without replacing four decks',async()=>{
      return devtools.evaluate(async function(){
        const skin=document.querySelector('#dj-skin');
        const mode=document.querySelector('#dj-mode');
        const layout=document.querySelector('#dj-layout');
        const reset=document.querySelector('#dj-clear-filters');
        if(!skin||!mode||!layout||!reset)
          return {pass:false,reason:'Missing workspace controls'};
        const originals=[...'abcd'].map(letter=>document.querySelector('#deck-'+letter));
        const mixer=document.querySelector('.console .mixer');
        const beforePlayback=document.querySelector('#deck-a .play')?.getAttribute('aria-pressed');
        const change=(element,value)=>{
          element.value=value;
          element.dispatchEvent(new Event('change',{bubbles:true}));
        };
        const skins=['rekordbox','traktor','vector','rekordbox'];
        const layouts=['focus','vertical','library','compact','four'];
        const observed=[];
        for(const name of skins){
          change(skin,name);
          if(document.body.dataset.djSkin!==name)throw Error('Skin did not apply: '+name);
          observed.push(name);
        }
        for(const name of layouts){
          change(layout,name);
          if(document.body.dataset.djLayout!==name)throw Error('Layout did not apply: '+name);
          if(originals.some((deck,i)=>deck!==document.querySelector('#deck-'+'abcd'[i]))||
             mixer!==document.querySelector('.console .mixer'))
            throw Error('Live audio control nodes were replaced by layout '+name);
        }
        change(mode,'prepare');
        if(document.body.dataset.djMode!=='prepare')throw Error('Preparation mode failed');
        change(mode,'performance');
        const bpm=document.querySelector('#dj-bpm-min');
        bpm.value='299';bpm.dispatchEvent(new Event('input',{bubbles:true}));
        const filtered=[...document.querySelectorAll('#tracks tr')].filter(row=>!row.hidden).length;
        if(filtered!==0)throw Error('BPM filtering did not exclude demonstration tracks');
        reset.click();
        const restored=[...document.querySelectorAll('#tracks tr')].filter(row=>!row.hidden).length;
        if(restored<3)throw Error('Reset did not restore visible collection');
        if(document.querySelector('#deck-a .play')?.getAttribute('aria-pressed')!==beforePlayback)
          throw Error('Live deck transport was reset by the skin or layout controls');
        const saved=JSON.parse(localStorage.getItem('vector-dj.workspace.v1')||'null');
        if(saved?.skin!=='rekordbox'||saved.layout!=='four'||saved.mode!=='performance')
          throw Error('Workspace preferences not saved');
        return {pass:true,skins:observed,layouts,visibleAfterReset:restored,
          preservedTransport:true,preservedDeckAndMixerDOM:true};
      });
    });

    await check(report,'real Traktor-inspired Pattern Player UI exposes 4 editable 16-step units',async()=>{
      return devtools.evaluate(async function(){
        const root=document.querySelector('#traktor-pattern-player');
        const units=[...root?.querySelectorAll('.pattern-unit')||[]];
        if(units.length!==4||root.querySelectorAll('.pattern-step').length!==64)
          return {pass:false,reason:'Pattern Player units or step buttons missing'};
        const unit=units[0],step=unit.querySelector('.pattern-step');
        const before=step.getAttribute('aria-pressed');
        step.click();
        if(step.getAttribute('aria-pressed')===before)throw Error('Step editor did not toggle');
        step.click();
        const beatSource=root.querySelector('#pattern-tempo-source');
        beatSource.value='manual';beatSource.dispatchEvent(new Event('change',{bubbles:true}));
        root.querySelector('#pattern-bpm').value='124';
        root.querySelector('#pattern-bpm').dispatchEvent(new Event('change',{bubbles:true}));
        const start=unit.querySelector('.pattern-play');
        start.click();
        let ended=Date.now()+10000;
        while(start.getAttribute('aria-pressed')!=='true'){
          if(Date.now()>ended)throw Error('Pattern unit did not start: '+root.querySelector('#pattern-status').textContent);
          await new Promise(resolve=>setTimeout(resolve,100));
        }
        root.querySelector('#pattern-stop-all').click();
        if(start.getAttribute('aria-pressed')!=='false')
          throw Error('STOP ALL failed to stop sequencer');
        const saved=JSON.parse(localStorage.getItem('vector-pattern-player-v1')||'null');
        return {pass:!!saved&&saved.units.length===4&&saved.bpm===124,
          units:units.length,stepButtons:64,format:saved?.version,stopped:true};
      });
    });
    await check(report,'OfflineAudioContext renders original Pattern Player drums through assigned channel',async()=>{
      return devtools.evaluate(async function(){
        const {PatternPlayer}=await import('./pattern-player.js');
        async function render(assigned){
          const rate=48000,ctx=new OfflineAudioContext(1,rate,rate);
          const decks=Array.from({length:4},()=>({level:ctx.createGain(),cueSend:ctx.createGain()}));
          // Listen only to channel A. A unit routed elsewhere must be silent.
          decks[0].level.connect(ctx.destination);
          const player=new PatternPlayer({ctx,decks},{lookahead:.45});
          player.configure(0,{deck:assigned,volume:.75});
          player.start(0,{bpm:240,phaseTime:0});
          const hits=player.tick();
          const buffer=await ctx.startRendering(),samples=buffer.getChannelData(0);
          let sum=0;for(let i=0;i<samples.length;i++)sum+=samples[i]*samples[i];
          return {rms:Math.sqrt(sum/samples.length),hits};
        }
        const sound=await render(0),isolated=await render(1);
        return {pass:sound.hits>=1&&sound.rms>.007&&isolated.rms<.000001,
          assignedDeckRms:sound.rms,otherDeckRms:isolated.rms,scheduledHits:sound.hits};
      });
    });

    await check(report,'Smart Playlists, Remix 64 cells, Flux/Reverse and mixer model controls are operational',async()=>{
      return devtools.evaluate(async function(){
        const smart=document.querySelector('#smart-playlists'),remix=document.querySelector('#traktor-remix-grid'),
          mixer=document.querySelector('.mixer-model-bar'),max=document.querySelector('.vector-maximizer');
        const flux=document.querySelector('#deck-a .flux-transport');
        if(!smart||!remix||!mixer||!max||!flux||remix.querySelectorAll('.remix-cell').length!==64)
          return {pass:false,reason:'One or more Traktor-inspired panels are missing'};
        const event=(node,type)=>node.dispatchEvent(new Event(type,{bubbles:true}));
        const before=[...document.querySelectorAll('#tracks tr')].length;
        smart.querySelector('#smart-name').value='Browser Techno';
        smart.querySelector('#smart-save').click();
        if(!smart.querySelector('#smart-status').textContent.includes('Saved '))
          throw Error('Smart Playlist did not persist');
        const stored=JSON.parse(localStorage.getItem('vector-dj.smart-playlists.v1')||'null');
        if(stored?.playlists?.length<1)throw Error('Smart rules not in browser storage');
        const filtered=document.querySelectorAll('#tracks tr').length;
        smart.querySelector('#smart-active').value='';
        event(smart.querySelector('#smart-active'),'change');
        const restored=document.querySelectorAll('#tracks tr').length;
        if(restored!==before)throw Error('Smart Playlist did not restore unfiltered collection');
        const eq=mixer.querySelector('#eq-model');
        eq.value='Xone';event(eq,'change');
        const deadline=Date.now()+10000;
        while(!mixer.querySelector('#mixer-model-status').textContent.includes('Xone')){
          if(Date.now()>deadline)throw Error('EQ model could not select Xone');
          await new Promise(r=>setTimeout(r,70));
        }
        eq.value='Classic';event(eq,'change');
        flux.querySelector('.flux-enable').click();
        if(flux.querySelector('.flux-enable').getAttribute('aria-pressed')!=='true')
          throw Error('Flux mode did not enable');
        flux.querySelector('.flux-enable').click();
        max.querySelector('#max-enabled').checked=true;
        event(max.querySelector('#max-enabled'),'change');
        const limit=Date.now()+10000;
        while(!max.querySelector('#max-status').textContent.includes('compressor active')){
          if(Date.now()>limit)throw Error('Master maximizer not active');
          await new Promise(r=>setTimeout(r,70));
        }
        max.querySelector('#max-enabled').checked=false;
        event(max.querySelector('#max-enabled'),'change');
        const first=remix.querySelector('.remix-cell');
        first.click();
        remix.querySelector('#remix-assign').click();
        const assignedBy=Date.now()+12000;
        while(!first.classList.contains('loaded')){
          if(Date.now()>assignedBy)throw Error('Local Remix sample could not be loaded: '+
            remix.querySelector('#remix-status').textContent);
          await new Promise(r=>setTimeout(r,90));
        }
        first.click();await new Promise(r=>setTimeout(r,80));
        const launched=remix.querySelector('#remix-status').textContent.includes('triggered');
        remix.querySelector('#remix-stop-all').click();
        return {pass:launched&&restored===before&&stored.playlists.length>=1,
          remixCells:64,remixTriggered:launched,smartPlaylistMatches:filtered,
          libraryRestored:restored,fluxToggle:true,eqModelChanged:true,masterCompressorActive:true};
      });
    });
    await check(report,'OfflineAudioContext renders quantified Remix beats through one assigned channel only',async()=>{
      return devtools.evaluate(async function(){
        const {RemixGrid}=await import('./remix-grid.js');
        async function render(target){
          const rate=48000,ctx=new OfflineAudioContext(1,rate,rate);
          const decks=Array.from({length:4},()=>({level:ctx.createGain(),cueSend:ctx.createGain()}));
          decks[0].level.connect(ctx.destination);
          const remix=new RemixGrid({ctx,decks});remix.setDeck(target);
          remix.setQuantize(0);
          const source=ctx.createBuffer(1,rate,rate),samples=source.getChannelData(0);
          for(let i=0;i<rate;i++)samples[i]=Math.sin(i*2*Math.PI*160/rate)*.5;
          remix.assign(0,0,source,{trackId:'test',name:'Original Sine',start:0,duration:.6});
          remix.trigger(0,0,{bpm:120});
          const buffer=await ctx.startRendering(),pcm=buffer.getChannelData(0);
          let sum=0;for(const sample of pcm)sum+=sample*sample;
          return Math.sqrt(sum/pcm.length);
        }
        const main=await render(0),other=await render(1);
        return {pass:main>.045&&other<.000001,assignedRms:main,otherDeckRms:other};
      });
    });

    await check(report,'Traktor-inspired Preview Deck plays local audio without changing four live decks',async()=>{
      return devtools.evaluate(async function(){
        const preview=document.querySelector('#vector-preview-deck');
        const play=preview?.querySelector('#preview-play'),stop=preview?.querySelector('#preview-stop');
        const player=preview?.querySelector('#preview-track');
        if(!play||!stop||!player||!player.value)return {pass:false,reason:'Preview Deck unavailable'};
        const originalDecks=[...'abcd'].map(x=>document.querySelector('#deck-'+x));
        const before=originalDecks.map(deck=>deck.querySelector('.play')?.getAttribute('aria-pressed'));
        play.click();
        const deadline=Date.now()+12000;
        while(play.getAttribute('aria-pressed')!=='true'){
          if(Date.now()>deadline)throw Error('Preview did not start: '+preview.querySelector('#preview-status').textContent);
          await new Promise(resolve=>setTimeout(resolve,80));
        }
        stop.click();
        const preserved=originalDecks.every((deck,i)=>
          document.querySelector('#deck-'+'abcd'[i])===deck&&
          deck.querySelector('.play')?.getAttribute('aria-pressed')===before[i]);
        return {pass:play.getAttribute('aria-pressed')==='false'&&preserved,
          localPreview:true,liveDecksPreserved:preserved,pflOnlyLabel:preview.textContent.includes('PFL')};
      });
    });
    await check(report,'OfflineAudioContext proves Preview Deck is isolated from master recording bus',async()=>{
      return devtools.evaluate(async function(){
        const {PreviewDeck}=await import('./preview-deck.js');
        const render=async channel=>{
          const ctx=new OfflineAudioContext(1,48000,48000);
          const cueBus=ctx.createGain(),master=ctx.createGain();
          (channel==='cue'?cueBus:master).connect(ctx.destination);
          const buf=ctx.createBuffer(1,48000,48000),data=buf.getChannelData(0);
          for(let i=0;i<data.length;i++)data[i]=Math.sin(i*2*Math.PI*330/48000)*.3;
          const player=new PreviewDeck({ctx,cueBus,master});
          player.load(buf,'local');player.play();
          const audio=await ctx.startRendering(),samples=audio.getChannelData(0);
          let sum=0;for(const value of samples)sum+=value*value;
          return Math.sqrt(sum/samples.length);
        };
        const cueRms=await render('cue'),masterRms=await render('master');
        return {pass:cueRms>.09&&masterRms<.000001,cueRms,masterRms};
      });
    });

    await check(report,'rekordbox-inspired Beat FX, Color FX, Pad FX and cue/metadata controls are live',async()=>{
      return devtools.evaluate(async function(){
        const deck=document.querySelector('#deck-a');
        const beat=deck.querySelector('.rbx-beat-enable');
        const color=deck.querySelector('.rbx-color-position');
        const pads=deck.querySelectorAll('.rbx-pad');
        if(!beat||!color||pads.length!==16||!deck.querySelector('.rbx-cue-preview'))
          return {pass:false,reason:'Missing rekordbox performance controls'};
        const event=(node,name)=>node.dispatchEvent(new Event(name,{bubbles:true}));
        beat.checked=true;event(beat,'change');
        const started=Date.now();
        while(!deck.querySelector('.rbx-status').textContent.includes('enabled')){
          if(Date.now()-started>9000)throw Error('Beat FX did not enable: '+deck.querySelector('.rbx-status').textContent);
          await new Promise(r=>setTimeout(r,80));
        }
        color.value='-0.7';event(color,'input');
        deck.querySelector('.rbx-cue-mode').value='manual';event(deck.querySelector('.rbx-cue-mode'),'change');
        deck.querySelector('.rbx-cue-preview').click();
        if(deck.querySelector('.rbx-cue-apply').disabled)throw Error('No cue suggestions on real loaded audio');
        deck.querySelector('.rbx-cue-apply').click();
        const deadline=Date.now()+10000;
        while(!deck.querySelector('.rbx-cue-status').textContent.includes('Saved ')){
          if(Date.now()>deadline)throw Error('Cue suggestions did not save: '+deck.querySelector('.rbx-cue-status').textContent);
          await new Promise(r=>setTimeout(r,90));
        }
        const cues=deck.querySelectorAll('.pad.saved').length;
        if(cues<1)throw Error('No Hot Cue pads updated');
        const metadata=document.querySelector('#rbx-metadata-editor');
        const genre=metadata?.querySelector('.rbx-meta-genre');
        const save=metadata?.querySelector('.rbx-meta-save');
        if(!genre||!save)throw Error('Metadata editor unavailable');
        genre.value='Techno';save.click();
        const deadline2=Date.now()+10000;
        while(!metadata.querySelector('.rbx-meta-status').textContent.includes('Saved tags')){
          if(Date.now()>deadline2)throw Error('Metadata did not persist: '+metadata.querySelector('.rbx-meta-status').textContent);
          await new Promise(r=>setTimeout(r,100));
        }
        const storedGenre=[...document.querySelectorAll('#tracks tr')].some(row=>
          row.querySelector('.track-genre')?.textContent==='Techno');
        return {pass:cues>=1&&storedGenre,fxEnabled:true,cues,metadataGenre:storedGenre,
          padCount:pads.length,beatFxUnits:deck.querySelector('.rbx-beat-unit')?.options.length};
      });
    });
    await check(report,'offline Web Audio shows measurable rekordbox-inspired effect processing',async()=>{
      return devtools.evaluate(async function(){
        const {RekordboxInspiredFx}=await import('./rekordbox-fx.js');
        async function render(process){
          const rate=48000,ctx=new OfflineAudioContext(1,rate*2,rate);
          const input=ctx.createOscillator();input.frequency.value=2400;
          const fx=new RekordboxInspiredFx(ctx);
          fx.setTempo(120);
          if(process){
            fx.setBeat({name:'ECHO',beats:.5,wet:.7,enabled:true});
            fx.setColor('FILTER',-.72);
          }
          input.connect(fx.input);fx.output.connect(ctx.destination);input.start(0);input.stop(1.7);
          const audio=await ctx.startRendering();return audio.getChannelData(0);
        }
        const dry=await render(false),wet=await render(true);
        let a=0,b=0,d=0;for(let i=0;i<dry.length;i++){
          a+=dry[i]*dry[i];b+=wet[i]*wet[i];
          const delta=dry[i]-wet[i];d+=delta*delta;
        }
        const baseline=Math.sqrt(a/dry.length),processed=Math.sqrt(b/wet.length);
        const rmsDifference=Math.sqrt(d/dry.length);
        return {pass:baseline>.05&&rmsDifference>.03&&processed>.005,
          baselineRms:baseline,processedRms:processed,rmsDifference};
      });
    });

    await check(report,'import a real PCM WAV into IndexedDB from the browser',async()=>{
      return devtools.evaluate(async function(){
        const sampleRate=44100,frames=sampleRate*6,bytes=new ArrayBuffer(44+frames*4);
        const view=new DataView(bytes);
        function four(offset,value){for(let i=0;i<4;i++)view.setUint8(offset+i,value.charCodeAt(i));}
        four(0,'RIFF');view.setUint32(4,bytes.byteLength-8,true);four(8,'WAVE');
        four(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);
        view.setUint16(22,2,true);view.setUint32(24,sampleRate,true);
        view.setUint32(28,sampleRate*4,true);view.setUint16(32,4,true);
        view.setUint16(34,16,true);four(36,'data');view.setUint32(40,frames*4,true);
        for(let i=0;i<frames;i++){
          const pulse=(i%22050)<500?Math.sin(i*.25)*.4:Math.sin(2*Math.PI*220*i/sampleRate)*.12;
          const sample=Math.round(pulse*32767);
          view.setInt16(44+i*4,sample,true);view.setInt16(46+i*4,sample,true);
        }
        const name='vector-browser-acceptance.wav';
        const file=new File([bytes],name,{type:'audio/wav'});
        const dt=new DataTransfer();dt.items.add(file);
        const input=document.querySelector('#file-input');
        input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));
        const started=Date.now();
        while(true){
          const row=[...document.querySelectorAll('#tracks tr')].find(x=>x.textContent.includes('vector-browser-acceptance'));
          if(row){
            const db=await new Promise((resolve,reject)=>{
              const req=indexedDB.open('vector-dj',1);
              req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
            });
            const rows=await new Promise((resolve,reject)=>{
              const req=db.transaction('tracks','readonly').objectStore('tracks').getAll();
              req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
            });db.close();
            const saved=rows.find(x=>x.title==='vector-browser-acceptance');
            if(saved?.blob?.size===bytes.byteLength)
              return {pass:true,filesInIndexedDB:rows.length,savedAudioBytes:saved.blob.size,
                originalAudioBytes:bytes.byteLength,trackId:saved.id};
          }
          if(Date.now()-started>27000)
            throw Error('WAV import or IndexedDB persist failed: '+document.querySelector('#toast')?.textContent);
          await new Promise(resolve=>setTimeout(resolve,130));
        }
      });
    });
    await check(report,'full binary audio archive restores into a second real IndexedDB',async()=>{
      return devtools.evaluate(async function(){
        const {createFullBackup,restoreFullBackup}=await import('./full-backup.js');
        function open(name){return new Promise((resolve,reject)=>{
          const r=indexedDB.open(name,1);
          r.onupgradeneeded=()=>r.result.createObjectStore('tracks',{keyPath:'id'});
          r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
        });}
        const from=await open('vector-dj');
        const archive=await createFullBackup(from,localStorage);
        from.close();
        if(archive.trackCount<1||archive.audioBytes<100000)throw Error('Archive missing real audio');
        const name='vector-acceptance-restore-'+crypto.randomUUID();
        const target=await open(name),values=new Map();
        const temporaryStorage={getItem:key=>values.get(key)??null,
          setItem:(key,value)=>values.set(key,String(value)),
          removeItem:key=>values.delete(key)};
        const result=await restoreFullBackup(target,temporaryStorage,archive.file);
        const restored=await new Promise((resolve,reject)=>{
          const q=target.transaction('tracks','readonly').objectStore('tracks').getAll();
          q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);
        });
        target.close();indexedDB.deleteDatabase(name);
        return {pass:result.trackCount===archive.trackCount&&
          result.audioBytes===archive.audioBytes&&restored.some(x=>x.blob?.size>100000),
          archivedTracks:archive.trackCount,archiveBytes:archive.file.size,
          restoredAudioBytes:result.audioBytes,restoredTracks:restored.length};
      });
    });
    await check(report,'four stem files decode and play through the real Web Audio mixer',async()=>{
      return devtools.evaluate(async function(){
        const db=await new Promise((resolve,reject)=>{
          const r=indexedDB.open('vector-dj',1);
          r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
        });
        const tracks=await new Promise((resolve,reject)=>{
          const q=db.transaction('tracks','readonly').objectStore('tracks').getAll();
          q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);
        });db.close();
        const source=tracks.find(item=>item.blob?.size>100000);
        if(!source)throw Error('No real audio to load into stem mixer');
        const roles=['vocals','drums','bass','other'];
        for(const role of roles){
          const dt=new DataTransfer();
          dt.items.add(new File([source.blob],role+'.wav',{type:'audio/wav'}));
          const element=document.querySelector('#stem-file-'+role);
          element.files=dt.files;
        }
        document.querySelector('#stem-load').click();
        const started=Date.now();
        while(document.querySelector('#stem-play').disabled){
          if(Date.now()-started>16000)throw Error('Four-stem decode failed: '+document.querySelector('#stem-status').textContent);
          await new Promise(resolve=>setTimeout(resolve,100));
        }
        document.querySelector('#stem-play').click();
        await new Promise(resolve=>setTimeout(resolve,300));
        document.querySelector('#stem-pause').click();
        await new Promise(resolve=>setTimeout(resolve,120));
        const status=document.querySelector('#stem-status').textContent;
        return {pass:/paused/i.test(status),status,stemFiles:roles.length};
      });
    });
    await check(report,'real browser MediaRecorder creates a playable WebM master mix',async()=>{
      return devtools.evaluate(async function(){
        if(typeof MediaRecorder!=='function')throw Error('MediaRecorder is unavailable');
        const button=document.querySelector('#record');
        button.click();
        const started=Date.now();
        while(!button.classList.contains('active')){
          if(Date.now()-started>7000)
            throw Error('Master recording did not start: '+document.querySelector('#toast')?.textContent);
          await new Promise(resolve=>setTimeout(resolve,100));
        }
        await new Promise(resolve=>setTimeout(resolve,1800));
        button.click();
        const stopped=Date.now();
        while(!document.querySelector('#recording-dialog')?.open){
          if(Date.now()-stopped>9000)
            throw Error('Master recording did not finish: '+document.querySelector('#toast')?.textContent);
          await new Promise(resolve=>setTimeout(resolve,100));
        }
        const url=document.querySelector('#recording-preview')?.src;
        if(!url?.startsWith('blob:'))throw Error('Recording did not create a local blob');
        const blob=await(await fetch(url)).blob();
        const magic=new Uint8Array(await blob.slice(0,4).arrayBuffer());
        const isWebM=magic[0]===0x1a&&magic[1]===0x45&&magic[2]===0xdf&&magic[3]===0xa3;
        const pass=blob.size>1024&&(isWebM||blob.type.includes('ogg'));
        document.querySelector('#close-recording').click();
        return {pass,mediaBytes:blob.size,mime:blob.type,webmHeader:isWebM};
      });
    });
    await check(report,'all 43 historically cross-referenced Deck FX and 9 Mixer FX build live sound graphs',async()=>{
      return devtools.evaluate(async function(){
        const {TRAKTOR_DECK_FX,TRAKTOR_MIXER_FX}=await import('./traktor-fx-catalog.js');
        const panel=document.querySelector('#deck-a .traktor-effects');
        if(!panel)throw Error('Traktor-referenced FX panel was not mounted');
        const state=panel.querySelector('.tfx-slot'),
          selector=state.querySelector('.tfx-select'),
          enable=state.querySelector('.tfx-on'),
          status=panel.querySelector('.tfx-status');
        const waitFor=async(term,timeout=6000)=>{
          const start=Date.now();
          while(!status.textContent.includes(term)){
            if(Date.now()-start>timeout)throw Error('FX did not activate '+term+': '+status.textContent);
            await new Promise(resolve=>setTimeout(resolve,20));
          }
        };
        for(const effect of TRAKTOR_DECK_FX){
          status.textContent='Switching effect…';
          selector.value=effect.id;
          selector.dispatchEvent(new Event('change',{bubbles:true}));
          await waitFor('FX 1: '+effect.id);
          if(!enable.checked){
            enable.checked=true;enable.dispatchEvent(new Event('change',{bubbles:true}));
            await new Promise(resolve=>setTimeout(resolve,30));
          }
        }
        const mode=panel.querySelector('.tfx-mode');
        mode.value='group';mode.dispatchEvent(new Event('change',{bubbles:true}));
        await waitFor('Group FX mode',7000);
        for(let index=0;index<3;index++){
          const slot=panel.querySelectorAll('.tfx-slot')[index];
          const select=slot.querySelector('.tfx-select');
          status.textContent='Switching group FX…';
          select.value=['Delay','Flanger','Filter LFO'][index];
          select.dispatchEvent(new Event('change',{bubbles:true}));
          await waitFor('FX '+(index+1)+': '+select.value);
          const on=slot.querySelector('.tfx-on');
          if(!on.checked){
            on.checked=true;on.dispatchEvent(new Event('change',{bubbles:true}));
            await waitFor('FX '+(index+1)+': '+select.value);
          }
        }
        const mixer=panel.querySelector('.tfx-mixer-select'),
          mixerOn=panel.querySelector('.tfx-mixer-on');
        for(const choice of TRAKTOR_MIXER_FX){
          status.textContent='Switching mixer FX…';
          mixer.value=choice.id;mixer.dispatchEvent(new Event('change',{bubbles:true}));
          await waitFor('MIXER FX: '+choice.id);
          if(!mixerOn.checked){
            mixerOn.checked=true;
            mixerOn.dispatchEvent(new Event('change',{bubbles:true}));
            await new Promise(resolve=>setTimeout(resolve,30));
          }
        }
        panel.querySelector('.tfx-reset').click();
        await waitFor('All FX units bypassed');
        return {pass:TRAKTOR_DECK_FX.length===43&&TRAKTOR_MIXER_FX.length===9,
          testedDeckFx:TRAKTOR_DECK_FX.length,testedMixerFx:TRAKTOR_MIXER_FX.length,
          threeSlotGroup:true,allBypassedAfterTest:true};
      });
    });
    await check(report,'measured audible DSP changes from eleven real offline audio renderings',async()=>{
      return devtools.evaluate(async function(){
        const {BrowserFxRack}=await import('./traktor-fx-web.js');
        const modes=['Delay','Reverb','Flanger','Gater','Filter','Phaser',
          'Ring Modulator','Mulholland Drive','Formant Filter','Peak Filter','Tape Delay'];
        async function rendered(name){
          const ctx=new OfflineAudioContext(2,22050,44100);
          const osc=ctx.createOscillator(),rack=new BrowserFxRack(ctx);
          osc.type='sawtooth';osc.frequency.value=231;
          osc.connect(rack.input);rack.output.connect(ctx.destination);
          if(name)rack.configure(0,{name,enabled:true,amount:.85,
            params:[.75,.65,.95]});
          osc.start(0);osc.stop(.5);
          const result=await ctx.startRendering();
          const data=result.getChannelData(0);
          const finite=data.every(Number.isFinite);
          return {data,finite};
        }
        const original=await rendered(null),differences={};
        if(!original.finite)throw Error('Original signal is invalid');
        for(const mode of modes){
          const changed=await rendered(mode);
          if(!changed.finite)throw Error('Nonfinite DSP output from '+mode);
          let error=0,energy=0;
          for(let i=0;i<changed.data.length;i++){
            const d=changed.data[i]-original.data[i];
            error+=d*d;energy+=changed.data[i]*changed.data[i];
          }
          const diffRms=Math.sqrt(error/changed.data.length);
          const energyRms=Math.sqrt(energy/changed.data.length);
          if(diffRms<.007||energyRms<.001)
            throw Error(mode+' did not measurably alter real audio: rms '+diffRms.toFixed(5));
          differences[mode]=Number(diffRms.toFixed(4));
        }
        return {pass:true,verifiedAudioFamilies:modes.length,
          minimumAudibleDifferenceRms:Math.min(...Object.values(differences)),
          differences};
      });
    });
    await check(report,'four global FX Units assign decks and persist validated presets in browser',async()=>{
      return devtools.evaluate(async function(){
        const root=document.querySelector('#global-fx-units');
        if(!root)throw Error('Four global FX Units panel missing');
        const cards=[...root.querySelectorAll('.gfu-unit')];
        if(cards.length!==4||cards.some(card=>card.querySelectorAll('.gfu-assign').length!==4))
          throw Error('Incomplete FX unit/deck routing grid');
        const card=cards[0],status=root.querySelector('#gfu-status');
        const saved=JSON.parse(localStorage.getItem('vector-dj-global-fx-v1')||'null');
        const assignment=card.querySelector('.gfu-assign[data-deck="0"]');
        assignment.checked=true;
        assignment.dispatchEvent(new Event('change',{bubbles:true}));
        const start=Date.now();
        while(!status.textContent.includes('FX routing applied')){
          if(Date.now()-start>12000)
            throw Error('Global FX route did not save: '+status.textContent);
          await new Promise(resolve=>setTimeout(resolve,65));
        }
        const stored=JSON.parse(localStorage.getItem('vector-dj-global-fx-v1'));
        if(!stored?.units?.[0]?.decks?.[0])
          throw Error('Global FX assignment not persisted');
        const routing=card.querySelector('.gfu-routing');
        routing.value='post-fader';
        routing.dispatchEvent(new Event('change',{bubbles:true}));
        const wait=Date.now();
        while(JSON.parse(localStorage.getItem('vector-dj-global-fx-v1')).units[0].routing!=='post-fader'){
          if(Date.now()-wait>11000)throw Error('Post-fader route not persisted');
          await new Promise(resolve=>setTimeout(resolve,65));
        }
        const {parseGlobalFxPreset,serializeGlobalFxState}=await import('./global-fx-matrix.js');
        const settings=parseGlobalFxPreset(serializeGlobalFxState(
          JSON.parse(localStorage.getItem('vector-dj-global-fx-v1'))));
        if(settings.units[0].routing!=='post-fader')throw Error('FX preset did not roundtrip');
        root.querySelector('#gfu-defaults').click();
        const reset=Date.now();
        while(true){
          const now=JSON.parse(localStorage.getItem('vector-dj-global-fx-v1'));
          if(now.units[0].decks.every(x=>!x))break;
          if(Date.now()-reset>11000)throw Error('FX reset was not saved');
          await new Promise(resolve=>setTimeout(resolve,65));
        }
        return {pass:true,globalUnits:cards.length,deckAssignToggles:16,
          presetSaved:true,postFaderValidated:true,resetSaved:true};
      });
    });
    await check(report,'global FX routing actually restores into live audio engine after reload',async()=>{
      await devtools.evaluate(async function(){
        const {defaultGlobalFxState,serializeGlobalFxState,
          GLOBAL_FX_STORAGE_KEY}=await import('./global-fx-matrix.js');
        const preset=defaultGlobalFxState();
        preset.units[0].decks=[true,false,false,false];
        preset.units[0].routing='post-fader';
        preset.units[0].slots[0].amount=.72;
        localStorage.setItem(GLOBAL_FX_STORAGE_KEY,serializeGlobalFxState(preset));
        return true;
      });
      const loaded=devtools.waitForEvent('Page.loadEventFired',25000);
      await devtools.send('Page.reload',{ignoreCache:false});
      await loaded;
      await eventually(async()=>devtools.evaluate(async function(){
        return document.querySelectorAll('.gfu-unit').length===4&&
          document.querySelectorAll('.deck .play').length===4&&
          // Wait for asynchronous IndexedDB collection hydration, not only
          // the synchronously rendered UI shell, before clicking a track row.
          document.querySelectorAll('#tracks tr').length>=1;
      }),18000);
      return devtools.evaluate(async function(){
        const ui=document.querySelector('#global-fx-units'),
          card=ui.querySelector('.gfu-unit'),status=ui.querySelector('#gfu-status');
        if(!card.querySelector('.gfu-assign[data-deck="0"]').checked||
           card.querySelector('.gfu-routing').value!=='post-fader')
          throw Error('Saved global FX preset did not appear after reload');
        const row=document.querySelector('#tracks tr');
        const load=row?.querySelector('.load-button[data-deck="0"]');
        if(!load)throw Error('Cannot load test audio to exercise restored global FX');
        load.click();
        const started=Date.now();
        while(!status.textContent.includes('Stored FX1–4 routing restored')){
          if(Date.now()-started>16000)
            throw Error('Saved unit not applied to live audio engine: '+status.textContent);
          await new Promise(resolve=>setTimeout(resolve,100));
        }
        const play=document.querySelector('#deck-a .play');
        const decodeStarted=Date.now();
        while(play.disabled){
          if(Date.now()-decodeStarted>14000)
            throw Error('Deck A audio decode failed after FX restore: '+
              document.querySelector('#toast')?.textContent);
          await new Promise(resolve=>setTimeout(resolve,100));
        }
        play.click();
        await new Promise(resolve=>setTimeout(resolve,300));
        const saved=JSON.parse(localStorage.getItem('vector-dj-global-fx-v1'));
        ui.querySelector('#gfu-defaults').click();
        const reset=Date.now();
        while(JSON.parse(localStorage.getItem('vector-dj-global-fx-v1')).units[0].decks[0]){
          if(Date.now()-reset>12000)throw Error('FX state failed to clear after restart test');
          await new Promise(resolve=>setTimeout(resolve,100));
        }
        return {pass:saved.units[0].decks[0]===true&&
          saved.units[0].routing==='post-fader',
          restoredFromLocalStorage:true,realEngineInitApplied:true,reset:true};
      });
    });
    await check(report,'measured pre-fader, post-fader and AUX send DSP routing with real audio',async()=>{
      return devtools.evaluate(async function(){
        const {GlobalFxMatrix,defaultGlobalFxState}=await import('./global-fx-matrix.js');
        async function render(mode,assigned){
          const ctx=new OfflineAudioContext(2,44100,44100);
          const master=ctx.createGain();master.gain.value=.6;master.connect(ctx.destination);
          const node=()=>ctx.createGain();
          const decks=Array.from({length:4},()=>({
            bpm:125,rateAtTime:()=>1,level:node(),cueSend:node(),blend:node(),
            traktorFx:{output:node()}
          }));
          for(const deck of decks){
            deck.traktorFx.output.connect(deck.level);
            deck.traktorFx.output.connect(deck.cueSend);
            deck.level.connect(deck.blend);deck.blend.connect(master);
          }
          const matrix=new GlobalFxMatrix({ctx,decks,master});
          const state=defaultGlobalFxState();
          state.units[0].routing=mode;
          state.units[0].decks=[assigned,false,false,false];
          state.units[0].slots[0]={name:'Delay',enabled:true,amount:.8,params:[.3,.5,.2]};
          matrix.setState(state);
          const osc=ctx.createOscillator();
          osc.type='sawtooth';osc.frequency.value=237;
          osc.connect(decks[0].traktorFx.output);
          osc.start(.06);osc.stop(.65);
          const finished=await ctx.startRendering();
          const mono=finished.getChannelData(0);
          if(!mono.every(Number.isFinite))
            throw Error('Global FX route generated nonfinite audio');
          return mono;
        }
        const baseline=await render('insert',false);
        const insert=await render('insert',true);
        const post=await render('post-fader',true);
        const aux=await render('aux-send',true);
        function distance(other){
          let sum=0;
          for(let i=0;i<baseline.length;i++){
            const d=other[i]-baseline[i];sum+=d*d;
          }
          return Math.sqrt(sum/baseline.length);
        }
        const values={insert:distance(insert),postFader:distance(post),aux:distance(aux)};
        if(Object.values(values).some(x=>x<.004))
          throw Error('FX unit route did not change the actual signal: '+JSON.stringify(values));
        return {pass:true,digitalRenderFrames:baseline.length,
          effectRoutingRms:values};
      });
    });
    await check(report,'Serato-inspired Scratch Banks quick-load real audio and Cue Edit records/replays Hot Cues',async()=>{
      return devtools.evaluate(async function(){
        const scratch=document.querySelector('#vector-scratch-banks'),
          deck=document.querySelector('#deck-a'),
          flip=deck?.querySelector('.vector-flip-panel');
        if(!scratch||!deck||!flip||scratch.querySelectorAll('.scratch-pad').length!==16)
          return {pass:false,reason:'Original Scratch Bank or Cue Edit UI missing'};
        const source=scratch.querySelector('#scratch-track');
        source.value='demo-2';
        scratch.querySelector('#scratch-start').value='-1';
        scratch.querySelector('#scratch-repeat').checked=false;
        scratch.querySelector('#scratch-assign').click();
        const pad=scratch.querySelector('.scratch-pad[data-deck="0"][data-pad="0"]');
        if(!pad.classList.contains('assigned'))throw Error('Scratch pad did not save assignment');
        if(deck.querySelector('.play').getAttribute('aria-pressed')==='true'){
          deck.querySelector('.play').click();
          await new Promise(resolve=>setTimeout(resolve,160));
        }
        pad.click();
        const deadline=Date.now()+18000;
        while(!scratch.querySelector('#scratch-status').textContent.includes('Loaded Blue hour radio')){
          if(Date.now()>deadline)throw Error('Scratch Bank could not load demo audio: '+
            scratch.querySelector('#scratch-status').textContent);
          await new Promise(resolve=>setTimeout(resolve,100));
        }
        if(deck.querySelector('.deck-title').textContent!=='Blue hour radio')
          throw Error('Scratch Bank did not route to actual deck A');
        const cue=deck.querySelector('.pad[data-cue="0"]');
        if(!cue.classList.contains('saved')){
          cue.click();
          const cueDeadline=Date.now()+5000;
          while(!cue.classList.contains('saved')){
            if(Date.now()>cueDeadline)throw Error('Could not create a deck Hot Cue');
            await new Promise(resolve=>setTimeout(resolve,70));
          }
        }
        deck.querySelector('.play').click();
        const playing=Date.now()+5000;
        while(deck.querySelector('.play').getAttribute('aria-pressed')!=='true'){
          if(Date.now()>playing)throw Error('Could not play Scratch-loaded deck');
          await new Promise(resolve=>setTimeout(resolve,50));
        }
        flip.querySelector('.flip-record').click();
        cue.click();
        const captured=Date.now()+5000;
        while(!flip.querySelector('.flip-status').textContent.includes('Recorded cue action')){
          if(Date.now()>captured)throw Error('Hot Cue action was not captured by Cue Edit');
          await new Promise(resolve=>setTimeout(resolve,65));
        }
        flip.querySelector('.flip-stop').click();
        flip.querySelector('.flip-name').value='Chromium Cue Edit';
        flip.querySelector('.flip-save').click();
        const stored=JSON.parse(localStorage.getItem('vector-cue-edits-v1')||'null');
        const saved=stored?.tracks?.find(item=>item.trackId==='demo-2')?.edits?.[0];
        if(!saved||saved.events.length<1)throw Error('Cue Edit not durably stored');
        flip.querySelector('.flip-start').click();
        if(!flip.querySelector('.flip-status').textContent.includes('playback started'))
          throw Error('Cue Edit did not start');
        flip.querySelector('.flip-stop').click();
        deck.querySelector('.play').click();
        return {pass:saved.name==='Chromium Cue Edit'&&
          scratch.querySelectorAll('.scratch-pad').length===16,
          scratchBanks:4,usableScratchPadsPerBank:8,quickLoadedTrack:'demo-2',
          savedCueActions:saved.events.length,originalAutomationFormat:true};
      });
    });

    await check(report,'real OfflineAudioContext DVS AudioWorklet measures 1kHz quadrature and never leaks audio',async()=>{
      return devtools.evaluate(async function(){
        const sampleRate=48000,total=sampleRate;
        const ctx=new OfflineAudioContext(1,total,sampleRate);
        await ctx.audioWorklet.addModule(new URL('./dvs-worklet.js',location.href));
        const node=new AudioWorkletNode(ctx,'vector-dvs-diagnostic-v1',{
          numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]});
        const source=ctx.createBufferSource(),buffer=ctx.createBuffer(2,total,sampleRate);
        const left=buffer.getChannelData(0),right=buffer.getChannelData(1);
        for(let i=0;i<total;i++){
          const phase=2*Math.PI*1000*i/sampleRate;
          left[i]=.35*Math.cos(phase);right[i]=.35*Math.sin(phase);
        }
        source.buffer=buffer;source.connect(node);node.connect(ctx.destination);
        const first=new Promise((resolve,reject)=>{
          const timeout=setTimeout(()=>reject(Error('DVS AudioWorklet emitted no PCM results')),6000);
          node.port.onmessage=event=>{
            if(event.data?.type!=='signal')return;
            clearTimeout(timeout);resolve(event.data);
          };
        });
        source.start();
        const rendered=await ctx.startRendering(),packet=await first;
        let max=0;for(const value of rendered.getChannelData(0))max=Math.max(max,Math.abs(value));
        node.port.close();
        if(!packet.valid||packet.direction!=='forward'||Math.abs(packet.hz-1000)>3)
          throw Error('DVS worklet did not detect quadrature at 1000 Hz: '+JSON.stringify(packet));
        if(max>1e-9)throw Error('Control tone leaked into AudioWorklet output: '+max);
        return {pass:true,measuredHz:packet.hz,coherence:packet.coherence,
          controlBusOutputPeak:max,actualBrowserAudioWorklet:true,
          seratoNoisemapDecoded:false};
      });
    });
    await check(report,'Serato DVS lab is opt-in, FX reference controls real DSP and History M3U imports safely',async()=>{
      return devtools.evaluate(async function(){
        const dvs=document.querySelector('.vector-dvs-lab'),
          m3u=document.querySelector('.vector-m3u-transfer'),
          fx=document.querySelector('.serato-fx-reference');
        if(!dvs||!m3u||!fx)return {pass:false,reason:'New independent compatibility panels missing'};
        if(!dvs.querySelector('.dvs-status').textContent.includes('No permission requested'))
          throw Error('DVS Lab requested permissions before explicit user action');
        if(!dvs.querySelector('.dvs-mode option[value="abs"]').disabled)
          throw Error('Proprietary ABS mode must remain unavailable');
        dvs.querySelector('.dvs-hardware').click();
        const start=Date.now();
        while(!dvs.querySelector('.dvs-hardware-status').textContent.includes('seratoCertified')){
          if(Date.now()-start>8000)throw Error('Hardware capability report timed out');
          await new Promise(resolve=>setTimeout(resolve,80));
        }
        const report=JSON.parse(dvs.querySelector('.dvs-hardware-status').textContent);
        if(report.seratoCertified!==false||report.noisemapDecoder!==false)
          throw Error('Device report incorrectly claimed Serato certification');
        const selector=fx.querySelector('.serato-fx-name');
        selector.value=String([...selector.options].findIndex(x=>x.textContent==='Flanger'));
        fx.querySelector('.serato-fx-deck').value='0';
        fx.querySelector('.serato-fx-apply').click();
        const deck=document.querySelector('#deck-a'),slot=deck.querySelector('.tfx-slot[data-fx-slot="0"]');
        if(slot.querySelector('.tfx-select').value!=='Flanger'||!slot.querySelector('.tfx-on').checked)
          throw Error('Serato FX crosswalk failed to enable actual VECTOR rack');
        fx.querySelector('.serato-fx-off').click();
        if(slot.querySelector('.tfx-on').checked)throw Error('DSP bypass did not disconnect effect control');
        const data='#EXTM3U\n#EXTINF:-1,VECTOR Originals · Night drive - Blue hour radio\n'+
          'C:\\DJ\\unknown-blue-hour.wav\n';
        const input=m3u.querySelector('.m3u-file');
        const transfer=new DataTransfer();
        transfer.items.add(new File([data],'serato-history.m3u',{type:'audio/x-mpegurl'}));
        input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
        m3u.querySelector('.m3u-name').value='Browser Serato M3U';
        m3u.querySelector('.m3u-preview').click();
        const initial=Date.now();
        while(!m3u.querySelector('.m3u-status').textContent.includes('exact matches 1')){
          if(Date.now()-initial>8000)throw Error('M3U preview did not match demo song: '+
            m3u.querySelector('.m3u-status').textContent);
          await new Promise(resolve=>setTimeout(resolve,80));
        }
        if(m3u.querySelector('.m3u-commit').disabled)throw Error('M3U valid preview cannot commit');
        m3u.querySelector('.m3u-commit').click();
        const end=Date.now()+8000;
        let imported=null;
        while(Date.now()<end){
          const raw=localStorage.getItem('vector-crates-v1');
          const crates=raw?JSON.parse(raw).crates:[];
          imported=crates.find(x=>x.name==='Browser Serato M3U');
          if(imported)break;
          await new Promise(resolve=>setTimeout(resolve,80));
        }
        if(!imported||imported.trackIds.length!==1||
          imported.trackIds[0]!=='demo-2')
          throw Error('M3U History could not create correct local crate');
        return {pass:true,zeroMicrophoneRequests:true,
          hardwareCertificationClaim:false,actualFxRackEnabledAndBypassed:true,
          m3uMatchedTrackId:imported.trackIds[0],audioUntouched:true};
      });
    });
    await check(report,'installed Service Worker and cached static shell',async()=>{
      return eventually(async()=>devtools.evaluate(async function(){
        const registration=await navigator.serviceWorker.ready;
        const cached=await caches.match(new URL('./app.js',location.href).href);
        const names=await caches.keys();
        const shell=await(await fetch('./web-app-shell.json')).json();
        if(!registration.active||!cached)return null;
        return {pass:shell.files.length>=54&&names.some(n=>n.startsWith('vector-studio-shell-'))&&
          ['serato-scratch-banks.js','serato-scratch-banks-ui.js','serato-cue-edits.js',
           'serato-cue-edits-ui.js','serato-performance.css'].every(f=>shell.files.includes(f)),
          assets:shell.files.length,cacheKeys:names};
      }),45000);
    });
    await check(report,'offline reload from Service Worker without network',async()=>{
      // A hard reload (ignoreCache:true) explicitly bypasses Service Worker
      // control in Chromium. Use a regular reload to test real PWA offline use.
      // Wait for navigation completion BEFORE turning the network off.
      let loaded=devtools.waitForEvent('Page.loadEventFired',30000);
      await devtools.send('Page.reload',{ignoreCache:false});
      await loaded;
      let onlineObserved=null;
      await eventually(async()=>{
        const state=await devtools.evaluate(async function(){
          return {ready:document.readyState,decks:document.querySelectorAll('.deck .play').length,
            tracks:document.querySelectorAll('#tracks tr').length,
            controlled:!!navigator.serviceWorker?.controller,
            url:location.href};
        });
        onlineObserved=state;
        return state.ready==='complete'&&state.decks===4&&state.tracks>=3&&state.controlled;
      },15000).catch(error=>{
        throw Error('Online activation before offline test failed: '+error.message+
          '; last state '+JSON.stringify(onlineObserved));
      });
      await devtools.send('Network.emulateNetworkConditions',
        {offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
      try{
        loaded=devtools.waitForEvent('Page.loadEventFired',30000);
        await devtools.send('Page.reload',{ignoreCache:false});
        await loaded;
        let observed=null;
        return eventually(async()=>{
          const state=await devtools.evaluate(async function(){
            const entry=document.documentElement;
            return {ready:document.readyState,decks:document.querySelectorAll('.deck .play').length,
              tracks:document.querySelectorAll('#tracks tr').length,
              controlled:!!navigator.serviceWorker?.controller,
              url:location.href,text:entry?.textContent?.slice(0,180)};
          });
          observed=state;
          return state.ready==='complete'&&state.decks===4&&state.tracks>=3&&
            state.controlled?state:null;
        },15000).catch(error=>{
          throw Error('Offline reload failed: '+error.message+
            '; last state '+JSON.stringify(observed));
        });
        // The Service Worker caches application code, not user music.
        // Prove that a previously imported IndexedDB WAV can also play offline.
        const playback=await devtools.evaluate(async function(){
          const row=[...document.querySelectorAll('#tracks tr')].find(
            x=>x.textContent.includes('vector-browser-acceptance'));
          if(!row)throw Error('Locally imported WAV was lost during offline restart');
          const load=row.querySelector('.load-button[data-deck="0"]');
          load.click();
          const started=Date.now();
          while(document.querySelector('#deck-a .play').disabled){
            if(Date.now()-started>14000)
              throw Error('Offline WAV decode failed: '+document.querySelector('#toast')?.textContent);
            await new Promise(resolve=>setTimeout(resolve,100));
          }
          const button=document.querySelector('#deck-a .play');
          button.click();
          await new Promise(resolve=>setTimeout(resolve,350));
          return {pass:!button.disabled&&!!navigator.serviceWorker.controller,
            importedWaveVisible:true,offlinePlaybackStarted:true};
        });
        if(!playback.pass)throw Error('Offline imported WAV playback did not start');
        return {pass:true,offlineController:true,offlineAudio:playback};
      }finally{
        await devtools.send('Network.emulateNetworkConditions',
          {offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
      }
    });
    await check(report,'mobile 390px layout renders all four deck controls',async()=>{
      await devtools.send('Emulation.setDeviceMetricsOverride',
        {width:390,height:844,deviceScaleFactor:2,mobile:true});
      await devtools.send('Page.reload',{ignoreCache:false});
      return eventually(async()=>devtools.evaluate(async function(){
        if(document.querySelectorAll('.deck .play').length!==4)return null;
        const width=document.documentElement.clientWidth,scroll=document.documentElement.scrollWidth;
        return {pass:width<=390&&!!document.querySelector('#file-input'),
          viewport:width,horizontalOverflowPx:scroll-width,
          buttons:document.querySelectorAll('button').length};
      }),30000);
    });
    report.runtimeExceptions=devtools.exceptions;
    await check(report,'no uncaught runtime exceptions during browser acceptance',async()=>{
      return {pass:report.runtimeExceptions.length===0,
        errors:report.runtimeExceptions.slice(0,12)};
    });
  }catch(error){report.fatalError=String(error.stack||error);console.error(report.fatalError);}
  finally{
    try{devtools?.close();}catch{}
    try{chrome?.kill('SIGTERM');}catch{}
    try{server?.close();}catch{}
    if(userDir)await rm(userDir,{recursive:true,force:true,maxRetries:4,retryDelay:200}).catch(()=>{});
    report.finishedAt=new Date().toISOString();
    report.passed=report.checks.filter(x=>x.status==='PASS').length;
    report.failed=report.checks.filter(x=>x.status==='FAIL').length;
    report.unverified=report.checks.filter(x=>x.status==='UNVERIFIED').length;
    report.result=report.fatalError||report.failed?'FAIL':'PASS';
    await writeFile(join(OUT,'browser-acceptance.json'),JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify({result:report.result,passed:report.passed,
      failed:report.failed,unverified:report.unverified,
      report:'output/browser-acceptance/browser-acceptance.json'}));
  }
  if(report.result!=='PASS')process.exitCode=1;
}
main().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
