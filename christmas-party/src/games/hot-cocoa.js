// Hot Cocoa: five rounds. Pass the steaming mug before the hidden fuse runs out.
const ROUNDS = 5;
const FUSE_MIN = 7_000;
const FUSE_MAX = 16_000;
const MIN_HOLD = 500;
const SPLAT_MS = 3_500;
const PULSE_MS = 350; // steady server pulse so room.deadline never leaks the fuse

function pickNonHolders(g, exclude) {
  const here = g.here();
  return (here.length ? here : g.ids).filter((id) => !exclude.includes(id));
}

function startRound(g, starterId) {
  const s = g.s;
  const here = g.here();
  const pool = here.length ? here : g.ids;
  const wantMugs = g.ids.length >= 7 && pool.length >= 3 ? 2 : 1;

  const first = starterId && pool.includes(starterId) ? starterId : g.pick(pool);
  const mugs = [{
    holder: first,
    from: null,
    since: g.now,
    fuseAt: g.now + g.int(FUSE_MIN, FUSE_MAX),
  }];

  if (wantMugs === 2) {
    const others = pool.filter((id) => id !== first);
    if (others.length) {
      mugs.push({
        holder: g.pick(others),
        from: null,
        since: g.now,
        fuseAt: g.now + g.int(FUSE_MIN, FUSE_MAX),
      });
    }
  }

  s.step = 'pass';
  s.mugs = mugs;
  s.splashed = null;
  s.lastPass = null;
  g.until(PULSE_MS);
}

function spillMug(g, mug) {
  const s = g.s;
  const victim = mug.holder;
  s.spills[victim] = (s.spills[victim] || 0) + 1;
  s.splashed = victim;
  s.step = 'splat';
  g.until(SPLAT_MS);
}

export default {
  start(g) {
    const s = g.s;
    s.round = 0;
    s.spills = Object.fromEntries(g.ids.map((id) => [id, 0]));
    s.passes = 0;
    s.throws = Object.fromEntries(g.ids.map((id) => [id, 0]));
    startRound(g, null);
  },

  act(g, id, a) {
    const s = g.s;
    if (s.step !== 'pass' || typeof a.to !== 'string') return;
    if (s.mugs.some((m) => g.now >= m.fuseAt)) return; // too late, it is already spilling
    const mug = s.mugs.find((m) => m.holder === id);
    if (!mug) return;
    if (g.now - mug.since < MIN_HOLD) return;

    const to = a.to;
    if (to === id || !g.ids.includes(to) || !g.isHere(to)) return;
    if (s.mugs.some((m) => m.holder === to)) return;

    // Can't throw straight back to who threw it to you unless no other valid recipient is here.
    const here = g.here();
    const otherTargets = here.filter((pid) => pid !== id && pid !== mug.from && !s.mugs.some((m) => m.holder === pid));
    if (to === mug.from && otherTargets.length > 0) return;

    mug.from = id;
    mug.holder = to;
    mug.since = g.now;
    s.passes += 1;
    s.throws[id] += 1;
    s.lastPass = { from: id, to, at: g.now };
  },

  left(g) {
    const s = g.s;
    if (s.step !== 'pass') return;
    const here = g.here();
    if (!here.length) return;

    // If too few players remain for two mugs, drop extras cleanly.
    while (s.mugs.length > 1 && s.mugs.length >= here.length) {
      s.mugs.pop();
    }

    for (const mug of s.mugs) {
      if (!g.isHere(mug.holder)) {
        const busy = s.mugs.map((m) => m.holder);
        let choices = pickNonHolders(g, [...busy, mug.from].filter(Boolean));
        if (!choices.length) choices = pickNonHolders(g, busy);
        if (choices.length) {
          mug.from = null;
          mug.holder = g.pick(choices);
          mug.since = g.now;
        }
      }
    }
  },

  timeout(g) {
    const s = g.s;
    if (s.step === 'pass') {
      // Check if any mug's hidden fuse expired.
      let spilled = null;
      for (const m of s.mugs) {
        if (g.now >= m.fuseAt && (!spilled || m.fuseAt < spilled.fuseAt)) spilled = m;
      }
      if (spilled) return spillMug(g, spilled);
      // Keep pulsing at fixed cadence so S.deadline never reveals fuseAt.
      g.until(PULSE_MS);
      return;
    }

    // Splat reveal ended -> next round or finish.
    if (s.round + 1 < ROUNDS) {
      s.round += 1;
      startRound(g, s.splashed);
      return;
    }

    const scores = {};
    const detail = {};
    for (const id of g.ids) {
      const n = s.spills[id] || 0;
      const t = s.throws[id];
      // Fewest spills first; throws break the tie, so a big room still gets a winner.
      // Someone who wandered off can't win by missing the fun.
      scores[id] = g.isHere(id) ? Math.max(0, ROUNDS - n) * 1000 + Math.min(999, t) : 0;
      detail[id] = `${n} ${n === 1 ? 'spill' : 'spills'}, ${t} ${t === 1 ? 'pass' : 'passes'}`;
    }
    g.end({ scores, detail });
  },

  view(g, id) {
    const s = g.s;
    const myMug = id ? s.mugs.find((m) => m.holder === id) : null;
    const here = g.here();
    let blockedFrom = null;
    if (myMug && myMug.from) {
      const others = here.filter((pid) => pid !== id && pid !== myMug.from && !s.mugs.some((m) => m.holder === pid));
      if (others.length > 0) blockedFrom = myMug.from;
    }
    return {
      round: s.round,
      rounds: ROUNDS,
      step: s.step,
      holders: s.mugs.map((m) => m.holder),
      spills: s.spills,
      splashed: s.splashed,
      passes: s.passes,
      mine: myMug ? { since: myMug.since, readyAt: myMug.since + MIN_HOLD, blockedFrom } : null,
      lastPass: s.lastPass,
    };
  },
};
