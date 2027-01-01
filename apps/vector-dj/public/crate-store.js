const NAME_LIMIT=60,CRATE_LIMIT=100,TRACK_LIMIT=5000,CATALOG_TEXT_LIMIT=2000000;
export const CRATE_KEY='vector-crates-v1';
export async function withCrateLock(change,locks=globalThis.navigator?.locks){return locks?.request?locks.request(CRATE_KEY,change):change();}
const cleanText=(value,max,label)=>{if(typeof value!=='string'||!value.trim()||value.length>max||/[\u0000-\u001f\u007f]/.test(value))throw new Error(`Invalid ${label}.`);return value.trim();};
// Folders live in the name: "Folder / Sub / Name". Each part keeps the 60 character limit.
export const FOLDER_SEPARATOR=' / ';
export function crateName(value){
  const parts=cleanText(value,200,'crate name (1–200 characters with folders)').split(FOLDER_SEPARATOR);
  if(parts.length>8)throw new Error('Crate folders can be at most 7 levels deep.');
  return parts.map(part=>cleanText(part,NAME_LIMIT,'crate name (1–60 characters)')).join(FOLDER_SEPARATOR);
}
export function folderPath(folder,name){
  const parts=String(folder||'').split('/').map(part=>part.trim()).filter(Boolean);
  return crateName([...parts,String(name)].join(FOLDER_SEPARATOR));
}
export function validateCatalog(value){
  if(value?.format!=='vector-crates'||value.version!==1||!Array.isArray(value.crates)||value.crates.length>CRATE_LIMIT)throw new Error('Use an VECTOR crates backup with at most 100 crates.');
  const ids=new Set(),names=new Set();
  const crates=value.crates.map(crate=>{
    const id=cleanText(crate?.id,160,'crate ID'),name=crateName(crate?.name),key=name.toLocaleLowerCase();
    if(ids.has(id)||names.has(key))throw new Error('Crate IDs and names must be unique.');ids.add(id);names.add(key);
    if(!Array.isArray(crate.trackIds)||crate.trackIds.length>TRACK_LIMIT)throw new Error('A crate can contain at most 5000 tracks.');
    const trackIds=crate.trackIds.map(id=>cleanText(id,1024,'track ID'));
    return {id,name,trackIds};
  });
  return {format:'vector-crates',version:1,revision:Number.isSafeInteger(value.revision)&&value.revision>=0?value.revision:0,crates};
}
const empty=()=>({format:'vector-crates',version:1,revision:0,crates:[]});
export class CrateStore{
  constructor(storage=null,{makeId=()=>`crate-${crypto.randomUUID()}`}={}){this.storage=storage;this.makeId=makeId;this.data=empty();this.recoveryText=null;this.refresh();}
  refresh(){const raw=this.storage?.getItem(CRATE_KEY);if(raw!==null&&raw!==undefined){if(raw.length>CATALOG_TEXT_LIMIT)throw new Error('Crates backup is too large.');this.data=validateCatalog(JSON.parse(raw));this.recoveryText=JSON.stringify(this.data).length>CATALOG_TEXT_LIMIT?raw:null;}else{this.data=empty();this.recoveryText=null;}return this.snapshot();}
  snapshot(){return structuredClone(this.data);}
  commit(change){
    if(this.storage)this.refresh();const next=this.snapshot();change(next.crates);const valid=validateCatalog(next);valid.revision=this.data.revision+1;
    const text=JSON.stringify(valid);if(text.length>CATALOG_TEXT_LIMIT)throw new Error('Crates backup is too large.');
    if(this.storage)this.storage.setItem(CRATE_KEY,text);this.data=valid;this.recoveryText=null;return this.snapshot();
  }
  create(name){const id=this.makeId();this.commit(crates=>crates.push({id,name:crateName(name),trackIds:[]}));return id;}
  find(crates,id){const crate=crates.find(c=>c.id===id);if(!crate)throw new Error('This crate no longer exists.');return crate;}
  rename(id,name){return this.commit(crates=>{this.find(crates,id).name=crateName(name);});}
  remove(id){return this.commit(crates=>{const crate=this.find(crates,id);crates.splice(crates.indexOf(crate),1);});}
  addTracks(id,trackIds){return this.commit(crates=>{const crate=this.find(crates,id),known=new Set(crate.trackIds);for(const trackId of trackIds)if(!known.has(trackId)){crate.trackIds.push(trackId);known.add(trackId);}});}
  removeTracks(id,trackIds){const removed=new Set(trackIds);return this.commit(crates=>{const crate=this.find(crates,id);crate.trackIds=crate.trackIds.filter(id=>!removed.has(id));});}
  move(id,trackId,direction){
    if(![-1,1].includes(direction))throw new Error('Choose move up or down.');
    return this.commit(crates=>{const crate=this.find(crates,id),from=crate.trackIds.indexOf(trackId),to=from+direction;if(from<0)throw new Error('This track is not in the crate.');if(to>=0&&to<crate.trackIds.length)[crate.trackIds[from],crate.trackIds[to]]=[crate.trackIds[to],crate.trackIds[from]];});
  }
  moveAt(id,index,trackId,direction,revision,recoveryText=this.recoveryText){
    if(![-1,1].includes(direction)||!Number.isInteger(index))throw new Error('Choose a valid row and direction.');
    return this.commit(crates=>{if(this.data.revision!==revision||this.recoveryText!==recoveryText)throw new Error('The crate changed in another session. Refresh and try again.');const crate=this.find(crates,id),to=index+direction;if(crate.trackIds[index]!==trackId)throw new Error('This crate row changed. Refresh and try again.');if(to>=0&&to<crate.trackIds.length)[crate.trackIds[index],crate.trackIds[to]]=[crate.trackIds[to],crate.trackIds[index]];});
  }
  editAt(id,index,trackId,operation,revision,recoveryText=this.recoveryText){
    if(!Number.isInteger(index)||!['duplicate','remove'].includes(operation))throw new Error('Choose a valid crate row and action.');
    return this.commit(crates=>{if(this.data.revision!==revision||this.recoveryText!==recoveryText)throw new Error('The crate changed in another session. Refresh and try again.');const crate=this.find(crates,id);if(crate.trackIds[index]!==trackId)throw new Error('This crate row changed. Refresh and try again.');if(operation==='duplicate')crate.trackIds.splice(index+1,0,trackId);else crate.trackIds.splice(index,1);});
  }
  exportText(){if(this.storage)this.refresh();const snapshot=this.snapshot(),pretty=JSON.stringify(snapshot,null,2);if(pretty.length<=CATALOG_TEXT_LIMIT)return pretty;const compact=JSON.stringify(snapshot);if(compact.length<=CATALOG_TEXT_LIMIT)return compact;if(this.recoveryText!==null)return this.recoveryText;throw new Error('Crates backup is too large.');}
  importText(text){
    if(typeof text!=='string'||text.length>CATALOG_TEXT_LIMIT)throw new Error('Crates backup is too large.');let parsed;try{parsed=JSON.parse(text);}catch{throw new Error('Paste valid crates JSON.');}const imported=validateCatalog(parsed);
    // Legacy text can fit the read limit but exceed it once normalized (e.g. omitted revision).
    // Recover exact accepted text only into an uninitialized store; never merge or overwrite.
    if(JSON.stringify(imported).length>CATALOG_TEXT_LIMIT){
      if(this.storage)this.refresh();
      if(this.data.revision!==0||this.data.crates.length||this.storage?.getItem(CRATE_KEY)!=null)throw new Error('Crates backup is too large to merge. Recover it in a fresh library.');
      if(this.storage)this.storage.setItem(CRATE_KEY,text);this.data=imported;this.recoveryText=text;return this.snapshot();
    }
    return this.commit(crates=>{for(const crate of imported.crates){const at=crates.findIndex(c=>c.id===crate.id);if(at<0)crates.push(crate);else crates[at]=crate;}});
  }
}
export function crateTracks(crate,tracks){const byId=new Map(tracks.map(t=>[t.id,t]));return crate.trackIds.map(id=>byId.get(id)).filter(Boolean);}
