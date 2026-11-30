import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {readFile} from 'node:fs/promises';
import {TRAKTOR_VIDEO_LAYOUT_KEY,TRAKTOR_VIDEO_PREFERENCES,
  TRAKTOR_VIDEO_VIEWS,readTraktorVideoView,mountTraktorVideoReference}
  from '../public/traktor-video-reference.js';

function fixture(){
  const dom=new JSDOM('<!doctype html><html><body data-dj-skin="traktor">'+
    '<header class="topbar"><a class="brand">VECTOR</a><div class="top-actions">'+
    '<button id="audio-settings-button">Audio</button></div></header>'+
    '<section class="console">'+
    '<section id="deck-a" class="deck deck-a"><button class="play" aria-pressed="false">PLAY</button></section>'+
    '<section class="mixer"></section>'+
    '<section id="deck-b" class="deck deck-b"><button class="play" aria-pressed="false">PLAY</button></section>'+
    '<section id="deck-c" class="deck deck-c"><button class="play" aria-pressed="false">PLAY</button></section>'+
    '<section id="deck-d" class="deck deck-d"><button class="play" aria-pressed="false">PLAY</button></section></section>'+
    '<section class="library"><button id="search">SEARCH</button></section>'+
    '<button id="midi-button">MIDI</button><button id="record">Record</button>'+
    '<output id="audio-status">AUDIO STANDBY</output>'+
    '<dialog id="audio-settings"></dialog>'+
    '<select id="output-mode"><option value="stereo">Stereo</option>'+
    '<option value="split">Headphones LEFT / Master RIGHT</option></select>'+
    '<input type="range" id="cue-level" min="0" max="1" step="0.01" value="0.60">'+
    '<details id="global-fx-units"><summary>FX</summary></details>'+
    '</body></html>',{url:'https://example.local/studio/'});
  return {dom,doc:dom.window.document};
}
test('visual reference uses only allowed views and exactly 24 user-video Preferences categories',()=>{
  assert.deepEqual(TRAKTOR_VIDEO_VIEWS,['two','four']);
  assert.equal(TRAKTOR_VIDEO_PREFERENCES.length,24);
  for(const section of ['Audio Setup','Output Routing','Timecode Setup',
    'Decks Layout','Controller Manager','Streaming','Traktor S4 MK1/MK2'])
    assert.ok(TRAKTOR_VIDEO_PREFERENCES.includes(section));
  assert.equal(readTraktorVideoView({getItem:()=>null}),'two');
  assert.equal(readTraktorVideoView({getItem:()=>'../../ui'}),'two');
  assert.equal(readTraktorVideoView({getItem:()=>'four'}),'four');
  assert.equal(readTraktorVideoView({getItem:()=>{throw Error('blocked')}}),'two');
});
test('dual-deck video mode preserves all physical audio deck elements and real library rows',()=>{
  const {dom,doc}=fixture();
  const originals=['a','b','c','d'].map(id=>doc.querySelector('#deck-'+id));
  const row=doc.createElement('tr');row.dataset.track='actual-track';doc.querySelector('.library').append(row);
  const ui=mountTraktorVideoReference({document:doc,window:dom.window,storage:dom.window.localStorage});
  assert.equal(doc.body.dataset.traktorVideoView,'two');
  assert.equal(doc.querySelector('.library tr'),row);
  assert.equal(doc.querySelectorAll('.console .deck').length,4,'no deck removed or cloned');
  assert.equal(doc.querySelector('#tv-two').getAttribute('aria-pressed'),'true');
  doc.querySelector('#tv-four').click();
  assert.equal(ui.getView(),'four');
  assert.equal(dom.window.localStorage.getItem(TRAKTOR_VIDEO_LAYOUT_KEY),'four');
  assert.deepEqual(originals,['a','b','c','d'].map(id=>doc.querySelector('#deck-'+id)));
  assert.throws(()=>ui.applyView('unsupported'),RangeError);
  assert.throws(()=>mountTraktorVideoReference({document:doc,window:dom.window}),/already mounted/);
  ui.destroy();
  assert.equal(doc.querySelector('#traktor-video-controls'),null);
  assert.equal(doc.body.dataset.traktorVideoView,undefined);
  assert.equal(doc.querySelector('.library tr'),row);
  dom.window.close();
});
test('hidden C/D deck playing automatically switches to safe four deck view',async()=>{
  const {dom,doc}=fixture();
  const ui=mountTraktorVideoReference({document:doc,window:dom.window});
  const c=doc.querySelector('#deck-c .play');
  c.setAttribute('aria-pressed','true');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(ui.getView(),'four');
  assert.match(doc.querySelector('#tv-deck-alert').textContent,/C\/D playing/);
  doc.querySelector('#tv-two').click();
  assert.equal(ui.getView(),'four','cannot conceal actively playing deck C');
  c.setAttribute('aria-pressed','false');
  doc.querySelector('#tv-two').click();
  assert.equal(ui.getView(),'two');
  ui.destroy();dom.window.close();
});
test('Preferences copies REAL output/cue settings, uses existing MIDI permission UI, never records',()=>{
  const {dom,doc}=fixture();
  const win=dom.window;let changes=0,cueInput=0,midi=0,record=0,openedAudio=0;
  doc.querySelector('#output-mode').addEventListener('change',()=>changes++);
  doc.querySelector('#cue-level').addEventListener('input',()=>cueInput++);
  doc.querySelector('#midi-button').addEventListener('click',()=>midi++);
  doc.querySelector('#record').addEventListener('click',()=>record++);
  doc.querySelector('#audio-settings-button').addEventListener('click',()=>openedAudio++);
  const ui=mountTraktorVideoReference({document:doc,window:win});
  doc.querySelector('#tv-prefs-open').click();
  const prefs=doc.querySelector('#traktor-video-preferences');
  assert.equal(prefs.hasAttribute('open'),true);
  assert.equal(prefs.querySelectorAll('.tv-prefs-categories button').length,24);
  ui.renderCategory('Output Routing');
  const mode=prefs.querySelector('select[aria-label="Actual VECTOR output routing"]');
  assert.ok(mode);
  mode.value='split';mode.dispatchEvent(new win.Event('change',{bubbles:true}));
  assert.equal(doc.querySelector('#output-mode').value,'split');
  assert.equal(changes,1);
  const cue=prefs.querySelector('input[aria-label="Real VECTOR cue level"]');
  cue.value='0.3';cue.dispatchEvent(new win.Event('input',{bubbles:true}));
  assert.equal(doc.querySelector('#cue-level').value,'0.3');
  assert.equal(cueInput,1);
  ui.renderCategory('Controller Manager');
  assert.equal(midi,0,'navigating preference categories is inert');
  prefs.querySelector('.tv-prefs-value button').click();
  assert.equal(midi,1,'explicit routing uses existing MIDI button');
  assert.equal(record,0);
  doc.querySelector('#tv-prefs-open').click();
  ui.renderCategory('Mix Recorder');
  assert.equal(record,0,'pref navigation never triggers recording');
  ui.renderCategory('Audio Setup');
  prefs.querySelector('.tv-prefs-value button').click();
  assert.equal(openedAudio,1);
  assert.throws(()=>ui.renderCategory('__proto__'),RangeError);
  ui.destroy();dom.window.close();
});
test('recording layout keeps video-grounded CSS in the actual web/desktop/offline client',async()=>{
  const root=new URL('../public/',import.meta.url),read=name=>readFile(new URL(name,root),'utf8');
  const [index,css,script,shell,worker]=await Promise.all([
    read('index.html'),read('traktor-video-reference.css'),
    read('traktor-video-reference.js'),read('web-app-shell.json'),
    read('service-worker.js')]);
  assert.match(index,/href="traktor-video-reference\.css"/);
  assert.match(index,/src="traktor-video-reference\.js"/);
  assert.ok(index.indexOf('traktor-reference.css')<
    index.indexOf('traktor-video-reference.css'),'video overrides older Traktor reference');
  assert.ok(index.indexOf('src="traktor-reference.js"')<
    index.indexOf('src="traktor-video-reference.js"'),'video loads after old view');
  for(const rule of ['#orbit-overview','.console>.deck-c','.console>.deck-d',
    '.mixer','.library','.tv-prefs-title','.tv-prefs-categories',
    '.tv-prefs-warning','max-width:620px','prefers-reduced-motion'])
    assert.ok(css.includes(rule),rule);
  for(const color of ['#25cde4','#b63733','#3468a1','#f58b48'])
    assert.ok(css.includes(color),'video palette '+color);
  assert.doesNotMatch(script,/sendReport\s*\(|sendFeatureReport\s*\(/);
  assert.doesNotMatch(script,/\bfetch\s*\(/);
  const parsed=JSON.parse(shell);
  assert.equal(parsed.files.length,141);
  for(const name of ['traktor-video-reference.js','traktor-video-reference.css']){
    assert.ok(parsed.files.includes(name));
    assert.ok(worker.includes('"'+name+'"'));
  }
  assert.match(worker,/vector-studio-shell-v42/);
});
