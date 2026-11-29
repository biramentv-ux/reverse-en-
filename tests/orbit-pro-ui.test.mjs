import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {clampSeek,formatRemaining} from '../apps/vector-dj/public/orbit-pro.js';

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
  assert.match(skin,/drawImage\(source,0,0,width,height\)/);
  for(const letter of ['a','b','c','d'])
    assert.match(index,new RegExp('id="deck-'+letter+'"'));
  assert.match(css,/body\[data-dj-skin="orbit"\]/);
  assert.match(css,/#orbit-overview/);
  assert.match(css,/#orbit-fx-shortcuts/);
  assert.doesNotMatch(skin,/setTimeout\(.*\.play\(/);
});
test('ORBIT files are in the strict offline allowlist with an updated worker revision',async()=>{
  const shell=JSON.parse(await read('web-app-shell.json'));
  assert.equal(shell.files.length,100);
  for(const name of ['orbit-pro.js','orbit-pro.css'])assert.ok(shell.files.includes(name));
  assert.equal(shell.files.includes('service-worker.js'),false);
  const worker=await read('service-worker.js');
  assert.match(worker,/vector-studio-shell-v22/);
  for(const name of ['orbit-pro.js','orbit-pro.css'])assert.ok(worker.includes('"'+name+'"'));
});
