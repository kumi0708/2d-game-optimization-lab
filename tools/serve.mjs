// 依存なしの静的サーバー: node tools/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = normalize(fileURLToPath(new URL('..', import.meta.url))), port = +process.argv[2] || 8123;
const type = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.gif': 'image/gif', '.json': 'application/json' };
createServer(async (q, s) => {
  try {
    let p = normalize(join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)));
    if (!p.startsWith(root)) throw 0;
    if (p.endsWith(sep)) p = join(p, 'index.html');
    const body = await readFile(p); s.writeHead(200, { 'content-type': type[extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); s.end(body);
  } catch { s.writeHead(404); s.end('404'); }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}/`));
