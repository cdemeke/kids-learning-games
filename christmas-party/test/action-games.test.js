import test from 'node:test';
import assert from 'node:assert/strict';
import { party, startGame } from './helpers.js';

// ---------- 1. SANTA SNOOZE ----------
test('santa-snooze: careful player wins and hold-straight-through player never wins', () => {
  for (const seed of [1, 7, 42, 99, 1234]) {
    const p = party(3, { seed });
    startGame(p, 'santa-snooze');
    const [careful, reckless, sleeper] = p.phones;

    // Careful player stops whenever Santa stirs or wakes; reckless holds straight through!
    reckless.act({ hold: true });
    let carefulHolding = false;

    for (let step = 0; step < 900 && p.room.S.phase === 'playing'; step++) {
      const v = careful.state.v;
      // Secrets must never appear in view
      assert.equal(v.santaAt, undefined);
      assert.equal(v.willWake, undefined);
      assert.equal(v.lastFalseAlarm, undefined);

      const safe = v.santa === 'asleep';
      if (safe && !carefulHolding && !v.done.includes(careful.state.me)) {
        carefulHolding = true;
        careful.act({ hold: true });
      } else if (!safe && carefulHolding) {
        carefulHolding = false;
        careful.act({ hold: false });
      }
      p.run(100);
    }

    p.run(5000);
    assert.equal(p.room.S.phase, 'results', `seed ${seed} reached results`);
    const rows = p.room.S.results.rows;
    assert.equal(rows[0].id, careful.state.me, `seed ${seed}: careful player wins`);
    assert.ok(rows[0].score >= 1000, `seed ${seed}: careful player finished`);
    assert.notEqual(rows[0].id, reckless.state.me, `seed ${seed}: reckless holder must not win`);
    assert.ok(rows.find((r) => r.id === reckless.state.me).score < 100, `seed ${seed}: reckless holder did not cross finish`);
    assert.equal(rows.find((r) => r.id === sleeper.state.me).score, 0);
  }
});

test('santa-snooze: grace window, cheating rejection, and disconnect stops movement', () => {
  const p = party(3, { seed: 3 });
  startGame(p, 'santa-snooze');
  const [p1, p2, p3] = p.phones;

  // Invalid hold values ignored
  p1.act({ hold: 'yes' });
  p1.act({ hold: 1 });
  p.run(1000);
  assert.equal(p1.state.v.pos[p1.state.me], 0);

  // p1 and p2 start holding, then p3 holds and leaves -> p3 must stop immediately
  p1.act({ hold: true });
  p2.act({ hold: true });
  p3.act({ hold: true });
  p.run(1000);
  const p3PosBeforeLeave = p1.state.v.pos[p3.state.me];
  assert.ok(p3PosBeforeLeave > 0);
  p3.send({ t: 'leave' });
  p.run(1000);
  // p3 was removed from players, verify p3 did not keep advancing in s.pos
  assert.ok(Math.abs((p.room.S.round.s.pos[p3.state.me] ?? p3PosBeforeLeave) - p3PosBeforeLeave) < 1);

  // Wait until Santa wakes up
  for (let i = 0; i < 200 && p1.state.v.santa !== 'awake'; i++) p.run(100);
  assert.equal(p1.state.v.santa, 'awake');

  // p1 lets go within 450 ms grace -> NOT caught; p2 keeps holding past 450 ms -> CAUGHT
  p.run(200);
  p1.act({ hold: false });
  p.run(400);
  assert.ok(!p1.state.v.caught.includes(p1.state.me), 'p1 released within 450 ms grace');
  assert.ok(p2.state.v.caught.includes(p2.state.me), 'p2 held past 450 ms and got caught');
});

// ---------- 2. STOCKING STUFFER ----------
test('stocking-stuffer: seeded blob, fair scoring, anti-cheat, coal floor, and replay blob', () => {
  const p = party(2, { seed: 11 });
  startGame(p, 'stocking-stuffer');
  const [p1, p2] = p.phones;

  const v0 = p1.state.v;
  assert.equal(v0.drops, undefined, 'drops must never be in view');
  const drops = p1.blobs[v0.blobKey];
  assert.ok(Array.isArray(drops) && drops.length >= 65 && drops.length <= 75);
  assert.deepEqual(p1.blobs[v0.blobKey], p2.blobs[v0.blobKey], 'everyone gets same drop list');

  // Cheating: trying to catch a future drop early must be rejected
  const lateIdx = drops.length - 1;
  p1.act({ catch: lateIdx });
  p.run(100);
  assert.equal(p1.state.v.mine, 0, 'too-early catch rejected');

  // Catch coal first to verify score never goes below 0
  const firstCoal = drops.findIndex((d) => d.kind === 'coal');
  assert.ok(firstCoal >= 0);

  // Simulate p1 catching every non-coal treat on time, and p2 catching only coal + 1 treat
  const t0 = v0.t0;
  let expectedP1 = 0;
  const ptsMap = { 'gift-red': 1, 'gift-green': 1, candycane: 1, orange: 1, bell: 2, star: 5, coal: -3 };
  const events = drops.map((d, i) => ({
    i,
    d,
    at: Math.round(t0 + d.t + (0.84 / d.speed) * 1000),
  })).sort((a, b) => a.at - b.at);

  for (const ev of events) {
    const dt = ev.at - p.now();
    if (dt > 0) p.run(dt);
    if (p.room.S.phase !== 'playing' || p1.state.v.over) break;
    if (ev.d.kind !== 'coal') {
      p1.act({ catch: ev.i });
      // Duplicate catch of the exact same index must be rejected!
      p1.act({ catch: ev.i });
      expectedP1 += ptsMap[ev.d.kind];
    } else if (ev.i === firstCoal) {
      p2.act({ catch: ev.i });
    }
  }

  // Cheating: catching an old drop long after it passed must be rejected
  p2.act({ catch: 0 });

  p.run(45_000);
  assert.equal(p.room.S.phase, 'results');
  const rows = p.room.S.results.rows;
  assert.equal(rows[0].id, p1.state.me);
  assert.equal(rows[0].score, expectedP1);
  assert.ok(rows[0].score > 40);
  assert.equal(rows.find((r) => r.id === p2.state.me).score, 0, 'coal never drops below 0');

  // Replay ("Play this again") must deliver a fresh blob key!
  p1.send({ t: 'again' });
  p1.send({ t: 'start' });
  p.run(3800);
  assert.equal(p.room.S.phase, 'playing');
  const v2 = p1.state.v;
  assert.notEqual(v2.blobKey, v0.blobKey);
  assert.ok(Array.isArray(p1.blobs[v2.blobKey]), 'replay delivers new blob');
});

// ---------- 3. HOT COCOA ----------
test('hot-cocoa: 5 rounds, 500ms hold, no pass-back, secret fuse, disconnect handoff, and 2 mugs for 7+', () => {
  const p = party(4, { seed: 21 });
  startGame(p, 'hot-cocoa');
  const byId = (id) => p.phones.find((ph) => ph.state.me === id);

  // Fuse must NOT leak in view OR deadline
  const v0 = p.phones[0].state.v;
  assert.equal(v0.fuseAt, undefined);
  assert.equal(v0.intensity, undefined);
  assert.ok(p.phones[0].state.deadline - p.now() <= 600, 'room deadline must not leak hidden 7-16s fuse');

  const h0 = v0.holders[0];
  const target1 = p.phones.find((ph) => ph.state.me !== h0).state.me;
  const target2 = p.phones.find((ph) => ph.state.me !== h0 && ph.state.me !== target1).state.me;

  // Throwing before 500 ms from round start must be rejected (startGame already advanced ~300 ms past countdown)
  byId(h0).act({ to: target1 });
  p.run(100);
  assert.equal(p.phones[0].state.v.holders[0], h0, 'cannot throw before 500 ms at round start');

  // Throwing after 500 ms succeeds
  p.run(300);
  byId(h0).act({ to: target1 });
  p.run(100);
  assert.equal(p.phones[0].state.v.holders[0], target1, 'throw after 500 ms works');

  // Throwing before 500 ms after receiving a pass must also be rejected
  p.run(200);
  byId(target1).act({ to: target2 });
  p.run(100);
  assert.equal(p.phones[0].state.v.holders[0], target1, 'cannot throw before 500 ms after catch');

  // Throwing straight back to h0 with 4 players must be rejected even after 500 ms
  p.run(350);
  byId(target1).act({ to: h0 });
  p.run(100);
  assert.equal(p.phones[0].state.v.holders[0], target1, 'cannot throw straight back with >2 players');

  // Throwing to someone else works
  byId(target1).act({ to: target2 });
  p.run(100);
  assert.equal(p.phones[0].state.v.holders[0], target2);

  // Disconnecting the holder moves the mug along
  byId(target2).send({ t: 'leave' });
  p.run(200);
  assert.notEqual(p.phones[0].state.v.holders[0], target2, 'mug moves when holder leaves');

  // Verify 2-player pass-back exception: if only 2 players remain, throwing straight back IS allowed
  const duo = party(3, { seed: 9 });
  startGame(duo, 'hot-cocoa');
  const duoById = (id) => duo.phones.find((ph) => ph.state.me === id);
  duo.run(600);
  const d0 = duo.phones[0].state.v.holders[0];
  const [d1, d2] = duo.phones.map((ph) => ph.state.me).filter((id) => id !== d0);
  duoById(d2).send({ t: 'leave' });
  duo.run(200);
  duoById(d0).act({ to: d1 });
  duo.run(600);
  assert.equal(duo.phones[0].state.v.holders[0], d1);
  duoById(d1).act({ to: d0 });
  duo.run(100);
  assert.equal(duo.phones[0].state.v.holders[0], d0, 'throwing straight back allowed when only 2 players remain');

  // Keep passing away from p.phones[0] so p.phones[0] avoids spills and wins!
  const hero = p.phones[0].state.me;
  for (let i = 0; i < 600 && p.room.S.phase === 'playing'; i++) {
    if (i % 16 === 0) for (const ph of p.phones) if (ph.state.me !== target2) ph.send({ t: 'ping' });
    const v = p.phones[0].state.v;
    if (v.step === 'pass' && v.holders.includes(hero) && p.now() >= v.mine.readyAt) {
      const other = p.phones.find((ph) => ph.state.me !== hero && ph.state.me !== v.mine.blockedFrom && ph.state.me !== target2);
      if (other) p.phones[0].act({ to: other.state.me });
    }
    p.run(250);
  }

  assert.equal(p.room.S.phase, 'results');
  const heroRow = p.room.S.results.rows.find((r) => r.id === hero);
  assert.equal(Math.floor(heroRow.score / 1000), 5, 'hero avoided all spills');
  assert.match(heroRow.detail, /^0 spills, \d+ pass(es)?$/);
  assert.equal(p.room.S.results.rows[0].id, hero);

  // Verify 7+ players gets 2 mugs
  const big = party(8, { seed: 5 });
  startGame(big, 'hot-cocoa');
  assert.equal(big.phones[0].state.v.holders.length, 2, '7+ players starts with two mugs');
});

// ---------- 4. FIND THE ELF ----------
test('find-the-elf: 7 rounds, elf-tiny finale, no targetIdx before reveal, freeze penalty, order points', () => {
  const p = party(3, { seed: 33 });
  startGame(p, 'find-the-elf');
  const [p1, p2, p3] = p.phones;

  for (let r = 0; r < 7; r++) {
    assert.equal(p1.state.v.round, r);
    assert.equal(p1.state.v.step, 'find');
    assert.equal(p1.state.v.targetIdx, undefined, 'targetIdx must NOT be in view before reveal');

    if (r === 6) {
      assert.equal(p1.state.v.target, 'elf-tiny', 'Round 7 target must be elf-tiny');
    }

    const items = p1.state.v.items;
    const matches = items.map((it, i) => (it.kind === p1.state.v.target ? i : -1)).filter((i) => i >= 0);
    assert.equal(matches.length, 1, `Round ${r + 1} has exactly one target item`);
    const targetIdx = matches[0];
    const wrongIdx = targetIdx === 0 ? 1 : 0;

    if (r === 0) {
      // p2 taps wrong item -> frozen for 1.5s; tapping right item during freeze must be rejected!
      p2.act({ tap: wrongIdx });
      p.run(100);
      assert.ok(p2.state.v.frozenUntil > p.now(), 'p2 is frozen after wrong tap');
      p2.act({ tap: targetIdx });
      p.run(100);
      assert.ok(!p2.state.v.found.includes(p2.state.me), 'tap during freeze rejected');

      // p1 finds first -> 5 pts
      p1.act({ tap: targetIdx });
      p.run(1500); // freeze expires for p2
      p2.act({ tap: targetIdx }); // 2nd -> 4 pts
      p3.act({ tap: targetIdx }); // 3rd -> 3 pts
      p.run(100);
      assert.equal(p1.state.v.step, 'reveal', 'ends early when all found it');
      assert.equal(p1.state.v.targetIdx, targetIdx, 'targetIdx shown on reveal');
      assert.equal(p1.state.v.score[p1.state.me], 5);
      assert.equal(p1.state.v.score[p2.state.me], 4);
      assert.equal(p1.state.v.score[p3.state.me], 3);
    } else {
      // p1 finds first every round, p3 disconnects on round 3 -> round still ends early without waiting!
      if (r === 2) p3.send({ t: 'leave' });
      p1.act({ tap: targetIdx });
      p.run(100);
      p2.act({ tap: targetIdx });
      if (r < 2) p3.act({ tap: targetIdx });
      p.run(100);
      assert.equal(p1.state.v.step, 'reveal');
    }

    // Advance past 2.5 s reveal
    p.run(2600);
  }

  assert.equal(p.room.S.phase, 'results');
  const rows = p.room.S.results.rows;
  assert.equal(rows[0].id, p1.state.me);
  assert.equal(rows[0].score, 35); // 7 rounds * 5 pts
  assert.equal(rows[0].detail, 'Found 7 of 7, 35 points');
});

// ---------- 5. JINGLE COUNT ----------
test('jingle-count: 5 rounds, count hidden until reveal, exact & pct-error scoring, disconnect', () => {
  const p = party(3, { seed: 55 });
  startGame(p, 'jingle-count');
  const [p1, p2, p3] = p.phones;

  let p2ExpectedOff = 0;

  for (let r = 0; r < 5; r++) {
    assert.equal(p1.state.v.round, r);
    assert.equal(p1.state.v.step, 'peek');
    assert.equal(p1.state.v.count, undefined, 'count must NOT be in view during peek');
    assert.ok(Array.isArray(p1.state.v.items) && p1.state.v.items.length > 0);

    // Count bells from peek board (just like human eyes)
    const realCount = p1.state.v.items.filter((it) => it.kind === 'bell').length;
    assert.ok(realCount >= 4 && realCount <= 30);

    // Advance 4 s peek -> guess phase
    p.run(4100);
    assert.equal(p1.state.v.step, 'guess');
    assert.equal(p1.state.v.count, undefined, 'count must NOT be in view during guess');
    assert.equal(p1.state.v.items, undefined, 'items must be hidden during guess');

    // Invalid guesses ignored
    p1.act({ guess: NaN });
    p1.act({ guess: '5' });
    assert.equal(p1.state.v.mine, null);

    // p1 guesses exact -> 100 pts; double guess ignored
    p1.act({ guess: realCount });
    p1.act({ guess: 1 });
    // p2 guesses off by 2
    p2.act({ guess: realCount + 2 });
    p2ExpectedOff += 2;
    // p3 guesses wildly off on round 0 (gets min 10 pts), then leaves on round 2
    if (r === 0) p3.act({ guess: 60 });
    else if (r === 2) p3.send({ t: 'leave' });
    else if (r < 2) p3.act({ guess: 60 });

    p.run(100);
    assert.equal(p1.state.v.step, 'reveal', 'advances to reveal once all present locked in');
    assert.equal(p1.state.v.count, realCount);
    assert.equal(p1.state.v.roundPts[p1.state.me], 100);
    if (r === 0) {
      assert.equal(p1.state.v.roundPts[p3.state.me], 10, 'wild guess gets minimum 10 pts');
    }

    // Advance past 5 s reveal
    p.run(5100);
  }

  assert.equal(p.room.S.phase, 'results');
  const rows = p.room.S.results.rows;
  assert.equal(rows[0].id, p1.state.me);
  assert.equal(rows[0].score, 500);
  assert.equal(rows[0].detail, '500 points, off by 0');
  const r2 = rows.find((r) => r.id === p2.state.me);
  assert.equal(r2.detail, `${r2.score} points, off by ${p2ExpectedOff}`);
  assert.ok(r2.score > 200 && r2.score < 500);
});
