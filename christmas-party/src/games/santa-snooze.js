// Santa Snooze: hold to tiptoe toward the cookies, freeze when Santa wakes.
const TRACK = 100;
const LIMIT = 90_000;
const FINISH_WINDOW = 6_000;
const OVER_PAUSE = 2_400;
const GRACE = 450;
const SPEED = TRACK / 22; // ~22 s of holding for a full crossing
const CATCH_PENALTY = 26; // lose about a quarter of the crossing
const SYNC_TICK = 220;

const SLEEP_MIN = 2_500;
const SLEEP_MAX = 6_000;
const STIR_MIN = 900;
const STIR_MAX = 1_500;
const AWAKE_MIN = 1_800;
const AWAKE_MAX = 3_000;
const FALSE_ALARM_CHANCE = 0.22;

function advance(g) {
  const s = g.s;
  if (s.over) return;
  const now = g.now;
  const dt = Math.max(0, now - s.lastAt);
  s.lastAt = now;
  // The party slept (wifi blip, server restart). Nobody sneaks while Santa can't be watching.
  if (dt > 2_000) { for (const id of g.ids) s.hold[id] = false; return; }

  // Anyone who disconnected stops moving.
  for (const id of g.ids) {
    if (!g.isHere(id)) s.hold[id] = false;
  }

  // While Santa is awake, anyone still moving past the 450 ms grace gets caught.
  if (s.santa === 'awake' && now >= s.wakeAt + GRACE) {
    for (const id of g.ids) {
      if (s.hold[id] && !s.caught[id] && !s.done.includes(id)) {
        catchPlayer(s, id, now);
      }
    }
    return;
  }

  // Integrate tiptoe progress only while Santa is asleep or stirring.
  if (s.santa !== 'awake' && dt > 0) {
    let lead = 0;
    for (const id of g.ids) if (s.pos[id] > lead) lead = s.pos[id];

    const sec = dt / 1000;
    for (const id of g.ids) {
      if (!s.hold[id] || s.caught[id] || s.done.includes(id) || !g.isHere(id)) continue;
      // Small catch-up boost for players far behind.
      const gap = Math.max(0, lead - s.pos[id]);
      const help = 1 + Math.min(0.18, Math.max(0, (gap - 20) / 140));
      s.pos[id] += sec * SPEED * help;
      if (s.pos[id] >= TRACK) {
        s.pos[id] = TRACK;
        s.hold[id] = false;
        s.done.push(id);
        s.times[id] = Math.round((now - s.t0) / 10) * 10; // what the results show, so equal times share a place
        if (s.done.length === 1) {
          s.endsAt = Math.min(s.endsAt, now + FINISH_WINDOW);
        }
      }
    }
  }
}

function catchPlayer(s, id, now) {
  s.caught[id] = true;
  s.caughtAt[id] = now;
  s.caughtCount[id] = (s.caughtCount[id] || 0) + 1;
  const loss = Math.max(CATCH_PENALTY, s.pos[id] * 0.26);
  s.pos[id] = Math.max(0, s.pos[id] - loss);
}

function checkAllDone(g) {
  const s = g.s;
  if (s.over) return true;
  const here = g.here();
  if (s.done.length > 0 && here.every((id) => s.done.includes(id))) {
    s.over = true;
    g.until(OVER_PAUSE);
    return true;
  }
  return false;
}

function scheduleNext(g) {
  const s = g.s;
  if (s.over) return;
  const now = g.now;
  let nextAt = Math.min(s.endsAt, s.santaAt);

  if (s.santa === 'awake') {
    const graceAt = s.wakeAt + GRACE;
    if (graceAt > now) {
      for (const id of g.ids) {
        if (s.hold[id] && !s.caught[id] && !s.done.includes(id)) {
          nextAt = Math.min(nextAt, graceAt);
          break;
        }
      }
    }
  } else {
    let lead = 0;
    for (const id of g.ids) if (s.pos[id] > lead) lead = s.pos[id];
    let anyoneMoving = false;
    for (const id of g.ids) {
      if (!s.hold[id] || s.caught[id] || s.done.includes(id) || !g.isHere(id)) continue;
      anyoneMoving = true;
      const gap = Math.max(0, lead - s.pos[id]);
      const help = 1 + Math.min(0.18, Math.max(0, (gap - 20) / 140));
      const msToFinish = Math.ceil(((TRACK - s.pos[id]) / (SPEED * help)) * 1000);
      nextAt = Math.min(nextAt, now + Math.max(1, msToFinish));
    }
    if (anyoneMoving) {
      nextAt = Math.min(nextAt, now + SYNC_TICK);
    }
  }

  g.until(Math.max(0, nextAt - now));
}

function stepSanta(g) {
  const s = g.s;
  const now = g.now;
  if (s.santa === 'asleep') {
    s.santa = 'stirring';
    s.santaAt = now + g.int(STIR_MIN, STIR_MAX);
  } else if (s.santa === 'stirring') {
    const falseAlarm = !s.lastFalseAlarm && g.rand() < FALSE_ALARM_CHANCE;
    if (falseAlarm) {
      s.lastFalseAlarm = true;
      s.santa = 'asleep';
      s.santaAt = now + g.int(SLEEP_MIN, SLEEP_MAX);
    } else {
      s.lastFalseAlarm = false;
      s.santa = 'awake';
      s.wakeAt = now;
      s.santaAt = now + g.int(AWAKE_MIN, AWAKE_MAX);
    }
  } else {
    // Going back to sleep: everyone caught can move again.
    s.santa = 'asleep';
    s.wakeAt = null;
    for (const id of g.ids) s.caught[id] = false;
    s.santaAt = now + g.int(SLEEP_MIN, SLEEP_MAX);
  }
}

const placeOf = (s, id) => (s.done.includes(id) ? 1 + s.done.filter((x) => s.times[x] < s.times[id]).length : 0);

export default {
  start(g) {
    const s = g.s;
    s.t0 = g.now;
    s.lastAt = g.now;
    s.endsAt = g.now + LIMIT;
    s.over = false;
    s.santa = 'asleep';
    s.wakeAt = null;
    s.lastFalseAlarm = false;
    s.santaAt = g.now + g.int(SLEEP_MIN, SLEEP_MAX);
    s.pos = Object.fromEntries(g.ids.map((id) => [id, 0]));
    s.hold = Object.fromEntries(g.ids.map((id) => [id, false]));
    s.caught = Object.fromEntries(g.ids.map((id) => [id, false]));
    s.caughtAt = Object.fromEntries(g.ids.map((id) => [id, 0]));
    s.caughtCount = Object.fromEntries(g.ids.map((id) => [id, 0]));
    s.done = [];
    s.times = {};
    scheduleNext(g);
  },

  act(g, id, a) {
    const s = g.s;
    if (s.over || typeof a.hold !== 'boolean') return;
    advance(g);
    if (checkAllDone(g)) return;
    if (s.done.includes(id)) return scheduleNext(g);

    if (a.hold) {
      s.hold[id] = true;
      if (s.santa === 'awake' && g.now >= s.wakeAt + GRACE && !s.caught[id]) {
        catchPlayer(s, id, g.now);
      }
    } else {
      s.hold[id] = false;
    }
    scheduleNext(g);
  },

  // Lost connection: let go of the button for them.
  drop(g, id) { if (!g.s.over && g.s.hold[id]) this.act(g, id, { hold: false }); },

  left(g) {
    const s = g.s;
    if (s.over) return;
    advance(g);
    if (checkAllDone(g)) return;
    scheduleNext(g);
  },

  timeout(g) {
    const s = g.s;
    if (s.over) {
      const scores = {};
      const detail = {};
      for (const id of g.ids) {
        const idx = s.done.indexOf(id);
        scores[id] = idx >= 0 ? 1001 - placeOf(s, id) : Math.round(s.pos[id]);
        detail[id] = idx >= 0
          ? `Cookies in ${(s.times[id] / 1000).toFixed(2)}s`
          : `${Math.round(s.pos[id])}% of the way`;
      }
      g.end({ scores, detail });
      return;
    }

    advance(g);
    if (checkAllDone(g)) return;

    if (g.now >= s.endsAt) {
      s.over = true;
      g.until(OVER_PAUSE);
      return;
    }

    if (g.now >= s.santaAt) {
      stepSanta(g);
    }

    scheduleNext(g);
  },

  view(g, id) {
    const s = g.s;
    const pos = {};
    const moving = [];
    const caught = [];
    for (const pid of g.ids) {
      pos[pid] = Math.round(s.pos[pid] * 10) / 10;
      if (s.caught[pid]) caught.push(pid);
      else if (s.hold[pid] && s.santa !== 'awake' && !s.done.includes(pid) && g.isHere(pid)) moving.push(pid);
    }
    return {
      santa: s.santa,
      pos,
      moving,
      caught,
      caughtAt: id ? (s.caughtAt[id] || 0) : 0,
      done: s.done,
      place: id ? placeOf(s, id) : 0,
      over: s.over,
      finishing: s.done.length > 0 && !s.over,
      endsAt: s.endsAt,
    };
  },
};
