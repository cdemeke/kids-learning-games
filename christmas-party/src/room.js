import { AVATARS, MAX_PLAYERS, gameById } from '../public/js/catalog.js';

// One party. Everything in `this.S` is plain JSON so a host can save it and
// bring the party back after a restart. Nothing here knows about Cloudflare or Node.

const AWAY_AFTER = 15_000; // a locked phone still counts as playing for this long
const NEW_HOST_AFTER = 20_000;
const DROP_AFTER = 30 * 60_000; // forget people who left the lobby for this long
const DEAD_SOCKET = 35_000;
const FLUSH_EVERY = 90; // at most ~11 screen updates a second
const COUNTDOWN = 3_400;
const POINTS = [500, 350, 250, 150];
const JUST_PLAYED = 100;

const cleanName = (n) => (typeof n === 'string' ? n : '').replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14);

export class Room {
  /** env: { now(), random(), setTimer(fn, ms), clearTimer(h), save?(S) }, games: { id: serverModule } */
  constructor(code, env, games, saved) {
    this.env = env;
    this.games = games;
    this.conns = new Map(); // conn -> { pid, lastMsg, lastSent, blobs:Set, budget }
    this.S = saved || {
      code, players: [], hostId: null, phase: 'lobby', gameId: null, opts: {}, ready: {},
      round: null, deadline: null, results: null, played: 0, seq: 0,
    };
    this.flushTimer = null;
    this.wakeTimer = null;
    this.lastFlush = 0;
    this.dirty = false;
    // Back after a restart: everyone who was here gets a moment to reconnect.
    if (saved) for (const p of this.S.players) if (p.here) this.markGone(p.id);
    if (saved) this.arm();
  }

  // ---------- people ----------
  player(id) { return this.S.players.find((p) => p.id === id); }
  present(p) { return !!p && (p.here || this.env.now() - p.seen < AWAY_AFTER); }
  presentPlayers() { return this.S.players.filter((p) => this.present(p)); }

  connect(conn) {
    this.conns.set(conn, { pid: null, lastMsg: this.env.now(), lastSent: '', blobs: new Set(), budget: 60, at: this.env.now() });
    this.arm();
  }

  disconnect(conn) {
    const c = this.conns.get(conn);
    if (!c) return;
    this.conns.delete(conn);
    this.markGone(c.pid);
    this.changed();
  }

  markGone(pid) {
    const p = pid && this.player(pid);
    if (p && ![...this.conns.values()].some((c) => c.pid === pid)) {
      p.here = false; p.seen = this.env.now();
      if (this.S.phase === 'playing' && this.S.round.ids.includes(pid)) this.safely(() => this.games[this.S.gameId].drop?.(this.ctx(), pid));
    }
  }

  receive(conn, raw) {
    const c = this.conns.get(conn);
    if (!c || typeof raw !== 'string' || raw.length > 70_000) return;
    const now = this.env.now();
    c.budget = Math.min(60, c.budget + (now - c.at) * 0.03);
    c.at = now;
    if (c.budget < 1) return;
    c.budget -= 1;
    c.lastMsg = now;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'ping') return conn.send('{"t":"pong"}');
    if (m.t === 'hello') return this.hello(conn, c, m);
    if (m.t === 'join') return this.join(conn, c, m);
    const p = this.player(c.pid);
    if (!p) return;
    p.seen = now;
    try { this.command(conn, p, m); } catch (e) { console.error('Bad message ignored', e); }
    this.changed();
  }

  attach(conn, c, p) {
    c.pid = p.id;
    c.lastSent = '';
    c.blobs = new Set();
    p.here = true;
    p.seen = this.env.now();
    this.pickHost();
    this.changed();
  }

  hello(conn, c, m) {
    const p = typeof m.token === 'string' && this.S.players.find((x) => x.token === m.token);
    if (p) return this.attach(conn, c, p);
    conn.send(JSON.stringify({
      t: 'who', code: this.S.code, taken: this.S.players.map((x) => x.avatar),
      names: this.S.players.map((x) => x.name), full: this.S.players.length >= MAX_PLAYERS,
    }));
  }

  join(conn, c, m) {
    const token = typeof m.token === 'string' ? m.token.slice(0, 64) : '';
    if (token.length < 8) return;
    const known = this.S.players.find((x) => x.token === token);
    if (this.player(c.pid) && known?.id !== c.pid) return; // one phone, one player
    const name = this.freeName(cleanName(m.name) || 'Elf', known?.id);
    const avatar = this.freeAvatar(m.avatar, known?.id);
    if (known) { known.name = name; known.avatar = avatar; return this.attach(conn, c, known); }
    if (this.S.players.length >= MAX_PLAYERS) {
      const gone = this.S.players.find((p) => !this.present(p) && !this.S.round?.ids.includes(p.id));
      if (!gone) return conn.send(JSON.stringify({ t: 'oops', why: 'full' }));
      this.remove(gone.id);
    }
    const p = { id: 'p' + ++this.S.seq, token, name, avatar, score: 0, here: true, seen: this.env.now(), wish: null };
    this.S.players.push(p);
    this.attach(conn, c, p);
  }

  freeName(name, me) {
    const used = (n) => this.S.players.some((p) => p.id !== me && p.name.toLowerCase() === n.toLowerCase());
    if (!used(name)) return name;
    for (let i = 2; ; i++) { const n = `${name.slice(0, 11)} ${i}`; if (!used(n)) return n; }
  }

  freeAvatar(want, me) {
    const used = new Set(this.S.players.filter((p) => p.id !== me).map((p) => p.avatar));
    if (AVATARS.includes(want) && !used.has(want)) return want;
    return AVATARS.find((a) => !used.has(a)) || AVATARS[0];
  }

  remove(id) {
    if (!this.player(id)) return;
    this.S.players = this.S.players.filter((p) => p.id !== id);
    delete this.S.ready[id];
    for (const [conn, c] of this.conns) if (c.pid === id) { c.pid = null; conn.send('{"t":"removed"}'); }
    this.pickHost();
    this.nudgeGame();
  }

  pickHost() {
    const h = this.player(this.S.hostId);
    if (h && (h.here || this.env.now() - h.seen < NEW_HOST_AFTER)) return;
    const next = this.S.players.find((p) => p.here);
    if (next) this.S.hostId = next.id;
    else if (!h) this.S.hostId = this.S.players[0]?.id ?? null;
  }

  // ---------- what people can do ----------
  command(conn, p, m) {
    const S = this.S;
    const host = p.id === S.hostId;
    switch (m.t) {
      case 'me':
        p.name = this.freeName(cleanName(m.name) || p.name, p.id);
        p.avatar = this.freeAvatar(m.avatar, p.id);
        return;
      case 'leave': return this.remove(p.id);
      case 'wish': p.wish = gameById(m.game) && p.wish !== m.game ? m.game : null; return;
      case 'ready': if (S.phase === 'ready') { S.ready[p.id] = true; this.maybeStart(); } return;
      case 'act': return this.act(p, m.a, m.k);
      case 'pick': {
        const g = gameById(m.game);
        if (!host || !g || !(S.phase === 'lobby' || S.phase === 'results' || S.phase === 'ready')) return;
        S.gameId = g.id;
        S.opts = g.opts ? { [g.opts.key]: g.opts.values[0][0] } : {};
        S.ready = {}; S.results = null; S.phase = 'ready'; S.round = null; S.deadline = null;
        return;
      }
      case 'opt': {
        const o = host && S.phase === 'ready' && gameById(S.gameId).opts;
        if (o && o.values.some(([v]) => v === m.value)) S.opts = { [o.key]: m.value };
        return;
      }
      case 'start': if (host && S.phase === 'ready') this.start(); return;
      case 'again': if (host && S.phase === 'results') { S.phase = 'ready'; S.ready = {}; S.results = null; } return;
      case 'lobby': if (host) this.toLobby(); return;
      case 'kick': if (host && m.id !== p.id) this.remove(m.id); return;
      case 'give': if (host && this.player(m.id)?.here) S.hostId = m.id; return;
      case 'reset': if (host && S.phase === 'lobby') for (const x of S.players) x.score = 0; return;
    }
  }

  toLobby() {
    Object.assign(this.S, { phase: 'lobby', gameId: null, round: null, deadline: null, results: null, ready: {} });
    for (const p of this.S.players) p.wish = null;
  }

  // ---------- running a game ----------
  maybeStart() {
    const here = this.presentPlayers();
    if (here.length && here.every((p) => this.S.ready[p.id])) this.start();
  }

  start() {
    const S = this.S;
    const g = gameById(S.gameId);
    const ids = this.presentPlayers().map((p) => p.id).slice(0, g.max);
    if (ids.length < g.min) return;
    S.round = { ids, s: {}, blobs: {} };
    for (const c of this.conns.values()) c.blobs = new Set();
    S.ready = {};
    if (g.count) { S.phase = 'count'; S.deadline = this.env.now() + COUNTDOWN; } else this.begin();
  }

  begin() {
    // Someone may have left the party during the countdown.
    const R = this.S.round;
    R.ids = R.ids.filter((id) => this.player(id));
    if (R.ids.length < gameById(this.S.gameId).min) {
      Object.assign(this.S, { phase: 'ready', round: null, deadline: null, ready: {} });
      return;
    }
    this.S.phase = 'playing';
    this.S.deadline = null;
    this.games[this.S.gameId].start(this.ctx());
  }

  ctx() {
    const S = this.S, env = this.env, R = S.round;
    const rand = () => env.random();
    const g = {
      s: R.s, ids: R.ids, opts: S.opts, now: env.now(),
      rand,
      int: (a, b) => a + Math.floor(rand() * (b - a + 1)), // both ends included
      pick: (arr) => arr[Math.floor(rand() * arr.length)],
      shuffle: (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; },
      // Draw n items without repeats, and avoid ones this party has already had.
      fresh: (key, arr, n, idOf = (x) => x) => {
        S.used ??= {}; let used = new Set(S.used[key] || []);
        let pool = arr.filter((x) => !used.has(idOf(x)));
        if (pool.length < n) { used = new Set(); pool = arr; }
        const out = g.shuffle(pool).slice(0, n);
        S.used[key] = [...used, ...out.map(idOf)];
        return out;
      },
      here: () => R.ids.filter((id) => this.present(this.player(id))),
      exists: (id) => !!this.player(id), // false once they have left the party for good
      isHere: (id) => this.present(this.player(id)),
      name: (id) => this.player(id)?.name || 'Someone',
      allIn: (map, ids = R.ids) => { const h = ids.filter((id) => this.present(this.player(id))); return h.length > 0 && h.every((id) => map[id] !== undefined); },
      until: (ms) => { S.deadline = ms == null ? null : env.now() + ms; },
      blob: (key, value) => { R.blobs[key] = value; },
      clearBlobs: () => { R.blobs = {}; for (const c of this.conns.values()) c.blobs = new Set(); },
      end: (r) => this.finish(r),
    };
    return g;
  }

  /** Which turn it is, for games that go turn by turn. A tap meant for an earlier turn is dropped. */
  turn() { return (this.S.phase === 'playing' && this.games[this.S.gameId].turn?.(this.S.round.s)) || ''; }

  act(p, a, k) {
    const S = this.S;
    if (k !== undefined && k !== this.turn()) return;
    if (S.phase !== 'playing' || !S.round.ids.includes(p.id) || a === null || typeof a !== 'object') return;
    this.games[S.gameId].act(this.ctx(), p.id, a);
  }

  // A bug in one game must not take the whole party down with it.
  safely(fn) {
    try { return fn(); } catch (e) {
      console.error(`${this.S.gameId} stopped`, e);
      this.toLobby();
      return undefined;
    }
  }

  // Someone left or went quiet: let the game check whether it was waiting on them.
  nudgeGame() {
    if (this.S.phase === 'ready') this.maybeStart();
    if (this.S.phase === 'playing') this.safely(() => this.games[this.S.gameId].left?.(this.ctx()));
  }

  /** scores: { pid: number } (more is better), detail: { pid: 'text' }, note: 'text',
      title + star: a headline and the player it is about, when "X wins" isn't the story */
  finish({ scores, detail = {}, note = '', title = '', star = null }) {
    const S = this.S;
    const rows = S.round.ids.filter((id) => this.player(id)).map((id) => ({ id, score: scores[id] ?? 0, detail: detail[id] ?? '' }));
    rows.sort((a, b) => b.score - a.score);
    rows.forEach((r, i) => {
      r.rank = i && rows[i - 1].score === r.score ? rows[i - 1].rank : i + 1;
      r.points = r.score > 0 || r.rank > 1 ? (POINTS[r.rank - 1] ?? JUST_PLAYED) : JUST_PLAYED;
      if (r.score <= 0) r.points = JUST_PLAYED;
      this.player(r.id).score += r.points;
    });
    S.results = { gameId: S.gameId, rows, note, title, star: this.player(star) ? star : null };
    S.phase = 'results';
    S.deadline = null;
    S.round = null;
    S.played += 1;
  }

  // ---------- time ----------
  tick() {
    const S = this.S, now = this.env.now();
    for (const [conn, c] of this.conns) {
      if (now - c.lastMsg > DEAD_SOCKET) { this.conns.delete(conn); this.markGone(c.pid); try { conn.close(); } catch { /* gone */ } }
    }
    const host = S.hostId;
    this.pickHost();
    let news = host !== S.hostId;
    for (const p of [...S.players]) {
      const away = !this.present(p);
      if (away === !!p.away) continue;
      p.away = away; news = true;
      if (away) this.nudgeGame();
    }
    if (S.phase === 'lobby') {
      const keep = S.players.filter((p) => p.here || now - p.seen < DROP_AFTER);
      if (keep.length !== S.players.length) { S.players = keep; this.pickHost(); news = true; }
    }
    let guard = 0;
    while (S.deadline !== null && S.deadline <= now && guard++ < 20) {
      S.deadline = null; news = true;
      this.safely(() => {
        if (S.phase === 'count') this.begin();
        else if (S.phase === 'playing') this.games[S.gameId].timeout(this.ctx());
      });
    }
    this.changed(news);
  }

  arm() {
    if (this.wakeTimer !== null) this.env.clearTimer(this.wakeTimer);
    this.wakeTimer = null;
    // With nobody connected the party sleeps; it catches up when someone returns.
    if (!this.conns.size) return;
    const idle = 5_000;
    const wait = this.S.deadline === null ? idle : Math.min(idle, Math.max(0, this.S.deadline - this.env.now()));
    this.wakeTimer = this.env.setTimer(() => { this.wakeTimer = null; this.tick(); }, wait);
  }

  changed(save = true) {
    this.dirty ||= save;
    this.arm();
    if (this.flushTimer !== null) return;
    const wait = Math.max(0, FLUSH_EVERY - (this.env.now() - this.lastFlush));
    this.flushTimer = this.env.setTimer(() => { this.flushTimer = null; this.flush(); }, wait);
  }

  /** Stop every timer. The party is over. */
  destroy() {
    for (const h of [this.flushTimer, this.wakeTimer]) if (h !== null) this.env.clearTimer(h);
    this.flushTimer = this.wakeTimer = null;
  }

  // ---------- what each phone sees ----------
  viewFor(pid) {
    const S = this.S;
    const v = {
      t: 'state', code: S.code, phase: S.phase, hostId: S.hostId, me: pid, gameId: S.gameId, opts: S.opts,
      deadline: S.deadline, played: S.played, ready: Object.keys(S.ready), results: S.results,
      players: S.players.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, score: p.score, here: this.present(p), wish: p.wish })),
      inRound: S.round?.ids || [], turn: this.turn(), v: null,
    };
    if (S.phase === 'playing') v.v = this.games[S.gameId].view(this.ctx(), S.round.ids.includes(pid) ? pid : null);
    return v;
  }

  flush() {
    this.lastFlush = this.env.now();
    for (const [conn, c] of this.conns) {
      if (!c.pid) continue;
      const blobs = this.S.round?.blobs || {};
      for (const k of Object.keys(blobs)) {
        if (!c.blobs.has(k)) { c.blobs.add(k); conn.send(JSON.stringify({ t: 'blob', k, v: blobs[k] })); }
      }
      const body = JSON.stringify(this.safely(() => this.viewFor(c.pid)) || this.viewFor(c.pid));
      if (body === c.lastSent) continue;
      c.lastSent = body;
      conn.send(`{"now":${this.env.now()},"m":${body}}`);
    }
    // With the last phone gone the host may shut us down any moment, so save right away.
    if (this.dirty) { this.dirty = false; this.env.save?.(this.S, !this.conns.size); }
  }
}
