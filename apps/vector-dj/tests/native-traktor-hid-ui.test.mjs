import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture,tick} from './helpers/dom.mjs';
import {mountTraktorMappingPacks} from '../public/traktor-mapping-ui.js';
import {mountControllerHardware} from '../public/controller-hardware-ui.js';
import {MidiRouter} from '../public/midi-router.js';
import {midiTargets} from '../public/midi-targets.js';
import {NI_NATIVE_HID_FORMAT,NI_VENDOR_ID} from '../public/controller-hardware.js';

test('native NI HID mapping has separate user consent, arms exact VID/PID, disarms on hidden tab and never writes HID',async t=>{
  const {$,document}=await domFixture(t),listeners=new Map();
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'isSecureContext');
  Object.defineProperty(globalThis,'isSecureContext',{value:true,configurable:true});
  t.after(()=>{if(descriptor)Object.defineProperty(globalThis,'isSecureContext',descriptor);
    else delete globalThis.isSecureContext;});
  let opens=0,writes=0,confirm=false;
  const device={vendorId:NI_VENDOR_ID,productId:0x1720,
    productName:'Synthetic Kontrol S4 MK3',opened:false,
    async open(){opens++;this.opened=true;},async close(){this.opened=false;},
    addEventListener:(key,fn)=>listeners.set(key,fn),
    removeEventListener:key=>listeners.delete(key),
    sendReport:()=>{writes++;throw Error('Never send HID output');},
    sendFeatureReport:()=>{writes++;throw Error('Never send HID feature output');}
  };
  Object.defineProperty(document.defaultView.navigator,'hid',{value:{
    requestDevice:async({filters})=>{
      assert.deepEqual(filters,[{vendorId:NI_VENDOR_ID}]);return [device];
    }
  },configurable:true});
  document.defaultView.confirm=()=>confirm;
  const router=new MidiRouter(midiTargets(document));
  const connection={port:null,access:null,inputs:()=>[]};
  const lib=mountTraktorMappingPacks({document,router,connection});
  const lab=mountControllerHardware({document,router,connection,clock:{running:false}});
  t.after(async()=>{await lab.close();lib.close();});
  assert.equal(opens,0);
  assert.equal($('#vector-ni-hid-arm').disabled,true);
  assert.equal(lab.niBridge.armed,false);
  $('#vector-hid-open').click();await tick();
  assert.equal(opens,1);
  assert.equal($('#vector-ni-hid-arm').disabled,false);
  const map={format:NI_NATIVE_HID_FORMAT,version:1,vendorId:NI_VENDOR_ID,
    productId:0x1720,shift:null,jogs:[],
    buttons:[{reportId:1,byteOffset:0,mask:1,activeHigh:true,target:'deck.a.play'}]};
  $('#vector-ni-hid-map').value=JSON.stringify(map);
  $('#vector-ni-hid-arm').click();assert.equal(lab.niBridge.armed,false,
    'declined user confirmation cannot arm audio controls');
  confirm=true;$('#vector-ni-hid-arm').click();
  assert.equal(lab.niBridge.armed,true);
  assert.match($('#vector-ni-hid-map-status').textContent,/ARMED/);
  const emit=bytes=>listeners.get('inputreport')({
    reportId:1,data:new DataView(Uint8Array.from(bytes).buffer)});
  emit([0]);emit([1]);
  assert.equal(writes,0,'NI HID mapping is input-only');
  Object.defineProperty(document,'hidden',{value:true,configurable:true});
  document.dispatchEvent(new document.defaultView.Event('visibilitychange'));
  assert.equal(lab.niBridge.armed,false);
  assert.match($('#vector-ni-hid-map-status').textContent,/hidden/);
  $('#vector-ni-hid-arm').click();
  assert.equal(lab.niBridge.armed,true,'re-arming is always manual after tab visibility event');
  $('#vector-hid-close').click();await tick();
  assert.equal(lab.niBridge.armed,false);
  assert.equal(device.opened,false);
  assert.equal($('#vector-ni-hid-arm').disabled,true);
  assert.equal(writes,0);
});
