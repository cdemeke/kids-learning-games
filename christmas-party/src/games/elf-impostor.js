import { IMPOSTOR } from './data/words.js';

const PEEK_MS = 20_000;
const CLUE_MS = 25_000;
const NEXT_UNLOCK_MS = 8_000;
const VOTE_MS = 40_000;
const SUSPENSE_MS = 1_500;
const STEAL_MS = 12_000;
const REVEAL_MS = 6_000;

export default {
  turn: (s) => `${s.r}-${s.step}${s.step === 'clues' ? s.ti : ''}`,
  start(g) {
    const rounds = Math.max(1, Math.min(3, Number(g.opts.rounds) || 2));
    const picked = g.fresh('impostor-topic', IMPOSTOR, rounds, (x) => x[0]);
    const topics = [];
    for (let i = 0; i < rounds; i++) topics.push(picked[i] || IMPOSTOR[i % IMPOSTOR.length]);
    g.s.rounds = rounds;
    g.s.r = -1;
    g.s.topics = topics;
    g.s.lastImpostor = null;
    g.s.score = Object.fromEntries(g.ids.map((id) => [id, 0]));
    g.s.caughtCount = Object.fromEntries(g.ids.map((id) => [id, 0]));
    g.s.escapeCount = Object.fromEntries(g.ids.map((id) => [id, 0]));
    this.nextRound(g);
  },

  nextRound(g) {
    const s = g.s;
    s.r += 1;
    const [topic, words] = s.topics[s.r];
    const word = g.pick(words);
    const others = g.shuffle(words.filter((w) => w !== word)).slice(0, 5);
    const choices = g.shuffle([word, ...others]);

    const pool = g.here().length > 0 ? g.here() : g.ids;
    const candidates = pool.length > 1 ? pool.filter((id) => id !== s.lastImpostor) : pool;
    const impostor = g.pick(candidates);
    s.lastImpostor = impostor;

    s.topic = topic;
    s.word = word;
    s.choices = choices;
    s.impostor = impostor;
    s.step = 'peek';
    s.gotIt = {};
    s.turns = [];
    s.laps = 1;
    s.ti = -1;
    s.turnAt = 0;
    s.votes = {};
    s.accused = null;
    s.stealPick = null;
    s.stole = false;
    s.gained = {};
    g.until(PEEK_MS);
  },

  toClues(g) {
    const s = g.s;
    const active = g.here().length > 0 ? g.here() : g.ids;
    const order = g.shuffle(active);
    s.laps = active.length <= 3 ? 2 : 1;
    s.turns = s.laps === 2 ? [...order, ...order] : order;
    s.ti = -1;
    this.advanceClue(g);
  },

  advanceClue(g) {
    const s = g.s;
    s.ti += 1;
    while (s.ti < s.turns.length && !g.isHere(s.turns[s.ti])) s.ti += 1;
    if (s.ti >= s.turns.length) return this.toVote(g);
    s.step = 'clues';
    s.turnAt = g.now;
    g.until(CLUE_MS);
  },

  toVote(g) {
    const s = g.s;
    s.step = 'vote';
    s.votes = {};
    g.until(VOTE_MS);
  },

  toSuspense(g) {
    const s = g.s;
    const counts = {};
    for (const target of Object.values(s.votes)) counts[target] = (counts[target] || 0) + 1;
    let max = 0;
    let top = [];
    for (const [pid, n] of Object.entries(counts)) {
      if (n > max) { max = n; top = [pid]; }
      else if (n === max) top.push(pid);
    }
    s.accused = max > 0 && top.length === 1 ? top[0] : null;
    s.step = 'suspense';
    g.until(SUSPENSE_MS);
  },

  afterSuspense(g) {
    const s = g.s;
    if (s.accused === s.impostor && g.isHere(s.impostor)) {
      s.step = 'steal';
      g.until(STEAL_MS);
      return;
    }
    this.toReveal(g);
  },

  toReveal(g) {
    const s = g.s;
    s.step = 'reveal';
    const gained = {};
    const caught = s.accused === s.impostor;
    if (!g.exists(s.impostor)) {
      // The impostor left the party: show who it was and score nothing.
    } else if (caught) {
      for (const [pid, target] of Object.entries(s.votes)) {
        if (target === s.impostor) {
          gained[pid] = (gained[pid] || 0) + 2;
          s.caughtCount[pid] = (s.caughtCount[pid] || 0) + 1;
        }
      }
      if (s.stole) gained[s.impostor] = (gained[s.impostor] || 0) + 2;
    } else if (g.isHere(s.impostor)) {
      gained[s.impostor] = (gained[s.impostor] || 0) + 3;
      s.escapeCount[s.impostor] = (s.escapeCount[s.impostor] || 0) + 1;
    }
    for (const [pid, pts] of Object.entries(gained)) s.score[pid] = (s.score[pid] || 0) + pts;
    s.gained = gained;
    g.until(REVEAL_MS);
  },

  act(g, id, a) {
    const s = g.s;
    if (s.step === 'peek') {
      if (a.ready) {
        s.gotIt[id] = true;
        this.left(g);
      }
      return;
    }
    if (s.step === 'clues') {
      if (a.next) {
        const cur = s.turns[s.ti];
        if (id === cur || g.now - s.turnAt >= NEXT_UNLOCK_MS) this.advanceClue(g);
      }
      return;
    }
    if (s.step === 'vote') {
      if (typeof a.vote !== 'string' || a.vote === id || !g.ids.includes(a.vote)) return;
      s.votes[id] = a.vote;
      this.left(g);
      return;
    }
    if (s.step === 'steal') {
      if (id !== s.impostor || typeof a.steal !== 'string' || !s.choices.includes(a.steal)) return;
      s.stealPick = a.steal;
      s.stole = a.steal === s.word;
      this.toReveal(g);
    }
  },

  left(g) {
    const s = g.s;
    if (s.step !== 'reveal' && !g.exists(s.impostor)) return this.toReveal(g);
    if (s.step === 'peek') {
      if (g.here().length > 0 && g.allIn(s.gotIt)) this.toClues(g);
      return;
    }
    if (s.step === 'clues') {
      if (s.ti < s.turns.length && !g.isHere(s.turns[s.ti])) this.advanceClue(g);
      return;
    }
    if (s.step === 'vote') {
      if (g.here().length > 0 && g.allIn(s.votes)) this.toSuspense(g);
      return;
    }
    if (s.step === 'steal') {
      if (!g.isHere(s.impostor)) this.toReveal(g);
    }
  },

  timeout(g) {
    const s = g.s;
    if (s.step === 'peek') return this.toClues(g);
    if (s.step === 'clues') return this.advanceClue(g);
    if (s.step === 'vote') return this.toSuspense(g);
    if (s.step === 'suspense') return this.afterSuspense(g);
    if (s.step === 'steal') return this.toReveal(g);
    if (s.r + 1 < s.rounds) return this.nextRound(g);
    const detail = {};
    for (const id of g.ids) {
      const pts = s.score[id] || 0;
      detail[id] = pts === 1 ? '1 point' : `${pts} points`;
    }
    const caught = s.rounds === 1 && s.accused === s.impostor && g.exists(s.impostor);
    g.end({ scores: s.score, detail, ...(caught && { title: s.stole ? `${g.name(s.impostor)} stole the word!` : `You all caught ${g.name(s.impostor)}!`, star: s.impostor }) });
  },

  view(g, id) {
    const s = g.s;
    const base = { r: s.r, rounds: s.rounds, step: s.step, topic: s.topic, score: s.score };
    const card = id === null ? {} : id === s.impostor ? { impostor: true } : { word: s.word };

    if (s.step === 'peek') {
      return { ...base, ...card, gotIt: Object.keys(s.gotIt), ready: !!(id && s.gotIt[id]), total: PEEK_MS };
    }
    if (s.step === 'clues') {
      return {
        ...base,
        ...card,
        turns: s.turns,
        ti: s.ti,
        speaker: s.turns[s.ti],
        laps: s.laps,
        unlockAt: s.turnAt + NEXT_UNLOCK_MS,
        total: CLUE_MS,
      };
    }
    if (s.step === 'vote') {
      return {
        ...base,
        ...card,
        voted: Object.keys(s.votes),
        mine: id && s.votes[id] ? s.votes[id] : null,
        total: VOTE_MS,
      };
    }
    if (s.step === 'suspense') {
      return { ...base, total: SUSPENSE_MS };
    }
    if (s.step === 'steal') {
      return {
        ...base,
        who: s.impostor,
        accused: s.accused,
        total: STEAL_MS,
        ...(id === s.impostor ? { isImpostor: true, choices: s.choices } : id !== null ? { word: s.word } : {}),
      };
    }
    return {
      ...base,
      who: s.impostor,
      word: s.word,
      accused: s.accused,
      caught: s.accused === s.impostor,
      stealPick: s.stealPick,
      stole: s.stole,
      votes: s.votes,
      gained: s.gained,
      total: REVEAL_MS,
    };
  },
};
