// Runs the same handlers locally or on any Node host. Vercel does not use this file.
import http from 'node:http'; import fs from 'node:fs/promises'; import path from 'node:path';
const PUB = path.resolve('public'), TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const HEAD = Object.fromEntries(JSON.parse(await fs.readFile('vercel.json')).headers[0].headers.map(h => [h.key, h.value]));
const API = {}; for (const n of ['auth', 'state', 'agent', 'key', 'circle', 'money', 'loans', 'health']) API[n] = await import(`./api/${n}.js`);
export const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`), api = /^\/api\/(\w+)$/.exec(url.pathname)?.[1];
    if (api) {
      const f = Object.hasOwn(API, api) && API[api][req.method]; if (!f) { res.writeHead(404).end(); return; }
      const parts = []; for await (const c of req) parts.push(c);
      const r = await f(new Request(url, { method: req.method, headers: req.headers, body: req.method === 'GET' ? undefined : Buffer.concat(parts) }));
      res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return;
    }
    let f = path.join(PUB, path.normalize(decodeURIComponent(url.pathname))); if (url.pathname === '/') f = path.join(PUB, 'index.html'); else if (!path.extname(f)) f += '.html';
    if (!f.startsWith(PUB + path.sep)) throw 0; const data = await fs.readFile(f); res.writeHead(200, { ...HEAD, 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }).end(data);
  } catch { res.writeHead(404).end('Not found'); }
});
if (process.argv[1] === import.meta.filename) server.listen(process.env.PORT || 3000, () => console.log('Raincheck: http://localhost:' + (process.env.PORT || 3000)));
