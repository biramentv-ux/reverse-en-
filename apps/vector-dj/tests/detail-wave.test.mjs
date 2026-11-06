import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture} from './helpers/dom.mjs';
import {SchedulingContext} from './helpers/audio-context.mjs';
test('Detailed waveform renders audio and seeks within its eight-second window',async t=>{
  const {$,document,dom}=await domFixture(t),previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext');let frame,ctx;globalThis.requestAnimationFrame=fn=>{frame=fn;return 1;};globalThis.AudioContext=class extends SchedulingContext{constructor(){super();ctx=this;}createAnalyser(){const analyser=super.createAnalyser();analyser.getByteTimeDomainData=data=>data.fill(128);return analyser;}};t.after(()=>{if(previous)Object.defineProperty(globalThis,'AudioContext',previous);else delete globalThis.AudioContext;});
  const draws=new Map();dom.window.HTMLCanvasElement.prototype.getContext=function(){const canvas=this;return {setTransform(){},clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fillRect(){draws.set(canvas,(draws.get(canvas)||0)+1);},fillText(){}};};
  await import(`../public/app.js?detail=${crypto.randomUUID()}`);const canvas=$('#deck-a .detail-wave');Object.defineProperty(canvas,'clientWidth',{value:400});Object.defineProperty(canvas,'clientHeight',{value:64});canvas.getBoundingClientRect=()=>({left:100,width:400});
  await document.querySelector('#tracks .load-button').onclick();frame();assert.ok(draws.get(canvas)>30);canvas.onclick({target:canvas,clientX:400});await $('#deck-a .play').onclick();assert.ok(Math.abs(ctx.sources.at(-1).started[1]-2)<1e-9);
  await $('#deck-a .play').onclick();canvas.onclick({target:canvas,clientX:100});await $('#deck-a .play').onclick();assert.ok(Math.abs(ctx.sources.at(-1).started[1]-2)<1e-9);
});
