import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const directory=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../wiki');
test('Wiki has GitHub-compatible Home, Sidebar, Footer and no empty pages',async()=>{
  const entries=(await readdir(directory)).filter(name=>name.endsWith('.md'));
  assert.ok(entries.length>=18, 'Expected complete project Wiki');
  for(const name of ['Home.md','_Sidebar.md','_Footer.md','Wiki-Publishing.md']){
    assert.ok(entries.includes(name), 'Missing '+name);
  }
  for(const name of entries){
    assert.match(name,/^[A-Za-z0-9_-]+\.md$/);
    const content=await readFile(path.join(directory,name),'utf8');
    assert.ok(content.trim().length>=90,'Empty or unfinished page: '+name);
    if(!name.startsWith('_')) assert.match(content,/^# /,'Missing H1 in '+name);
  }
});
test('Wiki links resolve to committed Wiki pages, including the Sidebar',async()=>{
  const entries=new Set((await readdir(directory)).filter(name=>name.endsWith('.md')));
  let checked=0;
  for(const name of entries){
    const content=await readFile(path.join(directory,name),'utf8');
    for(const match of content.matchAll(/\]\(([^)]+)\)/g)){
      const ref=match[1].split('#')[0].trim();
      if(!ref || /^https?:\/\//.test(ref) || /^mailto:/.test(ref))continue;
      if(!ref.endsWith('.md'))continue;
      assert.ok(entries.has(ref),`Broken Wiki link in ${name}: ${ref}`);
      checked++;
    }
  }
  assert.ok(checked>=20,'Expected a navigable Wiki');
});
