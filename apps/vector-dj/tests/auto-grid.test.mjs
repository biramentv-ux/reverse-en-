import test from 'node:test';
import assert from 'node:assert/strict';
import {detectTempoMarkers} from '../public/beatgrid.js';

const rate=48000;
function kicks(sections){
  const times=[];let t=.3;
  for(const [bpm,count] of sections)for(let i=0;i<count;i++){times.push(t);t+=60/bpm;}
  const data=new Float32Array(Math.ceil((t+.5)*rate));let seed=1;
  for(const time of times){const at=Math.round(time*rate);for(let i=0;i<2400;i++){seed=(seed*16807)%2147483647;data[at+i]+=Math.sin(2*Math.PI*60*i/rate)*Math.exp(-i/500)*.8+(seed/2147483647-.5)*.02;}}
  return {data,times};
}
test('A steady loop gives one section at the right tempo',()=>{
  const markers=detectTempoMarkers(kicks([[126,64]]).data,rate);
  assert.equal(markers.length,1);assert.ok(Math.abs(markers[0].Bpm-126)<.1,markers[0].Bpm);
});
test('A tempo change gives a second marker near the change',()=>{
  const {data,times}=kicks([[120,48],[128,48]]),markers=detectTempoMarkers(data,rate);
  assert.equal(markers.length,2,JSON.stringify(markers));
  assert.ok(Math.abs(markers[0].Bpm-120)<.2);assert.ok(Math.abs(markers[1].Bpm-128)<.2,markers[1].Bpm);
  assert.ok(Math.abs(Number(markers[1].Inizio)-times[48])<.08,markers[1].Inizio+' '+times[48]);
});
test('Silence is rejected instead of guessed',()=>{assert.throws(()=>detectTempoMarkers(new Float32Array(rate*10),rate),/No steady beat/);});
