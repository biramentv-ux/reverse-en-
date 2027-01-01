import test from 'node:test';import assert from 'node:assert/strict';
import {CrateStore,CRATE_KEY,crateTracks,validateCatalog,withCrateLock} from '../public/crate-store.js';
function storage(){const values=new Map();return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};}
const options={makeId:(()=>{let id=0;return()=>`test-${++id}`;})()};
test('Crates preserve unique membership and manual order through a fresh store instance',()=>{const s=storage(),a=new CrateStore(s,options),id=a.create('Warm-up');a.addTracks(id,['c','a','b','a']);a.move(id,'b',-1);const fresh=new CrateStore(s);assert.deepEqual(fresh.snapshot().crates[0],{id,name:'Warm-up',trackIds:['c','b','a']});fresh.removeTracks(id,['b']);assert.deepEqual(fresh.snapshot().crates[0].trackIds,['c','a']);assert.deepEqual(crateTracks(fresh.snapshot().crates[0],[{id:'a'},{id:'c'}]),[{id:'c'},{id:'a'}]);});
test('Crate-only deletion leaves other crates and their track references intact',()=>{const a=new CrateStore(null,options),id=a.create('First'),other=a.create('Second');a.addTracks(id,['shared']);a.addTracks(other,['shared']);a.remove(id);assert.deepEqual(a.snapshot().crates,[{id:other,name:'Second',trackIds:['shared']}]);});
test('Writers refresh current storage before changes to preserve independent updates from other tabs',()=>{const s=storage(),a=new CrateStore(s,options),id=a.create('Shared'),b=new CrateStore(s,options);a.addTracks(id,['one']);b.addTracks(id,['two']);a.rename(id,'New name');assert.deepEqual(a.snapshot().crates[0],{id,name:'New name',trackIds:['one','two']});});
test('Backup import merges by ID, preserves unrelated crates and rejects conflicts atomically',()=>{const a=new CrateStore(storage(),options),id=a.create('Set'),other=a.create('Keep'),backup=a.exportText();a.rename(id,'Changed');a.importText(backup);assert.equal(a.snapshot().crates[0].name,'Set');const before=a.exportText(),conflict={format:'vector-crates',version:1,crates:[{id:'external',name:'KEEP',trackIds:[]}]};assert.throws(()=>a.importText(JSON.stringify(conflict)));assert.equal(a.exportText(),before);assert.ok(a.snapshot().crates.some(c=>c.id===other));});
test('Unavailable track references survive backup and can resolve when their audio is imported later',()=>{const a=new CrateStore(null,options),id=a.create('Missing');a.addTracks(id,['not-imported']);const b=new CrateStore();b.importText(a.exportText());const crate=b.snapshot().crates[0];assert.deepEqual(crateTracks(crate,[]),[]);assert.deepEqual(crateTracks(crate,[{id:'not-imported',title:'Restored'}]),[{id:'not-imported',title:'Restored'}]);});
test('Invalid backups and edits do not alter stored data',()=>{const s=storage(),a=new CrateStore(s,options);a.create('Valid');const before=s.getItem(CRATE_KEY);for(const text of ['{','{}',JSON.stringify({format:'vector-crates',version:1,crates:[{id:'bad',name:'Bad',trackIds:['']}]}),' '.repeat(2000001)])assert.throws(()=>a.importText(text));assert.throws(()=>a.create('valid'));assert.throws(()=>a.create(' '));assert.throws(()=>a.create('x'.repeat(61)));assert.equal(s.getItem(CRATE_KEY),before);});
test('Repeated entries survive backup and move by occurrence with stale updates rejected',()=>{const s=storage(),a=new CrateStore(s,options),id=a.create('Set');a.commit(crates=>{crates[0].trackIds=['a','b','a'];});const revision=a.snapshot().revision;a.moveAt(id,2,'a',-1,revision);assert.deepEqual(new CrateStore(s).snapshot().crates[0].trackIds,['a','a','b']);assert.throws(()=>a.moveAt(id,0,'a',1,revision),/changed in another session/);const b=new CrateStore();b.importText(a.exportText());assert.deepEqual(b.snapshot().crates[0].trackIds,['a','a','b']);});
test('Row edits repeat or remove one occurrence and reject stale or over-limit changes',()=>{const a=new CrateStore(storage(),options),id=a.create('Set');a.addTracks(id,['a','b']);let revision=a.snapshot().revision;a.editAt(id,0,'a','duplicate',revision);assert.deepEqual(a.snapshot().crates[0].trackIds,['a','a','b']);assert.throws(()=>a.editAt(id,0,'a','remove',revision),/changed in another session/);revision=a.snapshot().revision;a.editAt(id,1,'a','remove',revision);assert.deepEqual(a.snapshot().crates[0].trackIds,['a','b']);a.commit(crates=>{crates[0].trackIds=Array(5000).fill('a');});revision=a.snapshot().revision;assert.throws(()=>a.editAt(id,0,'a','duplicate',revision),/5000/);assert.equal(a.snapshot().crates[0].trackIds.length,5000);});
test('Quota failures retain the last saved state and corrupted storage is never overwritten',()=>{const s=storage(),a=new CrateStore(s,options),id=a.create('Saved'),before=a.exportText();s.setItem=()=>{throw new Error('quota');};assert.throws(()=>a.addTracks(id,['unsaved']));assert.equal(a.exportText(),before);const broken=storage();broken.setItem(CRATE_KEY,'invalid');assert.throws(()=>new CrateStore(broken));assert.equal(broken.getItem(CRATE_KEY),'invalid');});
test('Schema excludes unknown fields, validates IDs/names and bounds storage',()=>{const base={format:'vector-crates',version:1,crates:[{id:'id',name:' Нощен сет ',trackIds:['a'],extra:true}]};assert.deepEqual(validateCatalog(base).crates,[{id:'id',name:'Нощен сет',trackIds:['a']}]);assert.throws(()=>validateCatalog({...base,crates:[{id:'id',name:'bad\nname',trackIds:[]}]}));assert.throws(()=>validateCatalog({...base,crates:Array.from({length:101},(_,i)=>({id:`c${i}`,name:`C${i}`,trackIds:[]}))}));assert.throws(()=>validateCatalog({...base,crates:[{id:'c',name:'Long',trackIds:Array.from({length:5001},(_,i)=>`t${i}`)}]}));});

test('oversized valid crate edits reject atomically before making storage unreadable',()=>{
 const s=storage(),a=new CrateStore(s,options),id=a.create('Saved');a.addTracks(id,['keep']);
 const before=s.getItem(CRATE_KEY),snapshot=a.snapshot(),items=Array.from({length:2000},(_,i)=>String(i).padStart(4,'0')+'x'.repeat(1016));
 assert.throws(()=>a.addTracks(id,items),/too large/i);
 assert.equal(s.getItem(CRATE_KEY),before);assert.deepEqual(a.snapshot(),snapshot);
 assert.deepEqual(new CrateStore(s).snapshot(),snapshot);
});
test('near-limit valid crate backup remains importable without dropping rows',()=>{
 const s=storage(),a=new CrateStore(s,options),id=a.create('Large set');
 const ids=Array.from({length:1950},(_,i)=>String(i).padStart(4,'0')+'x'.repeat(1016));a.addTracks(id,ids);
 assert.ok(s.getItem(CRATE_KEY).length<=2000000);assert.ok(JSON.stringify(a.snapshot(),null,2).length>2000000);
 const backup=a.exportText();assert.ok(backup.length<=2000000);const restored=new CrateStore();restored.importText(backup);
 assert.deepEqual(restored.snapshot().crates,a.snapshot().crates);
});

test('catalog size limit uses exact persisted JSON length at minus one, exact and plus one',()=>{
 for(const target of [1999999,2000000,2000001]){
  const s=storage(),a=new CrateStore(s,options),id=a.create('Boundary'),before=s.getItem(CRATE_KEY),snapshot=a.snapshot();
  const ids=Array(2000).fill('x'.repeat(995)),desired=a.snapshot();desired.revision++;desired.crates[0].trackIds=ids;
  let delta=target-JSON.stringify(desired).length;for(let i=0;delta>0;i++){const extra=Math.min(delta,29);ids[i]+='x'.repeat(extra);delta-=extra;}
  assert.equal(JSON.stringify(desired).length,target);
  let writes=0;const setter=s.setItem;s.setItem=(key,value)=>{writes++;setter(key,value);};
  if(target>2000000){assert.throws(()=>a.commit(crates=>{crates[0].trackIds=ids;}),/too large/i);assert.equal(writes,0);assert.equal(s.getItem(CRATE_KEY),before);assert.deepEqual(a.snapshot(),snapshot);}
  else{a.commit(crates=>{crates[0].trackIds=ids;});assert.equal(writes,1);assert.equal(s.getItem(CRATE_KEY).length,target);assert.deepEqual(new CrateStore(s).snapshot(),a.snapshot());assert.equal(a.exportText().length,target);}
 }
 const normal=new CrateStore(null,options);normal.create('Small');assert.equal(normal.exportText(),JSON.stringify(normal.snapshot(),null,2));
});

function legacyAtLimit(){
 const value={format:'vector-crates',version:1,crates:[{id:'legacy',name:'Legacy',trackIds:Array(2000).fill('x'.repeat(995))}]};
 let delta=2000000-JSON.stringify(value).length;for(let i=0;delta>0;i++){const extra=Math.min(delta,29);value.crates[0].trackIds[i]+='x'.repeat(extra);delta-=extra;}
 const raw=JSON.stringify(value);assert.equal(raw.length,2000000);return raw;
}
test('legacy exact-limit missing revision remains exportable and recoverable into fresh store',()=>{
 const raw=legacyAtLimit(),s=storage();s.setItem(CRATE_KEY,raw);const original=new CrateStore(s),snapshot=original.snapshot();
 assert.equal(snapshot.revision,0);assert.ok(JSON.stringify(snapshot).length>2000000);assert.equal(original.exportText(),raw);
 const t=storage(),restored=new CrateStore(t),stale=new CrateStore(t);restored.importText(original.exportText());
 assert.equal(t.getItem(CRATE_KEY),raw);assert.deepEqual(new CrateStore(t).snapshot(),snapshot);assert.deepEqual(stale.snapshot().crates,[]);
 const before=t.getItem(CRATE_KEY);let writes=0,write=t.setItem;t.setItem=(k,v)=>{writes++;write(k,v);};
 assert.throws(()=>stale.importText(raw),/too large/i);assert.equal(writes,0);assert.equal(t.getItem(CRATE_KEY),before);assert.deepEqual(stale.refresh(),snapshot);
 assert.throws(()=>stale.create('Other'),/too large/i);assert.equal(writes,0);assert.deepEqual(stale.snapshot(),snapshot);
 stale.editAt('legacy',0,snapshot.crates[0].trackIds[0],'remove',0);assert.equal(stale.snapshot().revision,1);assert.equal(writes,1);assert.equal(new CrateStore(t).snapshot().crates[0].trackIds.length,1999);
 assert.equal(stale.exportText(),JSON.stringify(stale.snapshot())); // still above pretty size limit
});
test('legacy recovery does not overwrite existing catalog or write on quota failure',()=>{
 const raw=legacyAtLimit(),s=storage(),existing=new CrateStore(s,options);existing.create('Keep');const before=s.getItem(CRATE_KEY);let writes=0,write=s.setItem;s.setItem=(k,v)=>{writes++;write(k,v);};
 assert.throws(()=>existing.importText(raw),/too large/i);assert.equal(writes,0);assert.equal(s.getItem(CRATE_KEY),before);
 const t=storage(),fresh=new CrateStore(t);t.setItem=()=>{throw new Error('quota');};assert.throws(()=>fresh.importText(raw),/quota/);assert.equal(t.getItem(CRATE_KEY),null);assert.deepEqual(fresh.snapshot().crates,[]);
});


test('locked concurrent legacy recovery initializes once and rejects the stale empty peer',async()=>{
 const raw=legacyAtLimit(),s=storage(),a=new CrateStore(s),b=new CrateStore(s);let tail=Promise.resolve(),writes=0,write=s.setItem;
 s.setItem=(key,value)=>{writes++;write(key,value);};const locks={request(key,fn){assert.equal(key,CRATE_KEY);const next=tail.then(fn);tail=next.catch(()=>{});return next;}};
 const results=await Promise.allSettled([withCrateLock(()=>a.importText(raw),locks),withCrateLock(()=>b.importText(raw),locks)]);
 assert.equal(results[0].status,'fulfilled');assert.equal(results[1].status,'rejected');assert.match(results[1].reason.message,/too large/i);assert.equal(writes,1);assert.equal(s.getItem(CRATE_KEY),raw);assert.deepEqual(a.snapshot(),b.snapshot());
});


test('external same-revision legacy replacement cannot export stale raw or edit stale rows',()=>{
 const raw=legacyAtLimit(),s=storage();s.setItem(CRATE_KEY,raw);const a=new CrateStore(s),first=a.snapshot().crates[0].trackIds[0];
 const replacement=raw.replace('Legacy','Second');assert.equal(replacement.length,raw.length);s.setItem(CRATE_KEY,replacement);
 assert.throws(()=>a.editAt('legacy',0,first,'remove',0),/changed in another session/);assert.equal(s.getItem(CRATE_KEY),replacement);assert.equal(a.exportText(),replacement);
 s.setItem(CRATE_KEY,'{broken');assert.throws(()=>a.exportText());assert.equal(s.getItem(CRATE_KEY),'{broken');
 s.setItem(CRATE_KEY,raw);assert.equal(a.exportText(),raw);
});
