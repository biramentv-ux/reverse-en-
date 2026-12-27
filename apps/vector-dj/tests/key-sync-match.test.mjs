import test from 'node:test';
import assert from 'node:assert/strict';
import {transposeKey,keySyncShift,toggleMatch,keyRelationship} from '../public/harmonic-key.js';
test('Key sync finds the smallest shift for every key pair',()=>{
  assert.equal(transposeKey('Am',1),'3A');
  assert.equal(keySyncShift('Am','Am'),0);
  assert.equal(keySyncShift('Am','C'),0);
  assert.equal(keySyncShift('Bm','Am'),2);
  assert.equal(keySyncShift('nope','Am'),null);
  for(let a=1;a<=12;a++)for(let b=1;b<=12;b++)for(const mode of 'AB'){
    const shift=keySyncShift(a+'A',b+mode);
    assert.ok(shift>=-6&&shift<=6);
    assert.ok(['same','relative'].includes(keyRelationship(a+'A',transposeKey(b+mode,shift))));
  }
});
test('Matching links and unlinks both tracks',()=>{
  const a={id:'a'},b={id:'b'};
  assert.equal(toggleMatch(a,b),true);
  assert.deepEqual([a.matches,b.matches],[['b'],['a']]);
  assert.equal(toggleMatch(b,a),false);
  assert.deepEqual([a.matches,b.matches],[[],[]]);
  assert.equal(toggleMatch(a,a),null);
});
