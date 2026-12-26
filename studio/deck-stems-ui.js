// Per-deck stem controls. Files stay in this session only.
export const STEM_NAMES=['vocals','drums','bass','other'];
// Match by file name when all four roles are named; otherwise keep the chosen order.
export function orderStemFiles(files){
  if(files.length!==4)throw new Error('Choose exactly four files: vocals, drums, bass, other.');
  const named=STEM_NAMES.map(name=>files.filter(file=>file.name.toLowerCase().includes(name)));
  return named.every(list=>list.length===1)&&new Set(named.map(list=>list[0])).size===4?named.map(list=>list[0]):[...files];
}
export function mountDeckStems({root,letter,getDeck,ensureAudio,decode,notify,onError}){
  const document=root.ownerDocument,make=(tag,props={})=>Object.assign(document.createElement(tag),props);
  const panel=make('div',{className:'deck-stems'}),input=make('input',{type:'file',multiple:true,accept:'audio/*,.wav,.flac,.aiff',hidden:true});
  const load=make('button',{type:'button',className:'stems-load',textContent:'STEMS…',title:'Load four pre-separated stems of this track'});
  const remove=make('button',{type:'button',className:'stems-remove',textContent:'✕',title:'Play the original track again'});
  load.setAttribute('aria-label',`Deck ${letter} load stems`);remove.setAttribute('aria-label',`Deck ${letter} remove stems`);
  panel.append(load,input);
  const strips=['VOC','DRM','BASS','OTH'].map((label,i)=>{
    const strip=make('span',{className:'stem-control'}),mute=make('button',{type:'button',className:'stem-mute',textContent:label,title:'Click: mute · Shift-click: solo'}),level=make('input',{type:'range',min:'0',max:'1',step:'0.01',value:'1'});
    mute.setAttribute('aria-label',`Deck ${letter} ${STEM_NAMES[i]} mute`);level.setAttribute('aria-label',`Deck ${letter} ${STEM_NAMES[i]} level`);
    mute.onclick=event=>{const stems=getDeck()?.stems;if(!stems)return;getDeck().setStem(i,event.shiftKey?{solo:stems.solo!==i}:{muted:!stems.muted[i]});render();};
    level.oninput=()=>{if(getDeck()?.stems)getDeck().setStem(i,{level:Number(level.value)});};
    strip.append(mute,level);panel.append(strip);return {mute,level};
  });
  panel.append(remove);root.append(panel);
  let shown='';
  function render(){
    const stems=getDeck()?.stems,state=stems?`${stems.muted}|${stems.solo}`:'none';if(state===shown)return;
    if(shown==='none'||!stems)strips.forEach(({level},i)=>{level.value=String(stems?.levels[i]??1);});
    shown=state;panel.classList.toggle('active',!!stems);
    strips.forEach(({mute},i)=>{const off=!!stems&&(stems.muted[i]||stems.solo>=0&&stems.solo!==i);mute.classList.toggle('off',off);mute.setAttribute('aria-pressed',String(off));});
  }
  load.onclick=()=>input.click();
  input.onchange=async()=>{
    try{
      const files=orderStemFiles([...input.files]);await ensureAudio();const deck=getDeck(),buffer=deck?.buffer;
      if(!buffer)throw new Error('Load the original track first.');if(deck.playing)throw new Error('Pause this deck before loading stems.');
      load.textContent='DECODING…';const stems=[];for(const file of files)stems.push(await decode(deck.ctx,await file.arrayBuffer()));
      if(deck.buffer!==buffer)throw new Error('The deck loaded another track; stems were discarded.');
      deck.attachStems(stems);shown='';render();notify(`Stems loaded on deck ${letter}.`);
    }catch(error){onError(error);}finally{load.textContent='STEMS…';input.value='';}
  };
  remove.onclick=()=>{try{getDeck()?.detachStems();render();}catch(error){onError(error);}};
  return {render};
}
