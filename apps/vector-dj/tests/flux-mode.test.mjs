import test from 'node:test';
import assert from 'node:assert/strict';
import {FluxReverseController} from '../public/flux-reverse.js';

function rig(){
  const deck={ctx:{currentTime:0},buffer:{duration:100},playing:true,loop:null,at:10,seeks:[],
    position(){return this.at;},rateAtTime:()=>1,seek(p){this.at=p;this.seeks.push(p);},setLoopRegion(r){this.loop=r;}};
  const flux=new FluxReverseController(()=>deck);flux.enable(true);return {deck,flux};
}
test('Leaving a loop returns to the virtual position',()=>{
  const {deck,flux}=rig();flux.sync();
  deck.ctx.currentTime=1;deck.loop={start:11,end:12};deck.at=11;flux.sync();
  deck.ctx.currentTime=9;deck.at=11.5;flux.sync();assert.deepEqual(deck.seeks,[]);
  deck.loop=null;assert.equal(flux.sync(),true);assert.equal(deck.at,19);
});
test('A held cue during a loop releases to the virtual position',()=>{
  const {deck,flux}=rig();flux.sync();deck.loop={start:10,end:11};flux.sync();
  deck.ctx.currentTime=5;assert.equal(flux.beginCue(50,'pad'),true);assert.equal(deck.loop,null);assert.equal(deck.at,50);
  deck.ctx.currentTime=7;flux.release('pad');assert.equal(deck.at,17);
});
test('Without FLUX nothing jumps',()=>{
  const {deck,flux}=rig();flux.enable(false);deck.loop={start:10,end:11};flux.sync();deck.loop=null;assert.equal(flux.sync(),false);assert.deepEqual(deck.seeks,[]);
});
