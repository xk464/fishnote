import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, 'fixtures');
const PORT = Number(process.env.FISHNOTE_TEST_PORT || 8787);

const ROUTES = new Map([
  ['/', 'article-a.html'],
  ['/article-a.html', 'article-a.html'],
  ['/article-b.html', 'article-b.html'],
  ['/spa', 'spa.html'],
  ['/spa/one', 'spa.html'],
  ['/spa/two', 'spa.html']
]);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname === '/health') {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
      res.end('ok');
      return;
    }
    let filename = ROUTES.get(url.pathname);
    if (!filename) {
      filename = path.basename(url.pathname);
    }
    const filepath = path.join(ROOT, filename);
    if (!filepath.startsWith(ROOT)) {
      res.writeHead(403);
      res.end('forbidden');
      return;
    }
    const content = await readFile(filepath);
    const ext = path.extname(filepath);
    res.writeHead(200, {
      'content-type': MIME[ext] || 'application/octet-stream',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    });
    res.end(content);
  } catch (error) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`FishNote test server: http://127.0.0.1:${PORT}`);
});
