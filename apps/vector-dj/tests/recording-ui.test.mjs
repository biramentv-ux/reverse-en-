import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';
test('Recording UI captures supplied chunks, offers download and protects an active recording on unload',async t=>{
  const {$,dom}=await domFixture(t),oldAudio=Object.getOwnPropertyDescriptor(globalThis,'AudioContext'),oldRecorder=Object.getOwnPropertyDescriptor(globalThis,'MediaRecorder');let recorder;
  globalThis.AudioContext=SchedulingContext;
  class Recorder {
    static isTypeSupported(mime){return mime==='audio/webm;codecs=opus';}
    constructor(stream,options){this.state='inactive';this.options=options;recorder=this;}
    start(){this.state='recording';}
    stop(){this.state='inactive';this.ondataavailable({data:new Blob(['test-only-encoded-chunk'])});this.onstop();}
  }
  // Recorder boundary double: this tests lifecycle and download UI, not encoding.
  globalThis.MediaRecorder=Recorder;dom.window.MediaRecorder=Recorder;dom.window.HTMLMediaElement.prototype.pause=function(){};
  t.after(()=>{for(const [name,value] of [['AudioContext',oldAudio],['MediaRecorder',oldRecorder]])if(value)Object.defineProperty(globalThis,name,value);else delete globalThis[name];});
  await import(`../public/app.js?recording=${crypto.randomUUID()}`);
  await $('#record').onclick();assert.equal(recorder.state,'recording');assert.equal($('#record').classList.contains('active'),true);
  const unload=new dom.window.Event('beforeunload',{cancelable:true});dom.window.dispatchEvent(unload);assert.equal(unload.defaultPrevented,true);
  recorder.ondataavailable({data:new Blob([])});recorder.onerror();assert.match($('#toast').textContent,/Recording failed/);
  await $('#record').onclick();assert.equal($('#recording-dialog').open,true);assert.match($('#recording-download').download,/^vector-mix-.*\.webm$/);assert.match($('#recording-download').href,/^blob:/);assert.equal($('#record').classList.contains('active'),false);
  $('#close-recording').click();assert.equal($('#recording-dialog').open,false);
  await $('#record').onclick();await $('#record').onclick();assert.equal($('#recording-dialog').open,true);
  const idle=new dom.window.Event('beforeunload',{cancelable:true});dom.window.dispatchEvent(idle);assert.equal(idle.defaultPrevented,false);
  URL.revokeObjectURL($('#recording-download').href);
});
