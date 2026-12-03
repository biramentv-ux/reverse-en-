import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectDesignContract,validateTokenSource,REQUIRED_SKINS,REQUIRED_TOKENS}
  from '../../../scripts/validate-design.mjs';

test('FarsT design contract is wired to all UI clients and offline shell',async()=>{
  const result=await inspectDesignContract();
  assert.equal(result.tokens,REQUIRED_TOKENS.length);
  assert.deepEqual(result.skins,REQUIRED_SKINS);
  assert.ok(result.offlineAssets>30);
});

test('missing semantic root or an independent skin fails closed',()=>{
  const root='/* original */ :root {'+
    REQUIRED_TOKENS.map(name=>name+': #abcdef;').join('\n')+'}';
  const skins=REQUIRED_SKINS.map(name=>'body[data-dj-skin="'+name+'"] {}').join('');
  assert.deepEqual(validateTokenSource(root+skins).skins,REQUIRED_SKINS);
  assert.throws(()=>validateTokenSource(root.replace('--farst-focus:', '--missing-focus:')+skins),
    /Missing semantic token --farst-focus/);
  assert.throws(()=>validateTokenSource(root+skins.replace('body[data-dj-skin="traktor"] {}','')),
    /Missing skin mapping: traktor/);
  assert.throws(()=>validateTokenSource(root+skins+'@import url(https://example.com/brand.css)'),
    /Third-party runtime CSS imports/);
});
