import {ScratchBankStore,ScratchBankSession,SCRATCH_BANK_COUNT,SCRATCH_PADS,
  scratchStartPosition} from './serato-scratch-banks.js';

// An independently designed Scratch Banks workflow, based on documented
// Serato controls. Does not read or write Serato library databases.
export function mountScratchBanks({document:doc=document,getTracks,getDeckTrack,getDeck,
  loadTrack,ensureAudio=async()=>{},onError=()=>{}}){
  if(!getTracks||!getDeckTrack||!getDeck||!loadTrack)
    throw Error('Scratch Banks require local tracks and real deck transports');
  const library=doc.querySelector('.library');
  if(!library)throw Error('A library is required for Scratch Banks');
  let storage=null;try{storage=doc.defaultView?.localStorage??null;}catch{}
  const store=new ScratchBankStore(storage),session=new ScratchBankSession();
  let bank=0,pad=0,busy=false,disposed=false;
  const root=doc.createElement('details');root.className='vector-scratch-banks';
  root.id='vector-scratch-banks';
  root.innerHTML='<summary>SCRATCH BANKS · SERATO-INSPIRED PERFORMANCE</summary>'+
    '<p>Quick-load local tracks to A/B. This is VECTOR\'s original bank format. Loading requires the target deck to be paused. Shift-click a pad to restore the previous track; it never interrupts a playing deck.</p>'+
    '<div class="scratch-toolbar"><label>BANK <select id="scratch-bank">'+
    Array.from({length:SCRATCH_BANK_COUNT},(_,i)=>'<option value="'+i+'">BANK '+(i+1)+'</option>').join('')+
    '</select></label><label>EDIT PAD <select id="scratch-edit-pad">'+
    Array.from({length:SCRATCH_PADS},(_,i)=>'<option value="'+i+'">PAD '+(i+1)+'</option>').join('')+
    '</select></label><button id="scratch-export" type="button">EXPORT JSON</button>'+
    '<button id="scratch-import" type="button">IMPORT JSON</button></div>'+
    '<div class="scratch-decks">'+['A','B'].map((letter,index)=>
      '<div class="scratch-deck"><h3>DECK '+letter+' <small>LOAD TO '+letter+'</small></h3>'+
      '<div class="scratch-pads">'+Array.from({length:SCRATCH_PADS},(_,i)=>
        '<button type="button" class="scratch-pad" data-deck="'+index+'" data-pad="'+i+
        '" aria-label="Scratch Bank pad '+(i+1)+' load to deck '+letter+
        '"><span>'+String(i+1).padStart(2,'0')+'</span><small>EMPTY</small></button>').join('')+
      '</div><button type="button" class="scratch-restore" data-deck="'+index+
      '">↶ RESTORE PREVIOUS DECK '+letter+'</button></div>').join('')+'</div>'+
    '<div class="scratch-editor"><label>TRACK <select id="scratch-track" aria-label="Scratch Bank assigned track"></select></label>'+
    '<label>START <select id="scratch-start"><option value="-1">TRACK START</option>'+
    Array.from({length:16},(_,i)=>'<option value="'+i+'">HOT CUE '+String(i+1).padStart(2,'0')+'</option>').join('')+
    '</select></label><label><input type="checkbox" id="scratch-keylock"> KEY LOCK</label>'+
    '<label><input type="checkbox" id="scratch-repeat"> REPEAT TRACK</label>'+
    '<button type="button" id="scratch-assign">ASSIGN PAD</button>'+
    '<button type="button" id="scratch-clear">CLEAR PAD</button></div>'+
    '<textarea id="scratch-json" aria-label="VECTOR Scratch Banks JSON" placeholder="Export or import references; audio stays local."></textarea>'+
    '<output id="scratch-status" role="status" aria-live="polite">Assign a local song to a pad, then click to load it. Shift-click restores the previously loaded track.</output>';
  library.before(root);
  const $=selector=>root.querySelector(selector),$$=selector=>[...root.querySelectorAll(selector)];
  const status=message=>{$('#scratch-status').textContent=String(message);};
  function refresh(){
    if(disposed)return;
    const selected=$('#scratch-track').value,selector=$('#scratch-track');
    selector.replaceChildren();
    for(const track of getTracks()){
      const option=doc.createElement('option');option.value=track.id;
      option.textContent=track.title+' · '+(track.artist||'');
      option.disabled=!track.blob&&!track.seed;
      selector.append(option);
    }
    if(getTracks().some(t=>t.id===selected))selector.value=selected;
    const assigned=store.get(bank,pad);
    const buttons=$$('.scratch-pad');
    for(const button of buttons){
      const slot=store.get(bank,Number(button.dataset.pad));
      const song=slot&&getTracks().find(t=>t.id===slot.trackId);
      button.querySelector('small').textContent=slot?(song?.title||'MISSING TRACK'):'EMPTY';
      button.classList.toggle('assigned',!!slot);
      button.classList.toggle('selected',Number(button.dataset.pad)===pad);
      button.disabled=busy;
      button.setAttribute('aria-busy',String(busy));
      button.title=slot?'Click to load. Shift-click to restore previous; Alt-click to edit.':'Click to choose this pad for assignment';
    }
    $('#scratch-assign').disabled=busy||!getTracks().some(t=>t.blob||t.seed);
    $('#scratch-clear').disabled=busy||!assigned;
    $$('.scratch-restore').forEach(button=>{
      const index=Number(button.dataset.deck);
      button.disabled=busy||!session.restore(index);
    });
  }
  function selectPad(index){
    if(!Number.isInteger(index)||index<0||index>=SCRATCH_PADS)return;
    pad=index;
    $('#scratch-edit-pad').value=String(index);
    const assignment=store.get(bank,pad);
    if(assignment){
      $('#scratch-track').value=assignment.trackId;
      $('#scratch-start').value=String(assignment.cueIndex);
      $('#scratch-keylock').checked=assignment.keyLock;
      $('#scratch-repeat').checked=assignment.repeat;
    }else{
      $('#scratch-start').value='-1';
      $('#scratch-keylock').checked=false;
      $('#scratch-repeat').checked=false;
    }
    refresh();
  }
  function assign(){
    try{
      const track=getTracks().find(t=>t.id===$('#scratch-track').value);
      if(!track||!track.blob&&!track.seed)throw Error('Link original audio before assigning Scratch Bank track');
      const assignment={trackId:track.id,cueIndex:Number($('#scratch-start').value),
        keyLock:$('#scratch-keylock').checked,repeat:$('#scratch-repeat').checked};
      scratchStartPosition(track,assignment);
      store.set(bank,pad,assignment);
      selectPad(pad);
      status('Assigned '+track.title+' to Scratch Bank '+(bank+1)+' / pad '+(pad+1)+'.');
    }catch(error){status(error.message);onError(error);}
  }
  async function load(index,padNumber){
    if(busy)return false;
    const assignment=store.get(bank,padNumber);
    if(!assignment){selectPad(padNumber);status('Choose a local track and assign this empty pad.');return false;}
    const track=getTracks().find(t=>t.id===assignment.trackId);
    if(!track||!track.blob&&!track.seed){
      status('Source audio is missing. Re-link the original music file.');return false;
    }
    let start;
    try{start=scratchStartPosition(track,assignment);}
    catch(error){status(error.message);onError(error);return false;}
    busy=true;refresh();
    try{
      // On fresh page loads AudioEngine.decks are created by init(), not at mount.
      await ensureAudio();
      const deck=getDeck(index),was=getDeckTrack(index),previousPosition=deck?.position?.()??0;
      if(!deck||deck.playing){status('Pause deck '+(index===0?'A':'B')+' before Scratch Bank loading.');return false;}
      const loaded=await loadTrack(track,index,{scratchBank:true});
      if(loaded!==true)throw Error('Scratch track was not loaded, source deck is unchanged');
      // Decode has already replaced the deck. Preserve its restore point
      // before optional key-lock work can fail, but do not arm repeat yet.
      session.load(index,{...assignment,repeat:false},was?{trackId:was.id,position:previousPosition}:null);
      try{
        if(deck.keyLocked!==assignment.keyLock)
          await deck.setKeyLock(assignment.keyLock);
        if(!session.activeFor(index,getDeckTrack(index)?.id)||deck.playing)
          throw Error('Deck changed or started playing during Scratch Bank setup');
        deck.seek(start);
        session.load(index,assignment,null);
      }catch(error){
        status('Scratch audio loaded, but setup was incomplete: '+error.message+
          '. Pause the deck to restore its previous track.');
        onError(error);return false;
      }
      status('Loaded '+track.title+' into deck '+(index===0?'A':'B')+
        ' at '+start.toFixed(2)+'s. Press PLAY to scratch.');
      return true;
    }catch(error){status(error.message);onError(error);return false;}
    finally{busy=false;refresh();}
  }
  async function restore(index){
    if(busy)return false;
    const previous=session.restore(index);
    if(!previous){status('No previous track to restore for deck '+(index===0?'A':'B')+'.');return false;}
    const song=getTracks().find(t=>t.id===previous.trackId);
    if(!song||!song.seed&&!song.blob){status('The previous track is missing its linked audio.');return false;}
    busy=true;refresh();
    try{
      await ensureAudio();
      const deck=getDeck(index);
      if(!deck||deck.playing){status('Pause the deck before restoring its previous track.');return false;}
      if(!session.activeFor(index,getDeckTrack(index)?.id)){
        session.reset(index);status('Scratch session changed; previous track restore canceled.');return false;
      }
      if(await loadTrack(song,index,{scratchBank:true})!==true)throw Error('Could not restore previous track');
      deck.seek(Math.min(Math.max(0,previous.position),deck.buffer.duration-.01));
      session.reset(index);
      status('Restored '+song.title+' to deck '+(index===0?'A':'B')+'.');
      return true;
    }catch(error){status(error.message);onError(error);return false;}
    finally{busy=false;refresh();}
  }
  function onExternalDeckLoad(index){
    // An ordinary library load starts a new session. Never restore a stale
    // pre-scratch track after the user intentionally loaded a different song.
    session.reset(index);
    refresh();
  }
  function onDeckEnded(index){
    const track=getDeckTrack(index);
    const assignment=track&&session.activeFor(index,track.id);
    if(!assignment?.repeat)return false;
    const deck=getDeck(index);
    if(!deck?.buffer||deck.playing)return false;
    try{
      deck.seek(scratchStartPosition(track,assignment));deck.play();
      status('Repeating Scratch Bank track on deck '+(index===0?'A':'B')+'.');
      return true;
    }catch(error){onError(error);return false;}
  }
  $('#scratch-bank').onchange=e=>{bank=Number(e.target.value);selectPad(0);};
  $('#scratch-edit-pad').onchange=e=>selectPad(Number(e.target.value));
  $('#scratch-assign').onclick=assign;
  $('#scratch-clear').onclick=()=>{
    try{store.set(bank,pad,null);selectPad(pad);status('Cleared pad; local audio is unchanged.');}
    catch(error){status(error.message);onError(error);}
  };
  $('#scratch-export').onclick=()=>{$('#scratch-json').value=store.exportJson();status('Copy the JSON. Track references do not include audio files.');};
  $('#scratch-import').onclick=()=>{
    try{store.importJson($('#scratch-json').value);selectPad(0);status('Imported validated bank references. Relink missing tracks before playback.');}
    catch(error){status(error.message);onError(error);}
  };
  $$('.scratch-pad').forEach(button=>button.onclick=e=>{
    const index=Number(button.dataset.deck),number=Number(button.dataset.pad);
    if(e.shiftKey){restore(index).catch(onError);return;}
    if(e.altKey){selectPad(number);return;}
    if(!store.get(bank,number)){selectPad(number);return;}
    load(index,number).catch(onError);
  });
  $$('.scratch-restore').forEach(button=>button.onclick=()=>restore(Number(button.dataset.deck)).catch(onError));
  selectPad(0);
  return {element:root,store,session,refresh,load,restore,onDeckEnded,onExternalDeckLoad,selectPad,
    destroy:()=>{disposed=true;root.remove();}};
}
