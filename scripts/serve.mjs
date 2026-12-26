// 本機預覽：node scripts/serve.mjs  →  http://localhost:8080
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.env.PORT) || 8080;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };

// 同 Cloudflare Pages 一樣加安全標頭，本機預覽先試到有冇嘢俾佢擋住
const headers = Object.fromEntries((await readFile(join(root, '_headers'), 'utf8')).split('\n').filter((l) => /^  \S/.test(l)).map((l) => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));

http.createServer(async (req, res) => {
  let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([\\/]\.\.)+/, '');
  if (p.endsWith('/') || p.endsWith('\\')) p += 'index.html';
  if (/^[\\/](hero-rush|one-piece|gundam|pokemon|riftbound|digimon|union-arena|weiss-schwarz|yugioh|lorcana|ultraman|nikke|fusion-world|godzilla)[\\/]index\.html$/.test(p)) p = '/app.html'; // 同 _redirects 一樣
  try {
    const body = await readFile(join(root, p));
    res.writeHead(200, { ...headers, 'content-type': types[extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404); res.end('not found');
  }
}).listen(port, () => console.log(`http://localhost:${port}`));
