/**
 * A plain static HTTP server that serves the production build the way GitHub
 * Pages does: the bundle lives at the /overtime/ base path, so the page URL is
 * http://127.0.0.1:<port>/overtime/ and every asset resolves under it.
 *
 *   node scripts/qa/serve.mjs [--dir dist] [--port 4173]
 *
 * Nothing but the files in dist/ is served, and a path outside the base is a
 * 404, so the smoke test cannot accidentally pass against the dev server.
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';

export const BASE = '/overtime/';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8',
};

/**
 * Start the server.
 * @param {{dir: string, port?: number}} options
 * @returns {Promise<{server: import('node:http').Server, port: number, url: string}>}
 */
export async function serve({ dir, port = 4173 }) {
  const root = resolve(dir);

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      let pathname = decodeURIComponent(url.pathname);
      if (!pathname.startsWith(BASE)) {
        res.writeHead(404, { 'content-type': 'text/plain' });
        res.end('not under ' + BASE);
        return;
      }
      pathname = pathname.slice(BASE.length);
      if (pathname === '' || pathname.endsWith('/')) pathname += 'index.html';
      const file = join(root, normalize(pathname).replace(/^(\.\.[/\\])+/, ''));
      if (!file.startsWith(root)) {
        res.writeHead(403, { 'content-type': 'text/plain' });
        res.end('forbidden');
        return;
      }
      const info = await stat(file);
      if (!info.isFile()) throw new Error('not a file');
      const body = await readFile(file);
      res.writeHead(200, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        'content-length': body.length,
        'cache-control': 'no-store',
      });
      res.end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
    }
  });

  await new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', ok);
  });
  const actual = server.address().port;
  return { server, port: actual, url: `http://127.0.0.1:${actual}${BASE}` };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = (name, fallback) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > -1 ? process.argv[i + 1] : fallback;
  };
  const dir = arg('dir', 'dist');
  const port = Number(arg('port', 4173));
  const { url } = await serve({ dir, port });
  console.log(`serving ${resolve(dir)} at ${url}`);
}
