import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {SESSION_KEY} from '../public/session-recovery.js';

test('Saved DJ session can be explicitly restored on startup with all decks paused',async t=>{
  const {$,document}=await domFixture(t);
  const previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');
  globalThis.AudioContext=SchedulingContext;
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
  localStorage.setItem(SESSION_KEY,JSON.stringify({
    version:1,savedAt:Date.now()-1000,
    decks:[{
      trackId:'demo-1',position:2.5,rate:1.04,keyLocked:false,cueEnabled:true,
      loop:{start:2,end:4},controls:{high:-6,mid:2,low:0,filter:100,volume:.7,fxEcho:.1,fxRoom:0}
    },null,null,null],
    mixer:{master:.5,crossfade:.3,cueLevel:.4,cueMix:0,assignments:['thru','right','left','right'],syncLeader:'b'}
  }));
  await import(`../public/app.js?restore=${crypto.randomUUID()}`);
  const restore=$('#restore-session');
  assert.ok(restore,'Restore control should be visible');
  assert.equal(restore.disabled,false,'Existing snapshot must not be overwritten before user approval');
  assert.equal($('#deck-a .deck-state').textContent,'NO TRACK','Never restore without user action');
  await restore.onclick();
  assert.equal($('#deck-a .deck-title').textContent,'After the last train');
  assert.equal($('#deck-a .deck-state').textContent,'READY');
  assert.equal($('#deck-b .deck-state').textContent,'NO TRACK');
  assert.equal(Number($('#deck-a .tempo').value),4);
  assert.equal(Number($('#high-a').value),-6);
  assert.equal(Number($('#volume-a').value),.7);
  assert.equal(Number($('#crossfade').value),.3);
  assert.equal(Number($('#master').value),.5);
  assert.equal($('#assignment-a').value,'thru');
  assert.equal($('#sync-master').value,'b');
  assert.equal($('#deck-a .pfl').getAttribute('aria-pressed'),'true');
  assert.match($('#toast').textContent,/Restored 1 deck\(s\), paused/);
});

test('Partial restore preserves the original checkpoint across pagehide and allows retry',async t=>{
  const {$,dom}=await domFixture(t);
  dom.window.HTMLMediaElement.prototype.pause=()=>{}; // jsdom has no media backend
  const previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');
  globalThis.AudioContext=SchedulingContext;
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
  const deck={trackId:'demo-1',position:2.5,rate:1.04,keyLocked:false,cueEnabled:false,
    loop:null,controls:{high:0,mid:0,low:0,filter:100,volume:.7,fxEcho:0,fxRoom:0}};
  const checkpoint=JSON.stringify({
    version:1,savedAt:Date.now()-1000,decks:[deck,{...deck,trackId:'missing-audio'},null,null],
    mixer:{master:.5,crossfade:.3,cueLevel:.4,cueMix:0,assignments:['thru','right','left','right'],syncLeader:'b'}
  });
  localStorage.setItem(SESSION_KEY,checkpoint);
  await import(`../public/app.js?partial=${crypto.randomUUID()}`);
  const button=$('#restore-session');
  await button.onclick();
  assert.equal($('#deck-a .deck-state').textContent,'READY');
  assert.match($('#toast').textContent,/1 track\(s\) unavailable/);
  assert.equal(button.disabled,false);
  dom.window.dispatchEvent(new dom.window.Event('pagehide'));
  assert.equal(localStorage.getItem(SESSION_KEY),checkpoint);
  await button.onclick();
  assert.equal(localStorage.getItem(SESSION_KEY),checkpoint);
  assert.match($('#toast').textContent,/Restored 1 deck\(s\), paused/);
});

test('RESTORE SET and autosave wait for an in-flight deck load',async t=>{
  const {$,dom}=await domFixture(t);
  dom.window.HTMLMediaElement.prototype.pause=()=>{}; // jsdom has no media backend
  const previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');
  globalThis.AudioContext=SchedulingContext;
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
  await import(`../public/app.js?loading=${crypto.randomUUID()}`);
  await $('#tracks [data-deck="0"]').onclick();
  dom.window.dispatchEvent(new dom.window.Event('pagehide'));
  const checkpoint=localStorage.getItem(SESSION_KEY);
  assert.ok(checkpoint);
  const loading=$('#tracks [data-deck="1"]').onclick();
  await Promise.resolve(); // action() dispatches the handler in a microtask
  assert.equal($('#deck-b .deck-state').textContent,'LOADING');
  await $('#restore-session').onclick();
  assert.match($('#toast').textContent,/wait for track loading/);
  dom.window.dispatchEvent(new dom.window.Event('pagehide'));
  assert.equal(localStorage.getItem(SESSION_KEY),checkpoint);
  await loading;
  assert.equal($('#deck-b .deck-state').textContent,'READY');
  dom.window.dispatchEvent(new dom.window.Event('pagehide'));
  assert.ok(JSON.parse(localStorage.getItem(SESSION_KEY)).decks[1]);
});
