import test from 'node:test';
import assert from 'node:assert/strict';
import {matchMissing,extractCover,writeId3,HotCueBanks} from '../public/library-extras.js';

test('relocation matches by location name, then by title, and skips linked tracks',()=>{
  const files=[{name:'My Song.flac'},{name:'other.mp3'}];
  const matches=matchMissing([
    {title:'x',location:'file://localhost/C:/Music/My%20Song.flac'},
    {title:'other'},
    {title:'other',blob:{}},
    {title:'nothing'}
  ],files);
  assert.deepEqual(matches.map(m=>m.candidates[0].name),['My Song.flac','other.mp3']);
});

test('embedded cover art is read from ID3 and FLAC',()=>{
  const jpeg=[0xFF,0xD8,1,2,3];
  const apic=[3,...Buffer.from('image/jpeg'),0,3,0,...jpeg];
  const id3=Uint8Array.from([...Buffer.from('ID3'),3,0,0,0,0,0,apic.length+10,...Buffer.from('APIC'),0,0,0,apic.length,0,0,...apic]);
  assert.deepEqual([...extractCover(id3).data],jpeg);
  const body=[0,0,0,3,0,0,0,0,0,0,0,0,...Array(16).fill(0),0,0,0,jpeg.length,...jpeg];
  const flac=Uint8Array.from([...Buffer.from('fLaC'),0x86,0,0,body.length,...body]);
  assert.deepEqual([...extractCover(flac).data],jpeg);
  assert.equal(extractCover(new Uint8Array([1,2,3,4,5,6,7,8])),null);
});

test('bank lists persist and reject bad slots',()=>{
  const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  const banks=new HotCueBanks(storage);banks.create('Set A');
  banks.set(0,2,{trackId:'demo-1',start:4,end:null});
  assert.equal(new HotCueBanks(storage).banks[0].slots[2].start,4);
  assert.throws(()=>banks.set(0,9,null),/Invalid/);
  assert.throws(()=>banks.set(0,0,{trackId:'a',start:2,end:1}),/Invalid/);
});

test('MP3 export writes tags and cover, keeps unknown frames and audio',()=>{
  const audio=[0xFF,0xFB,1,2,3];
  const old=[...Buffer.from('TBPM'),0,0,0,4,0,0,0,...Buffer.from('128')];
  const source=Uint8Array.from([...Buffer.from('ID3'),3,0,0,0,0,0,old.length,...old,...audio]);
  const art='data:image/jpeg;base64,'+Buffer.from([0xFF,0xD8,9]).toString('base64');
  const out=writeId3(source,{title:'Песен',artist:'Me',art});
  assert.deepEqual([...out.slice(-audio.length)],audio);
  assert.ok(Buffer.from(out).includes('TBPM'));
  assert.ok(Buffer.from(out).includes(Buffer.from('Песен','utf16le')));
  assert.deepEqual([...extractCover(out).data],[0xFF,0xD8,9]);
  assert.throws(()=>writeId3(new Uint8Array(Buffer.from('fLaC....')),{title:'a'}),/MP3/);
});
