import test from 'node:test';import assert from 'node:assert/strict';import {domFixture,tick} from './helpers/dom.mjs';import {SchedulingContext} from './helpers/audio-context.mjs';
test('Separate-device UI selects distinct outputs and stops on device change',async t=>{
 const {$,dom}=await domFixture(t),old=Object.getOwnPropertyDescriptor(globalThis,'AudioContext'),devices=new dom.window.EventTarget();devices.enumerateDevices=async()=>[{kind:'audiooutput',deviceId:'default',label:'Default'},{kind:'audiooutput',deviceId:'master',label:'Master <safe>'},{kind:'audiooutput',deviceId:'cue',label:'Headphones'}];Object.defineProperty(navigator,'mediaDevices',{value:devices,configurable:true});let ctx;
 globalThis.AudioContext=class extends SchedulingContext{constructor(){super();ctx=this;}async setSinkId(id){this.sinkId=id;}};const proto=dom.window.HTMLMediaElement.prototype;proto.setSinkId=async function(id){this.testSink=id;};proto.play=async function(){this.testPlaying=true;};proto.pause=function(){this.testPlaying=false;};t.after(()=>{if(old)Object.defineProperty(globalThis,'AudioContext',old);else delete globalThis.AudioContext;});
 await import(`../public/app.js?outputDevices=${crypto.randomUUID()}`);const root=$('#audio-settings');await root.querySelector('.audio-refresh').onclick();assert.equal(root.querySelectorAll('.audio-master option').length,2);assert.equal(root.querySelector('.audio-master option').textContent,'Master <safe>');await root.querySelector('.audio-apply').onclick();assert.equal(ctx.sinkId,'master');assert.equal($('#output-mode').value,'dual');assert.match(root.querySelector('.audio-device-status').textContent,/active/);
 devices.dispatchEvent(new dom.window.Event('devicechange'));await tick();await tick();assert.equal(ctx.sinkId,'');assert.equal($('#output-mode').value,'stereo');assert.match(root.querySelector('.audio-device-status').textContent,/device changed/i);
});
test('Unavailable or identical device choices do not start separate audio',async t=>{
 const {$,dom}=await domFixture(t),devices=new dom.window.EventTarget();devices.enumerateDevices=async()=>[{kind:'audiooutput',deviceId:'same',label:'Only output'}];Object.defineProperty(navigator,'mediaDevices',{value:devices,configurable:true});await import(`../public/app.js?outputSingle=${crypto.randomUUID()}`);const root=$('#audio-settings');await root.querySelector('.audio-refresh').onclick();assert.equal(root.querySelector('.audio-apply').disabled,true);assert.match(root.querySelector('.audio-device-status').textContent,/Two distinct/);
});

test('A device change during output activation stops the newly started cue stream',async t=>{
 const {$,dom}=await domFixture(t),old=Object.getOwnPropertyDescriptor(globalThis,'AudioContext'),devices=new dom.window.EventTarget();devices.enumerateDevices=async()=>[{kind:'audiooutput',deviceId:'master',label:'Master'},{kind:'audiooutput',deviceId:'cue',label:'Cue'}];Object.defineProperty(navigator,'mediaDevices',{value:devices,configurable:true});let release,ctx;
 globalThis.AudioContext=class extends SchedulingContext{constructor(){super();ctx=this;}async setSinkId(id){if(id==='master')await new Promise(resolve=>{release=resolve;});this.sinkId=id;}};const proto=dom.window.HTMLMediaElement.prototype;proto.setSinkId=async()=>{};proto.play=async()=>{};proto.pause=function(){this.testPaused=true;};t.after(()=>{if(old)Object.defineProperty(globalThis,'AudioContext',old);else delete globalThis.AudioContext;});
 await import(`../public/app.js?outputRace=${crypto.randomUUID()}`);const root=$('#audio-settings');await root.querySelector('.audio-refresh').onclick();const starting=root.querySelector('.audio-apply').onclick();for(let i=0;i<20&&!release;i++)await tick();assert.equal(typeof release,'function');devices.dispatchEvent(new dom.window.Event('devicechange'));release();await starting;for(let i=0;i<10&&ctx.sinkId!=='';i++)await tick();assert.equal(ctx.sinkId,'');assert.equal($('#output-mode').value,'stereo');assert.match(root.querySelector('.audio-device-status').textContent,/device changed/i);
});

test('Headphone mix is adjustable through MIDI and reports the blend',async t=>{
 const {$,document}=await domFixture(t);await import(`../public/app.js?cueMix=${crypto.randomUUID()}`);const {midiTargets}=await import('../public/midi-targets.js'),{MidiRouter}=await import('../public/midi-router.js'),router=new MidiRouter(midiTargets(document)),device={id:'cue-test'};
 router.setMappings([{deviceId:device.id,type:'cc',channel:0,number:21,target:'mix.cueMix',mode:'absolute',pickup:false,invert:false}]);assert.equal(router.handle(device,[0xb0,21,127]).kind,'applied');assert.equal($('#cue-mix-value').textContent,'MASTER');assert.equal(router.handle(device,[0xb0,21,0]).kind,'applied');assert.equal($('#cue-mix-value').textContent,'PFL');
});

test('An idle devicechange invalidates stale output choices until refreshed',async t=>{
 const {$,dom}=await domFixture(t),devices=new dom.window.EventTarget();
 let listed=[{kind:'audiooutput',deviceId:'old-master',label:'Old master'},{kind:'audiooutput',deviceId:'old-cue',label:'Old cue'}];
 devices.enumerateDevices=async()=>listed;
 Object.defineProperty(navigator,'mediaDevices',{value:devices,configurable:true});
 await import(`../public/app.js?outputRefresh=${crypto.randomUUID()}`);
 const root=$('#audio-settings'),select=root.querySelector('.audio-master'),apply=root.querySelector('.audio-apply');
 await root.querySelector('.audio-refresh').onclick();
 assert.equal(apply.disabled,false);assert.equal(select.value,'old-master');
 listed=[{kind:'audiooutput',deviceId:'new-master',label:'New master'},{kind:'audiooutput',deviceId:'new-cue',label:'New cue'}];
 devices.dispatchEvent(new dom.window.Event('devicechange'));await tick();await tick();
 assert.equal(apply.disabled,true);assert.equal(select.options.length,0);assert.match(root.querySelector('.audio-device-status').textContent,/refresh/i);
 await root.querySelector('.audio-refresh').onclick();
 assert.equal(apply.disabled,false);assert.equal(select.value,'new-master');
 assert.equal(root.querySelector('.audio-headphones').value,'new-cue');
});

test('A pending enumeration cannot restore choices invalidated by devicechange',async t=>{
 const {$,dom}=await domFixture(t),devices=new dom.window.EventTarget();let release;
 devices.enumerateDevices=()=>new Promise(resolve=>{release=resolve;});
 Object.defineProperty(navigator,'mediaDevices',{value:devices,configurable:true});
 await import(`../public/app.js?outputEnumRace=${crypto.randomUUID()}`);
 const root=$('#audio-settings'),refresh=root.querySelector('.audio-refresh');
 const refreshing=refresh.onclick();for(let i=0;i<20&&!release;i++)await tick();assert.equal(typeof release,'function');
 devices.dispatchEvent(new dom.window.Event('devicechange'));
 release([{kind:'audiooutput',deviceId:'old-master',label:'Old master'},{kind:'audiooutput',deviceId:'old-cue',label:'Old cue'}]);await refreshing;await tick();
 assert.equal(root.querySelector('.audio-apply').disabled,true);
 assert.equal(root.querySelector('.audio-master').options.length,0);
 assert.match(root.querySelector('.audio-device-status').textContent,/refresh/i);
 devices.enumerateDevices=async()=>[{kind:'audiooutput',deviceId:'new-master'},{kind:'audiooutput',deviceId:'new-cue'}];await refresh.onclick();
 assert.equal(root.querySelector('.audio-apply').disabled,false);assert.equal(root.querySelector('.audio-master').value,'new-master');
});
