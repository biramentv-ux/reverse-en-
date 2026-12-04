import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {STUDIO_DESIGN_KEY,DENSITIES,CONTRASTS,STUDIO_WORKSPACE_KEY,STUDIO_WORKSPACES,
  normalizeStudioDesign,normalizeStudioWorkspace,readStudioWorkspace,
  readStudioDesign,mountStudioProDesign} from '../public/studio-pro-design.js';
import {translateUiText} from '../public/i18n.js';

function fixture(){
  const dom=new JSDOM('<!doctype html><html lang="en"><body data-dj-skin="orbit">'+
    '<section id="dj-workspace"><div class="dj-workspace-options"><label>STYLE</label></div></section>'+
    '<main><section class="console"><section id="deck-a"><button class="play">PLAY</button>'+
    '<input class="seek" value="35"></section><section class="mixer"></section></section>'+
    '<section class="library"><table><tbody><tr><td>Real user track name</td></tr></tbody></table></section></main>'+
    '</body></html>',{url:'https://test.example/studio/'});
  return dom;
}
test('Studio Pro UI inputs are strictly validated and cannot change arbitrary body classes',()=>{
  assert.deepEqual(DENSITIES,['studio','compact','touch']);
  assert.deepEqual(CONTRASTS,['standard','high']);
  assert.deepEqual(normalizeStudioDesign({density:'unknown',contrast:'malformed'}),
    {density:'studio',contrast:'standard'});
  assert.deepEqual(normalizeStudioDesign(null),{density:'studio',contrast:'standard'});
});
test('Professional display controls persist and update only presentation, never deck/track data',()=>{
  const dom=fixture(),doc=dom.window.document,storage=dom.window.localStorage;
  const seek=doc.querySelector('.seek'),track=doc.querySelector('.library td'),play=doc.querySelector('.play');
  const ui=mountStudioProDesign({document:doc,storage});
  assert.equal(ui.element.id,'studio-pro-display');
  assert.equal(ui.read().density,'studio');
  assert.equal(doc.body.dataset.studioDensity,'studio');
  assert.equal(doc.body.dataset.studioContrast,'standard');
  assert.equal(doc.querySelector('#studio-density').value,'studio');
  assert.equal(doc.querySelector('#studio-contrast').checked,false);
  assert.equal(ui.set({density:'compact',contrast:'high'}).density,'compact');
  assert.equal(doc.body.dataset.studioDensity,'compact');
  assert.equal(doc.body.dataset.studioContrast,'high');
  assert.equal(seek.value,'35');
  assert.equal(track.textContent,'Real user track name');
  assert.equal(play.textContent,'PLAY');
  assert.deepEqual(JSON.parse(storage.getItem(STUDIO_DESIGN_KEY)),{
    density:'compact',contrast:'high'
  });
  assert.deepEqual(readStudioDesign(storage),{density:'compact',contrast:'high'});
  assert.throws(()=>ui.set({density:'../../etc',contrast:'high'}),/Unsupported/);
  assert.equal(ui.read().density,'compact');
  assert.throws(()=>mountStudioProDesign({document:doc,storage}),/already initialized/);
  ui.destroy();
  assert.equal(doc.body.dataset.studioDensity,undefined);
  assert.equal(doc.querySelector('#studio-pro-display'),null);
  dom.window.close();
});
test('Native select and contrast change events follow preferences; blocked storage does not break UI',()=>{
  const dom=fixture(),doc=dom.window.document,storage={
    getItem(){throw Error('private mode');},
    setItem(){throw Error('private mode');}
  };
  const ui=mountStudioProDesign({document:doc,storage});
  const select=doc.querySelector('#studio-density'),checkbox=doc.querySelector('#studio-contrast');
  select.value='touch';select.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
  assert.equal(doc.body.dataset.studioDensity,'touch');
  checkbox.checked=true;checkbox.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
  assert.equal(doc.body.dataset.studioContrast,'high');
  assert.equal(checkbox.getAttribute('aria-label'),'Disable high contrast');
  checkbox.checked=false;checkbox.dispatchEvent(new dom.window.Event('change'));
  assert.equal(doc.body.dataset.studioContrast,'standard');
  ui.destroy();dom.window.close();
});
test('Malformed storage and excess data fall back to defaults',()=>{
  const broken={getItem:()=>'{broken'};
  const excess={getItem:()=>'.'.repeat(501)};
  assert.deepEqual(readStudioDesign(broken),{density:'studio',contrast:'standard'});
  assert.deepEqual(readStudioDesign(excess),{density:'studio',contrast:'standard'});
});
test('Bulgarian locale covers native display preferences without changing standard DJ terms',()=>{
  assert.equal(translateUiText('DENSITY','bg'),'ПЛЪТНОСТ');
  assert.equal(translateUiText('HIGH CONTRAST','bg'),'ВИСОК КОНТРАСТ');
  assert.equal(translateUiText('Control density','bg'),'Плътност на контролите');
  assert.equal(translateUiText('Studio','bg'),'Студио');
  assert.equal(translateUiText('Touch','bg'),'Сензорно');
  assert.equal(translateUiText('BPM','bg'),'BPM');
});
test('Studio Pro production assets are wired, accessible and covered by exact offline shell',async()=>{
  const root=new URL('../public/',import.meta.url);
  const read=path=>readFile(new URL(path,root),'utf8');
  const [html,css,js,worker,i18n]=await Promise.all([
    read('index.html'),read('studio-pro.css'),read('studio-pro-design.js'),
    read('service-worker.js'),read('i18n.js')
  ]);
  const shell=JSON.parse(await read('web-app-shell.json'));
  assert.equal(shell.files.length,145);
  for(const file of ['studio-pro.css','studio-pro-design.js']){
    assert.ok(shell.files.includes(file),file+' missing from offline allowlist');
    assert.ok(worker.includes('"'+file+'"'),file+' missing from service worker');
  }
  assert.match(worker,/vector-studio-shell-v44/);
  assert.match(html,/href="studio-pro\.css"/);
  assert.match(html,/src="studio-pro-design\.js"/);
  assert.ok(html.indexOf('orbit-pro.css')<html.indexOf('studio-pro.css'),'Design loaded after base orbit style');
  assert.ok(html.indexOf('orbit-pro.js')<html.indexOf('studio-pro-design.js'),'Controls mount after workspace');
  assert.match(css,/prefers-reduced-motion/);
  assert.match(css,/prefers-contrast:more/);
  assert.match(css,/data-studio-density="compact"/);
  assert.match(css,/data-studio-density="touch"/);
  assert.match(css,/data-studio-contrast="high"/);
  for(const term of ['#orbit-overview','.console','.mixer','.deck','.library','.transport','.pad','.strip-fader']){
    assert.ok(css.includes(term),'Missing workstation component '+term);
  }
  assert.doesNotMatch(js,/\bfetch\s*\(/);
  assert.doesNotMatch(js,/\.play\s*\(/);
  assert.match(i18n,/BG_STUDIO_DESIGN/);
});


test('three professional workspaces persist independently of density and all deck controls',()=>{
  const dom=fixture(),doc=dom.window.document,storage=dom.window.localStorage;
  const originalPlay=doc.querySelector('#deck-a .play');
  const originalSeek=doc.querySelector('#deck-a .seek');
  const originalLibrary=doc.querySelector('.library table');
  const ui=mountStudioProDesign({document:doc,storage});
  assert.deepEqual(STUDIO_WORKSPACES,['balanced','performance','library']);
  assert.equal(ui.readWorkspace(),'balanced');
  assert.equal(doc.body.dataset.studioWorkspace,'balanced');
  assert.equal(normalizeStudioWorkspace('unsafe'),'balanced');
  assert.equal(readStudioWorkspace({getItem:()=>'.'.repeat(60)}),'balanced');
  for(const name of STUDIO_WORKSPACES){
    assert.equal(ui.setWorkspace(name),name);
    assert.equal(doc.body.dataset.studioWorkspace,name);
    assert.equal(doc.querySelector('#studio-workspace').value,name);
    assert.equal(storage.getItem(STUDIO_WORKSPACE_KEY),name);
    assert.equal(doc.querySelector('#deck-a .play'),originalPlay);
    assert.equal(doc.querySelector('#deck-a .seek'),originalSeek);
    assert.equal(doc.querySelector('.library table'),originalLibrary);
  }
  assert.throws(()=>ui.setWorkspace('invalid'),/Unsupported professional workspace/);
  const select=doc.querySelector('#studio-workspace');
  select.value='performance';
  select.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
  assert.equal(ui.readWorkspace(),'performance');
  ui.set({density:'compact',contrast:'high'});
  assert.equal(ui.readWorkspace(),'performance');
  assert.equal(readStudioWorkspace(storage),'performance');
  assert.deepEqual(JSON.parse(storage.getItem(STUDIO_DESIGN_KEY)),
    {density:'compact',contrast:'high'});
  ui.destroy();
  assert.equal(doc.body.dataset.studioWorkspace,undefined);
  dom.window.close();
});

test('professional workspace control has Bulgarian translations',()=>{
  assert.equal(translateUiText('WORKSPACE VIEW','bg'),'РАБОТЕН ИЗГЛЕД');
  assert.equal(translateUiText('Performance','bg'),'Изпълнение');
  assert.equal(translateUiText('Library focus','bg'),'Библиотека на фокус');
});
