import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {RB7_MODES,RB7_LAYOUTS,RB7_DENSITIES,RB7_KEY,
  readRb7Preferences,mountRb7Workspace} from '../public/rekordbox-seven.js';

function row(id,name,artist,bpm,key){
  return '<tr data-track="'+id+'"><td>☆</td><td>1</td>'+
    '<td><div class="track-cell"><b>'+name+'</b><small>'+artist+'</small></div></td>'+
    '<td class="source-tag">LOCAL AUDIO</td><td>Techno</td><td>Club Album</td><td>5</td>'+
    '<td>'+bpm+'<small class="track-key">KEY '+key+'</small></td>'+
    '<td>04:25</td><td>'+['a','b','c','d'].map((d,n)=>
      '<button type="button" class="load-button" data-deck="'+n+'">'+d+'</button>').join('')+
    '</td></tr>';
}
function fixture(){
  const decks=['a','b','c','d'].map(id=>
    '<section id="deck-'+id+'" class="deck deck-'+id+'">'+
    '<header class="track-header"><h2>'+(id==='a'?'Loaded User Track':'')+'</h2></header>'+
    '<input class="bpm-input" value="124"><button class="play"'+(id==='a'?'':' disabled')+
    ' aria-pressed="false">▶</button><canvas class="waveform"></canvas></section>').join('');
  const html='<!doctype html><html><body data-dj-skin="rekordbox">'+
    '<header class="topbar"><button id="midi-button">MIDI</button><button id="record">RECORD</button></header>'+
    '<section id="dj-workspace"><select id="dj-skin"><option value="rekordbox">RB</option><option value="traktor">TR</option></select>'+
    '<select id="dj-mode"><option value="performance">PERFORMANCE</option><option value="prepare">PREPARE</option></select>'+
    '<select id="dj-layout"><option value="four">FOUR</option><option value="library">LIBRARY</option></select></section>'+
    '<section id="orbit-overview"><div class="orbit-wave-tools">'+
    '<select id="orbit-wave-colors"><option value="spectrum">SPECTRUM</option>'+
    '<option value="infrared">INFRARED</option><option value="xray">X-RAY</option>'+
    '<option value="ultraviolet">ULTRA</option></select></div>'+
    ['a','b','c','d'].map(id=>'<div class="orbit-lane" data-deck="'+id+'"><canvas></canvas></div>').join('')+
    '</section>'+
    '<main><section class="console">'+decks+'<section class="mixer">REAL MIXER</section></section>'+
    '<details id="global-fx-units"><section class="gfu-unit" data-global-unit="0">'+
    '<div class="gfu-slot" data-slot="0"><select class="gfu-effect">'+
    '<option value="delay" selected>DELAY</option></select>'+
    '<input type="checkbox" class="gfu-slot-on" checked>'+
    '<input type="range" class="gfu-slot-wet" min="0" max="1" step="0.01" value="0.5">'+
    '</div></section><button>REAL FX</button></details>'+
    '<section class="sampler"><button>REAL SAMPLER</button></section>'+
    '<section class="library"><aside><button data-view="all">COLLECTION</button></aside>'+
    '<div class="library-main"><input id="search" type="search"><table><tbody id="tracks">'+
    row('one','Blue Shift','Local Producer',124,'8A')+
    row('two','Acid Loop','Independent Artist',126,'9B')+
    '</tbody></table></div></section></main>'+
    '<dialog id="midi-dialog"><details id="rekordbox-preset-library"></details></dialog>'+
    '<section id="rbx-reference-bar">'+
    ['performance','vertical','export'].map(v=>'<button data-rbx-view="'+v+'">'+v+'</button>').join('')+
    '</section></body></html>';
  const dom=new JSDOM(html,{url:'https://vector.example/studio/'});
  const doc=dom.window.document;
  const viewButtons=doc.querySelectorAll('[data-rbx-view]');
  for(const btn of viewButtons)btn.addEventListener('click',()=>doc.body.dataset.rbView=btn.dataset.rbxView);
  let midiOpens=0,records=0;
  doc.querySelector('#midi-button').addEventListener('click',()=>midiOpens++);
  doc.querySelector('#record').addEventListener('click',()=>records++);
  for(const name of ['dj-mode','dj-layout','dj-skin']){
    const select=doc.querySelector('#'+name);
    select.addEventListener('change',()=>{doc.body.dataset[name==='dj-mode'?'djMode':name==='dj-layout'?'djLayout':'djSkin']=select.value;});
  }
  const wave=doc.querySelector('#orbit-wave-colors');
  wave.addEventListener('change',()=>doc.body.dataset.orbitWaveColor=wave.value);
  return{dom,doc,signals:()=>({midiOpens,records})};
}
test('Rekordbox-style layouts and workflow preferences reject unsafe persisted values',()=>{
  assert.deepEqual(RB7_LAYOUTS,['four-horizontal','four-vertical','two-horizontal','two-vertical','browse']);
  assert.deepEqual(RB7_MODES,['performance','export']);
  assert.deepEqual(RB7_DENSITIES,['compact','comfortable']);
  const store={getItem(){return JSON.stringify({mode:'<script>',layout:'../',density:'x'})}};
  assert.deepEqual(readRb7Preferences(store),
    {mode:'performance',layout:'four-horizontal',density:'compact'});
  const bad={getItem(){throw Error('blocked')}};
  assert.deepEqual(readRb7Preferences(bad),readRb7Preferences(null));
});
test('Five layouts preserve all four actual decks, mixer, waveform DOM and user files',()=>{
  const {dom,doc}=fixture();
  const originals=[...doc.querySelectorAll('.console>.deck,.console>.mixer,#tracks tr')];
  const ui=mountRb7Workspace({document:doc,window:dom.window,storage:dom.window.localStorage});
  assert.equal(doc.querySelectorAll('#rb7-live-decks button').length,4);
  for(const layout of RB7_LAYOUTS){
    ui.setLayout(layout);
    assert.equal(doc.body.dataset.rb7Layout,layout);
    assert.deepEqual([...doc.querySelectorAll('.console>.deck,.console>.mixer,#tracks tr')],originals);
    assert.equal(doc.querySelectorAll('#orbit-overview .orbit-lane').length,4);
    assert.equal(doc.querySelectorAll('#rb7-track-inspector [data-rb7-load]').length,4);
    assert.equal(doc.querySelector('#rb7-layout').value,layout);
  }
  assert.equal(doc.body.dataset.rb7Mode,'export');
  assert.equal(doc.body.dataset.rbView,'export');
  ui.selectMode('performance');ui.setLayout('four-vertical');
  assert.equal(doc.body.dataset.rbView,'vertical');
  assert.equal(doc.querySelector('#dj-mode').value,'performance');
  assert.equal(ui.read().density,'compact');
  ui.setDensity('comfortable');assert.equal(doc.body.dataset.rb7Density,'comfortable');
  assert.throws(()=>ui.setLayout('raw script'),RangeError);
  assert.throws(()=>ui.selectMode('invalid'),RangeError);
  assert.throws(()=>ui.setDensity('pixeltrap'),RangeError);
  ui.destroy();
  assert.equal(doc.querySelector('#rb7-workspace'),null);
  assert.equal(doc.querySelector('#rb7-track-inspector'),null);
  assert.deepEqual([...doc.querySelectorAll('.console>.deck,.console>.mixer,#tracks tr')],originals);
  dom.window.close();
});
test('Real track metadata, library selection and LOAD shortcuts activate only original buttons',()=>{
  const {dom,doc,signals}=fixture();
  const ui=mountRb7Workspace({document:doc,window:dom.window});
  const rows=doc.querySelectorAll('#tracks tr');
  let loaded=0;
  rows[1].querySelector('.load-button[data-deck="2"]').addEventListener('click',()=>loaded++);
  assert.equal(doc.querySelector('#rb7-track-title').textContent,'Blue Shift');
  rows[1].dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true}));
  assert.equal(doc.querySelector('#rb7-track-title').textContent,'Acid Loop');
  assert.equal(doc.querySelector('[data-rb7-field="bpm"]').textContent,'126');
  assert.equal(doc.querySelector('[data-rb7-field="key"]').textContent,'9B');
  doc.querySelector('[data-rb7-load="c"]').click();
  assert.equal(loaded,1,'routes to real source row LOAD C button');
  ui.paint();
  assert.equal(doc.querySelector('[data-rb7-deck="a"] .rb7-deck-tempo').textContent,'124.0 BPM');
  doc.querySelector('[data-rb7-deck="a"]').click();
  assert.equal(doc.activeElement,doc.querySelector('#deck-a .play'));
  assert.equal(signals().records,0,'navigating and loading should not start recorder');
  rows[1].hidden=true;ui.reconcile();
  assert.equal(doc.querySelector('#rb7-track-title').textContent,'Blue Shift');
  ui.destroy();dom.window.close();
});
test('FX, MIDI mapping, sampler, waveform palette and search are actual host controls',()=>{
  const {dom,doc,signals}=fixture();
  const ui=mountRb7Workspace({document:doc,window:dom.window});
  assert.equal(doc.querySelectorAll('#rb7-live-fx .rb7-fx-unit').length,2);
  ui.paint();
  assert.equal(doc.querySelector('[data-rb7-fx="0"] .rb7-fx-name').textContent,'DELAY');
  assert.equal(doc.querySelector('[data-rb7-fx="0"] .rb7-fx-wet').textContent,'WET 50%');
  assert.equal(doc.querySelector('[data-rb7-fx="0"]').dataset.enabled,'true');
  doc.querySelector('[data-rb7-fx="0"]').click();
  assert.equal(doc.querySelector('#global-fx-units').open,true);
  assert.equal(doc.activeElement,doc.querySelector('.gfu-effect'));
  doc.querySelector('[data-rb7-action="fx"]').click();
  assert.equal(doc.querySelector('#global-fx-units').open,true);
  doc.querySelector('[data-rb7-action="midi"]').click();
  assert.equal(signals().midiOpens,1);
  assert.equal(doc.querySelector('#rekordbox-preset-library').open,true);
  doc.querySelector('[data-rb7-action="search"]').click();
  assert.equal(doc.activeElement,doc.querySelector('#search'));
  doc.querySelector('#rb7-wave-color').value='infrared';
  doc.querySelector('#rb7-wave-color').dispatchEvent(new dom.window.Event('change'));
  assert.equal(doc.querySelector('#orbit-wave-colors').value,'infrared');
  assert.equal(doc.body.dataset.orbitWaveColor,'infrared');
  assert.equal(signals().records,0);
  assert.throws(()=>mountRb7Workspace({document:doc,window:dom.window}),/already mounted/);
  ui.destroy();dom.window.close();
});
test('Theme switching does not change audio engine and persisted views remain restorable',()=>{
  const {dom,doc}=fixture();const store=dom.window.localStorage;
  const ui=mountRb7Workspace({document:doc,window:dom.window,storage:store});
  ui.setLayout('two-vertical');ui.setDensity('comfortable');
  assert.deepEqual(readRb7Preferences(store),ui.read());
  const backup=doc.querySelector('#deck-a .play');
  const skin=doc.querySelector('#dj-skin');
  skin.value='traktor';skin.dispatchEvent(new dom.window.Event('change'));
  assert.equal(doc.body.dataset.djSkin,'traktor');
  assert.equal(doc.querySelector('#deck-a .play'),backup);
  skin.value='rekordbox';skin.dispatchEvent(new dom.window.Event('change'));
  assert.equal(doc.body.dataset.rb7Layout,'two-vertical');
  assert.equal(doc.body.dataset.rbView,'vertical');
  assert.equal(doc.querySelector('#deck-a .play'),backup);
  ui.destroy();
  assert.deepEqual(readRb7Preferences(store),{mode:'performance',layout:'two-vertical',density:'comfortable'});
  dom.window.close();
});
test('Shared public shell includes the original working design on desktop, Android and iOS PWA',async()=>{
  const read=name=>readFile(new URL('../public/'+name,import.meta.url),'utf8');
  const [html,worker,json,style,script,orbit,reference,android,ios]=await Promise.all([
    read('index.html'),read('service-worker.js'),read('web-app-shell.json'),
    read('rekordbox-seven.css'),read('rekordbox-seven.js'),
    read('orbit-pro.js'),read('rekordbox-reference.js'),
    readFile(new URL('../scripts/build-mobile-assets.mjs',import.meta.url),'utf8'),
    readFile(new URL('../scripts/build-ios-assets.mjs',import.meta.url),'utf8')]);
  for(const file of ['rekordbox-seven.css','rekordbox-seven.js']){
    assert.ok(html.includes(file));
    assert.ok(worker.includes('"'+file+'"'));
    assert.ok(JSON.parse(json).files.includes(file));
  }
  assert.equal(JSON.parse(json).files.length,139);
  assert.match(worker,/vector-studio-shell-v41/);
  assert.match(orbit,/\['orbit','traktor','rekordbox'\]/);
  assert.match(reference,/REKORDBOX_DECKS\.entries\(\)/);
  assert.match(ios,/rekordbox-seven/);
  assert.match(android,/rekordbox-seven/);
  for(const selector of ['rb7-workspace','rb7-live-decks','rb7-track-inspector',
      'data-rb7-layout="four-horizontal"','data-rb7-layout="four-vertical"',
      'data-rb7-layout="browse"','max-width:650px','prefers-reduced-motion'])
    assert.ok(style.includes(selector),selector);
  for(const token of ['referenceTrackMetadata','[data-rb7-load]','orbit-wave-colors',
    'rekordbox-preset-library','legacy?.click()'])assert.ok(script.includes(token),token);
});
