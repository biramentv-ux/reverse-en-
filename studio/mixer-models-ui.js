import {EQ_MODELS,FILTER_MODELS,MIXER_MODELS_KEY,readMixerModels,
  validateMixerModels,applyMixerModel} from './mixer-models.js';
export function mountMixerModels({document:doc=document,engine,ensureAudio,onError=()=>{}}){
  const mixer=doc.querySelector('.mixer'),strips=[...doc.querySelectorAll('.channel-strip')];
  if(!mixer||strips.length!==4)throw Error('Four-channel mixer required');
  let storage=null;try{storage=doc.defaultView.localStorage;}catch{}
  let state=readMixerModels(storage);
  const bar=doc.createElement('div');bar.className='mixer-model-bar';
  bar.innerHTML='<strong>MIXER DSP · ORIGINAL VECTOR CURVES</strong>'+
    '<label>EQ TYPE <select id="eq-model" aria-label="Mixer EQ model">'+
    Object.keys(EQ_MODELS).map(x=>'<option>'+x+'</option>').join('')+'</select></label>'+
    '<label>FILTER TYPE <select id="filter-model" aria-label="Mixer filter model">'+
    Object.keys(FILTER_MODELS).map(x=>'<option>'+x+'</option>').join('')+'</select></label>'+
    '<output id="mixer-model-status" role="status">Six EQ shapes, three bipolar filters. Hardware mapping remains independent.</output>';
  mixer.querySelector('#eq-controls').before(bar);
  const $=s=>bar.querySelector(s);
  $('#eq-model').value=state.eq;$('#filter-model').value=state.filter;
  function apply(){
    if(!engine.ctx)return false;
    engine.decks.forEach((deck,i)=>applyMixerModel(deck,state,i));
    return true;
  }
  function save(){
    state=validateMixerModels(state);
    try{storage?.setItem(MIXER_MODELS_KEY,JSON.stringify(state));}
    catch{$('#mixer-model-status').textContent='Mixer configuration is active but browser storage is unavailable.';}
    apply();
  }
  const update=async()=>{
    try{
      state.eq=$('#eq-model').value;state.filter=$('#filter-model').value;
      await ensureAudio();save();
      $('#mixer-model-status').textContent='Selected '+state.eq+' EQ / '+state.filter+
        ' filter. Independent VECTOR processing, not original NI curves.';
    }catch(error){$('#mixer-model-status').textContent=error.message;onError(error);}
  };
  $('#eq-model').onchange=update;$('#filter-model').onchange=update;
  strips.forEach((strip,i)=>{
    const wrap=doc.createElement('div');wrap.className='mixer-model-strip';
    const label=doc.createElement('label'),highMid=doc.createElement('input'),
      filterLabel=doc.createElement('label'),bipolar=doc.createElement('input');
    highMid.type='range';highMid.min='-24';highMid.max='12';highMid.step='1';
    highMid.value=String(state.midHigh[i]);highMid.id='mid-high-'+'abcd'[i];
    highMid.setAttribute('aria-label','Deck '+'abcd'[i].toUpperCase()+' high mid EQ');
    bipolar.type='range';bipolar.min='-1';bipolar.max='1';bipolar.step='.01';
    bipolar.value=String(state.positions[i]);bipolar.id='bipolar-filter-'+'abcd'[i];
    bipolar.setAttribute('aria-label','Deck '+'abcd'[i].toUpperCase()+' bipolar filter');
    label.append('HI MID',highMid);
    filterLabel.append('LP  ↔  HP',bipolar);
    wrap.append(label,filterLabel);
    strip.querySelector('.strip-fader').before(wrap);
    highMid.oninput=()=>{
      state.midHigh[i]=Number(highMid.value);
      save();
    };
    bipolar.oninput=()=>{
      state.positions[i]=Number(bipolar.value);
      save();
    };
  });
  return {element:bar,apply,getState:()=>validateMixerModels(state)};
}
