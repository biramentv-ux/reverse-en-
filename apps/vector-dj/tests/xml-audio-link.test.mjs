import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture,xml,setFiles} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';
test('XML audio linking rejects duration mismatch, saves a matching file and makes the track playable',async t=>{
  const {$,document}=await domFixture(t),descriptor=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');let duration=30;
  globalThis.AudioContext=class extends SchedulingContext{async decodeAudioData(){return this.createBuffer(1,duration*48000,48000);}};
  t.after(()=>{if(descriptor)Object.defineProperty(globalThis,'AudioContext',descriptor);else delete globalThis.AudioContext;});
  await import(`../public/app.js?link=${crypto.randomUUID()}`);
  $('#rb-text').value=xml;$('#rb-preview').click();await $('#rb-import').onclick();
  const file=new File([new Uint8Array([1,2,3])],'test.wav',{lastModified:1});
  setFiles($('#rb-audio'),[{name:'too-large.wav',size:81*1024*1024}]);await $('#rb-audio').onchange({target:$('#rb-audio')});assert.match($('#rb-link-status').textContent,/80 MB/);
  setFiles($('#rb-audio'),[file]);await $('#rb-audio').onchange({target:$('#rb-audio')});assert.match($('#rb-link-status').textContent,/differs from XML/);assert.equal($('#rb-audio').disabled,false);
  duration=10;await $('#rb-audio').onchange({target:$('#rb-audio')});assert.match($('#rb-link-status').textContent,/Audio saved/);assert.equal($('#rb-audio').disabled,true);
  const row=[...document.querySelectorAll('#tracks tr')].find(row=>row.textContent.includes('Тест'));assert.match(row.textContent,/LOCAL FILE/);await row.querySelector('.load-button').onclick();assert.equal($('#deck-a .deck-title').textContent,'Тест & сет');assert.equal($('#deck-a [data-cue="0"]').classList.contains('saved'),true);
});
