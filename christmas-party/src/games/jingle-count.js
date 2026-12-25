// Jingle Count: five rounds. Peek at the bells for 4 s, then guess how many there were.
const ROUNDS = 5;
const PEEK_MS = 4_000;
const GUESS_MS = 12_000;
const REVEAL_MS = 5_000;

const BELL_RANGES = [
  [4, 6],
  [7, 10],
  [9, 14],
  [13, 20],
  [18, 30],
];

const EXTRA_RANGES = [
  [3, 5],
  [4, 7],
  [6, 9],
  [7, 10],
  [8, 12],
];

const DISTRACTORS = ['ornament', 'snowflake', 'pinecone', 'holly', 'star', 'candycane', 'mitten', 'orange'];

function gridFor(total) {
  if (total <= 12) return { cols: 3, rows: 4 };
  if (total <= 20) return { cols: 4, rows: 5 };
  if (total <= 30) return { cols: 5, rows: 6 };
  if (total <= 36) return { cols: 6, rows: 6 };
  return { cols: 6, rows: 7 };
}

function buildBoard(g, roundIdx) {
  const [bMin, bMax] = BELL_RANGES[roundIdx];
  const [eMin, eMax] = EXTRA_RANGES[roundIdx];
  const count = g.int(bMin, bMax);
  const extras = Math.min(42 - count, g.int(eMin, eMax));
  const total = count + extras;

  const { cols, rows } = gridFor(total);
  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) cells.push({ r, c });
  }
  const chosen = g.shuffle(cells).slice(0, total);
  const kinds = g.shuffle([
    ...Array(count).fill('bell'),
    ...Array.from({ length: extras }, () => g.pick(DISTRACTORS)),
  ]);

  const padX = 0.07;
  const padY = 0.08;
  const cellW = (1 - padX * 2) / cols;
  const cellH = (1 - padY * 2) / rows;

  const items = chosen.map((cell, i) => {
    // Keep jitter small enough that items on the grid never overlap.
    const jx = (g.rand() * 2 - 1) * cellW * 0.13;
    const jy = (g.rand() * 2 - 1) * cellH * 0.13;
    return {
      kind: kinds[i],
      x: Math.round((padX + (cell.c + 0.5) * cellW + jx) * 1000) / 1000,
      y: Math.round((padY + (cell.r + 0.5) * cellH + jy) * 1000) / 1000,
      r: g.int(-24, 24),
    };
  });

  return { count, items, cols, rows };
}

function scoreGuess(guess, real) {
  if (guess === real) return 100;
  const pctErr = (Math.abs(guess - real) / real) * 100;
  return Math.max(10, Math.min(99, Math.round(100 - pctErr)));
}

function startRound(g) {
  const s = g.s;
  const { count, items, cols, rows } = buildBoard(g, s.round);
  s.step = 'peek';
  s.count = count;
  s.items = items;
  s.cols = cols;
  s.rows = rows;
  s.guesses = {};
  s.roundPts = {};
  g.until(PEEK_MS);
}

function toReveal(g) {
  const s = g.s;
  s.step = 'reveal';
  s.roundPts = {};
  for (const id of g.ids) {
    const val = s.guesses[id];
    if (val === undefined) {
      s.roundPts[id] = 0;
      continue;
    }
    const pts = scoreGuess(val, s.count);
    s.roundPts[id] = pts;
    s.score[id] += pts;
    s.totalOff[id] += Math.abs(val - s.count);
    s.guessedCount[id] += 1;
  }
  g.until(REVEAL_MS);
}

export default {
  turn: (s) => `${s.round}`,
  start(g) {
    const s = g.s;
    s.round = 0;
    s.score = Object.fromEntries(g.ids.map((id) => [id, 0]));
    s.totalOff = Object.fromEntries(g.ids.map((id) => [id, 0]));
    s.guessedCount = Object.fromEntries(g.ids.map((id) => [id, 0]));
    startRound(g);
  },

  act(g, id, a) {
    const s = g.s;
    if (s.step !== 'guess' || s.guesses[id] !== undefined) return;
    if (typeof a.guess !== 'number' || !Number.isFinite(a.guess)) return;
    const val = Math.max(0, Math.min(60, Math.round(a.guess)));
    s.guesses[id] = val;
    this.left(g);
  },

  left(g) {
    const s = g.s;
    if (s.step === 'guess' && g.allIn(s.guesses)) {
      toReveal(g);
    }
  },

  timeout(g) {
    const s = g.s;
    if (s.step === 'peek') {
      s.step = 'guess';
      g.until(GUESS_MS);
      return;
    }
    if (s.step === 'guess') {
      toReveal(g);
      return;
    }
    if (s.round + 1 < ROUNDS) {
      s.round += 1;
      startRound(g);
      return;
    }
    const detail = {};
    for (const id of g.ids) {
      detail[id] = s.guessedCount[id] === 0
        ? 'No guesses'
        : `${s.score[id]} points, off by ${s.totalOff[id]}`;
    }
    g.end({ scores: s.score, detail });
  },

  view(g, id) {
    const s = g.s;
    const peek = s.step === 'peek';
    const reveal = s.step === 'reveal';
    return {
      round: s.round,
      rounds: ROUNDS,
      step: s.step,
      total: peek ? PEEK_MS : s.step === 'guess' ? GUESS_MS : REVEAL_MS,
      in: Object.keys(s.guesses),
      mine: id ? (s.guesses[id] ?? null) : null,
      score: s.score,
      ...(peek && { items: s.items, cols: s.cols, rows: s.rows }),
      ...(reveal && { count: s.count, guesses: s.guesses, roundPts: s.roundPts }),
    };
  },
};
