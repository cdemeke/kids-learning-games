// Bugs from the game-by-game review. Each one stays fixed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { party, startGame } from './helpers.js';
import { games } from '../src/games/index.js';
import { Room } from '../src/room.js';

const id = (ph) => ph.state.me;
const st = (p) => p.room.S.round.s;
const who = (p, pid) => p.phones.find((x) => id(x) === pid);

test('a tap from an earlier turn is ignored', () => {
  for (const [game, a] of [['trivia', { pick: 0 }], ['find-the-elf', { tap: 0 }], ['jingle-count', { guess: 5 }]]) {
    const p = party(3); startGame(p, game); const k = p.phones[0].state.turn; assert.ok(k, game);
    p.phones[0].send({ t: 'act', a, k: 'old' });
    assert.ok(!JSON.stringify(st(p).picks || st(p).frozen || st(p).guesses).includes(id(p.phones[0])), game);
    assert.equal(p.phones[0].state.turn, k);
  }
});

test('elf-impostor: two people tapping next at once only moves on once', () => {
  const p = party(4); startGame(p, 'elf-impostor'); p.phones.forEach((x) => x.act({ ready: true })); p.run(9000);
  const s = st(p); assert.equal(s.step, 'clues'); const at = s.ti, k = p.phones[0].state.turn;
  who(p, s.turns[at]).send({ t: 'act', a: { next: true }, k }); who(p, s.turns[at + 1]).send({ t: 'act', a: { next: true }, k });
  assert.equal(s.ti, at + 1);
});

test('elf-impostor: an impostor who wandered off does not win', () => {
  const p = party(4); startGame(p, 'elf-impostor'); const imp = st(p).impostor;
  who(p, imp).drop(); p.run(60_000); while (st(p).step !== 'vote') p.run(1000);
  const v = p.phones.filter((x) => id(x) !== imp); v.forEach((x, i) => x.act({ vote: id(v[(i + 1) % 3]) }));
  while (st(p).step !== 'reveal') p.run(500);
  assert.ok(!st(p).score[imp]);
});

test('who-said-that: rubbed-out drafts vanish, and one lonely answer is skipped', () => {
  const p = party(3); startGame(p, 'who-said-that');
  p.phones[0].act({ draft: 'secret' }); p.phones[0].act({ draft: '' }); p.phones[1].act({ text: 'hello' }); p.run(61_000);
  assert.equal(st(p).step, 'empty');
});

test('sketch-off: a reload gives your drawing back, and only to you', () => {
  const p = party(3); startGame(p, 'sketch-off'); const line = [{ c: 1, w: 18, p: [10, 10, 500, 500] }];
  p.phones[0].act({ strokes: line }); p.phones[0].drop(); const again = p.add(7, p.phones[0].token); p.run(300);
  assert.deepEqual(again.state.v.saved, line); assert.deepEqual(p.phones[1].state.v.saved, []);
});

test('santa-snooze: losing connection lets go of the button; exact ties share a place', () => {
  const p = party(2); startGame(p, 'santa-snooze'); p.phones[0].act({ hold: true }); p.phones[0].drop();
  assert.equal(st(p).hold[id(p.phones[0])], false);
  const q = party(2); startGame(q, 'santa-snooze'); const s = st(q), [a, b] = q.phones.map(id);
  s.done = [a, b]; s.times = { [a]: 5000, [b]: 5000 }; s.over = true; s.pos = { [a]: 100, [b]: 100 }; q.run(5000);
  if (q.room.S.phase !== 'results') q.run(90_000);
  assert.deepEqual(q.room.S.results.rows.map((r) => r.rank), [1, 1]);
});

test('hot-cocoa: no throwing after the spill, and nobody wins by walking off', () => {
  const p = party(3); startGame(p, 'hot-cocoa'); p.run(600); const m = st(p).mugs[0], from = m.holder;
  m.fuseAt = p.now(); who(p, from).act({ to: p.phones.map(id).find((x) => x !== from) }); assert.equal(m.holder, from);
  const gone = p.phones.find((x) => id(x) !== from); gone.drop(); p.run(200_000);
  assert.equal(p.room.S.phase, 'results');
  const row = p.room.S.results.rows.find((r) => r.id === id(gone)); assert.notEqual(row.rank, 1); assert.equal(row.points, 100);
});

test('charades: words already guessed count even if the guesser drops out', () => {
  const p = party(3); startGame(p, 'charades'); const g = st(p).turns[0][0], actor = p.phones.find((x) => id(x) !== g);
  actor.act({ start: true }); p.run(1000); actor.act({ got: st(p).wi }); who(p, g).drop(); p.run(16_500);
  assert.equal(st(p).score[g], 1);
});

test('frosty-five: a split second decides who was faster', () => {
  const p = party(2); startGame(p, 'frosty-five'); const w = st(p).word;
  p.run(10_200); p.phones[1].act({ guess: w }); p.run(600); p.phones[0].act({ guess: w }); p.run(6000);
  const rows = p.room.S.results.rows; assert.equal(rows[0].id, id(p.phones[1])); assert.equal(rows[1].rank, 2);
});

test('who-said-that: an answer nobody sent is never shown', () => {
  const p = party(4); startGame(p, 'who-said-that'); p.phones[0].act({ draft: 'too rude' });
  p.phones.slice(1).forEach((x, i) => x.act({ text: 'fine ' + i })); p.run(61_000);
  assert.equal(st(p).step, 'guess'); assert.ok(!JSON.stringify(st(p).entries).includes('too rude'));
});

test('elf-impostor: catching the impostor is the headline', () => {
  const p = party(4); startGame(p, 'elf-impostor', '1'); const imp = st(p).impostor;
  while (st(p).step !== 'vote') p.run(1000);
  p.phones.forEach((x) => x.act({ vote: id(x) === imp ? id(p.phones.find((y) => id(y) !== imp)) : imp })); p.run(30_000);
  assert.equal(p.room.S.results.star, imp); assert.match(p.room.S.results.title, /caught/);
});

test('a restart lets go of held buttons', () => {
  const p = party(2); startGame(p, 'santa-snooze'); p.phones[0].act({ hold: true });
  const r = new Room('TEST', p.env, games, JSON.parse(JSON.stringify(p.room.S)));
  assert.equal(r.S.round.s.hold[id(p.phones[0])], false); assert.ok(r.present(r.player(id(p.phones[0])))); r.destroy();
});

test('sketch-off: a drawing by someone who left is not in the vote', () => {
  const p = party(4); startGame(p, 'sketch-off'); const line = [{ c: 1, w: 18, p: [10, 10, 500, 500] }];
  p.phones.forEach((x) => x.act({ strokes: line })); p.phones[3].send({ t: 'leave' }); p.phones.slice(0, 3).forEach((x) => x.act({ done: true }));
  assert.equal(st(p).step, 'vote'); assert.equal(st(p).gallery.length, 3);
});
