import {resolve4, resolveCname, resolveTxt, resolveNs} from 'node:dns/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

export const DOMAIN = 'dyrakarmy.eu';
export const CHALLENGE = '_github-pages-challenge-biramentv-ux.dyrakarmy.eu';
export const GITHUB_A = Object.freeze([
  '185.199.108.153', '185.199.109.153', '185.199.110.153', '185.199.111.153'
]);
export const WWW_TARGET = 'biramentv-ux.github.io';
const normalizeHost = value => String(value).toLowerCase().replace(/\.$/, '');

export function assessDns({addresses=[], aliases=[], txtRecords=[], expectedTxt=null}={}) {
  const a = [...new Set(addresses)].sort();
  const expected = [...GITHUB_A].sort();
  const cname = aliases.map(normalizeHost);
  const txtPresent = txtRecords.length > 0;
  const txtMatch = typeof expectedTxt === 'string' && expectedTxt.length > 0 &&
    txtRecords.includes(expectedTxt);
  return {
    apexA: a.length === expected.length && a.every((item,i)=>item===expected[i]) ? 'PASS' : 'CHECK_DNS',
    wwwCname: cname.length===1 && cname[0]===WWW_TARGET ? 'PASS' : 'CHECK_DNS',
    ownershipTxt: txtMatch ? 'TXT_MATCHES_EXPECTATION' : txtPresent ? 'TXT_PRESENT_CONFIRM_IN_GITHUB' : 'TXT_NOT_FOUND',
    expectedA: GITHUB_A,
    observedA: a,
    expectedWww: WWW_TARGET,
    observedWww: cname,
    challengeHost: CHALLENGE,
    txtPresent
  };
}

async function resolveOrEmpty(fn, host) {
  try { return await fn(host); }
  catch(error) {
    if(['ENODATA','ENOTFOUND','ENONAME','ENOTIMP','ESERVFAIL','ETIMEOUT','ECONNREFUSED'].includes(error?.code)) return [];
    throw error;
  }
}

export async function checkHttps(url, expectedMarker, httpFetch=globalThis.fetch) {
  try {
    const response = await httpFetch(url,{redirect:'follow',signal:AbortSignal.timeout(15000)});
    const body=await response.text();
    const finalUrl=new URL(response.url || url);
    return {
      url, finalUrl:finalUrl.toString(), status:response.status,
      https:finalUrl.protocol==='https:', contentMatch:body.includes(expectedMarker),
      result:response.ok && finalUrl.protocol==='https:' && body.includes(expectedMarker) ? 'PASS' : 'FAIL'
    };
  } catch(error) {
    return {url,result:'FAIL',error:String(error?.message || error)};
  }
}

export async function runChecks({expectedTxt=null, dns={resolve4,resolveCname,resolveTxt,resolveNs},httpFetch=globalThis.fetch}={}) {
  const [addresses,aliases,txtItems,nameservers] = await Promise.all([
    resolveOrEmpty(dns.resolve4, DOMAIN),
    resolveOrEmpty(dns.resolveCname, 'www.'+DOMAIN),
    resolveOrEmpty(dns.resolveTxt, CHALLENGE),
    resolveOrEmpty(dns.resolveNs, DOMAIN)
  ]);
  const txtRecords=txtItems.map(chunks=>chunks.join(''));
  const domainCheck=assessDns({addresses,aliases,txtRecords,expectedTxt});
  const endpoints=await Promise.all([
    checkHttps('https://dyrakarmy.eu/','DYRAKARMY',httpFetch),
    checkHttps('https://www.dyrakarmy.eu/','DYRAKARMY',httpFetch),
    checkHttps('https://dyrakarmy.eu/studio/','VECTOR',httpFetch),
  ]);
  const websiteHealthy=endpoints.every(x=>x.result==='PASS');
  return {
    checkedAt:new Date().toISOString(), domain:DOMAIN, nameservers,
    dns:domainCheck, endpoints,
    readiness:domainCheck.apexA==='PASS' && domainCheck.wwwCname==='PASS' && websiteHealthy ?
      'HOSTING_CHECKS_PASS_GITHUB_ACCOUNT_CONFIRMATION_STILL_REQUIRED' : 'SETUP_INCOMPLETE',
    warnings:[
      'GitHub account ownership verification, repository Pages source settings and Enforce HTTPS cannot be established from public DNS alone.',
      'Checking HTTP endpoints is not a substitute for desktop/mobile browser testing with a cleared cache.',
      'If the domain currently serves a different site, changing apex A records will redirect it.'
    ]
  };
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  runChecks({expectedTxt:process.env.GITHUB_PAGES_TXT_EXPECTED || null})
    .then(report=>{
      console.log(JSON.stringify(report,null,2));
      if(report.readiness==='SETUP_INCOMPLETE')process.exitCode=1;
    })
    .catch(error=>{console.error(error.stack||error.message);process.exitCode=2;});
}
