import {REMIX_STORAGE_KEY,REMIX_MODES,REMIX_CELLS,readRemixSet,validateRemixSet} from './remix-grid.js';
import {trackGrid} from './beatgrid.js';
// Independent sample grid: choose empty cell to assign, click filled cell to
// trigger. Shift+click selects a filled cell to edit. Alt+click clears it.
export function mountRemixGrid({document:doc=document,engine,getTracks,getDeckTrack=()=>null,
  decodeTrack,ensureAudio,onError=()=>{}}){
  if(!engine||!getTracks||!decodeTrack||!ensureAudio)throw Error('Remix Grid requires local audio');
  const anchor=doc.querySelector('.traktor-pattern-player')||doc.querySelector('.sampler');
  if(!anchor)throw Error('Remix Grid needs the sampler shell');
  let storage=null;try{storage=doc.defaultView?.localStorage||null;}catch{}
  let state=readRemixSet(storage),ready=false,selectedSlot=0,selectedCell=0;
  let page=0,pendingLoads=0,resetEpoch=0,disposed=false;
  // Token per sample cell: preparing two different slots is truly independent.
  const cellLoads=new Map();
  const gateOwners=Array(4).fill(null);
  const slotEpoch=Array(4).fill(0);
  const root=doc.createElement('section');
  root.className='traktor-remix-grid';root.id='traktor-remix-grid';
  root.setAttribute('aria-label','VECTOR Remix Deck four by sixteen sample grid');
  root.innerHTML='<header><h2>VECTOR REMIX GRID <small>TRAKTOR PRO 4-INSPIRED · 4 × 16 CELLS</small></h2><p>4 sample slots, loop, gate, one-shot, quantized triggers. VECTOR original format, not NI Remix Set files.</p></header>'+
    '<div class="remix-global"><label>CHANNEL <select id="remix-deck"><option value="0">A</option><option value="1">B</option><option value="2">C</option><option value="3">D</option></select></label>'+
    '<label>QUANTIZE <select id="remix-quantize"><option value="0">OFF</option><option value=".25">1/4 BEAT</option><option value=".5">1/2 BEAT</option><option value="1" selected>1 BEAT</option><option value="2">2 BEATS</option><option value="4">4 BEATS</option></select></label>'+
    '<button id="remix-stop-all" type="button">■ STOP ALL</button><button id="remix-export" type="button">EXPORT SET JSON</button>'+
    '<button id="remix-import" type="button">IMPORT SET JSON</button>'+
    '<label class="remix-page">PAGE <select id="remix-page">'+[0,1,2,3].map(i=>'<option value="'+i+'">'+(i+1)+'</option>').join('')+'</select></label>'+
    '<label>CAPTURE FROM <select id="remix-capture-deck"><option value="0">A</option><option value="1">B</option><option value="2">C</option><option value="3">D</option></select></label>'+
    '<button id="remix-capture" type="button">⏺ CAPTURE TO CELL</button></div>'+
    '<div class="remix-editor"><label>SLOT <select id="remix-slot">'+
    [0,1,2,3].map(i=>'<option value="'+i+'">'+(i+1)+'</option>').join('')+'</select></label>'+
    '<label>CELL <select id="remix-cell">'+
    Array.from({length:REMIX_CELLS},(_,i)=>'<option value="'+i+'">'+(i+1)+'</option>').join('')+'</select></label>'+
    '<label>TRACK <select id="remix-source" aria-label="Remix source track"></select></label>'+
    '<label>START (s) <input id="remix-start" type="number" min="0" step=".01" value="0"></label>'+
    '<label>LENGTH (s) <input id="remix-length" type="number" min=".05" max="30" step=".05" value="2"></label>'+
    '<label>MODE <select id="remix-mode">'+REMIX_MODES.map(m=>'<option>'+m+'</option>').join('')+'</select></label>'+
    '<label><input id="remix-reverse" type="checkbox">REVERSE SAMPLE</label>'+
    '<label>PITCH (st) <input id="remix-pitch" type="number" min="-12" max="12" step="1" value="0" title="Changes speed together with pitch"></label>'+
    '<button id="remix-assign" type="button">＋ LOAD CELL</button>'+
    '<button id="remix-clear" type="button">CLEAR CELL</button></div>'+
    '<div class="remix-columns">'+Array.from({length:4},(_,slot)=>
      '<div class="remix-column" data-slot="'+slot+'"><header><strong>SLOT '+(slot+1)+'</strong>'+
      '<label>VOL <input class="remix-volume" type="range" min="0" max="1" step=".01" value=".6"></label>'+
      '<label>MUTE <input class="remix-mute" type="checkbox"></label>'+
      '<label>FILTER <input class="remix-filter" type="range" min="-1" max="1" step=".02" value="0"></label>'+
      '<button class="remix-stop" type="button">■</button></header>'+
      '<div class="remix-cells">'+Array.from({length:16},(_,cell)=>
        '<button type="button" class="remix-cell" data-cell="'+cell+
        '" aria-label="Remix slot '+(slot+1)+' cell '+(cell+1)+'" aria-pressed="false">'+
        '<span>'+String(cell+1).padStart(2,'0')+'</span><small>EMPTY</small></button>').join('')+
      '</div></div>').join('')+'</div>'+
    '<textarea id="remix-json" aria-label="Remix Set JSON backup" placeholder="Validated VECTOR Remix Set JSON; audio is not embedded."></textarea>'+
    '<output id="remix-status" role="status" aria-live="polite">Click an empty cell to select it, then LOAD CELL. Click a filled cell to play. Shift+click to select; Alt+click to clear.</output>';
  anchor.after(root);
  const $=s=>root.querySelector(s),$$=s=>[...root.querySelectorAll(s)];
  const columns=$$('.remix-column'),message=txt=>{$('#remix-status').textContent=txt;};
  const selectCell=(slot,cell)=>{
    selectedSlot=slot;selectedCell=cell;
    $('#remix-slot').value=String(slot);$('#remix-cell').value=String(cell);
    const item=state.slots[slot].cells[cell];
    if(item){
      $('#remix-source').value=item.trackId;$('#remix-start').value=item.start;
      $('#remix-length').value=item.duration;$('#remix-mode').value=item.mode;
      $('#remix-reverse').checked=item.reverse;$('#remix-pitch').value=item.pitch||0;
    }
    $$('.remix-cell').forEach(button=>button.classList.toggle('selected',
      Number(button.closest('.remix-column').dataset.slot)===slot&&
      Number(button.dataset.cell)+page*16===cell));
    message('Selected slot '+(slot+1)+' / cell '+(cell+1)+'.');
  };
  const ensureState=()=>{
    if(!engine.remix)return false;
    if(!ready){
      engine.remix.setDeck(state.deck);
      // Honor quantize selection made before the first Web Audio graph exists.
      engine.remix.setQuantize(Number($('#remix-quantize').value));
      state.slots.forEach((slot,i)=>{
        engine.remix.setVolume(i,slot.volume);engine.remix.setMuted(i,slot.muted);engine.remix.setFilter(i,slot.filter??0);
      });
      ready=true;
    }
    return true;
  };
  const save=()=>{
    try{storage?.setItem(REMIX_STORAGE_KEY,JSON.stringify(validateRemixSet(state)));}
    catch{message('Remix Set is active but could not persist; export JSON backup.');}
  };
  function render(){
    if(disposed)return;
    columns.forEach((col,slot)=>{
      const meta=state.slots[slot],active=engine.remix?.slots[slot]?.active;
      col.querySelector('.remix-volume').value=String(meta.volume);
      col.querySelector('.remix-mute').checked=meta.muted;
      col.querySelector('.remix-filter').value=String(meta.filter??0);
      col.querySelectorAll('.remix-cell').forEach((button,i)=>{
        const cell=i+page*16,data=meta.cells[cell];
        button.querySelector('span').textContent=String(cell+1).padStart(2,'0');
        button.setAttribute('aria-label','Remix slot '+(slot+1)+' cell '+(cell+1));
        button.classList.toggle('loaded',!!data);
        button.classList.toggle('playing',active?.index===cell);
        button.setAttribute('aria-pressed',String(active?.index===cell));
        button.querySelector('small').textContent=data?.name||'EMPTY';
      });
    });
  }
  function refresh(){
    if(disposed)return;
    const previous=$('#remix-source').value;
    $('#remix-source').replaceChildren();
    for(const track of getTracks()){
      const option=doc.createElement('option');option.value=track.id;
      option.textContent=track.title+' · '+(track.artist||'');
      option.disabled=!track.blob&&!track.seed;
      $('#remix-source').append(option);
    }
    if(getTracks().some(t=>t.id===previous))$('#remix-source').value=previous;
    $('#remix-assign').disabled=!getTracks().some(t=>!!(t.blob||t.seed))||pendingLoads>0;
    render();
  }
  async function loadCell(slot,index,{preserve=false}={}){
    const info=preserve?state.slots[slot].cells[index]:null;
    const trackId=info?.trackId||$('#remix-source').value,track=getTracks().find(x=>x.id===trackId);
    if(!track||!track.blob&&!track.seed)throw Error('Link the source audio file before assigning this Remix cell');
    const start=info?.start??Number($('#remix-start').value);
    const duration=info?.duration??Number($('#remix-length').value);
    const mode=info?.mode||$('#remix-mode').value;
    const reverse=info?.reverse??$('#remix-reverse').checked;
    const pitch=info?info.pitch||0:Math.round(Number($('#remix-pitch')?.value)||0);
    const key=slot+':'+index,token=Symbol(key),epoch=resetEpoch;
    cellLoads.set(key,token);
    pendingLoads++;$('#remix-assign').disabled=true;
    message('Decoding a local audio fragment…');
    try{
      await ensureAudio();ensureState();
      const audio=await decodeTrack(track);
      if(disposed||epoch!==resetEpoch||cellLoads.get(key)!==token)return false;
      const result=engine.remix.assign(slot,index,audio,{
        trackId:track.id,name:track.title,start,duration,mode,reverse,sync:false,pitch
      });
      state.slots[slot].cells[index]={
        trackId:result.trackId,name:result.name,start:result.start,
        duration:result.duration,mode,reverse,sync:false,...(pitch?{pitch}:{})
      };
      save();render();message('Loaded local Remix cell '+(slot+1)+':'+(index+1)+'.');
      return true;
    }finally{
      pendingLoads--;
      if(cellLoads.get(key)===token)cellLoads.delete(key);
      refresh();
    }
  }
  const beatClock=()=>{
    const deck=engine.decks[state.deck],now=engine.ctx.currentTime;
    const rate=deck?.rateAtTime?.(now),track=getDeckTrack(state.deck);
    if(deck?.playing&&track&&Number.isFinite(rate)&&rate>0){
      // AudioContext phase of the deck's beatgrid marker, including a nonzero
      // Rekordbox tempo marker or a manually edited grid anchor.
      const position=deck.positionAtTime(now),grid=trackGrid(track,position);
      const bpm=grid?.bpm*rate,anchor=now-(position-grid.anchor)/rate;
      if(Number.isFinite(bpm)&&bpm>=40&&bpm<=300&&Number.isFinite(anchor))
        return {bpm,anchor};
    }
    const bpm=deck?.bpm*rate;
    return {bpm:Number.isFinite(bpm)&&bpm>=40&&bpm<=300?bpm:120,anchor:0};
  };
  async function trigger(slot,index,owner='click'){
    const descriptor=state.slots[slot].cells[index];
    if(!descriptor){selectCell(slot,index);return;}
    const requestEpoch=++slotEpoch[slot];
    const valid=()=>!disposed&&slotEpoch[slot]===requestEpoch&&
      (owner==='click'||gateOwners[slot]===owner);
    try{
      if(!valid())return;
      await ensureAudio();ensureState();
      if(!valid())return;
      if(!engine.remix.cell(slot,index)?.audio){
        const ok=await loadCell(slot,index,{preserve:true});
        if(!ok)return;
      }
      if(!valid())return;
      const beat=beatClock();
      engine.remix.setTempo(beat.bpm,beat.anchor);
      engine.remix.trigger(slot,index,{owner,bpm:beat.bpm,anchor:beat.anchor});
      render();
      message('Remix slot '+(slot+1)+', cell '+(index+1)+' triggered.');
    }catch(error){message(error.message);onError(error);}
  }
  const stopAll=()=>{
    resetEpoch++;cellLoads.clear();gateOwners.fill(null);
    for(let slot=0;slot<4;slot++)slotEpoch[slot]++;
    engine.remix?.stopAll();render();message('Remix cells stopped.');
  };
  $('#remix-stop-all').onclick=stopAll;
  $('#remix-slot').onchange=()=>selectCell(Number($('#remix-slot').value),selectedCell);
  $('#remix-cell').onchange=()=>selectCell(selectedSlot,Number($('#remix-cell').value));
  $('#remix-deck').value=String(state.deck);
  $('#remix-deck').onchange=()=>{
    state.deck=Number($('#remix-deck').value);
    engine.remix?.setDeck(state.deck);save();
  };
  $('#remix-quantize').onchange=()=>{
    engine.remix?.setQuantize(Number($('#remix-quantize').value));
  };
  $('#remix-assign').onclick=async()=>{
    if(pendingLoads)return;
    try{await loadCell(selectedSlot,selectedCell);}
    catch(error){message(error.message);onError(error);}
  };
  $('#remix-clear').onclick=()=>{
    cellLoads.delete(selectedSlot+':'+selectedCell);
    slotEpoch[selectedSlot]++;
    gateOwners[selectedSlot]=null;
    engine.remix?.clear(selectedSlot,selectedCell);
    state.slots[selectedSlot].cells[selectedCell]=null;save();render();message('Cell cleared, audio library unchanged.');
  };
  $('#remix-export').onclick=()=>{
    $('#remix-json').value=JSON.stringify(validateRemixSet(state),null,2);
    message('Copy Remix Set JSON. Audio files must also be available in the receiving browser.');
  };
  $('#remix-import').onclick=()=>{
    try{
      if($('#remix-json').value.length>262144)throw Error('Remix Set is too large');
      const next=validateRemixSet(JSON.parse($('#remix-json').value));
      stopAll();state=next;ready=false;
      if(engine.remix){
        for(let s=0;s<4;s++)for(let i=0;i<REMIX_CELLS;i++)engine.remix.clear(s,i);
      }
      $('#remix-deck').value=String(next.deck);ensureState();save();
      render();selectCell(0,0);message('Imported valid cell references. Source audio is loaded on first trigger.');
    }catch(error){message(error.message);onError(error);}
  };
  $('#remix-page').onchange=()=>{
    // A held gate pad must not survive a page change.
    for(let slot=0;slot<4;slot++)if(gateOwners[slot]){slotEpoch[slot]++;engine.remix?.release(slot,gateOwners[slot]);gateOwners[slot]=null;}
    page=Number($('#remix-page').value);selectCell(selectedSlot,page*16+selectedCell%16);render();
  };
  // Takes the deck's loop, or four beats from its playhead, straight into the selected cell.
  $('#remix-capture').onclick=async()=>{
    try{
      const index=Number($('#remix-capture-deck').value),deck=engine.decks?.[index],track=getDeckTrack(index);
      if(!deck?.buffer||!track)throw Error('Load a track on that deck first.');
      const start=deck.loop?deck.loop.start:deck.position();
      const duration=Math.min(30,deck.loop?deck.loop.end-deck.loop.start:240/(track.bpm||120),deck.buffer.duration-start);
      const slot=selectedSlot,cell=selectedCell;
      if(!ensureState())throw Error('Remix audio is not ready.');
      // Validate and prepare actual frames before replacing the UI or stored
      // descriptor. A capture near the track end must leave the previous
      // cell playable and exportable if assign rejects the region.
      const result=engine.remix.assign(slot,cell,deck.buffer,{trackId:track.id,name:track.title,start,duration,mode:'loop'});
      // The completed capture supersedes a pending same-cell decode and any
      // pending launch in this slot. Other slots and already-held gates keep
      // their ownership; capture is preparation, never an implicit trigger.
      cellLoads.delete(slot+':'+cell);slotEpoch[slot]++;
      state.slots[slot].cells[cell]={trackId:result.trackId,name:result.name,start:result.start,
        duration:result.duration,mode:result.mode,reverse:result.reverse,sync:result.sync};
      save();render();message('Captured deck '+'ABCD'[index]+' into slot '+(slot+1)+', cell '+(cell+1)+'.');
    }catch(error){message(error.message);onError(error);}
  };
  columns.forEach((col,slot)=>{
    col.querySelector('.remix-filter').oninput=e=>{
      state.slots[slot].filter=Number(e.target.value);
      engine.remix?.setFilter(slot,state.slots[slot].filter);save();
    };
    col.querySelector('.remix-volume').oninput=e=>{
      state.slots[slot].volume=Number(e.target.value);
      engine.remix?.setVolume(slot,state.slots[slot].volume);save();
    };
    col.querySelector('.remix-mute').onchange=e=>{
      state.slots[slot].muted=e.target.checked;
      engine.remix?.setMuted(slot,e.target.checked);save();
    };
    col.querySelector('.remix-stop').onclick=()=>{
      // STOP is final for this slot, even if the source is still decoding.
      slotEpoch[slot]++;
      for(const key of cellLoads.keys())if(key.startsWith(slot+':'))cellLoads.delete(key);
      gateOwners[slot]=null;
      engine.remix?.stop(slot);render();
    };
    col.querySelectorAll('.remix-cell').forEach((button,position)=>{
      const at=()=>position+page*16;
      button.onclick=e=>{
        if(e.altKey){
          selectCell(slot,at());$('#remix-clear').click();return;
        }
        if(e.shiftKey){selectCell(slot,at());return;}
        if(!state.slots[slot].cells[at()]){selectCell(slot,at());return;}
        if(state.slots[slot].cells[at()]?.mode==='gate')return;
        trigger(slot,at()).catch(onError);
      };
      button.onpointerdown=e=>{
        if(e.button!==0||state.slots[slot].cells[at()]?.mode!=='gate')return;
        const owner='pointer:'+e.pointerId;button.dataset.owner=owner;gateOwners[slot]=owner;
        button.setPointerCapture?.(e.pointerId);
        trigger(slot,at(),owner).catch(onError);
      };
      const release=e=>{
        if(button.dataset.owner!=='pointer:'+e.pointerId)return;
        delete button.dataset.owner;gateOwners[slot]=null;
        engine.remix?.release(slot,'pointer:'+e.pointerId);render();
      };
      button.onpointerup=release;button.onpointercancel=release;
      button.onlostpointercapture=release;
      button.onkeydown=e=>{
        if(state.slots[slot].cells[at()]?.mode!=='gate'||![' ','Enter'].includes(e.key))return;
        e.preventDefault();e.stopPropagation();if(e.repeat)return;
        gateOwners[slot]='keyboard';trigger(slot,at(),'keyboard').catch(onError);
      };
      button.onkeyup=e=>{
        if(![' ','Enter'].includes(e.key))return;
        e.preventDefault();e.stopPropagation();
        if(gateOwners[slot]!=='keyboard')return;
        gateOwners[slot]=null;engine.remix?.release(slot,'keyboard');render();
      };
      button.onblur=()=>{
        if(gateOwners[slot]!=='keyboard')return;
        gateOwners[slot]=null;
        engine.remix?.release(slot,'keyboard');render();
      };
    });
  });
  const onHide=()=>{if(doc.hidden)stopAll();};
  doc.addEventListener('visibilitychange',onHide);
  doc.defaultView?.addEventListener('pagehide',stopAll);
  refresh();selectCell(0,0);
  return {element:root,refresh,render,stopAll,getState:()=>validateRemixSet(state),
    destroy:()=>{
      if(disposed)return;stopAll();disposed=true;
      doc.removeEventListener('visibilitychange',onHide);
      doc.defaultView?.removeEventListener('pagehide',stopAll);
      root.remove();
    }};
}
