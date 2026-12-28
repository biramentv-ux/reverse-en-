import test from 'node:test';
import assert from 'node:assert/strict';
import {matchMissing,extractCover,writeId3,editedId3Fields,HotCueBanks} from '../public/library-extras.js';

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

function simpleTag(version,frames,audio){
  const size=(n,safe)=>safe?[n>>21&127,n>>14&127,n>>7&127,n&127]:[n>>>24&255,n>>16&255,n>>8&255,n&255];
  const body=frames.flatMap(([id,bytes])=>[...Buffer.from(id),...size(bytes.length,version===4),0,0,...bytes]);
  return Uint8Array.from([...Buffer.from('ID3'),version,0,0,...size(body.length,true),...body,...audio]);
}
function readFrames(bytes){
  const safe=(at)=>bytes[at]*2097152+bytes[at+1]*16384+bytes[at+2]*128+bytes[at+3];
  const end=10+safe(6),frames=new Map();for(let at=10;at+10<=end&&bytes[at];){
    const id=Buffer.from(bytes.subarray(at,at+4)).toString(),n=bytes[3]===4?safe(at+4):Buffer.from(bytes.subarray(at+4,at+8)).readUInt32BE();
    frames.set(id,Buffer.from(bytes.subarray(at,at+10+n)));at+=10+n;
  }return {frames,audio:bytes.subarray(end)};
}
test('title-only saved edit keeps unedited ID3v2.3 and v2.4 metadata and full cover bytes',()=>{
  const audio=[0xff,0xfb,1,2,3], fields=[['TIT2',[0,...Buffer.from('Old')]],['TPE1',[0,...Buffer.from('Actual artist')]],['TALB',[0,...Buffer.from('Actual album')]],['APIC',[0,...Buffer.from('image/jpeg'),0,3,0,255,216,9]],['COMM',[0,101,110,103,0,...Buffer.from('Actual comment')]]];
  for(const version of [3,4]){
    const original=simpleTag(version,fields,audio),track={title:'filename',artist:'Your local collection',album:'',art:'',comments:''},values={...track,title:'Edited'};
    const edited=editedId3Fields(track,values);assert.deepEqual(edited,['title']);
    const out=writeId3(original,{...values,id3EditedFields:edited});const a=readFrames(original),b=readFrames(out);
    for(const id of ['TPE1','TALB','APIC','COMM'])assert.deepEqual(b.frames.get(id),a.frames.get(id),id);
    assert.ok(b.frames.get('TIT2').includes(Buffer.from('Edited','utf16le')));assert.deepEqual([...b.audio],audio);
    const next=editedId3Fields({...values,id3EditedFields:edited},{...values,album:'New album'},['art']);assert.deepEqual(next,['title','album','art']);
    const cleared=readFrames(writeId3(original,{...values,album:'New album',art:'',id3EditedFields:next}));assert.equal(cleared.frames.has('APIC'),false);
    assert.ok(cleared.frames.get('TALB').includes(Buffer.from('New album','utf16le')));assert.deepEqual(cleared.frames.get('TPE1'),a.frames.get('TPE1'));
  }
});

test('FLAC and M4A copies keep foreign tags and move chunk offsets',async()=>{
  const {writeTags}=await import('../public/library-extras.js');
  const flac=Uint8Array.from([...Buffer.from('fLaC'),0x80,0,0,34,...Array(34).fill(0),9,9]);
  const tagged=writeTags(flac,{title:'New'});
  assert.equal(tagged.extension,'flac');
  assert.ok(Buffer.from(tagged.data).includes('TITLE=New'));
  assert.deepEqual([...tagged.data.slice(-2)],[9,9]);
  const u32=n=>[n>>>24&255,n>>16&255,n>>8&255,n&255];
  const box=(type,body)=>[...u32(body.length+8),...Buffer.from(type),...body];
  const ftyp=box('ftyp',[...Buffer.from('M4A ')]);
  const moov=offset=>box('moov',box('trak',box('mdia',box('minf',box('stbl',box('stco',[0,0,0,0,...u32(1),...u32(offset)]))))));
  const offset=ftyp.length+moov(0).length+8;
  const out=writeTags(Uint8Array.from([...ftyp,...moov(offset),...box('mdat',[7,7,7])]),{title:'New'}).data;
  const at=Buffer.from(out).indexOf('stco')+12;
  assert.deepEqual([...out.slice(Buffer.from(out).readUInt32BE(at))],[7,7,7]);
});
