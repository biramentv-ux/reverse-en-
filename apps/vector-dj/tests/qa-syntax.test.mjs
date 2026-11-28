import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const sources=[
  'scripts/four-deck-live-qa.cjs','scripts/four-deck-live-preload.cjs',
  'public/four-deck-live-qa.js','scripts/verify-mix-recording.mjs',
  'scripts/verify-windows-package.mjs'
];
test('Every new QA script parses under the current Node.js runtime',()=>{
  for(const filename of sources)
    assert.doesNotThrow(()=>execFileSync(process.execPath,['--check',path.join(root,filename)],{timeout:10000}),filename);
});
test('Electron four-deck QA page has exactly one local module entrypoint',async()=>{
  const html=await readFile(path.join(root,'public/four-deck-live-qa.html'),'utf8');
  assert.match(html,/type="module" src="four-deck-live-qa.js"/);
  assert.doesNotMatch(html,/<script[^>]+src="https?:/i);
});
