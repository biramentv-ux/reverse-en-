// Original VECTOR DJ mapping plans for models listed in rekordbox's official
// compatible-units catalog. NO factory MIDI Note/CC, HID, PRO DJ LINK or DVS
// assignments are inferred from rekordbox compatibility.
export const REKORDBOX_COMPATIBLE_UNITS='https://rekordbox.com/en/support/link/';
export const REKORDBOX_MIDI_LEARN_GUIDE=
  'https://cdn.rekordbox.com/files/20241203210623/rekordbox7.0.5_midi_learn_operation_guide_EN.pdf';
export const REKORDBOX_LEARNING_FORMAT='vector-rekordbox-learning-pack';
export const REKORDBOX_REFERENCE_NOTES=
  'VECTOR-defined reference only. This is NOT the manufacturer MIDI assignment.';
const raw=[
  // Controllers: learn only when the OS and browser expose an ordinary MIDI
  // input. Rekordbox hardware compatibility is not VECTOR DJ certification.
  ['ddj-grv6','DDJ-GRV6','controller','abcd','performance'],
  ['ddj-flx10','DDJ-FLX10','controller','abcd','performance'],
  ['ddj-flx6-gt','DDJ-FLX6-GT','controller','abcd','performance'],
  ['ddj-flx6','DDJ-FLX6','controller','abcd','performance'],
  ['ddj-flx4','DDJ-FLX4','controller','ab','performance'],
  ['ddj-flx2','DDJ-FLX2','controller','ab','performance'],
  ['ddj-rev7','DDJ-REV7','controller','ab','performance'],
  ['ddj-rev5','DDJ-REV5','controller','ab','performance'],
  ['ddj-1000','DDJ-1000','controller','abcd','performance'],
  ['ddj-800','DDJ-800','controller','ab','performance'],
  ['ddj-400','DDJ-400','controller','ab','performance'],
  ['ddj-200','DDJ-200','controller','ab','performance'],
  ['ddj-xp2','DDJ-XP2','controller','ab','pads'],
  // All-in-one devices may use external host MIDI, HID or PRO DJ LINK
  // depending on model, firmware and operating mode. Do not guess.
  ['opus-quad','OPUS-QUAD','all-in-one','abcd','performance'],
  ['omnis-duo','OMNIS-DUO','all-in-one','ab','performance'],
  ['xdj-az','XDJ-AZ','all-in-one','abcd','performance'],
  ['xdj-an','XDJ-AN','all-in-one','ab','performance'],
  ['xdj-xz','XDJ-XZ','all-in-one','abcd','performance'],
  ['xdj-rx3','XDJ-RX3','all-in-one','ab','performance'],
  ['xdj-rx2','XDJ-RX2','all-in-one','ab','performance'],
  ['xdj-rr','XDJ-RR','all-in-one','ab','performance'],
  // Players: PRO DJ LINK and HID transport are out of scope for Web MIDI.
  ['cdj-3000x','CDJ-3000X','player','ab','player'],
  ['cdj-1500x','CDJ-1500X','player','ab','player'],
  ['cdj-3000','CDJ-3000','player','ab','player'],
  ['cdj-2000nxs2','CDJ-2000NXS2','player','ab','player'],
  ['cdj-900nxs','CDJ-900NXS','player','ab','player'],
  ['cdj-350','CDJ-350','player','ab','player'],
  ['xdj-1000mk2','XDJ-1000MK2','player','ab','player'],
  ['xdj-700','XDJ-700','player','ab','player'],
  ['plx-crss12','PLX-CRSS12','player','ab','player'],
  // Mixers may provide hardware USB MIDI, but no model's factory address
  // or audio interface channel is known or claimed to work in this library.
  ['djm-v10','DJM-V10','mixer','abcd','mixer'],
  ['djm-v10-lf','DJM-V10-LF','mixer','abcd','mixer'],
  ['djm-v5','DJM-V5','mixer','abcd','mixer'],
  ['djm-a9','DJM-A9','mixer','abcd','mixer'],
  ['djm-a7','DJM-A7','mixer','abcd','mixer'],
  ['djm-900nxs2','DJM-900NXS2','mixer','abcd','mixer'],
  ['djm-750mk2','DJM-750MK2','mixer','abcd','mixer'],
  ['djm-450','DJM-450','mixer','ab','mixer'],
  ['djm-250mk2','DJM-250MK2','mixer','ab','mixer'],
  ['djm-s11','DJM-S11','mixer','ab','mixer'],
  ['djm-s9','DJM-S9','mixer','ab','mixer'],
  ['djm-s7','DJM-S7','mixer','ab','mixer'],
  ['euphonia','euphonia','mixer','abcd','mixer']
];
export const REKORDBOX_CONTROLLER_PACKS=Object.freeze(raw.map(
  ([id,name,family,decks,layout])=>Object.freeze({
    id,name,family,decks:Object.freeze([...decks]),layout,
    status:family==='controller'?'learn-required':'protocol-gated',
    source:REKORDBOX_COMPATIBLE_UNITS,
    guidance:family==='controller'
      ?'Connect by USB and confirm this model exposes 3-byte MIDI Note/CC to the browser. Otherwise use native/HID verification.'
      :'Listed as rekordbox-compatible hardware only. VECTOR needs a verified USB MIDI input or a dedicated model-specific protocol; PRO DJ LINK, sound-card routing and HID are not integrated.'
  })
));
export function getRekordboxPack(id){
  const profile=REKORDBOX_CONTROLLER_PACKS.find(x=>x.id===id);
  if(!profile)throw Error('Unknown rekordbox/Pioneer DJ controller profile.');
  return profile;
}
export function rekordboxLayout(id){
  const pack=getRekordboxPack(id);
  const rows=[],used=new Set();
  function add(target,kind,control,category){
    if(used.has(target))return;
    used.add(target);rows.push(Object.freeze({target,kind,control,category}));
  }
  // Never allow unverified hardware protocol profiles to start MIDI Learn.
  if(pack.status==='protocol-gated')return rows;
  const deckLabel=id=>id.toUpperCase();
  if(pack.layout==='pads'){
    for(const id of pack.decks) {
      for(let n=1;n<=16;n++)
        add('deck.'+id+'.cue'+n,'button','Deck '+deckLabel(id)+' performance pad '+n,'PAD');
      for(const name of ['loop4','loopOff','jumpBack4','jumpForward4'])
        add('deck.'+id+'.'+name,'button','Deck '+deckLabel(id)+' '+name,'DECK');
    }
    for(let n=1;n<=4;n++)add('sampler.pad'+n,'button','Sampler pad '+n,'SAMPLER');
  }else{
    for(const id of pack.decks){
      for(const name of ['play','cue','sync','pfl','loop4','loopOff','key'])
        add('deck.'+id+'.'+name,'button','Deck '+deckLabel(id)+' '+name,'DECK');
      for(let n=1;n<=8;n++)
        add('deck.'+id+'.cue'+n,'button','Deck '+deckLabel(id)+' Hot Cue '+n,'PAD');
      for(const name of ['volume','tempo','high','mid','low','filter','echo','room'])
        add('deck.'+id+'.'+name,'continuous','Deck '+deckLabel(id)+' '+name+' fader/knob','MIXER');
      for(let fx=1;fx<=2;fx++){
        add('deck.'+id+'.fx'+fx+'.toggle','button',
          'Deck '+deckLabel(id)+' FX '+fx+' ON','FX');
        add('deck.'+id+'.fx'+fx+'.wet','continuous',
          'Deck '+deckLabel(id)+' FX '+fx+' wet','FX');
      }
      for(const name of ['jumpBack4','jumpForward4'])
        add('deck.'+id+'.'+name,'button','Deck '+deckLabel(id)+' '+name,'DECK');
    }
    add('mix.crossfade','continuous','Crossfader','MIXER');
    add('mix.master','continuous','Master volume','MIXER');
    add('mix.cueMix','continuous','Headphone cue/master mix','MIXER');
    for(let n=1;n<=4;n++)add('sampler.pad'+n,'button','Sampler pad '+n,'SAMPLER');
  }
  if(rows.length>128)throw Error('Layout exceeds VECTOR MIDI limit');
  return rows;
}
export function exportRekordboxLearningPack(id){
  const pack=getRekordboxPack(id);
  return JSON.stringify({
    format:REKORDBOX_LEARNING_FORMAT,version:1,controllerId:pack.id,
    controller:pack.name,family:pack.family,status:pack.status,
    source:pack.source,midiLearnDocumentation:REKORDBOX_MIDI_LEARN_GUIDE,
    note:'VECTOR software targets ONLY; no official factory MIDI numbers or verified Plug & Play. This JSON is a guided learning plan, not a rekordbox MIDI export or PRO DJ LINK configuration.',
    controls:rekordboxLayout(id)
  },null,2);
}
export function matchRekordboxControllerName(name){
  if(typeof name!=='string'||name.length>300)return null;
  const normalized=name.toLowerCase().replace(/[^a-z0-9]+/g,'');
  // Longest first: FLX6-GT cannot silently auto-pick FLX6.
  const choices=[...REKORDBOX_CONTROLLER_PACKS].sort((a,b)=>b.id.length-a.id.length);
  return choices.find(pack=>normalized.includes(pack.id.replace(/[^a-z0-9]/g,'')))||null;
}
// User-programmable *working VECTOR* reference format. Hardware MUST send the
// specified messages; official rekordbox/Pioneer factory mappings are not known.
export function createRekordboxProgrammableMap(input,{fourDecks=false}={}){
  if(!input||typeof input.id!=='string'||!input.id||
    typeof input.name!=='string'||!input.name)
    throw Error('Connect and select a physical MIDI input before applying a reference map.');
  const decks=fourDecks?['a','b','c','d']:['a','b'];
  const mappings=[];
  const add=(channel,type,number,target,mode)=>mappings.push({
    deviceId:input.id,deviceName:input.name,type,channel,number,target,
    mode,pickup:mode!=='button',invert:false,step:.01
  });
  for(let i=0;i<decks.length;i++){
    const id=decks[i];
    ['play','cue','sync','pfl','loop4','loopOff','key'].forEach((action,n)=>
      add(i,'note',36+n,'deck.'+id+'.'+action,'button'));
    for(let n=1;n<=8;n++)add(i,'note',43+n,'deck.'+id+'.cue'+n,'button');
    ['volume','tempo','high','mid','low','filter','echo','room'].forEach((action,n)=>
      add(i,'cc',20+n,'deck.'+id+'.'+action,'absolute'));
  }
  add(0,'cc',50,'mix.crossfade','absolute');
  add(0,'cc',51,'mix.master','absolute');
  return JSON.stringify({
    format:'vector-midi',version:1,
    // Explicitly export a real MidiRouter v1 compatible document.
    mappings
  },null,2);
}
