import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from '../server.mjs';

async function request(port, url, { host = `127.0.0.1:${port}`, method = 'GET' } = {}) {
  return await new Promise((resolve, reject) => {
    http.request({ hostname: '127.0.0.1', port, path: url, method, headers: { Host: host } }, res => {
      const buffers = [];
      res.on('data', chunk => buffers.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(buffers), headers: res.headers }));
    }).on('error', reject).end();
  });
}

test('VECTOR local server restricts origins, paths, symlinks, methods and preserves valid assets', async t => {
  const temp = await mkdtemp(path.join(tmpdir(), 'vector-server-security-'));
  const publicDir = path.join(temp, 'public');
  await mkdir(publicDir);
  await writeFile(path.join(publicDir, 'index.html'), '<html>VECTOR</html>');
  await writeFile(path.join(publicDir, 'app.js'), 'const ok = true;');
  await writeFile(path.join(temp, 'secret.txt'), 'PRIVATE TEST FIXTURE');
  const server = createServer(publicDir);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await rm(temp, { recursive: true, force: true });
  });

  const index = await request(port, '/');
  assert.equal(index.status, 200);
  assert.equal(index.body.toString(), '<html>VECTOR</html>');
  assert.match(index.headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.equal(index.headers['x-content-type-options'], 'nosniff');
  assert.equal((await request(port, '/app.js')).body.toString(), 'const ok = true;');
  assert.equal((await request(port, '/app.js', { method: 'HEAD' })).body.length, 0);
  assert.equal((await request(port, '/', { host: `localhost:${port}` })).status, 200);
  for (const host of ['evil.example', `evil.example:${port}`, '127.0.0.1.evil.test']) {
    assert.equal((await request(port, '/', { host })).status, 403, host);
  }
  for (const unsafe of ['/.git/config', '/%2e%2e%5csecret.txt', '/.secret', '/%2f.secret']) {
    assert.equal((await request(port, unsafe)).status, 403, unsafe);
  }
  assert.equal((await request(port, '/missing')).status, 404);
  assert.equal((await request(port, '/', { method: 'POST' })).status, 405);
  assert.equal((await request(port, '/', { method: 'POST' })).headers.allow, 'GET, HEAD');
  // On platforms where symlinks are available, lexical containment must not be enough.
  try {
    await symlink(path.join(temp, 'secret.txt'), path.join(publicDir, 'leaked.txt'));
    assert.equal((await request(port, '/leaked.txt')).status, 403);
  } catch (error) {
    if (!['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) throw error;
    t.diagnostic('Symlink creation unavailable in this environment');
  }
});
