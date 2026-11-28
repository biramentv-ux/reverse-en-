import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSoakArgs,makeToneArgs} from '../scripts/four-deck-soak.mjs';

test('Real-time soak defaults to 60 minutes and requires explicit command to run',()=>{
  const data=parseSoakArgs([]);
  assert.equal(data.seconds,3600);assert.equal(data.fixturesOnly,false);
  assert.equal(parseSoakArgs(['--seconds','15','--fixtures-only']).fixturesOnly,true);
  assert.equal(parseSoakArgs(['--seconds','15']).seconds,15);
  assert.throws(()=>parseSoakArgs(['--seconds','9']),/Duration/);
  assert.throws(()=>parseSoakArgs(['--seconds','7201']),/Duration/);
  assert.throws(()=>parseSoakArgs(['--unknown','value']),/Usage/);
  assert.throws(()=>parseSoakArgs(['--out']),/Missing/);
});
test('Synthetic WAV, MP3, FLAC and AIFF fixtures use distinct deterministic frequencies',()=>{
  const names=['wav','mp3','flac','aiff'];
  const freqs=new Set();
  const expected=new Map([['wav','pcm_s16le'],['mp3','libmp3lame'],
    ['flac','flac'],['aiff','pcm_s16be']]);
  for(const name of names){
    const args=makeToneArgs(name,'test.'+name);
    assert.ok(args.includes('-n'), 'never overwrite input');
    assert.ok(args.includes('test.'+name));
    assert.ok(args.includes(expected.get(name)));
    const tone=args.find(value=>value.startsWith('sine=frequency='));
    freqs.add(tone);
    assert.match(tone,/duration=30/);
  }
  assert.equal(freqs.size,4);
  assert.throws(()=>makeToneArgs('mp4','test'),/Invalid/);
});
