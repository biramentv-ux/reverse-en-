import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {SchedulingContext} from './helpers/audio-context.mjs';
import {domFixture,tick} from './helpers/dom.mjs';
import {PreviewDeck} from '../public/preview-deck.js';
import {mountPreviewDeck} from '../public/preview-deck-ui.js';

function fixture(){
  const ctx=new SchedulingContext(),master=ctx.createGain(),cueBus=ctx.createGain();
  const engine={ctx,master,cueBus};
  return {engine,ctx,master,cueBus};
}
test('Preview Deck audio goes only to PFL and never connects directly to master',()=>{
  const {engine,ctx,master,cueBus}=fixture();
  const preview=new PreviewDeck(engine);
  assert.deepEqual(preview.output.connections.map(x=>x[0]),[cueBus]);
  assert.ok(!preview.output.connections.some(x=>x[0]===master));
  const buffer=ctx.createBuffer(1,48000,48000);buffer.getChannelData(0)[40]=.3;
  assert.equal(preview.load(buffer,'local'),1);
  preview.setVolume(.5);assert.equal(preview.output.gain.value,.5);
  assert.throws(()=>preview.setVolume(NaN),/Invalid preview volume/);
  assert.equal(preview.play(),true);assert.equal(preview.play(),false);
  ctx.currentTime=.5;assert.ok(preview.position()>.48);
  assert.equal(preview.pause(),true);assert.ok(preview.position()>.48);
  preview.seek(.9);assert.equal(preview.position(),.9);
  preview.play();assert.equal(preview.playing,true);
  preview.stop();assert.equal(preview.position(),0);
  assert.equal(preview.playing,false);
  assert.throws(()=>preview.seek(2),/Invalid preview position/);
  preview.dispose();
});
test('Preview Track loading rejects empty or malformed audio buffers',()=>{
  const {engine,ctx}=fixture(),preview=new PreviewDeck(engine);
  assert.throws(()=>preview.play(),/Select a local track/);
  assert.throws(()=>preview.load(null),/decoded nonempty/);
  assert.throws(()=>preview.load({duration:0,numberOfChannels:1}),/decoded nonempty/);
  preview.load(ctx.createBuffer(1,48000,48000));
  preview.seek(1);
  assert.equal(preview.position(),1);
  preview.play();assert.equal(preview.position(),0);
  preview.dispose();
});
test('Preview UI decodes local song, plays in cue bus, seeks and stops on pagehide',async t=>{
  const {$,document}=await domFixture(t,'<section class="library"></section>');
  const {engine,ctx}=fixture();
  const song={id:'demo-preview',title:'Local demo',artist:'VECTOR',seed:1,duration:1};
  let decodes=0,starts=0;
  const ui=mountPreviewDeck({document,engine,getTracks:()=>[song],
    decodeTrack:async()=>{decodes++;return ctx.createBuffer(1,48000,48000);},
    ensureAudio:async()=>{starts++;engine.preview??=new PreviewDeck(engine);}});
  assert.equal($('#preview-track').value,'demo-preview');
  $('#preview-play').click();await tick();await tick();await tick();
  assert.equal(engine.preview.playing,true);
  assert.equal(decodes,1);assert.ok(starts>=1);
  assert.equal($('#preview-play').getAttribute('aria-pressed'),'true');
  $('#preview-position').value='500';
  $('#preview-position').dispatchEvent(new window.Event('change'));
  assert.ok(engine.preview.position()>.49);
  $('#preview-stop').click();assert.equal(engine.preview.playing,false);
  assert.equal(engine.preview.position(),0);
  $('#preview-play').click();await tick();await tick();await tick();
  assert.equal(decodes,1);
  window.dispatchEvent(new window.Event('pagehide'));
  assert.equal(engine.preview.playing,false);
  ui.destroy();
});
test('Preview UI cannot play unlinked XML-only tracks',async t=>{
  const {$}=await domFixture(t,'<section class="library"></section>');
  const {engine}=fixture();
  mountPreviewDeck({getTracks:()=>[{id:'lost',title:'Missing audio',duration:80}],
    engine,decodeTrack:async()=>{throw Error('should not decode');},
    ensureAudio:async()=>{engine.preview??=new PreviewDeck(engine);}});
  $('#preview-play').click();await tick();
  assert.match($('#preview-status').textContent,/Link the original audio/);
});
test('Preview Deck CSS and scripts are part of strict offline shell v15',async()=>{
  const base=new URL('../public/',import.meta.url),
    read=x=>readFile(new URL(x,base),'utf8');
  const [html,manifest,worker]=await Promise.all([
    read('index.html'),read('web-app-shell.json'),read('service-worker.js')]);
  const names=['preview-deck.js','preview-deck-ui.js','preview-deck.css'];
  const files=JSON.parse(manifest).files;
  for(const name of names){
    assert.ok(files.includes(name));
    assert.ok(worker.includes('"'+name+'"'));
  }
  assert.ok(html.includes('preview-deck.css'));
  assert.equal(files.length,new Set(files).size);
  assert.match(worker,/vector-studio-shell-v58/);
});
test('Preview refresh revokes stale same-ID audio and preserves playback for metadata-only edits',async t=>{
  const {$,document}=await domFixture(t,'<section class="library"></section>');
  const {engine,ctx}=fixture(),firstFile={},secondFile={};
  let tracks=[{id:'local',title:'Original',blob:firstFile,duration:1}],decodes=0;
  const ui=mountPreviewDeck({document,engine,getTracks:()=>tracks,
    decodeTrack:async()=>ctx.createBuffer(1,48000*(++decodes),48000),
    ensureAudio:async()=>{engine.preview??=new PreviewDeck(engine);}});
  await $('#preview-play').onclick();
  const voice=engine.preview.voice;
  tracks=[{...tracks[0],title:'New metadata'}];ui.refresh();
  assert.equal(engine.preview.voice,voice);
  assert.equal(engine.preview.playing,true);
  tracks[0].blob=secondFile;ui.refresh();
  assert.equal(engine.preview.playing,false);
  assert.match($('#preview-status').textContent,/audio changed/);
  $('#preview-position').value='500';$('#preview-position').onchange();
  assert.equal(engine.preview.position(),0);
  await $('#preview-play').onclick();
  assert.equal(decodes,2);assert.equal(engine.preview.buffer.duration,2);
  assert.equal(engine.preview.playing,true);
  tracks=[];ui.refresh();assert.equal(engine.preview.playing,false);
  ui.destroy();
});
test('Preview refresh cancels pending decode for removed or relinked audio and suppresses stale errors',async t=>{
  const {$,document}=await domFixture(t,'<section class="library"></section>');
  const {engine,ctx}=fixture();let tracks=[{id:'local',title:'Original',blob:{},duration:1}];
  let resolveDecode,rejectDecode,errors=0;
  const ui=mountPreviewDeck({document,engine,getTracks:()=>tracks,
    decodeTrack:()=>new Promise((resolve,reject)=>{resolveDecode=resolve;rejectDecode=reject;}),
    ensureAudio:async()=>{engine.preview??=new PreviewDeck(engine);},onError:()=>errors++});
  const first=$('#preview-play').onclick();await tick();
  tracks[0].blob={};ui.refresh();
  resolveDecode(ctx.createBuffer(1,48000,48000));await first;
  assert.equal(engine.preview.buffer,null);assert.equal(engine.preview.playing,false);
  const second=$('#preview-play').onclick();await tick();
  tracks=[];ui.refresh();rejectDecode(Error('stale decode'));await second;
  assert.equal(errors,0);assert.equal(engine.preview.playing,false);
  assert.equal($('#preview-play').disabled,true);
  ui.destroy();
});
