import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {normalizeRemoteCommand,executeRemoteCommand,remoteSnapshot,slidingWindowLimiter} from '../public/remote-protocol.js';
import {decodePairing,pairingCode,verificationFingerprints} from '../public/remote-peer.js';

const a='AA:BB:CC:DD',b='11:22:33:44';
const sdp=fingerprint=>'v=0\r\no=- 9 2 IN IP4 127.0.0.1\r\na=fingerprint:sha-256 '+fingerprint+'\r\n';
test('Remote commands are finite, validated and do not allow filesystem, recording or native control',()=>{
  assert.deepEqual(normalizeRemoteCommand({scope:'deck',deck:'a',action:'play'}),{scope:'deck',deck:'a',action:'play'});
  assert.deepEqual(normalizeRemoteCommand({scope:'deck',deck:'d',action:'hotcue',value:15}),
    {scope:'deck',deck:'d',action:'hotcue',value:15});
  assert.deepEqual(normalizeRemoteCommand({scope:'global',action:'sync-leader',value:'c'}),
    {scope:'global',action:'sync-leader',value:'c'});
  const blocked=[
    {scope:'deck',deck:'z',action:'play'}, {scope:'deck',deck:'a',action:'hotcue',value:16},
    {scope:'deck',deck:'a',action:'hotcue',value:3.5},
    {scope:'deck',deck:'a',action:'tempo',value:100},
    {scope:'deck',deck:'a',action:'volume',value:Infinity},
    {scope:'deck',deck:'a',action:'volume',value:'0.5'},
    {scope:'deck',deck:'a',action:'file',value:'../../secret'},
    {scope:'global',action:'record'},
    {scope:'global',action:'native:control'},
    {scope:'global',action:'pause-all',deck:'a'},
    {scope:'global',action:'crossfade',value:-1},
    {scope:'global',action:'sync-leader',value:'<img>'},
    {scope:'desktop',action:'shell',value:'rm -rf /'}
  ];
  for(const payload of blocked)assert.throws(()=>normalizeRemoteCommand(payload),undefined,JSON.stringify(payload));
});
test('A valid remote action reaches only predeclared DOM selectors and refuses disabled controls',()=>{
  const touched=[],nodes=new Map();
  const make=(selector,{disabled=false}={})=>({
    disabled,value:'0',click(){touched.push('click:'+selector);},
    dispatchEvent(e){touched.push(e.type+':'+selector+':'+this.value);}
  });
  nodes.set('#deck-a .play',make('#deck-a .play'));
  nodes.set('#volume-a',make('#volume-a'));
  nodes.set('#deck-a .pad[data-cue="7"]',make('#deck-a .pad[data-cue="7"]'));
  nodes.set('#deck-b .play',make('#deck-b .play',{disabled:true}));
  const document={querySelector:s=>nodes.get(s)||null};
  executeRemoteCommand({scope:'deck',deck:'a',action:'play'},document,{});
  executeRemoteCommand({scope:'deck',deck:'a',action:'hotcue',value:7},document,{});
  executeRemoteCommand({scope:'deck',deck:'a',action:'volume',value:.33},document,{});
  assert.deepEqual(touched,['click:#deck-a .play','click:#deck-a .pad[data-cue="7"]','input:#volume-a:0.33']);
  assert.throws(()=>executeRemoteCommand({scope:'deck',deck:'b',action:'play'},document,{}),/unavailable/);
});
test('Snapshot never contains file contents, local paths or audio buffers',()=>{
  const elements=new Map([
    ['#deck-a',{querySelector:s=>({
      '.deck-title':{textContent:'Test Song'},'.play':{disabled:false,getAttribute:()=> 'true'},
      '.elapsed':{textContent:'01:23'}}[s])}],
    ['#deck-a .bpm-input',{value:'122'}],['#volume-a',{value:'.5'}]
  ]);
  const result=remoteSnapshot({querySelector:s=>elements.get(s)||null});
  assert.equal(result.decks.length,4);
  assert.equal(result.decks[0].title,'Test Song');
  assert.equal(result.decks[0].playing,true);
  assert.equal(result.decks[0].volume,.5);
  assert.equal(JSON.stringify(result).includes('blob'),false);
  assert.equal(JSON.stringify(result).includes('path'),false);
});
test('Command rate limit fails closed and recovers after time window',()=>{
  let current=1000;const limiter=slidingWindowLimiter({max:2,clock:()=>current});
  assert.equal(limiter(),true);assert.equal(limiter(),true);assert.equal(limiter(),false);
  current=2100;assert.equal(limiter(),true);
});
test('Manual pairing validates SDP and matching fingerprints produce the same code in either direction',async()=>{
  const offer=JSON.stringify({version:1,kind:'offer',sdp:sdp(a)});
  assert.deepEqual(decodePairing(offer,'offer'),{type:'offer',sdp:sdp(a)});
  assert.throws(()=>decodePairing(offer,'answer'),/Invalid/);
  assert.throws(()=>decodePairing(JSON.stringify({version:1,kind:'offer',sdp:'bad'}),'offer'),/Invalid/);
  assert.throws(()=>decodePairing('x'.repeat(100001),'offer'),/too large/);
  assert.deepEqual(verificationFingerprints(sdp(a),sdp(b)),['11223344','AABBCCDD']);
  assert.equal(await pairingCode(sdp(a),sdp(b),webcrypto.subtle),
    await pairingCode(sdp(b),sdp(a),webcrypto.subtle));
  await assert.rejects(()=>pairingCode(sdp(a),sdp(a),webcrypto.subtle),/not distinct/);
});
test('Mobile page has no external script or runtime CDN dependency for pairing',async()=>{
  const html=await readFile(new URL('../public/mobile.html',import.meta.url),'utf8');
  assert.match(html,/remote-mobile\.js/);
  assert.match(html,/mobile\.css/);
  assert.doesNotMatch(html,/<script[^>]+https?:\/\//i);
  const worker=await readFile(new URL('../public/service-worker.js',import.meta.url),'utf8');
  const manifest=JSON.parse(await readFile(new URL('../public/web-app-shell.json',import.meta.url),'utf8'));
  for(const file of ['mobile.html','mobile.css','remote-mobile.js','remote-desktop.js','remote-peer.js','remote-protocol.js']){
    assert.ok(manifest.files.includes(file),'offline shell must contain '+file);
    assert.ok(worker.includes('"'+file+'"'),'service worker allowlist must contain '+file);
  }
  assert.equal(manifest.files.length,new Set(manifest.files).size);
});
