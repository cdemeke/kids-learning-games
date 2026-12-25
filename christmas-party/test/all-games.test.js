import test from 'node:test';
import assert from 'node:assert/strict';
import { GAMES } from '../public/js/catalog.js';
import { games } from '../src/games/index.js';
import { party, startGame } from './helpers.js';

const junk = [null, 5, 'x', [], {}, { pick: -1 }, { pick: 'constructor' }, { n: NaN }, { n: 1e9 }, { to: '__proto__' }, { text: { a: 1 } }, { text: 'x'.repeat(9999) }, { strokes: 'no' }, { strokes: [[null]] }, { vote: 'nobody' }, { score: Infinity }, { tap: 1e9 }, { guess: [] }, { hold: 'yes' }];

for (const g of GAMES) {
  test(`${g.id}: finishes by itself if nobody touches anything`, () => {
    for (const n of new Set([g.min, Math.min(5, g.max), g.max])) {
      const p = party(n);
      startGame(p, g.id);
      assert.equal(p.room.S.phase, 'playing');
      p.run(20 * 60_000);
      assert.equal(p.room.S.phase, 'results', `${n} players`);
      assert.equal(p.room.S.results.rows.length, n);
    }
  });
  test(`${g.id}: survives nonsense and people leaving`, () => {
    const p = party(Math.max(4, g.min));
    startGame(p, g.id);
    let i = 0;
    p.run(8 * 60_000, () => { const ph = p.phones[i % p.phones.length]; ph.act(junk[i++ % junk.length]); if (i === 40) p.phones[1].drop(); if (i === 60) p.phones[2].send({ t: 'leave' }); });
    p.run(20 * 60_000);
    assert.equal(p.room.S.phase, 'results');
    for (const r of p.room.S.results.rows) assert.ok(Number.isFinite(r.score));
  });
  test(`${g.id}: state is plain JSON and survives a restart mid-game`, () => {
    const p = party(Math.max(3, g.min));
    startGame(p, g.id);
    p.run(1500);
    const saved = JSON.parse(JSON.stringify(p.room.S));
    assert.deepEqual(saved, p.room.S);
    const q = party(0, { saved });
    q.add(1, p.phones[0].token);
    q.run(20 * 60_000);
    assert.equal(q.room.S.phase, 'results');
  });
  test(`${g.id}: onlookers can watch without breaking anything`, () => {
    const p = party(g.min);
    startGame(p, g.id);
    const late = p.add(50);
    p.run(1000);
    assert.equal(late.state.phase, 'playing');
    assert.ok(!late.state.inRound.includes(late.state.me));
  });
  test(`${g.id}: has the full set of rules`, () => {
    for (const k of ['start', 'act', 'timeout', 'view']) assert.equal(typeof games[g.id][k], 'function');
    assert.equal(g.how.length, 3);
  });
}
