import test from 'node:test';
import assert from 'node:assert/strict';
import {formatKey,parseMusicalKey} from '../public/harmonic-key.js';
import {matchSmartRule,validateSmartRule,playCountOf} from '../public/smart-playlists.js';
test('key notation converts for display and Open Key parses back',()=>{
  assert.deepEqual(['camelot','openkey','classic','original'].map(style=>formatKey('Am',style)),['8A','1m','Am','Am']);
  assert.equal(formatKey('8B','openkey'),'1d');assert.equal(formatKey('1d','classic'),'C');assert.equal(formatKey('?','camelot'),'?');
  for(let n=1;n<=12;n++)for(const mode of ['A','B'])for(const style of ['openkey','classic'])assert.deepEqual(parseMusicalKey(formatKey(n+mode,style)),{number:n,mode});
});
test('smart rules use tags, color, date added and play count',()=>{
  const track={tags:['Warmup','vocal'],color:'red',addedAt:'2027-01-01',playCount:3},now=new Date(2027,0,3);
  const is=(field,op,value)=>matchSmartRule(track,{field,op,value},now);
  assert.equal(is('tags','equals','warmup'),true);assert.equal(is('tags','notEquals','vocal'),false);assert.equal(is('tags','contains','warm'),true);
  assert.equal(is('color','equals','Red'),true);assert.equal(is('playCount','gte','3'),true);
  assert.equal(is('dateAdded','lastDays','3'),true);assert.equal(is('dateAdded','lastDays','2'),false);
  assert.equal(is('dateAdded','between','2026-12-01:2027-01-01'),true);assert.equal(matchSmartRule({},{field:'dateAdded',op:'gte',value:'2000-01-01'}),false);
  assert.throws(()=>validateSmartRule({field:'dateAdded',op:'gte',value:'1.1.2027'}));
  assert.equal(playCountOf({rekordbox:{attributes:{PlayCount:'7'}}}),7);
});
