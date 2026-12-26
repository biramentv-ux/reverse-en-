import http from 'node:http';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const allowedHost = /^(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/i;
const securityHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self' https://cdn.jsdelivr.net https://huggingface.co https://*.huggingface.co https://*.hf.co; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
};

/** A local-only static server. Optional assetRoot allows an isolated test fixture. */
export function createServer(assetRoot = root) {
  const rootAbsolute = path.resolve(assetRoot);
  const realRoot = realpath(rootAbsolute);

  return http.createServer(async (req, res) => {
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405, { ...securityHeaders, Allow: 'GET, HEAD' }).end('Method not allowed');
      return;
    }
    // Reject DNS-rebinding requests even when the remote name resolves to 127.0.0.1.
    if (!allowedHost.test(req.headers.host ?? '')) {
      res.writeHead(403, securityHeaders).end('Forbidden');
      return;
    }
    let relative;
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      // A request ending with '/' is a directory, not a private-path probe.
      // Directory listing is never enabled, even for a known public folder.
      if (pathname !== '/' && pathname.endsWith('/')) {
        res.writeHead(404, securityHeaders).end('Not found');
        return;
      }
      relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      // A second decode is intentionally not performed. Encoded path separators
      // and dot segments are not valid filename components in this server.
      if (relative.includes('\\') || relative.split('/').some(part => !part || part.startsWith('.')))
        throw new Error('Unsafe path');
      const target = path.resolve(rootAbsolute, relative);
      if (!target.startsWith(rootAbsolute + path.sep)) throw new Error('Unsafe path');
      // Canonicalize to block escapes via symlinks inside public/. A lexical
      // path check alone is insufficient because readFile follows symlinks.
      const [canonicalRoot, canonicalTarget] = await Promise.all([realRoot, realpath(target)]);
      if (!canonicalTarget.startsWith(canonicalRoot + path.sep)) throw new Error('Unsafe path');
      const body = await readFile(canonicalTarget);
      res.writeHead(200, {
        ...securityHeaders,
        'Content-Type': (types[path.extname(canonicalTarget)] || 'application/octet-stream') + '; charset=utf-8'
      }).end(req.method === 'HEAD' ? undefined : body);
    } catch (error) {
      // Distinguish unsafe input from a missing asset; do not leak OS paths.
      const unsafe = error?.message === 'Unsafe path';
      res.writeHead(unsafe ? 403 : 404, securityHeaders).end(unsafe ? 'Forbidden' : 'Not found');
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const server = createServer();
  server.listen(Number(process.env.PORT || 4318), '127.0.0.1', () =>
    console.log(`VECTOR DJ ready at http://127.0.0.1:${server.address().port}`));
}
