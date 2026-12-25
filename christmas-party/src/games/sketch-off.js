import { SKETCH } from './data/words.js';

const ROUNDS = 2;
const DRAW_MS = 60_000;
const VOTE_MS = 30_000;
const REVEAL_MS = 7_000;
const EMPTY_MS = 4_000;

const MAX_BYTES = 14_000;
const MAX_STROKES = 200;
const MAX_PTS_PER_STROKE = 200;
const MAX_TOTAL_PTS = 2_200;
const MAX_COLOUR = 9;

function cleanStrokes(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  let totalPts = 0;
  for (let i = 0; i < raw.length && out.length < MAX_STROKES && totalPts < MAX_TOTAL_PTS; i++) {
    const st = raw[i];
    if (!st || typeof st !== 'object' || Array.isArray(st)) continue;
    if (!Array.isArray(st.p) || st.p.length < 2) continue;
    const c = Number.isFinite(st.c) ? Math.max(0, Math.min(MAX_COLOUR, Math.round(st.c))) : 0;
    const w = Number.isFinite(st.w) ? Math.max(4, Math.min(60, Math.round(st.w))) : 18;
    const p = [];
    const maxLen = Math.min(st.p.length - (st.p.length % 2), MAX_PTS_PER_STROKE * 2);
    for (let j = 0; j < maxLen && totalPts < MAX_TOTAL_PTS; j += 2) {
      const x = st.p[j], y = st.p[j + 1];
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      p.push(Math.max(0, Math.min(1000, Math.round(x))), Math.max(0, Math.min(1000, Math.round(y))));
      totalPts += 1;
    }
    if (p.length >= 2) out.push({ c, w, p });
  }
  while (out.length > 0 && JSON.stringify(out).length > MAX_BYTES) out.pop();
  return out;
}

export default {
  turn: (s) => `${s.r}`,
  start(g) {
    const picked = g.fresh('sketch', SKETCH, ROUNDS);
    const prompts = [];
    for (let i = 0; i < ROUNDS; i++) prompts.push(picked[i] || SKETCH[i % SKETCH.length] || 'A happy snowman');
    g.s.prompts = prompts;
    g.s.r = -1;
    g.s.votesTotal = Object.fromEntries(g.ids.map((id) => [id, 0]));
    g.s.tookPart = {};
    this.nextRound(g);
  },

  nextRound(g) {
    const s = g.s;
    s.r += 1;
    g.clearBlobs();
    s.step = 'draw';
    s.drawings = {};
    s.done = {};
    s.gallery = [];
    s.votes = {};
    s.reveal = [];
    s.empty = false;
    g.until(DRAW_MS);
  },

  eligibleVoters(g) {
    const s = g.s;
    return g.here().filter((id) => s.gallery.some((e) => e.pid !== id));
  },

  toVote(g) {
    const s = g.s;
    const nonBlank = g.ids.filter((id) => g.exists(id) && Array.isArray(s.drawings[id]) && s.drawings[id].length > 0);
    const order = g.shuffle(nonBlank);
    s.gallery = order.map((pid, i) => {
      const key = `d_${s.r}_${i}`;
      g.blob(key, s.drawings[pid]);
      s.tookPart[pid] = true;
      return { key, pid };
    });
    s.drawings = {};
    s.votes = {};
    if (s.gallery.length === 0) {
      s.empty = true;
      s.step = 'reveal';
      s.reveal = [];
      g.until(EMPTY_MS);
      return;
    }
    if (this.eligibleVoters(g).length === 0) {
      return this.toReveal(g);
    }
    s.step = 'vote';
    g.until(VOTE_MS);
  },

  toReveal(g) {
    const s = g.s;
    const counts = {};
    for (const key of Object.values(s.votes)) counts[key] = (counts[key] || 0) + 1;
    for (const e of s.gallery) {
      const n = counts[e.key] || 0;
      if (n > 0) s.votesTotal[e.pid] = (s.votesTotal[e.pid] || 0) + n;
    }
    s.reveal = s.gallery
      .map((e) => ({ key: e.key, pid: e.pid, votes: counts[e.key] || 0 }))
      .sort((a, b) => b.votes - a.votes);
    s.step = 'reveal';
    g.until(REVEAL_MS);
  },

  act(g, id, a) {
    const s = g.s;
    if (s.step === 'draw') {
      if (s.done[id]) return;
      if (a.strokes !== undefined) {
        const clean = cleanStrokes(a.strokes);
        if (clean.length > 0) s.drawings[id] = clean;
        else delete s.drawings[id];
      }
      if (a.done === true) {
        s.done[id] = true;
        this.left(g);
      }
      return;
    }
    if (s.step === 'vote') {
      if (typeof a.vote !== 'string') return;
      const entry = s.gallery.find((e) => e.key === a.vote);
      if (!entry || entry.pid === id) return;
      s.votes[id] = entry.key;
      s.tookPart[id] = true;
      this.left(g);
    }
  },

  left(g) {
    const s = g.s;
    if (s.step === 'draw') {
      if (g.here().length > 0 && g.allIn(s.done)) this.toVote(g);
      return;
    }
    if (s.step === 'vote') {
      const ev = this.eligibleVoters(g);
      if (g.here().length > 0 && (ev.length === 0 || ev.every((id) => s.votes[id] !== undefined))) {
        this.toReveal(g);
      }
    }
  },

  timeout(g) {
    const s = g.s;
    if (s.step === 'draw') return this.toVote(g);
    if (s.step === 'vote') return this.toReveal(g);
    if (s.r + 1 < ROUNDS) return this.nextRound(g);
    const scores = {};
    const detail = {};
    for (const id of g.ids) {
      const v = s.votesTotal[id] || 0;
      scores[id] = v + (s.tookPart[id] ? 1 : 0);
      detail[id] = v === 1 ? '1 vote' : `${v} votes`;
    }
    g.end({ scores, detail });
  },

  view(g, id) {
    const s = g.s;
    const base = { r: s.r, rounds: ROUNDS, step: s.step, prompt: s.prompts[s.r], score: s.votesTotal };
    if (s.step === 'draw') {
      return { ...base, total: DRAW_MS, done: Object.keys(s.done), imDone: !!(id && s.done[id]), saved: (id && s.drawings[id]) || [] };
    }
    if (s.step === 'vote') {
      return {
        ...base,
        total: VOTE_MS,
        entries: s.gallery.map((e) => ({ key: e.key, mine: e.pid === id })),
        mine: id && s.votes[id] ? s.votes[id] : null,
        voted: Object.keys(s.votes),
      };
    }
    return {
      ...base,
      total: s.empty ? EMPTY_MS : REVEAL_MS,
      empty: s.empty,
      reveal: s.reveal,
      votes: s.votes,
    };
  },
};
