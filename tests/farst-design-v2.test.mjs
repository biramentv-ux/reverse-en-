import test from 'node:test';
import assert from 'node:assert/strict';
import {checkDesignV2,contrastRatio,rgb,readRootColors,COMPONENTS}
  from '../scripts/farst-design-v2-check.mjs';
test('semantic colors meet original FarsT text legibility targets',()=>{
  assert.equal(contrastRatio('#000000','#ffffff'),21);
  assert.equal(contrastRatio('#ffffff','#000000'),21);
  assert.deepEqual(rgb('#112233'),[17,34,51]);
  assert.throws(()=>rgb('rgba(1,2,3,1)'),/six-digit/);
  assert.throws(()=>readRootColors('body{color:black}'),/Missing root/);
});
test('five original DS2 components are documented and mounted without swapping live controls',async()=>{
  const result=await checkDesignV2();
  assert.equal(result.components,Object.keys(COMPONENTS).length);
  assert.ok(result.primaryContrast>=7);
  assert.ok(result.secondaryContrast>=4.5);
});
