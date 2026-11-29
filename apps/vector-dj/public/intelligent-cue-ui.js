import {suggestCuePoints,applySuggestedCues,learnCueTrends} from './intelligent-cue.js';
export function mountCueAssistant({root,letter,getTrack,getLibraryTracks,onApplied,notify=()=>{},onError=()=>{}}){
  if(!root||!getTrack||!getLibraryTracks||!onApplied)throw Error('Cue assistant requires library integration');
  const element=root.ownerDocument.createElement('details');
  element.className='rbx-cue-assistant';
  element.innerHTML='<summary>CUE SUGGESTIONS · AUTO / MANUAL</summary>'+
    '<p class="rbx-note">Local, explainable heuristic from BPM, beatgrid, waveform energy and your saved cue trends. NOT rekordbox proprietary Intelligent Cue Creation or a trained AI model. Preview before saving. Never overwrites existing cues.</p>'+
    '<div class="rbx-cue-controls">'+
    '<label>MODE <select class="rbx-cue-mode"><option value="auto">AUTO · learned preferences</option><option value="manual">MANUAL · every N bars</option></select></label>'+
    '<label>BARS <select class="rbx-cue-bars"><option value="4">4</option><option value="8" selected>8</option><option value="16">16</option><option value="32">32</option></select></label>'+
    '<label>LIMIT <select class="rbx-cue-limit"><option>4</option><option selected>8</option><option>16</option></select></label>'+
    '<label>TARGET <select class="rbx-cue-kind"><option value="hot">Hot Cue · empty slots only</option><option value="memory">Memory Cue · up to 10</option></select></label>'+
    '<button type="button" class="rbx-cue-preview">PREVIEW</button>'+
    '<button type="button" class="rbx-cue-apply" disabled>SAVE SUGGESTIONS</button></div>'+
    '<div class="rbx-cue-list" role="list"></div><output class="rbx-cue-status" role="status">Load a track and choose PREVIEW.</output>';
  const ref=root.querySelector('.memory-panel');
  if(!ref)throw Error('Memory cues need to be available first');
  ref.after(element);
  const $=s=>element.querySelector(s);
  let pending=null,saving=false;
  const show=message=>{$('.rbx-cue-status').textContent=message;};
  const preview=()=>{
    const track=getTrack();if(!track)throw Error('Load an audio track into deck '+letter+' first');
    const options={mode:$('.rbx-cue-mode').value,everyBars:Number($('.rbx-cue-bars').value),
      limit:Number($('.rbx-cue-limit').value),library:getLibraryTracks()};
    const cues=suggestCuePoints(track,options);
    pending={track,cues,kind:$('.rbx-cue-kind').value};
    const list=$('.rbx-cue-list');list.replaceChildren();
    for(const cue of cues){
      const item=root.ownerDocument.createElement('div');
      item.setAttribute('role','listitem');
      item.textContent='Bar '+(cue.bar+1)+' · '+cue.seconds.toFixed(3)+'s · '+cue.reason;
      list.append(item);
    }
    $('.rbx-cue-apply').disabled=!cues.length;
    const learned=learnCueTrends(options.library).length;
    show(cues.length+' suggestions · '+learned+' personalized bar preferences found. Review before saving.');
    return cues;
  };
  $('.rbx-cue-preview').onclick=()=>{
    try{return preview();}catch(error){pending=null;$('.rbx-cue-apply').disabled=true;show(error.message);onError(error);}
  };
  for(const selector of ['.rbx-cue-mode','.rbx-cue-bars','.rbx-cue-limit','.rbx-cue-kind'])
    $(selector).addEventListener('change',()=>{
      pending=null;$('.rbx-cue-apply').disabled=true;
      show('Options changed. Preview again before saving.');
    });
  $('.rbx-cue-apply').onclick=async()=>{
    if(saving||!pending||pending.track!==getTrack())return;
    saving=true;$('.rbx-cue-apply').disabled=true;
    try{
      const result=applySuggestedCues(pending.track,pending.cues,{kind:pending.kind});
      await onApplied(pending.track,result);
      show('Saved '+result.added+' '+result.kind+' cues. Skipped '+result.skipped+' to preserve existing points.');
      pending=null;
    }catch(error){show(error.message);onError(error);}
    finally{saving=false;}
  };
  return{element,preview,clear:()=>{pending=null;$('.rbx-cue-apply').disabled=true;show('Load a track and preview suggestions.');}};
}
