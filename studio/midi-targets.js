import {DECK_IDS} from './mixer-routing.js';
export function midiTargets(document){
  const targets=[];
  function button(id,label,selector,group){const element=()=>document.querySelector(selector);targets.push({id,label,group,kind:'button',exists:()=>!!element(),available:()=>!!element()&&!element().disabled,run:()=>element()?.click()});}
  function range(id,label,selector,group){const element=()=>document.querySelector(selector);targets.push({id,label,group,kind:'continuous',exists:()=>!!element(),available:()=>!!element()&&!element().disabled,get:()=>{const e=element();return (Number(e.value)-Number(e.min))/(Number(e.max)-Number(e.min));},set:value=>{const e=element();if(!e)return;e.value=String(Number(e.min)+value*(Number(e.max)-Number(e.min)));e.dispatchEvent(new document.defaultView.Event('input',{bubbles:true}));}});}
  for(let fx=1;fx<=4;fx++){
    const unit='#global-fx-units .gfu-unit[data-global-unit="'+(fx-1)+'"]';
    for(let d=0;d<4;d++)
      button('fx.unit'+fx+'.deck'+DECK_IDS[d],
        'Global FX '+fx+' assign Deck '+DECK_IDS[d].toUpperCase(),
        unit+' .gfu-assign[data-deck="'+d+'"]','Global FX');
    for(let slot=1;slot<=3;slot++){
      const segment=unit+' .gfu-slot[data-slot="'+(slot-1)+'"]';
      button('fx.unit'+fx+'.slot'+slot+'.on',
        'Global FX '+fx+' slot '+slot+' ON',segment+' .gfu-slot-on','Global FX');
      range('fx.unit'+fx+'.slot'+slot+'.wet',
        'Global FX '+fx+' slot '+slot+' Wet',segment+' .gfu-slot-wet','Global FX');
      for(let param=1;param<=3;param++)
        range('fx.unit'+fx+'.slot'+slot+'.param'+param,
          'Global FX '+fx+' slot '+slot+' parameter '+param,
          segment+' .gfu-param[data-param="'+(param-1)+'"]','Global FX');
    }
    button('fx.unit'+fx+'.mixer.on','Global FX '+fx+' mixer FX ON',
      unit+' .gfu-mixer-on','Global FX');
    range('fx.unit'+fx+'.mixer.wet','Global FX '+fx+' mixer wet',
      unit+' .gfu-mixer-wet','Global FX');
  }
  // Hardware-agnostic Web MIDI Learn targets for the Electron-only native
  // WASAPI transport. They need a consented MIDI input and a running WAV session.
  // No unsupported vendor-specific HID/Serato mapping or auto-connect.
  for(let i=0;i<4;i++)button(
    'native.deck.'+DECK_IDS[i]+'.toggle',
    'Native WASAPI deck '+DECK_IDS[i].toUpperCase()+' play/pause',
    '#native-transport-controls .native-deck-toggle[data-deck="'+i+'"]','Native WAV');
  range('native.crossfade','Native WASAPI crossfader',
    '#native-transport-controls .native-crossfade','Native WAV');
  for(let i=0;i<4;i++)range(
    'native.deck.'+DECK_IDS[i]+'.gain',
    'Native WASAPI deck '+DECK_IDS[i].toUpperCase()+' gain',
    '#native-transport-controls .native-deck-gain[data-deck="'+i+'"]','Native WAV');
  range('native.master','Native WASAPI master',
    '#native-transport-controls .native-master-gain','Native WAV');
  for(let i=0;i<4;i++)range('native.deck.'+DECK_IDS[i]+'.scratchSpeed',
    'Native deck '+DECK_IDS[i].toUpperCase()+' signed scratch speed',
    '#native-transport-controls .native-scratch-speed[data-deck="'+i+'"]','Native WAV');
  for(let i=0;i<4;i++)for(const [slug,label,cls] of [
    ['jogBackward','Jog minus 100ms','.native-jog-back'],
    ['jogForward','Jog plus 100ms','.native-jog-forward'],
    ['loopOff','Loop OFF','.native-loop-off'],
    ['scratchOff','Scratch OFF','.native-scratch-off']
  ])button('native.deck.'+DECK_IDS[i]+'.'+slug,
    'Native deck '+DECK_IDS[i].toUpperCase()+' '+label,
    '#native-transport-controls '+cls+'[data-deck="'+i+'"]','Native WAV');
  range('mix.crossfade','Crossfader','#crossfade','Mixer');range('mix.master','Master volume','#master','Mixer');range('mix.cueMix','Headphone PFL / master mix','#cue-mix','Mixer');
  range('sampler.volume','Sampler level','#sampler-volume','Sampler');button('sampler.stop','Stop samples','#sampler-stop','Sampler');
  for(let i=1;i<=4;i++){button(`sampler.pad${i}`,`Sampler pad ${i}`,`.sample-pad:nth-child(${i})`,'Sampler');const pad=()=>document.querySelector(`.sample-pad:nth-child(${i})`);targets.at(-1).run=source=>pad()?.dispatchEvent(new document.defaultView.CustomEvent('sampler-trigger',{detail:source}));targets.at(-1).release=source=>pad()?.dispatchEvent(new document.defaultView.CustomEvent('sampler-release',{detail:source}));}
  button('sampler.sequencer','Sampler sequencer play / stop','#seq-play','Sampler');
  for(let b=1;b<=4;b++)button(`sampler.bank${b}`,`Sampler bank ${'ABCD'[b-1]}`,`.sample-bank:nth-child(${b})`,'Sampler');
  for(const id of DECK_IDS)for(let n=0;n<16;n++){
    const selector=`#deck-${id} .rbx-pad[data-pad="${n}"]`,pad=()=>document.querySelector(selector);
    button(`deck.${id}.padFx${n+1}`,`${id.toUpperCase()} · Pad FX ${n+1}`,selector,'Pad FX');
    targets.at(-1).run=source=>pad()?.dispatchEvent(new document.defaultView.CustomEvent('padfx-trigger',{detail:source}));
    targets.at(-1).release=source=>pad()?.dispatchEvent(new document.defaultView.CustomEvent('padfx-release',{detail:source}));
  }
  // Generic Web MIDI Learn targets, NOT official Serato controller profiles.
  for(let deckIndex=0;deckIndex<2;deckIndex++)for(let pad=0;pad<8;pad++){
    const id=DECK_IDS[deckIndex],number=pad+1;
    button('scratch.deck.'+id+'.pad'+number,
      'VECTOR Scratch Deck '+id.toUpperCase()+' pad '+number,
      '#vector-scratch-banks .scratch-pad[data-deck="'+deckIndex+'"][data-pad="'+pad+'"]',
      'Scratch Banks');
  }
  for(const id of DECK_IDS){
    const letter=id.toUpperCase(),root=`#deck-${id}`,group=`Deck ${letter}`;
    for(const [name,label,selector] of [
      ['cueEditArm','Cue Edit arm','.flip-record'],
      ['cueEditStop','Cue Edit stop','.flip-stop'],
      ['cueEditStart','Cue Edit play','.flip-start'],
      ['cueEditToggle','Cue Edit enable','.flip-on']])
      button('deck.'+id+'.'+name,id.toUpperCase()+' · '+label,root+' '+selector,'Cue Edit');
    for(let slot=0;slot<3;slot++){
      const prefix=`${root} .tfx-slot[data-fx-slot="${slot}"]`,label=`${letter} · FX ${slot+1}`;
      button(`deck.${id}.fx${slot+1}.toggle`,label+' toggle',prefix+' .tfx-on','FX');
      range(`deck.${id}.fx${slot+1}.wet`,label+' dry wet',prefix+' .tfx-amount','FX');
      for(let param=0;param<3;param++)range(
        `deck.${id}.fx${slot+1}.param${param+1}`,
        label+' parameter '+(param+1),
        prefix+' .tfx-param[data-fx-param="${param}"]','FX');
    }
    button(`deck.${id}.fxMixer.toggle`,`${letter} · Mixer FX toggle`,root+' .tfx-mixer-on','FX');
    range(`deck.${id}.fxMixer.wet`,`${letter} · Mixer FX amount`,root+' .tfx-mixer-amount','FX');
    for(const [name,label,selector] of [['play','Play / pause','.play'],['sync','Beat sync','.sync'],['follow','Tempo follow','.tempo-follow'],['pfl','Headphone preview','.pfl'],['key','Key lock','.key-lock'],['loopOff','Loop off','.loop-off'],['loopIn','Manual loop IN','[aria-label="Set manual loop IN"]'],['loopOut','Manual loop OUT','[aria-label="Set manual loop OUT"]'],['reloop','Recall last loop','[aria-label="Recall last loop"]'],['fxReset','Reset FX','.fx-clear']])button(`deck.${id}.${name}`,`${letter} · ${label}`,`${root} ${selector}`,group);
    button(`deck.${id}.cue`,`${letter} · Cue`,`${root} .cue-button`,group);{const element=()=>document.querySelector(`${root} .cue-button`);targets.at(-1).run=source=>element()?.dispatchEvent(new document.defaultView.CustomEvent('cue-start',{detail:source}));targets.at(-1).release=source=>element()?.dispatchEvent(new document.defaultView.CustomEvent('cue-end',{detail:source}));}
    button(`deck.${id}.smartCue`,`${letter} · Smart Cue`,`${root} .smart-cue`,group);
    for(const [name,label] of [['loopHalve','Halve active loop'],['loopDouble','Double active loop']])button(`deck.${id}.${name}`,`${letter} · ${label}`,`${root} [aria-label="${label}"]`,group);
    for(const [name,label,selector] of [['nudgeBack','Nudge slower','.nudge-back'],['nudgeForward','Nudge faster','.nudge-forward']]){button(`deck.${id}.${name}`,`${letter} · ${label}`,`${root} ${selector}`,group);const element=()=>document.querySelector(`${root} ${selector}`);targets.at(-1).run=source=>element()?.dispatchEvent(new document.defaultView.CustomEvent('nudge-start',{detail:source}));targets.at(-1).release=source=>element()?.dispatchEvent(new document.defaultView.CustomEvent('nudge-end',{detail:source}));}
    // Flux, loop roll, loop move, gain, key shift and stems.
    for(const [name,label,selector] of [['flux','Flux on / off','.flux-enable'],['loopBack','Move loop back','.loop-back'],['loopForward','Move loop forward','.loop-forward'],['autoGain','Auto gain','.auto-gain'],['aiStems','AI stems','.stems-ai']])button(`deck.${id}.${name}`,`${letter} · ${label}`,`${root} ${selector}`,group);
    for(const [beats,name] of [[.125,'Eighth'],[.25,'Quarter'],[.5,'Half'],[1,'1']]){const selector=`${root} .roll-hold[data-roll="${beats}"]`,element=()=>document.querySelector(selector);button(`deck.${id}.roll${name}`,`${letter} · Loop roll ${beats} beats (hold)`,selector,group);targets.at(-1).run=source=>element()?.dispatchEvent(new document.defaultView.CustomEvent('roll-start',{detail:source}));targets.at(-1).release=source=>element()?.dispatchEvent(new document.defaultView.CustomEvent('roll-end',{detail:source}));}
    for(const [name,label,step] of [['keyUp','Key shift up',1],['keyDown','Key shift down',-1]]){const selector=`${root} .key-shift`,element=()=>document.querySelector(selector);button(`deck.${id}.${name}`,`${letter} · ${label}`,selector,group);targets.at(-1).run=()=>{const e=element();if(!e)return;const next=Math.max(-6,Math.min(6,Number(e.value)+step));e.value=String(next);e.dispatchEvent(new document.defaultView.Event('change',{bubbles:true}));};}
    for(let n=1;n<=8;n++){const selector=`${root} .slice-hold[data-slice="${n-1}"]`,element=()=>document.querySelector(selector);button(`deck.${id}.slice${n}`,`${letter} · Slice ${n} (hold)`,selector,'Slicer');targets.at(-1).run=source=>element()?.dispatchEvent(new document.defaultView.CustomEvent('roll-start',{detail:source}));targets.at(-1).release=source=>element()?.dispatchEvent(new document.defaultView.CustomEvent('roll-end',{detail:source}));}
    for(const [name,label,fx] of [['brake','Vinyl brake','brake'],['echoOut','Echo out','echo'],['backspin','Backspin','backspin']])button(`deck.${id}.${name}`,`${letter} · ${label}`,`${root} .release-fx[data-fx="${fx}"]`,'Release FX');
    range(`deck.${id}.gain`,`${letter} · Gain`,`${root} .deck-gain`,group);
    for(const [i,stem] of ['Vocals','Drums','Bass','Other'].entries()){button(`deck.${id}.stem${stem}`,`${letter} · ${stem} stem mute`,`${root} [aria-label="Deck ${id} ${stem.toLowerCase()} mute" i]`,'Stems');range(`deck.${id}.stem${stem}Level`,`${letter} · ${stem} stem level`,`${root} [aria-label="Deck ${id} ${stem.toLowerCase()} level" i]`,'Stems');}
    for(const beats of [-16,-4,4,16])button(`deck.${id}.jump${beats<0?'Back':'Forward'}${Math.abs(beats)}`,`${letter} · Jump ${beats} beats`,`${root} .beat-jump[data-jump-beats="${beats}"]`,group);
    for(const [beats,name] of [[.125,'Eighth'],[.25,'Quarter'],[.5,'Half'],[1,'1'],[2,'2'],[4,'4'],[8,'8'],[16,'16'],[32,'32'],[64,'64']])button(`deck.${id}.loop${name}`,`${letter} · Loop ${beats} beats`,`${root} [data-beats="${beats}"]`,group);
    button(`deck.${id}.memoryPrev`,`${letter} · Previous memory`,`${root} .memory-prev`,group);button(`deck.${id}.memoryNext`,`${letter} · Next memory`,`${root} .memory-next`,group);button(`deck.${id}.memorySave`,`${letter} · Save memory`,`${root} .memory-points > button`,group);
    for(let n=1;n<=16;n++){const selector=`${root} [data-cue="${n-1}"]`;button(`deck.${id}.cue${n}`,`${letter} · Hot cue ${n}`,selector,group);const element=()=>document.querySelector(selector);targets.at(-1).run=source=>element()?.dispatchEvent(new document.defaultView.CustomEvent('hotcue-start',{detail:source}));targets.at(-1).release=source=>element()?.dispatchEvent(new document.defaultView.CustomEvent('hotcue-end',{detail:source}));}
    for(const [name,label,selector] of [['volume','Volume',`#volume-${id}`],['tempo','Tempo',`${root} .tempo`],['high','High EQ',`#high-${id}`],['mid','Mid EQ',`#mid-${id}`],['low','Low EQ',`#low-${id}`],['filter','Filter',`#filter-${id}`],['echo','Echo amount',`${root} .fx-echo`],['room','Room amount',`${root} .fx-room`]])range(`deck.${id}.${name}`,`${letter} · ${label}`,selector,group);
  }
  return targets;
}

