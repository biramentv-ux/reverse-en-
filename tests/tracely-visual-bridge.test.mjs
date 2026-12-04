import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeVisualReport,buildOtlpPayload,localTracelyEndpoint,
  uploadVisualSummary} from '../scripts/tracely-visual-bridge.mjs';
test('report summary strips diagnostics, file paths and personal data',()=>{
  const report={checks:[
    {name:'skin orbit',status:'PASS',data:{music:'secret.wav'}},
    {name:'skin traktor',status:'FAIL',error:'Bearer private-token /Users/me/music.wav'},
    {name:'not supported',status:'UNVERIFIED',error:'user@example.com'}
  ],runtimeExceptions:[]};
  const summary=summarizeVisualReport(report),raw=JSON.stringify(summary);
  assert.deepEqual({p:summary.passed,f:summary.failed,u:summary.unverified},{p:1,f:1,u:1});
  assert.equal(summary.failureFingerprints.length,1);
  assert.doesNotMatch(raw,/private-token|secret.wav|Users|example.com/);
  const otlp=buildOtlpPayload(summary,{traceId:'1'.repeat(32),spanId:'2'.repeat(16),
    now:1700000000000,commit:'abcdef012345'});
  const wire=JSON.stringify(otlp);
  assert.equal(otlp.resourceSpans[0].scopeSpans[0].spans[0].status.code,2);
  assert.doesNotMatch(wire,/private-token|secret.wav|Users|example.com/);
  assert.match(wire,/farst.visual.failed/);
  const otlpSpan=otlp.resourceSpans[0].scopeSpans[0].spans[0];
  assert.equal(Buffer.from(otlpSpan.traceId,'base64').byteLength,16);
  assert.equal(Buffer.from(otlpSpan.spanId,'base64').byteLength,8);
  assert.equal(Buffer.from(otlpSpan.traceId,'base64').toString('hex'),'1'.repeat(32));
});
test('local upload refuses public URLs and secrets in URL',()=>{
  assert.equal(localTracelyEndpoint(),'http://127.0.0.1:8000/v1/traces');
  for(const url of ['https://localhost:8000','http://192.168.1.1:8000',
    'http://example.com:8000','http://127.0.0.1:9000',
    'http://evil:pass@127.0.0.1:8000','http://127.0.0.1:8000/x',
    'http://127.0.0.1:8000/?x=1'])
    assert.throws(()=>localTracelyEndpoint(url),/restricted/);
  assert.throws(()=>summarizeVisualReport({checks:[]}),/populated/);
});
test('explicit OTLP upload posts status only and never prints credentials',async()=>{
  const summary=summarizeVisualReport({checks:[{name:'pass',status:'PASS'}]});
  let observed;
  const result=await uploadVisualSummary(summary,{key:'test-secret-key',
    fetcher:async(url,request)=>{observed={url,request};return {ok:true,status:200};}});
  assert.equal(result.accepted,true);
  assert.equal(result.verified,false);
  assert.equal(observed.url,'http://127.0.0.1:8000/v1/traces');
  assert.equal(observed.request.headers.Authorization,'Bearer test-secret-key');
  assert.equal(JSON.parse(observed.request.body).resourceSpans[0].scopeSpans[0].spans[0].status.code,1);
  assert.doesNotMatch(observed.request.body,/test-secret-key/);
  await assert.rejects(uploadVisualSummary(summary,{key:'short',fetcher:async()=>({ok:false,status:503})}),/HTTP 503/);
});

test('read-back verification fails closed if async ingest is not persisted',async()=>{
  const summary=summarizeVisualReport({checks:[{name:'pass',status:'PASS'}]});
  let calls=0;
  const fetcher=async(url)=>{
    calls++;
    if(url.endsWith('/v1/traces'))return {ok:true,status:200};
    return {ok:true,status:200,json:async()=>({spans:[]})};
  };
  await assert.rejects(uploadVisualSummary(summary,{key:'test-secret-key',
    fetcher,verify:true,maxPolls:1,pollIntervalMs:0}),/not persisted/);
  assert.equal(calls,2);
});
