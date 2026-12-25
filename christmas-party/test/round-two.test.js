// Bugs a reviewer found by attacking the engine. Each one stays fixed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { party, startGame } from './helpers.js';
import { games } from '../src/games/index.js';
import { Room } from '../src/room.js';

const id = (ph) => ph.state.me;
const evil = { toString: 1, valueOf: 1 };

test('malformed messages never throw, in the lobby or in any game', () => {
  const p = party(4);
  const nasty = [evil, null, [], 'toString', '__proto__', 1e308, -1, {}, true, 'x'.repeat(5000)];
  for (const x of nasty) for (const m of [{ t: 'join', token: x, name: x }, { t: 'me', name: x, avatar: x }, { t: 'kick', id: x }, { t: 'give', id: x }, { t: 'wish', game: x }, { t: 'pick', game: x }, { t: 'opt', value: x }, { t: 'hello', token: x }]) p.phones[0].send(m), p.run(40);
  assert.equal(p.room.S.players.length, 4);
  for (const g of Object.keys(games)) {
    p.room.toLobby(); startGame(p, g);
    assert.equal(p.room.S.phase, 'playing', g);
    const c = p.room.ctx();
    for (const x of nasty) for (const k of ['pick', 'n', 'eat', 'hold', 'to', 'vote', 'guess', 'draft', 'text', 'strokes', 'drawing', 'done', 'got', 'skip', 'start', 'ready', 'next', 'steal', 'tap', 'i', 'caught', 'score']) {
      if (p.room.S.phase !== 'playing') break;
      assert.doesNotThrow(() => games[g].act(p.room.ctx(), id(p.phones[1]), { [k]: x }), `${g} ${k}`);
      assert.doesNotThrow(() => JSON.stringify(p.room.viewFor(id(p.phones[1]))));
    }
    assert.ok(c);
  }
});

test('a game that crashes sends the party back to the lobby', () => {
  const p = party(3); startGame(p, 'trivia');
  const real = games.trivia.timeout, log = console.error;
  games.trivia.timeout = () => { throw new Error('boom'); }; console.error = () => {};
  try { p.run(20_000); } finally { games.trivia.timeout = real; console.error = log; }
  assert.equal(p.room.S.phase, 'lobby');
  assert.equal(p.phones[0].state.phase, 'lobby');
});

test('santa-snooze: nobody sneaks while the party is asleep', () => {
  const p = party(2); startGame(p, 'santa-snooze');
  p.phones[0].act({ hold: true }); p.run(400);
  const before = p.room.S.round.s.pos[id(p.phones[0])];
  p.phones.forEach((x) => x.drop()); p.run(12_000);
  const c = p.add(9, p.phones[0].token); p.run(300);
  assert.ok(p.room.S.round.s.pos[id(c)] - before < 3);
});

test('a restart does not bring back people who left long ago', () => {
  const p = party(3); p.phones[2].drop(); p.run(60_000);
  const saved = JSON.parse(JSON.stringify(p.room.S));
  const r = new Room('TEST', p.env, games, saved);
  assert.equal(r.present(r.player(id(p.phones[2]))), false);
  assert.equal(r.present(r.player(id(p.phones[0]))), true);
});

test('hot-cocoa: the mug only goes to someone still here', () => {
  const p = party(3); startGame(p, 'hot-cocoa');
  const m = p.room.S.round.s.mugs[0], holder = p.phones.find((x) => id(x) === m.holder), [stay, go] = p.phones.filter((x) => x !== holder);
  m.from = id(stay); go.send({ t: 'leave' }); holder.send({ t: 'leave' });
  assert.equal(p.room.S.round.s.mugs[0].holder, id(stay));
});

test('ready waits for a phone that locked a moment ago, but not for long', () => {
  const p = party(3); p.phones[0].send({ t: 'pick', game: 'trivia' }); p.phones[2].drop();
  p.phones[0].send({ t: 'ready' }); p.phones[1].send({ t: 'ready' });
  assert.equal(p.room.S.phase, 'ready'); p.run(21_000);
  assert.notEqual(p.room.S.phase, 'ready');
  assert.equal(p.room.S.round.ids.length, 2);
});

test('leaving in the countdown never starts a game with too few people', () => {
  const p = party(3); p.phones[0].send({ t: 'pick', game: 'hot-cocoa' }); p.phones[0].send({ t: 'start' });
  assert.equal(p.room.S.phase, 'count'); p.phones[2].send({ t: 'leave' }); p.run(4000);
  assert.equal(p.room.S.phase, 'ready');
});

test('trivia waits when the only player drops for a moment', () => {
  const p = party(1); startGame(p, 'trivia');
  p.phones[0].send({ t: 'ping' });
  p.room.S.players[0].here = false; p.room.S.players[0].seen = 0;
  p.room.nudgeGame();
  assert.equal(p.room.S.round.s.step, 'ask');
});

test('elf-impostor: an impostor who leaves ends the round with no points', () => {
  const p = party(4); startGame(p, 'elf-impostor');
  p.phones.find((x) => id(x) === p.room.S.round.s.impostor).send({ t: 'leave' });
  assert.equal(p.room.S.round.s.step, 'reveal');
  assert.ok(Object.values(p.room.S.round.s.score).every((n) => !n));
});

test('who-said-that: answers from people who left are skipped', () => {
  const p = party(4); startGame(p, 'who-said-that');
  p.phones.forEach((x, i) => { if (i) x.act({ text: 'answer ' + i }); });
  p.phones[3].send({ t: 'leave' }); p.phones[0].act({ text: 'answer 0' });
  assert.equal(p.room.S.round.s.step, 'guess');
  assert.equal(p.room.S.round.s.entries.length, 3);
  const author = p.room.S.round.s.entries[0].pid; p.phones.find((x) => id(x) === author).send({ t: 'leave' });
  assert.equal(p.room.S.round.s.ei, 1);
});

test('charades does not repeat words in the next game; quiet parties do not save', () => {
  const p = party(3); startGame(p, 'charades');
  const n = Object.values(p.room.S.used).flat().length; assert.ok(n < 10, String(n));
  p.room.toLobby(); p.room.changed(); p.run(500);
  let saves = 0; p.env.save = () => { saves += 1; };
  p.run(30_000);
  assert.ok(saves <= 8, `saved ${saves} times`);
});
