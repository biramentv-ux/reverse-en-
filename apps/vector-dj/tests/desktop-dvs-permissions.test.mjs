import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp,writeFile,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createLocalServer}=require('../desktop/static-server.cjs');
const {audioOnlyMediaRequest,approvedAudioPermissionCheck}=
  require('../desktop/media-permissions.cjs');

test('Electron DVS grants ONLY an audio-only local microphone request after consent',()=>{
  assert.equal(audioOnlyMediaRequest('media',{mediaTypes:['audio']}),true);
  for(const types of [[],['video'],['audio','video'],['display'],['unknown']])
    assert.equal(audioOnlyMediaRequest('media',{mediaTypes:types}),false,types.join(','));
  assert.equal(audioOnlyMediaRequest('display-capture',{mediaTypes:['audio']}),false);
  assert.equal(audioOnlyMediaRequest('media',{}),false);
  assert.equal(approvedAudioPermissionCheck('media',{mediaType:'audio'},false),false);
  assert.equal(approvedAudioPermissionCheck('media',{mediaType:'video'},true),false);
  assert.equal(approvedAudioPermissionCheck('media',{mediaType:'unknown'},true),true);
  assert.equal(approvedAudioPermissionCheck('media',{mediaType:'audio'},true),true);
  assert.equal(approvedAudioPermissionCheck('display-capture',{},true),false);
  assert.equal(approvedAudioPermissionCheck('camera',{},true),false);
});
test('Electron local static server allows only same-origin mic policy, not camera',async t=>{
  const root=await mkdtemp(path.join(tmpdir(),'vector-dvs-electron-'));
  await writeFile(path.join(root,'index.html'),'<h1>VECTOR DJ</h1>');
  const server=createLocalServer(root);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const port=server.address().port;
  t.after(async()=>{
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
    await rm(root,{recursive:true,force:true});
  });
  const response=await new Promise((resolve,reject)=>{
    http.get({hostname:'127.0.0.1',port,path:'/',headers:{Host:'127.0.0.1:'+port}},res=>{
      let html='';res.on('data',chunk=>html+=chunk);
      res.on('end',()=>resolve({headers:res.headers,status:res.statusCode,html}));
    }).on('error',reject);
  });
  assert.equal(response.status,200);
  assert.match(response.headers['permissions-policy'],/microphone=\(self\)/);
  assert.match(response.headers['permissions-policy'],/camera=\(\)/);
  assert.match(response.headers['permissions-policy'],/geolocation=\(\)/);
  assert.match(response.headers['content-security-policy'],/frame-ancestors 'none'/);
  const main=await readFile(new URL('../desktop/main.cjs',import.meta.url),'utf8');
  assert.match(main,/audioOnlyMediaRequest\(permission,details\)/);
  assert.match(main,/microphoneAllowed/);
  assert.match(main,/session\.setPermissionRequestHandler/);
  assert.match(main,/setPermissionCheckHandler/);
  assert.match(main,/Allow audio input/);
});
