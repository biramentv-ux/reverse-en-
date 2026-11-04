import test from 'node:test';
import assert from 'node:assert/strict';
import {DOMParser} from '@xmldom/xmldom';
import {parseRekordboxXml,materializeLibrary,exportRekordboxXml} from '../public/rekordbox-xml.js';
import {xml} from './helpers/dom.mjs';
const parse=text=>parseRekordboxXml(text,DOMParser);
test('Export writes an independently specified empty playlist document byte for byte',()=>{
  const expected='<?xml version="1.0" encoding="UTF-8"?>\n<DJ_PLAYLISTS Version="1.0.0"><PRODUCT Name="VECTOR DJ" Version="0.1.0" Company="Independent"/><COLLECTION Entries="0"></COLLECTION><PLAYLISTS><NODE Type="0" Name="ROOT" Count="0"></NODE></PLAYLISTS></DJ_PLAYLISTS>\n';
  assert.deepEqual(Buffer.from(exportRekordboxXml([])),Buffer.from(expected));
});
test('Import/edit/export/re-import preserves metadata, playlist order, grid edits and hot cues',async()=>{
  const model=await materializeLibrary(parse(xml.replace('Artist="A"','Artist="A" Album="Original" Tonality="Am" Comments="Line&#10;Two"')));
  const track=model.tracks[0];track.title='Нощ < B & "C"';track.cues[0]=null;track.cues[7]=8;track.gridAnchor=.75;track.bpm=124;
  const result=parse(exportRekordboxXml(model.tracks,model.playlists));
  assert.equal(result.tracks[0].title,track.title);assert.equal(result.tracks[0].gridAnchor,.75);assert.equal(result.tracks[0].bpm,124);assert.equal(result.tracks[0].cues[0],null);assert.equal(result.tracks[0].cues[7],8);assert.equal(result.tracks[0].rekordbox.attributes.Tonality,'Am');assert.equal(result.tracks[0].rekordbox.attributes.Comments,'Line\nTwo');assert.deepEqual(result.playlists[0].indexes,[0]);
  const again=await materializeLibrary(result);assert.equal(exportRekordboxXml(again.tracks,again.playlists),exportRekordboxXml(model.tracks,model.playlists));
});
test('Variable grids, memory cues, saved loops and source mark names survive export',async()=>{
  const fixture=xml.replace('<TEMPO Inizio="0.5" Bpm="120" Metro="4/4" Battito="1"/>','<TEMPO Inizio="1" Bpm="120" Metro="4/4"/><TEMPO Inizio="5" Bpm="124" Metro="4/4"/>').replace('</TRACK>','<POSITION_MARK Name="Memory" Type="0" Num="-1" Start="3"/><POSITION_MARK Name="Loop" Type="4" Num="-1" Start="4" End="6"/></TRACK>');
  const m=await materializeLibrary(parse(fixture)),result=parse(exportRekordboxXml(m.tracks,m.playlists));
  assert.deepEqual(result.tracks[0].rekordbox.tempos,m.tracks[0].rekordbox.tempos);assert.ok(result.tracks[0].rekordbox.marks.some(mark=>mark.Name==='Memory'&&mark.Num==='-1'));assert.ok(result.tracks[0].rekordbox.marks.some(mark=>mark.End==='6'));
});
test('New fixed grids can be exported; unsupported original grids are retained unapplied',async()=>{
  const m=await materializeLibrary(parse(xml));delete m.tracks[0].rekordbox;m.tracks[0].gridAnchor=1;
  let parsed=parse(exportRekordboxXml(m.tracks,m.playlists));assert.equal(parsed.tracks[0].gridAnchor,1);
  const mismatch=await materializeLibrary(parse(xml.replace('Inizio="0.5" Bpm="120"','Inizio="0.5" Bpm="126"')));
  parsed=parse(exportRekordboxXml(mismatch.tracks,mismatch.playlists));assert.equal(parsed.tracks[0].rekordbox.tempos[0].Bpm,'126');assert.equal(parsed.warnings.length,1);
});
test('Invalid export references, conflicting IDs/locations, bad metadata and invalid XML are rejected',async()=>{
  const model=await materializeLibrary(parse(xml)),track=model.tracks[0];
  for(const t of [{...track,id:''},{...track,location:'invalid'},{...track,location:'https://example.com/x'},{...track,location:'file:///folder/'},{...track,bpm:NaN},{...track,duration:-1},{...track,cues:[-1]},{...track,cues:[20]},{...track,title:'bad\u0000'},{...track,rekordbox:{attributes:{'bad key':'bad'}}}])assert.throws(()=>exportRekordboxXml([t]));
  assert.throws(()=>exportRekordboxXml([track,track]));
  for(const playlists of [[{name:'Set',trackIds:['missing']}],[{name:'',trackIds:[]}],[{name:'X',trackIds:[]},{name:'X',trackIds:[]}],[{name:'X',trackIds:null}],Array(101).fill({})])assert.throws(()=>exportRekordboxXml([track],playlists));
  assert.throws(()=>exportRekordboxXml(Array(5001).fill(track)));assert.throws(()=>exportRekordboxXml([ {...track,title:'x'.repeat(10*1024*1024)} ]));
});
