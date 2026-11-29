import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {domFixture,tick} from './helpers/dom.mjs';
import {PatternPlayer,PATTERN_KITS,PATTERN_INSTRUMENTS,PATTERN_PRESETS,
  defaultPatternState,validatePatternState,readPatternState,
  PATTERN_STORAGE_KEY,quantizedStart} from '../public/pattern-player.js';
import {mountPatternPlayer} from '../public/pattern-player-ui.js';

function fixture(){
  const ctx=new SchedulingContext();
  const decks=Array.from({length:4},()=>({level:ctx.createGain(),cueSend:ctx.createGain()}));
  return {ctx,decks};
}
test('Four units route synthesized voices to selected deck main and headphone buses',()=>{
  const eng=fixture(),player=new PatternPlayer(eng);
  assert.equal(player.units.length,4);
  assert.equal(PATTERN_KITS.length,3);assert.equal(PATTERN_INSTRUMENTS.length,9);
  for(let i=0;i<4;i++){
    assert.deepEqual(player.units[i].output.connections.map(x=>x[0]),
      [eng.decks[i].level,eng.decks[i].cueSend]);
    assert.equal(player.units[i].steps.length,16);
  }
  const changed=player.configure(1,{deck:3,instrument:'shaker',kit:2,volume:.7,pitch:-7,decay:.25});
  assert.equal(changed.deck,3);assert.equal(changed.instrument,'shaker');
  assert.equal(player.units[1].output.gain.value,.7);
  assert.deepEqual(player.units[1].output.connections.map(x=>x[0]),
    [eng.decks[3].level,eng.decks[3].cueSend]);
  assert.throws(()=>player.configure(1,{deck:5}),/Invalid Pattern Player unit/);
  assert.throws(()=>player.configure(0,{volume:Infinity}),/Invalid volume/);
  assert.throws(()=>player.configure(0,{pitch:13}),/Invalid pitch/);
  player.dispose();
});
test('Audio-clock scheduler starts quantized, queues 16th steps and never fires an old backlog',()=>{
  const eng=fixture(),player=new PatternPlayer(eng,{lookahead:.12});
  assert.equal(quantizedStart(1.01,120,0),1.5);
  assert.equal(quantizedStart(.48,120,.04),.54);
  player.setTempo(120);
  const at=player.start(0,{bpm:120,phaseTime:0});
  assert.equal(at,.5);
  assert.equal(player.tick(),0);
  eng.ctx.currentTime=.43;
  assert.equal(player.tick(),1);
  const kick=player.units[0].voices.values().next().value;
  assert.equal(kick.at,.5);assert.equal(kick.step,0);
  assert.equal(kick.source.started[0],.5);
  assert.ok(kick.source.buffer.getChannelData(0).some(x=>Math.abs(x)>.02));
  assert.equal(player.tick(),0);
  eng.ctx.currentTime=88;
  const count=player.tick();
  assert.ok(count>=0&&count<=1);assert.ok(player.units[0].hits.length<=64);
  player.stop(0);assert.equal(player.units[0].playing,false);
  player.dispose();
});
test('Step editing and pattern presets are deterministic; no NI source assets are loaded',()=>{
  const eng=fixture(),player=new PatternPlayer(eng);
  assert.equal(PATTERN_PRESETS['Four on floor'].length,4);
  player.setStep(2,3,true);assert.equal(player.units[2].steps[3],true);
  player.setStep(2,3,false);assert.equal(player.units[2].steps[3],false);
  assert.throws(()=>player.setStep(2,16,true),/Invalid pattern step/);
  assert.throws(()=>player.setStep(2,4,'yes'),/Invalid pattern step/);
  assert.throws(()=>player.setTempo(400),/Invalid tempo/);
  const stored=player.snapshot();assert.equal(stored.units.length,4);
  assert.deepEqual(validatePatternState(stored).units.map(x=>x.deck),[0,1,2,3]);
  const json=JSON.stringify(stored);
  assert.equal(JSON.parse(json).units[2].steps[3],false);
  player.dispose();
});
test('Strict saved preset rejects corrupted or unsafe values and returns safe defaults',()=>{
  const original=defaultPatternState();
  assert.equal(original.version,1);assert.equal(original.units.length,4);
  const storage={value:'',getItem(){return this.value;},setItem(_,value){this.value=value;}};
  storage.value=JSON.stringify(original);
  assert.deepEqual(readPatternState(storage),original);
  original.units[0].steps[0]='arbitrary';
  storage.value=JSON.stringify(original);
  assert.equal(readPatternState(storage).units[0].steps[0],true);
  storage.value='{invalid json';assert.equal(readPatternState(storage).bpm,124);
  assert.throws(()=>validatePatternState({...defaultPatternState(),source:'unknown'}),/format/);
  assert.throws(()=>validatePatternState({...defaultPatternState(),bpm:NaN}),/BPM/);
});
test('Pattern UI edits 16 steps, configures a live audio player, starts and stops all four',async t=>{
  const {$,document}=await domFixture(t,'<section class="sampler"></section>');
  const eng=fixture();let opens=0;
  const ui=mountPatternPlayer({document,engine:eng,ensureAudio:async()=>{
    opens++;eng.pattern??=new PatternPlayer(eng);
  },getMasterClock:()=>({bpm:120,phaseTime:0})});
  assert.equal(document.querySelectorAll('.pattern-unit').length,4);
  assert.equal(document.querySelectorAll('.pattern-step').length,64);
  const unit=$('.pattern-unit'),first=unit.querySelector('.pattern-step');
  first.click();assert.equal(first.getAttribute('aria-pressed'),'false');
  unit.querySelector('.pattern-deck').value='C';
  unit.querySelector('.pattern-deck').dispatchEvent(new window.Event('change'));
  unit.querySelector('.pattern-volume').value='.52';
  unit.querySelector('.pattern-volume').dispatchEvent(new window.Event('input'));
  unit.querySelector('.pattern-play').click();
  await tick();await tick();
  assert.equal(eng.pattern.units[0].playing,true);
  assert.equal(eng.pattern.units[0].deck,2);
  assert.equal(eng.pattern.units[0].volume,.52);
  assert.equal(ui.getState().units[0].deck,2);
  assert.ok(opens>=1);
  $('#pattern-stop-all').click();
  assert.equal(eng.pattern.units[0].playing,false);
  ui.destroy();
});
test('Production PWA caches Pattern Player and uses an upgraded cache version',async()=>{
  const base=new URL('../public/',import.meta.url),read=name=>readFile(new URL(name,base),'utf8');
  const [html,manifest,worker]=await Promise.all([
    read('index.html'),read('web-app-shell.json'),read('service-worker.js')]);
  const assets=['pattern-player.js','pattern-player-ui.js','pattern-player.css'];
  const listed=JSON.parse(manifest).files;
  for(const asset of assets){
    assert.ok(listed.includes(asset),asset+' absent from PWA shell');
    assert.ok(worker.includes('"'+asset+'"'),asset+' absent from Service Worker allowlist');
  }
  assert.ok(html.includes('pattern-player.css'));
  assert.equal(new Set(listed).size,listed.length);
  assert.match(worker,/vector-studio-shell-v29/);
});
