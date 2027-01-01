// Missing-file relocation, embedded cover art and Hot Cue Bank Lists.
const stem=name=>String(name||'').replace(/\.[^.]+$/,'').trim().toLowerCase();
const baseName=location=>{
  const last=String(location||'').split(/[\\/]/).pop()||'';
  try{return decodeURIComponent(last).toLowerCase();}catch{return last.toLowerCase();}
};
export const isMissing=track=>!track.seed&&!track.blob;
// Candidate files per missing track: exact file name first, then name without extension.
export function matchMissing(tracks,files){
  return tracks.filter(isMissing).map(track=>{
    const name=baseName(track.location);
    let candidates=name?files.filter(f=>f.name.toLowerCase()===name):[];
    if(!candidates.length){
      const wanted=new Set([stem(name),stem(track.title),String(track.title||'').trim().toLowerCase()].filter(Boolean));
      candidates=files.filter(f=>wanted.has(stem(f.name)));
    }
    return {track,candidates};
  }).filter(match=>match.candidates.length);
}

const latin1=bytes=>Array.from(bytes,n=>String.fromCharCode(n)).join('');
const be=(bytes,at,size=4)=>{let value=0;for(let i=0;i<size;i++)value=value*256+(bytes[at+i]||0);return value;};
const synchsafe=(bytes,at)=>((bytes[at]&127)<<21)|((bytes[at+1]&127)<<14)|((bytes[at+2]&127)<<7)|(bytes[at+3]&127);
export const imageType=data=>data[0]===0xFF&&data[1]===0xD8?'image/jpeg':latin1(data.subarray(1,4))==='PNG'?'image/png':null;
const picture=data=>{const type=data&&imageType(data);return type?{type,data}:null;};

function id3Cover(bytes){
  if(latin1(bytes.subarray(0,3))!=='ID3'||bytes[3]<3||bytes[3]>4)return null;
  const version=bytes[3],end=Math.min(bytes.length,10+synchsafe(bytes,6));
  let at=10;
  if(bytes[5]&64)at+=version===4?synchsafe(bytes,at):4+be(bytes,at);
  while(at+10<=end){
    const id=latin1(bytes.subarray(at,at+4)),size=version===4?synchsafe(bytes,at+4):be(bytes,at+4);
    if(!size||at+10+size>end)break;
    if(id==='APIC'){
      const body=bytes.subarray(at+10,at+10+size),wide=body[0]===1||body[0]===2;
      let i=body.indexOf(0,1)+2; // MIME terminator, then the picture type byte
      if(i<2)return null;
      if(wide){while(i+1<body.length&&(body[i]||body[i+1]))i+=2;i+=2;}
      else{while(i<body.length&&body[i])i++;i++;}
      return picture(body.subarray(i));
    }
    at+=10+size;
  }
  return null;
}
function flacCover(bytes){
  if(latin1(bytes.subarray(0,4))!=='fLaC')return null;
  for(let at=4;at+4<=bytes.length;){
    const last=bytes[at]&128,type=bytes[at]&127,size=be(bytes,at+1,3);
    if(type===6){
      let i=at+8;
      i+=4+be(bytes,i);i+=4+be(bytes,i);i+=16;
      return picture(bytes.subarray(i+4,i+4+be(bytes,i)));
    }
    if(last)break;
    at+=4+size;
  }
  return null;
}
function mp4Cover(bytes){
  const find=(start,end,path)=>{
    for(let at=start;at+8<=end;){
      let size=be(bytes,at),head=8;
      if(size===1){size=be(bytes,at+8,8);head=16;}else if(size===0)size=end-at;
      if(size<head||at+size>end)return null;
      if(latin1(bytes.subarray(at+4,at+8))===path[0]){
        const body=at+head+(path[0]==='meta'?4:0);
        return path.length===1?bytes.subarray(body,at+size):find(body,at+size,path.slice(1));
      }
      at+=size;
    }
    return null;
  };
  if(latin1(bytes.subarray(4,8))!=='ftyp')return null;
  const data=find(0,bytes.length,['moov','udta','meta','ilst','covr','data']);
  return data?picture(data.subarray(8)):null;
}
export function extractCover(buffer){
  const bytes=buffer instanceof Uint8Array?buffer:new Uint8Array(buffer);
  return id3Cover(bytes)||flacCover(bytes)||mp4Cover(bytes);
}

export const ART_PATTERN=/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+=*$/;
// Downscaled JPEG data URL, so covers survive IndexedDB and the JSON library backup.
export async function thumbnail(blob,size=256,doc=globalThis.document){
  const image=await createImageBitmap(blob);
  try{
    const scale=Math.min(1,size/Math.max(image.width,image.height));
    const canvas=doc.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',.85);
  }finally{image.close();}
}
export async function coverFromAudio(buffer){
  const cover=extractCover(buffer);
  if(!cover)return '';
  try{return await thumbnail(new Blob([cover.data],{type:cover.type}));}catch{return '';}
}

// Only explicitly edited fields replace existing frames. Legacy calls without
// field history retain the previous all-fields behavior.
const ID3_FIELDS=Object.freeze({title:['TIT2'],artist:['TPE1'],album:['TALB'],genre:['TCON'],label:['TPUB'],year:['TYER','TDRC'],comments:['COMM'],art:['APIC']});
export function editedId3Fields(track,values,forced=[]){
  const prior=Array.isArray(track.id3EditedFields)?track.id3EditedFields:[];
  return Object.keys(ID3_FIELDS).filter(field=>prior.includes(field)||forced.includes(field)||String(track[field]??'')!==String(values[field]??''));
}
// Writes the library tags into a copy of an MP3 (ID3v2.3/2.4); other frames are kept.
export function writeId3(source,track){
  const bytes=source instanceof Uint8Array?source:new Uint8Array(source);
  let audio=bytes,version=3;const kept=[];
  const explicit=Array.isArray(track.id3EditedFields)?track.id3EditedFields:null;
  const changed=field=>explicit===null||explicit.includes(field);
  let tagged=false;
  if(latin1(bytes.subarray(0,3))==='ID3'){
    tagged=true;version=bytes[3];
    if(version<3||version>4||bytes[5])throw new Error('This ID3 tag layout is not supported; the file was not changed.');
    const end=10+synchsafe(bytes,6);
    if(end>bytes.length)throw new Error('Damaged ID3 tag.');
    const replaced=new Set(Object.entries(ID3_FIELDS).filter(([field])=>changed(field)).flatMap(([,ids])=>ids));
    for(let at=10;at+10<=end&&bytes[at];){
      const size=version===4?synchsafe(bytes,at+4):be(bytes,at+4);
      if(!size||at+10+size>end)throw new Error('Damaged ID3 frame.');
      if(!replaced.has(latin1(bytes.subarray(at,at+4))))kept.push(bytes.subarray(at,at+10+size));
      at+=10+size;
    }
    audio=bytes.subarray(end);
  }else if(!(bytes[0]===0xFF&&(bytes[1]&0xE0)===0xE0))throw new Error('Tags can be written into MP3, FLAC and M4A files only.');
  const sizeBytes=(n,safe)=>safe?[n>>21&127,n>>14&127,n>>7&127,n&127]:[n>>>24&255,n>>16&255,n>>8&255,n&255];
  const frame=(id,body)=>Uint8Array.from([...id].map(c=>c.charCodeAt(0)).concat(sizeBytes(body.length,version===4),[0,0],Array.from(body)));
  const utf16=text=>{const out=[0xFF,0xFE];for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);out.push(c&255,c>>8);}return out;};
  const frames=[...kept];
  for(const [field,id,value] of [['title','TIT2',track.title],['artist','TPE1',track.artist],['album','TALB',track.album],['genre','TCON',track.genre],['label','TPUB',track.label],['year',version===4?'TDRC':'TYER',track.year]])
    if(value&&(!tagged||changed(field)))frames.push(frame(id,[1,...utf16(String(value))]));
  if(track.comments&&(!tagged||changed('comments')))frames.push(frame('COMM',[1,101,110,103,...utf16(''),0,0,...utf16(String(track.comments))]));
  if(ART_PATTERN.test(track.art||'')&&(!tagged||changed('art'))){
    const [head,data]=track.art.split(',');
    frames.push(frame('APIC',[0,...Array.from(head.slice(5,-7),c=>c.charCodeAt(0)),0,3,0,...Array.from(atob(data),c=>c.charCodeAt(0))]));
  }
  const size=frames.reduce((sum,f)=>sum+f.length,0),out=new Uint8Array(10+size+audio.length);
  out.set([73,68,51,version,0,0,...sizeBytes(size,true)]);
  let at=10;for(const f of frames){out.set(f,at);at+=f.length;}
  out.set(audio,at);return out;
}

const concat=parts=>{
  const out=new Uint8Array(parts.reduce((sum,p)=>sum+p.length,0));
  let at=0;for(const part of parts){out.set(part,at);at+=part.length;}
  return out;
};
const u32=n=>Uint8Array.of(n>>>24&255,n>>16&255,n>>8&255,n&255);
const utf8=text=>new TextEncoder().encode(text);
const ascii=text=>Uint8Array.from(text,c=>c.charCodeAt(0));
const artBytes=art=>{
  if(!ART_PATTERN.test(art||''))return null;
  const [head,data]=art.split(',');
  return {type:head.slice(5,-7),data:ascii(atob(data))};
};
// Same rule as MP3: with existing tags only the edited fields are replaced.
const editedFields=(track,tagged)=>{
  const explicit=Array.isArray(track.id3EditedFields)?track.id3EditedFields:null;
  return field=>!tagged||explicit===null||explicit.includes(field);
};

const VORBIS={title:['TITLE'],artist:['ARTIST'],album:['ALBUM'],genre:['GENRE'],label:['LABEL','ORGANIZATION'],year:['DATE','YEAR'],comments:['COMMENT','DESCRIPTION']};
export function writeFlac(source,track){
  const bytes=source instanceof Uint8Array?source:new Uint8Array(source);
  if(latin1(bytes.subarray(0,4))!=='fLaC')throw new Error('Not a FLAC file.');
  const blocks=[];let at=4,last=false;
  while(!last){
    if(at+4>bytes.length)throw new Error('Damaged FLAC metadata.');
    last=!!(bytes[at]&128);const type=bytes[at]&127,size=be(bytes,at+1,3);
    if(at+4+size>bytes.length)throw new Error('Damaged FLAC metadata.');
    blocks.push({type,body:bytes.subarray(at+4,at+4+size)});at+=4+size;
  }
  const le=(b,i)=>(b[i]|b[i+1]<<8|b[i+2]<<16|b[i+3]<<24)>>>0;
  const le32=n=>Uint8Array.of(n&255,n>>8&255,n>>16&255,n>>>24&255);
  const comment=blocks.find(b=>b.type===4),changed=editedFields(track,!!comment);
  let vendor=utf8('VECTOR'),entries=[];
  if(comment){
    const body=comment.body;let i=4+le(body,0);
    vendor=body.subarray(4,i);const count=le(body,i);i+=4;
    for(let n=0;n<count;n++){
      const size=le(body,i);if(i+4+size>body.length)throw new Error('Damaged FLAC comments.');
      entries.push(body.subarray(i+4,i+4+size));i+=4+size;
    }
  }
  for(const [field,keys] of Object.entries(VORBIS)){
    if(!changed(field))continue;
    entries=entries.filter(entry=>!keys.includes(new TextDecoder().decode(entry).split('=')[0].toUpperCase()));
    if(track[field])entries.push(utf8(`${keys[0]}=${track[field]}`));
  }
  const kept=blocks.filter(b=>b.type!==4&&b.type!==1&&!(b.type===6&&changed('art')&&be(b.body,0)===3));
  kept.splice(1,0,{type:4,body:concat([le32(vendor.length),vendor,le32(entries.length),...entries.flatMap(e=>[le32(e.length),e])])});
  const art=changed('art')&&artBytes(track.art);
  if(art)kept.push({type:6,body:concat([u32(3),u32(art.type.length),ascii(art.type),u32(0),u32(0),u32(0),u32(0),u32(0),u32(art.data.length),art.data])});
  if(kept.some(b=>b.body.length>0xFFFFFF))throw new Error('Tag block is too large for FLAC.');
  return concat([ascii('fLaC'),...kept.flatMap((b,i)=>[Uint8Array.of(b.type|(i===kept.length-1?128:0),b.body.length>>16&255,b.body.length>>8&255,b.body.length&255),b.body]),bytes.subarray(at)]);
}

const boxes=data=>{
  const list=[];
  for(let at=0;at<data.length;){
    let size=be(data,at),head=8;
    if(size===1){size=be(data,at+8,8);head=16;}else if(size===0)size=data.length-at;
    if(at+8>data.length||size<head||at+size>data.length)throw new Error('Damaged MP4 structure.');
    list.push({type:latin1(data.subarray(at+4,at+8)),at,size,body:data.subarray(at+head,at+size),raw:data.subarray(at,at+size)});
    at+=size;
  }
  return list;
};
const box=(type,...parts)=>{const body=concat(parts);return concat([u32(body.length+8),ascii(type),body]);};
const ITUNES={title:['\xA9nam'],artist:['\xA9ART'],album:['\xA9alb'],genre:['\xA9gen','gnre'],year:['\xA9day'],comments:['\xA9cmt'],art:['covr']};
export function writeMp4(source,track){
  const bytes=source instanceof Uint8Array?source:new Uint8Array(source);
  if(latin1(bytes.subarray(4,8))!=='ftyp')throw new Error('Not an MP4/M4A file.');
  const top=boxes(bytes),moov=top.find(b=>b.type==='moov');
  if(!moov||top.some(b=>b.type==='moof'))throw new Error('Fragmented MP4 files are not supported.');
  const children=boxes(moov.body),udta=children.find(b=>b.type==='udta');
  const udtaChildren=udta?boxes(udta.body):[],meta=udtaChildren.find(b=>b.type==='meta');
  // ISO files carry version/flags before the children of meta, QuickTime ones do not.
  const skip=meta&&latin1(meta.body.subarray(4,8))!=='hdlr'?4:0;
  const metaChildren=meta?boxes(meta.body.subarray(skip)):[],ilst=metaChildren.find(b=>b.type==='ilst');
  const changed=editedFields(track,!!ilst);
  let items=ilst?boxes(ilst.body):[];
  const data=(kind,value)=>box('data',u32(kind),u32(0),value);
  for(const [field,types] of Object.entries(ITUNES)){
    if(!changed(field))continue;
    items=items.filter(item=>!types.includes(item.type));
    const art=field==='art'&&artBytes(track.art);
    let added=null;
    if(art)added=box('covr',data(art.type==='image/png'?14:13,art.data));
    else if(field!=='art'&&track[field])added=box(types[0],data(1,utf8(String(track[field]))));
    if(added)items.push({raw:added,type:types[0]});
  }
  const list=box('ilst',...items.map(i=>i.raw));
  const hdlr=box('hdlr',u32(0),u32(0),ascii('mdirappl'),u32(0),u32(0),Uint8Array.of(0));
  const others=metaChildren.filter(b=>b.type!=='ilst').map(b=>b.raw);
  if(!meta)others.push(hdlr);
  const newMeta=box('meta',meta?meta.body.subarray(0,skip):u32(0),...others,list);
  const newUdta=box('udta',...udtaChildren.filter(b=>b.type!=='meta').map(b=>b.raw),newMeta);
  const newMoov=box('moov',...children.filter(b=>b.type!=='udta').map(b=>b.raw),newUdta);
  // Audio after moov shifts, so the chunk offsets that point there move with it.
  const delta=newMoov.length-moov.size,end=moov.at+moov.size;
  const shift=data=>{
    for(const b of boxes(data)){
      if(['trak','mdia','minf','stbl'].includes(b.type))shift(b.body);
      else if(b.type==='stco'||b.type==='co64'){
        const width=b.type==='stco'?4:8,count=be(b.body,4);
        for(let i=0;i<count;i++){
          const at=8+i*width;let value=be(b.body,at,width);
          if(value<end)continue;
          value+=delta;
          for(let n=width-1;n>=0;n--){b.body[at+n]=value%256;value=Math.floor(value/256);}
        }
      }
    }
  };
  if(delta)shift(newMoov.subarray(8));
  return concat([bytes.subarray(0,moov.at),newMoov,bytes.subarray(end)]);
}
// Picks the writer from the file content, not its name.
export function writeTags(source,track){
  const bytes=source instanceof Uint8Array?source:new Uint8Array(source);
  if(latin1(bytes.subarray(0,4))==='fLaC')return {data:writeFlac(bytes,track),extension:'flac',mime:'audio/flac'};
  if(latin1(bytes.subarray(4,8))==='ftyp')return {data:writeMp4(bytes,track),extension:'m4a',mime:'audio/mp4'};
  return {data:writeId3(bytes,track),extension:'mp3',mime:'audio/mpeg'};
}

export const BANKS_KEY='vector-cue-banks-v1',BANK_SLOTS=8;
const validSlot=slot=>slot===null||slot&&typeof slot.trackId==='string'&&Number.isFinite(slot.start)&&slot.start>=0&&
  (slot.end===null||Number.isFinite(slot.end)&&slot.end>slot.start);
const validBank=b=>!!b&&typeof b.name==='string'&&Array.isArray(b.slots)&&b.slots.length===BANK_SLOTS&&b.slots.every(validSlot);
export const validateBanks=value=>Array.isArray(value)&&value.length<=50&&value.every(validBank);
// A bank list is a set of cue/loop points that may come from different tracks.
export class HotCueBanks{
  constructor(storage){
    this.storage=storage;
    let value=[];
    try{value=JSON.parse(storage?.getItem(BANKS_KEY)||'[]');}catch{}
    this.banks=(Array.isArray(value)?value:[]).filter(validBank);
  }
  save(){try{this.storage?.setItem(BANKS_KEY,JSON.stringify(this.banks));return true;}catch{return false;}}
  create(name){
    if(this.banks.length>=50)throw new Error('Up to 50 bank lists.');
    this.banks.push({name:String(name||'').trim().slice(0,64)||`Bank ${this.banks.length+1}`,slots:Array(BANK_SLOTS).fill(null)});
    this.save();return this.banks.length-1;
  }
  remove(bank){this.banks.splice(bank,1);this.save();}
  forget(trackId){for(const bank of this.banks)bank.slots=bank.slots.map(slot=>slot?.trackId===trackId?null:slot);this.save();}
  set(bank,slot,value){
    if(!this.banks[bank]||!Number.isInteger(slot)||slot<0||slot>=BANK_SLOTS||!validSlot(value))throw new Error('Invalid bank slot.');
    this.banks[bank].slots[slot]=value;this.save();
  }
}

export function mountHotCueBanks({document:doc,storage,getTracks,getDecks,capture,recall,onError=()=>{}}){
  const banks=new HotCueBanks(storage),panel=doc.createElement('details');
  panel.id='cue-banks';panel.className='cue-banks';
  panel.innerHTML='<summary>HOT CUE BANK LISTS</summary><div class="cue-bank-tools">'+
    '<label>LIST <select class="cue-bank-select" aria-label="Hot cue bank list"></select></label>'+
    '<input class="cue-bank-name" maxlength="64" placeholder="New list name" aria-label="New bank list name">'+
    '<button type="button" class="cue-bank-new">NEW LIST</button><button type="button" class="cue-bank-delete">DELETE LIST</button>'+
    '<label>DECK <select class="cue-bank-deck" aria-label="Deck for bank lists"></select></label></div>'+
    '<div class="cue-bank-slots"></div>';
  doc.querySelector('.library').before(panel);
  const $=s=>panel.querySelector(s),select=$('.cue-bank-select'),deckSelect=$('.cue-bank-deck'),grid=$('.cue-bank-slots');
  getDecks().forEach((letter,i)=>deckSelect.append(new doc.defaultView.Option(letter,String(i))));
  let current=0;
  const button=(text,label,run)=>{
    const node=doc.createElement('button');node.type='button';node.textContent=text;node.setAttribute('aria-label',label);
    node.onclick=async()=>{try{await run();}catch(error){onError(error);}};return node;
  };
  const render=()=>{
    current=Math.max(0,Math.min(current,banks.banks.length-1));
    select.replaceChildren(...banks.banks.map((b,i)=>new doc.defaultView.Option(b.name,String(i))));
    select.value=String(current);$('.cue-bank-delete').disabled=!banks.banks.length;
    grid.replaceChildren();
    const bank=banks.banks[current];if(!bank){grid.textContent='Create a list, then store cue points from any deck.';return;}
    bank.slots.forEach((slot,i)=>{
      const row=doc.createElement('div');row.className='cue-bank-slot';
      const track=slot&&getTracks().find(t=>t.id===slot.trackId);
      const label=slot?`${i+1} · ${track?track.title:'(removed track)'} · ${slot.start.toFixed(2)}s${slot.end===null?'':' LOOP'}`:`${i+1} · empty`;
      const call=button(label,`Call bank slot ${i+1}`,()=>recall(Number(deckSelect.value),track,slot));
      call.disabled=!track;
      row.append(call,
        button('STORE',`Store deck cue in bank slot ${i+1}`,()=>{banks.set(current,i,capture(Number(deckSelect.value)));render();}),
        button('×',`Clear bank slot ${i+1}`,()=>{banks.set(current,i,null);render();}));
      grid.append(row);
    });
  };
  select.onchange=()=>{current=Number(select.value);render();};
  $('.cue-bank-new').onclick=()=>{try{current=banks.create($('.cue-bank-name').value);$('.cue-bank-name').value='';render();}catch(error){onError(error);}};
  $('.cue-bank-delete').onclick=()=>{if(banks.banks[current]&&doc.defaultView.confirm(`Delete "${banks.banks[current].name}"?`)){banks.remove(current);render();}};
  render();
  return {element:panel,refresh:render,banks};
}
// What is wrong or incomplete in a collection. Pure: the caller decides how a key is read.
export function collectionReport(tracks,{hasKey=t=>!!t.musicalKey}={}){
  const own=tracks.filter(t=>!t.seed),where=test=>own.filter(test),groups=new Map();
  for(const t of own){
    const id=[t.artist,t.title].map(v=>String(v||'').trim().toLowerCase()).join('\u0000')+'\u0000'+Math.round((Number(t.duration)||0)/2);
    if(!groups.has(id))groups.set(id,[]);groups.get(id).push(t);
  }
  return {total:own.length,sections:[
    ['Missing audio file',where(isMissing)],
    ['No BPM',where(t=>!(t.bpm>0))],
    ['Estimated BPM, not verified',where(t=>t.bpm>0&&t.estimated)],
    ['No musical key',where(t=>!hasKey(t))],
    ['No artist',where(t=>!String(t.artist||'').trim())],
    ['No genre',where(t=>!String(t.genre||'').trim())],
    ['Possible duplicates',[...groups.values()].filter(g=>g.length>1).flat()]
  ].map(([label,list])=>({label,tracks:list}))};
}
export function reportText({total,sections}){
  return [`VECTOR collection check · ${total} tracks (demo loops excluded)`,...sections.flatMap(({label,tracks})=>['',`${label}: ${tracks.length}`,...tracks.map(t=>`  ${[t.artist,t.title].filter(Boolean).join(' - ')}`)])].join('\n')+'\n';
}
