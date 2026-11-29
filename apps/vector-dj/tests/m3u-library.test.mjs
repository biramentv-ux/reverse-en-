import test from 'node:test';
import assert from 'node:assert/strict';
import {parseM3U,matchM3U,trackFileBase,validateM3UPlaylistName} from '../public/m3u-library.js';

test('History M3U from Serato can be read without opening private database formats',()=>{
  const entries=parseM3U('\uFEFF#EXTM3U\r\n'+
    '#EXTINF:-1,Original Artist - Evening Walk\r\n'+
    'C:\\Music\\Evening Walk.mp3\r\n'+
    '#EXTINF:225,Next Artist - Deep Loop\r\n'+
    '/Users/dj/Music/Deep Loop.wav\r\n');
  assert.equal(entries.length,2);
  assert.equal(entries[0].file,'evening walk.mp3');
  assert.equal(entries[0].display,'Original Artist - Evening Walk');
  assert.equal(entries[1].file,'deep loop.wav');
  assert.equal(trackFileBase('file:///Users/test/Music/Deep%20Loop.wav'),'deep loop.wav');
});
test('M3U matching keeps order and duplicates while avoiding ambiguous guesses',()=>{
  const entries=parseM3U('#EXTM3U\n'+
    'C:\\Audio\\Evening Walk.mp3\n'+
    '/missing/Unknown.wav\n'+
    'C:\\Audio\\Evening Walk.mp3\n'+
    '#EXTINF:120,Artist Z - Music Mix\n/no-file-here.mp3\n'+
    '/copies/duplicate.ogg');
  const tracks=[
    {id:'one',title:'Evening Walk',artist:'Original Artist',
      location:'file:///C:/Audio/Evening%20Walk.mp3'},
    {id:'two',title:'Music Mix',artist:'Artist Z',seed:1},
    {id:'three',title:'Duplicate',location:'file:///A/duplicate.ogg'},
    {id:'four',title:'Duplicate',location:'file:///B/duplicate.ogg'}
  ];
  const result=matchM3U(entries,tracks);
  assert.deepEqual(result.trackIds,['one','one','two']);
  assert.equal(result.unmatched.length,1);
  assert.equal(result.ambiguous.length,1);
  assert.equal(result.matched[2].method,'exact-artist-title');
});
test('M3U import rejects remote URLs, unsafe oversized input and empty content',()=>{
  assert.throws(()=>parseM3U('#EXTM3U\nhttps://remote.invalid/song.mp3'),/network URLs/);
  assert.throws(()=>parseM3U('#EXTM3U\n'),/No local playlist/);
  assert.throws(()=>parseM3U('a'.repeat(1024*1024+1)),/safety limit/);
  assert.throws(()=>parseM3U('#EXTM3U\n/song\u0000.mp3'),/invalid path/);
  assert.throws(()=>parseM3U('#EXTM3U\n'+
    Array.from({length:5001},(_,i)=>'/music/song'+i+'.mp3').join('\n')),/more than 5000/);
  assert.equal(trackFileBase('https://remote.invalid/track.mp3'),'');
  assert.equal(validateM3UPlaylistName('  My exported history  '),'My exported history');
  assert.throws(()=>validateM3UPlaylistName('  '),/1–52/);
});

test('M3U preserves literal and encoded # and ? in local filenames without false matches',()=>{
  const entries=parseM3U('#EXTM3U\n/music/Set#1.mp3\n/music/Set?2.mp3');
  assert.equal(entries[0].file,'set#1.mp3');
  assert.equal(entries[1].file,'set?2.mp3');
  const tracks=[
    {id:'different',location:'file:///music/Set%233.mp3',title:'Other'},
    {id:'exact',location:'file:///music/Set%231.mp3',title:'First'},
    {id:'question',location:'file:///music/Set%3F2.mp3',title:'Second'}
  ];
  assert.deepEqual(matchM3U(entries,tracks).trackIds,['exact','question']);
  assert.equal(trackFileBase('file:///music/Set%231.mp3'),'set#1.mp3');
  assert.equal(trackFileBase('/music/Set#1.mp3'),'set#1.mp3');
  assert.equal(trackFileBase('file:///music/Set%231.mp3?download=1'),'set#1.mp3',
    'A true URL query may be stripped before decoding but not a filename hash');
});
