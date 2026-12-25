import { DECKS } from './data/trivia.js';
const ASK = 16_000, SHOW = 5_000, COUNT = 8;

export default {
  turn: (s) => `${s.i}`,
  start(g) {
    const deck = DECKS[g.opts.deck] || DECKS.mix;
    // Each question is [question, right answer, wrong, wrong, wrong, extra fact?]
    g.s.qs = g.fresh('trivia-' + g.opts.deck, deck, COUNT, (q) => q[0]).map((q) => ({ q: q[0], right: q[1], a: g.shuffle(q.slice(1, 5)), fact: q[5] || '' }));
    g.s.i = -1; g.s.score = Object.fromEntries(g.ids.map((id) => [id, 0])); g.s.rights = {};
    this.next(g);
  },
  next(g) {
    g.s.i += 1; g.s.picks = {}; g.s.step = 'ask'; g.s.asked = g.now;
    g.until(ASK);
  },
  act(g, id, a) {
    const s = g.s, q = s.qs[s.i];
    if (s.step !== 'ask' || s.picks[id] !== undefined || !Number.isInteger(a.pick) || !q.a[a.pick]) return;
    s.picks[id] = a.pick;
    if (q.a[a.pick] === q.right) {
      const quick = Math.max(0, 1 - (g.now - s.asked) / ASK);
      (s.gained ??= {})[id] = 100 + Math.round(quick * 50);
    }
    this.left(g);
  },
  left(g) { if (g.s.step === 'ask' && g.allIn(g.s.picks)) this.reveal(g); },
  reveal(g) {
    const s = g.s;
    s.step = 'show';
    for (const [id, n] of Object.entries(s.gained || {})) { s.score[id] += n; s.rights[id] = (s.rights[id] || 0) + 1; }
    s.last = s.gained || {}; s.gained = {};
    g.until(SHOW);
  },
  timeout(g) {
    const s = g.s;
    if (s.step === 'ask') return this.reveal(g);
    if (s.i + 1 < s.qs.length) return this.next(g);
    g.end({ scores: s.score, detail: Object.fromEntries(g.ids.map((id) => [id, `${s.rights[id] || 0} of ${s.qs.length} right, ${s.score[id]} points`])) });
  },
  view(g, id) {
    const s = g.s, q = s.qs[s.i], show = s.step === 'show';
    return { i: s.i, n: s.qs.length, step: s.step, q: q.q, a: q.a, total: ASK, mine: id ? s.picks[id] : undefined, in: Object.keys(s.picks), score: s.score,
      ...(show && { right: q.a.indexOf(q.right), fact: q.fact, picks: s.picks, last: s.last }) };
  },
};
