/* VECTOR DJ offline shell. Never cache imported music, API responses, or user data. */
const VERSION = 'vector-studio-shell-v85-batch-analysis-update-only';
const CACHEABLE_FILES = new Set([
  "adaptive-sync.js",
  "ai-stems-onnx.js",
  "app.js",
  "audio-decode.js",
  "audio-diagnostics.js",
  "audio-outputs.js",
  "audio-settings.css",
  "beatgrid.js",
  "crate-store.js",
  "crates-ui.js",
  "crates.css",
  "dsp.js",
  "effects.js",
  "engine.js",
  "fourdeck.css",
  "full-backup-ui.js",
  "full-backup.js",
  "global-fx-matrix.js",
  "global-fx-ui.js",
  "harmonic-key.js",
  "hot-loops.js",
  "icon-192.png",
  "icon-512.png",
  "index.html",
  "i18n-bg.js",
  "i18n.js",
  "i18n-ui.js",
  "key-analysis.js",
  "manifest.webmanifest",
  "manual-loops.js",
  "memory-cues.js",
  "midi-auto-detect.js",
  "midi-auto-ui.js",
  "midi-factory-profiles.js",
  "midi-connection.js",
  "midi-dialog.html",
  "midi-router.js",
  "midi-targets.js",
  "midi-ui.js",
  "midi.css",
  "mixer-layout.js",
  "mixer-routing.js",
  "orbit-pro.css",
  "studio-pro.css",
  "studio-pro-design.js",
  "orbit-pro.js",
  "performance.css",
  "pitch.js",
  "record-to-file.js",
  "rekordbox-fx.js",
  "rekordbox-fx-ui.js",
  "rekordbox-performance.css",
  "rekordbox-suggestions.css",
  "rekordbox-suggestions.js",
  "rekordbox-suggestions-ui.js",
  "rekordbox-portable-export.js",
  "rekordbox-edit.js",
  "rekordbox-local-modes.js",
  "rekordbox-local-modes-ui.js",
  "rekordbox-local-modes.css",
  "intelligent-cue.js",
  "intelligent-cue-ui.js",
  "rekordbox-library.js",
  "rekordbox-ui.js",
  "rekordbox-reference.css",
  "rekordbox-reference.js",
  "rekordbox-workspace.css",
  "rekordbox-workspace.js",
  "rekordbox-xml.js",
  "sampler-ui.js",
  "deck-stems-ui.js",
  "ai-stems-worker.js",
  "loop-rec.js",
  "cruise.js",
  "groove-circuit.js",
  "performance-extras.js",
  "library-extras.js",
  "library-tools.js",
  "deck-view.js",
  "deck-template.js",
  "mix-recorder-ui.js",
  "track-labels-ui.js",
  "waveform-draw.js",
  "loop-rec-worklet.js",
  "pattern-player.js",
  "pattern-player-ui.js",
  "pattern-player.css",
  "preview-deck.js",
  "preview-deck-ui.js",
  "preview-deck.css",
  "smart-playlists.js",
  "smart-playlists-ui.js",
  "smart-playlists.css",
  "remix-grid.js",
  "remix-grid-ui.js",
  "flux-reverse.js",
  "flux-reverse-ui.js",
  "mixer-models.js",
  "mixer-models-ui.js",
  "master-maximizer.js",
  "master-maximizer-ui.js",
  "traktor4-advanced.css",
  "traktor-cockpit.css",
  "traktor-cockpit.js",
  "serato-scratch-banks.js",
  "serato-scratch-banks-ui.js",
  "serato-cue-edits.js",
  "serato-cue-edits-ui.js",
  "serato-performance.css",
  "dvs-lab.js",
  "dvs-abs-codec.js",
  "dvs-abs-worker.js",
  "dvs-lab-ui.js",
  "dvs-worklet.js",
  "m3u-library.js",
  "m3u-library-ui.js",
  "serato-fx-reference.js",
  "serato-open-integration.css",
  "sampler.js",
  "session-recovery.js",
  "stem-stage-ui.js",
  "stem-stage.js",
  "stem-wav-export.js",
  "style.css",
  "sync-schedule.js",
  "traktor-buffer-worklet.js",
  "traktor-fx-catalog.js",
  "traktor-fx-ui.js",
  "traktor-fx-web.js",
  "vector.css",
  "vendor/soundtouch-2.1.1/orbit-pitch-processor.js",
  "vendor/soundtouch-2.1.1/soundtouch-processor.js",
  "web-app-shell.json",
  "web-device-check.js",
  "web-pwa.css",
  "web-pwa.js",
  "mobile.html",
  "mobile.css",
  "remote-mobile.js",
  "remote-desktop.js",
  "remote-peer.js",
  "remote-protocol.js",
  "traktor-mapping-packs.js",
  "traktor-mapping-ui.js",
  "controller-hardware.js",
  "controller-hardware-ui.js",
  "ni-hardware-acceptance.js",
  "rekordbox-mapping-packs.js",
  "rekordbox-mapping-ui.js",
  "rekordbox-seven.css",
  "rekordbox-seven.js",
  "traktor-reference.css",
  "traktor-reference.js",
  "traktor-video-reference.css",
  "traktor-video-reference.js",
  "estella-ui-kit.js",
  "estella-performance-hud.js",
  "estella-performance-hud.css"
]);
const scopeURL = new URL(self.registration.scope);
const manifestURL = new URL('web-app-shell.json', scopeURL);
let shellPromise;

function validateShell(value) {
  if(!value || value.version !== 1 || !Array.isArray(value.files) ||
      !value.files.length || value.files.length > 160) throw Error('Invalid offline manifest');
  const unique=new Set();
  for(const file of value.files){
    if(typeof file !== 'string'||file.length>180 ||
       !/^[a-z0-9][a-z0-9_./-]*$/i.test(file) ||
       file.split('/').some(part=>part===''||part==='.'||part==='..') ||
       unique.has(file))throw Error('Unsafe or duplicate offline asset');
    unique.add(file);
  }
  for(const key of ['index.html','app.js','web-pwa.js','web-app-shell.json','manifest.webmanifest'])
    if(!unique.has(key))throw Error('Missing offline entrypoint: '+key);
  if(unique.size !== CACHEABLE_FILES.size ||
     [...unique].some(file=>!CACHEABLE_FILES.has(file)))
    throw Error('Offline allowlist does not match the manifest');
  return [...unique];
}

async function getShell() {
  if(!shellPromise) shellPromise=(async()=>{
    const cache=await caches.open(VERSION);
    let result=await cache.match(manifestURL);
    if(!result) {
      result=await fetch(manifestURL,{cache:'no-store'});
      if(!result.ok)throw Error('Cannot load offline manifest');
      await cache.put(manifestURL,result.clone());
    }
    return validateShell(await result.json());
  })().catch(error=>{shellPromise=null;throw error;});
  return shellPromise;
}

self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const files=await getShell();
    const cache=await caches.open(VERSION);
    await cache.addAll(files.map(file=>new URL(file,scopeURL).href));
    // Do not skipWaiting: an active DJ set must not be disturbed by a new version.
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys()) {
      if(key.startsWith('vector-studio-shell-')&&key!==VERSION)
        await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==scopeURL.origin||
     !url.pathname.startsWith(scopeURL.pathname)||url.search) return;
  const relative=url.pathname.slice(scopeURL.pathname.length)||'index.html';
  if(!CACHEABLE_FILES.has(relative))return;
  event.respondWith((async()=>{
    const files=await getShell().catch(()=>[]);
    if(!files.includes(relative))return fetch(request);
    const cache=await caches.open(VERSION);
    const canonical=new URL(relative,scopeURL);
    try{
      const response=await fetch(request);
      if(response.ok&&response.type!=='opaque')await cache.put(canonical,response.clone());
      return response;
    }catch{
      return (await cache.match(canonical))||Response.error();
    }
  })());
});
