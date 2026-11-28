import test from 'node:test';
import assert from 'node:assert/strict';
import {StemStage,STEM_ROLES} from '../public/stem-stage.js';

function fixture(){
  let sources=[];
  const nodes=[],master={};
  const ctx={
    currentTime:1,
    createGain(){const node={gain:{value:1,events:[],
        setTargetAtTime(value,when){this.value=value;this.events.push({value,when});}},
      connect(target){this.target=target;}};
      nodes.push(node);return node;},
    createBufferSource(){const source={buffer:null,connected:null,
      connect(node){this.connected=node;},
      start(when,position){this.when=when;this.position=position;},
      stop(){this.stopped=true;},
      disconnect(){this.disconnected=true;}};
      sources.push(source);return source;}
  };
  const engine={ctx,master,init:async()=>{}};
  const stage=new StemStage(engine);
  const files=STEM_ROLES.map(role=>({name:role+'.wav',size:32,arrayBuffer:async()=>new ArrayBuffer(32)}));
  const buffers=STEM_ROLES.map(role=>({duration:2,sampleRate:48000,length:96000,numberOfChannels:2,role}));
  let count=0;const decode=async()=>buffers[count++];
  return {stage,engine,ctx,sources,nodes,files,buffers,decode};
}
test('Four original stem buffers decode, route into Master bus and start at the same audio timestamp',async()=>{
  const t=fixture();
  const report=await t.stage.load(t.files,t.decode);
  assert.equal(report.roles.length,4);
  assert.equal(report.sampleRate,48000);
  assert.equal(report.seconds,2);
  assert.equal(report.estimatedDecodedMiB,4*96000*2*4/1048576);
  assert.equal(t.nodes[0].target,t.engine.master);
  assert.equal(t.nodes.length,5);
  assert.equal(t.stage.play(),true);
  assert.equal(t.sources.length,4);
  assert.deepEqual([...new Set(t.sources.map(s=>s.when))],[1.05]);
  assert.deepEqual([...new Set(t.sources.map(s=>s.position))],[0]);
  assert.equal(t.stage.play(),false);
});
test('Stem mute, solo, faders and pause preserve one transport offset',async()=>{
  const t=fixture();
  await t.stage.load(t.files,t.decode);
  t.stage.setLevel(2,.33);
  assert.equal(t.stage.nodes[2].gain.value,.33);
  t.stage.setMute(2,true);
  assert.equal(t.stage.nodes[2].gain.value,0);
  t.stage.setMute(2,false);
  t.stage.setSolo(0);
  assert.equal(t.stage.nodes[0].gain.value,1);
  assert.equal(t.stage.nodes[2].gain.value,0);
  t.stage.setSolo(0);
  assert.equal(t.stage.nodes[2].gain.value,.33);
  t.stage.play();
  t.ctx.currentTime=1.65;
  t.stage.pause();
  assert.ok(Math.abs(t.stage.offset-.6)<1e-9);
  assert.ok(t.sources.every(source=>source.stopped));
  t.stage.play();
  assert.ok(t.sources.slice(4).every(source=>Math.abs(source.position-.6)<1e-9));
  t.stage.stop();
  assert.equal(t.stage.offset,0);
  assert.equal(t.stage.playing,false);
});
test('Stem transport rejects missing files, unequal timing, invalid gain and unfinished loading',async()=>{
  const t=fixture();
  assert.throws(()=>t.stage.play(),/Load all four/);
  assert.throws(()=>t.stage.setLevel(0,2),/between 0 and 1/);
  assert.throws(()=>t.stage.setMute(9,true),/Invalid stem/);
  await assert.rejects(t.stage.load(t.files.slice(0,3),t.decode),/four pre-separated/);
  t.buffers[2]={...t.buffers[2],length:95900};
  await assert.rejects(t.stage.load(t.files,t.decode),/equal duration/);
  assert.equal(t.stage.buffers,null);
});
