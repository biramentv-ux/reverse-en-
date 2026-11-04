import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture,setFiles} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';
test('Audio import UI keeps unique decoded files and recovers after corrupt or oversized input',async t=>{
  const {$,document}=await domFixture(t),descriptor=Object.getOwnPropertyDescriptor(globalThis,'AudioContext'),warnings=[];let decoded=0;
  const warn=console.warn;console.warn=(...args)=>warnings.push(args);
  globalThis.AudioContext=class extends SchedulingContext{
    async decodeAudioData(bytes){decoded++;if(new Uint8Array(bytes)[0]===255)throw new Error('decode failed');return this.createBuffer(1,48000,48000);}
  };
  t.after(()=>{console.warn=warn;if(descriptor)Object.defineProperty(globalThis,'AudioContext',descriptor);else delete globalThis.AudioContext;});
  await import(`../public/app.js?importTest=${crypto.randomUUID()}`);
  // The decoder boundary is stubbed: this verifies UI/persistence, not codecs.
  const valid=new File([new Uint8Array([1,2,3])],'set.wav',{lastModified:123}),bad=new File([new Uint8Array([255])],'broken.wav');
  setFiles($('#file-input'),[valid,valid,bad,{name:'huge.wav',size:81*1024*1024}]);
  await $('#file-input').onchange({target:$('#file-input')});
  assert.equal(document.querySelectorAll('#tracks tr').length,4);assert.equal(decoded,2);assert.equal(warnings.length,2);assert.match($('#toast').textContent,/Imported 1 track · 3 skipped/);assert.equal($('#import-button').disabled,false);assert.equal($('#file-input').value,'');
  const second=new File([new Uint8Array([2])],'second.wav',{lastModified:124});setFiles($('#file-input'),[second]);await $('#file-input').onchange({target:$('#file-input')});
  assert.equal(document.querySelectorAll('#tracks tr').length,5);assert.match($('#toast').textContent,/Imported 1 track/);
  const row=[...document.querySelectorAll('#tracks tr')].find(row=>row.textContent.includes('set'));await row.querySelector('.load-button').onclick();assert.equal($('#deck-a .deck-title').textContent,'set');
});
