/**
 * Minimal static server mimicking GitHub Pages: serves <dir> under /webrtc-kart/.
 * Usage: node scripts/serve.ts <dir> <port>
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const [dir = 'dist', port = '4173'] = process.argv.slice(2);
const BASE = '/webrtc-kart/';
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.bin': 'application/octet-stream',
};

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  if (!url.pathname.startsWith(BASE)) {
    res.writeHead(404).end('Not found');
    return;
  }
  let rel = normalize(decodeURIComponent(url.pathname.slice(BASE.length)));
  if (rel.startsWith('..')) {
    res.writeHead(400).end();
    return;
  }
  if (rel === '.' || rel.endsWith('/')) rel = join(rel, 'index.html');
  const file = join(dir, rel);
  try {
    if (!(await stat(file)).isFile()) throw new Error('not a file');
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(Number(port), () => console.log(`Serving ${dir} at http://localhost:${port}${BASE}`));
