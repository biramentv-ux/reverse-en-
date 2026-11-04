import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import {createPortableBuild} from '../scripts/build.mjs';
test('Portable packaging includes exact source assets and a complete verifiable manifest',async()=>{
  const folder=await mkdtemp(path.join(os.tmpdir(),'vector-build-test-')),destination=path.join(folder,'package');
  const build=await createPortableBuild(destination),manifest=JSON.parse(await readFile(path.join(destination,'build-manifest.json'),'utf8'));
  assert.equal(build.files,manifest.files.length);assert.ok(manifest.files.some(f=>f.path==='start.cmd'));assert.ok(manifest.files.some(f=>f.path.startsWith('docs/')));
  for(const entry of manifest.files){const bytes=await readFile(path.join(destination,entry.path));assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256);if(entry.path.startsWith('public/'))assert.deepEqual(bytes,await readFile(new URL('../'+entry.path,import.meta.url)));}
  const pkg=JSON.parse(await readFile(path.join(destination,'package.json'),'utf8'));assert.equal(pkg.type,'module');assert.equal(pkg.dependencies,undefined);assert.equal(pkg.devDependencies,undefined);assert.equal(pkg.scripts.start,'node server.mjs');
  await assert.rejects(createPortableBuild(destination),{code:'EEXIST'});
});
