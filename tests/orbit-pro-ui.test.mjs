import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {clampSeek,formatRemaining,overviewWindow,isNearTrackEnd} from '../apps/vector-dj/public/orbit-pro.js';

const root=new URL('../apps/vector-dj/public/',import.meta.url);
const read=name=>readFile(new URL(name,root),'utf8');

test('ORBIT overview seeking stays within a loaded audio track',()=>{
  assert.equal(clampSeek(-10,120),0);
  assert.equal(clampSeek(200,120),120);
  assert.equal(clampSeek(27.25,120),27.25);
  assert.equal(clampSeek(2,0),0);
  assert.equal(clampSeek(NaN,120),0);
  assert.equal(clampSeek(30,Infinity),0);
  assert.equal(formatRemaining(' / −03:41'),'−03:41');
  assert.equal(formatRemaining(''),'NO TRACK');
});
test('ORBIT Pro is an actual CSS/DOM skin integrated with existing four-deck transport',async()=>{
  const index=await read('index.html');
  const workspace=await read('rekordbox-workspace.js');
  const skin=await read('orbit-pro.js');
  const css=await read('orbit-pro.css');
  assert.match(index,/href="orbit-pro\.css"/);
  assert.match(index,/src="orbit-pro\.js"/);
  assert.match(workspace,/skin:'orbit'/);
  assert.match(workspace,/<option value="orbit">ORBIT Pro/);
  assert.match(skin,/querySelector\('#deck-'\+id\+' \.seek'\)/);
  assert.match(skin,/dispatchEvent\(new win\.Event\('input'/);
  assert.match(skin,/drawImage\(source,sx,0,sw,source\.height,0,0,width,height\)/);
  for(const letter of ['a','b','c','d'])
    assert.match(index,new RegExp('id="deck-'+letter+'"'));
  assert.match(css,/body\[data-dj-skin="orbit"\]/);
  assert.match(css,/#orbit-overview/);
  assert.match(css,/#orbit-fx-shortcuts/);
  assert.doesNotMatch(skin,/setTimeout\(.*\.play\(/);
});
test('ORBIT files are in the strict offline allowlist with an updated worker revision',async()=>{
  const shell=JSON.parse(await read('web-app-shell.json'));
  assert.equal(shell.files.length,119);
  for(const name of ['orbit-pro.js','orbit-pro.css','native-controls-ui.js','native-controls.css'])assert.ok(shell.files.includes(name));
  assert.equal(shell.files.includes('service-worker.js'),false);
  const worker=await read('service-worker.js');
  assert.match(worker,/vector-studio-shell-v31/);
  for(const name of ['orbit-pro.js','orbit-pro.css','native-controls-ui.js','native-controls.css'])assert.ok(worker.includes('"'+name+'"'));
});


test('Waveform zoom crops around real playback, clamps near edges and preserves seek mapping',()=>{
  assert.deepEqual(overviewWindow(0,100,4),{start:0,span:.25,marker:0});
  assert.deepEqual(overviewWindow(50,100,4),{start:.375,span:.25,marker:.5});
  assert.deepEqual(overviewWindow(100,100,4),{start:.75,span:.25,marker:1});
  assert.deepEqual(overviewWindow(12,0,8),{start:0,span:1,marker:0});
  assert.deepEqual(overviewWindow(50,100,5),{start:0,span:1,marker:.5});
  const range=overviewWindow(60,120,2);
  assert.equal((range.start+.5*range.span)*120,60);
});
test('Track-end warning is limited to real active tracks and explicitly selected 0-120 seconds',()=>{
  assert.equal(isNearTrackEnd(105,120,15,true),true);
  assert.equal(isNearTrackEnd(104.9,120,15,true),false);
  assert.equal(isNearTrackEnd(119,120,0,true),false);
  assert.equal(isNearTrackEnd(119,120,30,false),false);
  assert.equal(isNearTrackEnd(123,120,30,true),false);
  assert.equal(isNearTrackEnd(110,120,121,true),false);
  assert.equal(isNearTrackEnd(50,NaN,60,true),false);
});
test('Officially documented mode controls ship inside original ORBIT UI without changing audio nodes',async()=>{
  const [skin,html]=await Promise.all([read('orbit-pro.js'),read('index.html')]);
  for(const key of ['orbit-wave-colors','orbit-zoom-in','orbit-zoom-out','orbit-zoom-reset','orbit-track-end'])
    assert.ok(skin.includes(key),key);
  for(const name of ['ultraviolet','infrared','xray','spectrum'])
    assert.ok(skin.includes(name),name);
  for(const i of [0,1,2,3]){
    assert.ok(html.includes('data-stem-filter="'+i+'"'));
    assert.ok(html.includes('data-stem-filter-toggle="'+i+'"'));
    assert.ok(html.includes('data-stem-send="'+i+'"'));
    assert.ok(html.includes('data-stem-send-toggle="'+i+'"'));
  }
});
