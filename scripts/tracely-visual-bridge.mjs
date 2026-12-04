// FarsT -> Tracely OTLP/HTTP JSON bridge. Opt-in, localhost-only, redacted.
// No audio, screenshot bytes, filenames, user IDs, stack traces or credentials in spans.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {pathToFileURL} from 'node:url';

const API_DEFAULT='http://127.0.0.1:8000';
const hash=value=>createHash('sha256').update(value).digest('hex').slice(0,16);

export function summarizeVisualReport(report){
  if(!report||!Array.isArray(report.checks)||report.checks.length<1)
    throw Error('Not a populated browser acceptance report');
  const counts={PASS:0,FAIL:0,UNVERIFIED:0};
  const failedChecks=[];
  for(const entry of report.checks){
    if(!entry||!Object.hasOwn(counts,entry.status))throw Error('Unknown QA status');
    counts[entry.status]++;
    if(entry.status==='FAIL'){
      // Report-only stable fingerprint. Never export arbitrary assertion messages.
      failedChecks.push(hash(String(entry.name||'unknown')));
    }
  }
  const exceptionCount=Array.isArray(report.runtimeExceptions)?report.runtimeExceptions.length:0;
  const failed=counts.FAIL+exceptionCount;
  return Object.freeze({schema:1,project:'farst-ai-pro',suite:'real-chromium-visual',
    result:failed?'FAIL':'PASS',checks:report.checks.length,
    passed:counts.PASS,failed,unverified:counts.UNVERIFIED,
    runtimeExceptions:exceptionCount,failureFingerprints:failedChecks.sort()});
}

function attribute(key,value){
  return {key,value:{stringValue:String(value)}};
}
export function buildOtlpPayload(summary,{traceId=randomBytes(16).toString('hex'),
    spanId=randomBytes(8).toString('hex'),now=Date.now(),commit='unknown'}={}){
  if(!/^[a-f0-9]{32}$/.test(traceId)||!/^[a-f0-9]{16}$/.test(spanId))
    throw Error('Invalid OTLP trace or span id');
  const end=(BigInt(now)*1000000n).toString();
  const start=(BigInt(now-1)*1000000n).toString();
  const tags=[
    ['tracely.agent.id','farst-visual-qa'],
    ['tracely.env','ci'],
    ['tracely.trace.name','farst.visual.acceptance'],
    ['farst.visual.outcome',summary.result],
    ['farst.visual.total',summary.checks],
    ['farst.visual.passed',summary.passed],
    ['farst.visual.failed',summary.failed],
    ['farst.visual.unverified',summary.unverified],
    ['farst.visual.failure_fingerprints',summary.failureFingerprints.join(',')],
    ['farst.commit',/^[a-f0-9]{7,40}$/.test(commit)?commit:'unknown']
  ];
  return {resourceSpans:[{resource:{attributes:[attribute('service.name','farst-visual-qa')]},
    scopeSpans:[{scope:{name:'farst.visual.acceptance',version:'2.0'},
      // OTLP protobuf-JSON maps bytes to BASE64, never hex (hex is silently decoded to wrong length).
      spans:[{traceId:Buffer.from(traceId,'hex').toString('base64'),
        spanId:Buffer.from(spanId,'hex').toString('base64'),
        name:'FarsT visual regression',
        startTimeUnixNano:start,endTimeUnixNano:end,
        attributes:tags.map(([k,v])=>attribute(k,v)),
        status:{code:summary.result==='PASS'?1:2,
          message:summary.result==='PASS'?'visual checks passed':'visual regression failed'}}]
    }]}]};
}

export function localTracelyEndpoint(base=API_DEFAULT){
  let url;
  try{url=new URL(base);}catch{throw Error('Invalid Tracely API URL');}
  if(url.protocol!=='http:'||!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||
     url.username||url.password||url.search||url.hash||url.pathname!=='/'||
     (url.port&&url.port!=='8000'))
    throw Error('Tracely upload is restricted to local HTTP API port 8000');
  return new URL('v1/traces',url).toString();
}

export async function uploadVisualSummary(summary,{api=API_DEFAULT,key,commit='unknown',
    fetcher=fetch,verify=false,pollIntervalMs=750,maxPolls=12}={}){
  const destination=localTracelyEndpoint(api);
  if(!key||key.length<5)throw Error('TRACELY_KEY is required for explicit upload');
  const payload=buildOtlpPayload(summary,{commit});
  const span=payload.resourceSpans[0].scopeSpans[0].spans[0];
  const traceId=Buffer.from(span.traceId,'base64').toString('hex');
  const response=await fetcher(destination,{
    method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+key},
    body:JSON.stringify(payload),signal:AbortSignal.timeout(8000)
  });
  if(!response.ok)throw Error('Tracely ingest rejected visual summary: HTTP '+response.status);
  if(!verify)return {accepted:true,status:response.status,verified:false};
  for(let n=0;n<maxPolls;n++){
    if(n)await new Promise(r=>setTimeout(r,pollIntervalMs));
    const read=await fetcher(new URL('api/traces/'+traceId,api+'/').toString(),
      {headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(8000)});
    if(read.ok){
      const data=await read.json();
      if(Array.isArray(data.spans)&&data.spans.length)
        return {accepted:true,status:response.status,verified:true,spans:data.spans.length};
    }
  }
  throw Error('Tracely accepted OTLP but the trace was not persisted; check worker/ClickHouse logs');
}

async function main(args){
  const param=(name,fallback)=>{const index=args.indexOf(name);return index>=0?args[index+1]:fallback;};
  const repo=resolve(fileURLToPath(new URL('..',import.meta.url)));
  const reportPath=resolve(repo,param('--report','output/browser-acceptance/browser-acceptance.json'));
  const out=resolve(repo,param('--out','output/browser-acceptance/tracely-visual-summary.json'));
  const report=JSON.parse(await readFile(reportPath,'utf8'));
  const summary=summarizeVisualReport(report);
  await mkdir(dirname(out),{recursive:true});
  await writeFile(out,JSON.stringify(summary,null,2)+'\n');
  if(args.includes('--upload')){
    const receipt=await uploadVisualSummary(summary,{
      api:process.env.TRACELY_API||API_DEFAULT,
      key:process.env.TRACELY_KEY,commit:process.env.GITHUB_SHA||'unknown',
      verify:args.includes('--verify')});
    console.log(JSON.stringify({result:summary.result,receipt}));
  }else{
    console.log(JSON.stringify({result:summary.result,summaryFile:out,upload:'disabled'}));
  }
  if(summary.result==='FAIL')process.exitCode=1;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  main(process.argv.slice(2)).catch(error=>{
    console.error('[TRACELY BRIDGE]',error.message);process.exitCode=1;
  });
}
