import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture,tick,setFiles} from './helpers/dom.mjs';
import {mountDvsLab} from '../public/dvs-lab-ui.js';
import {mountM3ULibrary} from '../public/m3u-library-ui.js';
import {mountSeratoFxReference,SERATO_FX_REFERENCE} from '../public/serato-fx-reference.js';
import {midiTargets} from '../public/midi-targets.js';
test('DVS diagnostics require explicit input capture and show no false hardware certification',async t=>{
  const {$,document}=await domFixture(t,'<dialog id="audio-settings"></dialog>');
  const root=$('#audio-settings'),engine={decks:[]};
  let requested=0;
  const devices={
    enumerateDevices:async()=>[{kind:'audioinput',deviceId:'input-a',label:'Stereo line in'},
      {kind:'audiooutput',deviceId:'output-a',label:'Headphones'}],
    getUserMedia:async()=>{requested++;throw Error('Do not capture without click');}
  };
  const ui=mountDvsLab({document,root,engine,ensureAudio:async()=>{},mediaDevices:devices});
  assert.equal(requested,0,'mount must never prompt for microphone access');
  assert.match($('.dvs-status').textContent,/No permission/);
  assert.ok($('.dvs-mode option[value="abs"]').disabled);
  assert.equal($('.dvs-arm').disabled,true);
  assert.equal(await ui.refreshDevices(),1);
  assert.equal($('.dvs-device').value,'input-a');
  const report=await ui.checkHardware();
  assert.equal(report.seratoCertified,false);
  assert.equal(report.noisemapDecoder,false);
  assert.equal(report.nativeAsio,false);
  assert.equal(report.detectedInputs,1);
  assert.equal(report.detectedOutputs,1);
  assert.equal(requested,0);
  ui.destroy();assert.equal(root.children.length,0);
});
test('M3U History browser UI requires preview then confirmation before new crate',async t=>{
  const {$,document}=await domFixture(t,'<section class="library"></section>');
  const tracks=[{id:'a',title:'Track A',artist:'Artist',location:'file:///music/Track%20A.wav',seed:1},
    {id:'b',title:'Track B',artist:'Singer',seed:1}];
  const created=[];
  const ui=mountM3ULibrary({document,getTracks:()=>tracks,
    importPlaylist:async playlist=>created.push(playlist)});
  assert.equal($('.m3u-commit').disabled,true);
  const result=await ui.inspect('#EXTM3U\n'+
    '/music/Track A.wav\n'+
    '#EXTINF:-1,Singer - Track B\n/elsewhere/notfound.wav\n'+
    '/lost/unavailable.wav');
  assert.deepEqual(result.trackIds,['a','b']);
  assert.equal(result.unmatched.length,1);
  assert.equal(created.length,0);
  $('.m3u-name').value='My Serato History';
  assert.equal(await ui.commit(),true);
  assert.deepEqual(created,[{name:'My Serato History',trackIds:['a','b']}]);
  assert.equal($('.m3u-commit').disabled,true);
  assert.deepEqual(tracks.map(t=>t.id),['a','b']);
  ui.destroy();
});
test('Serato FX family quick-pick controls actual VECTOR DSP rack instead of fake FX status',async t=>{
  const {$,document}=await domFixture(t,
    '<section class="console"></section><div id="deck-a"><details class="traktor-effects">'+
    '<select class="tfx-mode"><option value="single">Single</option></select>'+
    '<div class="tfx-slot" data-fx-slot="0"><select class="tfx-select">'+
    '<option value="">Off</option><option value="Delay">Delay</option>'+
    '<option value="Flanger">Flanger</option></select>'+
    '<input class="tfx-on" type="checkbox"><input class="tfx-amount" type="range" min="0" max="1" value=".5">'+
    '</div></details></div>');
  let changes=0;
  const fx=$('.tfx-select'),wet=$('.tfx-amount'),on=$('.tfx-on');
  fx.addEventListener('change',()=>changes++);
  wet.addEventListener('input',()=>changes++);
  on.addEventListener('change',()=>changes++);
  const ui=mountSeratoFxReference({document});
  $('.serato-fx-name').value=String(SERATO_FX_REFERENCE.findIndex(x=>x.name==='Echo'));
  const selected=ui.apply();
  assert.equal(selected.vector,'Delay');
  assert.equal(fx.value,'Delay');
  assert.equal(on.checked,true);
  assert.equal(wet.value,String(selected.wet));
  assert.equal(changes,3,'Real DSP slot select, wet and on controls receive events');
  ui.bypass();assert.equal(on.checked,false);
  ui.destroy();
});
test('Standard MIDI Learn exposes unlicensed Scratch Bank and Cue Edit targets',async t=>{
  const {$,document}=await domFixture(t,
    '<section id="vector-scratch-banks"><button class="scratch-pad" data-deck="0" data-pad="0"></button></section>'+
    '<div id="deck-a"><button class="flip-record"></button></div>');
  const targetMap=new Map(midiTargets(document).map(target=>[target.id,target]));
  const pad=targetMap.get('scratch.deck.a.pad1');
  const edit=targetMap.get('deck.a.cueEditArm');
  assert.equal(pad.exists(),true);
  assert.equal(edit.exists(),true);
  let clicks=0;$('.scratch-pad').addEventListener('click',()=>clicks++);
  pad.run();assert.equal(clicks,1);
  assert.equal(targetMap.has('scratch.deck.b.pad8'),true);
});

test('M3U preview does not import old file A after selecting file B during text read',async t=>{
  const {$,document}=await domFixture(t,'<section class="library"></section>');
  const tracks=[
    {id:'a',title:'Alpha',location:'file:///media/alpha.wav',seed:1},
    {id:'b',title:'Beta',location:'file:///media/beta.wav',seed:1}
  ];
  const imported=[],ui=mountM3ULibrary({document,getTracks:()=>tracks,
    importPlaylist:async item=>imported.push(item)});
  const input=$('.m3u-file');
  let finishOld;
  const old={size:128,text:()=>new Promise(resolve=>finishOld=resolve)};
  const replacement={size:128,text:async()=>'/media/beta.wav'};
  setFiles(input,[old]);input.dispatchEvent(new window.Event('change'));
  $('.m3u-preview').click();
  await tick();assert.equal(typeof finishOld,'function');
  setFiles(input,[replacement]);input.dispatchEvent(new window.Event('change'));
  finishOld('/media/alpha.wav');
  await tick();await tick();
  assert.equal(ui.getPreview(),null,'Stale file A must not re-enable the commit button');
  assert.equal($('.m3u-commit').disabled,true);
  $('.m3u-preview').click();await tick();await tick();
  assert.deepEqual(ui.getPreview()?.trackIds,['b']);
  assert.equal(await ui.commit(),true);
  assert.deepEqual(imported,[{name:'Imported DJ History',trackIds:['b']}]);
  ui.destroy();
});
