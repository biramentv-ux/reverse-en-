import {keyRelationship} from './harmonic-key.js';

// Local collection similarity only. NOT rekordbox Radar AI, streaming search,
// licensed recommendation models, or a cloud recommendation service.
export const SUGGESTION_MODES=Object.freeze(['collection-radar','era','mood','association','related']);
export const MATCHING_KEY='orbit.rekordbox.matching.v1';
export const MAX_MATCHES=256;
const norm=value=>String(value??'').trim().toLocaleLowerCase();
const title=value=>String(value??'').trim();
const number=(v,min,max)=>{
  const n=Number(v);
  return v!==null&&v!==undefined&&v!==''&&Number.isFinite(n)&&n>=min&&n<=max?n:null;
};
const attributes=track=>track?.rekordbox?.attributes||{};
const field=(track,key,alternate)=>title(track?.[key]||attributes(track)[alternate]||'');
export function collectionFeatures(track){
  if(!track||typeof track!=='object')return null;
  return {
    id:title(track.id),name:field(track,'title','Name'),
    artist:field(track,'artist','Artist'),album:field(track,'album','Album'),
    genre:field(track,'genre','Genre'),label:field(track,'label','Label'),
    composer:field(track,'composer','Composer'),
    key:field(track,'musicalKey','Tonality'),
    bpm:number(track.bpm??attributes(track).AverageBpm,40,300),
    year:number(track.year??attributes(track).Year,1800,2200),
    rating:number(track.rating,0,5),
    hasAudio:!!(track.seed||track.blob)
  };
}
export function validateSuggestionSettings(value={}){
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid suggestion options.');
  const mode=value.mode??'collection-radar';
  if(!SUGGESTION_MODES.includes(mode))throw Error('Unsupported suggestion mode.');
  const bpmWindow=value.bpmWindow??8,maxResults=value.maxResults??12;
  if(!Number.isFinite(bpmWindow)||bpmWindow<1||bpmWindow>32)
    throw Error('BPM tolerance must be 1–32.');
  if(!Number.isInteger(maxResults)||maxResults<1||maxResults>40)
    throw Error('Limit recommendations to 1–40 tracks.');
  return {mode,bpmWindow,maxResults,matchKey:!!value.matchKey,onlyReady:!!value.onlyReady};
}
const normalized=(x)=>norm(x);
export function rankCollectionTracks(tracks,reference,options={}){
  const {mode,bpmWindow,maxResults,matchKey,onlyReady}=validateSuggestionSettings(options);
  if(!Array.isArray(tracks)||tracks.length>10000)throw Error('Collection must contain no more than 10,000 tracks.');
  const base=collectionFeatures(reference);
  if(!base?.id)return [];
  const choices=[];
  for(const track of tracks){
    const item=collectionFeatures(track);
    if(!item?.id||item.id===base.id||(onlyReady&&!item.hasAudio))continue;
    let points=0,weight=0;
    const reasons=[];
    const add=(value,total,label)=>{
      if(total<=0)return;
      points+=Math.max(0,Math.min(total,value));weight+=total;
      if(value>0&&label)reasons.push(label);
    };
    if(base.bpm!==null&&item.bpm!==null){
      const difference=Math.abs(base.bpm-item.bpm);
      // Half/double-time detection belongs to independent beat-grid analysis,
      // not a naive BPM recommendation. Never invent a match.
      const similarity=Math.max(0,1-difference/bpmWindow);
      add(similarity*40,40,difference<=bpmWindow?'BPM Δ'+difference.toFixed(1):null);
    }
    const keyRelation=keyRelationship(base.key,item.key);
    if(base.key&&item.key&&keyRelation!=='unknown'){
      add(({same:32,relative:27,adjacent:22,other:0})[keyRelation],32,
        keyRelation!=='other'?'Harmonic '+keyRelation:null);
    }
    if(matchKey&&!['same','relative','adjacent'].includes(keyRelation))continue;
    const same=(name,importance)=>{
      const a=normalized(base[name]),b=normalized(item[name]);
      if(!a||!b)return;
      add(a===b?importance:0,importance,a===b?name:null);
    };
    if(mode==='collection-radar'||mode==='related'){
      same('genre',18);same('artist',5);same('label',5);
    }else if(mode==='mood'){
      same('genre',35);same('album',5);
    }else if(mode==='association'){
      same('artist',28);same('album',27);same('label',30);same('composer',25);
    }else if(mode==='era'){
      if(base.year!==null&&item.year!==null){
        const years=Math.abs(base.year-item.year);
        add(Math.max(0,40-years*8),40,years<=4?'Year Δ'+years:null);
      }
      same('genre',8);
    }
    if(mode==='related'){
      if(base.bpm===null||item.bpm===null||Math.abs(base.bpm-item.bpm)>bpmWindow)continue;
      if(base.key&&item.key&&keyRelation!=='unknown'&&keyRelation==='other')continue;
    }
    if(mode==='association'&&!reasons.some(r=>['artist','album','label','composer'].includes(r)))continue;
    if(mode==='era'&&(base.year===null||item.year===null))continue;
    if(mode==='mood'&&base.genre&&!item.genre)continue;
    // No comparable facts means no recommendation, rather than a made-up match.
    if(!weight||points<=0)continue;
    const score=Math.round(points/weight*100);
    if(score<5)continue;
    choices.push({track,score,reasons:reasons.slice(0,4),bpmDifference:
      base.bpm!==null&&item.bpm!==null?Math.abs(base.bpm-item.bpm):null});
  }
  choices.sort((a,b)=>b.score-a.score||
    (a.bpmDifference??Infinity)-(b.bpmDifference??Infinity)||
    String(a.track.id).localeCompare(String(b.track.id)));
  return choices.slice(0,maxResults);
}
const safeId=value=>typeof value==='string'&&value.trim().length>0&&
  value.length<=180&&!/[\u0000-\u001f\u007f]/u.test(value);
const pairKey=(a,b)=>[a,b].sort().join('\u0001');
export function validateMatchingCatalog(value){
  if(!value||value.format!=='orbit-rekordbox-matching'||value.version!==1||
    !Array.isArray(value.pairs)||value.pairs.length>MAX_MATCHES)
    throw Error('Invalid related-track matching catalog.');
  const seen=new Set();
  const pairs=value.pairs.map(item=>{
    const a=item?.a,b=item?.b;
    if(!safeId(a)||!safeId(b)||a===b)throw Error('Invalid track pair.');
    const key=pairKey(a,b);
    if(seen.has(key))throw Error('Duplicate matched pair.');
    seen.add(key);
    return {a,b};
  });
  return {format:'orbit-rekordbox-matching',version:1,pairs};
}
const empty=()=>({format:'orbit-rekordbox-matching',version:1,pairs:[]});
export class MatchingStore{
  constructor(storage=null){this.storage=storage;this.data=empty();this.reload();}
  reload(){
    const raw=this.storage?.getItem(MATCHING_KEY);
    if(raw===null||raw===undefined){this.data=empty();return this.all();}
    if(raw.length>90000)throw Error('Matching catalog is too large.');
    this.data=validateMatchingCatalog(JSON.parse(raw));
    return this.all();
  }
  all(){return this.data.pairs.map(({a,b})=>({a,b}));}
  commit(pairs){
    const next=validateMatchingCatalog({format:'orbit-rekordbox-matching',version:1,pairs});
    if(this.storage)this.storage.setItem(MATCHING_KEY,JSON.stringify(next));
    this.data=next;
    return this.all();
  }
  add(a,b){
    if(!safeId(a)||!safeId(b)||a===b)throw Error('Choose two different valid tracks.');
    if(this.storage)this.reload();
    const before=this.all();
    if(before.some(pair=>pairKey(pair.a,pair.b)===pairKey(a,b)))return false;
    if(before.length>=MAX_MATCHES)throw Error('Maximum 256 saved track matches.');
    this.commit([...before,{a,b}]);return true;
  }
  remove(a,b){
    if(!safeId(a)||!safeId(b))throw Error('Invalid match.');
    if(this.storage)this.reload();
    const before=this.all(),target=pairKey(a,b);
    const remaining=before.filter(pair=>pairKey(pair.a,pair.b)!==target);
    if(before.length===remaining.length)return false;
    this.commit(remaining);return true;
  }
  forTrack(id){
    if(!safeId(id))return [];
    return this.all().flatMap(pair=>pair.a===id?[pair.b]:pair.b===id?[pair.a]:[]);
  }
}
