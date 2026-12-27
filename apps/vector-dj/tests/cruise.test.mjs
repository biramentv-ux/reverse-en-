import test from 'node:test';
import assert from 'node:assert/strict';
import {Cruise} from '../public/cruise.js';

function rig(){
  const tracks=[{id:'a'},{id:'b',fadeIn:5},{id:'c'}],decks=[0,1].map(()=>({track:null,playing:false,at:0})),log={fade:null,now:0};
  const io={playing:i=>decks[i].playing,track:i=>decks[i].track,position:i=>decks[i].at,duration:()=>100,
    nextTrack:current=>tracks[(tracks.indexOf(current)+1)%tracks.length],load:async(i,t)=>{decks[i]={track:t,playing:false,at:0};return true;},
    play:i=>{decks[i].playing=true;},pause:i=>{decks[i].playing=false;},seek:(i,at)=>{decks[i].at=at;},now:()=>log.now,crossfade:v=>{log.fade=v;}};
  return {cruise:new Cruise(io),decks:()=>decks,log};
}
test('Cruise preloads, fades across and hands over',async()=>{
  const {cruise,decks,log}=rig();await cruise.start();assert.equal(decks()[0].playing,true);
  decks()[0].at=89;await cruise.tick();assert.equal(decks()[1].track.id,'b');assert.equal(decks()[1].at,5);assert.equal(decks()[1].playing,false);
  decks()[0].at=92;await cruise.tick();assert.equal(decks()[1].playing,true);
  log.now=4;await cruise.tick();assert.equal(log.fade,.5);
  log.now=8;await cruise.tick();assert.equal(log.fade,1);assert.equal(decks()[0].playing,false);assert.equal(cruise.from,1);
});
test('A manual pause holds Cruise, and two playing decks refuse to start',async()=>{
  const {cruise,decks}=rig();await cruise.start();decks()[0].at=95;decks()[0].playing=false;await cruise.tick();assert.equal(decks()[1].track,null);
  const other=rig();other.decks()[0].playing=other.decks()[1].playing=true;await assert.rejects(other.cruise.start(),/Stop one/);
});
