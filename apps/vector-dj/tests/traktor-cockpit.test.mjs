import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {TRAKTOR_COCKPIT_STORAGE,FX_UNIT_COUNT,COCKPIT_DETAILS,
  readTraktorCockpit,formatLeaderBpm,mountTraktorCockpit} from '../public/traktor-cockpit.js';
import {translateUiText} from '../public/i18n.js';

function fixture(){
  const dom=new JSDOM('<!doctype html><html><body data-dj-skin="traktor">'+
    '<header class="topbar"></header>'+
    '<section id="dj-workspace"><select id="dj-skin"><option>orbit</option><option selected>traktor</option></select></section>'+
    '<main><div class="console"><div id="deck-a" class="deck"><input class="bpm-input" value="126.5">'+
    '<div class="nudge-row"><button>NUDGE</button></div></div>'+
    '<div id="deck-b"><input class="bpm-input" value="132"></div>'+
    '<div id="deck-c"><input class="bpm-input" value=""></div>'+
    '<div id="deck-d"><input class="bpm-input" value=""></div>'+
    '<section class="mixer"><select id="sync-master">'+
    '<option value="a">A</option><option value="b">B</option>'+
    '<option value="c">C</option><option value="d">D</option></select>'+
    '<button id="sync-all">SYNC ALL</button>'+
    '<button id="auto-sync" aria-pressed="false">AUTO SYNC</button>'+
    '<details id="global-fx-units"><summary>GLOBAL FX</summary>'+
    Array.from({length:4},(_,i)=>'<section class="gfu-unit" data-global-unit="'+i+'">'+
      '<label><input type="checkbox" class="gfu-assign" checked>Deck A</label>'+
      '<div class="gfu-slot" data-slot="0">'+
      '<select class="gfu-effect"><option value="">BYPASS</option>'+
      '<option value="Delay">Delay</option><option value="Reverb">Reverb</option></select>'+
      '<input class="gfu-slot-on" type="checkbox">'+
      '<input class="gfu-slot-wet" type="range" min="0" max="1" value="0.5"></div></section>').join('')+
    '</details></section></div><section id="stem-stage"></section>'+
    '<section id="traktor-pattern-player"></section><section class="library"><table><tbody id="tracks"></tbody></table></section></main></body></html>',
    {url:'https://orbitruntime.example/studio/'});
  const doc=dom.window.document;return {dom,doc};
}
test('Cockpit only reads validated persisted view, not user input as CSS selector',()=>{
  assert.deepEqual(COCKPIT_DETAILS,['performance','advanced']);
  assert.equal(FX_UNIT_COUNT,4);
  assert.equal(formatLeaderBpm(128.3),'128.30');
  assert.equal(formatLeaderBpm(''),'—');
  assert.equal(formatLeaderBpm('NaN'),'—');
  assert.equal(formatLeaderBpm('500'),'—');
  assert.equal(readTraktorCockpit({getItem:()=>'{bad json'}),'performance');
  assert.equal(readTraktorCockpit({getItem:()=>JSON.stringify({details:'../../x'})}),'performance');
  assert.equal(readTraktorCockpit({getItem:()=>JSON.stringify({details:'advanced'})}),'advanced');
});
test('4 FX cards proxy ACTUAL Global FX unit event handlers rather than inventing a DSP engine',()=>{
  const {dom,doc}=fixture();const s=dom.window.localStorage;
  const ui=mountTraktorCockpit({document:doc,window:dom.window,storage:s});
  const unit=doc.querySelector('.gfu-unit[data-global-unit="0"]');
  let updates=0;
  unit.addEventListener('change',()=>updates++);
  unit.addEventListener('input',()=>updates++);
  const first=doc.querySelector('[data-tc-unit="0"]');
  const select=first.querySelector('.tc-fx-name'),
    on=first.querySelector('.tc-fx-on'),wet=first.querySelector('.tc-fx-wet');
  assert.equal(select.disabled,false);
  assert.equal(select.options.length,3);
  select.value='Delay';select.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
  assert.equal(unit.querySelector('.gfu-effect').value,'Delay');
  on.checked=true;on.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
  assert.equal(unit.querySelector('.gfu-slot-on').checked,true);
  wet.value='0.75';wet.dispatchEvent(new dom.window.Event('input',{bubbles:true}));
  assert.equal(unit.querySelector('.gfu-slot-wet').value,'0.75');
  assert.equal(first.querySelector('.tc-fx-led').dataset.active,'true');
  assert.equal(updates,3,'Effects must fire native handlers once, not create new graphs');
  unit.querySelector('.gfu-assign').checked=false;
  ui.refresh();assert.equal(first.querySelector('.tc-fx-led').dataset.active,'false');
  first.querySelector('.tc-fx-open').click();
  assert.equal(doc.querySelector('#global-fx-units').open,true,
    'Actual global FX panel must open for detailed routing');
  assert.equal(doc.querySelectorAll('.gfu-unit').length,4);
  ui.destroy();dom.window.close();
});
test('Center master deck and buttons follow existing leader BPM and sync controls',()=>{
  const {dom,doc}=fixture();
  const ui=mountTraktorCockpit({document:doc,window:dom.window});
  let syncAll=0,auto=0,changed=0;
  doc.querySelector('#sync-all').addEventListener('click',()=>syncAll++);
  doc.querySelector('#auto-sync').addEventListener('click',()=>{
    auto++;doc.querySelector('#auto-sync').setAttribute('aria-pressed','true');
  });
  doc.querySelector('#sync-master').addEventListener('change',()=>changed++);
  assert.equal(doc.querySelector('#tc-bpm').textContent,'126.50');
  doc.querySelector('#tc-leader').value='b';
  doc.querySelector('#tc-leader').dispatchEvent(new dom.window.Event('change',{bubbles:true}));
  assert.equal(doc.querySelector('#sync-master').value,'b');
  assert.equal(doc.querySelector('#tc-bpm').textContent,'132.00');
  assert.equal(changed,1);
  doc.querySelector('#tc-sync-all').click();assert.equal(syncAll,1);
  doc.querySelector('#tc-auto-sync').click();assert.equal(auto,1);
  assert.equal(doc.querySelector('#tc-auto-sync').getAttribute('aria-pressed'),'true');
  doc.querySelector('#sync-all').disabled=true;ui.refresh();
  assert.equal(doc.querySelector('#tc-sync-all').disabled,true);
  assert.equal(doc.querySelector('#tc-bpm').textContent,'132.00');
  ui.destroy();dom.window.close();
});
test('Screenshot library-first docking preserves the exact original track DOM across skin changes',()=>{
  const {dom,doc}=fixture();const browser=doc.querySelector('.library');
  const originalPrevious=browser.previousElementSibling;
  const ui=mountTraktorCockpit({document:doc,window:dom.window});
  assert.equal(doc.querySelector('.console').nextElementSibling,browser);
  assert.equal(doc.querySelector('.library'),browser);
  doc.body.dataset.djSkin='orbit';ui.refresh();
  assert.equal(browser.previousElementSibling,originalPrevious);
  doc.body.dataset.djSkin='traktor';ui.refresh();
  assert.equal(doc.querySelector('.console').nextElementSibling,browser);
  ui.destroy();
  assert.equal(browser.previousElementSibling,originalPrevious);
  dom.window.close();
});
test('Performance/advanced switch is persisted, presentation-only and reversible',()=>{
  const {dom,doc}=fixture(),storage=dom.window.localStorage;
  const originalDeck=doc.querySelector('#deck-a');
  const originalTrackValue=doc.querySelector('.bpm-input').value;
  const ui=mountTraktorCockpit({document:doc,window:dom.window,storage});
  assert.equal(doc.body.dataset.traktorDetail,'performance');
  doc.querySelector('#tc-details').click();
  assert.equal(doc.body.dataset.traktorDetail,'advanced');
  assert.equal(ui.getDetails(),'advanced');
  assert.equal(doc.querySelector('#tc-details').getAttribute('aria-pressed'),'true');
  assert.deepEqual(JSON.parse(storage.getItem(TRAKTOR_COCKPIT_STORAGE)),{details:'advanced'});
  assert.throws(()=>ui.setDetails('not-a-mode'),RangeError);
  assert.equal(doc.querySelector('#deck-a'),originalDeck);
  assert.equal(doc.querySelector('.bpm-input').value,originalTrackValue);
  assert.throws(()=>mountTraktorCockpit({document:doc}),/already mounted/);
  doc.querySelector('#tc-details').click();
  assert.equal(doc.body.dataset.traktorDetail,'performance');
  ui.destroy();
  assert.equal(doc.querySelector('#traktor-cockpit'),null);
  assert.equal(doc.body.dataset.traktorDetail,undefined);
  dom.window.close();
});
test('All four deck visual colors and amplitude palette documented as cosmetic only',async()=>{
  const root=new URL('../public/',import.meta.url),read=name=>readFile(new URL(name,root),'utf8');
  const [css,index,app,worker]=await Promise.all([
    read('traktor-cockpit.css'),read('index.html'),read('waveform-draw.js'),read('service-worker.js')
  ]);
  for(const klass of ['.deck-a','.deck-b','.deck-c','.deck-d',
    '.traktor-cockpit','.tc-fx-unit','.tc-sync-panel','.four-channels',
    '.library','.waveform','.detail-wave'])
    assert.ok(css.includes(klass),'Missing screenshot-grounded component '+klass);
  assert.match(css,/data-dj-skin="traktor"/);
  assert.match(css,/data-traktor-detail="advanced"/);
  assert.match(css,/max-width:1100px/);
  assert.match(css,/max-width:620px/);
  assert.match(css,/prefers-reduced-motion/);
  assert.match(css,/#b9ff40/,'Screenshot-inspired green play button');
  assert.match(app,/const traktorAmplitudePalette=document\.body\.dataset\.djSkin==='traktor'/);
  assert.match(app,/peak>\.72\?'#fb945f'/);
  assert.match(index,/href="traktor-cockpit\.css"/);
  assert.match(index,/src="traktor-cockpit\.js"/);
  assert.ok(index.indexOf('studio-pro.css')<index.indexOf('traktor-cockpit.css'));
  assert.match(worker,/vector-studio-shell-v78/);
});
test('Bulgarian translations and strict offline asset manifest include the two new files',async()=>{
  const root=new URL('../public/',import.meta.url),read=name=>readFile(new URL(name,root),'utf8');
  const shell=JSON.parse(await read('web-app-shell.json'));
  assert.equal(shell.files.length,157);
  for(const name of ['traktor-cockpit.css','traktor-cockpit.js']){
    assert.ok(shell.files.includes(name));
    assert.ok((await read('service-worker.js')).includes('"'+name+'"'));
  }
  assert.equal(translateUiText('MASTER DECK'),'ГЛАВЕН ДЕК');
  assert.equal(translateUiText('ADVANCED CONTROLS'),'РАЗШИРЕНИ КОНТРОЛИ');
  assert.equal(translateUiText('PATTERN PLAYER'),'РИТЪМ СЕКВЕНСЕР');
  assert.doesNotMatch(await read('traktor-cockpit.js'),/\bfetch\s*\(/);
});
