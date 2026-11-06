import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture,tick} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';
test('Keyboard starts loaded decks, Space stops them, and editing or dialogs suppress shortcuts',async t=>{
  const {$,document,dom}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');let context;
  globalThis.AudioContext=class extends SchedulingContext{constructor(){super();context=this;}};
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
  await import(`../public/app.js?keyboard=${crypto.randomUUID()}`);
  await document.querySelector('#tracks .load-button').onclick();
  async function key(code,target=document,options={}){const event=new dom.window.KeyboardEvent('keydown',{code,bubbles:true,cancelable:true,...options});target.dispatchEvent(event);await tick();return event;}
  let count=context.sources.length;
  await key('Digit1',$('#search'));await key('Digit1',document,{ctrlKey:true});await key('Digit1',document,{altKey:true});await key('Digit1',document,{metaKey:true});await key('Digit1',document,{repeat:true});assert.equal(context.sources.length,count);
  $('#guide').showModal();await key('Digit1');assert.equal(context.sources.length,count);$('#guide').close();
  const play=await key('Digit1');assert.equal(play.defaultPrevented,true);assert.equal(context.sources.length,count+1);
  const source=context.sources.at(-1);await key('Space');assert.ok(source.stopped>=context.currentTime);
  await key('Digit1');assert.equal(context.sources.length,count+2);await key('Digit1');
  await key('KeyZ');assert.match($('#toast').textContent,/Choose a source track/);
  await key('Digit4');assert.equal(context.sources.length,count+2);
});
test('Gate keyboard shortcut honors immediate release and stops a held sample',async t=>{
  const {$,document,dom}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');let context;
  globalThis.AudioContext=class extends SchedulingContext{constructor(){super();context=this;}};t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
  await import(`../public/app.js?gateKeyboard=${crypto.randomUUID()}`);$('#sample-mode').value='gate';await $('#sample-load').onclick();const initial=context.sources.length;
  document.dispatchEvent(new dom.window.KeyboardEvent('keydown',{code:'KeyZ',bubbles:true}));document.dispatchEvent(new dom.window.KeyboardEvent('keyup',{code:'KeyZ',bubbles:true}));await tick();assert.equal(context.sources.length,initial);
  document.dispatchEvent(new dom.window.KeyboardEvent('keydown',{code:'KeyZ',bubbles:true}));await tick();assert.equal(context.sources.length,initial+1);const source=context.sources.at(-1);
  document.dispatchEvent(new dom.window.KeyboardEvent('keyup',{code:'KeyZ',bubbles:true}));assert.ok(source.stopped>=context.currentTime);
});
test('Typing a sampler shortcut in search does not release a pad held by pointer',async t=>{
  const {$,dom}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');let context;
  globalThis.AudioContext=class extends SchedulingContext{constructor(){super();context=this;}};t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
  await import(`../public/app.js?gateTyping=${crypto.randomUUID()}`);$('#sample-mode').value='gate';await $('#sample-load').onclick();const pad=$('.sample-pad');pad.onpointerdown({button:0,shiftKey:false,pointerId:1});await tick();const source=context.sources.at(-1);assert.equal(source.stopped,undefined);
  $('#search').dispatchEvent(new dom.window.KeyboardEvent('keydown',{code:'KeyZ',bubbles:true}));$('#search').dispatchEvent(new dom.window.KeyboardEvent('keyup',{code:'KeyZ',bubbles:true}));assert.equal(source.stopped,undefined);pad.onpointerup({pointerId:1});assert.ok(source.stopped>=context.currentTime);
});
