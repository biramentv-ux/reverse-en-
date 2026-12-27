// Per-deck stem controls. AI results are cached in this browser; chosen files are not.
import {GrooveCircuit,GROOVES} from './groove-circuit.js';
import {DECK_MODEL,DECK_MAX_SECONDS,installedModel,installModel,resampleToModelRate,stemKey,saveStems,loadStems} from './ai-stems-onnx.js';
export const STEM_NAMES=['vocals','drums','bass','other'];
// Match by file name when all four roles are named; otherwise keep the chosen order.
export function orderStemFiles(files){
  if(files.length!==4)throw new Error('Choose exactly four files: vocals, drums, bass, other.');
  const named=STEM_NAMES.map(name=>files.filter(file=>file.name.toLowerCase().includes(name)));
  return named.every(list=>list.length===1)&&new Set(named.map(list=>list[0])).size===4?named.map(list=>list[0]):[...files];
}
// One separation at a time: the model needs about 1 GB of memory.
let separating=false;
function runWorker(audio,onProgress){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./ai-stems-worker.js',import.meta.url),{type:'module'});
    const finish=(fn,value)=>{worker.terminate();fn(value);};
    worker.onmessage=({data})=>{if(data.type==='progress')onProgress(data);else if(data.type==='done')finish(resolve,data.stems);else finish(reject,new Error(data.message));};
    worker.onerror=event=>finish(reject,new Error(event.message||'The AI worker failed to start.'));
    worker.postMessage(audio,[audio.left.buffer,audio.right.buffer]);
  });
}
// Resample the model output back to the deck's clock and exact length.
async function toDeckStems(stems,buffer,Offline){
  const out=[];
  for(const role of STEM_NAMES){
    const [left,right]=stems[role],ctx=new Offline(2,buffer.length,buffer.sampleRate),audio=ctx.createBuffer(2,left.length,44100);
    audio.copyToChannel(left,0);audio.copyToChannel(right,1);
    const source=ctx.createBufferSource();source.buffer=audio;source.connect(ctx.destination);source.start();out.push(await ctx.startRendering());
  }
  return out;
}
export function mountDeckStems({root,letter,getDeck,ensureAudio,decode,notify,onError,getTrack=()=>null,onStems=()=>{}}){
  const document=root.ownerDocument,make=(tag,props={})=>Object.assign(document.createElement(tag),props);
  const panel=make('div',{className:'deck-stems'}),input=make('input',{type:'file',multiple:true,accept:'audio/*,.wav,.flac,.aiff',hidden:true});
  const load=make('button',{type:'button',className:'stems-load',textContent:'STEMS…',title:'Load four pre-separated stems of this track'});
  const remove=make('button',{type:'button',className:'stems-remove',textContent:'✕',title:'Play the original track again'});
  load.setAttribute('aria-label',`Deck ${letter} load stems`);remove.setAttribute('aria-label',`Deck ${letter} remove stems`);
  const ai=make('button',{type:'button',className:'stems-ai',textContent:'AI STEMS',title:'Separate the loaded track into stems on this computer'});
  ai.setAttribute('aria-label',`Deck ${letter} AI stem separation`);
  panel.append(ai,load,input);
  const strips=['VOC','DRM','BASS','OTH'].map((label,i)=>{
    const strip=make('span',{className:'stem-control'}),mute=make('button',{type:'button',className:'stem-mute',textContent:label,title:'Click: mute · Shift-click: solo'}),level=make('input',{type:'range',min:'0',max:'1',step:'0.01',value:'1'});
    mute.setAttribute('aria-label',`Deck ${letter} ${STEM_NAMES[i]} mute`);level.setAttribute('aria-label',`Deck ${letter} ${STEM_NAMES[i]} level`);
    mute.onclick=event=>{const stems=getDeck()?.stems;if(!stems)return;getDeck().setStem(i,event.shiftKey?{solo:stems.solo!==i}:{muted:!stems.muted[i]});render();};
    level.oninput=()=>{if(getDeck()?.stems)getDeck().setStem(i,{level:Number(level.value)});};
    strip.append(mute,level);panel.append(strip);return {mute,level};
  });
  const circuit=new GrooveCircuit({getDeck,getTrack});
  const groove=make('select',{className:'groove-pick'});groove.setAttribute('aria-label',`Deck ${letter} Groove Circuit drum loop`);
  groove.append(make('option',{value:'',textContent:'GROOVE OFF'}),...Object.keys(GROOVES).map(name=>make('option',{value:name,textContent:'GROOVE '+name.toUpperCase()})));
  groove.onchange=()=>{try{if(groove.value)circuit.start(groove.value);else circuit.stop();}catch(error){circuit.stop();groove.value='';onError(error);}shown='';render();};
  panel.append(groove,remove);root.append(panel);
  let shown='';
  function render(){
    circuit.sync();if(!circuit.active)groove.value='';
    const stems=getDeck()?.stems,state=stems?`${stems.muted}|${stems.solo}`:'none';if(state===shown)return;
    if(shown==='none'||!stems)strips.forEach(({level},i)=>{level.value=String(stems?.levels[i]??1);});
    shown=state;panel.classList.toggle('active',!!stems);
    strips.forEach(({mute},i)=>{const off=!!stems&&(stems.muted[i]||stems.solo>=0&&stems.solo!==i);mute.classList.toggle('off',off);mute.setAttribute('aria-pressed',String(off));});
  }
  let ready=null;
  function attach(){
    const deck=getDeck();if(deck?.buffer!==ready.buffer){ready=null;ai.textContent='AI STEMS';throw new Error('The deck loaded another track; the AI stems were discarded.');}
    if(deck.playing){ai.textContent='LOAD AI STEMS';notify(`AI stems for deck ${letter} are ready. Pause the deck and press LOAD AI STEMS.`);return;}
    deck.attachStems(ready.stems);onStems();ready=null;shown='';ai.textContent='AI STEMS';render();notify(`AI stems loaded on deck ${letter}.`);
  }
  async function separate(){
    const window=document.defaultView;await ensureAudio();const buffer=getDeck()?.buffer;
    if(!buffer)throw new Error('Load a track first.');
    if(buffer.duration>DECK_MAX_SECONDS)throw new Error(`AI stems support tracks up to ${DECK_MAX_SECONDS/60} minutes.`);
    const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;
    ai.textContent='AI: CHECKING';
    // The cache is an optimisation: any failure falls back to a fresh separation.
    const key=await stemKey(buffer).catch(()=>null);
    let stems=key?await loadStems(key).catch(()=>null):null;
    if(!stems){
      if(!await installedModel()){
        if(!window.confirm(`Install the AI model (${Math.round(DECK_MODEL.bytes/1e6)} MB) from ${DECK_MODEL.page}?\nThe model card declares an MIT licence. It is stored in this browser.`))return;
        await installModel({onProgress:part=>{ai.textContent=`MODEL ${Math.floor(part*100)}%`;}});notify('AI model installed in this browser.');
      }
      ai.textContent='AI: PREPARING';
      const audio=await resampleToModelRate(buffer,Offline,DECK_MAX_SECONDS);
      stems=await runWorker(audio,p=>{ai.textContent=`AI ${p.done}/${p.total} ${p.provider==='webgpu'?'GPU':'CPU'}`;});
      if(key)await saveStems(key,stems).catch(()=>notify('The stems could not be cached (browser storage is full or unavailable).'));
    }
    ready={buffer,stems:await toDeckStems(stems,buffer,Offline)};attach();
  }
  ai.onclick=async()=>{
    try{
      if(ready)return attach();
      if(separating)return notify('Another AI separation is running. Try again when it finishes.');
      separating=true;ai.disabled=true;
      try{await separate();}finally{separating=false;ai.disabled=false;if(!ready)ai.textContent='AI STEMS';}
    }catch(error){onError(error);}
  };
  load.onclick=()=>input.click();
  input.onchange=async()=>{
    try{
      const files=orderStemFiles([...input.files]);await ensureAudio();const deck=getDeck(),buffer=deck?.buffer;
      if(!buffer)throw new Error('Load the original track first.');if(deck.playing)throw new Error('Pause this deck before loading stems.');
      load.textContent='DECODING…';const stems=[];for(const file of files)stems.push(await decode(deck.ctx,await file.arrayBuffer()));
      if(deck.buffer!==buffer)throw new Error('The deck loaded another track; stems were discarded.');
      deck.attachStems(stems);onStems();shown='';render();notify(`Stems loaded on deck ${letter}.`);
    }catch(error){onError(error);}finally{load.textContent='STEMS…';input.value='';}
  };
  remove.onclick=()=>{try{circuit.stop();getDeck()?.detachStems();render();}catch(error){onError(error);}};
  return {render};
}
