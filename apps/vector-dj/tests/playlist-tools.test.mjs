import test from 'node:test';
import assert from 'node:assert/strict';
import {crateName,folderPath} from '../public/crate-store.js';
import {playlistM3U8,playlistText,parseM3U} from '../public/m3u-library.js';
test('crate folders are part of the name with a limit per part',()=>{
  assert.equal(folderPath('Clubs/ Friday ','Warm-up'),'Clubs / Friday / Warm-up');
  assert.equal(folderPath('','AC/DC'),'AC/DC');
  assert.equal(crateName('a'.repeat(60)+' / '+'b'.repeat(60)).length,123);
  assert.throws(()=>crateName('a'.repeat(61)));assert.throws(()=>folderPath('a/b/c/d/e/f/g/h','x'));
});
test('M3U8 and TXT export keep order and use known paths',()=>{
  const tracks=[{title:'One\nTwo',artist:'A',duration:61.4,bpm:128,location:'file://localhost/C:/Music/one%20two.mp3'},{title:'Three',artist:'B',duration:10,blob:{name:'three.wav'}}];
  const m3u=playlistM3U8(tracks);
  assert.equal(m3u,'#EXTM3U\n#EXTINF:61,A - One Two\nC:/Music/one two.mp3\n#EXTINF:10,B - Three\nthree.wav\n');
  assert.equal(parseM3U(m3u).length,2);
  assert.equal(playlistText(tracks),'1. A - One Two [128 BPM]\n2. B - Three\n');
});
test('rekordbox and Traktor exports nest folders and import back with the same names',async t=>{
  const {domFixture,xml}=await import('./helpers/dom.mjs');await domFixture(t);
  const {parseRekordboxXml,parseTraktorNml,materializeLibrary,exportRekordboxXml,exportTraktorNml}=await import('../public/rekordbox-xml.js');
  const {tracks}=await materializeLibrary(parseRekordboxXml(xml));
  tracks[0].cueNames=['Drop'];
  const names=['Clubs / Friday / Warm-up','Clubs / Peak','Solo'],lists=names.map(name=>({name,trackIds:[tracks[0].id]}));
  for(const [write,read] of [[exportRekordboxXml,parseRekordboxXml],[exportTraktorNml,parseTraktorNml]]){
    const back=await materializeLibrary(read(write(tracks,lists)));
    assert.deepEqual(back.playlists.map(p=>p.name).sort(),[...names].sort());
    assert.equal(back.tracks[0].cueNames[0],'Drop');
  }
});
