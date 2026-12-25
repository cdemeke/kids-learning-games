// Talks to the party. Reconnects by itself: phones lock, wifi drops, kids press buttons.
let clockOffset = 0;
export const serverNow = () => Date.now() + clockOffset;

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private window */ } },
};
export { store };

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));
let memToken;
export function myToken() {
  memToken ||= store.get('usc-token') || newId();
  store.set('usc-token', memToken);
  return memToken;
}

export async function createParty() {
  const r = await fetch('/api/party', { method: 'POST' });
  if (!r.ok) throw new Error('party');
  return (await r.json()).code;
}

export class Net {
  constructor(code, on) {
    this.code = code; this.on = on; this.blobs = {}; this.tries = 0; this.closed = false; this.best = Infinity;
    this.wake = () => { if (document.visibilityState === 'visible') this.check(); };
    document.addEventListener('visibilitychange', this.wake);
    addEventListener('online', this.wake);
    addEventListener('pageshow', this.wake);
    this.beat = setInterval(() => this.check(), 6000);
    this.open();
  }

  open() {
    if (this.closed) return;
    clearTimeout(this.retry);
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/${this.code}`);
    this.ws = ws;
    this.heard = Date.now();
    ws.onopen = () => { this.blobs = {}; this.send({ t: 'hello', token: myToken() }); };
    ws.onmessage = (e) => {
      if (this.ws !== ws) return;
      this.heard = Date.now(); this.tries = 0;
      const d = JSON.parse(e.data);
      const m = d.m || d;
      if (d.now) {
        // The quickest message gives the truest clock; let the estimate drift back slowly.
        const lag = Date.now() - d.now;
        if (lag < this.best) { this.best = lag; clockOffset = -lag; } else this.best += 0.5;
      }
      if (m.t === 'blob') { this.blobs = { ...this.blobs, [m.k]: m.v }; this.on({ t: 'blobs', blobs: this.blobs }); return; }
      if (m.t === 'pong') { this.on({ t: 'up' }); return; }
      if (m.t === 'oops' || m.t === 'removed') this.close();
      this.on(m);
    };
    ws.onclose = () => { if (this.ws === ws && !this.closed) this.again(); };
  }

  again() {
    this.on({ t: 'down' });
    clearTimeout(this.retry);
    this.retry = setTimeout(() => this.open(), Math.min(4000, 300 * 1.7 ** this.tries++));
  }

  check() {
    if (this.closed) return;
    const s = this.ws?.readyState;
    if (s === 1 && Date.now() - this.heard < 16_000) return void this.send({ t: 'ping' });
    if (s === 0 && Date.now() - this.heard < 8_000) return;
    const old = this.ws; this.ws = null;
    try { old?.close(); } catch { /* already gone */ }
    this.on({ t: 'down' });
    this.open();
  }

  send(m) { if (this.ws?.readyState === 1) { this.ws.send(JSON.stringify(m)); return true; } return false; }

  close() {
    this.closed = true;
    clearInterval(this.beat); clearTimeout(this.retry);
    document.removeEventListener('visibilitychange', this.wake);
    removeEventListener('online', this.wake);
    removeEventListener('pageshow', this.wake);
    try { this.ws?.close(); } catch { /* fine */ }
  }
}
