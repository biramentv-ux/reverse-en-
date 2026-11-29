import {MASTER_MAX_KEY,readMasterMax} from './master-maximizer.js';
export function mountMasterMaximizer({document:doc=document,engine,ensureAudio,onError=()=>{}}){
  const section=doc.querySelector('.mixer .master');
  if(!section)throw Error('Main mixer master control unavailable');
  let storage=null;try{storage=doc.defaultView.localStorage;}catch{}
  let state=readMasterMax(storage),busy=false;
  const panel=doc.createElement('div');panel.className='vector-maximizer';
  panel.innerHTML='<strong>VECTOR MASTER MAXIMIZER · ORIGINAL DSP</strong>'+
    '<label>ACTIVE <input id="max-enabled" type="checkbox"></label>'+
    '<label>CHARACTER <select id="max-character"><option value="transparent">TRANSPARENT</option>'+
      '<option value="punch">PUNCH</option></select></label>'+
    '<label>BOOST <input id="max-boost" type="range" min="0" max="12" step=".1" value="0">'+
    '<output id="max-boost-value">0.0 dB</output></label>'+
    '<label>LIMITER THRESHOLD <input id="max-ceiling" type="range" min="-12" max="-.3" step=".1" value="-1">'+
    '<output id="max-ceiling-value">-1.0 dB</output></label>'+
    '<small>Web Audio dynamic compression. NOT iZotope Ozone or certified true-peak limiting. Boost can still clip in some conditions.</small>'+
    '<output id="max-status" role="status" aria-live="polite">OFF by default; keep headroom.</output>';
  section.after(panel);
  const $=s=>panel.querySelector(s);
  $('#max-enabled').checked=state.enabled;
  $('#max-character').value=state.character;
  $('#max-boost').value=String(state.boost);
  $('#max-ceiling').value=String(state.ceiling);
  const display=()=>{
    $('#max-boost-value').textContent=state.boost.toFixed(1)+' dB';
    $('#max-ceiling-value').textContent=state.ceiling.toFixed(1)+' dB';
  };
  display();
  const apply=()=>{
    if(engine.maximizer)engine.maximizer.configure(state);
    return !!engine.maximizer;
  };
  const change=async()=>{
    // Capture every input update, including ones made while audio init is pending.
    // The first in-flight change applies the latest snapshot when init completes.
    state={enabled:$('#max-enabled').checked,character:$('#max-character').value,
      boost:Number($('#max-boost').value),ceiling:Number($('#max-ceiling').value)};
    display();
    if(busy)return;
    try{
      busy=true;await ensureAudio();
      apply();
      try{storage?.setItem(MASTER_MAX_KEY,JSON.stringify(state));}
      catch{$('#max-status').textContent='Master settings active, not saved in this browser.';return;}
      $('#max-status').textContent=state.enabled?
        'VECTOR compressor active: '+state.boost.toFixed(1)+' dB drive, threshold '+
        state.ceiling.toFixed(1)+' dB.':'Bypassed: standard master limiter active.';
    }catch(error){$('#max-status').textContent=error.message;onError(error);}
    finally{busy=false;}
  };
  for(const id of ['#max-enabled','#max-character'])$(id).onchange=change;
  for(const id of ['#max-boost','#max-ceiling'])$(id).oninput=change;
  return {element:panel,apply,getState:()=>({...state})};
}
