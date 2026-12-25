import { WHO_SAID } from './data/words.js';

const WRITE_MS = 60_000;
const GUESS_MS = 18_000;
const REVEAL_MS = 4_500;
const EMPTY_MS = 3_500;
const MAX_LEN = 60;

const cleanText = (v) => (typeof v === 'string' ? v.replace(/[\p{C}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, MAX_LEN) : '');

export default {
  turn: (s) => `${s.qi}-${s.step === 'write' ? 'w' : s.ei}`,
  start(g) {
    const numQ = g.ids.length <= 5 ? 2 : 1;
    const picked = g.fresh('who-said', WHO_SAID, numQ);
    const qs = [];
    for (let i = 0; i < numQ; i++) qs.push(picked[i] || WHO_SAID[i % WHO_SAID.length]);
    g.s.qs = qs;
    g.s.qi = -1;
    g.s.score = Object.fromEntries(g.ids.map((id) => [id, 0]));
    g.s.right = Object.fromEntries(g.ids.map((id) => [id, 0]));
    g.s.fooled = Object.fromEntries(g.ids.map((id) => [id, 0]));
    this.nextQuestion(g);
  },

  nextQuestion(g) {
    const s = g.s;
    s.qi += 1;
    if (s.qi >= s.qs.length) {
      const detail = {};
      for (const id of g.ids) {
        const r = s.right[id] || 0;
        const f = s.fooled[id] || 0;
        detail[id] = `${r} right, fooled ${f}`;
      }
      g.end({ scores: s.score, detail });
      return;
    }
    s.step = 'write';
    s.answers = {};
    s.drafts = {};
    s.submitted = {};
    s.entries = [];
    s.ei = -1;
    s.picks = {};
    s.authorFakeAt = 0;
    s.rightIds = [];
    s.lastGained = {};
    g.until(WRITE_MS);
  },

  eligibleGuessers(g) {
    const entry = g.s.entries[g.s.ei];
    if (!entry) return [];
    return g.here().filter((id) => id !== entry.pid);
  },

  finishWrite(g) {
    const s = g.s;
    // Only what someone chose to send. A half-typed joke stays private.
    const raw = g.ids
      .filter((id) => g.exists(id) && s.answers[id] && s.answers[id].length > 0)
      .map((pid) => ({ pid, text: s.answers[pid] }));
    s.entries = g.shuffle(raw);
    if (s.entries.length < 2) {
      s.step = 'empty';
      g.until(EMPTY_MS);
      return;
    }
    s.ei = -1;
    this.nextEntry(g);
  },

  nextEntry(g) {
    const s = g.s;
    do s.ei += 1; while (s.ei < s.entries.length && !g.exists(s.entries[s.ei].pid));
    if (s.ei >= s.entries.length) return this.nextQuestion(g);
    s.step = 'guess';
    s.picks = {};
    s.rightIds = [];
    s.lastGained = {};
    s.authorFakeAt = g.now + g.int(1200, 3800);
    if (g.here().length > 0 && this.eligibleGuessers(g).length === 0) {
      return this.revealEntry(g);
    }
    g.until(GUESS_MS);
  },

  revealEntry(g) {
    const s = g.s;
    const entry = s.entries[s.ei];
    s.step = 'reveal';
    const gained = {};
    const rightIds = [];
    for (const [pid, pick] of Object.entries(s.picks)) {
      if (pid === entry.pid) continue;
      if (pick === entry.pid) {
        gained[pid] = (gained[pid] || 0) + 1;
        s.right[pid] = (s.right[pid] || 0) + 1;
        rightIds.push(pid);
      } else {
        gained[entry.pid] = (gained[entry.pid] || 0) + 1;
        s.fooled[entry.pid] = (s.fooled[entry.pid] || 0) + 1;
      }
    }
    for (const [pid, pts] of Object.entries(gained)) s.score[pid] = (s.score[pid] || 0) + pts;
    s.rightIds = rightIds;
    s.lastGained = gained;
    g.until(REVEAL_MS);
  },

  act(g, id, a) {
    const s = g.s;
    if (s.step === 'write') {
      if (typeof a.draft === 'string') {
        const t = cleanText(a.draft);
        if (t) s.drafts[id] = t;
        else delete s.drafts[id];
      }
      if (typeof a.text === 'string') {
        const t = cleanText(a.text);
        if (!t) return;
        s.answers[id] = t;
        s.drafts[id] = t;
        s.submitted[id] = true;
        this.left(g);
      }
      return;
    }
    if (s.step === 'guess') {
      const entry = s.entries[s.ei];
      if (!entry || id === entry.pid) return;
      if (typeof a.pick !== 'string' || a.pick === id || !g.ids.includes(a.pick)) return;
      s.picks[id] = a.pick;
      this.left(g);
    }
  },

  left(g) {
    const s = g.s;
    if (s.step === 'write') {
      if (g.here().length > 0 && g.allIn(s.submitted)) this.finishWrite(g);
      return;
    }
    if (s.step === 'guess') {
      if (!g.exists(s.entries[s.ei].pid)) return this.nextEntry(g);
      const eg = this.eligibleGuessers(g);
      if (g.here().length > 0 && (eg.length === 0 || eg.every((id) => s.picks[id] !== undefined))) {
        this.revealEntry(g);
      }
    }
  },

  timeout(g) {
    const s = g.s;
    if (s.step === 'write') return this.finishWrite(g);
    if (s.step === 'empty') return this.nextQuestion(g);
    if (s.step === 'guess') return this.revealEntry(g);
    this.nextEntry(g);
  },

  view(g, id) {
    const s = g.s;
    const base = { qi: s.qi, nq: s.qs.length, step: s.step, q: s.qs[s.qi] };
    if (s.step === 'write') {
      return {
        ...base,
        total: WRITE_MS,
        in: Object.keys(s.submitted),
        submitted: !!(id && s.submitted[id]),
        myAnswer: (id && (s.submitted[id] ? s.answers[id] : s.drafts[id])) || '',
      };
    }
    if (s.step === 'empty') {
      return { ...base, total: EMPTY_MS };
    }
    const entry = s.entries[s.ei];
    if (s.step === 'guess') {
      const hereCount = g.here().length;
      const realVotes = Object.keys(s.picks).filter((pid) => g.isHere(pid)).length;
      const fakeAuthor = g.isHere(entry.pid) && g.now >= s.authorFakeAt ? 1 : 0;
      return {
        ...base,
        ei: s.ei,
        ne: s.entries.length,
        text: entry.text,
        isMine: id === entry.pid,
        mine: id && s.picks[id] ? s.picks[id] : null,
        votedCount: Math.min(hereCount, realVotes + fakeAuthor),
        totalVoters: hereCount,
        total: GUESS_MS,
      };
    }
    return {
      ...base,
      ei: s.ei,
      ne: s.entries.length,
      text: entry.text,
      author: entry.pid,
      picks: s.picks,
      rightIds: s.rightIds,
      gained: s.lastGained,
      score: s.score,
      total: REVEAL_MS,
    };
  },
};
