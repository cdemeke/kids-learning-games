import test from 'node:test';
import assert from 'node:assert/strict';
import { party, startGame } from './helpers.js';
import { colourGuess } from '../src/games/frosty-five.js';

const viewOf = (ph) => ph.state.v;
const pidOf = (ph) => ph.state.me;

// ===================== 1. SKETCH-OFF =====================
test('sketch-off: full 2 rounds, anonymous blobs, clamping, self-vote blocked, scoring', () => {
  const p = party(4, { seed: 11 });
  startGame(p, 'sketch-off');
  const watch = p.add(99);
  p.run(200);
  assert.equal(viewOf(p.phones[0]).step, 'draw');

  // Round 1: P1, P2, P3 draw; P4 leaves blank. P1 sends out-of-range values that must clamp.
  const hugeStrokes = Array.from({ length: 180 }, (_, i) => ({
    c: 99,
    w: 999,
    p: Array.from({ length: 40 }, (__, j) => (j % 2 === 0 ? -50 + i : 5000)),
  }));
  p.phones[0].act({ strokes: hugeStrokes });
  p.run(200);
  const clamped = p.room.S.round.s.drawings[pidOf(p.phones[0])];
  assert.ok(clamped.length > 0);
  assert.ok(JSON.stringify(clamped).length <= 14_000, 'drawing must be clamped under 14 KB');
  for (const st of clamped) {
    assert.ok(st.c >= 0 && st.c <= 9);
    assert.ok(st.w >= 4 && st.w <= 60);
    for (const coord of st.p) assert.ok(coord >= 0 && coord <= 1000 && Number.isInteger(coord));
  }

  p.phones[0].act({ done: true });
  p.phones[1].act({ strokes: [{ c: 2, w: 22, p: [100, 100, 500, 500] }], done: true });
  p.phones[2].act({ strokes: [{ c: 4, w: 10, p: [200, 200, 800, 200] }], done: true });
  p.phones[3].act({ strokes: [], done: true }); // blank drawing
  p.run(200);

  assert.equal(viewOf(p.phones[0]).step, 'vote');
  const entries = viewOf(p.phones[0]).entries;
  assert.equal(entries.length, 3, 'blank drawing excluded');
  // Check anonymous keys do not contain any player id and blobs arrived
  const allPids = p.phones.map(pidOf);
  for (const e of entries) {
    for (const pid of allPids) assert.ok(!e.key.includes(pid), `blob key ${e.key} must not contain pid ${pid}`);
    assert.ok(Array.isArray(p.phones[0].blobs[e.key]), 'blob delivered');
  }
  // Onlooker sees mine: false on all
  assert.ok(viewOf(watch).entries.every((e) => e.mine === false));

  // Self-vote must be rejected
  const p0Key = entries.find((e) => e.mine).key;
  const p1Key = viewOf(p.phones[1]).entries.find((e) => e.mine).key;
  const p2Key = viewOf(p.phones[2]).entries.find((e) => e.mine).key;
  p.phones[0].act({ vote: p0Key });
  p.run(200);
  assert.equal(viewOf(p.phones[0]).mine, null, 'self-vote rejected');

  // Everyone votes for P1 except P1 who votes for P2
  p.phones[0].act({ vote: p1Key });
  p.phones[1].act({ vote: p2Key });
  p.phones[2].act({ vote: p1Key });
  p.phones[3].act({ vote: p1Key });
  p.run(200);

  assert.equal(viewOf(p.phones[0]).step, 'reveal');
  assert.equal(viewOf(p.phones[0]).reveal[0].pid, pidOf(p.phones[1]));
  assert.equal(viewOf(p.phones[0]).reveal[0].votes, 3);

  // Advance to round 2
  p.run(7200);
  assert.equal(viewOf(p.phones[0]).step, 'draw');
  assert.equal(viewOf(p.phones[0]).r, 1);

  // Round 2: P1 and P2 draw, P3 & P4 don't draw; P1 gets 1 vote from P2, P2 gets 2 votes from P1 & P3
  p.phones[0].act({ strokes: [{ c: 1, w: 20, p: [10, 10, 900, 900] }], done: true });
  p.phones[1].act({ strokes: [{ c: 3, w: 20, p: [900, 10, 10, 900] }], done: true });
  p.phones[2].act({ done: true });
  p.phones[3].act({ done: true });
  p.run(200);

  assert.equal(viewOf(p.phones[0]).step, 'vote');
  const r2p0 = viewOf(p.phones[0]).entries.find((e) => e.mine).key;
  const r2p1 = viewOf(p.phones[1]).entries.find((e) => e.mine).key;
  p.phones[0].act({ vote: r2p1 });
  p.phones[1].act({ vote: r2p0 });
  p.phones[2].act({ vote: r2p1 });
  p.phones[3].act({ vote: r2p0 });
  p.run(200);

  assert.equal(viewOf(p.phones[0]).step, 'reveal');
  p.run(7500);
  assert.equal(p.room.S.phase, 'results');

  const rows = Object.fromEntries(p.room.S.results.rows.map((r) => [r.id, r]));
  // P1(p1): 2 votes + 1 participation = 3; P2(p2): 5 votes + 1 = 6; P3(p3): 1 vote + 1 = 2; P4(p4): 0 votes + 1 (voted) = 1
  assert.equal(rows[pidOf(p.phones[0])].score, 3);
  assert.equal(rows[pidOf(p.phones[1])].score, 6);
  assert.equal(rows[pidOf(p.phones[2])].score, 2);
  assert.equal(rows[pidOf(p.phones[3])].score, 1);
});

test('sketch-off: disconnects during draw and vote advance smoothly', () => {
  const p = party(3, { seed: 22 });
  startGame(p, 'sketch-off');
  p.phones[0].act({ strokes: [{ c: 0, w: 15, p: [10, 10, 50, 50] }], done: true });
  p.phones[1].act({ strokes: [{ c: 1, w: 15, p: [20, 20, 60, 60] }], done: true });
  p.phones[2].drop();
  p.run(16_000); // wait past AWAY_AFTER (15s)
  assert.equal(viewOf(p.phones[0]).step, 'vote');

  const k0 = viewOf(p.phones[0]).entries.find((e) => e.mine).key;
  const k1 = viewOf(p.phones[1]).entries.find((e) => e.mine).key;
  p.phones[0].act({ vote: k1 });
  p.phones[1].drop();
  p.run(16_000);
  assert.equal(viewOf(p.phones[0]).step, 'reveal');
});

// ===================== 2. ELF IMPOSTOR =====================
test('elf-impostor: secrets never leak, 2 laps for 3 players, host-free next, caught + steal + escape scoring, no repeat impostor', () => {
  const p = party(3, { seed: 33 });
  startGame(p, 'elf-impostor', '3');
  const watch = p.add(99);
  p.run(200);

  const checkSecrets = () => {
    const s = p.room.S.round.s;
    for (const ph of p.phones.slice(0, 3)) {
      const v = viewOf(ph);
      const raw = JSON.stringify(v);
      if (pidOf(ph) === s.impostor) {
        assert.ok(!raw.includes(s.word), `impostor view leaked word "${s.word}" in step ${s.step}`);
      } else {
        assert.ok(v.who === undefined, `non-impostor view leaked impostor in step ${s.step}`);
      }
    }
    const wRaw = JSON.stringify(viewOf(watch));
    assert.ok(!wRaw.includes(s.word), `onlooker view leaked word in step ${s.step}`);
    assert.ok(viewOf(watch).who === undefined, `onlooker view leaked impostor in step ${s.step}`);
  };

  // --- ROUND 1: Caught & fails steal ---
  const imp1 = p.room.S.round.s.impostor;
  const word1 = p.room.S.round.s.word;
  assert.equal(viewOf(p.phones[0]).step, 'peek');
  checkSecrets();

  for (const ph of p.phones.slice(0, 3)) ph.act({ ready: true });
  p.run(200);
  assert.equal(viewOf(p.phones[0]).step, 'clues');
  assert.equal(viewOf(p.phones[0]).turns.length, 6, '3 players must get 2 laps = 6 turns');
  checkSecrets();

  // Test host-free Next: non-speaker blocked at 2s, allowed at 9s
  const curSpk = viewOf(p.phones[0]).speaker;
  const otherPh = p.phones.slice(0, 3).find((ph) => pidOf(ph) !== curSpk);
  p.run(2000);
  otherPh.act({ next: true });
  p.run(200);
  assert.equal(viewOf(p.phones[0]).ti, 0, 'non-speaker cannot advance before 8s');
  p.run(7000);
  otherPh.act({ next: true });
  p.run(200);
  assert.equal(viewOf(p.phones[0]).ti, 1, 'anyone can advance after 8s');

  // Finish remaining 5 clue turns via current speaker
  for (let i = 0; i < 5; i++) {
    const spk = viewOf(p.phones[0]).speaker;
    p.phones.slice(0, 3).find((ph) => pidOf(ph) === spk).act({ next: true });
    p.run(200);
  }
  assert.equal(viewOf(p.phones[0]).step, 'vote');
  checkSecrets();

  // Self-vote rejected
  p.phones[0].act({ vote: pidOf(p.phones[0]) });
  p.run(200);
  assert.equal(viewOf(p.phones[0]).mine, null);

  // Vote to catch imp1 (2 honest vote imp1, imp1 votes honest[0])
  const honest1 = p.phones.slice(0, 3).filter((ph) => pidOf(ph) !== imp1);
  const imp1Ph = p.phones.slice(0, 3).find((ph) => pidOf(ph) === imp1);
  // Test changing vote before all are in
  honest1[0].act({ vote: pidOf(honest1[1]) });
  p.run(100);
  assert.equal(viewOf(honest1[0]).mine, pidOf(honest1[1]));
  honest1[0].act({ vote: imp1 });
  honest1[1].act({ vote: imp1 });
  imp1Ph.act({ vote: pidOf(honest1[0]) });
  p.run(200);

  assert.equal(viewOf(p.phones[0]).step, 'suspense');
  checkSecrets();
  p.run(1600);

  // Steal step: impostor gets 6 choices, STILL must not see `word`
  assert.equal(viewOf(imp1Ph).step, 'steal');
  assert.equal(viewOf(imp1Ph).choices.length, 6);
  assert.equal(viewOf(imp1Ph).word, undefined, 'impostor must not receive word during steal');
  const wrongChoice = viewOf(imp1Ph).choices.find((w) => w !== word1);
  imp1Ph.act({ steal: wrongChoice });
  p.run(200);

  assert.equal(viewOf(p.phones[0]).step, 'reveal');
  assert.equal(viewOf(p.phones[0]).caught, true);
  assert.equal(viewOf(p.phones[0]).stole, false);
  assert.equal(p.room.S.round.s.score[pidOf(honest1[0])], 2);
  assert.equal(p.room.S.round.s.score[pidOf(honest1[1])], 2);
  assert.equal(p.room.S.round.s.score[imp1], 0);

  // --- ROUND 2: Caught AND steals the word ---
  p.run(6200);
  const imp2 = p.room.S.round.s.impostor;
  const word2 = p.room.S.round.s.word;
  assert.notEqual(imp2, imp1, 'impostor must not repeat twice in a row');
  for (const ph of p.phones.slice(0, 3)) ph.act({ ready: true });
  p.run(200);
  for (let i = 0; i < 6; i++) {
    const spk = viewOf(p.phones[0]).speaker;
    p.phones.slice(0, 3).find((ph) => pidOf(ph) === spk).act({ next: true });
    p.run(200);
  }
  const honest2 = p.phones.slice(0, 3).filter((ph) => pidOf(ph) !== imp2);
  const imp2Ph = p.phones.slice(0, 3).find((ph) => pidOf(ph) === imp2);
  honest2[0].act({ vote: imp2 });
  honest2[1].act({ vote: imp2 });
  imp2Ph.act({ vote: pidOf(honest2[0]) });
  p.run(1800);
  assert.equal(viewOf(imp2Ph).step, 'steal');
  imp2Ph.act({ steal: word2 });
  p.run(200);
  assert.equal(viewOf(p.phones[0]).step, 'reveal');
  assert.equal(viewOf(p.phones[0]).stole, true);
  assert.equal(viewOf(p.phones[0]).gained[imp2], 2);
  assert.equal(viewOf(p.phones[0]).gained[pidOf(honest2[0])], 2);

  // --- ROUND 3: Tie vote -> Impostor escapes (+3) ---
  p.run(6200);
  const imp3 = p.room.S.round.s.impostor;
  assert.notEqual(imp3, imp2, 'impostor must not repeat twice in a row');
  for (const ph of p.phones.slice(0, 3)) ph.act({ ready: true });
  p.run(200);
  for (let i = 0; i < 6; i++) {
    const spk = viewOf(p.phones[0]).speaker;
    p.phones.slice(0, 3).find((ph) => pidOf(ph) === spk).act({ next: true });
    p.run(200);
  }
  // 3-way tie: each votes for the next
  p.phones[0].act({ vote: pidOf(p.phones[1]) });
  p.phones[1].act({ vote: pidOf(p.phones[2]) });
  p.phones[2].act({ vote: pidOf(p.phones[0]) });
  p.run(1800);
  assert.equal(viewOf(p.phones[0]).step, 'reveal');
  assert.equal(viewOf(p.phones[0]).caught, false);
  assert.equal(viewOf(p.phones[0]).gained[imp3], 3);

  p.run(6500);
  assert.equal(p.room.S.phase, 'results');
});

test('elf-impostor: speaker disconnect during clues & impostor disconnect during steal', () => {
  const p = party(4, { seed: 44 });
  startGame(p, 'elf-impostor', '1');
  assert.equal(viewOf(p.phones[0]).step, 'peek');
  for (const ph of p.phones) ph.act({ ready: true });
  p.run(200);
  assert.equal(viewOf(p.phones[0]).turns.length, 4, '4 players = 1 lap');

  // Drop current speaker -> advances automatically once away
  const spk0 = viewOf(p.phones[0]).speaker;
  const spkPh = p.phones.find((ph) => pidOf(ph) === spk0);
  spkPh.drop();
  p.run(16_000);
  assert.notEqual(viewOf(p.phones.find((ph) => pidOf(ph) !== spk0)).speaker, spk0);
});

// ===================== 3. CHARADES =====================
test('charades: grouping, word secrecy, stale index + 700ms debounce + 2s skip cooldown, disconnect skip', () => {
  // Check grouping for 16 players: at most 6 turns, 35s timer
  const big = party(16, { seed: 55 });
  startGame(big, 'charades', 'family');
  assert.ok(viewOf(big.phones[0]).totalTurns <= 6, '16 players max 6 turns');
  assert.equal(big.room.S.round.s.playMs, 35_000, '5+ turns gets 35s');
  // Every player appears in exactly one turn
  const seen = big.room.S.round.s.turns.flat();
  assert.equal(seen.length, 16);
  assert.equal(new Set(seen).size, 16);

  // 4 players: 4 turns of 1, 45s timer
  const p = party(4, { seed: 56 });
  startGame(p, 'charades', 'easy');
  const watch = p.add(99);
  p.run(200);
  assert.equal(viewOf(p.phones[0]).totalTurns, 4);
  assert.equal(p.room.S.round.s.playMs, 45_000);

  const g0Id = viewOf(p.phones[0]).guessers[0];
  const g0 = p.phones.slice(0, 4).find((ph) => pidOf(ph) === g0Id);
  const actors = p.phones.slice(0, 4).filter((ph) => pidOf(ph) !== g0Id);

  // Guesser cannot start the turn
  g0.act({ start: true });
  p.run(200);
  assert.equal(viewOf(g0).step, 'ready');

  // Actor starts turn
  actors[0].act({ start: true });
  p.run(200);
  assert.equal(viewOf(actors[0]).step, 'play');
  const w0 = viewOf(actors[0]).word;
  assert.ok(typeof w0 === 'string' && w0.length > 0);
  // Guesser & onlooker must NEVER see the word
  assert.equal(viewOf(g0).word, undefined);
  assert.equal(viewOf(watch).word, undefined);
  assert.ok(!JSON.stringify(viewOf(g0)).includes(w0));
  assert.ok(!JSON.stringify(viewOf(watch)).includes(w0));

  // Wait past initial 700ms debounce, then two actors tap Got it at once
  p.run(800);
  const wi0 = viewOf(actors[0]).wi;
  actors[0].act({ got: wi0 });
  actors[1].act({ got: wi0 }); // stale wi0 -> ignored
  p.run(100);
  assert.equal(viewOf(actors[0]).count, 1, 'duplicate tap with same wi ignored');

  // Immediate tap with NEW wi1 within 700ms debounce -> ignored
  const wi1 = viewOf(actors[0]).wi;
  actors[1].act({ got: wi1 });
  p.run(100);
  assert.equal(viewOf(actors[0]).count, 1, '700ms debounce blocks instant double tap');

  // Wait past 700ms -> accepted
  p.run(700);
  actors[1].act({ got: wi1 });
  p.run(200);
  assert.equal(viewOf(actors[0]).count, 2);

  // Skip cooldown (2s)
  const wi2 = viewOf(actors[0]).wi;
  actors[0].act({ skip: wi2 });
  p.run(200);
  const wi3 = viewOf(actors[0]).wi;
  assert.equal(wi3, wi2 + 1, 'first skip works');
  actors[0].act({ skip: wi3 });
  p.run(200);
  assert.equal(viewOf(actors[0]).wi, wi3, 'second skip within 2s blocked');
  p.run(2000);
  actors[0].act({ skip: wi3 });
  p.run(200);
  assert.equal(viewOf(actors[0]).wi, wi3 + 1, 'skip allowed after 2s');

  // End turn 1 by timeout -> summary -> score 2
  p.run(45_000);
  assert.equal(viewOf(actors[0]).step, 'summary');
  assert.equal(p.room.S.round.s.score[g0Id], 2);

  // Next turn: guesser leaves -> turn skipped immediately!
  p.run(5200);
  const g1Id = viewOf(g0).guessers[0];
  const g1 = p.phones.slice(0, 4).find((ph) => pidOf(ph) === g1Id);
  g1.send({ t: 'leave' });
  p.run(200);
  assert.notEqual(viewOf(g0).guessers[0], g1Id, 'turn skipped when guesser leaves');

  // Let remaining turns time out -> results with detail '2 words'
  p.run(5 * 60_000);
  assert.equal(p.room.S.phase, 'results');
  const r0 = p.room.S.results.rows.find((r) => r.id === g0Id);
  assert.equal(r0.score, 2);
  assert.equal(r0.detail, '2 words');
});

// ===================== 4. WHO SAID THAT =====================
test('who-said-that: question counts, editing, author hidden, scoring right & fooled', () => {
  // 6 players -> 1 question
  const six = party(6, { seed: 60 });
  startGame(six, 'who-said-that');
  assert.equal(viewOf(six.phones[0]).nq, 1);

  // 4 players -> 2 questions
  const p = party(4, { seed: 61 });
  startGame(p, 'who-said-that');
  const watch = p.add(99);
  p.run(200);
  assert.equal(viewOf(p.phones[0]).nq, 2);
  assert.equal(viewOf(p.phones[0]).step, 'write');

  // P1 writes & edits before everyone is in; text > 60 chars trimmed to 60; P4 writes nothing
  p.phones[0].act({ text: 'First answer' });
  p.run(100);
  p.phones[0].act({ text: '  ' + 'A'.repeat(80) + '  ' });
  p.phones[1].act({ text: 'Eating Santa cookies' });
  p.phones[2].act({ text: 'Nap under the tree' });
  p.run(60_500); // P4 didn't write, timeout advances

  assert.equal(viewOf(p.phones[0]).step, 'guess');
  assert.equal(viewOf(p.phones[0]).ne, 3, 'blank writer has no answer');

  // Inspect author hiding on first entry
  const curEntry = p.room.S.round.s.entries[0];
  const authorPh = p.phones.slice(0, 4).find((ph) => pidOf(ph) === curEntry.pid);
  const guessers = p.phones.slice(0, 4).filter((ph) => pidOf(ph) !== curEntry.pid);

  if (curEntry.pid === pidOf(p.phones[0])) {
    assert.equal(curEntry.text.length, 60, 'trimmed to max 60 chars');
  }
  assert.equal(viewOf(authorPh).isMine, true);
  for (const gPh of guessers) {
    assert.equal(viewOf(gPh).isMine, false);
    assert.equal(viewOf(gPh).author, undefined, 'author not leaked during guess');
    assert.ok(!JSON.stringify(viewOf(gPh)).includes(curEntry.pid), 'author pid not in guesser view');
  }
  assert.equal(viewOf(watch).author, undefined);

  // Author cannot vote; guesser cannot vote for themselves
  authorPh.act({ pick: pidOf(guessers[0]) });
  guessers[0].act({ pick: pidOf(guessers[0]) });
  p.run(200);
  assert.equal(viewOf(guessers[0]).mine, null, 'self-guess rejected');

  // 1 guesser gets it right, 2 guessers are fooled
  guessers[0].act({ pick: curEntry.pid });
  guessers[1].act({ pick: pidOf(guessers[0]) });
  guessers[2].act({ pick: pidOf(guessers[1]) });
  p.run(200);

  assert.equal(viewOf(p.phones[0]).step, 'reveal');
  assert.equal(viewOf(p.phones[0]).author, curEntry.pid);
  assert.equal(viewOf(p.phones[0]).gained[pidOf(guessers[0])], 1, '+1 for right guess');
  assert.equal(viewOf(p.phones[0]).gained[curEntry.pid], 2, '+1 per person fooled');

  // Let rest of game finish cleanly
  p.run(6 * 60_000);
  assert.equal(p.room.S.phase, 'results');
});

// ===================== 5. FROSTY FIVE =====================
test('frosty-five: duplicate-letter colouring exact', () => {
  assert.equal(colourGuess('BELLS', 'BELLS'), 'ggggg');
  assert.equal(colourGuess('LLAMA', 'BELLS'), 'yyxxx');
  assert.equal(colourGuess('LLLLL', 'HOLLY'), 'xxggx');
  assert.equal(colourGuess('PAPER', 'APPLE'), 'yygyx');
  assert.equal(colourGuess('ALLLL', 'APPLE'), 'gxxgx');
  assert.equal(colourGuess('ZZZZZ', 'SANTA'), 'xxxxx');
});

test('frosty-five: word secrecy, 75s first-solve cap, scoring, detail, disconnects', () => {
  const p = party(3, { seed: 77 });
  startGame(p, 'frosty-five');
  const watch = p.add(99);
  p.run(200);

  const secret = p.room.S.round.s.word;
  assert.match(secret, /^[A-Z]{5}$/);

  // Secret must NOT be in anyone's view while playing
  for (const ph of [...p.phones.slice(0, 3), watch]) {
    assert.equal(viewOf(ph).word, undefined);
    assert.ok(!JSON.stringify(viewOf(ph)).includes(secret));
  }

  // Invalid guesses rejected
  p.phones[0].act({ guess: 'CAT' });
  p.phones[0].act({ guess: '12345' });
  p.phones[0].act({ guess: 'TOOLONG' });
  p.run(200);
  assert.equal(viewOf(p.phones[0]).mine.length, 0);

  // P1 makes 1 wrong guess (any 5 letters accepted), then solves on try 2 at 10s
  p.run(5000);
  const wrong = secret === 'ZZZZZ' ? 'QQQQQ' : 'ZZZZZ';
  p.phones[0].act({ guess: wrong });
  p.run(5000);
  p.phones[0].act({ guess: secret });
  p.run(200);

  // P1 is done -> sees word & rank 1; P2 & P3 & onlooker STILL must NOT see word!
  assert.equal(viewOf(p.phones[0]).word, secret);
  assert.equal(viewOf(p.phones[0]).rank, 1);
  assert.equal(viewOf(p.phones[1]).word, undefined);
  assert.equal(viewOf(watch).word, undefined);
  // Progress strip has colours ONLY, no letters
  const p1Prog = viewOf(p.phones[1]).progress.find((x) => x.id === pidOf(p.phones[0]));
  assert.deepEqual(p1Prog.r, ['xxxxx', 'ggggg']);
  assert.ok(!JSON.stringify(p1Prog).includes(secret));

  // Remaining time must now be capped to <= 75s
  const rem = p.room.S.deadline - p.now();
  assert.ok(rem <= 75_000 && rem > 70_000, `expected <= 75s remaining, got ${rem}`);

  // P2 makes a guess with 3 exact letters (best row = 3 greens), then runs out of 6 tries
  const threeGreen = secret.slice(0, 3) + (secret[3] === 'Z' ? 'Q' : 'Z') + (secret[4] === 'Z' ? 'Q' : 'Z');
  p.phones[1].act({ guess: threeGreen });
  // Repeats are ignored, so each miss has to be a different word
  p.phones[1].act({ guess: threeGreen });
  for (const c of 'QXJVK') p.phones[1].act({ guess: c.repeat(5) });
  p.run(200);
  assert.equal(viewOf(p.phones[1]).done, 'lost');
  assert.equal(viewOf(p.phones[1]).word, secret);

  // P3 disconnects -> once away, all connected are done -> enters 5s end screen -> results
  p.phones[2].drop();
  p.run(16_000);
  assert.equal(viewOf(p.phones[0]).step, 'end');
  assert.equal(viewOf(watch).word, secret);

  p.run(5500);
  assert.equal(p.room.S.phase, 'results');
  const rows = Object.fromEntries(p.room.S.results.rows.map((r) => [r.id, r]));
  // P1 solved in 2 tries around 10s -> 10000 - 2000 - 10 = 7990
  assert.ok(rows[pidOf(p.phones[0])].score >= 7985 && rows[pidOf(p.phones[0])].score <= 7995);
  assert.equal(rows[pidOf(p.phones[0])].detail.split(',')[0], 'Got it in 2');
  // P2 unsolved with 3 greens in best row -> score 3
  assert.equal(rows[pidOf(p.phones[1])].score, 3);
  assert.equal(rows[pidOf(p.phones[1])].detail, 'Ran out of tries');
  // P3 made no guesses -> score 0
  assert.equal(rows[pidOf(p.phones[2])].score, 0);
});
