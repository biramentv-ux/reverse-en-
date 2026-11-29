// Finite, auditable remote surface: no file, recording, shell or native commands.
export const REMOTE_DECKS=Object.freeze(['a','b','c','d']);
const DECK_ACTIONS=new Set(['play','cue','sync','pfl','key-lock','tempo-reset','fx-clear','loop-off','tap']);
const LEVELS=Object.freeze({volume:[0,1],tempo:[-16,16],high:[-24,12],mid:[-24,12],low:[-24,12],filter:[0,100],echo:[0,1],room:[0,1]});
const GLOBAL_LEVELS=Object.freeze({master:[0,1],crossfade:[0,1]});
const LOOP_BEATS=new Set([0.125,0.25,0.5,1,2,4,8,16,32,64]);
const JUMP_BEATS=new Set([-16,-4,4,16]);
const isDeck=value=>REMOTE_DECKS.includes(value);
function range(value,[min,max]){
  return typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max;
}
export function normalizeRemoteCommand(input){
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid remote command');
  const {scope,deck,action,value}=input;
  if(scope==='deck'){
    if(!isDeck(deck))throw Error('Unknown deck');
    if(DECK_ACTIONS.has(action))return {scope,deck,action};
    if(action==='hotcue'&&Number.isInteger(value)&&value>=0&&value<=15)return {scope,deck,action,value};
    if(action==='loop'&&LOOP_BEATS.has(value))return {scope,deck,action,value};
    if(action==='beat-jump'&&JUMP_BEATS.has(value))return {scope,deck,action,value};
    if(Object.hasOwn(LEVELS,action)&&range(value,LEVELS[action]))
      return {scope,deck,action,value};
  }
  if(scope==='global'&&!('deck' in input)){
    if(['pause-all','sync-all'].includes(action))return {scope,action};
    if(action==='sync-leader'&&isDeck(value))return {scope,action,value};
    if(Object.hasOwn(GLOBAL_LEVELS,action)&&range(value,GLOBAL_LEVELS[action]))
      return {scope,action,value};
  }
  throw Error('Unknown or out-of-range remote command');
}
const one=(doc,selector)=>{
  const node=doc.querySelector(selector);
  if(!node||node.disabled)throw Error('Control currently unavailable: '+selector);
  return node;
};
const press=(doc,selector)=>{const node=one(doc,selector);node.click();};
const set=(doc,selector,value,eventName='input')=>{
  const input=one(doc,selector);
  input.value=String(value);
  input.dispatchEvent(new Event(eventName,{bubbles:true}));
};
export function executeRemoteCommand(input,doc=document,win=window){
  const c=normalizeRemoteCommand(input);
  if(c.scope==='global'){
    if(c.action==='pause-all'){
      win.dispatchEvent(new Event('vector-native-pause'));return;
    }
    if(c.action==='sync-all'){press(doc,'#sync-all');return;}
    if(c.action==='sync-leader'){set(doc,'#sync-master',c.value,'change');return;}
    set(doc,'#'+c.action,c.value);return;
  }
  const root='#deck-'+c.deck+' ';
  if(c.action==='play'){press(doc,root+'.play');return;}
  if(c.action==='cue'){press(doc,root+'.cue-button');return;}
  if(c.action==='sync'){press(doc,root+'.sync');return;}
  if(c.action==='pfl'){press(doc,root+'.pfl');return;}
  if(c.action==='key-lock'){press(doc,root+'.key-lock');return;}
  if(c.action==='tempo-reset'){press(doc,root+'.tempo-reset');return;}
  if(c.action==='fx-clear'){press(doc,root+'.fx-clear');return;}
  if(c.action==='tap'){press(doc,root+'.tap');return;}
  if(c.action==='loop-off'){press(doc,root+'.loop-off');return;}
  if(c.action==='hotcue'){press(doc,root+'.pad[data-cue="'+c.value+'"]');return;}
  if(c.action==='loop'){press(doc,root+'.loop-button[data-beats="'+c.value+'"]');return;}
  if(c.action==='beat-jump'){press(doc,root+'.beat-jump[data-jump-beats="'+c.value+'"]');return;}
  const selector=c.action==='echo'?root+'.fx-echo':c.action==='room'?root+'.fx-room':
    c.action==='tempo'?root+'.tempo':'#'+c.action+'-'+c.deck;
  set(doc,selector,c.value);
}
export function remoteSnapshot(doc=document){
  const val=s=>{const n=Number(doc.querySelector(s)?.value);return Number.isFinite(n)?n:0;};
  const decks=REMOTE_DECKS.map(id=>{
    const root=doc.querySelector('#deck-'+id);
    const label=root?.querySelector('.deck-title')?.textContent?.slice(0,120)||'No track';
    return {id,title:label,loaded:!!root&&!root.querySelector('.play')?.disabled,
      playing:root?.querySelector('.play')?.getAttribute('aria-pressed')==='true',
      time:root?.querySelector('.elapsed')?.textContent?.slice(0,10)||'00:00',
      bpm:val('#deck-'+id+' .bpm-input'),tempo:val('#deck-'+id+' .tempo'),
      volume:val('#volume-'+id),echo:val('#deck-'+id+' .fx-echo'),
      room:val('#deck-'+id+' .fx-room')};
  });
  return {decks,master:val('#master'),crossfade:val('#crossfade'),
    syncLeader:doc.querySelector('#sync-master')?.value||'a'};
}
export function slidingWindowLimiter({max=24,periodMs=1000,clock=()=>Date.now()}={}){
  const events=[];
  return ()=>{
    const now=clock();
    while(events.length&&events[0]<=now-periodMs)events.shift();
    if(events.length>=max)return false;
    events.push(now);return true;
  };
}
