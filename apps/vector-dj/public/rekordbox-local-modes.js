// Two local muted video lanes, externally synced to the EXISTING deck audio timeline.
// Uses standard HTMLMediaElement; NOT proprietary rekordbox VIDEO, no camera access.
export function videoFollowPlan({playing=false,position=0,rate=1},videoState){
  const duration=Number(videoState?.duration),current=Number(videoState?.currentTime);
  if(!Number.isFinite(duration)||duration<=0||!Number.isFinite(position)||position<0||
     !Number.isFinite(rate)||rate<.5||rate>2||!Number.isFinite(current))
    return {active:false,seek:null,rate:1};
  const target=Math.max(0,Math.min(Math.max(0,duration-.05),position));
  const drift=Math.abs(target-current);
  return {active:!!playing&&position<duration,seek:drift>.3?target:null,rate};
}
export function videoBlend(value){
  const x=Number(value);
  if(!Number.isFinite(x)||x<0||x>100)throw Error('Video crossfader is 0–100%.');
  return {a:1-x/100,b:x/100};
}
export const LIGHT_SCENES_KEY='orbit.rekordbox.lighting.scenes.v1';
const LIMIT=16;
export function validateLightScene(scene){
  const name=String(scene?.name??'').trim();
  const color=String(scene?.color??'');
  const dimmer=Number(scene?.dimmer),strobe=Number(scene?.strobe);
  if(!name||name.length>56||/[\u0000-\u001f\u007f]/.test(name))throw Error('Invalid scene name.');
  if(!/^#[0-9a-fA-F]{6}$/.test(color))throw Error('Lighting color must be #RRGGBB.');
  if(!Number.isInteger(dimmer)||dimmer<0||dimmer>255)
    throw Error('Lighting dimmer must be 0–255.');
  if(!Number.isInteger(strobe)||strobe<0||strobe>20)
    throw Error('Preview strobe rate must be 0–20 Hz.');
  return {name,color:color.toUpperCase(),dimmer,strobe};
}
export function validateLightCatalog(data){
  if(data?.format!=='orbit-light-scenes'||data?.version!==1||
     !Array.isArray(data.scenes)||data.scenes.length<1||data.scenes.length>LIMIT)
    throw Error('Invalid lighting scene collection.');
  const names=new Set(),scenes=data.scenes.map(item=>{
    const s=validateLightScene(item),key=s.name.toLocaleLowerCase();
    if(names.has(key))throw Error('Lighting scene names must be unique.');
    names.add(key);return s;
  });
  return {format:'orbit-light-scenes',version:1,scenes};
}
const defaults=()=>({format:'orbit-light-scenes',version:1,scenes:[
  {name:'Ocean',color:'#1D94FF',dimmer:180,strobe:0},
  {name:'Sunset',color:'#FF8C26',dimmer:190,strobe:0},
  {name:'Pulse',color:'#DB38FF',dimmer:220,strobe:4},
  {name:'Blackout',color:'#000000',dimmer:0,strobe:0}
]});
export function sceneRgb(scene){
  const s=validateLightScene(scene),level=s.dimmer/255;
  return Array.from({length:3},(_,i)=>
    Math.round(Number.parseInt(s.color.slice(1+i*2,3+i*2),16)*level));
}
export class LightSceneStore{
  constructor(storage=null){this.storage=storage;this.data=defaults();this.reload();}
  reload(){
    const raw=this.storage?.getItem(LIGHT_SCENES_KEY);
    if(raw!==null&&raw!==undefined){
      if(typeof raw!=='string'||raw.length>10000)throw Error('Lighting settings exceed safety limit.');
      this.data=validateLightCatalog(JSON.parse(raw));
    }else this.data=defaults();
    return this.all();
  }
  all(){return this.data.scenes.map(scene=>({...scene}));}
  save(scenes){
    const next=validateLightCatalog({format:'orbit-light-scenes',version:1,scenes});
    // Persist before switching state, so blocked storage cannot lose existing data.
    if(this.storage)this.storage.setItem(LIGHT_SCENES_KEY,JSON.stringify(next));
    this.data=next;return this.all();
  }
  upsert(scene,replaceName=null){
    const validated=validateLightScene(scene),current=this.all();
    const at=replaceName?current.findIndex(s=>s.name===replaceName):-1;
    if(replaceName&&at<0)throw Error('Scene no longer exists.');
    if(at>=0)current[at]=validated;
    else current.push(validated);
    return this.save(current);
  }
  remove(name){
    const next=this.all().filter(scene=>scene.name!==name);
    if(next.length===this.data.scenes.length)return false;
    this.save(next);return true;
  }
  exportJson(){return JSON.stringify(this.data,null,2);}
  importJson(json){
    if(typeof json!=='string'||json.length>10000)throw Error('Lighting backup too large.');
    return this.save(validateLightCatalog(JSON.parse(json)).scenes);
  }
}
