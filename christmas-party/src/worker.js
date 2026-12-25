// Cloudflare: one Durable Object per party, static files from /public.
import { DurableObject } from 'cloudflare:workers';
import { Room } from './room.js';
import { games } from './games/index.js';
import { isCode, makeCode } from './code.js';

const EXPIRE = 24 * 60 * 60_000;

// Browsers can't read a failed websocket's reason, so answer properly and then hang up.
function noParty() {
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  server.send('{"t":"oops","why":"nocode"}');
  server.close(1000);
  return new Response(null, { status: 101, webSocket: client });
}

export class Party extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get('S');
      if (saved) this.room = this.make(saved.code, saved);
    });
  }

  make(code, saved) {
    const write = (S) => this.ctx.storage.put('S', S).catch((e) => console.error('Save failed', e));
    return new Room(code, {
      now: () => Date.now(),
      random: Math.random,
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (h) => clearTimeout(h),
      // Save at most every two seconds; a restart costs a moment, not the party.
      save: (S, now) => {
        if (now) { clearTimeout(this.pending); this.pending = null; write(S); return; }
        this.pending ??= setTimeout(() => { this.pending = null; write(S); }, 2000);
      },
    }, games, saved);
  }

  async create(code) {
    if (this.room) return false;
    this.room = this.make(code);
    await this.ctx.storage.put('S', this.room.S);
    await this.ctx.storage.setAlarm(Date.now() + EXPIRE);
    return true;
  }

  async exists() { return !!this.room; }

  async alarm() {
    if (this.room?.conns.size) return this.ctx.storage.setAlarm(Date.now() + 60 * 60_000);
    this.room?.destroy();
    clearTimeout(this.pending); this.pending = null;
    this.room = null;
    await this.ctx.storage.deleteAll();
  }

  async fetch() {
    if (!this.room) return noParty();
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    const conn = {
      send: (s) => { try { server.send(s); } catch { /* closed */ } },
      close: () => { try { server.close(1001); } catch { /* closed */ } },
    };
    this.room.connect(conn);
    server.addEventListener('message', (e) => this.room?.receive(conn, e.data));
    const bye = () => this.room?.disconnect(conn);
    server.addEventListener('close', bye);
    server.addEventListener('error', bye);
    return new Response(null, { status: 101, webSocket: client });
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const party = (code) => env.PARTY.get(env.PARTY.idFromName(code));
    if (url.pathname === '/api/party' && req.method === 'POST') {
      for (let i = 0; i < 12; i++) {
        const code = makeCode();
        if (await party(code).create(code)) return Response.json({ code });
      }
      return new Response('Busy', { status: 503 });
    }
    const ws = url.pathname.match(/^\/ws\/([A-Za-z]{4})$/);
    if (ws) {
      if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('Expected a websocket', { status: 426 });
      const code = ws[1].toUpperCase();
      return isCode(code) ? party(code).fetch(req) : noParty();
    }
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/ws/')) return new Response('Not found', { status: 404 });
    return env.ASSETS.fetch(req);
  },
};
