import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {parseTraktorNml,exportTraktorNml} from '../public/rekordbox-xml.js';

const Parser=new JSDOM('').window.DOMParser;
const nml=`<?xml version="1.0"?><NML VERSION="19"><COLLECTION ENTRIES="1"><ENTRY TITLE="T" ARTIST="A">
<LOCATION DIR="/:Users/:dj/:" FILE="a b.wav" VOLUME="Macintosh HD"/><INFO PLAYTIME="100"/><TEMPO BPM="126"/>
<CUE_V2 TYPE="4" START="250" HOTCUE="-1"/><CUE_V2 TYPE="5" START="8000" LEN="2000" HOTCUE="3"/><CUE_V2 TYPE="0" START="9000" HOTCUE="-1"/>
</ENTRY></COLLECTION><PLAYLISTS><NODE TYPE="FOLDER" NAME="$ROOT"><SUBNODES><NODE TYPE="FOLDER" NAME="Club"><SUBNODES>
<NODE TYPE="PLAYLIST" NAME="Set"><PLAYLIST><ENTRY><PRIMARYKEY KEY="Macintosh HD/:Users/:dj/:a b.wav"/></ENTRY><ENTRY><PRIMARYKEY KEY="gone"/></ENTRY></PLAYLIST></NODE>
</SUBNODES></NODE></SUBNODES></NODE></PLAYLISTS></NML>`;

test('Traktor NML maps tracks, grid, loops and nested playlists',()=>{
  const {tracks,playlists,warnings}=parseTraktorNml(nml,Parser),[track]=tracks;
  assert.equal(track.location,'file://localhost/Users/dj/a%20b.wav');
  assert.equal(track.bpm,126);assert.equal(track.gridAnchor,.25);assert.equal(track.cues[3],8);
  assert.deepEqual([track.hotLoops[3].start,track.hotLoops[3].end],[8,10]);
  assert.deepEqual(playlists,[{name:'Club / Set',indexes:[0]}]);
  assert.equal(warnings.length,2);
});
test('Other XML and DTDs are rejected',()=>{
  assert.throws(()=>parseTraktorNml('<DJ_PLAYLISTS/>',Parser),/collection\.nml/);
  assert.throws(()=>parseTraktorNml('<!DOCTYPE NML><NML/>',Parser),/DTD/);
});

test('Exported NML imports back with the same data',()=>{
  const track={id:'x',location:'file://localhost/C:/Music/a%20%231.mp3',title:'T <&>',artist:'A',bpm:128,duration:200,gridAnchor:.5,
    cues:[1,null,4],hotLoops:[null,null,{start:4,end:6}],rating:4,year:2020,album:'LP',musicalKey:'F#m',loadCue:12,fadeIn:2,fadeOut:180};
  const out=parseTraktorNml(exportTraktorNml([track],[{name:'Set',trackIds:['x','missing']}]),Parser),[back]=out.tracks;
  for(const key of ['location','title','bpm','gridAnchor','rating','year','album','loadCue','fadeIn','fadeOut'])assert.equal(back[key],track[key],key);
  assert.deepEqual(back.cues.slice(0,3),[1,null,4]);assert.equal(back.musicalKey,'Gbm');assert.deepEqual([back.hotLoops[2].start,back.hotLoops[2].end],[4,6]);
  assert.deepEqual(out.playlists,[{name:'Set',indexes:[0]}]);
});
