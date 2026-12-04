// FarsT UI source/packaging contract. Node 20+, no third-party dependencies.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const REQUIRED_TOKENS=Object.freeze([
  '--farst-canvas','--farst-surface','--farst-raised','--farst-ink',
  '--farst-muted','--farst-border','--farst-accent','--farst-focus',
  '--farst-critical','--farst-space-1','--farst-space-2',
  '--farst-space-3','--farst-space-4','--farst-space-5',
  '--farst-radius-sm','--farst-radius-md'
]);
export const REQUIRED_SKINS=Object.freeze(['orbit','traktor','rekordbox']);

export function validateTokenSource(css){
  assert.match(css,/^\s*\/\*/,'CSS must describe its authorship');
  const root=css.match(/:root\s*\{([^}]*)\}/s)?.[1];
  assert.ok(root,'Missing root design token scope');
  for(const name of REQUIRED_TOKENS){
    const safe=name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    assert.match(root,new RegExp('(?:^|\\s)'+safe+'\\s*:\\s*[^;]+;'), 'Missing semantic token '+name);
  }
  for(const skin of REQUIRED_SKINS){
    assert.ok(css.includes('body[data-dj-skin="'+skin+'"] {'),
      'Missing skin mapping: '+skin);
  }
  assert.ok(!/@import\s+url\s*\(\s*['"]?https?:/i.test(css),
    'Third-party runtime CSS imports are not permitted');
  return {tokens:REQUIRED_TOKENS.length,skins:[...REQUIRED_SKINS]};
}

export async function inspectDesignContract(root=ROOT){
  const read=path=>readFile(join(root,path),'utf8');
  const [css,index,mobile,shellJson,design,agents,browser,sources]=await Promise.all([
    read('apps/vector-dj/public/design-tokens.css'),
    read('apps/vector-dj/public/index.html'),
    read('apps/vector-dj/public/mobile.html'),
    read('apps/vector-dj/public/web-app-shell.json'),
    read('DESIGN.md'),read('AGENTS.md'),
    read('scripts/browser-acceptance.mjs'),
    read('docs/design/REFERENCE_SOURCES.md')
  ]);
  const contract=validateTokenSource(css);
  assert.match(index,/<link rel="stylesheet" href="design-tokens\.css">/,
    'Main app must load token stylesheet');
  assert.match(mobile,/<link rel="stylesheet" href="\.\/design-tokens\.css">/,
    'Mobile companion must load token stylesheet');
  const shell=JSON.parse(shellJson);
  assert.equal(shell.version,1);
  assert.ok(Array.isArray(shell.files)&&shell.files.length<=145);
  assert.equal(shell.files.filter(name=>name==='design-tokens.css').length,1,
    'Offline shell must cache design-tokens.css once');
  for(const path of ['DESIGN_FARST.md','DESIGN_TRAKTOR.md','DESIGN_REKORDBOX.md',
    'DESIGN_MOBILE.md','DESIGN_TOKENS.md']){
    const text=await read('docs/design/'+path);
    assert.ok(text.length>100,'Incomplete design guide: '+path);
  }
  assert.match(design,/--farst-canvas/);
  assert.match(agents,/browser-acceptance\.mjs/);
  assert.match(browser,/FarsT design tokens resolve across skins/);
  assert.match(sources,/VoltAgent\/awesome-design-md/);
  return {...contract,offlineAssets:shell.files.length};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  inspectDesignContract().then(
    report=>console.log(JSON.stringify({status:'PASS',...report},null,2)),
    error=>{console.error('[DESIGN CONTRACT FAILED]',error.message);process.exitCode=1;}
  );
}
