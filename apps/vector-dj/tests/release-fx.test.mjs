import test from 'node:test';
import assert from 'node:assert/strict';
import {releaseFx} from '../public/flux-reverse.js';

const rig=()=>{const events=[],param={setValueAtTime(){},linearRampToValueAtTime:v=>events.push(v)};
  return {events,deck:{ctx:{currentTime:0},buffer:{duration:60},playing:true,keyLocked:false,source:{playbackRate:param},at:10,
    position(){return this.at;},rateAtTime:()=>1,pause(){this.playing=false;},seek(p){this.at=p;}}};};
test('Vinyl brake ramps down and parks the deck where the platter stopped',t=>{
  t.mock.timers.enable({apis:['setTimeout']});const {deck,events}=rig();releaseFx(deck,'brake',.5);
  assert.deepEqual(events,[.05]);t.mock.timers.tick(1000);assert.equal(deck.playing,false);assert.equal(deck.at,10.5);
});
test('Release FX refuse unsafe states',()=>{
  const {deck}=rig();deck.keyLocked=true;assert.throws(()=>releaseFx(deck,'brake',.5),/KEY/);
  deck.playing=false;assert.throws(()=>releaseFx(deck,'echo',.5),/Play/);
});
