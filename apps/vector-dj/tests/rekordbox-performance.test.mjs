import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {domFixture,tick} from './helpers/dom.mjs';
import {RekordboxInspiredFx,BEAT_CHOICES,BEAT_FX,COLOR_FX} from '../public/rekordbox-fx.js';
import {AudioEngine} from '../public/engine.js';
import {suggestCuePoints,applySuggestedCues,learnCueTrends} from '../public/intelligent-cue.js';
import {mountRekordboxFxPanel} from '../public/rekordbox-fx-ui.js';
import {mountCueAssistant} from '../public/intelligent-cue-ui.js';
import {mountRekordboxMetadataEditor,validateCollectionMetadata} from '../public/rekordbox-library.js';

const track=()=>({id:'test',title:'Fixture track',artist:'Test',bpm:120,gridAnchor:0,
  duration:130,peaks:Array.from({length:600},(_,i)=>i>300?.8:.2),
  cues:Array(16).fill(null),hotLoops:Array(16).fill(null),rekordbox:{marks:[]}});
test('Independent Beat FX is connected to real Web Audio nodes, validates amounts and follows BPM',()=>{
  const ctx=new SchedulingContext(),fx=new RekordboxInspiredFx(ctx);
  assert.equal(fx.input.connections[0][0],fx.colorFilter);
  assert.equal(fx.color.output.connections[0][0],fx.beat.input);
  assert.equal(fx.beat.output.connections[0][0],fx.beatFx2.input);
  assert.equal(fx.beatFx2.output.connections[0][0],fx.pad.input);
  assert.equal(fx.pad.output.connections[0][0],fx.output);
  fx.setTempo(126);
  const settings=fx.setBeat({name:'ECHO',beats:1,wet:.75,enabled:true});
  assert.equal(settings.enabled,true);assert.equal(fx.beat.enabled,true);
  assert.equal(fx.beat.wet.gain.value,.75);
  assert.equal(fx.beat.bpm,126);
  fx.setBeat({name:'REVERB',beats:.5,wet:.35,enabled:true});
  assert.equal(fx.beat.name,'Reverb');
  fx.setBeat({enabled:false});assert.equal(fx.beat.enabled,false);
  assert.throws(()=>fx.setBeat({name:'NOT REAL'}),/Unknown Beat FX/);
  assert.throws(()=>fx.setBeat({wet:NaN}),/Invalid Beat FX/);
  assert.throws(()=>fx.setBeat({beats:8}),/Unsupported beat division/);
  assert.equal(BEAT_CHOICES.length,7);
  assert.ok(Object.keys(BEAT_FX).length>=6);
  fx.dispose();
});
test('Bipolar Sound Color FX bypasses at center and DSP pad releases on owner match',()=>{
  const ctx=new SchedulingContext(),fx=new RekordboxInspiredFx(ctx);
  fx.setColor('FILTER',-.5);
  assert.equal(fx.colorFilter.type,'lowpass');
  assert.ok(fx.colorFilter.frequency.value<20000);
  fx.setColor('FILTER',.5);
  assert.equal(fx.colorFilter.type,'highpass');
  fx.setColor('FILTER',0);
  assert.ok(fx.colorFilter.frequency.value<=20);
  fx.setColor('DUB ECHO',-.7);
  assert.equal(fx.color.enabled,true);
  assert.equal(fx.color.name,'Dual Delay');
  fx.setColor('DUB ECHO',0);
  assert.equal(fx.color.enabled,false);
  assert.throws(()=>fx.setColor('UNKNOWN',0),/Unknown Sound Color/);
  assert.throws(()=>fx.setColor('FILTER',2),/Invalid COLOR/);
  assert.ok(Object.keys(COLOR_FX).length>=6);
  fx.pressPad(0,{bank:0,owner:'test'});
  assert.equal(fx.pad.enabled,true);
  assert.equal(fx.releasePad('other'),false);
  assert.equal(fx.pad.enabled,true);
  assert.equal(fx.releasePad('test'),true);
  assert.equal(fx.pad.enabled,false);
  fx.pressPad(3,{bank:1,owner:'alt'});
  assert.equal(fx.padActive.bank,1);
  fx.clear();assert.equal(fx.padActive,null);
  assert.throws(()=>fx.pressPad(16),/Invalid pad/);
  fx.dispose();
});
test('Cue suggestions respect bar boundaries, preserve existing Hot Cues and learn trends',()=>{
  const song=track(),first=track();first.cues[0]=16;first.cues[1]=32;
  const second=track();second.cues[2]=16;
  const trends=learnCueTrends([first,second]);
  assert.equal(trends[0].bar,8);assert.equal(trends[0].count,2);
  const manual=suggestCuePoints(song,{mode:'manual',everyBars:8,limit:5});
  assert.deepEqual(manual.map(x=>x.seconds),[0,16,32,48,64]);
  const auto=suggestCuePoints(song,{mode:'auto',limit:8,library:[first,second]});
  assert.ok(auto.some(x=>x.bar===8));
  assert.ok(auto.every(x=>x.seconds>=0&&x.seconds<song.duration));
  song.cues[0]=16;
  const result=applySuggestedCues(song,manual,{kind:'hot'});
  assert.equal(song.cues[0],16);
  assert.equal(new Set(song.cues.filter(x=>x!==null)).size,5);
  assert.equal(result.added,4);
  assert.equal(result.skipped,1);
  const original=[...song.cues];
  assert.throws(()=>applySuggestedCues(song,[{seconds:131}]),/outside/);
  assert.deepEqual(song.cues,original);
  assert.throws(()=>suggestCuePoints({...song,bpm:0}),/accurate BPM/);
});
test('Memory Cue suggestions save to XML-compatible marks and never exceed ten',()=>{
  const song=track();
  const proposals=suggestCuePoints(song,{mode:'manual',everyBars:4,limit:12});
  const first=applySuggestedCues(song,proposals,{kind:'memory'});
  assert.equal(first.added,10);
  assert.equal(song.rekordbox.marks.length,10);
  assert.ok(song.rekordbox.marks.every(mark=>mark.Num==='-1'&&mark.Type==='0'));
  const again=applySuggestedCues(song,proposals,{kind:'memory'});
  assert.equal(again.added,0);
  const snapshot=JSON.stringify(song.rekordbox.marks);
  assert.throws(()=>applySuggestedCues(song,[{seconds:-1}],{kind:'memory'}),/outside/);
  assert.equal(JSON.stringify(song.rekordbox.marks),snapshot);
});
test('Metadata validates album/genre/rating and rejects invalid control characters',()=>{
  const data=validateCollectionMetadata({album:' Night ',genre:'Techno',label:'Indie',year:'2026',rating:'5',comments:'Recorded locally'});
  assert.equal(data.album,'Night');assert.equal(data.year,2026);assert.equal(data.rating,5);
  assert.throws(()=>validateCollectionMetadata({genre:'Bad\nHeader'}),/Invalid genre/);
  assert.throws(()=>validateCollectionMetadata({rating:6}),/Invalid rating/);
  assert.throws(()=>validateCollectionMetadata({year:1500}),/Invalid year/);
});
test('FX UI changes real rack and releases held pads using keyboard',async t=>{
  const {$,document}=await domFixture(t,'<div class="deck"><div class="fx-rack"></div></div>');
  const fx=new RekordboxInspiredFx(new SchedulingContext());
  mountRekordboxFxPanel({root:$('.deck'),letter:'A',
    ensureAudio:async()=>{},getRack:()=>fx});
  $('.rbx-beat-enable').checked=true;
  $('.rbx-beat-enable').dispatchEvent(new window.Event('change'));
  await tick();await tick();
  assert.equal(fx.beat.enabled,true);
  $('.rbx-color-position').value='-0.5';
  $('.rbx-color-position').dispatchEvent(new window.Event('input'));
  await tick();await tick();
  assert.equal(fx.colorPosition,-.5);
  const pad=$('.rbx-pad');
  pad.dispatchEvent(new window.KeyboardEvent('keydown',{key:' ',bubbles:true}));
  await tick();await tick();
  assert.equal(fx.padActive?.index,0);
  pad.dispatchEvent(new window.KeyboardEvent('keyup',{key:' ',bubbles:true}));
  assert.equal(fx.padActive,null);
  $('.rbx-bank[data-bank="1"]').click();
  assert.equal($('.rbx-bank[data-bank="1"]').getAttribute('aria-pressed'),'true');
});
test('Cue UI previews and applies to live deck without overwriting saved points',async t=>{
  const {$}=await domFixture(t,'<div class="deck"><details class="memory-panel"></details></div>');
  const song=track();song.cues[0]=16;let saved=0;
  const ui=mountCueAssistant({root:$('.deck'),letter:'A',getTrack:()=>song,getLibraryTracks:()=>[song],
    onApplied:async()=>{saved++;}});
  const proposals=ui.preview();assert.ok(proposals.length>0);
  $('.rbx-cue-apply').click();await tick();await tick();
  assert.equal(saved,1);assert.equal(song.cues[0],16);
  assert.ok(song.cues.filter(x=>x!==null).length>1);
});
test('Collection metadata editor persists updates and refreshes its row choices',async t=>{
  const {$}=await domFixture(t,'<section class="library"></section>');
  const song=track();let calls=0;
  const ui=mountRekordboxMetadataEditor({getTracks:()=>[song],onSave:async(entry,fields)=>{
    Object.assign(entry,fields);calls++;}});
  assert.equal($('.rbx-meta-track').options.length,1);
  $('.rbx-meta-genre').value='Techno';$('.rbx-meta-rating').value='4';
  $('.rbx-meta-save').click();await tick();await tick();
  assert.equal(calls,1);assert.equal(song.genre,'Techno');assert.equal(song.rating,4);
  ui.refresh();assert.equal($('.rbx-meta-genre').value,'Techno');
});
test('Production shell contains new FX, cue and metadata modules and remains bounded',async()=>{
  const base=new URL('../public/',import.meta.url);
  const read=name=>readFile(new URL(name,base),'utf8');
  const [html,manifestText,worker]=await Promise.all([read('index.html'),read('web-app-shell.json'),read('service-worker.js')]);
  const names=['rekordbox-fx.js','rekordbox-fx-ui.js','rekordbox-performance.css',
    'intelligent-cue.js','intelligent-cue-ui.js','rekordbox-library.js'];
  const manifest=JSON.parse(manifestText);
  for(const name of names){
    assert.ok(manifest.files.includes(name),name);
    assert.ok(worker.includes('"'+name+'"'),name);
  }
  assert.ok(html.includes('rekordbox-performance.css'));
  assert.equal(manifest.files.length,new Set(manifest.files).size);
  assert.ok(manifest.files.length<=100);
  assert.match(worker,/vector-studio-shell-v17/);
});

test('Two independent Beat FX units and configurable two-by-sixteen pad banks',()=>{
  const fx=new RekordboxInspiredFx(new SchedulingContext());
  fx.setBeat({name:'ECHO',beats:.5,wet:.6,enabled:true},0);
  fx.setBeat({name:'DELAY',beats:1,wet:.3,enabled:true},1);
  assert.equal(fx.beat.enabled,true);assert.equal(fx.beatFx2.enabled,true);
  assert.equal(fx.beatState.name,'ECHO');assert.equal(fx.beatStates[1].name,'DELAY');
  const stored=fx.configurePad(1,15,{fx:'REVERB',beats:.75});
  assert.equal(stored.fx,'REVERB');assert.equal(fx.getPad(1,15).beats,.75);
  fx.pressPad(15,{bank:1,owner:'custom'});
  assert.equal(fx.pad.name,'Reverb');fx.releasePad('custom');
  assert.throws(()=>fx.configurePad(0,0,{fx:'fake',beats:1}),/Invalid pad/);
  assert.throws(()=>fx.setBeat({name:'ECHO'},2),/Invalid Beat FX unit/);
  fx.clear();assert.equal(fx.beat.enabled,false);assert.equal(fx.beatFx2.enabled,false);
  fx.dispose();
});

test('Global FX routing does not bypass rekordbox Beat, Color or Pad audio on master/PFL',()=>{
  const engine=new AudioEngine();engine.buildGraph(new SchedulingContext());
  for(let i=0;i<4;i++){
    const deck=engine.decks[i];
    assert.equal(deck.traktorFx.output.connections[0][0],deck.rekordboxFx.input);
    assert.equal(deck.rekordboxFx.output.connections[0][0],engine.globalFx.paths[0][i].insert.input);
    assert.equal(deck.cueSend.connections[0][0],engine.cueBus);
  }
});
