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
  recorder.ondataavailable({data:new Blob([])});
  await $('#record').onclick();assert.equal($('#recording-dialog').open,true);assert.match($('#recording-download').download,/^vector-mix-.*\.webm$/);assert.match($('#recording-download').href,/^blob:/);assert.equal($('#record').classList.contains('active'),false);
  $('#close-recording').click();assert.equal($('#recording-dialog').open,false);
  const unsaved=new dom.window.Event('beforeunload',{cancelable:true});dom.window.dispatchEvent(unsaved);assert.equal(unsaved.defaultPrevented,true);
  await $('#record').onclick();assert.equal($('#recording-dialog').open,true);assert.equal(recorder.state,'inactive');$('#recording-discard').click();assert.equal($('#recording-discard-confirmation').hidden,false);$('#recording-discard-cancel').click();assert.equal($('#recording-discard-confirmation').hidden,true);assert.match($('#recording-download').href,/^blob:/);$('#recording-discard').click();$('#recording-discard-confirm').click();
  await $('#record').onclick();await $('#record').onclick();assert.equal($('#recording-dialog').open,true);$('#recording-discard').click();$('#recording-discard-confirm').click();
  const idle=new dom.window.Event('beforeunload',{cancelable:true});dom.window.dispatchEvent(idle);assert.equal(idle.defaultPrevented,false);
});
test('Recorder errors label partial files and empty recordings are not offered as successful downloads',async t=>{
  const {$,dom}=await domFixture(t),oldAudio=Object.getOwnPropertyDescriptor(globalThis,'AudioContext'),oldRecorder=Object.getOwnPropertyDescriptor(globalThis,'MediaRecorder');let active;
  globalThis.AudioContext=SchedulingContext;class Recorder{static isTypeSupported(mime){return mime==='audio/webm;codecs=opus';}constructor(){this.state='inactive';active=this;}start(){this.state='recording';}stop(){this.state='inactive';this.onstop();}}
  globalThis.MediaRecorder=Recorder;dom.window.MediaRecorder=Recorder;dom.window.HTMLMediaElement.prototype.pause=function(){};t.after(()=>{for(const [name,value] of [['AudioContext',oldAudio],['MediaRecorder',oldRecorder]])if(value)Object.defineProperty(globalThis,name,value);else delete globalThis[name];});
  await import(`../public/app.js?recordingError=${crypto.randomUUID()}`);await $('#record').onclick();active.ondataavailable({data:new Blob(['partial'])});active.onerror();assert.equal($('#record').disabled,true);active.stop();assert.equal($('#recording-dialog').open,true);assert.match($('#recording-size').textContent,/INCOMPLETE RECORDING/);$('#recording-discard').click();$('#recording-discard-confirm').click();
  await $('#record').onclick();active.onerror();active.stop();assert.equal($('#recording-dialog').open,false);assert.match($('#toast').textContent,/No audio data/);assert.equal($('#record').disabled,false);
});
test('Repeated start while audio initializes creates only one recorder',async t=>{
  const {$,dom}=await domFixture(t),oldAudio=Object.getOwnPropertyDescriptor(globalThis,'AudioContext'),oldRecorder=Object.getOwnPropertyDescriptor(globalThis,'MediaRecorder');let resume,instances=0;
  globalThis.AudioContext=class extends SchedulingContext{resume(){return new Promise(resolve=>{resume=resolve;});}};
  class Recorder{static isTypeSupported(mime){return mime==='audio/webm;codecs=opus';}constructor(){instances++;this.state='inactive';}start(){this.state='recording';}}
  globalThis.MediaRecorder=Recorder;dom.window.MediaRecorder=Recorder;t.after(()=>{for(const [name,value] of [['AudioContext',oldAudio],['MediaRecorder',oldRecorder]])if(value)Object.defineProperty(globalThis,name,value);else delete globalThis[name];});
  await import(`../public/app.js?recordingStart=${crypto.randomUUID()}`);const first=$('#record').onclick();await new Promise(resolve=>setImmediate(resolve));assert.equal($('#record').disabled,true);await $('#record').onclick();assert.equal(instances,0);resume();await first;assert.equal(instances,1);assert.equal($('#record').disabled,false);
});
test('Unload remains guarded after stop until the final audio data arrives',async t=>{
  const {$,dom}=await domFixture(t),oldAudio=Object.getOwnPropertyDescriptor(globalThis,'AudioContext'),oldRecorder=Object.getOwnPropertyDescriptor(globalThis,'MediaRecorder');let active;
  globalThis.AudioContext=SchedulingContext;class Recorder{static isTypeSupported(mime){return mime==='audio/webm;codecs=opus';}constructor(){this.state='inactive';active=this;}start(){this.state='recording';}stop(){this.state='inactive';}}
  globalThis.MediaRecorder=Recorder;dom.window.MediaRecorder=Recorder;dom.window.HTMLMediaElement.prototype.pause=function(){};t.after(()=>{for(const [name,value] of [['AudioContext',oldAudio],['MediaRecorder',oldRecorder]])if(value)Object.defineProperty(globalThis,name,value);else delete globalThis[name];});
  await import(`../public/app.js?recordingFinish=${crypto.randomUUID()}`);await $('#record').onclick();await $('#record').onclick();assert.equal(active.state,'inactive');assert.equal($('#record').disabled,true);
  const pending=new dom.window.Event('beforeunload',{cancelable:true});dom.window.dispatchEvent(pending);assert.equal(pending.defaultPrevented,true);
  active.ondataavailable({data:new Blob(['partial'])});active.onstop();const finished=new dom.window.Event('beforeunload',{cancelable:true});dom.window.dispatchEvent(finished);assert.equal(finished.defaultPrevented,true);assert.equal($('#recording-dialog').open,true);$('#recording-discard').click();$('#recording-discard-confirm').click();const discarded=new dom.window.Event('beforeunload',{cancelable:true});dom.window.dispatchEvent(discarded);assert.equal(discarded.defaultPrevented,false);
});
