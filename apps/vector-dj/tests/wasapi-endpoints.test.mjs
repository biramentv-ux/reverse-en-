import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {EventEmitter} from 'node:events';
import {readFile} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {NativeAudioSession}=require('../desktop/native-audio.cjs');

function rig(response){
  const calls=[],spawns=[];
  const session=new NativeAudioSession({
    platform:'win32',packaged:true,
    resourcesPath:'C:\\VECTOR\\resources',
    exists:()=>true,
    execProcess:(executable,args,options,cb)=>{
      calls.push({executable,args,options});
      cb(null,JSON.stringify(response));
    },
    spawnProcess:(exe,args,opts)=>{
      const child=new EventEmitter();
      child.stdin={writable:true,write(){}};
      child.stdout=new EventEmitter();child.stderr=new EventEmitter();
      child.kill=()=>{child.emit('close',null);return true;};
      spawns.push({exe,args,opts,child});
      return child;
    }
  });
  return {session,calls,spawns};
}
const inventory={format:'vector-wasapi-endpoints-v1',outputs:[
  {id:'{0.0.0.00000000}.{KNOWN-SYNTHETIC-ID}',name:'Test NI Kontrol output'},
  {id:'{0.0.0.00000000}.{OTHER-ID}',name:'Windows speakers'}
]};
test('WASAPI discovery calls read-only native CLI, never PowerShell or shell',async()=>{
  const {session,calls,spawns}=rig(inventory);
  const outputs=await session.listOutputs();
  assert.deepEqual(outputs,inventory.outputs);
  assert.deepEqual(calls[0].args,['--list-endpoints']);
  assert.equal(calls[0].options.shell,false);
  assert.equal(calls[0].options.timeout,6000);
  assert.equal(spawns.length,0,'device enumeration never starts playback');
  assert.equal(session.running,false);
});
test('native WAV session can target the exact selected Windows render endpoint',async()=>{
  const {session,spawns}=rig(inventory);
  const outputs=await session.listOutputs();
  const selected=outputs[0];
  const started=session.start(['C:\\Music\\A.wav'],()=>{},{
    endpointId:selected.id,endpointName:selected.name
  });
  assert.ok(started.output.includes('Test NI'));
  assert.ok(spawns[0].args.includes('--endpoint-id='+selected.id));
  assert.equal(spawns[0].opts.shell,false);
  assert.match(session.snapshot().output,/Test NI/);
  session.stop();
  const next=session.start(['C:\\Music\\B.wav']);
  assert.equal(spawns[1].args.some(arg=>arg.startsWith('--endpoint-id=')),false,
    'default mode must not carry stale selected endpoint');
  assert.match(next.output,/System default/);
  session.stop();
});
test('native endpoint discovery and IDs reject malicious, duplicate or oversized strings',async()=>{
  for(const invalid of [
    {format:'unknown',outputs:[]},
    {format:'vector-wasapi-endpoints-v1',outputs:'fake'},
    {format:'vector-wasapi-endpoints-v1',outputs:[
      {id:'same',name:'one'},{id:'same',name:'two'}]},
    {format:'vector-wasapi-endpoints-v1',outputs:[
      {id:'bad\nINJECT',name:'unsafe'}]},
    {format:'vector-wasapi-endpoints-v1',outputs:[
      {id:'x',name:'long'.repeat(100)}]},
    {format:'vector-wasapi-endpoints-v1',outputs:new Array(33).fill({id:'x',name:'x'})}
  ])await assert.rejects(()=>rig(invalid).session.listOutputs());
  const {session,spawns}=rig(inventory);
  for(const id of ['\n--deck-b=C:\\hacked.wav','x'.repeat(1025),null]){
    assert.throws(()=>session.start(['C:\\Music\\Safe.wav'],()=>{},{
      endpointId:id,endpointName:'test'
    }));
  }
  assert.equal(spawns.length,0,'invalid endpoint cannot launch a native process');
});
test('native endpoint ID selection is fail-closed at WASAPI source without changing OS default',async()=>{
  const [backend,cli,header,main]=await Promise.all([
    readFile(new URL('../native/src/wasapi_backend.cpp',import.meta.url),'utf8'),
    readFile(new URL('../native/src/wasapi_probe.cpp',import.meta.url),'utf8'),
    readFile(new URL('../native/include/vector_audio/wasapi_backend.hpp',import.meta.url),'utf8'),
    readFile(new URL('../desktop/main.cjs',import.meta.url),'utf8')
  ]);
  assert.match(backend,/EnumAudioEndpoints\(eRender,DEVICE_STATE_ACTIVE/);
  assert.match(backend,/GetDevice\(endpoint_id\.c_str\(\)/);
  assert.match(backend,/Selected WASAPI output disconnected or disabled/);
  assert.match(cli,/--list-endpoints/);
  assert.match(cli,/--endpoint-id=/);
  assert.match(header,/list_wasapi_endpoints\(\)/);
  assert.match(main,/nativeAudio\.listOutputs\(\)/);
  assert.match(main,/Choose Windows WASAPI output/);
  assert.match(main,/selectedOutput:!!endpoint\.endpointId/);
  assert.doesNotMatch(main,/SetDefaultAudioEndpoint|SetEndpointVisibility/);
});
