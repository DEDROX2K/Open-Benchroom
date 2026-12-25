// `node scripts/site.js`: the website in site/ on http://localhost:4330, to look at before it is published.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'site');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };

http.createServer(async (req, res) => {
  // also answers under /Open-Benchroom/, where GitHub Pages serves it until there is a domain
  let url = new URL(req.url, 'http://127.0.0.1').pathname.replace(/^\/Open-Benchroom/, '');
  if (url.endsWith('/')) url += 'index.html';
  const file = path.join(root, path.normalize(url));
  try {
    if (!file.startsWith(root + path.sep)) throw new Error('outside');
    const body = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); }
}).listen(4330, '127.0.0.1', () => console.log('Website on http://localhost:4330'));
