import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {domFixture} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';

test('Hot loop persists through a full app reload and can be cleared',async t=>{
  const {$,document}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');
  globalThis.AudioContext=SchedulingContext;t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
  const boot=()=>import(`../public/app.js?hotLoop=${crypto.randomUUID()}`),seek=value=>{const input=$('#deck-a .seek');input.value=String(value);input.oninput({target:input});};
  await boot();await $('#tracks .load-button').onclick();seek(2);$('#deck-a [aria-label="Set manual loop IN"]').click();seek(4);$('#deck-a [aria-label="Set manual loop OUT"]').click();await $('#deck-a [data-cue="0"]').onclick({shiftKey:false});
  const source=await readFile(new URL('../public/index.html',import.meta.url),'utf8');document.documentElement.innerHTML=source.replace(/^.*?<html[^>]*>/s,'').replace(/<\/html>.*$/s,'');await boot();await $('#tracks .load-button').onclick();
  const pad=$('#deck-a [data-cue="0"]');assert.match(pad.title,/Loop 2\.000–4\.000/);await pad.onclick({shiftKey:true});assert.match(pad.title,/Click to set cue/);
  document.documentElement.innerHTML=source.replace(/^.*?<html[^>]*>/s,'').replace(/<\/html>.*$/s,'');await boot();await $('#tracks .load-button').onclick();assert.match($('#deck-a [data-cue="0"]').title,/Click to set cue/);
});
test('Hot cues 9–16 persist and slot 16 is reachable through MIDI',async t=>{
  const {$,document}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');let ctx;globalThis.AudioContext=class extends SchedulingContext{constructor(){super();ctx=this;}};t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
  const boot=()=>import(`../public/app.js?highHot=${crypto.randomUUID()}`),seek=value=>{const input=$('#deck-a .seek');input.value=String(value);input.oninput({target:input});};await boot();await $('#tracks .load-button').onclick();assert.equal(document.querySelectorAll('#deck-a .pad').length,16);$('#deck-a .smart-cue').click();seek(5);await $('#deck-a [data-cue="15"]').onclick({shiftKey:false});
  const source=await readFile(new URL('../public/index.html',import.meta.url),'utf8');document.documentElement.innerHTML=source.replace(/^.*?<html[^>]*>/s,'').replace(/<\/html>.*$/s,'');await boot();await $('#tracks .load-button').onclick();assert.match($('#deck-a [data-cue="15"]').title,/5\.000/);assert.equal($('#deck-a .smart-cue').getAttribute('aria-pressed'),'true');
  const {midiTargets}=await import('../public/midi-targets.js');const target=midiTargets(document).find(t=>t.id==='deck.a.cue16');assert.ok(target.available());target.run('high-pad');await new Promise(resolve=>setImmediate(resolve));assert.equal(ctx.sources.at(-1).started[1],5);
});
