import { Room } from '../src/room.js';
import { games } from '../src/games/index.js';

/** A party on a pretend clock. */
export function party(n, { seed = 1, saved } = {}) {
  let t = 1_000_000, id = 0, s = seed;
  const timers = new Map();
  const env = {
    now: () => t,
    random: () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; },
    setTimer: (fn, ms) => { timers.set(++id, { fn, at: t + ms }); return id; },
    clearTimer: (h) => timers.delete(h),
  };
  const room = new Room('TEST', env, games, saved);
  const phones = [];
  const add = (i, token = 'token-number-' + i) => {
    const ph = { state: null, blobs: {}, other: [], open: true };
    ph.conn = {
      send: (raw) => { const d = JSON.parse(raw), m = d.m || d; if (m.t === 'state') ph.state = m; else if (m.t === 'blob') ph.blobs[m.k] = m.v; else ph.other.push(m); },
      close: () => { ph.open = false; },
    };
    ph.send = (m) => room.receive(ph.conn, JSON.stringify(m));
    ph.act = (a) => ph.send({ t: 'act', a });
    ph.token = token;
    room.connect(ph.conn);
    ph.send({ t: 'join', token, name: 'P' + i, avatar: 'elf' });
    ph.drop = () => room.disconnect(ph.conn);
    phones.push(ph);
    return ph;
  };
  /** Run the clock forward, firing timers in order. Phones that are open keep pinging. */
  let ping = t;
  const run = (ms, each) => {
    const end = t + ms;

    for (;;) {
      let next = null;
      for (const [k, v] of timers) if (!next || v.at < next[1].at) next = [k, v];
      if (!next || next[1].at > end) break;
      timers.delete(next[0]);
      t = Math.max(t, next[1].at);
      if (t - ping > 5000) { ping = t; for (const p of phones) if (room.conns.has(p.conn)) p.send({ t: 'ping' }); }
      next[1].fn();
      each?.();
    }
    t = end;
  };
  for (let i = 1; i <= n; i++) add(i);
  run(200);
  return { room, phones, run, add, now: () => t, env };
}

/** Get from the lobby into a running game. */
export function startGame(p, id, opt) {
  p.phones[0].send({ t: 'pick', game: id });
  if (opt) p.phones[0].send({ t: 'opt', value: opt });
  p.phones[0].send({ t: 'start' });
  p.run(200);
  if (p.room.S.phase === 'count') p.run(3500);
}
