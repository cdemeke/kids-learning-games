// Plays the real thing in several phone-sized browsers and takes pictures.
// node tools/shoot.mjs <outDir> [width height]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from '../server/node.js';

export async function open(n = 4, { width = 390, height = 844 } = {}) {
  const { server, rooms } = createServer();
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ channel: 'chrome' });
  const problems = [];
  const names = ['Micky', 'Nana', 'Theo', 'Penny', 'Uncle Joe', 'Priya', 'Sam', 'Grandpa', 'Lena', 'Max', 'Ada', 'Tom', 'Zoe', 'Ben', 'Ruth', 'Eli'];
  const pages = [];
  let url = base;
  for (let i = 0; i < n; i++) {
    const c = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: width < 800 });
    const p = await c.newPage();
    p.on('pageerror', (e) => problems.push(`${names[i]}: ${e.message}`));
    p.on('console', (m) => { if (m.type() === 'error') problems.push(`${names[i]}: ${m.text()}`); });
    p.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
    await p.goto(url);
    if (!i) { pages.home = p; pages.push(p); await p.waitForSelector('.game'); if (pages.onHome) await pages.onHome(p); await p.getByRole('button', { name: 'Start a party' }).click(); await p.waitForURL(/\/[A-Z]{4}$/); url = p.url(); } else pages.push(p);
    await p.fill('#name', names[i]);
    await p.getByRole('button', { name: "I'm in" }).click();
    await p.waitForSelector('.lobby');
  }
  const room = [...rooms.values()][0];
  return { pages, room, base, browser, problems, names, close: async () => { await browser.close(); server.closeAllConnections?.(); server.close(); } };
}

export async function begin(ctx, name, { opt, start = true } = {}) {
  const [host] = ctx.pages;
  if (ctx.room.S.phase !== 'lobby') { ctx.room.toLobby(); ctx.room.changed(); await host.waitForSelector('.lobby'); }
  await host.locator('.game', { hasText: name }).click();
  await host.waitForSelector('.ready');
  if (opt) await host.locator('.opt', { hasText: opt }).click();
  if (start) await host.getByRole('button', { name: 'Start anyway' }).click();
}
