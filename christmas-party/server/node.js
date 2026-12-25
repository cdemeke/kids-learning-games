// Runs the same parties on plain Node: your laptop, Render, Fly, a Raspberry Pi.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room } from '../src/room.js';
import { games } from '../src/games/index.js';
import { isCode, makeCode } from '../src/code.js';

const PUBLIC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };

export function createServer({ random = Math.random } = {}) {
  const rooms = new Map();
  const env = { now: Date.now, random, setTimer: setTimeout, clearTimer: clearTimeout };
  const sweep = setInterval(() => {
    for (const [code, r] of rooms) {
      if (r.conns.size) r.idleSince = null;
      else if (!r.idleSince) r.idleSince = Date.now();
      else if (Date.now() - r.idleSince > 6 * 3600_000) rooms.delete(code);
    }
  }, 60_000);
  sweep.unref();

  const server = http.createServer(async (req, res) => {
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    if (p === '/healthz') { res.end('ok'); return; }
    if (p === '/api/party' && req.method === 'POST') {
      if (rooms.size > 5000) { res.writeHead(503).end(); return; }
      let code; do code = makeCode(); while (rooms.has(code));
      rooms.set(code, new Room(code, env, games));
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ code }));
      return;
    }
    let file = path.join(PUBLIC, p);
    if (!file.startsWith(PUBLIC + path.sep) || !path.extname(file)) file = path.join(PUBLIC, 'index.html');
    try {
      const body = await readFile(file);
      res.setHeader('content-type', TYPES[path.extname(file)] || 'application/octet-stream');
      res.setHeader('cache-control', /\.(webp|png|woff2)$/.test(file) ? 'public, max-age=86400' : 'no-cache');
      res.end(body);
    } catch { res.writeHead(404).end('Not found'); }
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 100_000 });
  server.on('upgrade', (req, sock, head) => {
    const m = req.url.match(/^\/ws\/([A-Za-z]{4})$/);
    if (!m) { sock.destroy(); return; }
    wss.handleUpgrade(req, sock, head, (ws) => {
      const room = isCode(m[1].toUpperCase()) && rooms.get(m[1].toUpperCase());
      ws.on('error', () => {});
      if (!room) { ws.send('{"t":"oops","why":"nocode"}'); ws.close(1000); return; }
      const conn = { send: (s) => { if (ws.readyState === 1) ws.send(s); }, close: () => ws.terminate() };
      room.connect(conn);
      ws.on('message', (d) => { try { room.receive(conn, d.toString()); } catch (e) { console.error(e); } });
      ws.on('close', () => room.disconnect(conn));
    });
  });
  return { server, rooms };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let port = Number(process.env.PORT) || 8787;
  const { server } = createServer();
  // On a laptop, step past ports other apps are using. A host that sets PORT needs that exact one.
  server.on('error', (e) => {
    if (e.code !== 'EADDRINUSE' || process.env.PORT || port >= 8797) { console.error(e.message); process.exit(1); }
    server.listen(++port, '0.0.0.0');
  });
  server.on('listening', () => {
    console.log(`Ugly Sweater Club is open: http://localhost:${port}`);
    for (const list of Object.values(networkInterfaces())) for (const i of list) {
      if (i.family === 'IPv4' && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(i.address)) console.log(`  on your wifi: http://${i.address}:${port}`);
    }
  });
  // IPv4 on purpose: macOS lets two apps share a port across IPv4 and IPv6, and phones would reach the other one.
  server.listen(port, '0.0.0.0');
}
