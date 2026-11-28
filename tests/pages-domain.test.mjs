import test from 'node:test';
import assert from 'node:assert/strict';
import {assessDns,checkHttps,runChecks,GITHUB_A,CHALLENGE} from '../scripts/check-pages-domain.mjs';

const valid = {addresses:[...GITHUB_A],aliases:['biramentv-ux.github.io.'],txtRecords:['token']};
test('GitHub Pages apex A and www CNAME require exact values',()=>{
  const result=assessDns(valid);
  assert.equal(result.apexA,'PASS');assert.equal(result.wwwCname,'PASS');
  assert.equal(result.ownershipTxt,'TXT_PRESENT_CONFIRM_IN_GITHUB');
  assert.equal(assessDns({...valid,addresses:[...GITHUB_A,'1.2.3.4']}).apexA,'CHECK_DNS');
  assert.equal(assessDns({...valid,aliases:['dyrakarmy.eu.']}).wwwCname,'CHECK_DNS');
});
test('TXT token must match expectation and cannot itself prove GitHub account verification',()=>{
  assert.equal(assessDns({...valid,expectedTxt:'token'}).ownershipTxt,'TXT_MATCHES_EXPECTATION');
  assert.equal(assessDns({...valid,expectedTxt:'wrong'}).ownershipTxt,'TXT_PRESENT_CONFIRM_IN_GITHUB');
  assert.equal(assessDns({...valid,txtRecords:[]}).ownershipTxt,'TXT_NOT_FOUND');
  assert.equal(CHALLENGE,'_github-pages-challenge-biramentv-ux.dyrakarmy.eu');
});
test('HTTPS checks validate status, TLS and expected page marker',async()=>{
  const good=async url=>({ok:true,status:200,url,text:async()=>'<html>DYRAKARMY</html>'});
  assert.equal((await checkHttps('https://dyrakarmy.eu/','DYRAKARMY',good)).result,'PASS');
  assert.equal((await checkHttps('https://dyrakarmy.eu/','VECTOR',good)).result,'FAIL');
  assert.equal((await checkHttps('https://dyrakarmy.eu/','DYRAKARMY',async()=>{throw Error('unreachable')})).result,'FAIL');
});
test('Host readiness requires all three public routes to work',async()=>{
  const dns={resolve4:async()=>GITHUB_A,resolveCname:async()=>['biramentv-ux.github.io.'],resolveTxt:async()=>[['token']],resolveNs:async()=>['ns.example.test']};
  const fetcher=async url=>({ok:true,status:200,url,text:async()=>url.endsWith('/studio/')?'<title>VECTOR</title>':'DYRAKARMY'});
  const result=await runChecks({dns,httpFetch:fetcher});
  assert.match(result.readiness,/HOSTING_CHECKS_PASS/);
  assert.equal(result.endpoints.length,3);
  assert.equal(result.dns.ownershipTxt,'TXT_PRESENT_CONFIRM_IN_GITHUB');
});
