import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {auditHardwareAcceptance} from '../scripts/validate-traktor-hardware.mjs';
const source=new URL('../docs/TRAKTOR_HARDWARE_ACCEPTANCE.json',import.meta.url);
const fixture=async()=>JSON.parse(await readFile(source,'utf8'));
test('all 18 NI profiles have honest explicit physical acceptance statuses',async()=>{
  const result=auditHardwareAcceptance(await fixture());
  assert.equal(result.total,18);
  assert.equal(result.untested,18);
  assert.equal(result.verified,0);
  assert.equal(result.physicalHardwareQAComplete,false);
});
test('false certification, duplicate models and fake test reports are rejected',async()=>{
  const a=await fixture();a.devices[0].status='VERIFIED';
  assert.throws(()=>auditHardwareAcceptance(a),/incomplete/);
  const b=await fixture();b.devices[0].ledOutputVerified=true;
  assert.throws(()=>auditHardwareAcceptance(b),/Unverified/);
  const c=await fixture();c.devices.push({...c.devices[0]});
  assert.throws(()=>auditHardwareAcceptance(c),/duplicate/);
  const d=await fixture();d.devices.splice(0,1);
  assert.throws(()=>auditHardwareAcceptance(d),/exactly one/);
  const e=await fixture();e.devices[0].status='IN_PROGRESS';e.devices[0].midiInputVerified=true;
  assert.throws(()=>auditHardwareAcceptance(e),/Use VERIFIED/);
});
