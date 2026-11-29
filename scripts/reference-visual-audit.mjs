// The uploaded 1536x864 reference image is a visual target, not a pixel-certified baseline.
// Geometry measurements are reproducible. Dynamic waveforms, content, fonts and actual
// display renders require human visual review of the captured PNG artifacts.
export const VISUAL_REFERENCE=Object.freeze({
  id:'user-four-deck-reference-2026-11-29',
  source:'User-supplied 1536x864 screenshot in project conversation',
  width:1536,height:864,
  approximateBands:Object.freeze({
    toolbar:[0,36],waveforms:[36,251],performance:[252,578],library:[579,864]
  }),
  deckColors:Object.freeze({a:'#4b97ff',b:'#ff9639',c:'#3ce1e3',d:'#fa5967'})
});
const isFiniteRect=r=>r&&['x','y','width','height'].every(k=>Number.isFinite(r[k]))&&r.width>=0&&r.height>=0;
export function assessReferenceLayout(payload){
  if(!payload||!Number.isInteger(payload.width)||payload.width<320||
      !Number.isInteger(payload.height)||payload.height<480)
    throw Error('Viewport measurements are invalid');
  const {width,height,rects={},laneCount=0}=payload;
  for(const key of ['header','overview','console','mixer','a','b','c','d','library']){
    if(!isFiniteRect(rects[key]))throw Error('Missing real layout rectangle: '+key);
  }
  const n=(key,prop)=>rects[key][prop]/(prop==='x'||prop==='width'?width:height);
  const fourColumns=width>=1100;
  const aligned=fourColumns?
    rects.a.x+rects.a.width<=rects.mixer.x+20&&
    rects.mixer.x+rects.mixer.width<=rects.b.x+20&&
    rects.c.y>rects.a.y&&rects.d.y>rects.b.y:
    rects.c.y>rects.a.y&&rects.d.y>rects.b.y;
  const order=rects.overview.y>=rects.header.y&&
    rects.console.y>=rects.overview.y&&
    rects.library.y>=rects.console.y;
  const visible=laneCount===4&&rects.overview.height>40&&
    rects.console.width>width*.7&&rects.library.width>width*.7;
  // Score is a geometry diagnostic, emphatically NOT pixel identity.
  const bands=VISUAL_REFERENCE.approximateBands;
  const target=[bands.toolbar[1]/864,bands.waveforms[1]/864,bands.performance[1]/864];
  const observed=[n('header','y')+n('header','height'),
    n('overview','y')+n('overview','height'),n('console','y')];
  const displacement=observed.map((v,i)=>Number((Math.abs(v-target[i])*100).toFixed(2)));
  return Object.freeze({
    pass:aligned&&order&&visible,
    kind:'layout-geometry-not-pixel-diff',
    viewport:{width,height},laneCount,
    aligned,order,visible,displacementPercentOfHeight:displacement,
    needsHumanPixelReview:true
  });
}
