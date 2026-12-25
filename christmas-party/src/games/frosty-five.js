import { FIVE } from './data/words.js';

const GAME_MS = 240_000;
const CAP_MS = 75_000;
const END_MS = 5_000;
const MAX_TRIES = 6;

export function colourGuess(guess, target) {
  const res = ['x', 'x', 'x', 'x', 'x'];
  const counts = {};
  for (let i = 0; i < 5; i++) {
    if (guess[i] === target[i]) res[i] = 'g';
    else counts[target[i]] = (counts[target[i]] || 0) + 1;
  }
  for (let i = 0; i < 5; i++) {
    if (res[i] === 'g') continue;
    const ch = guess[i];
    if (counts[ch] > 0) {
      res[i] = 'y';
      counts[ch] -= 1;
    }
  }
  return res.join('');
}

function scoreFor(s, id) {
  const rows = s.rows[id] || [];
  if (s.done[id] === 'won') {
    const secs = Math.max(0, Math.round((s.solvedAt[id] - s.startedAt) / 10) / 100);
    return Math.max(1, 10000 - rows.length * 1000 - secs);
  }
  let best = 0;
  for (const row of rows) {
    let greens = 0;
    for (let i = 0; i < 5; i++) if (row.r[i] === 'g') greens += 1;
    if (greens > best) best = greens;
  }
  return Math.min(4, best);
}

export default {
  start(g) {
    const raw = g.fresh('five', FIVE, 1)[0] || FIVE[0] || 'BELLS';
    const word = String(raw).trim().toUpperCase().slice(0, 5);
    g.s.word = word;
    g.s.step = 'play';
    g.s.startedAt = g.now;
    g.s.deadlineAt = g.now + GAME_MS;
    g.s.capped = false;
    g.s.firstSolver = null;
    g.s.rows = Object.fromEntries(g.ids.map((id) => [id, []]));
    g.s.done = {};
    g.s.solvedAt = {};
    g.s.solveOrder = [];
    g.until(GAME_MS);
  },

  toEnd(g) {
    g.s.step = 'end';
    g.until(END_MS);
  },

  act(g, id, a) {
    const s = g.s;
    if (s.step !== 'play' || s.done[id]) return;
    if (typeof a.guess !== 'string') return;
    const guess = a.guess.toUpperCase();
    if (!/^[A-Z]{5}$/.test(guess)) return;
    const rows = s.rows[id];
    if (!rows || rows.length >= MAX_TRIES || rows.some((r) => r.w === guess)) return;

    const r = colourGuess(guess, s.word);
    rows.push({ w: guess, r });
    if (r === 'ggggg') {
      s.done[id] = 'won';
      s.solvedAt[id] = g.now;
      s.solveOrder.push(id);
      if (!s.capped) {
        s.capped = true;
        s.firstSolver = id;
        if (s.deadlineAt - g.now > CAP_MS) {
          s.deadlineAt = g.now + CAP_MS;
          g.until(CAP_MS);
        }
      }
    } else if (rows.length >= MAX_TRIES) {
      s.done[id] = 'lost';
    }
    this.left(g);
  },

  left(g) {
    const s = g.s;
    if (s.step === 'play' && g.here().length > 0 && g.allIn(s.done)) {
      this.toEnd(g);
    }
  },

  timeout(g) {
    const s = g.s;
    if (s.step === 'play') return this.toEnd(g);
    const scores = {};
    const detail = {};
    for (const id of g.ids) {
      scores[id] = scoreFor(s, id);
      if (s.done[id] === 'won') detail[id] = `Got it in ${s.rows[id].length}, ${((s.solvedAt[id] - s.startedAt) / 1000).toFixed(2)}s`;
      else detail[id] = s.done[id] === 'lost' ? 'Ran out of tries' : "Time's up";
    }
    g.end({ scores, detail, note: `The word was ${s.word}` });
  },

  view(g, id) {
    const s = g.s;
    const finished = !!(id && s.done[id]);
    const showWord = s.step === 'end' || finished;
    const progress = g.ids.map((pid) => ({
      id: pid,
      r: (s.rows[pid] || []).map((x) => x.r),
      done: s.done[pid] || null,
      rank: s.solveOrder.indexOf(pid) + 1,
    }));
    return {
      step: s.step,
      total: s.capped ? CAP_MS : GAME_MS,
      capped: s.capped,
      firstSolver: s.firstSolver,
      mine: id ? (s.rows[id] || []) : [],
      done: id ? (s.done[id] || null) : null,
      rank: id ? s.solveOrder.indexOf(id) + 1 : 0,
      progress,
      ...(showWord ? { word: s.word } : {}),
    };
  },
};
