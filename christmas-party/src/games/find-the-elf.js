// Find the Elf: seven rounds of spotting one hidden item in a crowded pile.
const ROUNDS = 7;
const FIND_MS = 15_000;
const REVEAL_MS = 2_500;
const FREEZE_MS = 1_500;
const ITEM_COUNTS = [24, 28, 32, 36, 40, 43, 46];

const LABELS = {
  carrot: 'carrot',
  candycane: 'candy cane',
  bell: 'bell',
  star: 'gold star',
  orange: 'orange',
  mitten: 'mitten',
  pinecone: 'pinecone',
  holly: 'holly',
  tree: 'little tree',
  gingerbread: 'gingerbread',
  snowflake: 'snowflake',
  lightbulb: 'lightbulb',
  stocking: 'stocking',
  cookies: 'cookies',
  ornament: 'ornament',
  snowball: 'snowball',
  coal: 'lump of coal',
  'gift-red': 'red gift',
  'gift-green': 'green gift',
  trophy: 'trophy',
  crown: 'crown',
  cocoa: 'hot cocoa',
  'elf-tiny': 'tiny elf',
};

const POOL = Object.keys(LABELS).filter((k) => k !== 'elf-tiny');

function gridFor(n) {
  if (n <= 24) return { cols: 4, rows: 6 };
  if (n <= 30) return { cols: 5, rows: 6 };
  if (n <= 35) return { cols: 5, rows: 7 };
  if (n <= 42) return { cols: 6, rows: 7 };
  return { cols: 6, rows: 8 };
}

function buildPile(g, count, targetKind) {
  const { cols, rows } = gridFor(count);
  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) cells.push({ r, c });
  }
  const chosen = g.shuffle(cells).slice(0, count);
  const decoys = POOL.filter((k) => k !== targetKind);

  const cellW = 0.84 / cols;
  const cellH = 0.84 / rows;

  const targetSlot = g.int(0, count - 1);
  const items = [];
  for (let i = 0; i < count; i++) {
    const { r, c } = chosen[i];
    const isTarget = i === targetSlot;
    const jx = (g.rand() * 2 - 1) * cellW * 0.15;
    const jy = (g.rand() * 2 - 1) * cellH * 0.15;
    const x = Math.max(0.08, Math.min(0.92, 0.08 + (c + 0.5) * cellW + jx));
    const y = Math.max(0.08, Math.min(0.92, 0.08 + (r + 0.5) * cellH + jy));
    const rot = g.int(-32, 32);
    const scale = isTarget ? 1.0 : Math.round((0.92 + g.rand() * 0.18) * 100) / 100;
    items.push({
      kind: isTarget ? targetKind : g.pick(decoys),
      x: Math.round(x * 1000) / 1000,
      y: Math.round(y * 1000) / 1000,
      r: rot,
      s: scale,
    });
  }

  // Give the target room, so nothing covers it and a tap on it can't be mistaken.
  const t = items[targetSlot];
  const minDx = cellW;
  const minDy = cellH;
  for (let i = 0; i < items.length; i++) {
    if (i === targetSlot) continue;
    const it = items[i];
    const dx = it.x - t.x;
    const dy = it.y - t.y;
    if (Math.abs(dx) < minDx && Math.abs(dy) < minDy) {
      // Nudge away from the target slightly while staying in bounds.
      const pushX = dx >= 0 ? minDx : -minDx;
      const pushY = dy >= 0 ? minDy : -minDy;
      if (Math.abs(dx) > Math.abs(dy)) {
        it.x = Math.round(Math.max(0.08, Math.min(0.92, t.x + pushX)) * 1000) / 1000;
      } else {
        it.y = Math.round(Math.max(0.08, Math.min(0.92, t.y + pushY)) * 1000) / 1000;
      }
    }
  }

  return { items, targetIdx: targetSlot };
}

function startRound(g) {
  const s = g.s;
  const targetKind = s.targets[s.round];
  const { items, targetIdx } = buildPile(g, ITEM_COUNTS[s.round], targetKind);
  s.step = 'find';
  s.targetKind = targetKind;
  s.items = items;
  s.targetIdx = targetIdx;
  s.found = [];
  s.foundAt = {};
  s.roundPts = {};
  s.frozen = {};
  s.wrongAt = {};
  s.roundAt = g.now;
  g.until(FIND_MS);
}

function toReveal(g) {
  const s = g.s;
  s.step = 'reveal';
  g.until(REVEAL_MS);
}

export default {
  turn: (s) => `${s.round}`,
  start(g) {
    const s = g.s;
    s.round = 0;
    s.targets = [...g.shuffle(POOL).slice(0, ROUNDS - 1), 'elf-tiny'];
    s.score = Object.fromEntries(g.ids.map((id) => [id, 0]));
    s.foundTotal = Object.fromEntries(g.ids.map((id) => [id, 0]));
    startRound(g);
  },

  act(g, id, a) {
    const s = g.s;
    if (s.step !== 'find' || s.found.includes(id)) return;
    if (!Number.isInteger(a.tap) || a.tap < 0 || a.tap >= s.items.length) return;
    if (s.frozen[id] && g.now < s.frozen[id]) return;

    if (a.tap === s.targetIdx) {
      const pts = Math.max(1, 5 - s.found.length);
      s.found.push(id);
      s.foundAt[id] = g.now - s.roundAt;
      s.roundPts[id] = pts;
      s.score[id] += pts;
      s.foundTotal[id] = (s.foundTotal[id] || 0) + 1;
      this.left(g);
    } else {
      s.frozen[id] = g.now + FREEZE_MS;
      s.wrongAt[id] = g.now;
    }
  },

  left(g) {
    const s = g.s;
    if (s.step !== 'find') return;
    const here = g.here();
    if (here.length > 0 && here.every((pid) => s.found.includes(pid))) {
      toReveal(g);
    }
  },

  timeout(g) {
    const s = g.s;
    if (s.step === 'find') {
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
      const n = s.foundTotal[id] || 0;
      detail[id] = `Found ${n} of ${ROUNDS}, ${s.score[id]} points`;
    }
    g.end({ scores: s.score, detail });
  },

  view(g, id) {
    const s = g.s;
    const reveal = s.step === 'reveal';
    return {
      round: s.round,
      rounds: ROUNDS,
      step: s.step,
      total: FIND_MS,
      target: s.targetKind,
      targetName: LABELS[s.targetKind] || s.targetKind,
      items: s.items,
      found: s.found,
      score: s.score,
      minePts: id ? (s.roundPts[id] || 0) : 0,
      frozenUntil: id ? (s.frozen[id] || 0) : 0,
      wrongAt: id ? (s.wrongAt[id] || 0) : 0,
      ...(reveal && {
        targetIdx: s.targetIdx,
        quickest: s.found[0] || null,
        quickestMs: s.found[0] ? s.foundAt[s.found[0]] : null,
        roundPts: s.roundPts,
      }),
    };
  },
};
