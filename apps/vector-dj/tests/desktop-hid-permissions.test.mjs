import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {DJ_HID_VENDOR_IDS,eligibleDjHidDevices}=require('../desktop/media-permissions.cjs');

test('Electron HID chooser selects only NI / Pioneer DJ / AlphaTheta with bounded exact device IDs',()=>{
  assert.deepEqual(DJ_HID_VENDOR_IDS,[0x17cc,0x2b73,0x08e4]);
  const list=eligibleDjHidDevices([
    {deviceId:'ni-s4',vendorId:0x17cc,productId:0x1720,name:'S4 MK3'},
    {deviceId:'alpha',vendorId:0x2b73,productId:2,name:'DDJ'},
    {deviceId:'legacy',vendorId:0x08e4,productId:4,name:'CDJ'},
    {deviceId:'keyboard',vendorId:0x046d,productId:0xc31c,name:'Keyboard'},
    {deviceId:'ni-s4',vendorId:0x17cc,productId:0x1720,name:'Duplicate'},
    {deviceId:'invalid',vendorId:0x17cc,productId:-1,name:'Invalid'},
    {deviceId:'',vendorId:0x17cc,productId:5,name:'No id'}
  ]);
  assert.deepEqual(list.map(x=>x.deviceId),['ni-s4','alpha','legacy']);
  assert.deepEqual(eligibleDjHidDevices(null),[]);
  assert.deepEqual(eligibleDjHidDevices(Array.from({length:16},(_,i)=>({
    deviceId:'ni-'+i,vendorId:0x17cc,productId:100+i
  }))).length,8);
  assert.equal(eligibleDjHidDevices([{deviceId:'n',vendorId:0x17cc,
    productId:42,name:'x'.repeat(200)}])[0].name.length,100);
});
test('desktop HID permission remains origin restricted, manually selected and cannot enable output automatically',async()=>{
  const main=await readFile(new URL('../desktop/main.cjs',import.meta.url),'utf8');
  assert.match(main,/permission==='hid'/);
  assert.match(main,/session\.on\('select-hid-device'/);
  assert.match(main,/event\.preventDefault\(\)/);
  assert.match(main,/eligibleDjHidDevices\(details\?\.deviceList\)/);
  assert.match(main,/if\(!window\|\|window\.isDestroyed\(\)\|\|!local\(origin\)/);
  assert.match(main,/defaultId:cancel,cancelId:cancel/);
  assert.match(main,/noLink:true/);
  assert.match(main,/result\.response<0\|\|result\.response>=choices\.length/);
  assert.doesNotMatch(main,/setDevicePermissionHandler\(/,
    'No persistent or implicit HID permission grants may be installed');
  assert.doesNotMatch(main,/disable-hid-blocklist/);
  assert.doesNotMatch(main,/sendReport\(|sendFeatureReport\(/);
});
