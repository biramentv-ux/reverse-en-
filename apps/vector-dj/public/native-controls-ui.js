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
    actions.append(button);buttons.push(button);
  }
  const fade=document.createElement('input');
  fade.type='range';fade.className='native-crossfade';fade.min='-1';fade.max='1';fade.step='0.05';fade.value='0';
  fade.setAttribute('aria-label','Native crossfader');fade.disabled=true;
  fade.onchange=async()=>{
    try{await bridge.control({action:'crossfade',value:Number(fade.value)});}
    catch(error){status.textContent='Crossfader failed: '+(error?.message||'device unavailable');}
  };
  const fadeLabel=document.createElement('label');fadeLabel.textContent='Native crossfader ';fadeLabel.append(fade);
  section.append(title,hint,status,actions,fadeLabel);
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
      buttons[i].textContent='Deck '+String.fromCharCode(65+i)+' · '+
        (!last.running||i>=last.deckCount?'unavailable':last.playing[i]?'Pause':'Play');
    }
    fade.disabled=!last.running;
  };
  const unsubscribe=bridge.subscribe?.(update)||(()=>{});
  Promise.resolve().then(()=>bridge.snapshot()).then(update).catch(error=>{
    status.textContent='Native status unavailable: '+(error?.message||'unknown');
  });
  return {section,update,dispose:()=>{unsubscribe();section.remove();}};
}
if(typeof document!=='undefined')mountNativeControls();
