import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../apps/vector-dj/public');
const read=async(name,encoding='utf8')=>readFile(path.join(root,name),encoding);

test('PWA manifest and strict offline shell assets are complete',async()=>{
  const app=JSON.parse(await read('manifest.webmanifest'));
  assert.equal(app.start_url,'./');assert.equal(app.scope,'./');
  assert.equal(app.display,'standalone');
  const shell=JSON.parse(await read('web-app-shell.json'));
  assert.equal(shell.version,1);
  assert.ok(shell.files.length>=35);
  assert.equal(new Set(shell.files).size,shell.files.length);
  for(const name of shell.files){
    assert.match(name,/^[a-z0-9][a-z0-9_./-]*$/i);
    assert.equal(name.split('/').some(part=>!part||part==='.'||part==='..'),false);
    const result=await stat(path.join(root,name));
    assert.equal(result.isFile(),true,name);
    assert.ok(result.size>0,name);
  }
  for(const name of ['service-worker.js','web-pwa.js','manifest.webmanifest','icon-192.png','icon-512.png'])assert.equal((await stat(path.join(root,name))).isFile(),true);
  for(const size of [192,512]){
    const png=await read('icon-'+size+'.png',null);
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16),size);
    assert.equal(png.readUInt32BE(20),size);
  }
});

function fakeResponse(data) {
  const body=typeof data==='string'?data:JSON.stringify(data);
  return {ok:true,status:200,type:'basic',clone(){return fakeResponse(body);},
    async json(){return JSON.parse(body);},async text(){return body;}};
}
test('Service Worker precaches only declared files and returns offline shell but not audio or QA',async()=>{
  const manifest=JSON.parse(await read('web-app-shell.json'));
  const scope='https://dyrakarmy.eu/studio/';
  const handlers={},store=new Map(),opened=[];
  let online=true;
  const responseFor=url=>{
    if(url===scope+'web-app-shell.json')return fakeResponse(manifest);
    return fakeResponse('static asset '+url);
  };
  async function webFetch(input) {
    if(!online)throw Error('network offline');
    return responseFor(String(input?.url||input));
  }
  const cache={
    async match(key){return store.get(String(key?.url||key))?.clone();},
    async put(key,res){store.set(String(key?.url||key),res.clone());},
    async addAll(keys){for(const key of keys) {const r=await webFetch(key);await this.put(key,r);}},
  };
  const caches={
    async open(name){opened.push(name);return cache;},
    async keys(){return ['old-app-cache','vector-studio-shell-v0','vector-studio-shell-v1','vector-studio-shell-v2','vector-studio-shell-v3','vector-studio-shell-v4','vector-studio-shell-v5','vector-studio-shell-v6','vector-studio-shell-v7','vector-studio-shell-v8','vector-studio-shell-v9','vector-studio-shell-v10','vector-studio-shell-v11'];},
    async delete(name){opened.push('deleted:'+name);return true;}
  };
  const self={registration:{scope},clients:{claim:async()=>{}},
    addEventListener(name,fn){handlers[name]=fn;}};
  const code=await read('service-worker.js');
  vm.runInNewContext(code,{self,caches,URL,Response,fetch:webFetch},{timeout:2000});
  assert.equal(typeof handlers.install,'function');
  let installWork;
  handlers.install({waitUntil(value){installWork=value;}});
  await installWork;
  assert.ok(store.has(scope+'index.html'));
  assert.ok(store.has(scope+'app.js'));
  assert.ok(store.has(scope+'vendor/soundtouch-2.1.1/orbit-pitch-processor.js'));
  assert.equal(store.has(scope+'qa.html'),false);
  assert.equal(store.has(scope+'sample.mp3'),false);
  let activation;
  handlers.activate({waitUntil(p){activation=p;}});
  await activation;
  assert.ok(opened.includes('deleted:vector-studio-shell-v0'));
  assert.ok(opened.includes('deleted:vector-studio-shell-v1'));
  assert.ok(opened.includes('deleted:vector-studio-shell-v2'));
  assert.ok(opened.includes('deleted:vector-studio-shell-v3'));
  assert.ok(opened.includes('deleted:vector-studio-shell-v4'));
  assert.ok(opened.includes('deleted:vector-studio-shell-v5'));
  assert.ok(opened.includes('deleted:vector-studio-shell-v6'));
  assert.ok(opened.includes('deleted:vector-studio-shell-v7'));
  assert.ok(opened.includes('deleted:vector-studio-shell-v8'));
  assert.ok(opened.includes('deleted:vector-studio-shell-v9'));
  assert.ok(opened.includes('deleted:vector-studio-shell-v10'));
  assert.equal(opened.includes('deleted:old-app-cache'),false);
  online=false;
  let served=null;
  handlers.fetch({request:{method:'GET',url:scope},respondWith(p){served=p;}});
  assert.ok(served,'Offline root navigation must be intercepted');
  assert.match(await (await served).text(),/index\.html/);
  served=null;
  handlers.fetch({request:{method:'GET',url:scope+'app.js'},respondWith(p){served=p;}});
  assert.match(await (await served).text(),/app\.js/);
  served=null;
  for(const requestUrl of [scope+'track.mp3',scope+'qa.html','https://othersite.test/sound.mp3']) {
    handlers.fetch({request:{method:'GET',url:requestUrl},respondWith(p){served=p;}});
    assert.equal(served,null,'Unlisted audio/QA/external path should not be handled: '+requestUrl);
  }
});
test('PWA storage UI presents unknown quota without claiming persistent safety',async()=>{
  const {describeStorage,storageSummary}=await import('../apps/vector-dj/public/web-pwa.js');
  assert.match(describeStorage({usage:1024*1024,quota:100*1024*1024},true),/1\.0 MiB \/ 100\.0 MiB/);
  assert.match(describeStorage({},false),/unknown \/ unknown/);
  assert.match(await storageSummary(null),/unavailable/);
  assert.match(await storageSummary({estimate:async()=>({usage:1024*1024,quota:2048*1024}),persisted:async()=>true}),/Persistent storage: granted/);
  assert.match(await storageSummary({estimate:async()=>{throw Error('denied');}}),/unavailable/);
});

test('Web browser feature report never equates API presence with certified hardware',async()=>{
  const {browserCapabilities,browserCapabilityMessage}=await import('../apps/vector-dj/public/web-pwa.js');
  const win={AudioContext:class {},File:class {},Blob:class {},MediaRecorder:class {},
    indexedDB:{},HTMLMediaElement:class {},location:{protocol:'https:',hostname:'dyrakarmy.eu'}};
  const nav={serviceWorker:{},storage:{persist:async()=>true}};
  const result=browserCapabilities(win,nav);
  assert.equal(result.webAudio,true);
  assert.equal(result.localDatabase,true);
  assert.equal(result.midi,false);
  assert.equal(result.audioOutputSelection,false);
  assert.equal(result.offline,true);
  assert.match(browserCapabilityMessage(result),/not real hardware\/codec validation/);
});
