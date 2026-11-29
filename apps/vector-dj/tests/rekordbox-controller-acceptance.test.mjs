import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {REKORDBOX_CONTROLLER_PACKS} from '../public/rekordbox-mapping-packs.js';
const url=new URL('../../../docs/REKORDBOX_CONTROLLER_ACCEPTANCE.json',import.meta.url);

test('physical rekordbox controller acceptance inventory tracks exactly the 43 model catalog without false certification',async()=>{
  const data=JSON.parse(await readFile(url,'utf8'));
  assert.equal(data.format,'vector-rekordbox-hardware-acceptance');
  assert.equal(data.version,1);
  assert.equal(data.models.length,43);
  assert.equal(new Set(data.models.map(m=>m.id)).size,43);
  assert.deepEqual(data.models.map(m=>m.id).sort(),
    REKORDBOX_CONTROLLER_PACKS.map(m=>m.id).sort());
  for(const device of data.models){
    assert.equal(device.status,'UNTESTED',device.id);
    assert.equal(device.physicalDeviceTested,false,device.id);
    assert.equal(device.midiInputVerified,false,device.id);
    assert.equal(device.ledFeedbackVerified,false,device.id);
    assert.equal(device.hidOrProDJLinkVerified,false,device.id);
    assert.equal(device.evidence,null,device.id);
    assert.equal(device.firmware,null,device.id);
  }
});
