// Stocking Stuffer: 40 s of seeded falling treats and coal.
const DURATION = 40_000;
const OVER_PAUSE = 1_800;
const DROP_COUNT = 70;
const CATCH_Y = 0.84;

const POINTS = {
  'gift-red': 1,
  'gift-green': 1,
  candycane: 1,
  orange: 1,
  bell: 2,
  star: 5,
  coal: -3,
};

const BASIC_TREATS = ['gift-red', 'gift-green', 'candycane', 'orange'];

function buildDrops(g) {
  const drops = [];
  // Distribute 70 drops across 0.4 s .. 37.4 s, getting busier toward the end.
  // Using u^0.78 clusters more drops in the second half.
  const times = [];
  for (let i = 0; i < DROP_COUNT; i++) {
    const u = (i + 0.15 + g.rand() * 0.7) / DROP_COUNT;
    const t = Math.round(400 + Math.pow(u, 0.78) * 37_000);
    times.push(t);
  }
  times.sort((a, b) => a - b);

  // Pick 5 or 6 rare gold stars spaced across the game.
  const starSlots = new Set();
  const starCount = g.int(5, 6);
  for (let k = 0; k < starCount; k++) {
    const lo = Math.floor(((k + 0.25) / starCount) * DROP_COUNT);
    const hi = Math.min(DROP_COUNT - 1, Math.floor(((k + 0.85) / starCount) * DROP_COUNT));
    starSlots.add(g.int(lo, hi));
  }

  let lastX = 0.5;
  for (let i = 0; i < DROP_COUNT; i++) {
    const t = times[i];
    const progress = t / DURATION; // 0..1
    let kind;
    let speed;

    if (starSlots.has(i)) {
      kind = 'star';
      speed = 0.45 + g.rand() * 0.08 + progress * 0.05;
    } else {
      const coalChance = progress < 0.18 ? 0.08 : 0.16 + progress * 0.1;
      const bellChance = 0.2;
      const r = g.rand();
      if (r < coalChance) {
        kind = 'coal';
        speed = 0.30 + g.rand() * 0.09 + progress * 0.06;
      } else if (r < coalChance + bellChance) {
        kind = 'bell';
        speed = 0.31 + g.rand() * 0.08 + progress * 0.06;
      } else {
        kind = g.pick(BASIC_TREATS);
        speed = 0.25 + g.rand() * 0.09 + progress * 0.06;
      }
    }

    // Spread horizontal positions so consecutive drops aren't stacked.
    let x = 0.11 + g.rand() * 0.78;
    if (Math.abs(x - lastX) < 0.14) {
      x = lastX < 0.5 ? Math.min(0.89, lastX + 0.22 + g.rand() * 0.2) : Math.max(0.11, lastX - 0.22 - g.rand() * 0.2);
    }
    lastX = x;

    drops.push({
      t,
      x: Math.round(x * 1000) / 1000,
      kind,
      speed: Math.round(speed * 1000) / 1000,
    });
  }
  return drops;
}

function tryCatch(g, id, idx) {
  const s = g.s;
  if (!Number.isInteger(idx) || idx < 0 || idx >= s.drops.length) return;
  const got = s.got[id];
  if (got[idx]) return;

  const d = s.drops[idx];
  const spawnAt = s.t0 + d.t;
  const fallMs = (CATCH_Y / d.speed) * 1000;
  // Plausible catch window: cannot catch before it approaches the stocking or long after it passed.
  const minAt = spawnAt + fallMs * 0.68 - 450;
  const maxAt = spawnAt + fallMs * 1.28 + 1_100;
  if (g.now < minAt || g.now > maxAt) return;

  got[idx] = 1;
  const pts = POINTS[d.kind] ?? 0;
  s.score[id] = Math.max(0, s.score[id] + pts);
  if (pts > 0) s.treats[id] += 1;
  else if (pts < 0) s.coals[id] += 1;
}

export default {
  start(g) {
    const s = g.s;
    s.t0 = g.now;
    s.over = false;
    s.blobKey = 'drops-' + g.now;
    s.drops = buildDrops(g);
    s.score = Object.fromEntries(g.ids.map((id) => [id, 0]));
    s.treats = Object.fromEntries(g.ids.map((id) => [id, 0]));
    s.coals = Object.fromEntries(g.ids.map((id) => [id, 0]));
    s.got = Object.fromEntries(g.ids.map((id) => [id, {}]));
    g.blob(s.blobKey, s.drops);
    g.until(DURATION);
  },

  act(g, id, a) {
    const s = g.s;
    if (s.over) return;
    if (Number.isInteger(a.catch)) {
      tryCatch(g, id, a.catch);
    } else if (Array.isArray(a.catches)) {
      const lim = Math.min(a.catches.length, 8);
      for (let i = 0; i < lim; i++) tryCatch(g, id, a.catches[i]);
    }
  },

  timeout(g) {
    const s = g.s;
    if (!s.over) {
      s.over = true;
      g.until(OVER_PAUSE);
      return;
    }
    const detail = {};
    for (const id of g.ids) {
      const tr = s.treats[id];
      const sc = s.score[id];
      detail[id] = `${sc} ${sc === 1 ? 'point' : 'points'}, ${tr} ${tr === 1 ? 'treat' : 'treats'}`;
    }
    g.end({ scores: s.score, detail });
  },

  view(g, id) {
    const s = g.s;
    return {
      blobKey: s.blobKey,
      t0: s.t0,
      total: DURATION,
      over: s.over,
      score: s.score,
      mine: id ? s.score[id] : 0,
    };
  },
};
