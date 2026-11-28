import test from 'node:test';
import assert from 'node:assert/strict';
import {audioContextReport,audioReportText} from '../public/audio-diagnostics.js';
import {domFixture} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';

test('Audio context report uses exact browser-provided milliseconds and labels its limitations',()=>{
 const m=audioContextReport({sampleRate:48000,baseLatency:.005,outputLatency:.012,state:'running'});
 assert.deepEqual(m,{ready:true,sampleRate:48000,baseLatencyMs:5,outputLatencyMs:12,reportedTotalMs:17,state:'running'});
 assert.match(audioReportText(m),/NOT measured round-trip latency/);
});
test('Unknown or invalid output latency is not invented as zero',()=>{
 const m=audioContextReport({sampleRate:44100,baseLatency:.01,state:'running'});
 assert.equal(m.outputLatencyMs,null);assert.equal(m.reportedTotalMs,null);assert.match(audioReportText(m),/not reported/);
 const n=audioContextReport({sampleRate:44100,baseLatency:-1,outputLatency:NaN,state:'suspended'});
 assert.equal(n.baseLatencyMs,null);assert.equal(n.ready,false);
});
test('Unavailable audio engine is reported instead of generating a fake benchmark',()=>{
 const m=audioContextReport(null);assert.equal(m.ready,false);assert.equal(m.sampleRate,null);
 assert.match(audioReportText(m),/unavailable/);
});
test('Audio settings exposes an explicit preflight that does not request a microphone',async t=>{
 const {$}=await domFixture(t);
 const original=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');
 globalThis.AudioContext=class extends SchedulingContext {
   constructor(){super();this.sampleRate=48000;this.baseLatency=.007;this.outputLatency=.019;}
 };
 t.after(()=>{if(original)Object.defineProperty(globalThis,'AudioContext',original);else delete globalThis.AudioContext;});
 await import(`../public/app.js?audioDiag=${crypto.randomUUID()}`);
 const button=$('#audio-settings .audio-diagnostics-refresh');
 assert.ok(button);
 await button.onclick();
 const status=$('#audio-settings .audio-diagnostics-status').textContent;
 assert.match(status,/48000 Hz/);
 assert.match(status,/7.00 ms/);
 assert.match(status,/19.00 ms/);
 assert.match(status,/NOT measured round-trip latency/);
});
