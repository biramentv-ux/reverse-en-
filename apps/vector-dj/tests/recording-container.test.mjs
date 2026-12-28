import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture} from './helpers/dom.mjs';
import {mountMixRecorder} from '../public/mix-recorder-ui.js';

function mount({dom,document}, supported){
  const previous=Object.getOwnPropertyDescriptor(globalThis,'MediaRecorder');
  let recorder, pickerOptions, writes=0, closes=0, aborts=0;
  class Recorder{
    static isTypeSupported(mime){return mime===supported;}
    constructor(stream,options){this.state='inactive';this.options=options;recorder=this;}
    start(){this.state='recording';}
    stop(){this.state='inactive';this.ondataavailable({data:new Blob(['test-only'])});return this.onstop();}
  }
  globalThis.MediaRecorder=Recorder;dom.window.MediaRecorder=Recorder;
  dom.window.showSaveFilePicker=async options=>{pickerOptions=options;return {async createWritable(){return {async write(){writes++;},async close(){closes++;},async abort(){aborts++;}};}};};
  const controller=mountMixRecorder({document,window:dom.window,engine:{async init(){},recordBus:{stream:{}}},action:fn=>fn,notify(){},time:()=>''});
  return {controller,get recorder(){return recorder;},get pickerOptions(){return pickerOptions;},get writes(){return writes;},get closes(){return closes;},get aborts(){return aborts;},restore(){if(previous)Object.defineProperty(globalThis,'MediaRecorder',previous);else delete globalThis.MediaRecorder;}};
}
for(const [mime,extension,container] of [['audio/ogg;codecs=opus','ogg','audio/ogg'],['audio/webm;codecs=opus','webm','audio/webm']]){
  test(`Direct recording picker and encoder agree on ${extension} container`,async t=>{
    const fixture=await domFixture(t),state=mount(fixture,mime);t.after(()=>state.restore());
    await fixture.$('#record-hour').onclick();
    assert.match(state.pickerOptions.suggestedName,new RegExp(`\\.${extension}$`));
    assert.deepEqual(state.pickerOptions.types[0].accept,{[container]:[`.${extension}`]});
    assert.equal(state.recorder.options.mimeType,mime);
    await state.recorder.stop();
    assert.equal(state.writes,1);assert.equal(state.closes,1);assert.equal(state.aborts,0);
    assert.equal(state.controller.isRecording(),false);
  });
}
test('No supported encoding rejects direct recording before opening the file picker',async t=>{
  const fixture=await domFixture(t),state=mount(fixture,null);t.after(()=>state.restore());
  await assert.rejects(fixture.$('#record-hour').onclick(),/No supported recording codec/);
  assert.equal(state.pickerOptions,undefined);assert.equal(state.recorder,undefined);
  assert.equal(state.controller.isRecording(),false);
  assert.equal(fixture.$('#record').disabled,false);assert.equal(fixture.$('#record-hour').disabled,false);
});
