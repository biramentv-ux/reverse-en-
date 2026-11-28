import test from 'node:test';
import assert from 'node:assert/strict';
import {IDBFactory} from 'fake-indexeddb';
import {devicePlatform,deviceSummary,runDeviceSelfTest} from '../public/web-device-check.js';

test('Device report labels platforms without claiming hardware validation',()=>{
  assert.equal(devicePlatform({userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)'}),'iOS/iPadOS');
  assert.equal(devicePlatform({userAgent:'Mozilla/5.0 (Linux; Android 15)'}),'Android');
  assert.equal(devicePlatform({userAgent:'Windows NT 10.0'}),'Windows');
  const summary=deviceSummary({checks:{audio:{status:'PASS'},midi:{status:'UNAVAILABLE'},storage:{status:'FAIL'}}});
  assert.deepEqual([summary.passed,summary.failed,summary.unavailable],[1,1,1]);
  assert.match(summary.statement,/does not certify/);
});
test('Actual IndexedDB transaction, offline Web Audio and PWA cache probe return local structured evidence',async()=>{
  const fakeWindow={
    navigator:{
      userAgent:'Mozilla/5.0 (Linux; Android 15)',
      maxTouchPoints:5,
      requestMIDIAccess:()=>{},
      serviceWorker:{getRegistration:async()=>({active:{}})}
    },
    isSecureContext:true,
    indexedDB:new IDBFactory(),
    setTimeout,clearTimeout,
    location:{href:'https://dyrakarmy.eu/studio/'},
    caches:{match:async()=>({ok:true})},
    MediaRecorder:class {},
    OfflineAudioContext:class {
      constructor(){this.destination={};}
      createOscillator(){return{frequency:{value:440},connect(){},start(){},stop(){}};}
      async startRendering(){return{sampleRate:48000,getChannelData:()=>new Float32Array(4800).fill(.5)};}
    }
  };
  const report=await runDeviceSelfTest(fakeWindow);
  assert.equal(report.schema,1);
  assert.equal(report.platform,'Android');
  assert.equal(report.checks.localDatabase.status,'PASS');
  assert.equal(report.checks.offlineAudio.status,'PASS');
  assert.equal(report.checks.offlineShell.status,'PASS');
  assert.equal(report.summary.failed,0);
  assert.equal(report.summary.passed,6);
});
