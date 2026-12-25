import test from 'node:test';
import assert from 'node:assert/strict';
import {addFlexMarker,updateFlexMarker,trackGrid,gridBeatInBar,quantizeTrackPosition,beatJumpPosition} from '../public/beatgrid.js';
import {exportRekordboxXml} from '../public/rekordbox-xml.js';

const base=()=>({duration:60,bpm:120,gridAnchor:.5,gridBeat:1,gridOverride:true});
test('First marker seeds the existing grid and keeps its bar position',()=>{
  const track=base(),markers=addFlexMarker(track,10);
  assert.deepEqual(markers.map(m=>[m.Inizio,m.Bpm,m.Battito]),[['0','120','4'],['10','120','1']]);
  Object.assign(track,{flexGrid:markers,gridOverride:false});
  assert.equal(gridBeatInBar(track,.5),4);assert.throws(()=>addFlexMarker(track,10.01),/already/);
});
test('Each segment has its own tempo for grid, quantize and beat jump',()=>{
  const track=base();track.flexGrid=addFlexMarker(track,10);track.gridOverride=false;
  track.flexGrid=updateFlexMarker(track,12,{bpm:150});
  assert.equal(trackGrid(track,5).bpm,120);assert.deepEqual(trackGrid(track,12),{bpm:150,anchor:10,dynamic:true});
  assert.ok(Math.abs(quantizeTrackPosition(track,10.39,60)-10.4)<1e-6);
  assert.ok(Math.abs(beatJumpPosition(track,9.5,2,60)-10.4)<1e-6);
  track.flexGrid=updateFlexMarker(track,12,{anchor:-5});assert.equal(trackGrid(track,12).anchor,.05);
});
test('Manual markers are written to the exported XML',()=>{
  const track={...base(),id:'a',title:'A',location:'file://localhost/a.wav',cues:[]};track.flexGrid=addFlexMarker(track,10);track.gridOverride=false;
  const xml=exportRekordboxXml([track],[]);assert.equal((xml.match(/<TEMPO /g)||[]).length,2);assert.match(xml,/Inizio="10"/);
});
