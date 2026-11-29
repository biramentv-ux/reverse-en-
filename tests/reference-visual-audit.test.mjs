import test from 'node:test';
import assert from 'node:assert/strict';
import {VISUAL_REFERENCE,assessReferenceLayout} from '../scripts/reference-visual-audit.mjs';
const rect=(x,y,width,height)=>({x,y,width,height});
function actual(width=1536,height=864){
  return {width,height,laneCount:4,rects:{
    header:rect(0,0,width,40),overview:rect(0,60,width,198),
    console:rect(0,320,width,460),mixer:rect(550,320,280,460),
    a:rect(0,320,550,230),b:rect(830,320,706,230),
    c:rect(0,550,550,230),d:rect(830,550,706,230),
    library:rect(0,785,width,260)}};
}
test('user reference is anchored to the actual supplied 1536x864 design, not a fabricated pixel score',()=>{
  assert.equal(VISUAL_REFERENCE.width,1536);
  assert.equal(VISUAL_REFERENCE.height,864);
  assert.deepEqual(Object.keys(VISUAL_REFERENCE.deckColors),['a','b','c','d']);
  const result=assessReferenceLayout(actual());
  assert.equal(result.pass,true);
  assert.equal(result.kind,'layout-geometry-not-pixel-diff');
  assert.equal(result.needsHumanPixelReview,true);
  assert.equal(result.displacementPercentOfHeight.length,3);
});
test('geometry gate detects wrong mixer order, missing waveforms and unrendered library',()=>{
  const d=actual();d.rects.mixer.x=200;
  assert.equal(assessReferenceLayout(d).pass,false);
  const m=actual();m.laneCount=3;
  assert.equal(assessReferenceLayout(m).pass,false);
  const l=actual();l.rects.library.width=1;
  assert.equal(assessReferenceLayout(l).pass,false);
  assert.throws(()=>assessReferenceLayout({...actual(),rects:{}}),/Missing real/);
});
