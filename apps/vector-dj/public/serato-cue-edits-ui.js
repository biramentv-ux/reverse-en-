import {CueEditStore,CueEditAutomation} from './serato-cue-edits.js';
// Browser controls for independently implemented cue-point edit automation.
export function mountCueEdits({root,letter,getDeck,getTrack,store,onError=()=>{}}){
  if(!root||!getDeck||!getTrack)throw Error('Cue Edit UI requires a real track deck');
  const doc=root.ownerDocument;
  let storage=null;try{storage=doc.defaultView?.localStorage??null;}catch{}
  const collection=store||new CueEditStore(storage);
  const automation=new CueEditAutomation({getDeck,getTrack,store:collection});
  const panel=doc.createElement('details');panel.className='vector-flip-panel';
  panel.innerHTML='<summary>VECTOR CUE EDITS · FLIP-INSPIRED</summary>'+
    '<div class="vector-flip-controls"><label>SAVED <select class="flip-select" aria-label="Deck '+letter+' saved Cue Edit"></select></label>'+
    '<button class="flip-record" type="button" title="Arm while playing; first saved Hot Cue starts recording">ARM</button>'+
    '<button class="flip-stop" type="button" title="Stop recording or automation; transport remains untouched">STOP EDIT</button>'+
    '<label>NAME <input class="flip-name" maxlength="80" value="Cue Edit"></label>'+
    '<button class="flip-save" type="button">SAVE</button>'+
    '<button class="flip-start" type="button">START</button>'+
    '<button class="flip-on" type="button" aria-pressed="false">ON/OFF</button>'+
    '<label><input class="flip-loop" type="checkbox"> LOOP</label>'+
    '<label><input class="flip-snap" type="checkbox"> LOOP SNAP</label>'+
    '<button class="flip-delete" type="button">DELETE</button></div>'+
    '<div class="vector-flip-controls"><button class="flip-export" type="button">EXPORT JSON</button>'+
    '<button class="flip-import" type="button">IMPORT JSON</button></div>'+
    '<textarea class="flip-json" aria-label="Cue Edit JSON transfer" placeholder="Standalone VECTOR Cue Edit format, never Serato song tags."></textarea>'+
    '<output class="flip-status" role="status" aria-live="polite">Record Hot Cue presses on a playing deck. Stop and Save. Playback follows Web Audio time with UI-frame timing, not sample-accurate sequencing.</output>';
  const anchor=root.querySelector('.flux-transport')||root.querySelector('.transport');
  if(!anchor)throw Error('Cue Edit controls require deck transport');
  anchor.after(panel);
  const $=s=>panel.querySelector(s),status=msg=>{$('.flip-status').textContent=String(msg);};
  let previousTrackId=null;
  function refresh(preferredId=null){
    const track=getTrack(),id=track?.id||null;
    const select=$('.flip-select'),before=preferredId||select.value;
    if(previousTrackId!==id){automation.reset();previousTrackId=id;}
    const edits=id?collection.list(id):[];
    select.replaceChildren();
    for(const edit of edits){
      const option=doc.createElement('option');option.value=edit.id;
      option.textContent=edit.name+' · '+edit.events.length+' cue moves';
      select.append(option);
    }
    if(edits.some(item=>item.id===before))select.value=before;
    const chosen=edits.find(item=>item.id===select.value);
    if(chosen){
      $('.flip-name').value=chosen.name;
      $('.flip-loop').checked=chosen.loop;
    }
    $('.flip-start').disabled=!id||edits.length===0;
    $('.flip-on').disabled=!id||edits.length===0;
    $('.flip-delete').disabled=!id||edits.length===0;
    $('.flip-save').disabled=!id||(!automation.draft&&!chosen);
    return edits.length;
  }
  function captureCue(track,cueIndex,activeLoop=null){
    if(!track||track.id!==getTrack()?.id)return false;
    const at=track.cues?.[cueIndex];
    try{
      const ok=automation.captureCue(at,activeLoop);
      if(ok)status('Recorded cue action '+automation.recording.events.length+
        ' at '+automation.recording.events.at(-1).at.toFixed(2)+'s.');
      return ok;
    }catch(error){status(error.message);onError(error);return false;}
  }
  $('.flip-select').onchange=()=>{
    const track=getTrack(),selected=track&&collection.list(track.id).find(x=>x.id===$('.flip-select').value);
    if(selected){$('.flip-name').value=selected.name;$('.flip-loop').checked=selected.loop;}
  };
  $('.flip-record').onclick=()=>{
    try{
      if(automation.recording){
        automation.stopRecord({snap:$('.flip-snap').checked});
        $('.flip-record').classList.remove('recording');
        status('Cue Edit capture stopped. Save the recorded cue sequence.');
      }else{
        automation.arm();$('.flip-record').classList.add('recording');
        status('ARMED: use a saved Hot Cue pad while the deck is playing.');
      }
      refresh();
    }catch(error){status(error.message);onError(error);}
  };
  $('.flip-stop').onclick=()=>{
    if(automation.recording){
      const draft=automation.stopRecord({snap:$('.flip-snap').checked});
      $('.flip-record').classList.remove('recording');
      status(draft?'Recorded '+draft.events.length+' actions across '+draft.length.toFixed(2)+'s. Click SAVE.':
        'No Hot Cue actions were recorded.');
    }else{automation.stop();status('Cue Edit automation disabled. Original deck playback continues.');}
    refresh();
  };
  $('.flip-save').onclick=()=>{
    try{
      const track=getTrack();if(!track)throw Error('Load the track first');
      const selected=collection.list(track.id).find(x=>x.id===$('.flip-select').value);
      const name=$('.flip-name').value.trim();
      const loop=$('.flip-loop').checked;
      let saved;
      if(automation.draft){
        const id=doc.defaultView?.crypto?.randomUUID?.().replace(/-/g,'')||'edit'+Math.random().toString(36).slice(2);
        saved=automation.save({id,name,loop});
      }else if(selected)saved=collection.save(track.id,{...selected,name,loop});
      else throw Error('Record at least one Hot Cue before saving');
      // Select first, then populate NAME/LOOP from the newly saved item.
      // Otherwise the previous selection can overwrite it on the next Save.
      refresh(saved.id);
      status('Saved '+saved.name+' locally. Source audio and Serato metadata were not changed.');
    }catch(error){status(error.message);onError(error);}
  };
  $('.flip-start').onclick=()=>{
    try{
      const selected=$('.flip-select').value;
      automation.start(selected);$('.flip-on').setAttribute('aria-pressed','true');
      $('.flip-on').classList.add('active');
      status('Cue Edit playback started. Press STOP EDIT to disable automation.');
    }catch(error){status(error.message);onError(error);}
  };
  $('.flip-on').onclick=()=>{
    if(automation.playback){
      automation.stop();$('.flip-on').classList.remove('active');
      $('.flip-on').setAttribute('aria-pressed','false');status('Cue Edit automation OFF.');
    }else $('.flip-start').click();
  };
  $('.flip-delete').onclick=()=>{
    const id=getTrack()?.id,selected=$('.flip-select').value;
    if(!id||!selected)return;
    try{
      automation.stop();
      collection.delete(id,selected);refresh();
      status('Deleted the saved Cue Edit only. Original song and cue points are intact.');
    }catch(error){status(error.message);onError(error);}
  };
  $('.flip-export').onclick=()=>{
    $('.flip-json').value=collection.exportJson();
    status('Copy this VECTOR Cue Edit JSON; source audio is never included.');
  };
  $('.flip-import').onclick=()=>{
    try{
      const count=collection.importJson($('.flip-json').value);
      automation.reset();refresh();
      status('Imported validated Cue Edit metadata for '+count+' track(s).');
    }catch(error){status(error.message);onError(error);}
  };
  function tick(){
    try{
      const played=automation.tick();
      if(!automation.playback&&$('.flip-on').getAttribute('aria-pressed')==='true'){
        $('.flip-on').setAttribute('aria-pressed','false');
        $('.flip-on').classList.remove('active');
        status('Cue Edit automation completed.');
      }
      return played;
    }catch(error){automation.stop();status(error.message);onError(error);return false;}
  }
  function reset(){
    automation.reset();$('.flip-record').classList.remove('recording');
    $('.flip-on').classList.remove('active');$('.flip-on').setAttribute('aria-pressed','false');
    previousTrackId=null;refresh();
  }
  refresh();
  return {element:panel,automation,refresh,captureCue,tick,reset,store:collection,
    destroy:()=>{automation.reset();panel.remove();}};
}
