// Static file server plus the /api routes for AI translation. YouTube embeds need a real http:// origin, so index.html can't be opened directly.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AiError, explain, status } from './ai.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const port = Number(process.env.PORT) || 5173;
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8',
};

function json(res, code, data) {
  res.writeHead(code, { 'Content-Type': types['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function api(req, res, path) {
  // Only this app's own page may spend the user's credits: no other site, no rebound hostname.
  const host = req.headers.host || '';
  const own = [`localhost:${port}`, `127.0.0.1:${port}`].includes(host) && (!req.headers.origin || req.headers.origin === `http://${host}`);
  if (!own) return json(res, 403, { error: 'bad' });
  if (path === '/api/ai' && req.method === 'GET') return json(res, 200, { status: await status() });
  const kind = path.match(/^\/api\/(word|line)$/)?.[1];
  if (!kind || req.method !== 'POST' || !/^application\/json\b/.test(req.headers['content-type'] || '')) return json(res, 404, { error: 'bad' });
  try {
    let raw = '';
    req.setEncoding('utf8');
    for await (const chunk of req) if ((raw += chunk).length > 10_000) throw new AiError('bad');
    let body;
    try { body = JSON.parse(raw); } catch { throw new AiError('bad'); }
    return json(res, 200, await explain(kind, body));
  } catch (e) {
    return json(res, e.code === 'bad' ? 400 : 502, { error: e instanceof AiError ? e.code : 'failed' });
  }
}

createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.startsWith('/api/')) return await api(req, res, path);
    const file = normalize(join(root, path === '/' ? 'index.html' : path));
    if (!file.startsWith(root + sep)) throw new Error('outside root');
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
  }
}).listen(port, 'localhost', () => console.log(`http://localhost:${port}`));
