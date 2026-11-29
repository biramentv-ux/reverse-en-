// Public Serato FX names are references to documented *functions only*.
// These are independent VECTOR DSP approximations routed into the existing
// audio processing graph, NOT Serato Advanced FX or licensed algorithms.
// Source: https://support.serato.com/hc/en-us/articles/10271055029263-DJ-FX-Channel-FX-list
export const SERATO_FX_REFERENCE=Object.freeze([
  {name:'HPF (High Pass Filter)',vector:'Filter',family:'filter',wet:.65,params:[.76,.12,1]},
  {name:'LPF (Low Pass Filter)',vector:'Filter',family:'filter',wet:.65,params:[0,.12,.58]},
  {name:'Flanger',vector:'Flanger',family:'modulation',wet:.48},
  {name:'Echo',vector:'Delay',family:'delay',wet:.45},
  {name:'Reverb',vector:'Reverb',family:'reverb',wet:.38},
  {name:'Phaser',vector:'Phaser',family:'modulation',wet:.48},
  {name:'Delay',vector:'Delay',family:'delay',wet:.5},
  {name:'Ping Pong Delay',vector:'Delay',family:'delay',wet:.42},
  {name:'Bitcrush',vector:'Digital LoFi',family:'lofi',wet:.52},
  {name:'Distortion',vector:'Mulholland Drive',family:'drive',wet:.35},
  {name:'Tremolo',vector:'Gater',family:'gate',wet:.42},
  {name:'Echo Out',vector:'Delay',family:'delay',wet:.62},
  {name:'Turntable Brake',vector:'Turntable FX',family:'buffer',wet:.75}
].map(e=>Object.freeze(e)));
export function findVectorFx(referenceName){
  if(typeof referenceName!=='string')throw TypeError('FX reference name must be text');
  return SERATO_FX_REFERENCE.find(x=>x.name===referenceName)||null;
}
export function mountSeratoFxReference({document:doc=document,onError=()=>{}}={}){
  const anchor=doc.querySelector('.console');
  if(!anchor)throw Error('FX reference requires four deck console');
  const panel=doc.createElement('details');panel.className='serato-fx-reference';
  panel.innerHTML='<summary>SERATO DJ-FX REFERENCE · ORIGINAL VECTOR DSP</summary>'+
    '<p>Choose a documented Serato effect family, then apply a separate VECTOR Web Audio approximation. This is not a Serato plugin, preset, subscription unlock or acoustically identical algorithm.</p>'+
    '<div class="serato-fx-controls"><label>DECK <select class="serato-fx-deck">'+
    ['A','B','C','D'].map((name,i)=>'<option value="'+i+'">'+name+'</option>').join('')+
    '</select></label><label>DOCUMENTED EFFECT <select class="serato-fx-name">'+
    SERATO_FX_REFERENCE.map((fx,i)=>'<option value="'+i+'">'+fx.name+'</option>').join('')+
    '</select></label><button class="serato-fx-apply" type="button">APPLY VECTOR APPROXIMATION</button>'+
    '<button class="serato-fx-off" type="button">BYPASS SLOT</button></div>'+
    '<output class="serato-fx-status" role="status">No Serato-owned DSP or advanced presets are bundled.</output>';
  anchor.after(panel);
  const $=s=>panel.querySelector(s),win=doc.defaultView;
  function apply(){
    const index=Number($('.serato-fx-deck').value),
      reference=SERATO_FX_REFERENCE[Number($('.serato-fx-name').value)];
    if(!reference||!Number.isInteger(index)||index<0||index>3)
      throw Error('Invalid FX reference selection');
    const root=doc.querySelector('#deck-'+['a','b','c','d'][index]);
    const rack=root?.querySelector('.traktor-effects');
    if(!rack)throw Error('Deck FX rack is not ready');
    const mode=rack.querySelector('.tfx-mode'),slot=rack.querySelector('.tfx-slot[data-fx-slot="0"]'),
      fx=slot?.querySelector('.tfx-select'),on=slot?.querySelector('.tfx-on'),
      wet=slot?.querySelector('.tfx-amount');
    if(!fx||!on||!wet)throw Error('Original VECTOR FX controls unavailable');
    if(![...fx.options].some(option=>option.value===reference.vector))
      throw Error('DSP '+reference.vector+' is not installed');
    mode.value='single';mode.dispatchEvent(new win.Event('change',{bubbles:true}));
    fx.value=reference.vector;fx.dispatchEvent(new win.Event('change',{bubbles:true}));
    wet.value=String(reference.wet);wet.dispatchEvent(new win.Event('input',{bubbles:true}));
    if(reference.params)for(const [i,value] of reference.params.entries()){
      const control=slot.querySelector('.tfx-param[data-fx-param="'+i+'"]');
      if(!control)continue;
      control.value=String(value);
      control.dispatchEvent(new win.Event('input',{bubbles:true}));
    }
    on.checked=true;on.dispatchEvent(new win.Event('change',{bubbles:true}));
    $('.serato-fx-status').textContent=reference.name+' → VECTOR '+reference.vector+
      ' ('+reference.family+'). Approximate sound; not Serato DSP.';
    return reference;
  }
  function bypass(){
    const index=Number($('.serato-fx-deck').value),
      rack=doc.querySelector('#deck-'+['a','b','c','d'][index]+' .traktor-effects');
    if(!rack)throw Error('Deck FX rack is not ready');
    const checkbox=rack.querySelector('.tfx-slot[data-fx-slot="0"] .tfx-on');
    checkbox.checked=false;
    checkbox.dispatchEvent(new win.Event('change',{bubbles:true}));
    $('.serato-fx-status').textContent='Deck '+['A','B','C','D'][index]+' VECTOR FX slot bypassed.';
    return true;
  }
  const safe=fn=>()=>{
    try{return fn();}catch(error){$('.serato-fx-status').textContent=error.message;onError(error);return false;}
  };
  $('.serato-fx-apply').onclick=safe(apply);
  $('.serato-fx-off').onclick=safe(bypass);
  return {element:panel,apply,bypass,destroy:()=>panel.remove()};
}
