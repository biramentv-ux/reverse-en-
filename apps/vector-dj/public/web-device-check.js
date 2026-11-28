// On-device smoke test. No telemetry, private file upload, microphone
// permission or external network requests. Results are local JSON only.
export function devicePlatform(navigatorObject){
  const ua=String(navigatorObject?.userAgent||'');
  if(/iPhone|iPad|iPod/i.test(ua))return 'iOS/iPadOS';
  if(/Android/i.test(ua))return 'Android';
  if(/Windows/i.test(ua))return 'Windows';
  if(/Macintosh|Mac OS X/i.test(ua))return 'macOS';
  if(/Linux/i.test(ua))return 'Linux';
  return 'other';
}
export function deviceSummary(report){
  const entries=Object.values(report.checks||{});
  const passed=entries.filter(item=>item.status==='PASS').length;
  const failed=entries.filter(item=>item.status==='FAIL').length;
  const unavailable=entries.filter(item=>item.status==='UNAVAILABLE').length;
  return {passed,failed,unavailable,
    statement:'Browser API/self-test only. This does not certify external audio hardware, no-dropout performance, or real device interoperability.'};
}
async function checkStorage(win){
  if(!win.indexedDB)return {status:'UNAVAILABLE',detail:'IndexedDB API missing'};
  const name='vector-self-test-'+Date.now()+'-'+Math.random().toString(36).slice(2);
  return new Promise(resolve=>{
    let finished=false,db;
    const timeout=win.setTimeout(()=>done('FAIL','IndexedDB timed out'),5000);
    function done(status,detail){
      if(finished)return;finished=true;win.clearTimeout(timeout);
      try{db?.close();win.indexedDB.deleteDatabase(name);}catch{}
      resolve({status,detail});
    }
    try{
      const request=win.indexedDB.open(name,1);
      request.onupgradeneeded=()=>request.result.createObjectStore('kv');
      request.onerror=()=>done('FAIL','Database creation failed');
      request.onblocked=()=>done('FAIL','Database blocked');
      request.onsuccess=()=>{
        db=request.result;
        const tx=db.transaction('kv','readwrite'),store=tx.objectStore('kv');
        store.put('verified','probe');
        const read=store.get('probe');
        let correct=false;
        read.onsuccess=()=>{correct=read.result==='verified';};
        tx.oncomplete=()=>done(correct?'PASS':'FAIL',
          correct?'IndexedDB write and read succeeded':'IndexedDB data mismatch');
        tx.onerror=()=>done('FAIL','IndexedDB transaction failed');
        tx.onabort=()=>done('FAIL','IndexedDB transaction aborted');
      };
    }catch(error){done('FAIL',String(error.message||error));}
  });
}
async function checkAudio(win){
  const Offline=win.OfflineAudioContext||win.webkitOfflineAudioContext;
  if(typeof Offline!=='function')return {status:'UNAVAILABLE',detail:'OfflineAudioContext API missing'};
  try{
    const ctx=new Offline(1,4800,48000);
    const osc=ctx.createOscillator();
    osc.frequency.value=440;
    osc.connect(ctx.destination);osc.start(0);osc.stop(.1);
    const result=await ctx.startRendering();
    const samples=result.getChannelData(0);
    let energy=0;
    for(let i=0;i<samples.length;i++)energy+=samples[i]*samples[i];
    const rms=Math.sqrt(energy/samples.length);
    return {status:Number.isFinite(rms)&&rms>.05?'PASS':'FAIL',
      detail:'Offline 100 ms oscillator RMS '+rms.toFixed(4),sampleRate:result.sampleRate};
  }catch(error){return {status:'FAIL',detail:'Offline render: '+String(error.message||error)};}
}
async function checkOffline(win){
  if(!win.navigator?.serviceWorker||!win.caches)return {status:'UNAVAILABLE',detail:'ServiceWorker/CacheStorage missing'};
  try{
    const reg=await win.navigator.serviceWorker.getRegistration('./');
    const app=new URL('./app.js',win.location.href);
    const cached=await win.caches.match(app.href);
    return {status:reg?.active&&cached?'PASS':'FAIL',
      detail:'Registered: '+!!reg?.active+', app shell cached: '+!!cached};
  }catch(error){return {status:'FAIL',detail:String(error.message||error)};}
}
export async function runDeviceSelfTest(win){
  const nav=win.navigator;
  const report={schema:1,checkedAt:new Date().toISOString(),platform:devicePlatform(nav),
    secureContext:!!win.isSecureContext,checks:{}};
  report.checks.localDatabase=await checkStorage(win);
  report.checks.offlineAudio=await checkAudio(win);
  report.checks.offlineShell=await checkOffline(win);
  report.checks.touch={
    status:nav?.maxTouchPoints>0||'ontouchstart' in win?'PASS':'UNAVAILABLE',
    detail:'Touch input is '+(nav?.maxTouchPoints>0||'ontouchstart' in win?'present':'not detected')
  };
  report.checks.webMidi={status:typeof nav?.requestMIDIAccess==='function'?'PASS':'UNAVAILABLE',
    detail:'API presence only; no external controller was tested'};
  report.checks.recorder={status:typeof win.MediaRecorder==='function'?'PASS':'UNAVAILABLE',
    detail:'API presence only; no long recording was performed'};
  report.summary=deviceSummary(report);
  return report;
}
export function mountDeviceCheck(win=window,doc=document){
  const button=doc.querySelector('#run-web-device-check'),
    output=doc.querySelector('#web-device-status');
  if(!button||!output)return;
  button.onclick=async()=>{
    button.disabled=true;output.textContent='Running local device checks…';
    try{
      const result=await runDeviceSelfTest(win);
      output.textContent=result.platform+': '+result.summary.passed+' passed, '+
        result.summary.failed+' failed, '+result.summary.unavailable+
        ' unavailable. Full report saved locally.';
      const blob=new Blob([JSON.stringify(result,null,2)],{type:'application/json'});
      const url=URL.createObjectURL(blob),a=doc.createElement('a');
      a.href=url;a.download='vector-web-device-check.json';
      doc.body.append(a);a.click();a.remove();
      win.setTimeout(()=>URL.revokeObjectURL(url),30000);
    }catch(error){output.textContent='Device check failed: '+String(error.message||error);}
    finally{button.disabled=false;}
  };
}
if(typeof window!=='undefined'&&typeof document!=='undefined')
  mountDeviceCheck(window,document);
