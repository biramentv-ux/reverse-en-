import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture,tick} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';

async function fixture(t){
  const {$,document}=await domFixture(t),prior=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');
  let context,holdNext=null;
  globalThis.AudioContext=class extends SchedulingContext{
    constructor(){super();context=this;}
    resume(){if(holdNext){const gate=holdNext;holdNext=null;return gate.promise;}return Promise.resolve();}
  };
  t.after(()=>{if(prior)Object.defineProperty(globalThis,'AudioContext',prior);else delete globalThis.AudioContext;});
  await import('../public/app.js?transportGeneration='+crypto.randomUUID());
  const load=(row,deck=0)=>document.querySelectorAll('#tracks tr')[row].querySelector('[data-deck="'+deck+'"]').onclick();
  const hold=()=>{let release;const promise=new Promise(resolve=>{release=resolve;});holdNext={promise};return release;};
  await load(0);
  return {$,load,hold,context};
}
test('A pending play cannot start the replacement track after a different track loads',async t=>{
  const {$,load,hold,context}=await fixture(t);const original=$('#deck-a .deck-title').textContent;
  const release=hold(),pending=$('#deck-a .play').onclick();await tick();
  await load(1);assert.notEqual($('#deck-a .deck-title').textContent,original);const sources=context.sources.length;
  release();await pending;assert.equal(context.sources.length,sources,'stale play started the new track');
  await $('#deck-a .play').onclick();assert.equal(context.sources.length,sources+1,'fresh play should start');
});
test('A pending play is revoked even when the replacement is a reload of the same track',async t=>{
  const {$,load,hold,context}=await fixture(t);
  const release=hold(),pending=$('#deck-a .play').onclick();await tick();await load(0);const sources=context.sources.length;
  release();await pending;assert.equal(context.sources.length,sources,'stale play started reloaded audio');
});
test('A pending play is revoked during an in-flight load; another deck is unaffected',async t=>{
  const {$,load,hold,context}=await fixture(t);
  const release=hold(),pending=$('#deck-a .play').onclick();await tick();
  const finishLoad=hold(),loading=load(1);await tick();assert.equal($('#deck-a .deck-state').textContent,'LOADING');
  const sources=context.sources.length;release();await pending;assert.equal(context.sources.length,sources,'stale play started retiring audio');
  finishLoad();await loading;assert.equal($('#deck-a .deck-state').textContent,'READY');
  await load(0,1);const releaseB=hold(),pendingB=$('#deck-b .play').onclick();await tick();await load(2,0);
  const before=context.sources.length;releaseB();await pendingB;assert.equal(context.sources.length,before+1,'unrelated deck play must remain valid');
});
