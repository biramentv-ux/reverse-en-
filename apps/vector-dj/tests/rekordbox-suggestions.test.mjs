import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {domFixture,tick} from './helpers/dom.mjs';
import {MatchingStore,MATCHING_KEY,validateMatchingCatalog,
  collectionFeatures,rankCollectionTracks,validateSuggestionSettings} from '../public/rekordbox-suggestions.js';
import {mountRekordboxSuggestions} from '../public/rekordbox-suggestions-ui.js';

const tracks=[
  {id:'house',title:'House A',artist:'A',genre:'Deep House',bpm:124,year:2024,
    label:'L1',musicalKey:'8A',seed:1},
  {id:'match',title:'House B',artist:'B',genre:'Deep House',bpm:125,year:2023,
    label:'L1',musicalKey:'9A',seed:2},
  {id:'far',title:'Techno',artist:'C',genre:'Techno',bpm:180,year:2010,
    label:'L2',musicalKey:'5B',seed:3},
  {id:'old',title:'House 1995',artist:'A',genre:'Deep House',bpm:122,year:1995,
    label:'L1',musicalKey:'8A',seed:0},
  {id:'empty',title:'No tags',artist:'D',bpm:null,year:null,seed:0}
];

test('Rank local collection by actual BPM/key/genre without injecting missing tags or audio',()=>{
  const choices=rankCollectionTracks(tracks,tracks[0],{mode:'collection-radar',bpmWindow:8});
  assert.equal(choices[0].track.id,'old');
  assert.ok(choices[0].reasons.some(x=>x.includes('BPM')));
  assert.ok(choices.every(x=>x.track.id!=='house'));
  assert.ok(choices.every(x=>x.score>=5&&x.score<=100));
  assert.deepEqual(rankCollectionTracks([],tracks[0]),[]);
  assert.deepEqual(rankCollectionTracks(tracks,null),[]);
  const ready=rankCollectionTracks(tracks,tracks[0],{onlyReady:true});
  assert.ok(ready.every(x=>x.track.seed||x.track.blob));
  assert.equal(ready[0].track.id,'match');
  const harmonic=rankCollectionTracks(tracks,tracks[0],{matchKey:true});
  assert.ok(harmonic.every(x=>x.track.musicalKey==='9A'||x.track.musicalKey==='8A'));
});
test('Official Era/Mood/Association/Related modes use distinct inspectable metadata criteria',()=>{
  const era=rankCollectionTracks(tracks,tracks[0],{mode:'era'});
  assert.equal(era[0].track.id,'match');
  assert.ok(era.every(x=>x.track.id!=='empty'));
  const mood=rankCollectionTracks(tracks,tracks[0],{mode:'mood'});
  assert.equal(mood[0].track.id,'old');
  assert.equal(rankCollectionTracks(tracks,tracks[0],{mode:'association'})[0].track.id,'old');
  const related=rankCollectionTracks(tracks,tracks[0],{mode:'related',bpmWindow:6,matchKey:true});
  assert.ok(related.every(x=>Math.abs(x.track.bpm-124)<=6));
  assert.equal(related.some(x=>x.track.id==='far'),false);
});
test('Invalid recommendation options cannot become hidden provider queries',()=>{
  for(const bad of [{mode:'streaming-radar'},{mode:'AI Radar'},{bpmWindow:0},
    {bpmWindow:33},{bpmWindow:NaN},{maxResults:0},{maxResults:41}])
    assert.throws(()=>validateSuggestionSettings(bad));
  assert.throws(()=>rankCollectionTracks(Array(10001).fill(tracks[0]),tracks[0]),/10,000/);
  assert.equal(collectionFeatures(null),null);
  assert.equal(collectionFeatures({id:2,genre:'House'}).id,'2');
});
test('Explicit matching pairs persist atomically; duplicates, corruption and invalid IDs reject',()=>{
  const cache=new Map();let fail=false;
  const storage={
    getItem:k=>cache.get(k)??null,
    setItem:(k,v)=>{if(fail)throw Error('Storage blocked');cache.set(k,v);}
  };
  const store=new MatchingStore(storage);
  assert.equal(store.add('house','match'),true);
  assert.equal(store.add('match','house'),false);
  assert.deepEqual(store.forTrack('match'),['house']);
  assert.equal(new MatchingStore(storage).all().length,1);
  fail=true;
  assert.throws(()=>store.add('house','old'),/blocked/);
  assert.equal(store.all().length,1);
  fail=false;
  assert.equal(store.remove('match','house'),true);
  assert.equal(store.remove('match','house'),false);
  assert.deepEqual(store.all(),[]);
  for(const pair of [['','other'],['a','a'],['a','b\nc']])
    assert.throws(()=>store.add(...pair));
  assert.throws(()=>validateMatchingCatalog({format:'orbit-rekordbox-matching',version:1,
    pairs:[{a:'a',b:'b'},{a:'b',b:'a'}]}),/Duplicate/);
  cache.set(MATCHING_KEY,'not-json');
  assert.throws(()=>new MatchingStore(storage));
});
test('Actual collection suggestion panel scopes playlist tracks and loads via real deck callback',async t=>{
  const {$,document}=await domFixture(t);
  let loaded=null;
  const ui=mountRekordboxSuggestions({document,getTracks:()=>tracks,
    getDeckTracks:()=>[tracks[0],null,null,null],
    getPlaylists:()=>[{id:'playlist',name:'Club',trackIds:['match']}],
    onLoad:async(track,index)=>{loaded={track,index};return true;},
    storage:localStorage});
  ui.element.open=true;ui.element.dispatchEvent(new document.defaultView.Event('toggle'));
  await tick();
  assert.match($('#rbx-suggest-status').textContent,/suggestion/);
  assert.ok($('#rbx-suggest-results').textContent.includes('House B'));
  $('#rbx-suggest-scope').value='playlist';
  $('#rbx-suggest-scope').dispatchEvent(new document.defaultView.Event('change'));
  await tick();
  assert.equal($('#rbx-suggest-results').querySelectorAll('.rbx-suggest-item').length,1);
  $('#rbx-suggest-results button').click();
  await tick();
  assert.equal(loaded.track.id,'match');
  assert.equal(loaded.index,0);
  const match=[...$('#rbx-suggest-results').querySelectorAll('button')].find(b=>b.textContent==='MATCH');
  match.click();await tick();
  assert.equal(ui.matches.forTrack('house')[0],'match');
  assert.ok($('#rbx-match-list').textContent.includes('House B'));
  assert.equal($('#rbx-suggest-mode').querySelector('option[value="streaming-radar"]').disabled,true);
  assert.equal(document.querySelectorAll('#rbx-track-suggestion').length,1);
});
test('No metadata/empty decks are honestly represented, without fabricating streaming results',async t=>{
  const {$,document}=await domFixture(t);
  const ui=mountRekordboxSuggestions({document,getTracks:()=>tracks,
    getDeckTracks:()=>[null,null,null,null],onLoad:async()=>{throw Error('must not load');}});
  ui.element.open=true;ui.element.dispatchEvent(new document.defaultView.Event('toggle'));
  await tick();
  assert.match($('#rbx-suggest-status').textContent,/No track/);
  $('#rbx-suggest-source').value='list';
  $('#rbx-suggest-source').dispatchEvent(new document.defaultView.Event('change'));
  await tick();
  assert.equal($('#rbx-suggest-track').disabled,false);
  assert.ok($('#rbx-suggest-results').children.length>0);
});
test('Rekordbox suggestion assets stay on strict offline allowlist and audio is not uploaded',async()=>{
  const root=new URL('../public/',import.meta.url);
  const get=path=>readFile(new URL(path,root),'utf8');
  const shell=JSON.parse(await get('web-app-shell.json'));
  assert.equal(shell.files.length,115);
  for(const path of ['rekordbox-suggestions.js','rekordbox-suggestions-ui.js','rekordbox-suggestions.css'])
    assert.ok(shell.files.includes(path));
  assert.equal(shell.files.includes('service-worker.js'),false);
  const [worker,app,html]=await Promise.all([get('service-worker.js'),get('app.js'),get('index.html')]);
  assert.match(worker,/vector-studio-shell-v29/);
  assert.match(worker,/value.files.length > 120/);
  assert.match(app,/mountRekordboxSuggestions/);
  assert.match(html,/rekordbox-suggestions\.css/);
  assert.doesNotMatch(await get('rekordbox-suggestions-ui.js'),/\bfetch\s*\(/);
});
