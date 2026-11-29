// VECTOR DJ controller layout packs. MIDI message numbers for Native Instruments
// are NOT guessed: factory NHL/HID and user MIDI templates differ by firmware.
export const NI_MIDI_GUIDE='https://support.native-instruments.com/support/solutions/articles/69000880031-native-instruments-switching-your-controller-to-midi-mode';
export const NI_CONTROLLER_GUIDE='https://support.native-instruments.com/support/solutions/articles/69000879434-traktor-controller-setup-guide';
const raw=[
  ['mx2','TRAKTOR MX2','performance','ab','SHIFT left + SHIFT right'],
  ['s2-mk1','TRAKTOR KONTROL S2 MK1','performance','ab','SHIFT left + SHIFT right'],
  ['s2-mk2','TRAKTOR KONTROL S2 MK2','performance','ab','SHIFT left + SHIFT right'],
  ['s2-mk3','TRAKTOR KONTROL S2 MK3','performance','ab','Hold left FLX while connecting; latest firmware required'],
  ['s3','TRAKTOR KONTROL S3','performance','abcd','Hold left FLX while connecting; latest firmware required'],
  ['s4-mk1','TRAKTOR KONTROL S4 MK1','performance','abcd','SHIFT on a deck + BROWSE'],
  ['s4-mk2','TRAKTOR KONTROL S4 MK2','performance','abcd','SHIFT on a deck + PREVIEW'],
  ['s4-mk3','TRAKTOR KONTROL S4 MK3','native-only','abcd','Not listed by NI as switchable to MIDI mode; dedicated NHL/HID integration required'],
  ['s5','TRAKTOR KONTROL S5','performance','abcd','SHIFT on a deck + BACK next to the right browse encoder'],
  ['s8','TRAKTOR KONTROL S8','performance','abcd','SHIFT on a deck + BACK on right deck'],
  ['d2','TRAKTOR KONTROL D2','performance','ab','SHIFT + BACK'],
  ['x1-mk1','TRAKTOR KONTROL X1 MK1','effects','ab','SHIFT + HOTCUE'],
  ['x1-mk2','TRAKTOR KONTROL X1 MK2','effects','ab','SHIFT + both load arrow buttons'],
  ['x1-mk3','TRAKTOR KONTROL X1 MK3','effects','ab','SHIFT + menu (☰)'],
  ['f1','TRAKTOR KONTROL F1','pads','abcd','SHIFT + BROWSE'],
  ['z1-mk1','TRAKTOR KONTROL Z1 MK1','mixer','ab','MODE + left cue + right cue'],
  ['z1-mk2','TRAKTOR KONTROL Z1 MK2','mixer','ab','Press the --- button together with menu (☰)'],
  ['z2','TRAKTOR KONTROL Z2','mixer','ab','SHIFT + SETTINGS (gearwheel)']
];
export const TRAKTOR_CONTROLLER_PACKS=Object.freeze(raw.map(
  ([id,name,family,decks,midiMode])=>Object.freeze({
    id,name,family,decks:[...decks],midiMode,
    status:family==='native-only'?'native-protocol-required':'learn-required',
    source:NI_MIDI_GUIDE
  })
));
export function getTraktorPack(id){
  const profile=TRAKTOR_CONTROLLER_PACKS.find(p=>p.id===id);
  if(!profile)throw Error('Unknown TRAKTOR controller pack');
  return profile;
}
export function traktorLayout(id){
  const pack=getTraktorPack(id);
  if(pack.status!=='learn-required')return [];
  const result=[],used=new Set();
  const add=(target,kind,control)=>{
    if(used.has(target))return;
    used.add(target);result.push({target,kind,control});
  };
  const decks=pack.decks;
  if(pack.family==='mixer'){
    for(const id of decks){
      for(const name of ['volume','high','mid','low','filter'])
        add('deck.'+id+'.'+name,'continuous','Deck '+id.toUpperCase()+' '+name+' knob/fader');
    }
  } else if(pack.family==='pads'){
    for(const id of decks)for(let n=1;n<=16;n++)
      add('deck.'+id+'.cue'+n,'button','Deck '+id.toUpperCase()+' pad '+n);
    for(let n=1;n<=4;n++)add('sampler.pad'+n,'button','Sampler pad '+n);
  } else if(pack.family==='effects'){
    for(const id of decks){
      for(const name of ['play','cue','sync','loop4','loopOff'])
        add('deck.'+id+'.'+name,'button','Deck '+id.toUpperCase()+' '+name);
      for(let n=1;n<=3;n++){
        add('deck.'+id+'.fx'+n+'.toggle','button','Deck '+id.toUpperCase()+' FX '+n+' ON');
        add('deck.'+id+'.fx'+n+'.wet','continuous','Deck '+id.toUpperCase()+' FX '+n+' wet');
      }
      add('deck.'+id+'.tempo','continuous','Deck '+id.toUpperCase()+' tempo encoder');
    }
  } else {
    for(const id of decks){
      for(const name of ['play','cue','sync','pfl','loop4','loopOff','key'])
        add('deck.'+id+'.'+name,'button','Deck '+id.toUpperCase()+' '+name);
      for(let n=1;n<=8;n++)
        add('deck.'+id+'.cue'+n,'button','Deck '+id.toUpperCase()+' hot cue '+n);
      for(const name of ['volume','tempo','high','mid','low','filter','echo','room'])
        add('deck.'+id+'.'+name,'continuous','Deck '+id.toUpperCase()+' '+name+' knob/fader');
    }
  }
  if(pack.family!=='pads'){
    add('mix.crossfade','continuous','Crossfader');
    add('mix.master','continuous','Master fader');
  }
  if(result.length>128)throw Error('Profile exceeds mapping limit');
  return result;
}
export function exportTraktorLearningPack(id){
  const pack=getTraktorPack(id);
  return JSON.stringify({
    format:'vector-traktor-learning-pack',version:1,controller:pack.name,
    controllerId:pack.id,status:pack.status,source:pack.source,
    warning:'This layout lists software targets, not verified factory MIDI note/CC numbers. Use MIDI Learn on each device before exporting an operational vector-midi mapping. Not a Traktor .tsi file.',
    midiMode:pack.midiMode,controls:traktorLayout(id)
  },null,2);
}
// Explicit programmable reference template. NOT factory mappings for any NI model.
// User must configure their controller to emit these exact Note/CC messages.
export function createReferenceMidiMap(input,{fourDecks=false}={}){
  if(!input||typeof input.id!=='string'||!input.id||typeof input.name!=='string')throw Error('Choose a MIDI input first.');
  const mappings=[],decks=fourDecks?['a','b','c','d']:['a','b'];
  const add=(channel,type,number,target,mode)=>{
    mappings.push({deviceId:input.id,deviceName:input.name,type,channel,number,target,
      mode,pickup:mode!=='button',invert:false,step:0.01});
  };
  for(let d=0;d<decks.length;d++){
    const id=decks[d];
    const actions=['play','cue','sync','pfl','loop4','loopOff','key'];
    actions.forEach((action,n)=>add(d,'note',36+n,'deck.'+id+'.'+action,'button'));
    for(let n=1;n<=8;n++)add(d,'note',43+n,'deck.'+id+'.cue'+n,'button');
    ['volume','tempo','high','mid','low','filter','echo','room'].forEach((action,n)=>
      add(d,'cc',20+n,'deck.'+id+'.'+action,'absolute'));
  }
  add(0,'cc',50,'mix.crossfade','absolute');
  add(0,'cc',51,'mix.master','absolute');
  return JSON.stringify({format:'vector-midi',version:1,mappings},null,2);
}
