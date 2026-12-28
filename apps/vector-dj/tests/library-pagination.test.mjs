import test from 'node:test';
import assert from 'node:assert/strict';
import {domFixture,tick} from './helpers/dom.mjs';
const appUrl=new URL('../public/app.js',import.meta.url);
const boot=()=>import(appUrl.href+'?session='+crypto.randomUUID());
async function seed(n){
  await new Promise((resolve,reject)=>{
    const req=indexedDB.open('vector-dj',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('tracks',{keyPath:'id'});
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result,tx=db.transaction('tracks','readwrite'),store=tx.objectStore('tracks');
      for(let i=0;i<n;i++){
        const key=String(i).padStart(4,'0');
        store.put({id:'synthetic-'+key,title:'Pagination fixture '+key,artist:'Synthetic QA',bpm:120,duration:30,cues:Array(16).fill(null),favorite:i<250,genre:'Test',location:'file://localhost/C:/Synthetic/fixture-'+key+'.wav',blob:null});
      }
      tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);
    };
  });
}
const rows=doc=>[...doc.querySelectorAll('#tracks tr')];
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
test('A 453-row seeded library exposes all tracks through pages and resets when view, search or sort changes',async t=>{
  const {$,document}=await domFixture(t);await seed(450);await boot();
  assert.equal(rows(document).length,200);
  const more=$('#more-rows');assert.ok(more,'Missing Show More button for >200 tracks');
  assert.equal(more.hidden,false);assert.match(more.textContent,/200 of 453/);
  more.click();assert.equal(rows(document).length,400);assert.match(more.textContent,/400 of 453/);
  more.click();assert.equal(rows(document).length,453);assert.equal(more.hidden,true);
  assert.equal(new Set(rows(document).map(r=>r.dataset.track)).size,453);
  $('#search').value='fixture 0449';$('#search').oninput();assert.equal(rows(document).length,1);assert.equal(more.hidden,true);assert.match(rows(document)[0].textContent,/0449/);
  $('#search').value='';$('#search').oninput();assert.equal(rows(document).length,200);assert.equal(more.hidden,false);
  more.click();$('[data-view="favorites"]').click();assert.equal(rows(document).length,200);assert.match(more.textContent,/200 of 250/);
  more.click();assert.equal(rows(document).length,250);assert.equal(more.hidden,true);
  $('[data-view="all"]').click();more.click();$('#sort-title').click();assert.equal(rows(document).length,200);assert.match(more.textContent,/200 of 453/);
  // Panels retain access to every track, not merely rendered page rows.
  assert.equal($('#sample-source').options.length,453);
});
test('Large library panel refresh coalesces rapid queries and does not recurse',async t=>{
  const {$,document,dom}=await domFixture(t);await seed(510);await boot();
  await delay(350);assert.equal($('#sample-source').options.length,513);
  const source=$('#sample-source');let changes=0;
  const observer=new dom.window.MutationObserver(records=>{changes+=records.filter(r=>r.type==='childList').length;});observer.observe(source,{childList:true});
  t.after(()=>observer.disconnect());
  $('#search').value='fixture 0509';$('#search').oninput();
  $('#search').value='fixture 0508';$('#search').oninput();
  $('#search').value='fixture 0507';$('#search').oninput();
  assert.equal(rows(document).length,1);assert.match(rows(document)[0].textContent,/0507/);
  await tick();assert.equal(changes,0,'panels rebuilt synchronously on each rapid query');
  await delay(350);assert.equal(changes,1,'expected one coalesced rebuild');
  assert.equal(source.options.length,513);
  await delay(350);assert.equal(changes,1,'unexpected recurring timer');
});
