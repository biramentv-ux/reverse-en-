import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {readFile} from 'node:fs/promises';
import {REFERENCE_DECKS,referenceTrackMetadata,mountTraktorReference} from '../public/traktor-reference.js';

const line=(id,title,artist,bpm,key)=>
  '<tr data-track="'+id+'"><td>☆</td><td>1</td>'+
  '<td><div class="track-cell"><b>'+title+'</b><small>'+artist+'</small></div></td>'+
  '<td class="source-tag">LOCAL FILE</td><td>Techno</td><td>Club Edit</td><td>4</td>'+
  '<td>'+bpm+'<small class="track-key">KEY '+key+'</small></td>'+
  '<td>06:03</td><td><button class="load-button" data-deck="0">A</button>'+
  '<button class="load-button" data-deck="1">B</button>'+
  '<button class="load-button" data-deck="2">C</button>'+
  '<button class="load-button" data-deck="3">D</button></td></tr>';
function fixture(){
  const dom=new JSDOM('<!doctype html><html><body data-dj-skin="traktor">'+
    '<header class="topbar"><a class="brand">VECTOR</a><span class="session">LOCAL</span>'+
    '<div class="top-actions"><button id="record">RECORD</button></div></header>'+
    '<section id="dj-workspace"></section>'+
    '<section id="orbit-overview"><button class="orbit-lane" data-deck="a"><strong>A</strong><canvas></canvas><output></output></button></section>'+
    '<main><section class="traktor-cockpit"></section><section class="console">'+
    '<section id="deck-a" class="deck"><button class="play"></button><input class="bpm-input" value="124"></section>'+
    '<section id="deck-b" class="deck"><button class="play" disabled></button></section>'+
    '</section><details id="global-fx-units"></details>'+
    '<section class="sampler"></section><section class="library"><aside>COLLECTION</aside>'+
    '<div class="library-main"><table><tbody id="tracks">'+
    line('local-1','Night Shift','Local Artist',124,'8A')+
    line('local-2','Dark Energy','Local Producer',128,'9A')+
    '</tbody></table></div></section></main></body></html>',
    {url:'https://local.example/studio/'});
  return {dom,doc:dom.window.document};
}
test('reference browser inspector uses only real row metadata, without sample tracks',()=>{
  const {dom,doc}=fixture();
  const track=doc.querySelector('#tracks tr');
  assert.deepEqual(referenceTrackMetadata(track),{
    title:'Night Shift',artist:'Local Artist',bpm:'124',key:'8A',
    duration:'06:03',genre:'Techno',album:'Club Edit',source:'LOCAL FILE',
    rating:'4',trackId:'local-1'
  });
  track.hidden=true;
  assert.equal(referenceTrackMetadata(track),null);
  track.hidden=false;
  track.querySelector('.track-cell b').remove();
  assert.equal(referenceTrackMetadata(track),null);
  dom.window.close();
});
test('reference design preserves original console and track DOM, loads via actual buttons only',()=>{
  const {dom,doc}=fixture();
  const consoleEl=doc.querySelector('.console');
  const before=doc.querySelectorAll('#tracks tr');
  let loadA=0,record=0;
  before[1].querySelector('[data-deck="0"]').addEventListener('click',()=>loadA++);
  doc.querySelector('#record').addEventListener('click',()=>record++);
  const ui=mountTraktorReference({document:doc,window:dom.window});
  assert.equal(doc.querySelector('.console'),consoleEl);
  assert.equal(doc.querySelectorAll('#tracks tr')[0],before[0]);
  assert.equal(doc.querySelectorAll('#tracks tr')[1],before[1]);
  assert.equal(doc.querySelectorAll('#reference-nav button').length,5);
  assert.equal(doc.querySelector('#ref-track-title').textContent,'Night Shift');
  assert.equal(doc.querySelector('.reference-lane-meta').textContent,'124.0');
  before[1].dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true}));
  assert.equal(doc.querySelector('#ref-track-title').textContent,'Dark Energy');
  assert.equal(doc.querySelector('[data-ref-field="bpm"]').textContent,'128');
  assert.equal(before[1].dataset.refSelected,'true');
  doc.querySelector('[data-ref-load="a"]').click();
  assert.equal(loadA,1,'reuses original real load button');
  doc.querySelector('#reference-nav button[data-target="#record"]').click();
  assert.equal(record,0,'navigating to Recorder must never start recording');
  const fx=doc.querySelector('#global-fx-units');
  assert.equal(fx.open,false);
  doc.querySelector('#reference-nav button[data-target="#global-fx-units"]').click();
  assert.equal(fx.open,true);
  ui.destroy();
  assert.equal(doc.querySelector('#reference-track-inspector'),null);
  assert.equal(doc.querySelector('#reference-nav'),null);
  assert.equal(doc.querySelectorAll('#tracks tr')[1],before[1]);
  dom.window.close();
});
test('the reference skin refuses duplicate mounts and is reversible',()=>{
  const {dom,doc}=fixture();
  const ui=mountTraktorReference({document:doc,window:dom.window});
  assert.throws(()=>mountTraktorReference({document:doc,window:dom.window}),/already mounted/);
  assert.deepEqual(REFERENCE_DECKS,['a','b','c','d']);
  ui.destroy();
  assert.doesNotThrow(()=>mountTraktorReference({document:doc,window:dom.window}).destroy());
  dom.window.close();
});
test('web, desktop, Android bundle and iOS web shell all share the reference design',async()=>{
  const base=new URL('../public/',import.meta.url);
  const read=name=>readFile(new URL(name,base),'utf8');
  const [html,mobile,css,script,worker,shell]=await Promise.all([
    read('index.html'),read('mobile.html'),read('traktor-reference.css'),
    read('orbit-pro.js'),read('service-worker.js'),
    read('web-app-shell.json')
  ]);
  assert.match(html,/href="traktor-reference\.css"/);
  assert.match(html,/src="traktor-reference\.js"/);
  assert.match(mobile,/href="\.\/traktor-reference\.css"/);
  assert.match(mobile,/data-ref-client="mobile"/);
  for(const token of ['#orbit-overview','.orbit-lane','.console','.mixer',
    '.library','.reference-track-inspector','.reference-nav',
    'data-ref-client="mobile"','max-width:620px','prefers-reduced-motion']){
    assert.ok(css.includes(token),token);
  }
  for(const color of ['#4b97ff','#ff9639','#3ce1e3','#fa5967'])
    assert.ok(css.includes(color),'Reference deck color '+color);
  assert.match(script,/\['orbit','traktor','rekordbox'\]\.includes\(doc\.body\.dataset\.djSkin\)/);
  assert.match(worker,/vector-studio-shell-v41/);
  const manifest=JSON.parse(shell);
  assert.equal(manifest.files.length,139);
  assert.ok(manifest.files.includes('traktor-reference.css'));
  assert.ok(manifest.files.includes('traktor-reference.js'));
  assert.match(worker,/"traktor-reference\.css"/);
  assert.match(worker,/"traktor-reference\.js"/);
});
