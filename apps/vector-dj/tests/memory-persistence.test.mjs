import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {domFixture} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';

test('Actual app persists authored memory points and restores them after a full UI reload',async t=>{
  const {$,document}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');
  globalThis.AudioContext=SchedulingContext;t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
  const boot=()=>import(`../public/app.js?memory=${crypto.randomUUID()}`);
  await boot();await $('#tracks .load-button').onclick();
  await $('#deck-a .memory-points > button').onclick();
  let row=$('#deck-a .memory-row');row.querySelector('[aria-label="Memory name"]').value='Opening';row.querySelector('[aria-label="Memory start seconds"]').value='2.125';row.querySelector('[aria-label="Memory loop end seconds"]').value='4.125';await row.querySelectorAll('button')[1].onclick();
  // Same track loaded in a second deck must see the same persisted marks.
  await document.querySelectorAll('#tracks .load-button')[1].onclick();assert.match($('#deck-b .memory-row').textContent,/Opening/);
  const source=await readFile(new URL('../public/index.html',import.meta.url),'utf8');document.documentElement.innerHTML=source.replace(/^.*?<html[^>]*>/s,'').replace(/<\/html>.*$/s,'');await boot();await $('#tracks .load-button').onclick();
  row=$('#deck-a .memory-row');assert.match(row.textContent,/Opening/);assert.equal(row.querySelector('[aria-label="Memory start seconds"]').value,'2.125');assert.equal(row.querySelector('[aria-label="Memory loop end seconds"]').value,'4.125');
  await row.querySelectorAll('button')[2].onclick();assert.equal($('#deck-a .memory-row'),null);
});
