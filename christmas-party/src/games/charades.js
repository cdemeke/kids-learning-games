import { CHARADES } from './data/words.js';

const READY_MS = 15_000;
const PLAY_LONG_MS = 45_000;
const PLAY_SHORT_MS = 35_000;
const SUMMARY_MS = 5_000;
const SKIP_COOLDOWN_MS = 2_000;
const GOT_DEBOUNCE_MS = 700;

export default {
  start(g) {
    const deckKey = CHARADES[g.opts.deck] ? g.opts.deck : 'family';
    const deck = CHARADES[deckKey];
    const order = g.shuffle(g.ids);
    const n = order.length;
    const perTurn = Math.ceil(n / 6);
    const numTurns = Math.ceil(n / perTurn);
    const turns = Array.from({ length: numTurns }, () => []);
    order.forEach((pid, i) => turns[i % numTurns].push(pid));

    g.s.deckKey = deckKey;
    g.s.turns = turns;
    g.s.playMs = turns.length >= 5 ? PLAY_SHORT_MS : PLAY_LONG_MS;
    g.s.words = g.fresh('charades-' + deckKey, deck, 1);
    g.s.wi = 0;
    g.s.wordAt = 0;
    g.s.lastSkipAt = null;
    g.s.ti = -1;
    g.s.step = 'ready';
    g.s.got = [];
    g.s.score = Object.fromEntries(g.ids.map((id) => [id, 0]));
    this.nextTurn(g);
  },

  advanceWord(g) {
    const s = g.s;
    s.wi += 1;
    if (s.wi >= s.words.length) {
      const deck = CHARADES[s.deckKey] || CHARADES.family;
      s.words.push(...g.fresh('charades-' + s.deckKey, deck, 1));
    }
    s.wordAt = g.now;
  },

  nextTurn(g) {
    const s = g.s;
    s.ti += 1;
    while (s.ti < s.turns.length && !s.turns[s.ti].some((id) => g.isHere(id))) s.ti += 1;
    if (s.ti >= s.turns.length) {
      const detail = {};
      for (const id of g.ids) {
        const n = s.score[id] || 0;
        detail[id] = n === 1 ? '1 word' : `${n} words`;
      }
      g.end({ scores: s.score, detail });
      return;
    }
    s.step = 'ready';
    s.got = [];
    s.lastSkipAt = null;
    g.until(READY_MS);
  },

  startPlay(g) {
    const s = g.s;
    if (!s.turns[s.ti].some((id) => g.isHere(id))) return this.nextTurn(g);
    s.step = 'play';
    s.got = [];
    s.lastSkipAt = null;
    if (s.wordAt > 0) this.advanceWord(g);
    else s.wordAt = g.now;
    g.until(s.playMs);
  },

  endTurn(g) {
    const s = g.s;
    for (const gid of s.turns[s.ti]) s.score[gid] = (s.score[gid] || 0) + s.got.length;
    s.step = 'summary';
    g.until(SUMMARY_MS);
  },

  act(g, id, a) {
    const s = g.s;
    if (s.ti < 0 || s.ti >= s.turns.length) return;
    const guessers = s.turns[s.ti];
    if (guessers.includes(id)) return;
    if (s.step === 'ready') {
      if (a.start) this.startPlay(g);
      return;
    }
    if (s.step === 'play') {
      if (a.got === s.wi) {
        if (g.now - s.wordAt < GOT_DEBOUNCE_MS) return;
        s.got.push(s.words[s.wi]);
        this.advanceWord(g);
        return;
      }
      if (a.skip === s.wi) {
        if (s.lastSkipAt !== null && g.now - s.lastSkipAt < SKIP_COOLDOWN_MS) return;
        s.lastSkipAt = g.now;
        this.advanceWord(g);
      }
    }
  },

  left(g) {
    const s = g.s;
    if ((s.step === 'ready' || s.step === 'play') && s.ti >= 0 && s.ti < s.turns.length) {
      if (s.turns[s.ti].some((id) => g.isHere(id))) return;
      if (s.step === 'play' && s.got.length) this.endTurn(g); else this.nextTurn(g);
    }
  },

  timeout(g) {
    const s = g.s;
    if (s.step === 'ready') return this.startPlay(g);
    if (s.step === 'play') return this.endTurn(g);
    this.nextTurn(g);
  },

  view(g, id) {
    const s = g.s;
    const guessers = s.turns[s.ti] || [];
    const isGuesser = id !== null && guessers.includes(id);
    const isActor = id !== null && !isGuesser;
    const total = s.step === 'ready' ? READY_MS : s.step === 'play' ? s.playMs : SUMMARY_MS;
    const base = {
      ti: s.ti,
      totalTurns: s.turns.length,
      step: s.step,
      guessers,
      isGuesser,
      count: s.got.length,
      score: s.score,
      total,
    };
    if (s.step === 'play' && isActor) {
      return {
        ...base,
        word: s.words[s.wi],
        wi: s.wi,
        skipUntil: s.lastSkipAt !== null ? s.lastSkipAt + SKIP_COOLDOWN_MS : 0,
        gotUntil: s.wordAt + GOT_DEBOUNCE_MS,
      };
    }
    if (s.step === 'summary') {
      return { ...base, got: s.got };
    }
    return base;
  },
};
