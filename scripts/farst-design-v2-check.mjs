// Independent, hermetic component contract + measurable token contrast (Node 20+).
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const COMPONENTS=Object.freeze({
  'farst-ui-button':'id="audio-settings-button"',
  'farst-ui-panel':'class="library farst-ui-panel"',
  'farst-ui-field':'id="search"',
  'farst-ui-chip':'class="version farst-ui-chip"',
  'farst-ui-meter':null
});
export function rgb(color){
  const hex=/^#([0-9a-f]{6})$/i.exec(String(color).trim());
  if(!hex)throw new TypeError('Expected six-digit semantic hex token');
  return [0,2,4].map(i=>parseInt(hex[1].slice(i,i+2),16));
}
export function contrastRatio(a,b){
  const light=hex=>rgb(hex).map(x=>{
    const v=x/255;return v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4);
  }).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
  const x=light(a),y=light(b);
  return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
export function readRootColors(css){
  const root=css.match(/:root\s*\{([^}]*)\}/s)?.[1];
  assert.ok(root,'Missing root CSS semantic layer');
  const get=token=>{
    const match=new RegExp('(?:^|\\s)'+token+'\\s*:\\s*(#[0-9a-f]{6})\\s*;','i').exec(root);
    assert.ok(match,'Missing static root color: '+token);
    return match[1];
  };
  return Object.freeze({canvas:get('--farst-canvas'),surface:get('--farst-surface'),
    ink:get('--farst-ink'),muted:get('--farst-muted')});
}
export async function checkDesignV2(root=ROOT){
  const read=p=>readFile(join(root,p),'utf8');
  const [css,components,html,docs,agents]=await Promise.all([
    read('apps/vector-dj/public/design-tokens.css'),
    read('apps/vector-dj/public/studio-pro.css'),
    read('apps/vector-dj/public/index.html'),
    read('docs/design/COMPONENTS.md'),
    read('AGENTS.md')
  ]);
  const colors=readRootColors(css),primary=contrastRatio(colors.ink,colors.canvas);
  const secondary=contrastRatio(colors.muted,colors.surface);
  assert.ok(primary>=7,'Primary text contrast below 7:1');
  assert.ok(secondary>=4.5,'Secondary text contrast below 4.5:1');
  for(const [name,anchor] of Object.entries(COMPONENTS)){
    assert.ok(components.includes('.'+name),'Missing reusable class '+name);
    assert.ok(docs.includes('.'+name),'Missing component specification '+name);
    if(anchor)assert.ok(html.includes(anchor),'Missing live component anchor '+anchor);
  }
  assert.ok(/prefers-reduced-motion/.test(components),'Motion accessibility gate missing');
  assert.ok(/focus-visible/.test(components),'Keyboard focus gate missing');
  assert.ok(agents.includes('COMPONENTS.md'),'Agent contract must reference component inventory');
  return {components:Object.keys(COMPONENTS).length,primaryContrast:primary,
    secondaryContrast:secondary,source:'original first-party CSS'};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  checkDesignV2().then(x=>console.log(JSON.stringify({result:'PASS',...x},null,2)),
    e=>{console.error('[DESIGN V2 FAIL]',e.message);process.exitCode=1;});
}
