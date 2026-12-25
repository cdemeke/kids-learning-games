import test from 'node:test';
import assert from 'node:assert/strict';
import { party, startGame } from './helpers.js';

test('names and characters never clash', () => {
  const p = party(16);
  assert.equal(new Set(p.room.S.players.map((x) => x.avatar)).size, 16);
  p.phones[1].send({ t: 'me', name: 'p1', avatar: 'zzz' });
  assert.equal(p.room.S.players[1].name, 'p1 2');
});
test('a seventeenth person is turned away', () => {
  const p = party(16);
  assert.deepEqual(p.add(17).other.at(-1), { t: 'oops', why: 'full' });
});
test('coming back keeps your seat and points', () => {
  const p = party(3);
  p.room.S.players[1].score = 700;
  p.phones[1].drop(); p.run(60_000);
  const back = p.add(2, p.phones[1].token); p.run(300);
  assert.equal(p.room.S.players.length, 3);
  assert.equal(back.state.players.find((x) => x.id === back.state.me).score, 700);
});
test('someone else takes over when the host walks off, not before 20 seconds', () => {
  const p = party(3);
  p.phones[0].drop(); p.run(12_000);
  assert.equal(p.room.S.hostId, 'p1');
  p.run(15_000);
  assert.equal(p.room.S.hostId, 'p2');
});
test('only the host can run things, and only with enough people', () => {
  const p = party(2);
  p.phones[1].send({ t: 'pick', game: 'trivia' });
  assert.equal(p.room.S.phase, 'lobby');
  p.phones[0].send({ t: 'pick', game: 'elf-impostor' }); p.phones[0].send({ t: 'start' });
  assert.equal(p.room.S.phase, 'ready');
});
test('starts when everyone is ready', () => {
  const p = party(3);
  p.phones[0].send({ t: 'pick', game: 'trivia' });
  p.phones.forEach((x) => x.send({ t: 'ready' }));
  assert.equal(p.room.S.phase, 'playing');
});
test('tokens never reach other phones', () => {
  const p = party(3); startGame(p, 'trivia');
  for (const ph of p.phones) assert.ok(!JSON.stringify(ph.state).includes('token-number'));
});
test('the right answer is not sent early', () => {
  const p = party(2); startGame(p, 'trivia');
  assert.equal(p.phones[0].state.v.right, undefined);
  p.phones[0].act({ pick: 0 }); p.phones[1].act({ pick: 1 }); p.run(200);
  assert.ok(p.phones[0].state.v.right >= 0);
});
test('ties share a place and its points', () => {
  const p = party(3); startGame(p, 'reindeer-race');
  p.room.finish({ scores: { p1: 5, p2: 5, p3: 1 } });
  assert.deepEqual(p.room.S.results.rows.map((r) => [r.rank, r.points]), [[1, 500], [1, 500], [3, 250]]);
});

test('pictures arrive again when the same game is played twice', () => {
  const p = party(3);
  for (const color of [1, 4]) {
    if (p.room.S.phase !== 'lobby') { p.phones[0].send({ t: 'lobby' }); p.run(200); }
    startGame(p, 'sketch-off');
    for (const ph of p.phones) ph.act({ strokes: [{ c: color, w: 20, p: [1, 2, 300, 400] }], done: true });
    p.run(300);
    const v = p.phones[1].state.v;
    assert.equal(v.step, 'vote');
    for (const e of v.entries) assert.equal(p.phones[1].blobs[e.key][0].c, color);
  }
});
