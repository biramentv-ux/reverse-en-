import test from 'node:test';
import assert from 'node:assert/strict';
import {NativeVectorAbsFollower} from '../public/dvs-lab.js';
import {createRequire} from 'node:module';
import {EventEmitter} from 'node:events';
const require=createRequire(import.meta.url);
const {NativeAudioSession}=require('../desktop/native-audio.cjs');

test('CRC-locked original absolute timecode controls one native deck and preserves signed reverse speed',async()=>{
 let clock=3000;
 const commands=[],statuses=[];
 const bridge={
  snapshot:async()=>({available:true,running:true,deckCount:2}),
  control:async command=>{commands.push(command);return {accepted:true};}
 };
 const follow=new NativeVectorAbsFollower({bridge,clock:()=>clock,onStatus:s=>statuses.push(s),offsetMs:40});
 const packet={source:'vector-abs-v1',counter:25,positionMs:1400,
   rate:-1,quality:.99,locked:true};
 await follow.arm(1,packet);
 assert.equal(await follow.process(packet),true);
 assert.deepEqual(commands[0],{action:'absPosition',deck:1,positionMs:1360,rate:-1});
 clock+=60;assert.equal(await follow.process({...packet,counter:24,positionMs:1344}),true);
 assert.deepEqual(commands[1],{action:'absPosition',deck:1,positionMs:1304,rate:-1});
 clock+=60;
 assert.equal(await follow.process({...packet,counter:23,positionMs:1288,rate:-1}),true);
 assert.equal(follow.enabled,true);
 clock+=60;
 await follow.process({...packet,counter:22,positionMs:1232,locked:false});
 await follow.process({...packet,counter:22,positionMs:1232,locked:false});
 await follow.process({...packet,counter:22,positionMs:1232,locked:false});
 assert.equal(follow.enabled,false);
 assert.deepEqual(commands.at(-1),{action:'scratchOff',deck:1});
 assert.ok(statuses.some(x=>x.includes('Invalid')));
});
test('Never arm without verified physical session and two consecutive CRC frames',async()=>{
 const bridge={snapshot:async()=>({running:false}),control:async()=>({})};
 const follower=new NativeVectorAbsFollower({bridge});
 await assert.rejects(follower.arm(0,{source:'vector-abs-v1',
   positionMs:56,counter:1,rate:1,quality:.9,locked:true}),/native WAV/);
 await assert.rejects(follower.arm(0,{source:'vector-abs-v1',
   positionMs:56,counter:1,rate:1,quality:.9,locked:false}),/CRC/);
 assert.throws(()=>new NativeVectorAbsFollower({bridge,offsetMs:1000}),/0..400/);
});
test('Windows Electron rejects all non-canonical ABS media positions and injection attempts',()=>{
 const sent=[];
 const session=new NativeAudioSession({
  platform:'win32',packaged:true,resourcesPath:'C:\\Vector\\resources',
  exists:()=>true,
  spawnProcess:()=>{
   const child=new EventEmitter();
   child.stdin={writable:true,write(value){sent.push(value);return true;},on(){}};
   child.stdout=new EventEmitter();child.stderr=new EventEmitter();
   child.kill=()=>{child.emit('close',null);return true;};
   return child;
  }
 });
 session.start(['C:\\Music\\a.wav']);
 assert.equal(session.control({action:'absPosition',deck:0,
   positionMs:900,rate:-1.25}).accepted,true);
 assert.deepEqual(sent,['ABS A 900 -1.250\n']);
 for(const value of ['0\nSTOP',-1,3600001,Infinity,NaN,1.5])
  assert.throws(()=>session.control({action:'absPosition',deck:0,positionMs:value,rate:1}));
 for(const rate of ['-1\nSTOP',Infinity,NaN,-2.01,2.1])
  assert.throws(()=>session.control({action:'absPosition',deck:0,positionMs:100,rate}));
 assert.throws(()=>session.control({action:'absPosition',deck:3,positionMs:10,rate:1}));
 assert.deepEqual(sent,['ABS A 900 -1.250\n']);
 session.stop();
});
