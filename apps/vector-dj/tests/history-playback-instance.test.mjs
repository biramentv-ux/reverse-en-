import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture,tick} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {HISTORY_KEY} from '../public/performance-extras.js';

async function fixture(t,old=[]){
  const {$,document}=await domFixture(t),prior=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');
  const intervals=new Map(),nativeInterval=window.setInterval.bind(window);
  window.setInterval=(fn,ms,...args)=>{if(ms===30){intervals.set(ms,()=>fn(...args));return 0;}return nativeInterval(fn,ms,...args);};
  localStorage.setItem(HISTORY_KEY,JSON.stringify(old));
  let context,holdNext=null,rejectNext=false;
  globalThis.AudioContext=class extends SchedulingContext{
    constructor(){super();context=this;}
    resume(){if(rejectNext){rejectNext=false;return Promise.reject(Error("synthetic resume failure"));}if(holdNext){const gate=holdNext;holdNext=null;return gate.promise;}return Promise.resolve();}
  };
  t.after(()=>{if(prior)Object.defineProperty(globalThis,'AudioContext',prior);else delete globalThis.AudioContext;});
  await import('../public/app.js?historyPlayback='+crypto.randomUUID());
  const load=(id,deck=0)=>document.querySelector('#tracks tr[data-track="'+id+'"] [data-deck="'+deck+'"]').onclick();
  const play=deck=>$('#deck-'+deck+' .play').onclick();
  const entries=()=>JSON.parse(localStorage.getItem(HISTORY_KEY)).flatMap(d=>d.plays).map(p=>p.id);
  const hold=()=>{let release;const promise=new Promise(resolve=>{release=resolve;});holdNext={promise};return release;};
  const count=id=>document.querySelector('#tracks tr[data-track="'+id+'"] .track-cell small').textContent;
  return {$,load,play,entries,hold,count,runMixLinks:()=>intervals.get(30)(),rejectLoad:()=>{rejectNext=true;},context:()=>context};
}

test('A then B then fresh load A on the same deck records all three instances',async t=>{
  const {load,play,entries,count}=await fixture(t);
  await load('demo-1');await play('a');await play('a');
  await load('demo-2');await play('a');await play('a');
  await load('demo-1');await play('a');assert.deepEqual(entries(),['demo-1','demo-2','demo-1']);assert.match(count('demo-1'),/▶ 2/);assert.match(count('demo-2'),/▶ 1/);
});

test('pause/resume after two other decks play is still one playback instance',async t=>{
  const {load,play,entries,context,count}=await fixture(t);
  await load('demo-1');await play('a');const retired=context().sources.at(-1);await play('a');retired.onended();
  await load('demo-2',1);await play('b');
  await load('demo-3',2);await play('c');
  await play('a');assert.deepEqual(entries(),['demo-1','demo-2','demo-3']);assert.match(count('demo-1'),/▶ 1/);
});

test('same track on separate decks and natural end/replay are fresh instances',async t=>{
  const {load,play,entries,context}=await fixture(t);
  await load('demo-1',0);await play('a');
  const sourceA=context().sources.at(-1);
  await load('demo-1',1);await play('b');
  assert.deepEqual(entries(),['demo-1','demo-1']);
  sourceA.onended();await play('a');assert.deepEqual(entries(),['demo-1','demo-1','demo-1']);
});

test('canceled pending play never marks replacement; existing persisted history stays intact',async t=>{
  const old=[{date:'2000-01-01',plays:[{id:'old',title:'Old',artist:'X',at:'00:01'}]}];
  const {load,play,entries,hold}=await fixture(t,old);
  await load('demo-1');const release=hold(),pending=play('a');await tick();
  await load('demo-2');release();await pending;assert.deepEqual(entries(),['old']);
  await play('a');assert.deepEqual(entries(),['demo-2','old']);
  assert.deepEqual(JSON.parse(localStorage.getItem(HISTORY_KEY)).at(-1),old[0]);
});

test('failed replacement leaves the paused original playback instance intact',async t=>{
  const {$,load,play,entries,rejectLoad}=await fixture(t);
  await load('demo-1');await play('a');await play('a');
  rejectLoad();await load('demo-2');
  assert.match($('#toast').textContent,/synthetic resume failure/);
  assert.match($('#deck-a .deck-title').textContent,/After the last train/);
  await play('a');assert.deepEqual(entries(),['demo-1']);
});

test('momentary CUE audition ending does not renew a previously counted playback instance',async t=>{
  const {$,load,play,entries,context}=await fixture(t);
  await load('demo-1');await play('a');await play('a');
  const cue=$('#deck-a .cue-button');
  cue.onpointerdown({button:0,pointerId:7});
  const audition=context().sources.at(-1);
  audition.onended();
  cue.onpointerup({pointerId:7});
  await play('a');assert.deepEqual(entries(),['demo-1']);
});

test('sync and sync-all reject superseded loads and count only a committed follower instance',async t=>{
  const {$,load,play,entries,hold,context}=await fixture(t);
  await load('demo-1',0);await load('demo-2',1);await play('a');
  $('#sync-master').value='a';
  let release=hold(),pending=$('#deck-b .sync').onclick();await tick();
  await load('demo-3',1);let before=context().sources.length;release();await pending;
  assert.equal(context().sources.length,before);assert.deepEqual(entries(),['demo-1']);
  await $('#deck-b .sync').onclick();assert.deepEqual(entries(),['demo-1','demo-3']);
  await $('#deck-b .sync').onclick();assert.deepEqual(entries(),['demo-1','demo-3']);
  await play('b');
  release=hold();pending=$('#sync-all').onclick();await tick();
  await load('demo-2',1);before=context().sources.length;release();await pending;
  assert.equal(context().sources.length,before);assert.deepEqual(entries(),['demo-1','demo-3']);
  await $('#sync-all').onclick();assert.deepEqual(entries(),['demo-1','demo-3','demo-2']);
});

test('MERGE FX drop counts fresh follower once, then resumes without recount',async t=>{
  const {$,load,play,entries,count}=await fixture(t);
  await load('demo-1',0);await load('demo-2',1);await play('a');
  const lever=$('#deck-a .merge-level'),drop=$('#deck-a .merge-drop');
  const run=async()=>{lever.value='0.5';lever.oninput();await drop.onclick();};
  await run();assert.deepEqual(entries(),['demo-1','demo-2']);assert.match(count('demo-2'),/▶ 1/);
  await play('b');await run();assert.deepEqual(entries(),['demo-1','demo-2']);
  await play('b');await load('demo-2',1);await run();
  assert.deepEqual(entries(),['demo-1','demo-2','demo-2']);assert.match(count('demo-2'),/▶ 2/);
});

test('Mix Point Link counts the follower once per committed playback instance',async t=>{
  const {$,load,play,entries,count,runMixLinks,context}=await fixture(t);
  await load('demo-1',0);await load('demo-2',1);
  $('#sync-master').value='a';
  $('#deck-a .seek').oninput({target:{value:1}});
  await $('#deck-a .mix-point-set').onclick();
  $('#deck-a .seek').oninput({target:{value:0}});
  await $('#deck-b .mix-point-set').onclick();
  await $('#deck-b .mix-link').onclick();await play('a');
  runMixLinks();context().currentTime=1.1;runMixLinks();
  assert.deepEqual(entries(),['demo-1','demo-2']);assert.match(count('demo-2'),/▶ 1/);
  await play('b');await $('#deck-b .mix-link').onclick();
  $('#deck-a .seek').oninput({target:{value:0}});runMixLinks();context().currentTime=2.2;runMixLinks();
  assert.deepEqual(entries(),['demo-1','demo-2']);
});

test('MERGE FX drop does not start a follower undergoing replacement',async t=>{
  const {$,load,play,entries,hold,context}=await fixture(t);
  await load('demo-1',0);await load('demo-2',1);await play('a');
  const lever=$('#deck-a .merge-level');lever.value='0.5';lever.oninput();
  const release=hold(),pending=load('demo-3',1);await tick();
  const before=context().sources.length;
  await $('#deck-a .merge-drop').onclick();
  assert.equal(context().sources.length,before);assert.deepEqual(entries(),['demo-1']);
  release();await pending;await play('b');assert.deepEqual(entries(),['demo-1','demo-3']);
});

test('Mix Point Link ignores stale same-track leader samples and loading followers',async t=>{
  const {$,load,play,entries,hold,runMixLinks,context}=await fixture(t);
  await load('demo-1',0);await load('demo-2',1);$('#sync-master').value='a';
  $('#deck-a .seek').oninput({target:{value:1}});await $('#deck-a .mix-point-set').onclick();
  $('#deck-a .seek').oninput({target:{value:0}});
  await $('#deck-b .mix-point-set').onclick();await $('#deck-b .mix-link').onclick();await play('a');
  runMixLinks();await play('a');await load('demo-1',0);await play('a');
  $('#deck-a .seek').oninput({target:{value:1.1}});
  let before=context().sources.length;runMixLinks();
  assert.equal(context().sources.length,before);assert.deepEqual(entries(),['demo-1','demo-1']);
  $('#deck-a .seek').oninput({target:{value:0}});runMixLinks();
  const release=hold(),pending=load('demo-3',1);await tick();
  context().currentTime=1.1;before=context().sources.length;runMixLinks();
  assert.equal(context().sources.length,before);assert.deepEqual(entries(),['demo-1','demo-1']);
  release();await pending;await play('b');assert.deepEqual(entries(),['demo-1','demo-1','demo-3']);
});
