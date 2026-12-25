// Plays all twelve games through their real buttons and saves pictures.
// node tools/shoot-games.mjs <outDir> [people] [width] [height] [only,these,games]
import { mkdirSync } from 'node:fs';
import { GAMES } from '../public/js/catalog.js';
import { begin, open } from './shoot.mjs';

const [out = 'shots', people = 5, width = 390, height = 844, only] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const c = await open(+people, { width: +width, height: +height });
const { pages, room } = c;
const [a, b] = pages;
const S = () => room.S.round?.s;
const pause = (ms) => a.waitForTimeout(ms);
let n = 0, tag = '';
const snap = (p, name) => p.screenshot({ path: `${out}/${tag}-${++n}-${name}.png` });
const until = async (f, ms = 60_000) => { const t = Date.now(); while (Date.now() - t < ms) { if (room.S.phase === 'results' || f()) return true; await pause(40); } throw new Error(`${tag}: waited too long`); };
const pidOf = (i) => room.S.players[i].id;
const quick = (l, ev, o = {}) => l.dispatchEvent(ev, { bubbles: true, isPrimary: true, pointerId: 1, button: 0, buttons: 1, ...o }, { timeout: 800 }).catch(() => {});
const press = (l) => l.click({ timeout: 1500 }).catch(() => {});
const skipAhead = () => { room.S.deadline = Date.now(); room.arm(); };

const plays = {
  async 'reindeer-race'() {
    const run = (p, ms) => (async () => { while (room.S.phase === 'playing' && !S()?.over) { if (await p.locator('.race-carrot').count()) await quick(p.locator('.race-carrot'), 'pointerdown'); await quick(p.locator('.race-hoof.now'), 'pointerdown'); await p.waitForTimeout(ms); } })();
    const all = pages.map((p, i) => run(p, 60 + i * 22));
    await pause(4000); await snap(a, 'race'); await until(() => S()?.done.length >= 1); await pause(400); await snap(a, 'first-home'); await Promise.all(all);
  },
  async 'santa-snooze'() {
    let last = '', shots = new Set();
    const hold = async (p, on) => quick(p.locator('.snz-btn'), on ? 'pointerdown' : 'pointerup');
    await pause(400);
    await until(() => S()?.santa);
    while (room.S.phase === 'playing' && !S()?.over) {
      const now = S().santa;
      if (now !== last) {
        last = now;
        if (now === 'asleep') for (const p of pages) await hold(p, true);
        if (now === 'awake') { for (const p of pages.slice(1)) await hold(p, false); }
        if (now === 'stirring') { await pause(300); if (!shots.has(now)) await snap(b, 'stirring'); shots.add(now); }
        if (now === 'asleep' && !shots.has(now)) { await pause(900); await snap(b, 'sneaking'); shots.add(now); }
        if (now === 'awake' && !shots.has(now)) { await pause(700); await snap(a, 'caught'); await snap(b, 'frozen'); shots.add(now); }
      }
      await pause(40);
    }
    await pause(500); await snap(b, 'over');
  },
  async 'stocking-stuffer'() {
    await pause(3000);
    const w = +width;
    for (let i = 0; i < 24 && !S()?.over; i++) { for (const [k, p] of pages.entries()) { const x = w * (0.2 + 0.6 * Math.abs(Math.sin(i * 0.7 + k))); await p.mouse.move(x, height * 0.8); if (!i) await p.mouse.down(); } await pause(350); if (i === 6 || i === 22) await snap(a, 'catching'); }
    await until(() => S()?.over); await pause(400); await snap(a, 'over');
  },
  async 'hot-cocoa'() {
    let shot = new Set();
    while (room.S.phase === 'playing') {
      const s = S(); if (!s) break;
      if (s.step === 'pass') {
        const i = pages.findIndex((_, k) => s.mugs.some((m) => m.holder === pidOf(k)));
        if (!shot.has('hold')) { await pause(700); await snap(pages[i], 'got-it'); await snap(pages[(i + 1) % pages.length], 'waiting'); shot.add('hold'); }
        await pause(500); const free = pages[i].locator('.person:not([disabled]), .play button:not([disabled]):not(.stopgame)'); const k = await free.count(); if (k) await press(free.nth(Math.floor(Math.random() * k)));
      } else { if (!shot.has('splat')) { await pause(600); await snap(a, 'splat'); shot.add('splat'); } if (S()?.round > 0) skipAhead(); await pause(150); }
    }
  },
  async 'find-the-elf'() {
    for (let r = 0; r < 7; r++) {
      await until(() => S()?.step === 'find' && S().round === r); await pause(500);
      if (r === 0 || r === 6) await snap(a, `round${r + 1}`);
      const s = S(), t = s.targetIdx, poke = async (p, i) => { const x = await p.locator(`.elf-item[data-i="${i}"]`).boundingBox(); if (x) await p.mouse.click(x.x + x.width / 2, x.y + x.height / 2); };
      if (r === 0) { await poke(a, (t + 3) % s.items.length); await pause(250); await snap(a, 'frozen'); await pause(1600); }
      for (const p of pages) { await poke(p, t); await pause(90); }
      await pause(400); if (S()?.step !== 'reveal') console.log('find: not everyone found it', S()?.found);
      if (r === 0) await snap(a, 'found');
      skipAhead();
    }
  },
  async 'jingle-count'() {
    for (let r = 0; r < 5; r++) {
      await until(() => S()?.step === 'peek' && S().round === r); await pause(500);
      if (r === 0 || r === 4) await snap(a, `peek${r + 1}`);
      skipAhead(); await until(() => S()?.step === 'guess'); await pause(200);
      if (!r) await snap(a, 'guess');
      for (const p of pages) { await p.locator('.jc-slider').fill(String(3 + Math.floor(Math.random() * (5 + r * 5)))); await press(p.getByRole('button', { name: 'Lock it in' })); }
      await until(() => S()?.step === 'reveal'); await pause(700); if (r === 0 || r === 4) await snap(a, 'reveal'); skipAhead();
    }
  },
  async trivia() {
    for (let r = 0; r < 8; r++) {
      await until(() => S()?.step === 'ask' && S().i === r); await pause(350); if (!r) await snap(a, 'question');
      for (const p of pages) await press(p.locator('.tq').nth(Math.floor(Math.random() * 4)));
      await until(() => S()?.step === 'show'); await pause(400); if (!r) await snap(a, 'answer'); skipAhead();
    }
  },
  async 'sketch-off'() {
    for (let r = 0; r < 2; r++) {
      await until(() => S()?.step === 'draw' && S().r === r); await pause(400);
      await Promise.all(pages.map(async (p, k) => {
        const bx = await p.locator('.sk-canvas').boundingBox(), at = (x, y) => [bx.x + x * bx.width, bx.y + y * bx.height];
        const loop = async (cx, cy, rad, col) => { await press(p.locator('.sk-canvas ~ * button, .play button[aria-label]').nth(0)); await p.locator('button[style*=background]').nth(col).click({ timeout: 800 }).catch(() => {}); await p.mouse.move(...at(cx + rad, cy)); await p.mouse.down(); for (let t = 0; t <= 6.4; t += 0.5) await p.mouse.move(...at(cx + rad * Math.cos(t), cy + rad * Math.sin(t) * 0.9)); await p.mouse.up(); };
        await loop(0.5, 0.68, 0.22, (k * 2 + 5) % 9); await loop(0.5, 0.36, 0.14, (k + 1) % 9); await loop(0.45, 0.33, 0.015, 7); await loop(0.55, 0.33, 0.015, 7);
        if (!k && !r) await snap(a, 'drawing');
        await press(p.getByRole('button', { name: 'Done', exact: true }));
      }));
      await until(() => S()?.step === 'vote'); await pause(500); if (!r) await snap(a, 'gallery');
      for (const [k, p] of pages.entries()) { const e = S()?.gallery?.findIndex((x) => x.pid !== pidOf(k)) ?? 0; await press(p.locator('.play button:has(canvas)').nth(e)); await pause(150); if (!k && !r) await snap(a, 'enlarged'); await press(p.getByRole('button', { name: 'Vote for this one' })); }
      await until(() => S()?.step === 'reveal'); await pause(700); if (!r) await snap(a, 'winner'); skipAhead();
    }
  },
  async 'elf-impostor'() {
    await pause(500); const im = pages.findIndex((_, k) => S().impostor === pidOf(k)), cv = (im + 1) % pages.length;
    await snap(pages[cv], 'card'); await quick(pages[cv].locator('.ei-card'), 'pointerdown'); await pause(200); await snap(pages[cv], 'word'); await quick(pages[cv].locator('.ei-card'), 'pointerup');
    await quick(pages[im].locator('.ei-card'), 'pointerdown'); await pause(200); await snap(pages[im], 'impostor-card'); await quick(pages[im].locator('.ei-card'), 'pointerup');
    for (const p of pages) { await quick(p.locator('.ei-card'), 'pointerdown'); await pause(60); await quick(p.locator('.ei-card'), 'pointerup'); await press(p.getByRole('button', { name: 'Got it' })); }
    await until(() => S()?.step === 'clues'); let first = true;
    while (S()?.step === 'clues') { const s = S(), i = pages.findIndex((_, k) => s.turns[s.ti] === pidOf(k)); await pause(250); if (first) { await snap(pages[i], 'my-clue'); await snap(pages[(i + 1) % pages.length], 'their-clue'); first = false; } await press(pages[i].getByRole('button', { name: 'Said it' })); await pause(100); }
    await pause(300); await snap(a, 'vote');
    for (const [k, p] of pages.entries()) await press(p.locator('.person', { hasText: c.names[k === im ? cv : im] }));
    await until(() => S()?.step === 'suspense'); await pause(300); await snap(a, 'suspense');
    await until(() => S()?.step === 'steal'); await pause(400); await snap(pages[im], 'steal'); await snap(pages[cv], 'steal-others');
    await press(pages[im].locator('.ei-choice').first()); await until(() => S()?.step === 'reveal'); await pause(600); await snap(a, 'reveal'); skipAhead();
  },
  async charades() {
    let first = true;
    while (room.S.phase === 'playing') {
      const s = S(); if (!s) break;
      const g = pages.findIndex((_, k) => s.turns[s.ti].includes(pidOf(k))), act = (g + 1) % pages.length;
      const actor = pages.find((_, k) => !s.turns[s.ti].includes(pidOf(k)));
      if (s.step === 'ready') { await pause(300); if (first) { await snap(pages[g], 'guesser-ready'); await snap(actor, 'actor-ready'); } await press(actor.getByRole('button', { name: 'Start turn' })); await until(() => S()?.step !== 'ready'); }
      if (S()?.step === 'play') { await pause(300); if (first) { await snap(pages[g], 'guesser'); await snap(actor, 'actor'); } const k = 1 + Math.floor(Math.random() * 4); for (let i = 0; i < k; i++) { await pause(800); await press(actor.getByRole('button', { name: /They got it/ })); } skipAhead(); await until(() => S()?.step === 'summary'); }
      if (S()?.step === 'summary') { await pause(400); if (first) await snap(a, 'summary'); first = false; skipAhead(); await pause(200); }
    }
  },
  async 'who-said-that'() {
    const lines = ['Nap until New Year', 'Hire more elves, obviously', 'Socks. Damp ones.', 'Give the reindeer a raise', 'Eat every single cookie', 'Turn the heating up', 'Wear pajamas all day', 'Give everyone a moose', 'Slide down my own chimney', 'Swap all the labels', 'Call in sick', 'Paint the sleigh gold'];
    while (room.S.phase === 'playing') {
      const s = S(); if (!s) break;
      if (s.step === 'write') { await pause(300); if (!s.qi) await snap(a, 'write'); for (const [k, p] of pages.slice(0, 12).entries()) { await p.locator('.ws-input').fill(lines[(k + s.qi * 5) % 12]); if (!k && !s.qi) await snap(a, 'typed'); await press(p.locator('.play button[type=submit]')); } await until(() => S()?.step !== 'write'); }
      if (S()?.step === 'guess') {
        await pause(400); const au = S().entries[S().ei].pid, ai = pages.findIndex((_, k) => pidOf(k) === au);
        if (!s.qi && S().ei === 0) { await snap(pages[(ai + 1) % pages.length], 'guess'); await snap(pages[ai], 'mine'); }
        for (const [k, p] of pages.entries()) if (k !== ai) await press(p.locator('.person:not([disabled])').nth(Math.floor(Math.random() * (pages.length - 1))));
        await until(() => S()?.step !== 'guess'); await pause(500); if (!s.qi && S()?.ei === 0) await snap(a, 'reveal'); skipAhead(); await pause(200);
      } else await pause(50);
    }
  },
  async 'frosty-five'() {
    const word = S().word, type = async (p, w) => { for (const ch of w) await press(p.locator('.ff-key', { hasText: new RegExp(`^${ch}$`) })); await press(p.locator('.ff-key.go')); await pause(150); };
    await type(a, 'STARE'); await type(a, 'CLOUD'); for (const p of pages.slice(1)) await type(p, 'BRAIN');
    await a.locator('.ff-key', { hasText: /^H$/ }).click(); await pause(900); await snap(a, 'guessing');
    await press(a.locator('.ff-key.go')); await pause(150); await snap(a, 'too-short'); await press(a.locator('.ff-key.del'));
    await type(a, word); await pause(1500); await snap(a, 'solved'); for (const p of pages.slice(1)) await type(p, word);
    await until(() => S()?.step === 'end'); await pause(700); await snap(b, 'end');
  },
};

for (const g of GAMES) {
  if (only && !only.split(',').includes(g.id)) continue;
  if (pages.length < g.min || pages.length > g.max) continue;
  tag = String(GAMES.indexOf(g) + 1).padStart(2, '0') + '-' + g.id; n = 0;
  const began = Date.now();
  try {
    await begin(c, g.name, g.id === 'elf-impostor' ? { opt: 'One quick round' } : {});
    await until(() => room.S.phase === 'playing'); await a.waitForSelector('.play'); await pause(250);
    await plays[g.id]();
    await a.waitForSelector('.results', { timeout: 70_000 }); await pause(900); await snap(a, 'results');
    console.log('ok', g.id, Math.round((Date.now() - began) / 1000) + 's', JSON.stringify(room.S.results.rows.map((r) => r.detail)));
  } catch (e) { console.log('FAILED', g.id, e.message.split('\n')[0]); await snap(a, 'FAILED'); }
}
console.log('problems:', c.problems);
await c.close();
