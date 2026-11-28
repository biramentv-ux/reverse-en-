export function browserCapabilities(win,nav) {
  return {
    webAudio: typeof win.AudioContext === 'function',
    fileImport: typeof win.File === 'function' && !!win.Blob,
    recording: typeof win.MediaRecorder === 'function',
    localDatabase: !!win.indexedDB,
    midi: typeof nav.requestMIDIAccess === 'function',
    audioOutputSelection: typeof win.HTMLMediaElement?.prototype?.setSinkId === 'function',
    offline: 'serviceWorker' in nav && (win.location.protocol==='https:' ||
      ['localhost','127.0.0.1'].includes(win.location.hostname)),
    persistentStorage: typeof nav.storage?.persist === 'function'
  };
}
export function browserCapabilityMessage(c) {
  const labels={webAudio:'Web Audio',fileImport:'local audio files',
    recording:'recording',localDatabase:'IndexedDB library',midi:'Web MIDI',
    audioOutputSelection:'independent output selection',offline:'offline install',
    persistentStorage:'persistent browser storage'};
  const available=Object.keys(labels).filter(key=>c[key]).map(key=>labels[key]);
  const missing=Object.keys(labels).filter(key=>!c[key]).map(key=>labels[key]);
  return 'Browser API presence only (not real hardware/codec validation). '+
    'Available: '+(available.join(', ')||'none')+'. '+
    'Unavailable: '+(missing.join(', ')||'none')+'.';
}

// Optional browser capabilities. Never requests persistence or installation
// without a user gesture; PWA failures must not stop the DJ audio engine.
export function describeStorage(estimate={},persisted=false){
  const used=Number(estimate.usage),quota=Number(estimate.quota);
  const label=n=>Number.isFinite(n)&&n>=0?(n/1024/1024).toFixed(1)+' MiB':'unknown';
  return 'Browser data: '+label(used)+' / '+label(quota)+
    '. Persistent storage: '+(persisted?'granted':'not confirmed')+
    '. Keep a separate backup of your music and metadata.';
}
export async function storageSummary(storage){
  if(!storage?.estimate)return 'Browser storage estimate unavailable. Keep an external backup.';
  try{
    const [estimate,persisted]=await Promise.all([
      storage.estimate(),storage.persisted?.().catch(()=>false)??false
    ]);
    return describeStorage(estimate,persisted);
  }catch{return 'Browser storage report unavailable. Keep an external backup.';}
}
export function enableWebAppUI(win=window,doc=document){
  const status=doc.querySelector('#web-app-status');
  const storageInfo=doc.querySelector('#web-storage-status');
  const install=doc.querySelector('#install-web-app');
  const keep=doc.querySelector('#persist-web-storage');
  const capabilitiesButton=doc.querySelector('#check-web-capabilities');
  if(!status||!storageInfo||!install||!keep)return;
  const navigator=win.navigator;
  const storage=navigator.storage;
  let deferredInstall=null;
  const refresh=async()=>{storageInfo.textContent=await storageSummary(storage);};
  const secure=win.location.protocol==='https:'||['localhost','127.0.0.1'].includes(win.location.hostname);
  if('serviceWorker' in navigator && secure) {
    navigator.serviceWorker.register('./service-worker.js',{scope:'./'})
      .then(reg=>{
        status.textContent='Web app registered. Offline DJ interface becomes available after the app shell finishes caching.';
        if(reg.waiting)status.textContent='A web update is ready. Finish your set and reload to activate it.';
        reg.addEventListener?.('updatefound',()=>{
          status.textContent='Downloading a web-app update. Keep playing; it will activate after the current session.';
        });
      })
      .catch(()=>{status.textContent='Offline setup failed. Online playback is still available.';});
  } else {
    status.textContent='This browser or insecure origin cannot install offline support; use HTTPS or localhost.';
  }
  win.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();deferredInstall=event;install.hidden=false;
  });
  win.addEventListener('appinstalled',()=>{
    deferredInstall=null;install.hidden=true;
    status.textContent='App installed. Your music still belongs to this browser profile.';
  });
  install.addEventListener('click',async()=>{
    if(!deferredInstall)return;
    const prompt=deferredInstall;deferredInstall=null;install.hidden=true;
    try{await prompt.prompt();await prompt.userChoice;}catch{
      status.textContent='Installation prompt could not be completed. You can use the browser install menu.';
    }
  });
  capabilitiesButton?.addEventListener('click',()=>{
    status.textContent=browserCapabilityMessage(browserCapabilities(win,navigator));
  });
  keep.addEventListener('click',async()=>{
    if(!storage?.persist){
      storageInfo.textContent='Persistent browser storage is not available here. Back up your library.';
      return;
    }
    keep.disabled=true;
    try{
      const granted=await storage.persist();
      await refresh();
      if(!granted)storageInfo.textContent+=' The browser did not grant the request.';
    }catch{storageInfo.textContent='The storage request failed. Back up your library.';}
    finally{keep.disabled=false;}
  });
  refresh();
}
if(typeof window!=='undefined'&&typeof document!=='undefined')enableWebAppUI(window,document);
