import test from 'node:test';
import assert from 'node:assert/strict';
import {exportRekordboxXml} from '../public/rekordbox-xml.js';

test('hot cue colors are written as rekordbox RGB',()=>{
  const xml=exportRekordboxXml([{id:'a',title:'t',location:'file://localhost/a.mp3',duration:10,bpm:120,cues:[1,2],cueColors:['green','']}]);
  assert.match(xml,/Num="0" Red="61" Green="220" Blue="132"/);
  assert.doesNotMatch(xml,/Num="1" Red=/);
});

test('Remix cell pitch is validated and saved only when set',async()=>{
  const {validateRemixSet,defaultRemixSet}=await import('../public/remix-grid.js');
  const set=defaultRemixSet();
  set.slots[0].cells[0]={trackId:'a',name:'a',start:0,duration:1,mode:'loop',reverse:false,sync:false,pitch:5};
  assert.equal(validateRemixSet(set).slots[0].cells[0].pitch,5);
  set.slots[0].cells[0].pitch=13;
  assert.throws(()=>validateRemixSet(set),/Invalid Remix cell/);
});
