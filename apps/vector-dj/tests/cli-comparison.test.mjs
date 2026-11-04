import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
test('Byte comparison CLI exits 0 for equal artifacts, 1 for a difference and 2 when unverified',async()=>{
  const folder=await mkdtemp(path.join(os.tmpdir(),'vector-cli-')),a=path.join(folder,'a.bin'),b=path.join(folder,'b.bin'),report=path.join(folder,'report.json');
  const cli=fileURLToPath(new URL('../scripts/compare-artifacts.mjs',import.meta.url));
  const run=(...args)=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8'});
  const args=['--reference',a,'--candidate',b,'--report',report];
  await writeFile(a,Buffer.from([0,255,1]));await writeFile(b,Buffer.from([0,255,1]));
  let result=run(...args);assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/MATCH/);assert.equal(JSON.parse(await readFile(report,'utf8')).stable,true);
  await writeFile(b,Buffer.from([0,255,2]));result=run(...args);assert.equal(result.status,1);assert.match(result.stdout,/DIFFERENT/);assert.equal(JSON.parse(await readFile(report,'utf8')).comparisons[0].firstDifference,2);
  result=run();assert.equal(result.status,2);assert.match(result.stderr,/UNVERIFIED/);
});
