import {BG_STRINGS,BG_EXTRA,BG_HELP,BG_STUDIO_DESIGN,BG_TRAKTOR_COCKPIT} from './i18n-bg.js';

export const LANGUAGE_STORAGE_KEY='orbit.ui.language.v1';
export const SUPPORTED_LANGUAGES=Object.freeze(['bg','en']);
const BG=Object.freeze({...BG_STRINGS,...BG_EXTRA,...BG_HELP,...BG_STUDIO_DESIGN,...BG_TRAKTOR_COCKPIT});
const ATTRIBUTES=['aria-label','title','placeholder'];
const SKIP='script,style,textarea,pre,code,[contenteditable="true"],#tracks,'+
  '#rbx-suggest-results,#rbx-match-list,#rbx-suggest-track,#rbx-export-playlist,'+
  '.track-row,.track-title,.user-song-name,.track-metadata';
export const translationCount=Object.keys(BG).length;

// Exact UI strings only: music titles, artist names, file paths and user-entered
// metadata are NEVER sent to an API, auto-translated or persisted as translations.
export function translateUiText(raw,language='bg'){
  if(language!=='bg'||typeof raw!=='string'||!raw)return raw;
  const match=/^(\s*)([\s\S]*?)(\s*)$/.exec(raw);
  if(!match)return raw;
  const key=match[2].replace(/\s+/g,' ').trim();
  if(!key)return raw;
  const translated=BG[key];
  if(typeof translated!=='string'||!translated)return raw;
  return match[1]+translated+match[3];
}
export function preferredLanguage({storage=null,navigatorLanguage='en'}={}){
  try{
    const stored=storage?.getItem(LANGUAGE_STORAGE_KEY);
    if(SUPPORTED_LANGUAGES.includes(stored))return stored;
  }catch{} // Private browsing or browser storage disabled: use browser locale.
  return /^bg(?:-|$)/i.test(String(navigatorLanguage))?'bg':'en';
}

export function mountLanguagePack({document:doc=document,storage=null,
  navigatorLanguage=null,observe=true}={}){
  const root=doc?.documentElement;
  const switcher=doc?.querySelector('#ui-language');
  if(!root||!switcher)throw Error('ORBIT language switcher is missing.');
  if(root.dataset.orbitI18nMounted==='true')throw Error('Language pack already mounted.');
  root.dataset.orbitI18nMounted='true';
  const win=doc.defaultView,nav=navigatorLanguage??win?.navigator?.language??'en';
  let current=preferredLanguage({storage,navigatorLanguage:nav});
  const originalNodes=new WeakMap(),originalAttributes=new WeakMap();
  let observer=null,scheduled=false;
  const touched=new Set();
  const hiddenUserData=element=>!!element?.closest?.(SKIP);
  function translateNode(node){
    if(!node)return;
    if(node.nodeType===3){
      if(hiddenUserData(node.parentElement))return;
      const value=node.nodeValue;
      let previous=originalNodes.get(node);
      if(!previous||value!==previous.source&&value!==previous.output)
        previous={source:value,output:value};
      const output=translateUiText(previous.source,current);
      originalNodes.set(node,{source:previous.source,output});
      if(value!==output)node.nodeValue=output;
      return;
    }
    if(node.nodeType!==1&&node.nodeType!==9&&node.nodeType!==11)return;
    if(node.nodeType===1){
      if(hiddenUserData(node))return;
      let saved=originalAttributes.get(node);
      if(!saved){saved=new Map();originalAttributes.set(node,saved);}
      for(const attr of ATTRIBUTES){
        if(!node.hasAttribute(attr))continue;
        const value=node.getAttribute(attr);
        let previous=saved.get(attr);
        if(!previous||value!==previous.source&&value!==previous.output)
          previous={source:value,output:value};
        const output=translateUiText(previous.source,current);
        saved.set(attr,{source:previous.source,output});
        if(value!==output)node.setAttribute(attr,output);
      }
    }
    const walker=doc.createTreeWalker(node,4|1);
    let child=walker.nextNode();
    while(child){
      if(child.nodeType===3)translateNode(child);
      else if(child.nodeType===1&&child!==node){
        if(!hiddenUserData(child)){
          let saved=originalAttributes.get(child);
          if(!saved){saved=new Map();originalAttributes.set(child,saved);}
          for(const attr of ATTRIBUTES){
            if(!child.hasAttribute(attr))continue;
            const value=child.getAttribute(attr);
            let previous=saved.get(attr);
            if(!previous||value!==previous.source&&value!==previous.output)
              previous={source:value,output:value};
            const output=translateUiText(previous.source,current);
            saved.set(attr,{source:previous.source,output});
            if(value!==output)child.setAttribute(attr,output);
          }
        }
      }
      child=walker.nextNode();
    }
  }
  function flush(){
    scheduled=false;
    const batch=[...touched];touched.clear();
    for(const node of batch)translateNode(node);
  }
  function schedule(node){
    touched.add(node);
    if(!scheduled){scheduled=true;queueMicrotask(flush);}
  }
  const MutationObserverClass=win?.MutationObserver;
  function refresh(){
    switcher.value=current;
    root.lang=current;
    translateNode(root);
    switcher.setAttribute('aria-label',current==='bg'?'Език на интерфейса':'Interface language');
    return current;
  }
  function setLanguage(language,{persist=true}={}){
    if(!SUPPORTED_LANGUAGES.includes(language))throw Error('Unsupported interface language.');
    current=language;
    if(persist){
      try{storage?.setItem(LANGUAGE_STORAGE_KEY,language);}catch{}
    }
    refresh();
    return current;
  }
  function change(){setLanguage(switcher.value);}
  switcher.addEventListener('change',change);
  refresh();
  if(observe&&MutationObserverClass){
    observer=new MutationObserverClass(records=>{
      for(const r of records){
        if(r.type==='characterData')schedule(r.target);
        else if(r.type==='attributes')schedule(r.target);
        else if(r.type==='childList')
          for(const n of r.addedNodes)schedule(n);
      }
    });
    observer.observe(root,{subtree:true,childList:true,characterData:true,
      attributes:true,attributeFilter:ATTRIBUTES});
  }
  return {getLanguage:()=>current,setLanguage,refresh,
    destroy(){
      observer?.disconnect();touched.clear();
      switcher.removeEventListener('change',change);
      current='en';refresh();
      delete root.dataset.orbitI18nMounted;
    }};
}
