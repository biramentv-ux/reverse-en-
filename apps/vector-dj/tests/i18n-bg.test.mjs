import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture,tick} from './helpers/dom.mjs';
import {readFile} from 'node:fs/promises';
import {BG_STRINGS,BG_EXTRA} from '../public/i18n-bg.js';
import {LANGUAGE_STORAGE_KEY,translationCount,preferredLanguage,
  translateUiText,mountLanguagePack} from '../public/i18n.js';

test('BG/EN language pack translates standard UI while keeping DJ technical terms and English fallback',()=>{
  assert.ok(translationCount>=300,'The language pack must cover more than the top-level menu.');
  assert.equal(translateUiText('Record mix'),'Запиши микс');
  assert.equal(translateUiText('  TRACK TITLE ↕  '),'  ЗАГЛАВИЕ ↕  ');
  assert.equal(translateUiText('▶ PLAY'),'▶ ПУСНИ');
  assert.equal(translateUiText('  RECORD UNKNOWN  '),'  RECORD UNKNOWN  ');
  assert.equal(translateUiText('Record mix','en'),'Record mix');
  assert.equal(translateUiText('untranslated user song'),'untranslated user song');
  assert.equal(BG_EXTRA['VIDEO · TWO LIVE LANES'],'ВИДЕО · ДВА КАНАЛА');
  assert.equal(BG_STRINGS['FX SEND'],'ИЗПРАТИ КЪМ ЕФЕКТ');
});
test('Remember explicit locale; invalid/blocked storage gracefully falls back to browser locale',()=>{
  const content=new Map();
  const storage={getItem:key=>content.get(key)??null,setItem:(k,v)=>content.set(k,v)};
  assert.equal(preferredLanguage({storage,navigatorLanguage:'bg-BG'}),'bg');
  assert.equal(preferredLanguage({storage,navigatorLanguage:'en-US'}),'en');
  content.set(LANGUAGE_STORAGE_KEY,'bg');
  assert.equal(preferredLanguage({storage,navigatorLanguage:'en'}),'bg');
  content.set(LANGUAGE_STORAGE_KEY,'unknown');
  assert.equal(preferredLanguage({storage,navigatorLanguage:'bg'}),'bg');
  assert.equal(preferredLanguage({storage:{getItem(){throw Error('privacy');}},
    navigatorLanguage:'bg-BG'}),'bg');
  assert.equal(preferredLanguage({storage:null,navigatorLanguage:'fr-FR'}),'en');
});
test('Live language switcher translates real HTML labels and aria attributes without affecting music data',async t=>{
  const {$,document}=await domFixture(t);
  const app=mountLanguagePack({document,storage:localStorage,navigatorLanguage:'bg-BG'});
  t.after(()=>app.destroy());
  assert.equal(document.documentElement.lang,'bg');
  assert.equal($('#ui-language').value,'bg');
  assert.equal($('#record-label').textContent,'Запиши микс');
  assert.equal($('#search').getAttribute('placeholder'),'Търси в колекцията…');
  assert.equal($('#search').getAttribute('aria-label'),'Търси песни');
  assert.equal($('#midi-connect').textContent,'Свържи MIDI');
  assert.match($('#stem-heading').textContent,/Stem миксер/);
  assert.equal($('#ui-language').getAttribute('aria-label'),'Език на интерфейса');
  const rows=$('#tracks');
  const row=document.createElement('tr');
  const td=document.createElement('td');td.textContent='Other';row.append(td);rows.append(row);
  await tick();
  assert.equal(td.textContent,'Other','Imported track titles are protected');
  $('#ui-language').value='en';
  $('#ui-language').dispatchEvent(new document.defaultView.Event('change',{bubbles:true}));
  assert.equal(document.documentElement.lang,'en');
  assert.equal($('#record-label').textContent,'Record mix');
  assert.equal($('#search').getAttribute('placeholder'),'Search your collection…');
  assert.equal(localStorage.getItem(LANGUAGE_STORAGE_KEY),'en');
  $('#ui-language').value='bg';
  $('#ui-language').dispatchEvent(new document.defaultView.Event('change',{bubbles:true}));
  assert.equal($('#record-label').textContent,'Запиши микс');
  assert.equal(localStorage.getItem(LANGUAGE_STORAGE_KEY),'bg');
});
test('Translation observer also handles late-added rekordbox panels and live changing labels',async t=>{
  const {$,document}=await domFixture(t);
  const app=mountLanguagePack({document,storage:localStorage,navigatorLanguage:'bg'});
  t.after(()=>app.destroy());
  const panel=document.createElement('section');
  panel.id='dynamic-test';
  panel.innerHTML='<h3>VIDEO · TWO LIVE LANES</h3><button title="Close MIDI settings">DOWNLOAD WAV</button>'+
    '<p role="status">No controls mapped yet.</p>';
  document.body.append(panel);
  await tick();await tick();
  assert.equal(panel.querySelector('h3').textContent,'ВИДЕО · ДВА КАНАЛА');
  assert.equal(panel.querySelector('button').textContent,'ИЗТЕГЛИ WAV');
  assert.equal(panel.querySelector('button').title,'Затвори MIDI настройките');
  assert.equal(panel.querySelector('p').textContent,'Все още няма назначени контроли.');
  panel.querySelector('p').textContent='Save or import a mapping';
  await tick();await tick();
  assert.equal(panel.querySelector('p').textContent,'Запази или импортирай назначение');
  app.setLanguage('en');
  assert.equal(panel.querySelector('p').textContent,'Save or import a mapping');
  assert.equal(panel.querySelector('h3').textContent,'VIDEO · TWO LIVE LANES');
  app.setLanguage('bg');
  assert.equal(panel.querySelector('p').textContent,'Запази или импортирай назначение');
  assert.throws(()=>app.setLanguage('ru'),/Unsupported/);
});
test('Private storage failures do not stop language selection or real audio rendering',async t=>{
  const {$,document}=await domFixture(t);
  const storage={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}};
  const app=mountLanguagePack({document,storage,navigatorLanguage:'en-US'});
  t.after(()=>app.destroy());
  assert.equal($('#record-label').textContent,'Record mix');
  assert.equal(app.setLanguage('bg'),'bg');
  assert.equal($('#record-label').textContent,'Запиши микс');
  assert.equal(app.getLanguage(),'bg');
  assert.throws(()=>mountLanguagePack({document}),/already mounted/);
  app.destroy();
  assert.equal($('#record-label').textContent,'Record mix');
});
test('PWA bundles both languages offline without songs, credentials, extra permissions or remote CDN',async()=>{
  const root=new URL('../public/',import.meta.url);
  const read=name=>readFile(new URL(name,root),'utf8');
  const shell=JSON.parse(await read('web-app-shell.json'));
  assert.equal(shell.files.length,142);
  for(const path of ['i18n-bg.js','i18n.js','i18n-ui.js'])
    assert.ok(shell.files.includes(path),'Missing '+path);
  assert.equal(shell.files.includes('service-worker.js'),false);
  const [worker,html,bootstrap]=await Promise.all([read('service-worker.js'),read('index.html'),read('i18n-ui.js')]);
  assert.match(worker,/vector-studio-shell-v43/);
  assert.match(worker,/value.files.length > 145/);
  assert.match(html,/id="ui-language"/);
  assert.match(html,/src="i18n-ui\.js"/);
  assert.doesNotMatch(bootstrap,/\bfetch\s*\(/);
});
