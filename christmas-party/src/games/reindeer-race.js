// Tap left, right, left, right. Phones send how many good steps they took since last time.
const TRACK = 100;
const LIMIT = 60_000;
const MAX_RATE = 13; // steps a second; nobody's thumbs are faster than this
const STEP = 0.45;

const placeOf = (s, id) => 1 + s.done.filter((x) => s.times[x] < s.times[id]).length;

export default {
  start(g) {
    const s = g.s;
    s.pos = Object.fromEntries(g.ids.map((id) => [id, 0]));
    s.t0 = g.now; s.budget = {}; s.done = []; s.ends = g.now + LIMIT; s.over = false;
    s.carrots = Object.fromEntries(g.ids.map((id) => [id, [22 + g.int(0, 8), 48 + g.int(0, 8), 74 + g.int(0, 8)]]));
    g.until(LIMIT);
  },
  act(g, id, a) {
    const s = g.s;
    if (s.over || s.done.includes(id)) return;
    const lead = Math.max(...Object.values(s.pos));
    if (a.eat) {
      if (s.carrots[id][0] <= s.pos[id]) { s.carrots[id].shift(); s.pos[id] += 7; }
    } else {
      const b = s.budget[id] ?? { at: s.t0, n: 6 };
      b.n = Math.min(12, b.n + ((g.now - b.at) / 1000) * MAX_RATE); b.at = g.now;
      const n = Math.max(0, Math.min(Number.isFinite(a.n) ? Math.floor(a.n) : 0, Math.floor(b.n)));
      b.n -= n; s.budget[id] = b;
      // The further behind you are, the longer your legs: small kids stay in the race.
      const help = 1 + Math.min(0.9, (lead - s.pos[id]) / 40);
      s.pos[id] += n * STEP * help;
    }
    if (s.pos[id] >= TRACK) {
      s.pos[id] = TRACK;
      s.done.push(id);
      s.times = { ...s.times, [id]: Math.round((g.now - s.t0) / 10) * 10 };
      if (s.done.length === 1) { s.ends = Math.min(s.ends, g.now + 8000); g.until(s.ends - g.now); }
      this.left(g);
    }
  },
  left(g) {
    const s = g.s;
    if (!s.over && s.done.length && g.here().every((id) => s.done.includes(id))) this.stop(g);
  },
  stop(g) { g.s.over = true; g.until(2600); },
  timeout(g) {
    const s = g.s;
    if (!s.over) return this.stop(g);
    const scores = {}, detail = {};
    for (const id of g.ids) {
      const i = s.done.indexOf(id);
      scores[id] = i >= 0 ? 1001 - placeOf(s, id) : Math.round(s.pos[id]);
      detail[id] = i >= 0 ? `Home in ${(s.times[id] / 1000).toFixed(2)}s` : `${Math.round(s.pos[id])}% of the way`;
    }
    g.end({ scores, detail });
  },
  view(g, id) {
    const s = g.s;
    return { pos: Object.fromEntries(Object.entries(s.pos).map(([k, v]) => [k, Math.round(v * 10) / 10])), done: s.done, places: Object.fromEntries(s.done.map((x) => [x, placeOf(s, x)])), over: s.over,
      carrot: id && !s.done.includes(id) && s.carrots[id][0] <= s.pos[id] ? s.carrots[id].length : 0 };
  },
};
