// Traktor-inspired browser Preview Deck for local music only.
// Uses a distinct Web Audio PFL output. Never pauses/reloads the four live decks.
export function mountPreviewDeck({document:doc=document,engine,getTracks,
  decodeTrack,ensureAudio,notify=()=>{},onError=()=>{}}){
  if(!engine||typeof getTracks!=='function'||typeof decodeTrack!=='function'||typeof ensureAudio!=='function')
    throw Error('Preview Deck requires a library and audio engine');
  const library=doc.querySelector('.library');
  if(!library)throw Error('Library section is unavailable');
  if(doc.querySelector('#vector-preview-deck'))throw Error('Preview Deck already mounted');
  const element=doc.createElement('section');
  element.id='vector-preview-deck';element.className='vector-preview-deck';
  element.setAttribute('aria-label','Local preview track player, headphones only');
  element.innerHTML='<div class="preview-heading"><strong>PREVIEW DECK</strong><span>LOCAL AUDIO · HEADPHONES / PFL ONLY</span></div>'+
    '<div class="preview-controls">'+
    '<label>TRACK <select id="preview-track" aria-label="Choose track to preview"></select></label>'+
    '<button type="button" id="preview-play" aria-pressed="false">▶ PREVIEW</button>'+
    '<button type="button" id="preview-stop">■ STOP</button>'+
    '<label>VOLUME <input id="preview-level" type="range" min="0" max="1" step=".01" value=".6" aria-label="Preview headphone volume"></label>'+
    '<label class="preview-seek-wrap">POSITION <input id="preview-position" type="range" min="0" max="1000" step="1" value="0" aria-label="Preview playback position"></label>'+
    '<output id="preview-clock">00:00 / 00:00</output></div>'+
    '<p class="preview-tip">Preview is excluded from the master mix and recording. To hear it, enable split headphones or two separate outputs in Audio settings. Browser audio devices and permissions still apply.</p>'+
    '<output id="preview-status" role="status" aria-live="polite">Select a local track and press Preview.</output>';
  library.before(element);
  const $=s=>element.querySelector(s);
  let loadedId=null,loadedSource=null,pendingSource=null,selectedId=null,loading=false,generation=0,timer=null,disposed=false;
  // Library metadata can change without altering audio; relinking the same ID cannot.
  const sourceOf=track=>({id:track.id,blob:track.blob,seed:track.seed});
  const matches=(source,track)=>!!source&&!!track&&source.id===track.id&&
    source.blob===track.blob&&source.seed===track.seed;
  const currentTrack=()=>getTracks().find(track=>track.id===$('#preview-track').value);
  const isCurrent=(current,source)=>!disposed&&current===generation&&matches(source,currentTrack());
  const clock=t=>{
    const n=Math.max(0,Math.floor(Number.isFinite(t)?t:0));
    return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
  };
  const status=message=>{$('#preview-status').textContent=message;};
  const stopTimer=()=>{
    if(timer!==null){doc.defaultView.clearInterval(timer);timer=null;}
  };
  function render(){
    if(disposed)return;
    const preview=engine.preview,playing=!!preview?.playing;
    $('#preview-play').textContent=playing?'Ⅱ PAUSE':'▶ PREVIEW';
    $('#preview-play').setAttribute('aria-pressed',String(playing));
    const own=preview?.id===$('#preview-track').value&&matches(loadedSource,currentTrack());
    const duration=(own?preview?.buffer?.duration:null)||
      getTracks().find(t=>t.id===$('#preview-track').value)?.duration||0;
    const position=own?preview.position():0;
    if(!$('#preview-position').matches(':active'))
      $('#preview-position').value=String(Math.round(duration?position/duration*1000:0));
    $('#preview-clock').textContent=clock(position)+' / '+clock(duration);
    $('#preview-play').disabled=loading||!$('#preview-track').value;
  }
  function tick(){render();if(!engine.preview?.playing)stopTimer();}
  function startTimer(){
    if(timer===null)timer=doc.defaultView.setInterval(tick,120);
  }
  function stop(){
    generation++;engine.preview?.stop();stopTimer();render();
    status('Preview stopped. Decks A–D and master mix are unchanged.');
  }
  function refresh(){
    if(disposed)return;
    const value=$('#preview-track').value||selectedId;
    const tracks=getTracks();
    const select=$('#preview-track');
    select.replaceChildren();
    for(const track of tracks){
      const option=doc.createElement('option');
      option.value=String(track.id);option.textContent=track.title+' · '+(track.artist||'');
      option.disabled=!track.blob&&!track.seed;
      select.append(option);
    }
    if(tracks.some(x=>x.id===value))select.value=value;
    selectedId=select.value;
    const selected=currentTrack();
    if((pendingSource&&!matches(pendingSource,selected))||
       (loadedSource&&!matches(loadedSource,selected))){
      stop();loadedId=null;loadedSource=null;pendingSource=null;
      status('Preview audio changed in the Collection. Press Preview to load the selected audio.');
    }
    if(tracks.length&&!tracks.some(track=>track.seed||track.blob))
      status('Link the original audio file before previewing XML-only tracks.');
    render();
  }
  $('#preview-track').onchange=()=>{
    selectedId=$('#preview-track').value;stop();loadedId=null;loadedSource=null;
    status('Track selected. Press Preview to load without affecting the main decks.');
  };
  $('#preview-level').oninput=()=>{
    engine.preview?.setVolume(Number($('#preview-level').value));
  };
  $('#preview-position').onchange=()=>{
    const deck=engine.preview;
    if(!deck?.buffer||loadedId!==$('#preview-track').value||!matches(loadedSource,currentTrack()))return;
    deck.seek(Number($('#preview-position').value)/1000*deck.buffer.duration);
    render();
  };
  $('#preview-stop').onclick=stop;
  $('#preview-play').onclick=async()=>{
    if(loading||disposed)return;
    const track=getTracks().find(x=>x.id===$('#preview-track').value);
    if(!track){status('Select a track from the local Collection.');return;}
    if(!track.blob&&!track.seed){status('Link the original audio file before previewing this XML track.');return;}
    if(engine.preview?.playing&&matches(loadedSource,track)){
      engine.preview.pause();stopTimer();render();
      status('Preview paused; press Preview to continue.');return;
    }
    if(loadedSource&&!matches(loadedSource,track)){stop();loadedId=null;loadedSource=null;}
    loading=true;const current=++generation,source=sourceOf(track);pendingSource=source;render();
    try{
      await ensureAudio();
      if(!isCurrent(current,source))return;
      if(!matches(loadedSource,track)||!engine.preview?.buffer){
        status('Decoding local audio for Preview…');
        const buffer=await decodeTrack(track);
        if(!isCurrent(current,source))return;
        engine.preview.load(buffer,track.id);loadedId=track.id;loadedSource=source;
        engine.preview.setVolume(Number($('#preview-level').value));
      }
      await ensureAudio();
      if(!isCurrent(current,source))return;
      engine.preview.play();startTimer();
      status('Playing '+track.title+' in PFL only. Master recording is unaffected.');
    }catch(error){if(isCurrent(current,source)){status(error.message);onError(error);}}
    finally{pendingSource=null;loading=false;render();}
  };
  const onPageHide=()=>stop();
  doc.defaultView?.addEventListener('pagehide',onPageHide);
  refresh();
  return{element,refresh,render,stop,destroy:()=>{
    if(disposed)return;stop();disposed=true;
    doc.defaultView?.removeEventListener('pagehide',onPageHide);
    element.remove();
  }};
}
