import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {midiTargets} from '../public/midi-targets.js';

test('New deck controls are MIDI learnable and drive the real elements',()=>{
  const {window}=new JSDOM(`<div id="deck-a"><button class="roll-hold" data-roll="0.5"></button>
    <select class="key-shift"><option>-1</option><option selected>0</option><option>1</option></select>
    <input type="range" class="deck-gain" min="-12" max="12" step="0.5" value="0"><button aria-label="Deck a vocals mute"></button></div>`);
  const {document}=window,targets=new Map(midiTargets(document).map(t=>[t.id,t])),seen=[];
  assert.equal(targets.size,midiTargets(document).length);
  const roll=document.querySelector('.roll-hold');for(const type of ['roll-start','roll-end'])roll.addEventListener(type,e=>seen.push(type+':'+e.detail));
  targets.get('deck.a.rollHalf').run('pad');targets.get('deck.a.rollHalf').release('pad');assert.deepEqual(seen,['roll-start:pad','roll-end:pad']);
  targets.get('deck.a.keyUp').run();assert.equal(document.querySelector('.key-shift').value,'1');
  targets.get('deck.a.gain').set(1);assert.equal(document.querySelector('.deck-gain').value,'12');
  assert.equal(targets.get('deck.a.stemVocals').exists(),true);
});
