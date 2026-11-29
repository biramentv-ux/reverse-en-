function docuScratchLabel(document,index,slider){
  const label=document.createElement('label');
  label.textContent='Deck '+String.fromCharCode(65+index)+' reverse / forward scratch ';
  label.append(slider);return label;
}
// Native WASAPI transport is available ONLY in the Electron desktop preload.
// Browser/PWA has no privileged IPC. It never loads audio files itself.
export function mountNativeControls({document=globalThis.document,bridge=globalThis.vectorNative}={}){
  if(!bridge||typeof bridge.snapshot!=='function'||typeof bridge.control!=='function'||!document?.body)return null;
  if(document.getElementById('native-transport-controls'))return null;
  const section=document.createElement('section');
  section.id='native-transport-controls';
  section.className='native-transport-controls';
  section.hidden=true;
  section.setAttribute('aria-label','Native WASAPI transport controls');
  const title=document.createElement('strong');title.textContent='NATIVE WASAPI · WINDOWS BETA';
  const hint=document.createElement('span');
  hint.textContent='Choose WAVs in File → Play 1–4 native WAV decks. Separate from the browser decks.';
  const status=document.createElement('output');
  status.setAttribute('role','status');
  const actions=document.createElement('div');actions.className='native-transport-actions';
  const buttons=[];
  const gains=[];
  const timelines=[];
  for(let i=0;i<4;i++){
    const button=document.createElement('button');button.type='button';button.disabled=true;
    button.className='native-deck-toggle';button.dataset.deck=String(i);
    button.textContent='Deck '+String.fromCharCode(65+i)+' · unavailable';
    button.onclick=async()=>{
      const playing=last.playing?.[i]===true;
      try{
        const response=await bridge.control({action:playing?'pause':'play',deck:i});
        update(response);
      }catch(error){status.textContent='Native command failed: '+(error?.message||'device unavailable');}
    };
    const gain=document.createElement('input');
    gain.type='range';gain.className='native-deck-gain';
    gain.dataset.deck=String(i);
    gain.min='0';gain.max='2';gain.step='0.05';gain.value='1';gain.disabled=true;
    gain.setAttribute('aria-label','Native deck '+String.fromCharCode(65+i)+' gain');
    gain.oninput=async()=>{
      try{await bridge.control({action:'gain',deck:i,value:Number(gain.value)});}
      catch(error){status.textContent='Gain failed: '+(error?.message||'device unavailable');}
    };
    const wrapper=document.createElement('label');
    wrapper.textContent=String.fromCharCode(65+i)+' gain ';wrapper.append(gain);
    const advanced=document.createElement('details');
    advanced.className='native-timeline';
    const summary=document.createElement('summary');
    summary.textContent='Deck '+String.fromCharCode(65+i)+' seek / loop / jog';
    advanced.append(summary);
    const makeNumber=(label,value)=>{
      const wrap=document.createElement('label');
      wrap.textContent=label+' (ms) ';
      const input=document.createElement('input');
      input.type='number';input.min='0';input.max='3600000';input.step='100';input.value=String(value);
      input.disabled=true;wrap.append(input);advanced.append(wrap);
      return input;
    };
    const seek=makeNumber('Seek',0);
    const loopIn=makeNumber('Loop IN',0);
    const loopOut=makeNumber('Loop OUT',4000);
    const controls=[];
    const makeControl=(cls,label,params)=>{
      const control=document.createElement('button');
      control.type='button';control.className=cls;control.dataset.deck=String(i);
      control.textContent=label;control.disabled=true;
      control.onclick=async()=>{
        try{
          const response=await bridge.control(params());
          status.textContent=response?.accepted?
            'Native transport command queued (no device acknowledgement yet).':
            'Native transport rejected command.';
        }catch(error){status.textContent='Native transport: '+(error?.message||'command failed');}
      };
      advanced.append(control);controls.push(control);return control;
    };
    makeControl('native-seek-button','SEEK',()=>({action:'seek',deck:i,value:Number(seek.value)}));
    makeControl('native-loop-set','LOOP IN/OUT',()=>({
      action:'loop',deck:i,startMs:Number(loopIn.value),endMs:Number(loopOut.value)
    }));
    makeControl('native-loop-off','LOOP OFF',()=>({action:'loopOff',deck:i}));
    makeControl('native-jog-back','JOG −100ms',()=>({action:'jog',deck:i,value:-100}));
    makeControl('native-jog-forward','JOG +100ms',()=>({action:'jog',deck:i,value:100}));
    const scratch=document.createElement('input');
    scratch.type='range';scratch.className='native-scratch-speed';scratch.dataset.deck=String(i);
    scratch.min='-2';scratch.max='2';scratch.step='0.05';scratch.value='0';
    scratch.disabled=true;scratch.setAttribute('aria-label','Native deck '+String.fromCharCode(65+i)+' signed scratch speed');
    let lastScrubAt=-Infinity;
    scratch.oninput=async()=>{
      const now=Date.now();
      if(now-lastScrubAt<40)return;
      lastScrubAt=now;
      try{await bridge.control({action:'scratch',deck:i,value:Number(scratch.value)});}
      catch(error){status.textContent='Scratch unavailable: '+(error?.message||'device unavailable');}
    };
    const endScratch=async()=>{
      scratch.value='0';
      try{await bridge.control({action:'scratchOff',deck:i});}
      catch(error){status.textContent='Scratch OFF failed: '+(error?.message||'device unavailable');}
    };
    scratch.onchange=endScratch;
    const label=docuScratchLabel(document, i, scratch);
    advanced.append(label);
    makeControl('native-scratch-off','SCRATCH OFF',()=>({action:'scratchOff',deck:i}));
    controls.push(scratch);

    actions.append(button,wrapper,advanced);buttons.push(button);gains.push(gain);
    timelines.push({controls,inputs:[seek,loopIn,loopOut]});
  }
  const fade=document.createElement('input');
  fade.type='range';fade.className='native-crossfade';fade.min='-1';fade.max='1';fade.step='0.05';fade.value='0';
  fade.setAttribute('aria-label','Native crossfader');fade.disabled=true;
  fade.oninput=async()=>{
    try{await bridge.control({action:'crossfade',value:Number(fade.value)});}
    catch(error){status.textContent='Crossfader failed: '+(error?.message||'device unavailable');}
  };
  const fadeLabel=document.createElement('label');fadeLabel.textContent='Native crossfader ';fadeLabel.append(fade);
  const master=document.createElement('input');
  master.type='range';master.className='native-master-gain';
  master.min='0';master.max='2';master.step='0.05';master.value='0.55';master.disabled=true;
  master.setAttribute('aria-label','Native master gain');
  master.oninput=async()=>{
    try{await bridge.control({action:'master',value:Number(master.value)});}
    catch(error){status.textContent='Master failed: '+(error?.message||'device unavailable');}
  };
  const masterLabel=document.createElement('label');
  masterLabel.textContent='Native master ';masterLabel.append(master);

  section.append(title,hint,status,actions,fadeLabel,masterLabel);
  document.querySelector('header')?.after(section);
  if(!section.isConnected)document.body.prepend(section);
  let last={available:false,running:false,deckCount:0,playing:[]};
  const update=snapshot=>{
    if(!snapshot||typeof snapshot!=='object')return;
    last={available:!!snapshot.available,running:!!snapshot.running,
      deckCount:Number.isInteger(snapshot.deckCount)?snapshot.deckCount:0,
      playing:Array.isArray(snapshot.playing)?snapshot.playing.map(Boolean).slice(0,4):[]};
    section.hidden=!last.available;
    status.textContent=last.running?'Native output active · WASAPI shared (not hardware-certified)':
      'Native engine available · start from File menu';
    for(let i=0;i<4;i++){
      buttons[i].disabled=!last.running||i>=last.deckCount;
      gains[i].disabled=!last.running||i>=last.deckCount;
      for(const item of timelines[i].controls)item.disabled=!last.running||i>=last.deckCount;
      for(const item of timelines[i].inputs)item.disabled=!last.running||i>=last.deckCount;
      buttons[i].textContent='Deck '+String.fromCharCode(65+i)+' · '+
        (!last.running||i>=last.deckCount?'unavailable':last.playing[i]?'Pause':'Play');
    }
    fade.disabled=!last.running;
    master.disabled=!last.running;
  };
  const unsubscribe=bridge.subscribe?.(update)||(()=>{});
  Promise.resolve().then(()=>bridge.snapshot()).then(update).catch(error=>{
    status.textContent='Native status unavailable: '+(error?.message||'unknown');
  });
  return {section,update,dispose:()=>{unsubscribe();section.remove();}};
}
if(typeof document!=='undefined')mountNativeControls();
