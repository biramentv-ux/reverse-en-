import {renderMemory,adjacentMemoryMark,recallMemory,memoryToHotCues} from './memory-cues.js';
import {mountManualLoop} from './manual-loops.js';
import {mountRekordbox} from './rekordbox-ui.js';
import { AudioEngine } from './engine.js';
import { waveformBufferAsync, analyzeBpmAsync, synthesize } from './dsp.js';
import { beatPhase, quantizeTrackPosition, trackGrid, gridBeatInBar, beatLoopForTrack, beatJumpPosition, beatJumpLoop, waveformGridLines, waveformGridWindow, sourceGridSettings, tempoMarkers, addFlexMarker, updateFlexMarker, detectTempoMarkers,nextBeat,estimateVocals,estimatePhrases} from './beatgrid.js';
import {mountSampler} from './sampler-ui.js';
import {HistoryLog,PrepareList,captureRegion,MergeFx} from './performance-extras.js';
import {mountPatternPlayer} from './pattern-player-ui.js';
import {mountPreviewDeck} from './preview-deck-ui.js';
import {mountSmartPlaylists} from './smart-playlists-ui.js';
import {mountRemixGrid} from './remix-grid-ui.js';
import {mountScratchBanks} from './serato-scratch-banks-ui.js';
import {CueEditStore} from './serato-cue-edits.js';
import {mountCueEdits} from './serato-cue-edits-ui.js';
import {mountFluxReverse} from './flux-reverse-ui.js';
import {mountMixerModels} from './mixer-models-ui.js';
import {mountMasterMaximizer} from './master-maximizer-ui.js';
import {mountMidi} from './midi-ui.js';
import {DECK_IDS} from './mixer-routing.js';
import {renderMixerLayout} from './mixer-layout.js';
import {mountCrates} from './crates-ui.js';
import {parseMusicalKey,isKeyMatch,transposeKey,keySyncShift,toggleMatch} from './harmonic-key.js';
import {estimateMusicalKey} from './key-analysis.js';
import {mountAudioOutputs} from './audio-outputs.js';
import {mountDvsLab} from './dvs-lab-ui.js';
import {mountM3ULibrary} from './m3u-library-ui.js';
import {mountSeratoFxReference} from './serato-fx-reference.js';
import {migrateLegacyHotLoops,recallHotCue as playHotCue} from './hot-loops.js';
import {decodeAudio} from './audio-decode.js';
import {SessionRecovery,captureSession} from './session-recovery.js';
import {mountFullBackup} from './full-backup-ui.js';
import {mountStemStage} from './stem-stage-ui.js';
import {mountDeckStems} from './deck-stems-ui.js';
import {midiTargets} from './midi-targets.js';
import {recordMasterLoop} from './loop-rec.js';
import {Cruise} from './cruise.js';
import {decodeAudio as decodeStemAudio} from './audio-decode.js';
import {StreamingRecorderSink} from './record-to-file.js';
import {AdaptiveSyncSupervisor} from './adaptive-sync.js';
import {mountTraktorFxPanel} from './traktor-fx-ui.js';
import {mountRekordboxFxPanel} from './rekordbox-fx-ui.js';
import {mountCueAssistant} from './intelligent-cue-ui.js';
import {mountRekordboxMetadataEditor} from './rekordbox-library.js';
import {matchMissing,isMissing,coverFromAudio,thumbnail,mountHotCueBanks,ART_PATTERN,writeId3,editedId3Fields} from './library-extras.js';
import {mountRekordboxSuggestions} from './rekordbox-suggestions-ui.js';
import {mountRekordboxLocalModes} from './rekordbox-local-modes-ui.js';
import {mountGlobalFxUnits} from './global-fx-ui.js';

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const engine = new AudioEngine();
engine.onError=error=>fail(error);
engine.onTempoFollowStopped=(link,changed)=>{const follower=DECK_IDS[engine.decks.indexOf(link.follower)].toUpperCase(),source=DECK_IDS[engine.decks.indexOf(changed)].toUpperCase();notify(`Deck ${follower} tempo follow stopped: deck ${source} transport changed.`);};
const decks = DECK_IDS.map(id=>({id,track:null,loading:false,taps:[],loops:0}));
renderMixerLayout(document,DECK_IDS);
mountGlobalFxUnits({document,engine,notify,onError:fail});
$('#sync-master').addEventListener('change',()=>{if(engine.stopTempoFollow())notify('Tempo follow stopped after changing the sync leader.');renderLibrary();});
$('#sync-all').onclick=action(async()=>{
  const leaderIndex=decks.findIndex(d=>d.id===$('#sync-master').value);
  const leader=decks[leaderIndex];
  if(!leader?.track?.bpm||leader.loading)
    throw new Error('Load the sync leader track and set its BPM first.');
  const followers=decks.flatMap((deck,index)=>
    index!==leaderIndex&&deck.track?.bpm&&!deck.loading?[{index,grid:deck.track}]:[]);
  if(!followers.length)throw new Error('Load at least one other deck before SYNC ALL.');
  await engine.init();
  const result=engine.syncBatch(followers,leader.track,leaderIndex);
  let following=0,limited=0;
  for(const plan of result.plans){
    const entry=decks[plan.index],root=entry.root;
    const percent=Number(((plan.rate-1)*100).toFixed(2));
    $('.tempo',root).value=String(percent);
    $('.tempo-reset',root).textContent=`${percent>=0?'+':''}${percent.toFixed(2)}%`;
    try{
      engine.startTempoFollow(plan.index,entry.track,leader.track,leaderIndex);
      following++;
    }catch{limited++;}
    notePlayed(entry.track.id);
  }
  if(view==='history')renderLibrary();
  notify(result.plans.length+' deck(s) aligned on one audio clock. '+following+
    ' following supported tempo markers; '+limited+
    ' aligned only (keylock/loops or unsupported grid). Re-align after transport changes.');
});
const autoSyncStatus=$('#auto-sync-status'),autoSyncButton=$('#auto-sync');
const autoSync=new AdaptiveSyncSupervisor({
  engine,getTracks:()=>decks,
  getLeaderIndex:()=>decks.findIndex(d=>d.id===$('#sync-master').value),
  onUpdate:event=>{
    autoSyncStatus.textContent=event.error?
      'Adaptive sync paused a correction: '+event.error:
      'AUTO SYNC: '+event.corrected+' follower(s) realigned; max phase drift '+
      event.maximumDetectedPhaseMs.toFixed(1)+' ms. Not gapless or hardware-certified.';
  }
});
autoSyncButton.onclick=action(async()=>{
  if(autoSync.enabled){
    autoSync.stop();autoSyncButton.textContent='AUTO SYNC OFF';
    autoSyncButton.setAttribute('aria-pressed','false');
    autoSyncStatus.textContent='Adaptive sync off.';return;
  }
  const leaderIndex=decks.findIndex(d=>d.id===$('#sync-master').value);
  if(!engine.decks[leaderIndex]?.playing)
    throw new Error('Play the chosen sync leader before starting adaptive sync.');
  autoSync.start();autoSyncButton.textContent='AUTO SYNC ON';
  autoSyncButton.setAttribute('aria-pressed','true');
  autoSyncStatus.textContent='Monitoring beat phase every 250 ms. Corrections may seek or reschedule a deck.';
});
window.setInterval(()=>{try{autoSync.tick();}catch(error){autoSyncStatus.textContent=error.message;}},250);
window.addEventListener('pagehide',()=>autoSync.stop());
let tracks = [], view = 'all', sort = 'default', history = new Set(), db = null, harmonicFilter = false, historyDate = '';
const localStore=(()=>{try{return localStorage;}catch{return null;}})();
const playLog=new HistoryLog(localStore),prepare=new PrepareList(localStore);
function notePlayed(id){history.add(id);const track=tracks.find(t=>t.id===id);if(track)playLog.add(track);}
let samplerUI=null,patternUI=null,previewUI=null,smartUI=null,suggestionsUI=null,remixUI=null,scratchBanksUI=null,m3uUI=null,dvsLabUI=null,mixerModelsUI=null,masterMaxUI=null,crateUI=null,rekordboxUI=null,rbxMetadataUI=null,cueBankUI=null;
let fluxUI=[],flipUI=[];
let recorder = null, recordingStarting = false, recordStarted = 0, recordingUrl = null, toastTimer, recordLimitTimer, importing = false;
let pendingFileSink=null,activeFileWriter=null,recordingFilePicking=false;
const demos = [
  { id: 'demo-1', title: 'After the last train', artist: 'VECTOR Originals · Deep house', bpm: 120, seed: 1, duration: 32 },
  { id: 'demo-2', title: 'Blue hour radio', artist: 'VECTOR Originals · Night drive', bpm: 124, seed: 2, duration: 64 * 60 / 124 },
  { id: 'demo-3', title: 'Concrete & sunlight', artist: 'VECTOR Originals · Warehouse', bpm: 128, seed: 3, duration: 30 }
];
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const musicalKey=track=>typeof track.musicalKey==='string'?track.musicalKey:String(track.rekordbox?.attributes?.Tonality||'');
const time = seconds => { const n = Math.max(0, Math.floor(seconds || 0)); return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`; };
function notify(message) { $('#toast').textContent = message; $('#toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 4500); }
function fail(error) { console.error(error); notify(error.message || 'Something went wrong. Please try again.'); }
function action(fn) { return (...args) => Promise.resolve().then(() => fn(...args)).catch(fail); }

async function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('vector-dj', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('tracks', { keyPath: 'id' });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
    request.onblocked = () => reject(new Error('Local library is locked by another tab.'));
  });
}
function dbTask(mode, execute) {
  return new Promise((resolve, reject) => {
    if (!db) { reject(new Error('Local storage unavailable')); return; }
    const tx = db.transaction('tracks', mode), store = tx.objectStore('tracks');
    const request = execute(store);
    tx.oncomplete = () => resolve(request.result); tx.onerror = event => reject(event.target?.error || tx.error || new Error('Library transaction failed.')); tx.onabort = () => reject(tx.error || new Error('Library transaction was aborted.'));
  });
}
function metadata(track) { return { id: track.id, title: track.title, artist: track.artist, bpm: track.bpm, duration: track.duration, seed: track.seed, favorite: !!track.favorite, cues: [...track.cues], hotLoops:track.hotLoops||Array(16).fill(null), managedHotLoops:track.managedHotLoops||Array(8).fill(false), gridAnchor:track.gridAnchor || 0, gridBeat:track.gridBeat||1, gridOverride:!!track.gridOverride, flexGrid:track.flexGrid||null, quantize:!!track.quantize, gridLock:!!track.gridLock, censor:track.censor||[], peaks: track.peaks || null, waveformVersion:track.waveformVersion||1, musicalKey:track.musicalKey, loadCue:track.loadCue??null, fadeIn:track.fadeIn??null, tags:track.tags||[], color:track.color||'', matches:track.matches||[], cueColors:track.cueColors||[], mixPoint:track.mixPoint??null, vocals:track.vocals||null, activeLoop:track.activeLoop||null, fadeOut:track.fadeOut??null, estimated: !!track.estimated, blob: track.blob || null, location:track.location||null, rekordbox:track.rekordbox||null,album:track.album||'',genre:track.genre||'',label:track.label||'',year:track.year??null,rating:track.rating??null,comments:track.comments||'',art:track.art||'',...(Array.isArray(track.id3EditedFields)?{id3EditedFields:[...track.id3EditedFields]}:{}) }; }
const recordVersions=new Map(),writeQueues=new Map();
function writeTrack(track,record=metadata(track)) {
  const id=track.id,previous=writeQueues.get(id)||Promise.resolve();
  const task=previous.catch(()=>{}).then(()=>new Promise((resolve,reject)=>{
    if(!db){reject(new Error('Local storage unavailable'));return;}
    const tx=db.transaction('tracks','readwrite'),store=tx.objectStore('tracks'),read=store.get(id);let conflict=false,version;
    read.onsuccess=()=>{
      const current=read.result,known=recordVersions.has(id),expected=recordVersions.get(id);
      if((!!current)!==known||(current&&(current.revision??null)!==expected)){conflict=true;tx.abort();return;}
      version=crypto.randomUUID();store.put({...record,revision:version});
    };
    tx.oncomplete=()=>{recordVersions.set(id,version);resolve();};
    tx.onerror=event=>reject(event.target?.error||tx.error||new Error('Library write failed.'));
    tx.onabort=()=>reject(conflict?new Error('Track changed in another session. Reload before saving.'):tx.error||new Error('Library write aborted.'));
  }));
  writeQueues.set(id,task);task.finally(()=>{if(writeQueues.get(id)===task)writeQueues.delete(id);}).catch(()=>{});return task;
}
async function persist(track) {
  if (!db) { notify('Browser storage is unavailable. Changes remain in this session only.'); return false; }
  try { await writeTrack(track); return true; }
  catch(error) { notify(error.message.includes('another session')?`${error.message} Changes remain in this session only.`:'Browser storage is full or unavailable. Changes remain in this session only.'); return false; }
}
function renderDecks() {
  decks.forEach((d, index) => {
    const letter = d.id.toUpperCase(), root = $('#deck-' + d.id);
    root.innerHTML = `<div class="deck-label"><strong>${letter}<small>DECK ${index + 1}</small></strong><div class="deck-monitor"><button class="pfl" aria-label="Deck ${letter} headphone preview" aria-pressed="false" disabled>PFL</button><span class="deck-state">NO TRACK</span></div></div>
      <div class="track-header"><div><h2 class="deck-title">Room for your next track</h2><p class="track-meta">Load from your collection below</p></div><span class="track-number">${String(index + 1).padStart(2, '0')}</span></div>
      <div class="deck-display"><canvas class="waveform" role="img" aria-label="Deck ${letter} waveform; use position slider to seek"></canvas><div class="waveform-empty">YOUR NEXT TRACK STARTS HERE</div><div class="time-row"><div><span class="elapsed">00:00</span><span class="remaining"> / 00:00</span></div><div class="bpm-box"><span class="bpm-estimate"></span><input class="bpm-input" aria-label="Deck ${letter} original BPM" title="Original BPM; editable. Imported values are estimates." type="number" min="40" max="300" step="0.1" placeholder="—" disabled><label>BPM</label></div></div></div>
      <canvas class="detail-wave" role="img" aria-label="Deck ${letter} detailed waveform around playback position; click to seek"></canvas>
      <input class="seek" type="range" min="0" max="100" step="0.01" value="0" aria-label="Deck ${letter} position" disabled>
      <div class="transport"><button class="play" aria-label="Play deck ${letter}" disabled>▶</button><button class="cue-button" aria-label="Deck ${letter} cue" title="Pause and set cue; during playback return to cue; hold at cue to preview" disabled>CUE</button><button class="tap" aria-label="Tap deck ${letter} BPM" disabled>TAP</button><button class="sync" aria-label="Align deck ${letter} beats to selected sync leader" title="Matches tempo and starts or aligns this deck to the selected SYNC LEADER. One-shot alignment." disabled>BEAT SYNC</button><button class="tempo-follow" aria-label="Follow selected leader tempo on deck ${letter}" aria-pressed="false" title="After Beat Sync, follow compatible tempo markers until either deck is changed." disabled>FOLLOW</button></div>
      <div class="tempo-row"><label for="tempo-${d.id}">TEMPO</label><input id="tempo-${d.id}" class="tempo" aria-label="Deck ${letter} tempo" type="range" min="-16" max="16" step="0.01" value="0" disabled><button class="tempo-reset" aria-label="Reset deck ${letter} tempo" disabled>+0.00%</button><button class="key-lock" aria-label="Deck ${letter} key lock" aria-pressed="false" title="Preserve pitch when changing tempo. Pause before switching. Adds about 90 ms startup preparation." disabled>KEY</button></div>
      <div class="nudge-row"><span>HOLD TO NUDGE</span><button class="nudge-back" aria-label="Hold to slow deck ${letter} temporarily" disabled>−</button><button class="nudge-forward" aria-label="Hold to speed deck ${letter} temporarily" disabled>＋</button></div>
      <label class="musical-key-row">MUSICAL KEY <input class="musical-key" aria-label="Deck ${letter} musical key" title="Manually entered or imported musical key; this is separate from pitch lock." maxlength="32" placeholder="e.g. Am or 8A" disabled><button class="key-analyze" type="button" title="Experimental estimate; frequently incorrect in preliminary real-music testing. Verify independently before applying." disabled>ANALYZE</button><small class="key-warning">EXPERIMENTAL · OFTEN WRONG</small><output class="key-suggestion" aria-live="polite"></output><button class="key-apply" type="button" hidden disabled>APPLY</button></label>
      <div class="grid-controls"><button class="grid-set" aria-label="Set deck ${letter} first beat here" disabled>SET BEAT 1</button><button class="grid-left" aria-label="Move deck ${letter} grid 10 milliseconds earlier" disabled>−</button><output class="grid-anchor" aria-label="Deck ${letter} grid anchor">0.000s</output><button class="grid-right" aria-label="Move deck ${letter} grid 10 milliseconds later" disabled>＋</button><button class="quantize" aria-label="Deck ${letter} quantize cue placement" aria-pressed="false" disabled>Q</button><output class="beat-readout" aria-label="Deck ${letter} beat phase">—</output></div>
      <div class="pad-heading"><span>HOT CUES</span><label>MODE <select class="hot-cue-mode" aria-label="Deck ${letter} hot cue mode" disabled><option value="trigger">TRIGGER</option><option value="gate">GATE WHEN PAUSED</option></select></label><button class="smart-cue" aria-label="Deck ${letter} smart cue" aria-pressed="false" title="Set the deck cue to each recalled hot cue" disabled>SMART CUE</button><span>CLICK TO SET · ⇧ CLEAR</span></div><div class="pads">${Array.from({length:16},(_,i)=>`<button class="pad" data-cue="${i}" aria-label="Deck ${letter} cue ${i+1}: empty" disabled><span>${String(i+1).padStart(2,'0')}</span><small>＋</small></button>`).join('')}</div>
      <div class="jump-row"><span>BEAT JUMP</span>${[-16,-4,4,16].map(n=>`<button class="beat-jump" data-jump-beats="${n}" aria-label="Deck ${letter} jump ${n<0?'back':'forward'} ${Math.abs(n)} beats" disabled>${n>0?'+':''}${n}</button>`).join('')}</div>
      <div class="loop-row"><span>↻ LOOP</span>${[[.125,'⅛'],[.25,'¼'],[.5,'½'],[1,'1'],[2,'2'],[4,'4'],[8,'8'],[16,'16'],[32,'32'],[64,'64']].map(([n,label])=>`<button class="loop-button" data-beats="${n}" aria-label="Deck ${letter} loop ${n} beats" aria-pressed="false" disabled>${label}</button>`).join('')}<button class="loop-button loop-off" aria-label="Disable deck ${letter} loop" disabled>OFF</button></div>
      <details class="memory-panel"><summary>MEMORY CUES / LOOPS</summary><div class="memory-points">Load a track to recall imported memory points.</div></details><div class="fx-rack"><div class="fx-heading"><span>CHANNEL FX</span><button class="fx-clear" aria-label="Clear deck ${letter} effects" disabled>RESET FX</button></div><div class="fx-row"><label>ECHO</label><input class="fx-echo" type="range" aria-label="Deck ${letter} echo amount" min="0" max="1" step="0.01" value="0" disabled><select class="fx-division" aria-label="Deck ${letter} echo beats" disabled><option value="0.25">¼ beat</option><option value="0.5" selected>½ beat</option><option value="1">1 beat</option><option value="2">2 beats</option></select><output class="fx-time">250ms</output></div><div class="fx-row"><label>ROOM</label><input class="fx-room" type="range" aria-label="Deck ${letter} room amount" min="0" max="1" step="0.01" value="0" disabled><output class="fx-room-value">0%</output></div></div>`;
    d.root = root;
    const memoryNav=document.createElement('div');memoryNav.className='memory-navigation';
    for(const [direction,label,name] of [[-1,'◀ MEMORY','memory-prev'],[1,'MEMORY ▶','memory-next']]){
      const button=document.createElement('button');button.type='button';button.className=name;button.textContent=label;button.setAttribute('aria-label',`Deck ${letter} ${direction<0?'previous':'next'} memory point`);button.disabled=true;
      button.onclick=()=>{try{const deck=engine.decks[index],mark=adjacentMemoryMark(d.track,deck.position(),direction);if(!mark){notify(`No ${direction<0?'previous':'next'} memory point.`);return;}recallMemory(deck,mark);d.loops=0;notify('Memory point recalled. Press Play to start.');}catch(error){fail(error);}};memoryNav.append(button);
    }
    root.querySelector('.memory-panel').before(memoryNav);
    const restoreGrid=document.createElement('button');restoreGrid.type='button';restoreGrid.className='grid-restore';restoreGrid.textContent='RESTORE XML GRID';restoreGrid.title='Restore the original supported grid from the imported XML';restoreGrid.disabled=true;$('.grid-controls',root).append(restoreGrid);
    for(const [name,label,title] of [['grid-marker','+ MARKER','Start a new tempo segment at the playhead (first beat of a bar)'],['grid-auto','AUTO GRID','Detect tempo changes and place markers'],['grid-flex-clear','✕ FLEX','Remove all manual tempo markers']]){const button=document.createElement('button');button.type='button';button.className=name;button.textContent=label;button.title=title;button.setAttribute('aria-label',`Deck ${letter} ${title}`);button.disabled=true;$('.grid-controls',root).append(button);}
    restoreGrid.onclick=action(async()=>{const settings=sourceGridSettings(d.track);Object.assign(d.track,settings,{flexGrid:null});disableLoopsForTrack(d.track);refreshGrid(d.track);refreshTrackBpm(d.track);renderLibrary();if(await persist(d.track))notify('Original XML beatgrid restored.');});
    function transferHeldSource(previous){const deck=engine.decks[index];if(!previous||!deck.playing||!deck.source)return;for(const hold of [d.cueHold,d.hotCueGate])if(hold?.track===d.track&&hold.source===previous)hold.source=deck.source;}
    d.manualLoop=mountManualLoop(root.querySelector('.loop-row'),{getDeck:()=>engine.decks[index],getTrack:()=>d.track,onChange:previous=>{transferHeldSource(previous);d.loops=0;},onError:fail});
    $('.play', root).onclick = action(() => toggle(index));
    $('.pfl', root).onclick = () => {
      const deck = engine.decks[index]; deck.setCue(!deck.cueEnabled);
      $('.pfl', root).classList.toggle('active', deck.cueEnabled);
      $('.pfl', root).setAttribute('aria-pressed', String(deck.cueEnabled));
      if (deck.cueEnabled && engine.outputMode === 'stereo') notify('PFL selected. Choose split cable in Audio settings to hear the headphone preview.');
    };
    const cueButton=$('.cue-button',root);let suppressCueClick=false;
    function cuePress(token){const deck=engine.decks[index];if(!d.track||d.loading)return;if(d.cueHold)cueRelease();const point=d.cuePoint??0;if(deck.playing){deck.pause();deck.seek(point);if(!deck.loop)d.loops=0;return;}if(Math.abs(deck.position()-point)>.01){const next=d.track.quantize?quantizeTrackPosition(d.track,deck.position(),deck.buffer.duration):deck.position();if(next>=deck.buffer.duration-.001){notify('Choose a cue point before the end of the track.');return;}d.cuePoint=next;deck.seek(d.cuePoint);if(!deck.loop)d.loops=0;return;}if(point>=deck.buffer.duration-.001)return;deck.seek(point);deck.play();d.cueHold={token,source:deck.source,track:d.track,point};}
    function cueRelease(token){const hold=d.cueHold;if(!hold||(token!==undefined&&token!==hold.token))return;d.cueHold=null;const deck=engine.decks[index];if(d.track===hold.track&&((deck.playing&&deck.source===hold.source)||(!deck.playing&&deck.endedSource===hold.source))){deck.pause();deck.seek(hold.point);if(!deck.loop)d.loops=0;}}
    d.releaseCue=cueRelease;
    cueButton.onclick=()=>{if(suppressCueClick){suppressCueClick=false;return;}cuePress('click');cueRelease('click');};
    cueButton.onpointerdown=e=>{if(e.button!==0)return;suppressCueClick=true;cuePress(`pointer:${e.pointerId}`);cueButton.setPointerCapture?.(e.pointerId);};
    cueButton.onpointerup=e=>cueRelease(`pointer:${e.pointerId}`);cueButton.onpointercancel=e=>{cueRelease(`pointer:${e.pointerId}`);suppressCueClick=false;};cueButton.onlostpointercapture=e=>cueRelease(`pointer:${e.pointerId}`);
    cueButton.onkeydown=e=>{if(e.key!==' '&&e.key!=='Enter')return;e.preventDefault();e.stopPropagation();if(!e.repeat)cuePress('keyboard');};cueButton.onkeyup=e=>{if(e.key!==' '&&e.key!=='Enter')return;e.preventDefault();e.stopPropagation();cueRelease('keyboard');};cueButton.onblur=()=>cueRelease('keyboard');
    cueButton.addEventListener('cue-start',e=>cuePress(`midi:${e.detail}`));cueButton.addEventListener('cue-end',e=>cueRelease(`midi:${e.detail}`));
    $('.tempo', root).oninput = e => setTempo(index, Number(e.target.value));
    $('.tempo-reset', root).onclick = () => setTempo(index, 0);
    for(const [selector,direction] of [['.nudge-back',-1],['.nudge-forward',1]]){const button=$(selector,root),start=source=>{const deck=engine.decks[index];if(!deck?.beginNudge(direction,source))return;button.classList.add('active');button.setAttribute('aria-pressed','true');},end=source=>{if(!engine.decks[index]?.endNudge(source))return;button.classList.remove('active');button.setAttribute('aria-pressed','false');};button.setAttribute('aria-pressed','false');
      button.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();button.setPointerCapture?.(e.pointerId);start(`pointer:${e.pointerId}`);};for(const event of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(event,e=>end(`pointer:${e.pointerId}`));
      button.onkeydown=e=>{if(e.key!==' '&&e.key!=='Enter')return;e.preventDefault();e.stopPropagation();if(!e.repeat)start('keyboard');};button.onkeyup=e=>{if(e.key!==' '&&e.key!=='Enter')return;e.preventDefault();e.stopPropagation();end('keyboard');};button.onblur=()=>end('keyboard');button.addEventListener('nudge-start',e=>start(`midi:${e.detail}`));button.addEventListener('nudge-end',e=>end(`midi:${e.detail}`));
    }

    $('.key-lock',root).onclick=action(async()=>{
      const button=$('.key-lock',root);button.disabled=true;d.keyBusy=true;
      try{await engine.decks[index].setKeyLock(!engine.decks[index].keyLocked);button.classList.toggle('active',engine.decks[index].keyLocked);button.setAttribute('aria-pressed',String(engine.decks[index].keyLocked));notify(engine.decks[index].keyLocked?'Key lock on. Tempo changes keep the original pitch.':'Key lock off. Tempo changes also change pitch.');}
      finally{d.keyBusy=false;button.disabled=!d.track||d.loading||engine.decks[index].playing;}
    });
    $('.seek', root).oninput = e => { engine.decks[index].seek(Number(e.target.value)); d.loops = engine.decks[index].loop ? d.loops : 0; };
    $('.detail-wave',root).onclick=e=>{if(!d.track||d.loading)return;const deck=engine.decks[index],rect=e.target.getBoundingClientRect();if(!rect.width)return;const span=d.detailSeconds||8,target=deck.position()-span/2+(e.clientX-rect.left)/rect.width*span;if(target>=0&&target<deck.buffer.duration){deck.seek(target);if(!deck.loop)d.loops=0;}};
    $('.waveform', root).onclick = e => { if (d.track && !d.loading) { const rect = e.target.getBoundingClientRect(); engine.decks[index].seek((e.clientX - rect.left) / rect.width * d.track.duration); d.loops = engine.decks[index].loop ? d.loops : 0; } };
    function setGridBpm(bpm){const position=engine.decks[index].position();if(d.track.flexGrid){d.track.flexGrid=updateFlexMarker(d.track,position,{bpm});d.track.estimated=false;disableLoopsForTrack(d.track);return;}const current=trackGrid(d.track,position);d.track.gridAnchor=current.anchor;d.track.gridBeat=gridBeatInBar(d.track,position);d.track.bpm=bpm;d.track.gridOverride=true;d.track.estimated=false;disableLoopsForTrack(d.track);}
    const clearKeySuggestion=()=>{d.keySuggestion=null;$('.key-suggestion',root).textContent='';$('.key-apply',root).hidden=true;};
    async function setMusicalKey(value){d.track.musicalKey=value;decks.filter(other=>other.track===d.track).forEach(other=>{$('.musical-key',other.root).value=value;other.keySuggestion=null;$('.key-suggestion',other.root).textContent='';$('.key-apply',other.root).hidden=true;});renderLibrary();await persist(d.track);}
    $('.musical-key',root).onchange=action(async e=>{const value=e.target.value.trim();if(value.length>32||/[\x00-\x1f\x7f]/.test(value)){e.target.value=musicalKey(d.track);notify('Use up to 32 printable characters for the musical key.');return;}await setMusicalKey(value);});
    $('.key-analyze',root).onclick=action(async()=>{const track=d.track,deck=engine.decks[index],buffer=deck.buffer,button=$('.key-analyze',root);if(!track||!buffer||d.keyAnalyzing)return;clearKeySuggestion();d.keyAnalyzing=true;button.disabled=true;$('.key-suggestion',root).textContent='Analyzing…';
      try{const result=await estimateMusicalKey(buffer);if(d.track!==track||deck.buffer!==buffer)return;if(!result){$('.key-suggestion',root).textContent='No suggestion · enter key manually';return;}d.keySuggestion={track,buffer,key:result.key};$('.key-suggestion',root).textContent=`Experimental guess ${result.key} · verify independently`;$('.key-apply',root).hidden=false;}
      finally{d.keyAnalyzing=false;button.disabled=!d.track||d.loading;}});
    $('.key-apply',root).onclick=action(async()=>{const suggestion=d.keySuggestion;if(!suggestion||suggestion.track!==d.track||suggestion.buffer!==engine.decks[index].buffer){clearKeySuggestion();return;}await setMusicalKey(suggestion.key);notify(`Saved ${suggestion.key} as the musical key.`);});

    $('.bpm-input', root).onchange = action(async e => {
      const value = Number(e.target.value);
      if (value < 40 || value > 300 || !Number.isFinite(value)) { e.target.value = d.track.bpm || ''; notify('Enter a BPM between 40 and 300.'); return; }
      setGridBpm(value);d.taps = [];refreshGrid(d.track);await persist(d.track);renderLibrary();refreshTrackBpm(d.track);
    });
    $('.tap', root).onclick = action(async () => {
      const now = performance.now(); if (d.taps.length && now - d.taps.at(-1) > 2000) d.taps = [];
      d.taps.push(now); d.taps = d.taps.slice(-8);
      if (d.taps.length < 3) { notify(`Tap ${3 - d.taps.length} more time(s) to set BPM`); return; }
      const bpm = 60000 * (d.taps.length - 1) / (now - d.taps[0]);
      if (bpm >= 40 && bpm <= 300) { setGridBpm(Math.round(bpm * 10) / 10);refreshGrid(d.track);refreshTrackBpm(d.track);renderLibrary();await persist(d.track); }
    });
    $('.sync', root).onclick = action(async () => {
      const masterIndex=decks.findIndex(deck=>deck.id===$('#sync-master').value),other=decks[masterIndex];
      if(masterIndex===index){notify('Choose a different sync leader for this deck.');return;}
      if (!other.track?.bpm || !d.track.bpm || d.loading || other.loading) { notify('Load both decks and set their BPM first.'); return; }
      await engine.init();
      const plan=engine.syncTo(index,d.track,other.track,masterIndex),percent=(plan.rate-1)*100;
      $('.tempo',root).value=percent;$('.tempo-reset',root).textContent=`${percent>=0?'+':''}${percent.toFixed(2)}%`;
      notePlayed(d.track.id);if(view==='history')renderLibrary();
      notify(`Deck ${letter} beats aligned to ${other.id.toUpperCase()}. One-shot sync: realign after tempo changes, grid markers, seeking or loop wraps.`);
    });
    $('.tempo-follow',root).onclick=action(async()=>{
      const follower=engine.decks[index];
      if(engine.tempoFollows.has(follower)){engine.stopTempoFollow(follower);notify(`Deck ${letter} tempo follow off.`);return;}
      const leaderIndex=decks.findIndex(deck=>deck.id===$('#sync-master').value),leader=decks[leaderIndex];
      if(!d.track?.bpm||!leader?.track?.bpm||d.loading||leader.loading)throw new Error('Load both decks and set their BPM first.');
      await engine.init();engine.startTempoFollow(index,d.track,leader.track,leaderIndex);
      notify(`Deck ${letter} follows deck ${leader.id.toUpperCase()} tempo. Transport or grid changes stop follow.`);
    });
    async function saveGrid(){disableLoopsForTrack(d.track);refreshGrid(d.track);refreshTrackBpm(d.track);renderLibrary();await persist(d.track);}
    $('.grid-marker',root).onclick=action(async()=>{d.track.flexGrid=addFlexMarker(d.track,engine.decks[index].position());d.track.gridOverride=false;await saveGrid();notify('Tempo marker added. Set the BPM of this section with the BPM box or TAP.');});
    $('.grid-auto',root).onclick=action(async()=>{
      const track=d.track,buffer=engine.decks[index].buffer;if(!track||!buffer)throw new Error('Load a track first.');
      const left=buffer.getChannelData(0),right=buffer.numberOfChannels>1?buffer.getChannelData(1):left,mono=new Float32Array(buffer.length);
      for(let i=0;i<mono.length;i++)mono[i]=(left[i]+right[i])/2;
      const markers=detectTempoMarkers(mono,buffer.sampleRate);
      if(markers.length<2){Object.assign(track,{flexGrid:null,gridOverride:true,bpm:Number(markers[0].Bpm),gridAnchor:Number(markers[0].Inizio),gridBeat:1});await saveGrid();return notify(`Steady tempo: ${markers[0].Bpm} BPM. The grid was set; no tempo markers were needed.`);}
      Object.assign(track,{flexGrid:markers,gridOverride:false});await saveGrid();notify(`${markers.length} tempo sections found. Check them against the waveform.`);
    });
    $('.grid-flex-clear',root).onclick=action(async()=>{if(!d.track.flexGrid)return notify('This track has no manual tempo markers.');const first=d.track.flexGrid[0];Object.assign(d.track,{flexGrid:null,gridOverride:true,bpm:Number(first.Bpm),gridAnchor:Number(first.Inizio),gridBeat:Number(first.Battito)});await saveGrid();});
    async function editGrid(anchor,beat) {
      if(d.track.flexGrid){d.track.flexGrid=updateFlexMarker(d.track,engine.decks[index].position(),{anchor,beat});return saveGrid();}
      const current=trackGrid(d.track,engine.decks[index].position());if(current.dynamic)d.track.bpm=current.bpm;
      d.track.gridAnchor=Math.max(0,Math.min(d.track.duration-.001,anchor));d.track.gridBeat=beat;d.track.gridOverride=true;
      disableLoopsForTrack(d.track);refreshGrid(d.track);refreshTrackBpm(d.track);renderLibrary();await persist(d.track);
    }
    $('.grid-set',root).onclick=action(()=>editGrid(engine.decks[index].position(),1));
    const currentGridAnchor=()=>trackGrid(d.track,engine.decks[index].position()).anchor;
    $('.grid-left',root).onclick=action(()=>editGrid(currentGridAnchor()-.01,gridBeatInBar(d.track,engine.decks[index].position())));
    $('.grid-right',root).onclick=action(()=>editGrid(currentGridAnchor()+.01,gridBeatInBar(d.track,engine.decks[index].position())));
    $('.quantize',root).onclick=action(async()=>{d.track.quantize=!d.track.quantize;refreshGrid(d.track);await persist(d.track);});
    const hotCueMode=()=>$('.hot-cue-mode',root).value;
    const smartCue=$('.smart-cue',root),smartKey=`vector-smart-cue-${d.id}`;let smartEnabled=false;try{smartEnabled=localStorage.getItem(smartKey)==='1';}catch{}
    const updateSmartCue=()=>{smartCue.classList.toggle('active',smartEnabled);smartCue.setAttribute('aria-pressed',String(smartEnabled));};updateSmartCue();
    smartCue.onclick=()=>{smartEnabled=!smartEnabled;updateSmartCue();try{localStorage.setItem(smartKey,smartEnabled?'1':'0');}catch{notify('Smart Cue preference is active for this session only.');}};
    function recallHotCue(deck,track,i){if(playHotCue(deck,track,i)||!deck.loop)d.loops=0;if(smartEnabled)d.cuePoint=track.cues[i];}
    function beginHotCueGate(i,token){const deck=engine.decks[index],track=d.track,point=track?.cues[i];if(!track||d.loading||point==null)return false;if(point>=deck.buffer.duration-.001)throw new Error('Hot cue is at the end of the track.');if(d.hotCueGate)releaseHotCueGate();if(deck.playing){if(track.hotLoops?.[i]||!fluxUI[index]?.holdCue(point,token))return false;d.hotCueGate={token,flux:true};return true;}if(hotCueMode()!=='gate')return false;recallHotCue(deck,track,i);d.hotCueGate={token,track,point,source:deck.source};return true;}
    function releaseHotCueGate(token){const gate=d.hotCueGate;if(!gate||(token!==undefined&&gate.token!==token))return false;d.hotCueGate=null;if(gate.flux){fluxUI[index]?.release(token??gate.token);return true;}const deck=engine.decks[index];if(d.track===gate.track&&((deck.playing&&deck.source===gate.source)||(!deck.playing&&deck.endedSource===gate.source))){deck.pause();deck.seek(gate.point);if(!deck.loop)d.loops=0;}return true;}
    d.releaseHotCue=releaseHotCueGate;
    const momentaryPads=()=>hotCueMode()==='gate'||!!fluxUI[index]?.controller.flux;
    $$('.pad',root).forEach(pad=>{const i=Number(pad.dataset.cue);let suppressPointerClick=false;
      pad.onpointerdown=e=>{suppressPointerClick=false;if(e.button!==0||e.shiftKey||!momentaryPads())return;try{if(beginHotCueGate(i,`pointer:${e.pointerId}`)){suppressPointerClick=true;pad.setPointerCapture?.(e.pointerId);}}catch(error){fail(error);}};
      pad.onpointerup=e=>releaseHotCueGate(`pointer:${e.pointerId}`);pad.onpointercancel=e=>{if(releaseHotCueGate(`pointer:${e.pointerId}`))suppressPointerClick=false;};pad.onlostpointercapture=e=>releaseHotCueGate(`pointer:${e.pointerId}`);
      pad.onkeydown=e=>{if(e.key!==' '&&e.key!=='Enter')return;e.preventDefault();e.stopPropagation();if(e.repeat)return;try{if(!e.shiftKey&&momentaryPads()&&beginHotCueGate(i,'keyboard'))return;pad.onclick({shiftKey:!!e.shiftKey});}catch(error){fail(error);}};
      pad.onkeyup=e=>{if(e.key!==' '&&e.key!=='Enter')return;e.preventDefault();e.stopPropagation();releaseHotCueGate('keyboard');};pad.onblur=()=>releaseHotCueGate('keyboard');
      pad.addEventListener('hotcue-start',e=>{try{if(momentaryPads()&&beginHotCueGate(i,`midi:${e.detail}`))return;pad.click();}catch(error){fail(error);}});pad.addEventListener('hotcue-end',e=>releaseHotCueGate(`midi:${e.detail}`));
      pad.onclick=e=>{if(suppressPointerClick){suppressPointerClick=false;return;}return action(async()=>{const deck=engine.decks[index];if(!d.track||d.loading)return;d.track.hotLoops??=Array(16).fill(null);if(e.shiftKey){d.track.cues[i]=null;d.track.hotLoops[i]=null;if(d.track.cueColors)d.track.cueColors[i]=null;}else if(d.track.cues[i]==null){const loop=deck.loop?{...deck.loop}:null;d.track.hotLoops[i]=loop;d.track.cues[i]=loop?loop.start:(d.track.quantize?quantizeTrackPosition(d.track,deck.position(),d.track.duration):deck.position());}else{recallHotCue(deck,d.track,i);flipUI[index]?.captureCue(d.track,i,deck.loop);notePlayed(d.track.id);if(view==='history')renderLibrary();return;}decks.filter(x=>x.track===d.track).forEach(updatePads);await persist(d.track);})();};
    });
    $('.hot-cue-mode',root).onchange=()=>releaseHotCueGate();
    $$('.beat-jump',root).forEach(button=>button.onclick=()=>{try{const deck=engine.decks[index],beats=Number(button.dataset.jumpBeats);if(deck.loop){const target=beatJumpLoop(d.track,deck.loop,deck.position(),beats,deck.buffer.duration);if(!deck.setLoopRegion(target.region,{position:target.position}))throw new Error('Could not move the loop.');d.loops=0;}else deck.seek(beatJumpPosition(d.track,deck.position(),beats,deck.buffer.duration));}catch(error){fail(error);}});
    $$('.loop-button', root).forEach(button => button.onclick = () => {
      const beats = Number(button.dataset.beats || 0),requested=d.loops===beats?0:beats;
      if (requested && !d.track.bpm) { notify('Set the original BPM to use beat loops.'); return; }
      const deck=engine.decks[index],region=requested?beatLoopForTrack(d.track,deck.position(),requested,deck.buffer.duration,{quantize:!!d.track.quantize}):null;
      if(requested&&!region){notify('Not enough audio remains for this loop. Choose a shorter loop.');return;}
      const previous=deck.source;if(!deck.setLoopRegion(region,{restart:!!region})){notify('Could not set loop.');return;}transferHeldSource(previous);
      d.loops=requested;
    });
    for(const selector of ['.fx-echo','.fx-room'])$(selector,root).oninput=()=>applyDeckFx(index);
    $('.fx-division',root).onchange=()=>applyDeckFx(index);
    $('.fx-clear',root).onclick=()=>{$('.fx-echo',root).value=0;$('.fx-room',root).value=0;applyDeckFx(index);const deck=engine.decks[index];deck.fx.clear();if(deck.scheduledRates.length)deck.refreshScheduledEcho();};
  });
  ['high','mid','low','filter'].forEach(name => decks.forEach((d,i) => {
    const input = $(`#${name}-${d.id}`); input.oninput = () => {
      const value = Number(input.value);
      input.nextElementSibling.textContent = name === 'filter' ? (value === 100 ? 'OPEN' : `${Math.round(40 * 500 ** (value / 100))} Hz`) : `${value} dB`;
      if (!engine.ctx) return;
      const param = name === 'filter' ? engine.decks[i].filter.frequency : engine.decks[i][name].gain;
      param.setTargetAtTime(name === 'filter' ? 40 * 500 ** (value / 100) : value, engine.ctx.currentTime, 0.015);
    };
  }));
}
function refreshTrackBpm(track) { decks.forEach((d,i)=>{if(d.track===track){ $('.bpm-input', d.root).value = track.bpm || ''; $('.bpm-estimate', d.root).textContent = track.estimated ? '~ EST.' : '';engine.decks[i].setBpm(track.bpm||120);applyDeckFx(i);}}); }
function applyDeckFx(index){const d=decks[index];if(!d.track)return;const deck=engine.decks[index],fx=deck.fx;fx.setAmounts(d.track.bpm?Number($('.fx-echo',d.root).value):0,Number($('.fx-room',d.root).value));const beats=Number($('.fx-division',d.root).value);if(beats!==fx.beats){fx.setTiming(deck.bpm*deck.rateAtTime(engine.ctx.currentTime),beats,Math.max(engine.ctx.currentTime,deck.started));if(deck.scheduledRates.length)deck.refreshScheduledEcho();}$('.fx-room-value',d.root).textContent=`${Math.round(fx.room*100)}%`;}
function refreshGrid(track) { decks.filter(d=>d.track===track).forEach(d=>{ $('.grid-anchor',d.root).textContent=`${(track.gridAnchor||0).toFixed(3)}s`;$('.quantize',d.root).classList.toggle('active',!!track.quantize);$('.quantize',d.root).setAttribute('aria-pressed',String(!!track.quantize)); }); }
function disableLoopsForTrack(track) { decks.forEach((d, i) => { if (d.track === track) { engine.decks[i].setLoop(0, 120); d.loops = 0; } }); }
function setTempoRange(d,range){
  const slider=$('.tempo',d.root);slider.min=String(-range);slider.max=String(range);
  const select=$('.tempo-range',d.root);if(select)select.value=String(range);
}
function setTempo(index, percent) {
  const d = decks[index],limit=engine.decks[index]?.keyLocked?16:50; percent = Math.max(-limit, Math.min(limit, percent));
  if(Math.abs(percent)>Number($('.tempo',d.root).max))setTempoRange(d,Math.abs(percent)>16?50:16);
  engine.decks[index].setRate(1 + percent / 100);
  // Preserve internal audio rate precision; normalize only display controls.
  const shown = Number(percent.toFixed(2));
  $('.tempo', d.root).value = String(shown);
  $('.tempo-reset', d.root).textContent = `${shown >= 0 ? '+' : ''}${shown.toFixed(2)}%`;
}
function updatePads(d) { $$('.pad', d.root).forEach((pad, i) => { const point = d.track.cues[i],loop=d.track.hotLoops?.[i]; pad.classList.toggle('saved', point != null); const tint=point==null?'':CUE_COLORS[d.track.cueColors?.[i]]||'';pad.style.boxShadow=tint?`inset 0 -4px 0 ${tint}`:'';pad.style.borderColor=tint; $('small', pad).textContent = point == null ? '＋' : `${loop?'↻ ':''}${time(point)}`; pad.title = point == null ? 'Click to set cue; Shift-click to clear' : loop?`Loop ${loop.start.toFixed(3)}–${loop.end.toFixed(3)} seconds · Shift-click to clear`:`${point.toFixed(3)} seconds · Shift-click to clear`; pad.setAttribute('aria-label', `Deck ${d.id.toUpperCase()} cue ${i+1}: ${point == null ? 'empty' : loop?`loop ${time(loop.start)} to ${time(loop.end)}`:time(point)}`); }); }
function refreshMemory(d) {
  renderMemory($(".memory-points",d.root),d.track,engine.decks[decks.indexOf(d)],()=>{d.loops=0;notify("Memory point recalled. Press Play to start.");},async()=>{await persist(d.track);decks.filter(other=>other.track===d.track).forEach(refreshMemory);},fail);
}
async function loadTrack(track, index,{scratchBank=false}={}) {
  if (!track.seed && !track.blob) { notify('Link the matching audio in Library Exchange before loading this track.'); return false; }
  const d = decks[index];
  if (d.loading) return false;
  if (engine.decks[index]?.playing) { notify(`Pause deck ${d.id.toUpperCase()} before loading a new track.`); return false; }
  d.loading = true;
  $$('button,input,select', d.root).forEach(e => e.disabled = true);
  $('.deck-state', d.root).textContent = 'LOADING';
  try {
    await engine.init();
    mixerModelsUI?.apply();masterMaxUI?.apply();
    // Apply controls changed before the first audio interaction.
    ['high','mid','low','filter'].forEach(name => decks.forEach(x => $(`#${name}-${x.id}`).oninput()));
    decks.forEach((x, i) => engine.decks[i].level.gain.setTargetAtTime(Number($(`#volume-${x.id}`).value), engine.ctx.currentTime, .015));
    const buffer=await decodeTrack(track);
    if (!track.peaks || (buffer.numberOfChannels>1&&track.waveformVersion!==2)) { track.peaks = await waveformBufferAsync(buffer);track.waveformVersion=2;await persist(track); }
    const detailPeaks=await waveformBufferAsync(buffer,Math.max(1,Math.min(600000,Math.ceil(buffer.duration*100))));
    fluxUI[index]?.reset();
    engine.decks[index].load(buffer); engine.decks[index].setCue(false); d.detailPeaks=detailPeaks;d.track = track;
    flipUI[index]?.reset(); d.loops = 0; d.cuePoint=0;d.cueHold=null;d.taps = [];d.manualLoop.reset();
    $('.pfl', d.root).classList.remove('active'); $('.pfl', d.root).setAttribute('aria-pressed', 'false');
    $('.key-lock',d.root).classList.toggle('active',engine.decks[index].keyLocked);$('.key-lock',d.root).setAttribute('aria-pressed',String(engine.decks[index].keyLocked));
    d.keySuggestion=null;$('.key-suggestion',d.root).textContent='';$('.key-apply',d.root).hidden=true;$('.musical-key',d.root).value=musicalKey(track);
    $('.deck-title', d.root).textContent = track.title; $('.track-meta', d.root).textContent = track.artist;
    $('.waveform-empty', d.root).hidden = true;
    $('.seek', d.root).max = buffer.duration; $('.seek', d.root).value = 0;
    fluxUI[index]?.refresh();
    if(track.loadCue>0&&track.loadCue<buffer.duration)engine.decks[index].seek(track.loadCue);
    showTrackLabels(d,track,buffer);
    setTempo(index, 0); refreshTrackBpm(track); refreshGrid(track); updatePads(d); refreshMemory(d);
    renderLibrary();
    notify(`Loaded “${track.title}” into deck ${d.id.toUpperCase()}`);
    if (!restoringSession) sessionDirty=true;
    if(!scratchBank)scratchBanksUI?.onExternalDeckLoad(index);
    return true;
  } finally {
    d.loading = false;
    $$('button,input,select', d.root).forEach(e => e.disabled = !d.track);
    $('.deck-state', d.root).textContent = d.track ? 'READY' : 'NO TRACK';
  }
}
async function decodeTrack(track){
  await engine.init();
  if(track.seed){const samples=synthesize(engine.ctx.sampleRate,demos.find(x=>x.id===track.id).bpm,track.seed);const buffer=engine.ctx.createBuffer(1,samples.length,engine.ctx.sampleRate);buffer.copyToChannel(samples,0);return buffer;}
  if (!track.blob) throw new Error('Link this track to its audio file in Library Exchange first.');
  return decodeAudio(engine.ctx,await track.blob.arrayBuffer());
}
async function toggle(index) {
  const d = decks[index]; if (!d.track || d.loading) return;
  await engine.init(); const deck = engine.decks[index];
  if(d.cueHold&&d.cueHold.track===d.track&&deck.playing&&deck.source===d.cueHold.source){d.cueHold=null;notePlayed(d.track.id);if(view==='history')renderLibrary();return;}
  if (deck.playing) deck.pause(); else { deck.play(); notePlayed(d.track.id); if (view === 'history') renderLibrary(); }
}
const CUE_COLORS={red:'#ff4d4d',orange:'#ff9f1c',yellow:'#ffd60a',green:'#3ddc84',aqua:'#2ec4e6',blue:'#4d7cff',purple:'#b07cff',pink:'#ff6fb5'};
const TRACK_COLORS={pink:'🩷',red:'🔴',orange:'🟠',yellow:'🟡',green:'🟢',aqua:'🩵',blue:'🔵',purple:'🟣'};
const PHRASE_COLORS={intro:'#4b7bd1',verse:'#6a6f78',build:'#d9a520',drop:'#e0524a',break:'#3fa96b',outro:'#7a5fc0'};
function mountTrackLabels(){
  decks.forEach((d,index)=>{
    const panel=document.createElement('div');panel.className='track-labels';const letter=d.id.toUpperCase();
    panel.innerHTML=`<label>COLOR <select class="track-color-pick" aria-label="Deck ${letter} track color"><option value="">none</option>${Object.keys(TRACK_COLORS).map(name=>`<option value="${name}">${TRACK_COLORS[name]} ${name}</option>`).join('')}</select></label>
      <label>MY TAGS <input class="track-tags" maxlength="200" placeholder="warmup, vocal" aria-label="Deck ${letter} tags, separated by commas"></label>
      <button type="button" class="active-loop-set" title="Engage this loop automatically when playback reaches it">SAVE ACTIVE LOOP</button><button type="button" class="active-loop-clear">CLEAR ACTIVE LOOP</button><output class="phrase-readout" title="Estimated from loudness"></output><button type="button" class="instant-double" title="Copy the other deck's track, position and tempo here">INSTANT DOUBLE</button><button type="button" class="half-double" aria-pressed="false" title="Let Beat Sync use half or double tempo">SYNC ×½ / ×2</button><button type="button" class="memory-to-hot">MEMORY → HOT CUE</button><button type="button" class="grid-lock" aria-pressed="false" title="Protect BPM and beatgrid from edits">ANALYSIS LOCK</button><button type="button" class="tick" aria-pressed="false" title="Metronome on the beatgrid">TICK</button><button type="button" class="censor-in">CENSOR IN</button><button type="button" class="censor-out">CENSOR OUT</button><button type="button" class="censor-clear">CLEAR CENSOR</button><button type="button" class="track-match" title="Link or unlink this track with the sync leader's track">MATCH WITH LEADER</button><output class="match-readout"></output><button type="button" class="mix-point-set">SET MIX POINT</button><button type="button" class="mix-point-clear">CLEAR MIX POINT</button><button type="button" class="mix-link" aria-pressed="false" title="Start this deck from its mix point when the sync leader reaches its own">MIX POINT LINK</button>`;
    d.root.append(panel);
    const save=action(async()=>{
      const track=d.track;if(!track){notify('Load a track first.');return;}
      track.color=panel.querySelector('.track-color-pick').value;
      track.tags=[...new Set(panel.querySelector('.track-tags').value.split(',').map(t=>t.trim().slice(0,32)).filter(Boolean))].slice(0,10);
      await persist(track);renderLibrary();
    });
    panel.querySelector('.track-color-pick').onchange=save;panel.querySelector('.track-tags').onchange=save;
    for(const [selector,clear] of [['.mix-point-set',false],['.mix-point-clear',true]])panel.querySelector(selector).onclick=action(async()=>{
      const track=d.track,deck=engine.decks[index];if(!track||!deck?.buffer){notify('Load a track first.');return;}
      track.mixPoint=clear?null:deck.position();if(clear)armMixLink(d,false);await persist(track);
      notify(clear?'Mix point cleared.':`Mix point saved at ${track.mixPoint.toFixed(2)}s.`);
    });
    panel.querySelector('.mix-link').onclick=action(async()=>{
      if(d.linkArmed){armMixLink(d,false);notify('Mix Point Link off.');return;}
      const leader=decks.find(deck=>deck.id===$('#sync-master').value);
      if(leader===d){notify('This deck is the sync leader; arm the other deck.');return;}
      if(d.track?.mixPoint==null||leader?.track?.mixPoint==null){notify('Set a mix point on this deck and on the sync leader.');return;}
      if(engine.decks[index].playing){notify('Pause this deck before arming Mix Point Link.');return;}
      armMixLink(d,true);notify('Armed: this deck starts when the leader reaches its mix point.');
    });
    const tools=document.createElement('div');tools.className='mix-tools';
    tools.innerHTML=`<button type="button" class="wave-out" aria-label="Deck ${d.id.toUpperCase()} zoom detail waveform out">WAVE −</button><output class="wave-span">8s</output><button type="button" class="wave-in" aria-label="Deck ${d.id.toUpperCase()} zoom detail waveform in">WAVE +</button><button type="button" class="capture" title="Copy the loop, or 4 beats from the playhead, into a free sampler pad">CAPTURE</button><label>MERGE FX <input type="range" class="merge-level" min="0" max="1" step="0.01" value="0" aria-label="Deck ${d.id.toUpperCase()} Merge FX build-up"></label><button type="button" class="merge-drop">DROP</button>`;
    panel.append(tools);
    const zoom=factor=>{d.detailSeconds=Math.min(32,Math.max(2,(d.detailSeconds||8)*factor));tools.querySelector('.wave-span').textContent=`${d.detailSeconds}s`;};
    tools.querySelector('.wave-in').onclick=()=>zoom(.5);tools.querySelector('.wave-out').onclick=()=>zoom(2);
    $('.detail-wave',d.root).addEventListener('wheel',event=>{event.preventDefault();zoom(event.deltaY<0?.5:2);},{passive:false});
    tools.querySelector('.capture').onclick=action(async()=>{
      const deck=engine.decks?.[index];if(!d.track||!deck?.buffer){notify('Load a track first.');return;}
      const region=captureRegion({loop:deck.loop,position:deck.position(),bpm:d.track.bpm,duration:deck.buffer.duration});
      const pad=engine.sampler.slots.findIndex(slot=>!slot.buffer);
      if(!region){notify('Nothing left to capture at the end of the track.');return;}
      if(pad<0){notify('All sampler pads are full; clear one first.');return;}
      const from=Math.round(region.start*deck.buffer.sampleRate),length=Math.round(region.duration*deck.buffer.sampleRate);
      const cut=engine.ctx.createBuffer(deck.buffer.numberOfChannels,length,deck.buffer.sampleRate);
      for(let c=0;c<cut.numberOfChannels;c++)cut.copyToChannel(deck.buffer.getChannelData(c).subarray(from,from+length),c);
      samplerUI.addRecording(pad,cut,`${d.track.title}`.slice(0,40));notify(`Captured into sampler pad ${pad+1}.`);
    });
    d.merge=new MergeFx({getDeck:()=>engine.decks?.[index],
      startRoll:beats=>{const deck=engine.decks[index],region=d.track&&beatLoopForTrack(d.track,deck.position(),beats,deck.buffer.duration,{quantize:!!d.track.quantize});return !!region&&!!fluxUI[index]?.controller.beginRoll(region,'merge');},
      endRoll:()=>fluxUI[index]?.controller.release('merge')});
    const lever=tools.querySelector('.merge-level');
    lever.oninput=()=>{lever.value=d.merge.setLevel(lever.value);};
    tools.querySelector('.merge-drop').onclick=action(async()=>{
      lever.value=0;if(!d.merge.drop()){notify('Raise MERGE FX first.');return;}
      // The drop also starts the other deck if it is loaded, paused and can be beat matched.
      const other=index^1,next=decks[other],audio=engine.decks[other];
      if(!next?.track||!audio?.buffer||audio.playing)return;
      if(next.track.mixPoint!=null)audio.seek(next.track.mixPoint);
      if(d.track?.bpm&&next.track.bpm)try{engine.syncTo(other,next.track,d.track,index);}catch(error){notify(error.message);}
      if(!audio.playing)audio.play();
      notePlayed(next.track.id);
    });
    panel.querySelector('.instant-double').onclick=action(async()=>{
      const master=decks.findIndex(deck=>deck.id===$('#sync-master').value);
      const from=master>=0&&master!==index?master:index^1,source=engine.decks[from],track=decks[from].track;
      if(!track||!source?.buffer){notify('Load a track on the other deck first.');return;}
      if(!await loadTrack(track,index))return;
      const deck=engine.decks[index];
      if(deck.keyLocked!==source.keyLocked)await deck.setKeyLock(source.keyLocked);
      const playing=source.playing,when=deck.ctx.currentTime+.15;
      deck.rate=source.rate;deck.offset=source.positionAtTime(when);
      if(playing)deck.play(when);else deck.seek(deck.offset);
      notify(`Instant double of deck ${decks[from].id.toUpperCase()}.`);
    });
    panel.querySelector('.half-double').onclick=event=>{
      const deck=engine.decks?.[index];if(!deck){notify('Load a track first.');return;}
      deck.halfDoubleSync=!deck.halfDoubleSync;
      event.currentTarget.classList.toggle('active',deck.halfDoubleSync);event.currentTarget.setAttribute('aria-pressed',String(deck.halfDoubleSync));
    };
    panel.querySelector('.memory-to-hot').onclick=action(async()=>{
      if(!d.track){notify('Load a track first.');return;}
      const added=memoryToHotCues(d.track);
      if(added){await persist(d.track);decks.filter(deck=>deck.track===d.track).forEach(updatePads);}
      notify(added?`${added} memory cues copied to Hot Cues.`:'No memory cues to copy, or no free Hot Cue slot.');
    });
    panel.querySelector('.grid-lock').onclick=action(async()=>{
      if(!d.track){notify('Load a track first.');return;}
      d.track.gridLock=!d.track.gridLock;await persist(d.track);showLocks();
      notify(d.track.gridLock?'Beatgrid and BPM locked.':'Beatgrid unlocked.');
    });
    // Capture phase: runs before the controls' own handlers.
    for(const type of ['click','change'])d.root.addEventListener(type,event=>{
      if(!d.track?.gridLock||!event.target.closest?.('.grid-controls,.tap,.bpm-input'))return;
      event.stopImmediatePropagation();event.preventDefault();
      if(event.target.matches('.bpm-input'))event.target.value=d.track.bpm||'';
      notify('Analysis Lock is on for this track.');
    },true);
    panel.querySelector('.tick').onclick=event=>{
      d.tick=!d.tick;d.tickAt=null;
      event.currentTarget.classList.toggle('active',d.tick);event.currentTarget.setAttribute('aria-pressed',String(d.tick));
    };
    panel.querySelector('.censor-in').onclick=()=>{
      if(!d.track||!engine.decks[index]?.buffer){notify('Load a track first.');return;}
      d.censorIn={track:d.track,at:engine.decks[index].position()};notify('Censor start marked; press CENSOR OUT at the end.');
    };
    panel.querySelector('.censor-out').onclick=action(async()=>{
      const from=d.censorIn,end=engine.decks[index]?.position();
      if(!from||from.track!==d.track||!(end>from.at)){notify('Press CENSOR IN first, then CENSOR OUT later in the track.');return;}
      d.track.censor=[...(d.track.censor||[]),{start:from.at,end}].slice(-32);d.censorIn=null;await persist(d.track);
      notify(`Censored ${from.at.toFixed(2)}s–${end.toFixed(2)}s.`);
    });
    panel.querySelector('.censor-clear').onclick=action(async()=>{
      if(!d.track)return;d.track.censor=[];engine.decks[index]?.setCensored(false);await persist(d.track);notify('Censor regions cleared.');
    });
    panel.querySelector('.track-match').onclick=action(async()=>{
      const track=d.track,leader=decks.find(deck=>deck.id===$('#sync-master').value)?.track;
      if(!track||!leader){notify('Load tracks on this deck and on the sync leader.');return;}
      const linked=toggleMatch(track,leader);
      if(linked===null){notify('Pick a sync leader with a different track.');return;}
      await persist(track);await persist(leader);showMatches();renderLibrary();
      notify(linked?'Tracks matched.':'Match removed.');
    });
    for(const [selector,clear] of [['.active-loop-set',false],['.active-loop-clear',true]])panel.querySelector(selector).onclick=action(async()=>{
      const track=d.track,loop=engine.decks[index]?.loop;if(!track){notify('Load a track first.');return;}
      if(!clear&&!loop){notify('Set a loop first, then save it as the active loop.');return;}
      track.activeLoop=clear?null:{start:loop.start,end:loop.end};d.activeDone=true;await persist(track);notify(clear?'Active loop cleared.':'Active loop saved.');
    });
  });
}
function armMixLink(d,on){
  d.linkArmed=on;d.linkLast=null;const button=$('.mix-link',d.root);
  if(button){button.classList.toggle('active',on);button.setAttribute('aria-pressed',String(on));}
}
// A timer rather than the animation frame, so it still fires while the tab is hidden.
function runMixLinks(){
  decks.forEach((d,index)=>{
    if(!d.linkArmed)return;
    const leaderIndex=decks.findIndex(deck=>deck.id===$('#sync-master').value),leader=decks[leaderIndex];
    const audio=engine.decks[leaderIndex],deck=engine.decks[index],point=leader?.track?.mixPoint;
    if(leaderIndex===index||point==null||d.track?.mixPoint==null||!deck?.buffer||deck.playing){armMixLink(d,false);return;}
    if(!audio.playing){d.linkLast=null;return;}
    const position=audio.position(),last=d.linkLast;d.linkLast={track:leader.track,position};
    if(last?.track!==leader.track||!(last.position<point&&position>=point&&position-last.position<2))return;
    armMixLink(d,false);
    try{
      deck.seek(d.track.mixPoint);
      if(d.track.bpm&&leader.track.bpm)engine.syncTo(index,d.track,leader.track,leaderIndex);
      if(!deck.playing)deck.play();
      notePlayed(d.track.id);notify('Mix Point Link started the deck.');
    }catch(error){fail(error);}
  });
}
window.setInterval(runMixLinks,30);
function showLocks(){
  for(const d of decks){const button=$('.grid-lock',d.root);if(!button)continue;
    button.classList.toggle('active',!!d.track?.gridLock);button.setAttribute('aria-pressed',String(!!d.track?.gridLock));
  }
}
function runCensorAndTick(){
  decks.forEach((d,index)=>{
    const deck=engine.decks?.[index];if(!deck?.buffer||!d.track)return;
    const playing=deck.playing,position=playing?deck.position():0;
    deck.setCensored(playing&&(d.track.censor||[]).some(r=>position>=r.start-.015&&position<r.end));
    if(!d.tick||!playing||!d.track.bpm)return;
    const beat=nextBeat(d.track,position),now=deck.ctx.currentTime,when=now+(beat.position-position)/deck.rateAtTime(now);
    if(when-now>.08||d.tickAt===beat.position)return;
    d.tickAt=beat.position;
    const click=deck.ctx.createOscillator(),gain=deck.ctx.createGain();
    click.frequency.value=beat.downbeat?1760:1175;gain.gain.setValueAtTime(.35,when);gain.gain.exponentialRampToValueAtTime(.001,when+.03);
    click.connect(gain);gain.connect(deck.trim);click.start(when);click.stop(when+.04);
  });
}
window.setInterval(runCensorAndTick,15);
function showMatches(){
  for(const d of decks){const out=$('.match-readout',d.root);if(!out)continue;
    const names=(d.track?.matches||[]).map(id=>tracks.find(t=>t.id===id)?.title).filter(Boolean);
    out.textContent=names.length?'MATCHED: '+names.join(', '):'';
  }
}
function showTrackLabels(d,track,buffer){
  const panel=$('.track-labels',d.root);if(!panel)return;
  panel.querySelector('.track-color-pick').value=track.color||'';panel.querySelector('.track-tags').value=(track.tags||[]).join(', ');
  d.activeDone=false;d.lastPosition=0;armMixLink(d,false);d.merge?.reset();d.censorIn=null;d.tickAt=null;engine.decks[decks.indexOf(d)]?.setCensored(false);showLocks();showMatches();
  d.phrases=track.bpm&&buffer.getChannelData?estimatePhrases(buffer.getChannelData(0),buffer.sampleRate,track.bpm,track.gridAnchor||0):[];
}
function renderLibrary() {
  const crate=crateUI?.current();if(view.startsWith('crate:')&&!crate)view='all';
  let filtered = (crate?crateUI.ordered(crate):tracks.filter(t => view === 'all' || view === 'favorites' && t.favorite || view === 'demo' && t.seed || view === 'history' && playLog.plays(historyDate||playLog.dates()[0]).some(p=>p.id===t.id) || view === 'prepare' && prepare.has(t.id))).filter(t=>`${t.title} ${t.artist} ${musicalKey(t)} ${t.genre||''} ${t.album||''} ${t.label||''} ${(t.tags||[]).join(' ')} ${t.color||''}`.toLowerCase().includes($('#search').value.toLowerCase()));
  const leader=decks.find(deck=>deck.id===$('#sync-master').value),leaderKey=leader?.track?musicalKey(leader.track):'';
  if(harmonicFilter&&!parseMusicalKey(leaderKey)){harmonicFilter=false;notify('Set a recognized musical key on the sync leader to filter matches.');}
  if(harmonicFilter)filtered=filtered.filter(track=>isKeyMatch(leaderKey,musicalKey(track)));
  if(smartUI)filtered=smartUI.filtered(filtered);
  const keyFilter=$('#harmonic-match');keyFilter.classList.toggle('active',harmonicFilter);keyFilter.setAttribute('aria-pressed',String(harmonicFilter));
  const leaderMatches=leader?.track?.matches||[];
  if(view==='history'&&sort==='default'){const order=playLog.plays(historyDate||playLog.dates()[0]).map(p=>p.id);filtered.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));}
  if(view==='prepare'&&sort==='default')filtered.sort((a,b)=>prepare.ids.indexOf(a.id)-prepare.ids.indexOf(b.id));
  if (sort === 'title') filtered.sort((a,b) => a.title.localeCompare(b.title));
  if (sort === 'bpm') filtered.sort((a,b) => (a.bpm || 0) - (b.bpm || 0));
  // Smart rules can hide occurrences; never reuse full-crate row indexes then.
  crateUI?.render({tracks:filtered,sort,query:$('#search').value,
    filterActive:harmonicFilter||!!smartUI?.active()});
  $('#view-title').textContent=smartUI?.active()?.name||crate?.name||{all:'All tracks',favorites:'Favorites',demo:'Demo collection',history:'Play history',prepare:'Preparation list'}[view];
  renderListTools();
  $$('[data-view]').forEach(button=>button.classList.toggle('selected',button.dataset.view===view));
  $('#sort-title').setAttribute('aria-pressed',String(sort==='title'));$('#sort-bpm').setAttribute('aria-pressed',String(sort==='bpm'));
  $('#tracks').innerHTML = filtered.map((t,i) => `<tr data-track="${escape(t.id)}"><td class="star-col"><button class="favorite-button ${t.favorite?'saved':''}" aria-label="${t.favorite?'Unfavorite':'Favorite'} ${escape(t.title)}" aria-pressed="${!!t.favorite}">${t.favorite?'★':'☆'}</button><button class="prepare-button ${prepare.has(t.id)?'saved':''}" aria-label="${prepare.has(t.id)?'Remove from':'Add to'} preparation list: ${escape(t.title)}" aria-pressed="${prepare.has(t.id)}">${prepare.has(t.id)?'✓P':'+P'}</button></td><td class="number-col">${String(i+1).padStart(2,'0')}</td>${crateUI?.rowControls(t,i)||''}<td><div class="track-cell"><div class="artwork" data-art="${t.seed || 2}">${ART_PATTERN.test(t.art||'')?`<img src="${t.art}" alt="">`:'◉'}</div><div><b>${TRACK_COLORS[t.color]?`<i class="track-color" title="${t.color}">${TRACK_COLORS[t.color]}</i> `:''}${leaderMatches.includes(t.id)?'<i title="Matched with the sync leader">⇄</i> ':''}${escape(t.title)}</b><small>${escape(t.artist)}${t.tags?.length?' · '+escape(t.tags.join(', ')):''}</small></div></div></td><td><span class="source-tag">${t.seed?'ORIGINAL':!t.blob?'MISSING AUDIO':'LOCAL FILE'}</span></td><td class="track-genre">${escape(t.genre||t.rekordbox?.attributes?.Genre||'—')}</td><td class="track-album">${escape(t.album||t.rekordbox?.attributes?.Album||'—')}</td><td class="track-rating">${escape(t.rating??t.rekordbox?.attributes?.Rating??'—')}</td><td>${t.estimated?'~ ':''}${t.bpm || '—'}<small class="track-key">${musicalKey(t)?`KEY ${escape(musicalKey(t))}`:''}</small></td><td>${time(t.duration)}</td><td>${decks.map((deck,index)=>`<button class="load-button" data-deck="${index}" aria-label="Load ${escape(t.title)} into deck ${deck.id.toUpperCase()}">${deck.id.toUpperCase()}</button>`).join("")}</td></tr>`).join('');
  $('#empty-state').hidden = filtered.length !== 0;
  $('#empty-state').textContent=crate?'No matching songs in this crate. Select songs in All tracks, then use Add selected.':'No tracks here yet. Import music or try another search.';
  $('#track-count').textContent = String(tracks.length).padStart(2,'0'); $('#all-count').textContent = tracks.length;
  $('#library-subtitle').textContent = `${filtered.length} track${filtered.length === 1 ? '' : 's'} · ${db ? 'Saved in this browser' : 'Session only'}`;
  $$('#tracks tr').forEach(row => {
    const track = tracks.find(t => t.id === row.dataset.track);
    $('.prepare-button', row).onclick = () => { prepare.toggle(track.id); renderLibrary(); };
    $('.favorite-button', row).onclick = action(async () => { track.favorite = !track.favorite; renderLibrary(); await persist(track); });
    $$('.load-button', row).forEach(button => button.onclick = action(() => loadTrack(track, Number(button.dataset.deck))));
  });
  samplerUI?.refreshSources();rekordboxUI?.refresh();rbxMetadataUI?.refresh();cueBankUI?.refresh();previewUI?.refresh();smartUI?.refresh();suggestionsUI?.refresh();remixUI?.refresh();scratchBanksUI?.refresh();flipUI.forEach(panel=>panel.refresh());
}
const legacyAudioHashes=new Map();
const MAX_AUDIO_FILE_BYTES=256*1024*1024;
async function importFiles(files) {
  if (importing) return;
  importing = true; $('#import-button').disabled = true;
  let imported = 0, failed = 0, sessionOnly = 0;
  try {
    await engine.init();
    for (const file of files) {
      $('#import-button').textContent = `Importing ${imported + failed + 1}/${files.length}…`;
      try {
        if (file.size > MAX_AUDIO_FILE_BYTES) throw new Error(`${file.name}: maximum file size is 256 MiB.`);
        const bytes=await file.arrayBuffer(),hash=await crypto.subtle.digest('SHA-256',bytes);
        const hex=buffer=>Array.from(new Uint8Array(buffer),n=>n.toString(16).padStart(2,'0')).join(''),digest=hex(hash),id='local-sha256-'+digest;
        let duplicate=tracks.some(t=>t.id===id);
        if(!duplicate)for(const legacy of tracks){
          if(!legacy.id.startsWith('local-')||legacy.id.startsWith('local-sha256-')||!legacy.blob||legacy.blob.size!==file.size)continue;
          let cached=legacyAudioHashes.get(legacy.id);
          if(!cached||cached.blob!==legacy.blob){cached={blob:legacy.blob,digest:hex(await crypto.subtle.digest('SHA-256',await legacy.blob.arrayBuffer()))};legacyAudioHashes.set(legacy.id,cached);}
          if(cached.digest===digest){duplicate=true;break;}
        }
        if(duplicate){failed++;continue;}
        const buffer = await decodeAudio(engine.ctx,bytes);
        const track = { id, title: file.name.replace(/\.[^.]+$/, ''), artist: 'Your local collection', bpm: await analyzeBpmAsync(buffer), estimated: true, duration: buffer.duration, blob: file, art:await coverFromAudio(await file.arrayBuffer()), cues: Array(16).fill(null), favorite:false, peaks:await waveformBufferAsync(buffer),waveformVersion:2 };
        tracks.push(track); if(!await persist(track))sessionOnly++; imported++; renderLibrary();
      } catch (error) { failed++; notify(error.message.includes('decode') ? `${file.name}: unsupported or damaged audio file.` : error.message); console.warn('Import skipped', file.name, error.message); }
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    notify(`Imported ${imported} track${imported===1?'':'s'}${failed ? ` · ${failed} skipped (duplicate, unsupported or over limit)` : ''}${sessionOnly ? ` · ${sessionOnly} available this session only (not saved)` : ''}.`);
  } finally { importing = false; $('#import-button').disabled = false; $('#import-button').textContent = '＋ Import tracks'; $('#file-input').value = ''; }
}
// Relink every track whose audio is missing from the chosen files or folder.
function mountRelocate(){
  const bar=document.createElement('details');bar.id='relocate';bar.className='cue-banks';
  bar.innerHTML='<summary>RELOCATE MISSING FILES</summary><div class="cue-bank-tools"><label>FILES <input type="file" class="relocate-files" multiple accept="audio/*,.mp3,.wav,.ogg,.flac,.m4a,.aac,.aiff,.webm"></label><label>FOLDER <input type="file" class="relocate-folder" webkitdirectory></label><output role="status"></output></div>';
  $('.library').before(bar);
  const status=bar.querySelector('output');
  const run=action(async input=>{
    const files=[...input.files];input.value='';
    const matches=matchMissing(tracks,files);let linked=0;
    for(const {track,candidates} of matches){
      for(const file of candidates){
        status.textContent=`Relocating ${track.title}…`;
        try{await linkAudio(track.id,file);linked++;break;}catch(error){console.warn('Relocate skipped',file.name,error.message);}
      }
    }
    const left=tracks.filter(isMissing).length;
    status.textContent=`Relocated ${linked} track${linked===1?'':'s'} · ${left} still missing.`;
  });
  for(const input of bar.querySelectorAll('input'))input.onchange=()=>run(input);
}
// Date picker and export for history; clear button for the preparation list.
function renderListTools(){
  let bar=$('#list-tools');
  if(!bar){
    bar=document.createElement('div');bar.id='list-tools';bar.className='list-tools';
    bar.innerHTML='<label class="history-only">DATE <select id="history-date"></select></label><button type="button" class="history-only" id="history-export">EXPORT TRACKLIST</button><button type="button" class="history-only" id="history-delete">DELETE DAY</button><button type="button" class="prepare-only" id="prepare-clear">CLEAR LIST</button>';
    $('#view-title').after(bar);
    $('#history-date').onchange=e=>{historyDate=e.target.value;renderLibrary();};
    $('#history-delete').onclick=()=>{const date=$('#history-date').value;if(date&&window.confirm(`Delete the history of ${date}?`)){playLog.remove(date);historyDate='';renderLibrary();}};
    $('#history-export').onclick=()=>{
      const date=$('#history-date').value;if(!date){notify('No history yet.');return;}
      const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([playLog.text(date)+'\n'],{type:'text/plain'}));
      link.download=`tracklist-${date}.txt`;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    };
    $('#prepare-clear').onclick=()=>{prepare.clear();renderLibrary();};
  }
  bar.hidden=view!=='history'&&view!=='prepare';
  for(const el of bar.querySelectorAll('.history-only'))el.hidden=view!=='history';
  for(const el of bar.querySelectorAll('.prepare-only'))el.hidden=view!=='prepare';
  const select=$('#history-date'),dates=playLog.dates();
  select.replaceChildren(...dates.map(date=>new Option(`${date} (${playLog.plays(date).length})`,date)));
  select.value=dates.includes(historyDate)?historyDate:dates[0]||'';
}
function drawWave(d, index, audioTime=engine.ctx?.currentTime||0) {
  const canvas = $('.waveform', d.root), width = canvas.clientWidth, height = canvas.clientHeight, ratio = devicePixelRatio || 1;
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) { canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio); }
  const c = canvas.getContext('2d'); c.setTransform(ratio,0,0,ratio,0,0); c.clearRect(0,0,width,height);
  const color = ['#a9e755','#62bbf4','#edb48b','#bba4f4'][index];
  const traktorAmplitudePalette=document.body.dataset.djSkin==='traktor';
  c.strokeStyle = '#28313b'; c.lineWidth=1;
  for (let i=1;i<8;i++) { c.beginPath();c.moveTo(width*i/8,0);c.lineTo(width*i/8,height);c.stroke(); }
  c.beginPath();c.moveTo(0,height/2);c.lineTo(width,height/2);c.stroke();
  if (!d.track) return;
  const deck = engine.decks[index], pos = deck.positionAtTime(audioTime), fraction = pos / d.track.duration, peaks = d.track.peaks || [];
  for(const phrase of d.phrases||[]){c.fillStyle=PHRASE_COLORS[phrase.name];c.fillRect(phrase.start/d.track.duration*width,height-4,Math.max(1,(phrase.end-phrase.start)/d.track.duration*width-1),4);}
  c.fillStyle='#ff8ad8';for(const v of d.track.vocals||[])c.fillRect(v.start/d.track.duration*width,0,Math.max(1,(v.end-v.start)/d.track.duration*width),3);
  if(d.track.mixPoint!=null){c.fillStyle='#ffffff';c.fillRect(d.track.mixPoint/d.track.duration*width,0,2,height);c.font='8px Consolas';c.fillText('MIX',d.track.mixPoint/d.track.duration*width+4,height-6);}
  if(d.track.bpm){
    const key=[d.track.bpm,d.track.gridAnchor,d.track.gridBeat,d.track.gridOverride,d.track.duration];
    if(!d.gridCache||key.some((v,i)=>v!==d.gridCache.key[i])||d.gridCache.tempos!==tempoMarkers(d.track))d.gridCache={key,tempos:tempoMarkers(d.track),lines:waveformGridLines(d.track,d.track.duration)};
    for(const line of d.gridCache.lines){const x=line.time/d.track.duration*width;c.strokeStyle=line.major?'#6d7b8a':'#303b46';c.beginPath();c.moveTo(x,0);c.lineTo(x,height);c.stroke();}
  }
  if (deck.loop) { c.fillStyle = color+'18'; c.fillRect(deck.loop.start/d.track.duration*width,0,(deck.loop.end-deck.loop.start)/d.track.duration*width,height); }
  for (let x=0;x<width;x+=3) {
    const peak = peaks[Math.floor(x / width * peaks.length)] || 0;
    // Traktor-themed colors are based on peak AMPLITUDE ONLY; they do not
    // pretend to be NI's frequency-domain Spectrum or RX Stems analysis.
    const visual = peak>.72?'#fb945f':peak>.42?'#e755ac':peak>.20?'#696afb':'#3ed4fa';
    c.fillStyle = traktorAmplitudePalette ? (x/width < fraction?visual:'#6e7480') :
      x/width < fraction ? color : ['#52693d','#355a73','#715643','#58496f'][index];
    const h = Math.max(1, peak * height * .9); c.fillRect(x, (height-h)/2,2,h);
  }
  d.track.cues.forEach((point, i) => { if (point == null) return; const x=point/d.track.duration*width;c.fillStyle=CUE_COLORS[d.track.cueColors?.[i]]||color;c.fillRect(x,0,CUE_COLORS[d.track.cueColors?.[i]]?2:1,height);c.font='8px Consolas';c.fillText(String(i+1),x+3,9); });
  if(Number.isFinite(d.cuePoint)){const x=Math.min(width-2,Math.max(0,d.cuePoint/d.track.duration*width));c.fillStyle='#ffad4d';c.fillRect(x,0,2,height);c.font='9px Consolas';c.fillText('CUE',x+3,height-3);}
  c.fillStyle='#f2f7ff';c.fillRect(Math.min(width-1,fraction*width),0,1,height);
}
function drawDetail(d,index,audioTime){
  const canvas=$('.detail-wave',d.root),width=canvas.clientWidth,height=canvas.clientHeight,ratio=devicePixelRatio||1;
  if(canvas.width!==Math.round(width*ratio)||canvas.height!==Math.round(height*ratio)){canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);}
  const c=canvas.getContext('2d');c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,width,height);if(!d.track||!width||!height)return;
  const deck=engine.decks[index],position=deck.positionAtTime(audioTime),span=d.detailSeconds||8,start=position-span/2,end=position+span/2,duration=deck.buffer.duration,peaks=d.detailPeaks||[],color=['#a9e755','#62bbf4','#edb48b','#bba4f4'][index];
  const traktorAmplitudePalette=document.body.dataset.djSkin==='traktor';
  if(deck.loop){const left=Math.max(0,(deck.loop.start-start)/span*width),right=Math.min(width,(deck.loop.end-start)/span*width);if(right>left){c.fillStyle=color+'18';c.fillRect(left,0,right-left,height);}}
  for(const line of waveformGridWindow(d.track,duration,start,end)){const x=(line.time-start)/span*width;c.strokeStyle=line.major?'#8594a4':'#394656';c.beginPath();c.moveTo(x,0);c.lineTo(x,height);c.stroke();}
  for(let x=0;x<width;x+=2){const at=start+x/width*span;if(at<0||at>=duration)continue;const first=Math.max(0,Math.floor(at/duration*peaks.length)),last=Math.min(peaks.length,Math.max(first+1,Math.ceil((at+2*span/width)/duration*peaks.length)));let peak=0;for(let i=first;i<last;i++)peak=Math.max(peak,peaks[i]||0);c.fillStyle=traktorAmplitudePalette?(at<position?(peak>.72?'#fb945f':peak>.42?'#e755ac':peak>.20?'#696afb':'#3ed4fa'):'#677486'):(at<position?color:['#52693d','#355a73','#715643','#58496f'][index]);const h=Math.max(1,peak*height*.88);c.fillRect(x,(height-h)/2,1.5,h);}
  d.track.cues.forEach((point,i)=>{if(point==null||point<start||point>end)return;const x=(point-start)/span*width;c.fillStyle=CUE_COLORS[d.track.cueColors?.[i]]||color;c.fillRect(x,0,CUE_COLORS[d.track.cueColors?.[i]]?2:1,height);c.font='8px Consolas';c.fillText(String(i+1),x+2,9);});
  if(Number.isFinite(d.cuePoint)&&d.cuePoint>=start&&d.cuePoint<=end){const x=(d.cuePoint-start)/span*width;c.fillStyle='#ffad4d';c.fillRect(x,0,2,height);c.font='9px Consolas';c.fillText('CUE',x+3,height-3);}
  c.fillStyle='#f2f7ff';c.fillRect(width/2,0,1,height);
}
const meterData = new Uint8Array(256);
function level(analyser) { analyser.getByteTimeDomainData(meterData); let sum=0; for(const n of meterData) sum+=((n-128)/128)**2;return Math.min(1,Math.sqrt(sum/meterData.length)*2); }
function frame() {
  const audioTime=engine.ctx?.currentTime||0;
  decks.forEach((d,i) => {
    drawWave(d,i,audioTime);drawDetail(d,i,audioTime); if (!d.track) return;
    const deck=engine.decks[i], root=d.root, pos=deck.positionAtTime(audioTime);
    d.stemsUI?.render();
    fluxUI[i]?.controller.sync();
    const active=d.track.activeLoop;
    if(active&&!d.activeDone&&deck.playing&&!deck.loop&&d.lastPosition<active.start+.05&&pos>=active.start&&pos<active.end){d.activeDone=true;deck.setLoopRegion(active);}
    d.lastPosition=pos;
    if(d.merge?.level&&!deck.playing){d.merge.reset();$('.merge-level',root).value=0;}
    const phrase=d.phrases?.find(p=>pos>=p.start&&pos<p.end),readout=$('.phrase-readout',root);
    const vocal=d.track.vocals?.find(v=>v.end>pos),voice=!vocal?'':vocal.start<=pos?'VOCAL':vocal.start-pos<16?`VOCAL IN ${Math.ceil(vocal.start-pos)}s`:'';
    if(readout)readout.textContent=[phrase?`PHRASE ~ ${phrase.name.toUpperCase()}`:'',voice].filter(Boolean).join(' · ');
    const grid=trackGrid(d.track,pos);
    if(grid.bpm&&deck.bpm!==grid.bpm)deck.setBpm(grid.bpm);
    $('.fx-echo',root).disabled=!d.track.bpm||d.loading;$('.fx-division',root).disabled=!d.track.bpm||d.loading;$('.fx-time',root).textContent=d.track.bpm?`${Math.round(deck.fx.delay.delayTime.value*1000)}ms`:'SET BPM';$('.fx-echo',root).title=`Echo ${Math.round(deck.fx.echo*100)}%`;
    const follow=$('.tempo-follow',root),following=engine.tempoFollows.has(deck);
    follow.classList.toggle('active',following);follow.setAttribute('aria-pressed',String(following));
    if(document.activeElement!==$('.tempo',root)){const percent=((deck.nudge?.baseRate??deck.rateAtTime(audioTime))-1)*100;$('.tempo',root).value=percent;$('.tempo-reset',root).textContent=`${percent>=0?'+':''}${percent.toFixed(2)}%`;}
    for(const [selector,direction] of [['.nudge-back',-1],['.nudge-forward',1]]){const button=$(selector,root),active=deck.nudge?.direction===direction;button.disabled=!deck.playing||d.loading;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));}
    const keyButton=$('.key-lock',root);keyButton.disabled=deck.playing||d.loading||!!d.keyBusy;keyButton.classList.toggle('active',deck.keyLocked);keyButton.setAttribute('aria-pressed',String(deck.keyLocked));
    $('.beat-readout',root).textContent=grid.bpm?`${(grid.bpm*deck.rateAtTime(audioTime)).toFixed(1)} BPM · ${Math.round(beatPhase(pos,grid.bpm,grid.anchor)*100)}%${grid.dynamic?' · VARIABLE GRID':''}`:'SET BPM';
    $('.elapsed',root).textContent=time(pos);$('.remaining',root).textContent=` / −${time(d.track.duration-pos)}`;
    if (document.activeElement!==$('.seek',root)) $('.seek',root).value=pos;
    const play=$('.play',root);play.textContent=deck.playing?'Ⅱ':'▶';play.setAttribute('aria-label',`${deck.playing?'Pause':'Play'} deck ${d.id.toUpperCase()}`);play.setAttribute('aria-pressed',String(deck.playing));
    const cue=$('.cue-button',root);cue.title=`Cue ${d.cuePoint.toFixed(3)} s · set while paused, return while playing, hold to preview`;cue.setAttribute('aria-label',`Deck ${d.id.toUpperCase()} cue at ${d.cuePoint.toFixed(3)} seconds`);
    let loopStatus=$('.loop-status',root);
    if(!loopStatus){loopStatus=document.createElement('output');loopStatus.className='loop-status';loopStatus.setAttribute('aria-label',`Deck ${d.id.toUpperCase()} loop region`);$('.loop-row',root).after(loopStatus);}
    loopStatus.textContent=deck.loop?`LOOP ${deck.loop.start.toFixed(3)}–${deck.loop.end.toFixed(3)} s`:'LOOP OFF';
    $('.loop-off',root).setAttribute('aria-pressed',String(!deck.loop));
    const state=$('.deck-state',root);state.textContent=d.loading?'LOADING':deck.playing?'PLAYING':'READY';state.classList.toggle('playing',deck.playing);
    $('.key-analyze',root).disabled=d.loading||!!d.keyAnalyzing;
    $$('.loop-button[data-beats]',root).forEach(b=>{const active=d.loops===Number(b.dataset.beats);b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
    $(`#vu-${d.id}`).value=level(deck.meter);
  });
  if(engine.ctx) {
    $('#master-meter').value=level(engine.meter);
    const running=engine.ctx.state==='running';
    $('#audio-status').classList.toggle('ready',running);$('#audio-status').lastChild.textContent=running?' AUDIO READY':' AUDIO SUSPENDED';
    $('#status-detail').textContent=`${(engine.ctx.sampleRate/1000).toFixed(1)} kHz · ${Math.round((engine.ctx.baseLatency || 0)*1000)} ms reported base latency · ${engine.outputMode==='split'?'Split: L headphones / R master':engine.outputMode==='dual'?'Separate master / headphones':'Stereo master'}`;
  }
  if(recorder?.state==='recording') {
    $('#record-label').textContent=`Stop · ${time((performance.now()-recordStarted)/1000)}`;
  }
  flipUI.forEach(panel=>panel.tick());
  samplerUI?.render();
  requestAnimationFrame(frame);
}
async function recordMix(){
  if(recorder?.state==='recording') {$('#record').disabled=true;recorder.stop();return;}
  if(recorder||recordingStarting)return;
  if(recordingUrl){if(!$('#recording-dialog').open)$('#recording-dialog').showModal();notify('Save or discard the current recording before starting another.');return;}
  recordingStarting=true;$('#record').disabled=true;
  try{await engine.init();}finally{recordingStarting=false;$('#record').disabled=false;}
  if(!window.MediaRecorder) throw new Error('Recording is not supported in this browser. Try current Chrome.');
  if(!engine.recordBus?.stream)throw new Error('Recording output is unavailable on this audio device.');
  const mime=['audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported(t));
  if(!mime) throw new Error('No supported recording codec. Try current Chrome.');
  const chunks=[];let recordingFailed=false;
  const streamToFile=pendingFileSink;
  pendingFileSink=null;
  activeFileWriter=streamToFile?new StreamingRecorderSink(streamToFile):null;
  recorder=new MediaRecorder(engine.recordBus.stream,{mimeType:mime});
  recorder.ondataavailable=e=>{
    if(!e.data.size)return;
    if(activeFileWriter){
      try{activeFileWriter.append(e.data);}
      catch(error){
        recordingFailed=true;
        notify('Disk recording was interrupted: '+error.message);
        if(recorder?.state==='recording')recorder.stop();
      }
    }else chunks.push(e.data);
  };
  recorder.onerror=()=>{recordingFailed=true;$('#record').disabled=true;notify('Recording failed. Checking whether any partial audio can be saved.');};
  recorder.onstop=async()=>{
    clearTimeout(recordLimitTimer);
    const writer=activeFileWriter;activeFileWriter=null;
    if(writer){
      try {
        if(recordingFailed)throw new Error('MediaRecorder stopped with an error.');
        const result=await writer.finish();
        notify('60-minute file recording saved: '+result.chunks+' chunks, '+
          (result.bytes/1048576).toFixed(1)+' MiB. Verify the file with FFprobe.');
      }catch(error){
        await writer.abort();
        notify('Disk recording failed: '+error.message+'. Do not use this file as verified evidence.');
      }finally{
        recorder=null;$('#record').disabled=false;$('#record').classList.remove('active');
        $('#record-label').textContent='Record mix';$('#record-hour').disabled=false;
      }
      return;
    }
    const blob=new Blob(chunks,{type:mime});
    recorder=null;$('#record').disabled=false;$('#record').classList.remove('active');$('#record-label').textContent='Record mix';$('#record-hour').disabled=false;
    if(!blob.size){notify('No audio data was recorded. Please try again.');return;}
    if(recordingUrl) URL.revokeObjectURL(recordingUrl);
    recordingUrl=URL.createObjectURL(blob);$('#recording-preview').src=recordingUrl;$('#recording-download').href=recordingUrl;
    $('#recording-download').download=`vector-mix-${new Date().toISOString().replace(/[:.]/g,'-')}.${mime.includes('ogg')?'ogg':'webm'}`;
    $('#recording-size').textContent=`${recordingFailed?'INCOMPLETE RECORDING · ':''}${time((performance.now()-recordStarted)/1000)} · ${(blob.size/1024/1024).toFixed(2)} MB · ${mime.includes('ogg')?'OGG':'WebM'} / Opus`;
    $('#recording-dialog').showModal();
  };
  try{recorder.start(1000);}
  catch(error){
    recorder=null;$('#record').disabled=false;
    if(activeFileWriter){await activeFileWriter.abort();activeFileWriter=null;}
    throw error;
  }
  recordStarted=performance.now();$('#record').classList.add('active');
  $('#record-hour').disabled=true;
  notify(activeFileWriter?'Recording directly to file. Click Stop to finish, max 60 minutes.':'Recording master into browser memory. Click Stop to save your mix.');
  const maxMinutes=streamToFile?60:20;
  recordLimitTimer=setTimeout(()=>{
    if(recorder?.state==='recording'){
      $('#record').disabled=true;recorder.stop();
      notify(maxMinutes+' minute recording limit reached. Finalizing audio.');
    }
  },maxMinutes*60*1000);
}
$('#record').onclick=action(async()=>{if(!recordingFilePicking)await recordMix();});
$('#record-hour').onclick=action(async()=>{
  if(recorder||recordingStarting||recordingFilePicking||pendingFileSink||recordingUrl)
    throw new Error('Finish or save the current recording before starting a file session.');
  if(typeof window.showSaveFilePicker!=='function')
    throw new Error('Direct-to-file recording needs File System Access API in a secure desktop browser, such as Chrome or Edge.');
  recordingFilePicking=true;$('#record').disabled=true;$('#record-hour').disabled=true;
  try{
    const handle=await window.showSaveFilePicker({
      suggestedName:'vector-master-60min-'+new Date().toISOString().slice(0,10)+'.webm',
      types:[{description:'WebM recording',accept:{'audio/webm':['.webm']}}]
    });
    pendingFileSink=await handle.createWritable();
    await recordMix();
    if(!recorder)throw new Error('Recording could not start. The output file was not accepted.');
  }finally{
    if(!recorder){
      try{await pendingFileSink?.abort();}catch{}
      if(activeFileWriter){await activeFileWriter.abort();activeFileWriter=null;}
      pendingFileSink=null;
      $('#record').disabled=false;$('#record-hour').disabled=false;
    }
    recordingFilePicking=false;
  }
});
$('#close-recording').onclick=()=>{$('#recording-preview').pause();$('#recording-dialog').close();};
$('#recording-dialog').addEventListener('close',()=>{$('#recording-preview').pause();$('#recording-discard-confirmation').hidden=true;});
$('#recording-discard').onclick=()=>{if(recordingUrl){$('#recording-discard-confirmation').hidden=false;$('#recording-discard-cancel').focus();}};
$('#recording-discard-cancel').onclick=()=>{$('#recording-discard-confirmation').hidden=true;$('#recording-discard').focus();};
$('#recording-discard-confirm').onclick=()=>{if(!recordingUrl)return;$('#recording-preview').pause();$('#recording-preview').removeAttribute('src');$('#recording-download').removeAttribute('href');URL.revokeObjectURL(recordingUrl);recordingUrl=null;$('#recording-dialog').close();notify('In-app recording discarded. Any downloaded file is unchanged.');};
$('#crossfade').oninput=e=>engine.setCrossfade(e.target.value);
$('#center-fade').onclick=()=>{$('#crossfade').value=.5;engine.setCrossfade(.5);};
$('#master').oninput=e=>{engine.setMaster(e.target.value);$('#master-value').textContent=`${Math.round(e.target.value*100)}%`;};
decks.forEach((d,i)=>$(`#assignment-${d.id}`).onchange=e=>engine.setDeckAssignment(i,e.target.value));
decks.forEach((d,i)=>$(`#volume-${d.id}`).oninput=e=>{if(engine.ctx)engine.decks[i].level.gain.setTargetAtTime(Number(e.target.value),engine.ctx.currentTime,.015);});
$('#import-button').onclick=()=>$('#file-input').click();$('#file-input').onchange=action(e=>importFiles([...e.target.files]));
$('#help-button').onclick=()=>$('#guide').showModal();$('#close-guide').onclick=()=>$('#guide').close();
$('#audio-settings-button').onclick=()=>$('#audio-settings').showModal();
$('#close-audio-settings').onclick=()=>$('#audio-settings').close();
const outputDevices=mountAudioOutputs({engine,root:$('#audio-settings'),modeSelect:$('#output-mode'),notify,onError:fail});
dvsLabUI=mountDvsLab({document,root:$('#audio-settings'),engine,
  ensureAudio:()=>engine.init(),onError:fail});
$('#output-mode').onchange=action(async e=>{const mode=e.target.value;try{await outputDevices.switchMode(mode);notify(mode==='split'?'Split output: headphones LEFT, speakers RIGHT.':'Stereo master output restored.');}catch(error){e.target.value=engine.outputMode;throw error;}});
$('#cue-level').oninput=e=>{engine.setCueLevel(e.target.value);$('#cue-level-value').textContent=`${Math.round(e.target.value*100)}%`;};
const cueMixRow=document.createElement('div');cueMixRow.innerHTML='<label class="setting-label" for="cue-mix">Headphone mix <output id="cue-mix-value">PFL</output></label><input id="cue-mix" aria-label="Headphone mix from PFL to master" type="range" min="0" max="1" step="0.01" value="0"><p class="guide-note">Blend the selected PFL decks with the stereo master in the headphone output.</p>';$('#cue-level').after(cueMixRow);
$('#cue-mix').oninput=e=>{const value=Number(e.target.value);engine.setCueMix(value);$('#cue-mix-value').textContent=value===0?'PFL':value===1?'MASTER':`${Math.round((1-value)*100)}% PFL / ${Math.round(value*100)}% MASTER`;};
const keyFilter=document.createElement('button');keyFilter.id='harmonic-match';keyFilter.type='button';keyFilter.textContent='KEY MATCH';keyFilter.setAttribute('aria-pressed','false');keyFilter.title='Filter by the sync leader’s original key tag. Listen to the mix; playback speed without KEY changes pitch.';$('#search').after(keyFilter);
keyFilter.onclick=()=>{harmonicFilter=!harmonicFilter;renderLibrary();};
$('#search').oninput=renderLibrary;$('#sort-title').onclick=()=>{sort=sort==='title'?'default':'title';renderLibrary();};$('#sort-bpm').onclick=()=>{sort=sort==='bpm'?'default':'bpm';renderLibrary();};
$$('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;sort='default';renderLibrary();});
document.addEventListener('keydown',action(async e=>{
  if(e.repeat || e.ctrlKey || e.altKey || e.metaKey || ['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName) || e.target.isContentEditable || document.querySelector('dialog[open]'))return;
  if(!e.shiftKey&&['Digit1','Digit2','Digit3','Digit4'].includes(e.code)){e.preventDefault();await toggle(Number(e.code.slice(-1))-1);}
  if(e.code==='Space'){e.preventDefault();engine.decks.forEach(d=>d.pause());decks.forEach(d=>d.merge?.reset());samplerUI?.stopAll();patternUI?.stopAll();previewUI?.stop();remixUI?.stopAll();fluxUI.forEach(ui=>ui.release());}
}));
// Deck shortcuts act on the selected deck (Shift+1…4) through the same targets as MIDI Learn.
const DECK_KEYS={KeyQ:'cue1',KeyW:'cue2',KeyE:'cue3',KeyR:'cue4',KeyA:'cue5',KeyS:'cue6',KeyD:'cue7',KeyF:'cue8',KeyU:'cue',KeyY:'sync',KeyP:'play',
  KeyG:'flux',KeyT:'rollHalf',KeyO:'loop4',KeyI:'loopOff',KeyN:'loopHalve',KeyM:'loopDouble',KeyJ:'jumpBack4',KeyL:'jumpForward4',Comma:'loopBack',Period:'loopForward',
  Minus:'keyDown',Equal:'keyUp',BracketLeft:'nudgeBack',BracketRight:'nudgeForward'};
const heldDeckKeys=new Map();let keyDeck='a',keyTargets=null;
document.addEventListener('keydown',action(async e=>{
  if(e.repeat||e.ctrlKey||e.altKey||e.metaKey||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)||e.target.isContentEditable||document.querySelector('dialog[open]'))return;
  const picked=['Digit1','Digit2','Digit3','Digit4'].indexOf(e.code);
  if(e.shiftKey){if(picked>=0){e.preventDefault();keyDeck=decks[picked].id;notify(`Keyboard controls deck ${keyDeck.toUpperCase()}.`);}return;}
  const name=DECK_KEYS[e.code];if(!name)return;
  keyTargets??=new Map(midiTargets(document).map(t=>[t.id,t]));
  const target=keyTargets.get(`deck.${keyDeck}.${name}`);if(!target?.available())return;
  e.preventDefault();if(target.release)heldDeckKeys.set(e.code,target);target.run('key:'+e.code);
}));
document.addEventListener('keyup',e=>{const target=heldDeckKeys.get(e.code);if(target&&heldDeckKeys.delete(e.code))target.release('key:'+e.code);});
window.addEventListener('blur',()=>{for(const [code,target] of heldDeckKeys)target.release('key:'+code);heldDeckKeys.clear();});
// Microphone into the master bus, so it is heard and recorded with the mix.
function mountMic(){
  const mixer=$('.mixer');if(!mixer)return;
  const panel=document.createElement('div');panel.className='mic-input';
  panel.innerHTML='<button type="button" id="mic-toggle" aria-pressed="false" title="Mix your microphone into the master and the recording. Use headphones to avoid feedback.">MIC OFF</button><label>MIC LEVEL <input id="mic-level" type="range" min="0" max="1.5" step="0.01" value="0.8" aria-label="Microphone level"></label><label><input id="mic-talkover" type="checkbox"> TALKOVER</label>';
  mixer.append(panel);
  const button=panel.querySelector('#mic-toggle'),level=panel.querySelector('#mic-level'),talkover=panel.querySelector('#mic-talkover');let live=null,starting=false;
  const show=()=>{button.textContent=live?'MIC ON':'MIC OFF';button.setAttribute('aria-pressed',String(!!live));button.classList.toggle('active',!!live);};
  const stop=()=>{if(!live)return;clearInterval(live.timer);engine.setDucked(false);live.stream.getTracks().forEach(track=>track.stop());live.source.disconnect();live.gain.disconnect();live=null;show();};
  button.onclick=action(async()=>{
    if(starting)return;if(live){stop();return;}
    if(!navigator.mediaDevices?.getUserMedia)throw new Error('Microphone input needs HTTPS or localhost and browser support.');
    starting=true;
    try{
      await engine.init();
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
      const source=engine.ctx.createMediaStreamSource(stream),gain=engine.ctx.createGain();
      gain.gain.value=Number(level.value);source.connect(gain);gain.connect(engine.master);
      const meter=engine.ctx.createAnalyser();meter.fftSize=1024;source.connect(meter);
      const samples=new Float32Array(meter.fftSize);let heard=0,ducked=false;
      const timer=setInterval(()=>{
        meter.getFloatTimeDomainData(samples);let sum=0;for(const v of samples)sum+=v*v;
        if(Math.sqrt(sum/samples.length)>.02)heard=engine.ctx.currentTime;
        const next=talkover.checked&&heard>0&&engine.ctx.currentTime-heard<.6;if(next!==ducked){ducked=next;engine.setDucked(next);}
      },50);
      live={stream,source,gain,timer};stream.getAudioTracks().forEach(track=>track.addEventListener('ended',stop));show();
      notify('Microphone is on the master. Use headphones to avoid feedback.');
    }finally{starting=false;}
  });
  level.oninput=()=>{if(live)live.gain.gain.setTargetAtTime(Number(level.value),engine.ctx.currentTime,.015);};
  window.addEventListener('pagehide',stop);
}
mountMic();
function mountTempoRanges(){
  decks.forEach((d,index)=>{
    const select=document.createElement('select');select.className='tempo-range';
    select.setAttribute('aria-label',`Deck ${d.id.toUpperCase()} tempo range`);select.title='±50% works only with KEY off';
    for(const range of [8,16,50]){const option=document.createElement('option');option.value=String(range);option.textContent=`±${range}%`;select.append(option);}
    select.value='16';$('.tempo-row',d.root).append(select);
    select.onchange=action(async()=>{
      const range=Number(select.value),deck=engine.decks[index];
      if(range>16&&deck?.keyLocked){select.value='16';throw new Error('Turn off KEY before using the ±50% range.');}
      const current=Number($('.tempo',d.root).value);setTempoRange(d,range);
      if(deck&&Math.abs(current)>range)setTempo(index,current);
    });
  });
}
function mountCruise(){
  const anchor=$('#center-fade');if(!anchor)return;
  const playable=()=>tracks.filter(t=>t.seed||t.blob);
  const cruise=new Cruise({
    playing:i=>!!engine.decks[i]?.playing,track:i=>decks[i].track,position:i=>engine.decks[i].position(),duration:i=>engine.decks[i].buffer?.duration??0,
    nextTrack:current=>{const list=playable();return list.length?list[(list.findIndex(t=>t.id===current?.id)+1)%list.length]:null;},
    load:(i,track)=>loadTrack(track,i),
    play:i=>{
      const from=1-i;
      // Beat-match to the outgoing deck when both grids allow it; otherwise just start.
      if(decks[i].track?.bpm&&decks[from].track?.bpm&&engine.decks[from].playing){
        try{engine.syncTo(i,decks[i].track,decks[from].track,from);return;}
        catch(error){notify(`Cruise mixes without beat sync: ${error.message}`);}
      }
      engine.decks[i].play();
    },pause:i=>engine.decks[i].pause(),seek:(i,at)=>engine.decks[i].seek(at),
    now:()=>engine.ctx.currentTime,
    crossfade:value=>{const slider=$('#crossfade');slider.value=String(value);engine.setCrossfade(value);}
  });
  const button=document.createElement('button');button.type='button';button.id='cruise-toggle';
  button.title='Plays the library on decks A and B with automatic crossfades';
  const show=()=>{button.textContent=cruise.on?'CRUISE ON':'CRUISE OFF';button.setAttribute('aria-pressed',String(cruise.on));button.classList.toggle('active',cruise.on);};
  anchor.after(button);show();
  button.onclick=action(async()=>{
    if(cruise.on)cruise.stop();else{button.disabled=true;try{await engine.init();await cruise.start();}finally{button.disabled=false;}}
    show();
  });
  window.setInterval(()=>cruise.tick().then(show,error=>{cruise.stop();show();fail(error);}),200);
}
function mountLoopRecorder(){
  const anchor=$('#sampler-stop');if(!anchor)return;
  const panel=document.createElement('span');panel.className='loop-rec';
  panel.innerHTML='<label>REC BARS <select id="loop-rec-bars" aria-label="Loop recorder length in bars"><option value="1">1</option><option value="2">2</option><option value="4">4</option></select></label><button type="button" id="loop-rec" title="Record the master from the next bar into the selected sample pad">LOOP REC</button>';
  anchor.before(panel);
  const button=panel.querySelector('#loop-rec');
  button.onclick=action(async()=>{
    await engine.init();
    const leader=decks.findIndex(d=>d.id===$('#sync-master').value),entry=decks[leader],audio=engine.decks[leader];
    if(!entry?.track?.bpm||!audio?.playing)throw new Error('Play a SYNC LEADER with a BPM before loop recording.');
    const grid=trackGrid(entry.track,audio.position()),rate=audio.rateAtTime(engine.ctx.currentTime),bpm=grid.bpm*rate,bar=240/grid.bpm;
    const into=((audio.position()-grid.anchor)%bar+bar)%bar,downbeatTime=engine.ctx.currentTime-into/rate;
    const pad=Number($('#sample-target').value),beats=4*Number(panel.querySelector('#loop-rec-bars').value);
    button.disabled=true;button.textContent='RECORDING…';
    try{const buffer=await recordMasterLoop(engine,{beats,bpm,downbeatTime});samplerUI.addRecording(pad,buffer,`Loop rec ${beats/4} bar`);notify(`Loop recorded into pad ${pad+1}.`);}
    finally{button.disabled=false;button.textContent='LOOP REC';}
  });
}
mountLoopRecorder();
const heldSamplerKeys=new Set();
document.addEventListener('keydown',e=>{const i=['KeyZ','KeyX','KeyC','KeyV'].indexOf(e.code);if(i<0||e.repeat||e.ctrlKey||e.altKey||e.metaKey||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)||e.target.isContentEditable||document.querySelector('dialog[open]'))return;e.preventDefault();heldSamplerKeys.add(e.code);samplerUI?.trigger(i,'keyboard').catch(fail);});
document.addEventListener('keyup',e=>{const i=['KeyZ','KeyX','KeyC','KeyV'].indexOf(e.code);if(i>=0&&heldSamplerKeys.delete(e.code))samplerUI?.release(i,'keyboard');});
window.addEventListener('blur',()=>{decks.forEach(deck=>{deck.releaseHotCue?.();deck.releaseCue?.();});engine.decks.forEach(deck=>deck.endNudge());heldSamplerKeys.clear();for(let i=0;i<4;i++)samplerUI?.release(i);});
document.addEventListener('visibilitychange',()=>{if(document.hidden){decks.forEach(deck=>{deck.releaseHotCue?.();deck.releaseCue?.();});engine.decks.forEach(deck=>deck.endNudge());}});
window.addEventListener('beforeunload',e=>{if(recorder||recordingStarting||recordingFilePicking||recordingUrl){e.preventDefault();e.returnValue='';}});


let restoringSession=false,sessionDirty=false,lastRecoveryFingerprint='';
const sessionRecovery=new SessionRecovery(typeof localStorage==='undefined'?null:localStorage);
const restoreSessionButton=document.createElement('button');
restoreSessionButton.id='restore-session';restoreSessionButton.type='button';
restoreSessionButton.className='quiet';restoreSessionButton.textContent='RESTORE SET';
restoreSessionButton.title='Restore the last saved deck and mixer positions. Playback never resumes automatically.';
restoreSessionButton.setAttribute('aria-label','Restore last saved DJ session');
restoreSessionButton.disabled=true;
document.querySelector('.top-actions').append(restoreSessionButton);

function saveRecoveryPoint(){
  if(!sessionDirty||restoringSession)return;
  const state=captureSession(decks,engine,document);
  if(!state)return;
  const fingerprint=JSON.stringify(state);
  if(fingerprint===lastRecoveryFingerprint)return;
  if(sessionRecovery.save(state)){
    lastRecoveryFingerprint=fingerprint;
    restoreSessionButton.disabled=false;
  }
}
restoreSessionButton.onclick=action(async()=>{
  if(restoringSession||recorder||recordingStarting||recordingFilePicking||engine.decks.some(deck=>deck.playing) || decks.some(deck=>deck.loading)){
    notify('Pause all decks, wait for track loading and stop recording before restoring a saved set.');return;
  }
  const snapshot=sessionRecovery.read();
  if(!snapshot){notify('No valid saved session is available.');restoreSessionButton.disabled=true;return;}
  restoringSession=true;restoreSessionButton.disabled=true;
  let restored=0,unavailable=0;
  try {
    engine.stopTempoFollow();
    // The audio files already live in the IndexedDB library. Do not store them
    // in localStorage or silently reload them from arbitrary filesystem paths.
    for(let i=0;i<decks.length;i++){
      const saved=snapshot.decks[i];if(!saved)continue;
      const track=tracks.find(t=>t.id===saved.trackId);
      if(!track||( !track.seed&&!track.blob)){unavailable++;continue;}
      try {
        await loadTrack(track,i);
        if(decks[i].track!==track)throw new Error('Track could not be loaded');
        const audio=engine.decks[i],root=decks[i].root,controls=saved.controls;
        // Key lock is changed only while paused and before tempo is applied.
        if(audio.keyLocked!==saved.keyLocked)await audio.setKeyLock(saved.keyLocked);
        $('.key-lock',root).classList.toggle('active',audio.keyLocked);
        $('.key-lock',root).setAttribute('aria-pressed',String(audio.keyLocked));
        setTempo(i,(saved.rate-1)*100);
        if(saved.loop&&saved.loop.end<=audio.buffer.duration)
          audio.setLoopRegion(saved.loop,{restart:true});
        audio.seek(Math.min(saved.position,audio.buffer.duration));
        audio.setCue(saved.cueEnabled);
        $('.pfl',root).classList.toggle('active',saved.cueEnabled);
        $('.pfl',root).setAttribute('aria-pressed',String(saved.cueEnabled));
        for(const name of ['high','mid','low','filter','volume']){
          const input=document.querySelector(`#${name}-${decks[i].id}`);
          input.value=controls[name];input.oninput?.({target:input});
        }
        for(const [name,value] of [['fx-echo',controls.fxEcho],['fx-room',controls.fxRoom]]){
          const input=$(`.${name}`,root);input.value=value;input.oninput?.({target:input});
        }
        // Loading is always paused; recordings, follows, and output device IDs
        // are intentionally not restored from a crash snapshot.
        restored++;
      }catch(error){unavailable++;console.error('Session recovery failed for deck',decks[i].id,error);}
    }
    const mix=snapshot.mixer;
    $('#sync-master').value=mix.syncLeader;
    for(let i=0;i<decks.length;i++){
      const assignment=$(`#assignment-${decks[i].id}`);
      assignment.value=mix.assignments[i];assignment.onchange?.({target:assignment});
    }
    for(const [id,value] of [['#crossfade',mix.crossfade],['#master',mix.master],['#cue-level',mix.cueLevel],['#cue-mix',mix.cueMix]]){
      const input=$(id);if(!input)continue;input.value=value;input.oninput?.({target:input});
    }
  }finally {
    restoringSession=false;
    // A partial restore must not replace the only complete checkpoint.
    // Retry remains available; loading a new track explicitly starts a new set.
    if(restored && !unavailable){sessionDirty=true;lastRecoveryFingerprint='';saveRecoveryPoint();}
    else if(unavailable){sessionDirty=false;lastRecoveryFingerprint='';}
    restoreSessionButton.disabled=!sessionRecovery.read();
  }
  notify(`Restored ${restored} deck(s), paused. ${unavailable?unavailable+' track(s) unavailable or failed to load.':'Press Play when ready.'}`);
});
window.setInterval(saveRecoveryPoint,5000);
window.addEventListener('pagehide',saveRecoveryPoint);
window.addEventListener('beforeunload',saveRecoveryPoint);

renderDecks();
mountTrackLabels();
mountTempoRanges();
mountCruise();
fluxUI=decks.map((entry,index)=>mountFluxReverse({root:entry.root,letter:entry.id.toUpperCase(),
  getDeck:()=>engine.decks[index],getCues:()=>entry.track?.cues,onError:fail,
  cueColorNames:Object.keys(CUE_COLORS),getCueColor:i=>entry.track?.cueColors?.[i]||'',
  onCueColor:async(i,name)=>{
    const track=entry.track;if(!track)return 'Load a track first.';
    if(track.cues[i]==null)return `Save Hot Cue ${i+1} first.`;
    track.cueColors??=[];track.cueColors[i]=name||null;await persist(track);
    decks.filter(deck=>deck.track===track).forEach(updatePads);
    return `Hot Cue ${i+1} color ${name||'cleared'}.`;
  },
  onKeySync:()=>{
    const leaderIndex=decks.findIndex(deck=>deck.id===$('#sync-master').value),leader=decks[leaderIndex];
    if(leaderIndex===index)return 'This deck is the sync leader; pick another leader.';
    if(!entry.track||!leader?.track)return 'Load tracks on this deck and on the sync leader.';
    const audio=engine.decks[leaderIndex],deck=engine.decks[index];
    const heard=audio.keyLocked?audio.keyShift:Math.round(12*Math.log2(audio.rate));
    const target=transposeKey(musicalKey(leader.track),heard),shift=target&&keySyncShift(target,musicalKey(entry.track));
    if(shift==null)return 'Both tracks need a recognized musical key.';
    deck.setKeyShift(shift);
    return shift?`Key synced: ${shift>0?'+':''}${shift} semitones to ${target}.`:`Already in key with ${target}.`;
  },
  getSlice:i=>{
    const deck=engine.decks[index],track=entry.track;if(!track?.bpm||!deck?.buffer)return null;
    // Eight one-beat slices of the current two-bar phrase.
    const position=deck.position(),grid=trackGrid(track,position),beat=60/grid.bpm;
    const start=grid.anchor+Math.floor((position-grid.anchor)/(beat*8))*beat*8+i*beat;
    return start>=0&&start+beat<=deck.buffer.duration?{start,end:start+beat}:null;
  },
  getBeatSeconds:()=>{const deck=engine.decks[index];return entry.track?.bpm?60/(entry.track.bpm*deck.rateAtTime(engine.ctx?.currentTime??0)):.5;},
  onLoadCue:async(clear,field='loadCue')=>{
    const deck=engine.decks[index],track=entry.track;if(!track||!deck?.buffer)return null;
    const name={loadCue:'Load cue',fadeIn:'Fade-in',fadeOut:'Fade-out'}[field];
    track[field]=clear?null:deck.position();await persist(track);
    return clear?`${name} cleared.`:`${name} saved at ${track[field].toFixed(2)}s.`;
  },
  getRoll:beats=>{const deck=engine.decks[index];return entry.track&&deck?.buffer?beatLoopForTrack(entry.track,deck.position(),beats,deck.buffer.duration,{quantize:!!entry.track.quantize}):null;}}));
let cueEditStore;try{cueEditStore=new CueEditStore(localStorage);}catch{cueEditStore=new CueEditStore();}
flipUI=decks.map((entry,index)=>mountCueEdits({root:entry.root,letter:entry.id.toUpperCase(),
  getDeck:()=>engine.decks[index],getTrack:()=>entry.track,store:cueEditStore,onError:fail}));
mixerModelsUI=mountMixerModels({document,engine,ensureAudio:()=>engine.init(),onError:fail});
masterMaxUI=mountMasterMaximizer({document,engine,ensureAudio:()=>engine.init(),onError:fail});
engine.onGraphReady=()=>{
  mixerModelsUI?.apply();masterMaxUI?.apply();
};
// If another supported entry point already initialized Web Audio, restore now.
if(engine.ctx)engine.onGraphReady();
decks.forEach((entry,index)=>mountTraktorFxPanel({
  root:entry.root,letter:entry.id.toUpperCase(),ensureAudio:()=>engine.init(),
  getRack:()=>engine.decks[index]?.traktorFx,notify,onError:fail
}));
mountSeratoFxReference({document,onError:fail});
decks.forEach((entry,index)=>{
  mountRekordboxFxPanel({root:entry.root,letter:entry.id.toUpperCase(),
    ensureAudio:()=>engine.init(),getRack:()=>engine.decks[index]?.rekordboxFx,
    notify,onError:fail});
  mountCueAssistant({root:entry.root,letter:entry.id.toUpperCase(),
    getTrack:()=>entry.track,getLibraryTracks:()=>tracks,
    onApplied:async track=>{
      decks.filter(deck=>deck.track===track).forEach(deck=>{
        updatePads(deck);refreshMemory(deck);
      });
      if(!await persist(track))throw Error('Cue changes could not be saved to browser storage. Keep a backup.');
    },notify,onError:fail});
});
samplerUI=mountSampler({engine,getTracks:()=>tracks,decodeTrack,notify,onError:fail,
  getClock:()=>{
    const index=decks.findIndex(d=>d.id===$('#sync-master').value);
    const leader=decks[index],audioDeck=engine.decks[index];
    if(!leader?.track?.bpm||!audioDeck?.playing||!engine.ctx)return null;
    const now=engine.ctx.currentTime,position=audioDeck.positionAtTime(now),grid=trackGrid(leader.track,position);
    const rate=audioDeck.rateAtTime(now),sourceBpm=grid.bpm||leader.track.bpm;
    const downbeat=grid.anchor-(gridBeatInBar(leader.track,position)-1)*60/sourceBpm;
    return {bpm:sourceBpm*rate,downbeatTime:now-(position-downbeat)/rate};
  }});
patternUI=mountPatternPlayer({document,engine,ensureAudio:()=>engine.init(),
  getMasterClock:()=>{
    const index=decks.findIndex(d=>d.id===$('#sync-master').value);
    const leader=decks[index],audioDeck=engine.decks[index];
    if(!leader?.track?.bpm||!audioDeck?.playing||!engine.ctx)return null;
    const position=audioDeck.position(),grid=trackGrid(leader.track,position);
    const rate=audioDeck.rateAtTime(engine.ctx.currentTime);
    const bpm=(grid.bpm||leader.track.bpm)*rate;
    if(!Number.isFinite(bpm)||bpm<40||bpm>300)return null;
    return {bpm,phaseTime:engine.ctx.currentTime-(position-grid.anchor)/rate};
  },notify,onError:fail});
mountStemStage({engine,notify,onError:fail});
decks.forEach((d,index)=>{d.stemsUI=mountDeckStems({root:d.root,letter:d.id,getDeck:()=>engine.decks[index],ensureAudio:()=>engine.init(),decode:decodeStemAudio,notify,onError:fail,getTrack:()=>d.track,onStems:()=>{
  const track=d.track,buffer=engine.decks[index].stems?.buffer;if(!track||!buffer)return;
  track.vocals=estimateVocals(buffer.getChannelData(0),buffer.sampleRate);persist(track).catch(fail);
}});if(!d.track)d.root.querySelectorAll('.deck-stems button,.deck-stems input').forEach(e=>e.disabled=true);});
mountMidi({beforeConnect:()=>engine.init(),notify,onError:fail,
  getMasterTempo:()=>{
    const index=decks.findIndex(d=>d.id===$('#sync-master').value);
    const entry=decks[index],audio=engine.decks[index];
    if(!engine.ctx||!entry?.track?.bpm||!audio?.playing)return null;
    const position=audio.position(),grid=trackGrid(entry.track,position);
    const bpm=(grid.bpm||entry.track.bpm)*audio.rateAtTime(engine.ctx.currentTime);
    return Number.isFinite(bpm)&&bpm>=40&&bpm<=300?bpm:null;
  }
});
try { db=await openDb(); tracks=await dbTask('readonly',s=>s.getAll());for(const track of tracks)recordVersions.set(track.id,track.revision??null); }
catch { db?.close(); db=null; notify('Local storage is unavailable. Your library will last for this session.'); }
for(const demo of demos) if(!tracks.some(t=>t.id===demo.id))tracks.push({...demo,cues:Array(16).fill(null),favorite:false});
tracks.forEach(track=>{track.cues=Array.from({length:Math.max(16,track.cues?.length||0)},(_,i)=>track.cues?.[i]??null);migrateLegacyHotLoops(track);});
crateUI=mountCrates({getTracks:()=>tracks,getView:()=>view,setView:value=>{view=value;sort='default';},onChange:renderLibrary,notify,onError:fail});
m3uUI=mountM3ULibrary({document,getTracks:()=>tracks,
  importPlaylist:playlist=>crateUI.importPlaylists([playlist]),onError:fail});
rekordboxUI=mountRekordbox({getTracks:()=>tracks,getPlaylists:()=>crateUI.snapshot().crates,importLibrary:async library=>{
  if (importing) throw new Error('Wait for the current audio import.');
  if (!db) throw new Error('Persistent storage is unavailable; XML import was not applied.');
  importing=true;
  try {
    const added=library.tracks.filter(t=>!tracks.some(existing=>existing.id===t.id));
    if(tracks.length+added.length>5003)throw new Error('Library limit is 5000 imported tracks.');
    // Another tab may have created the same track since this session loaded.
    // add() aborts the whole transaction on conflict instead of overwriting it.
    try {await dbTask('readwrite',store=>{let request;for(const t of added)request=store.add(metadata(t));return request||store.count();});}
    catch(error){if(error?.name==='ConstraintError')throw new Error('A track was added in another session. Reload the library and retry; no tracks were overwritten.');throw error;}
    for(const track of added)recordVersions.set(track.id,null);
    tracks.push(...added);view='all';renderLibrary();
    let playlistMessage='';
    try {await crateUI.importPlaylists(library.playlists);playlistMessage=`${library.playlists.length} playlists imported.`;}
    catch(e){playlistMessage=`Tracks saved, but playlists were not imported: ${e.message}`;}
    renderLibrary();return `${added.length} new tracks saved; ${library.tracks.length-added.length} existing tracks kept. ${playlistMessage} Link audio below.`;
  }finally{importing=false;}
},linkAudio});
async function linkAudio(id,file){
  if(importing)throw new Error('Wait for the current import.');
  if(!db)throw new Error('Persistent storage is unavailable.');
  const track=tracks.find(t=>t.id===id);
  if(!track||!isMissing(track))throw new Error('Select a track with missing audio.');
  if(file.size>MAX_AUDIO_FILE_BYTES)throw new Error('Maximum audio file size is 256 MiB.');
  importing=true;
  try{
    await engine.init();const buffer=await decodeAudio(engine.ctx,await file.arrayBuffer());
    if(track.duration&&Math.abs(buffer.duration-track.duration)>2)throw new Error('Audio duration differs from XML by more than 2 seconds. Select the matching file.');
    const updated={...track,blob:file,art:track.art||await coverFromAudio(await file.arrayBuffer()),duration:buffer.duration,peaks:await waveformBufferAsync(buffer),waveformVersion:2,cues:track.cues.map((c,i)=>c!==null&&c<buffer.duration&&(!track.hotLoops?.[i]||track.hotLoops[i].end<=buffer.duration)?c:null),hotLoops:(track.hotLoops||[]).map(loop=>loop&&loop.end<=buffer.duration?loop:null),gridAnchor:track.gridAnchor<buffer.duration?track.gridAnchor:0};
    await writeTrack(track,metadata(updated));Object.assign(track,updated);renderLibrary();
    return `Linked ${file.name} to ${track.title}. Audio saved in this browser.`;
  }finally{importing=false;}
}
mountFullBackup({
  getDatabase:()=>db,getStorage:()=>localStorage,
  isBusy:()=>importing,setBusy:state=>{importing=state;},
  canRestore:()=>!decks.some(d=>d.track||d.loading)&&
    !engine.decks.some(deck=>deck.playing),
  onRestored:async()=>window.location.reload(),
  notify
});
rbxMetadataUI=mountRekordboxMetadataEditor({document,getTracks:()=>tracks,readCover:file=>thumbnail(file),
  onExport:async track=>{
    if(!track.blob)throw new Error('This track has no audio file in the library.');
    const data=writeId3(await track.blob.arrayBuffer(),track);
    const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([data],{type:'audio/mpeg'}));
    link.download=`${String(track.title).replace(/[^\p{L}\p{N} ._-]+/gu,' ').trim()||'track'}.mp3`;link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  },
  onSave:async(track,values,forced=[])=>{
    const edits={...values,id3EditedFields:editedId3Fields(track,values,forced)};
    if(!await persist({...track,...edits}))throw Error('Metadata save failed; previous saved tags were preserved');
    Object.assign(track,edits);renderLibrary();
  },onError:fail});
mountRelocate();
cueBankUI=mountHotCueBanks({document,storage:localStore,getTracks:()=>tracks,getDecks:()=>DECK_IDS.map(id=>id.toUpperCase()),
  capture:index=>{
    const track=decks[index]?.track,deck=engine.decks[index];
    if(!track)throw new Error('Load a track on that deck first.');
    const loop=deck.loop;
    return {trackId:track.id,start:loop?loop.start:deck.position(),end:loop?loop.end:null};
  },
  recall:async(index,track,slot)=>{
    if(!track)return;
    if(decks[index].track!==track&&!await loadTrack(track,index))return;
    const deck=engine.decks[index];
    if(slot.start>=deck.buffer.duration||slot.end!==null&&slot.end>deck.buffer.duration)throw new Error('Stored point is outside this audio.');
    const playing=deck.playing;
    recallMemory(deck,{start:slot.start,end:slot.end});decks[index].loops=0;
    if(playing)await toggle(index);
  },onError:fail});
previewUI=mountPreviewDeck({document,engine,getTracks:()=>tracks,
  decodeTrack,ensureAudio:()=>engine.init(),notify,onError:fail});
smartUI=mountSmartPlaylists({document,getTracks:()=>tracks,onChange:renderLibrary,onError:fail});
suggestionsUI=mountRekordboxSuggestions({document,getTracks:()=>tracks,
  getDeckTracks:()=>decks.map(d=>d.track),
  getPlaylists:()=>crateUI?.snapshot().crates||[],
  onLoad:(track,index)=>loadTrack(track,index),storage:localStorage,onError:fail});

mountRekordboxLocalModes({document,getTracks:()=>tracks,
  getPlaylists:()=>crateUI?.snapshot().crates||[],
  getDeckState:id=>{
    const index=DECK_IDS.indexOf(id),audio=engine.decks[index];
    if(!audio||!decks[index]?.track||!engine.ctx)return null;
    return {playing:audio.playing,position:audio.position(),
      rate:audio.rateAtTime(engine.ctx.currentTime)};
  },onError:fail});

remixUI=mountRemixGrid({document,engine,getTracks:()=>tracks,
  getDeckTrack:index=>decks[index]?.track||null,decodeTrack,
  ensureAudio:()=>engine.init(),onError:fail});
scratchBanksUI=mountScratchBanks({document,getTracks:()=>tracks,
  getDeckTrack:index=>decks[index]?.track||null,getDeck:index=>engine.decks[index],
  loadTrack,ensureAudio:()=>engine.init(),onError:fail});
engine.onDeckEnded=audioDeck=>{
  const index=engine.decks.indexOf(audioDeck);
  if(index>=0)scratchBanksUI?.onDeckEnded(index);
};
// Cross-engine guard: stop ALL Web Audio sources before WASAPI starts.
// Registered only after source controllers are constructed (no TDZ risk).
window.addEventListener('vector-native-pause',()=>{
  engine.decks.forEach(deck=>deck.pause());
  samplerUI?.stopAll();
  patternUI?.stopAll();
  previewUI?.stop();
  remixUI?.stopAll();
  fluxUI.forEach(ui=>ui.release());
});
renderLibrary();restoreSessionButton.disabled=!sessionRecovery.read();requestAnimationFrame(frame);


