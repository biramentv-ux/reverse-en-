import test from 'node:test';
import assert from 'node:assert/strict';
import {mountM3ULibrary} from '../public/m3u-library-ui.js';
import {domFixture,setFiles,tick} from './helpers/dom.mjs';
const a='#EXTM3U\n/music/a.mp3',b='#EXTM3U\n/music/b.mp3';
const tracks=[{id:'a',location:'/music/a.mp3',title:'A'},{id:'b',location:'/music/b.mp3',title:'B'}];
test('M3U re-preview invalidates earlier approval and stale read failures do not replace newer results',async t=>{
  const {$,document}=await domFixture(t,'<div class="library"></div>');
  const errors=[],imports=[];
  const ui=mountM3ULibrary({document,getTracks:()=>tracks,importPlaylist:p=>imports.push(p),onError:e=>errors.push(e)});
  let reject;const file={size:10,text:()=>new Promise((_,r)=>{reject=r;})};
  setFiles($('.m3u-file'),[file]);$('.m3u-file').onchange();
  await ui.inspect(a);assert.deepEqual(ui.getPreview().trackIds,['a']);
  const pending=$('.m3u-preview').onclick();await tick();
  assert.equal($('.m3u-commit').disabled,true);assert.equal(await ui.commit(),false);
  setFiles($('.m3u-file'),[{size:10,text:async()=>b}]);$('.m3u-file').onchange();
  await $('.m3u-preview').onclick();
  reject(Error('stale read'));await pending;
  assert.deepEqual(ui.getPreview().trackIds,['b']);assert.equal(errors.length,0);
  await ui.commit();assert.deepEqual(imports[0].trackIds,['b']);
});
test('M3U selection change during async crate creation cannot turn successful import into an error',async t=>{
  const {$,document}=await domFixture(t,'<div class="library"></div>');
  let finish;const imports=[],errors=[];
  const ui=mountM3ULibrary({document,getTracks:()=>tracks,importPlaylist:p=>{imports.push(p);return new Promise(r=>{finish=r;});},onError:e=>errors.push(e)});
  await ui.inspect(a);
  const pending=ui.commit();await tick();
  setFiles($('.m3u-file'),[{size:10,text:async()=>b}]);$('.m3u-file').onchange();
  finish();assert.equal(await pending,true);
  assert.deepEqual(imports[0].trackIds,['a']);assert.equal(errors.length,0);
  assert.match($('.m3u-status').textContent,/selection changed/);
  await $('.m3u-preview').onclick();
  assert.deepEqual(ui.getPreview().trackIds,['b']);
});

test('M3U commit refuses a same-ID track whose matching metadata changed after preview',async t=>{
  const {$,document}=await domFixture(t,'<div class="library"></div>');
  let collection=[{id:'a',location:'/music/a.mp3',title:'A'}];const imports=[];
  const ui=mountM3ULibrary({document,getTracks:()=>collection,importPlaylist:p=>imports.push(p)});
  await ui.inspect(a);assert.deepEqual(ui.getPreview().trackIds,['a']);
  collection=[{id:'a',location:'/music/relinked.mp3',title:'Replacement'}];
  await assert.rejects(ui.commit(),/library changed since preview/i);
  assert.equal(imports.length,0);assert.equal($('.m3u-commit').disabled,true);
  assert.equal(ui.getPreview(),null);
  ui.destroy();
});

test('M3U commit refuses a newly ambiguous filename and permits unchanged matches after a fresh preview',async t=>{
  const {$,document}=await domFixture(t,'<div class="library"></div>');
  let collection=[{id:'a',location:'/music/a.mp3',title:'A'}];const imports=[];
  const ui=mountM3ULibrary({document,getTracks:()=>collection,importPlaylist:p=>imports.push(p)});
  await ui.inspect(a);collection=[...collection,{id:'other',location:'/other/a.mp3',title:'Other'}];
  await assert.rejects(ui.commit(),/library changed since preview/i);
  assert.equal(imports.length,0);assert.equal($('.m3u-commit').disabled,true);
  collection=[collection[0]];await ui.inspect(a);
  collection=[...collection,{id:'unrelated',location:'/other/unrelated.mp3',title:'Unrelated'}];
  assert.equal(await ui.commit(),true);assert.deepEqual(imports[0].trackIds,['a']);
  ui.destroy();
});
test('M3U commit refuses relink to another directory with unchanged ID/title/basename',async t=>{
  const {$,document}=await domFixture(t,'<div class="library"></div>');
  const track={id:'a',location:'/music/a.mp3',title:'A'};const imports=[];
  const ui=mountM3ULibrary({document,getTracks:()=>[track],importPlaylist:p=>imports.push(p)});
  await ui.inspect(a);track.location='/replacement/a.mp3';
  await assert.rejects(ui.commit(),/library changed since preview/i);
  assert.equal(imports.length,0);assert.equal($('.m3u-commit').disabled,true);
});

test('M3U commit refuses a distinct relinked File even with identical name, size, type and timestamp',async t=>{
  const {$,document}=await domFixture(t,'<div class="library"></div>');
  const file=content=>new File([content],'a.mp3',{type:'audio/mpeg',lastModified:1});
  let track={id:'a',location:'/music/a.mp3',title:'A',blob:file('abc')};const imports=[];
  const ui=mountM3ULibrary({document,getTracks:()=>[track],importPlaylist:p=>imports.push(p)});
  await ui.inspect(a);track={...track,blob:file('xyz')};
  await assert.rejects(ui.commit(),/library changed since preview/i);
  assert.equal(imports.length,0);assert.equal($('.m3u-commit').disabled,true);
});

test('M3U commit accepts unrelated metadata changes and same matched blob reference',async t=>{
  const {document}=await domFixture(t,'<div class="library"></div>');
  let collection=[{id:'a',location:'/music/a.mp3',title:'A',blob:new File(['abc'],'a.mp3'),favorite:false},{id:'b',location:'/music/b.mp3',title:'B'}];const imports=[];
  const ui=mountM3ULibrary({document,getTracks:()=>collection,importPlaylist:p=>imports.push(p)});
  await ui.inspect(a);collection=[{...collection[0],favorite:true,cues:[1],rating:4},{...collection[1],location:'/replacement/b.mp3',title:'New B',blob:new File(['xyz'],'b.mp3')}];
  assert.equal(await ui.commit(),true);assert.deepEqual(imports[0].trackIds,['a']);
});

test('M3U commit rejects a duplicate matched ID even when only one file matches',async t=>{
  const {$,document}=await domFixture(t,'<div class="library"></div>');
  let collection=[{id:'a',location:'/music/a.mp3',title:'A'}];const imports=[];
  const ui=mountM3ULibrary({document,getTracks:()=>collection,importPlaylist:p=>imports.push(p)});
  await ui.inspect(a);collection=[...collection,{id:'a',location:'/music/replacement.mp3',title:'Replacement'}];
  await assert.rejects(ui.commit(),/library changed since preview/i);
  assert.equal(imports.length,0);assert.equal($('.m3u-commit').disabled,true);
});
