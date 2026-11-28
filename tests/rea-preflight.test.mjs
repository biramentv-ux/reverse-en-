import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {supportedReaNode,checkRea} from '../scripts/rea-preflight.mjs';

test('REA runtime constraints are stricter than the DJ application Node >=20 requirement',()=>{
  for(const version of ['22.23.4','24.22.1','26.12.1','27.0.0'])assert.equal(supportedReaNode(version),true,version);
  for(const version of ['20.20.0','22.16.0','22.23.3','24.22.0','25.9.0','26.11.9','foo'])assert.equal(supportedReaNode(version),false,version);
});
test('An unpopulated REA submodule is reported missing, never marked operational',()=>{
  const root=mkdtempSync(path.join(os.tmpdir(),'rea-preflight-test-'));
  try{
    mkdirSync(path.join(root,'tools'));
    writeFileSync(path.join(root,'tools','catalog.json'),JSON.stringify([{name:'REA',commit:'abc'}]));
    const report=checkRea({root,nodeVersion:'22.16.0',env:{}});
    assert.deepEqual(report.checks,{source:false,revision:false,node:false,ghidra:false});
    assert.equal(report.readyForDoctor,false);
    assert.match(report.next,/git submodule/);
  }finally{rmSync(root,{recursive:true,force:true});}
});
