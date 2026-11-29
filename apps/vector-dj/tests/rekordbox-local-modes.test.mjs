import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {domFixture} from './helpers/dom.mjs';
import {planPortableExport,portableFileName,writePortableDirectory} from '../public/rekordbox-portable-export.js';
import {renderEditWav,validateEditRange,validateEditFile} from '../public/rekordbox-edit.js';
import {videoFollowPlan,videoBlend,LightSceneStore,sceneRgb,
  validateLightCatalog,validateLightScene,LIGHT_SCENES_KEY} from '../public/rekordbox-local-modes.js';
import {mountRekordboxLocalModes} from '../public/rekordbox-local-modes-ui.js';

const audio=(name,size=8)=>Object.assign(new Blob([new Uint8Array(size)]),{name});
const tracks=[
  {id:'a',title:'Test One',artist:'A',bpm:124,musicalKey:'8A',duration:12.5,
    cues:[0.5,null,3.25],blob:audio('Night #1.wav')},
  {id:'b',title:'Test Two',artist:'B',bpm:126,duration:20,
    blob:audio('../evil.mp3')},
  {id:'demo',title:'Demo only',seed:1,duration:5},
  {id:'missing',title:'Unlinked remote',location:'file:///staging/track.wav'}
];
function fakeDirectory(){
  const files=new Map(),folders=new Map();
  const notFound=()=>Object.assign(Error('Not found'),{name:'NotFoundError'});
  return {files,folders,
    async getDirectoryHandle(name,{create=false}={}){
      if(folders.has(name))return folders.get(name);
      if(!create)throw notFound();
      const next=fakeDirectory();folders.set(name,next);return next;
    },
    async getFileHandle(name,{create=false}={}){
      if(!create){if(!files.has(name))throw notFound();return files.get(name).handle;}
      if(files.has(name))return files.get(name).handle;
      const item={bytes:null,handle:{
        async createWritable(){return{write:async blob=>{item.bytes=await blob.arrayBuffer();},
          close:async()=>{},abort:async()=>{item.bytes=null;}};}
      }};
      files.set(name,item);return item.handle;
    }
  };
}
test('M3U8 export preserves actual ordered local media, metadata, and skips unlinked/demo songs',()=>{
  const p=planPortableExport(tracks,{name:'My Set',trackIds:['b','a','a','demo','missing']});
  assert.equal(p.entries.length,2);
  assert.deepEqual(p.entries.map(x=>x.id),['b','a']);
  assert.equal(p.omitted.length,2);
  assert.equal(p.entries[0].filename.includes('..'),false);
  assert.equal(p.entries[0].filename.startsWith('001-'),true);
  assert.equal(p.entries[1].filename.startsWith('002-'),true);
  assert.match(p.m3u,/#EXTM3U/);
  assert.match(p.m3u,/MUSIC\/001-/);
  const data=JSON.parse(p.manifest);
  assert.equal(data.format,'orbit-portable');
  assert.deepEqual(data.tracks[1].cues,[0.5,null,3.25]);
  assert.match(data.warning,/NOT/i);
  assert.throws(()=>planPortableExport(tracks.filter(t=>!t.blob)),/user-imported/);
  assert.throws(()=>portableFileName('song.mp3',0),/Invalid/);
  assert.equal(portableFileName('x/../A\\B?.mp3',1).includes('/'),false);
});
test('Real user-chosen folder receives songs, M3U8 and JSON without overwriting anything',async()=>{
  const plan=planPortableExport(tracks);
  const dir=fakeDirectory(),progress=[];
  const result=await writePortableDirectory(dir,plan,{
    folderName:'ORBIT_SET_0123456789abcdef',onProgress:(n,total)=>progress.push([n,total])
  });
  assert.equal(result.copied,2);
  assert.deepEqual(progress,[[1,2],[2,2]]);
  const target=dir.folders.get(result.folderName);
  assert.ok(target.files.has('playlist.m3u8'));
  assert.ok(target.files.has('ORBIT_metadata.json'));
  assert.equal(target.folders.get('MUSIC').files.size,2);
  const blob=target.files.get('playlist.m3u8').bytes;
  assert.ok(new TextDecoder().decode(blob).includes('MUSIC/'));
  await assert.rejects(writePortableDirectory(dir,plan,{
    folderName:'ORBIT_SET_0123456789abcdef'}),/already exists/);
  await assert.rejects(writePortableDirectory(dir,plan,{folderName:'../../private'}),/unique/);
});
test('Unsafe export paths, large files, and budget overrun fail before writing',()=>{
  const big=Object.assign(new Blob([new Uint8Array(3)]),{name:'large.wav'});
  Object.defineProperty(big,'size',{value:256*1024*1024+1});
  assert.throws(()=>planPortableExport([{id:'big',blob:big}]),/user-imported/);
  assert.throws(()=>planPortableExport(Array.from({length:201},(_,i)=>({
    id:String(i),blob:audio('song.wav')}))),/200 tracks/);
  assert.throws(()=>planPortableExport(tracks,{trackIds:'not-an-array'}),/Invalid selected/);
});
const fakeBuffer=(length=44100,channels=2)=>({
  sampleRate:44100,length,numberOfChannels:channels,
  getChannelData(index){return Array.from({length:channels},(_,j)=>j===0?
    Float32Array.from({length},(_,i)=>i<length/2?1:-1):
    Float32Array.from({length},()=>0.5))[index];}
});
test('EDIT generates valid real PCM stereo WAV with independent trim and fades',async()=>{
  const input=fakeBuffer(44100,1);
  const wav=renderEditWav(input,0.25,0.75,0.1,0.1);
  const bytes=new DataView(await wav.arrayBuffer());
  assert.equal(String.fromCharCode(...new Uint8Array(bytes.buffer,0,4)),'RIFF');
  assert.equal(bytes.getUint16(22,true),2);
  assert.equal(bytes.getUint32(24,true),44100);
  assert.equal(bytes.getUint32(40,true),22050*4);
  assert.equal(bytes.getInt16(44,true),0,'fade-in starts silent');
  assert.equal(bytes.getInt16(46,true),0,'mono duplicate right channel');
  assert.equal(bytes.getInt16(bytes.byteLength-4,true),0,'fade-out ends silent');
  assert.ok(Math.abs(bytes.getInt16(44+9000*4,true))>5000);
});
test('EDIT rejects invalid sample data, disallowed durations, unsafe files, and fades',()=>{
  const input=fakeBuffer(44100);
  for(const args of [[-1,1,0,0],[0,2,0,0],[.5,.5,0,0],
    [0,1,.7,.7],[0,1,-1,0]])
    assert.throws(()=>renderEditWav(input,...args));
  assert.throws(()=>renderEditWav({...input,numberOfChannels:3},0,1));
  const corrupt={...input,getChannelData:()=>Float32Array.from({length:44100},()=>NaN)};
  assert.throws(()=>renderEditWav(corrupt,0,1),/non-finite/);
  assert.throws(()=>validateEditFile(audio('video.mp4')),/audio file/);
  assert.ok(validateEditFile(audio('music.wav')));
  assert.equal(validateEditRange(input,0,.5).to,22050);
});
test('VIDEO uses actual transport time, supports rate changes, and never unmutes source',()=>{
  assert.deepEqual(videoBlend(0),{a:1,b:0});
  assert.deepEqual(videoBlend(50),{a:.5,b:.5});
  assert.deepEqual(videoBlend(100),{a:0,b:1});
  assert.throws(()=>videoBlend(110));
  assert.deepEqual(videoFollowPlan({playing:true,position:20,rate:1.3},
    {duration:60,currentTime:0}),{active:true,seek:20,rate:1.3});
  assert.deepEqual(videoFollowPlan({playing:false,position:20,rate:1},
    {duration:60,currentTime:20}),{active:false,seek:null,rate:1});
  assert.equal(videoFollowPlan({playing:true,position:70,rate:1},
    {duration:60,currentTime:15}).active,false);
  assert.equal(videoFollowPlan({playing:true,position:20,rate:3},
    {duration:60,currentTime:20}).active,false);
});
test('LIGHTING scene settings are validated, bounded and survive browser restart',()=>{
  const values=new Map();
  const storage={getItem:key=>values.get(key)??null,
    setItem:(k,v)=>values.set(k,v)};
  const store=new LightSceneStore(storage);
  assert.equal(store.all().length,4);
  assert.deepEqual(sceneRgb({name:'Black',color:'#FF0000',dimmer:255,strobe:0}),[255,0,0]);
  store.upsert({name:'Blue',color:'#0044FF',dimmer:128,strobe:0});
  assert.equal(new LightSceneStore(storage).all().length,5);
  const backup=store.exportJson();
  assert.equal(store.remove('Blue'),true);
  assert.equal(store.importJson(backup).length,5);
  assert.throws(()=>store.importJson('null'));
  assert.throws(()=>validateLightScene({name:'Unsafe\nName',color:'#fff',dimmer:-1,strobe:40}));
  assert.throws(()=>validateLightCatalog({format:'orbit-light-scenes',version:1,scenes:[
    {name:'a',color:'#000000',dimmer:1,strobe:0},
    {name:'A',color:'#000000',dimmer:1,strobe:0}
  ]}),/unique/);
  assert.ok(values.has(LIGHT_SCENES_KEY));
});
test('Local modes expose four real non-network panels and are strictly offline cached',async t=>{
  const {document,$}=await domFixture(t);
  const ui=mountRekordboxLocalModes({document,getTracks:()=>tracks,
    getPlaylists:()=>[{id:'s',name:'Set',trackIds:['a','b']}],
    getDeckState:()=>({playing:false,position:0,rate:1})});
  assert.ok($('#rbx-local-modes'));
  assert.ok($('#rbx-export-copy'));
  assert.ok($('#rbx-edit-file'));
  assert.ok($('#rbx-video-a').muted);
  assert.ok($('#rbx-light-preview'));
  $('#rbx-export-preview').click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.match($('#rbx-export-status').textContent,/2 audio file/);
  const src=new URL('../public/',import.meta.url);
  const shell=JSON.parse(await readFile(new URL('web-app-shell.json',src)));
  assert.equal(shell.files.length,117);
  const modules=['rekordbox-portable-export.js','rekordbox-edit.js',
    'rekordbox-local-modes.js','rekordbox-local-modes-ui.js','rekordbox-local-modes.css'];
  for(const f of modules)assert.ok(shell.files.includes(f));
  const worker=await readFile(new URL('service-worker.js',src),'utf8');
  assert.match(worker,/vector-studio-shell-v30/);
  assert.doesNotMatch(await readFile(new URL('rekordbox-local-modes-ui.js',src),'utf8'),/\bfetch\s*\(/);
});
