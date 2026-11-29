import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';

const dir=new URL('../wiki/',import.meta.url);
const read=name=>readFile(new URL(name,dir),'utf8');

test('Public Wiki source has actual landing page, BG layout docs and accurate live release caveats',async()=>{
  const files=await readdir(dir);
  const required=['Home.md','_Sidebar.md','_Footer.md','Wiki-Publishing.md',
    'Studio-Pro-and-Localization.md','Public-Beta-and-Releases.md','Rekordbox-Workflows.md'];
  for(const name of required)assert.ok(files.includes(name),'Missing Wiki page '+name);
  const [home,design,releases,rekordbox]=await Promise.all([
    read('Home.md'),read('Studio-Pro-and-Localization.md'),
    read('Public-Beta-and-Releases.md'),read('Rekordbox-Workflows.md')
  ]);
  assert.match(home,/https:\/\/orbit-dj-studio\.vercel\.app\/studio\//);
  assert.match(releases,/v28/);
  assert.match(releases,/не е потвърдено/i);
  assert.match(design,/DENSITY/);
  assert.match(design,/HIGH CONTRAST/);
  assert.match(design,/Български/);
  for(const mode of ['EXPORT','EDIT','VIDEO','LIGHTING'])
    assert.ok(rekordbox.includes(mode),'Missing '+mode);
  assert.match(rekordbox,/НЕ|не/);
});
test('GitHub Wiki sidebar local links all resolve to tracked Markdown files',async()=>{
  const files=new Set(await readdir(dir));
  const sidebar=await read('_Sidebar.md');
  const links=[...sidebar.matchAll(/\]\(([^)]+\.md)\)/g)].map(x=>x[1]);
  assert.ok(links.length>18,'Sidebar should provide complete information architecture.');
  for(const link of links){
    if(link.includes('://')||link.includes('/'))continue;
    assert.ok(files.has(link),'Broken local Wiki sidebar target: '+link);
  }
});
test('Wiki publish action defaults to dry-run and never force-pushes or runs on every main push',async()=>{
  const path=new URL('../.github/workflows/publish-wiki.yml',import.meta.url);
  const workflow=await readFile(path,'utf8');
  assert.match(workflow,/workflow_dispatch:/);
  assert.match(workflow,/default: true/);
  assert.match(workflow,/permissions:\s*\n\s*contents: write/);
  assert.match(workflow,/git -C "\$target" diff --cached --stat/);
  assert.match(workflow,/if \[ "\$DRY_RUN" = "true" \]/);
  assert.match(workflow,/push origin HEAD/);
  assert.doesNotMatch(workflow,/\-\-force|force-with-lease/);
  assert.doesNotMatch(workflow,/\bpush:\s*(?:\n|\{|\[)/);
  const doc=await read('Wiki-Publishing.md');
  assert.match(doc,/wiki\/_new/);
  assert.match(doc,/publish-wiki\.yml/);
});
