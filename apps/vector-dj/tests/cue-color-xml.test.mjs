import test from 'node:test';
import assert from 'node:assert/strict';
import {exportRekordboxXml} from '../public/rekordbox-xml.js';

test('hot cue colors are written as rekordbox RGB',()=>{
  const xml=exportRekordboxXml([{id:'a',title:'t',location:'file://localhost/a.mp3',duration:10,bpm:120,cues:[1,2],cueColors:['green','']}]);
  assert.match(xml,/Num="0" Red="61" Green="220" Blue="132"/);
  assert.doesNotMatch(xml,/Num="1" Red=/);
});
