// npm run test:carrier [-- <screenshot folder>]
// Plays Carrier Landing in the installed Google Chrome, from a local server with
// no network: every staged scene on desktop and phone (and the low quality
// tier), a device without half-float targets, a lost and restored graphics
// context, keyboard focus and turning the screen while paused, HUD spacing on
// four phone sizes, the plane in frame on deck, a real keyboard landing, autopilot landings, tilt steering both ways up, the frame
// rate in flight and the resolution scaler.
import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SHOTS = process.argv[2] || await mkdtemp(join(tmpdir(), 'carrier-shots-'));
await mkdir(SHOTS, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
    const file = normalize(join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    try {
        if (!file.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep) || !(await stat(file)).isFile()) throw new Error('not found');
    } catch {
        res.writeHead(404).end();
        return;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const ORIGIN = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'].filter((a) => process.platform === 'darwin' || a !== '--use-angle=metal') });
const failures = [];

const DESKTOP = { name: 'desktop', viewport: { width: 1600, height: 900 } };
const PORTRAIT = { name: 'portrait', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
const LANDSCAPE = { name: 'landscape', viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };

async function open({ name, query = '', init, ...options }) {
    const context = await browser.newContext(options);
    if (init) await context.addInitScript(init);
    const page = await context.newPage();
    page.on('pageerror', (e) => failures.push(`${name}: ${e.message}`));
    page.on('console', (m) => {
        if (m.type() === 'error') failures.push(`${name}: ${m.text()}`);
    });
    page.on('request', (r) => {
        if (!r.url().startsWith(ORIGIN) && !/^(data|blob):/.test(r.url())) failures.push(`${name}: external request ${r.url()}`);
    });
    page.on('response', (r) => {
        if (r.status() >= 400) failures.push(`${name}: ${r.status()} ${r.url()}`);
    });
    await page.goto(`${ORIGIN}carrier-landing.html?debug${query}`);
    await page.waitForFunction(() => window.__carrier && document.getElementById('loading').hidden, null, { timeout: 60000 });
    return page;
}

const state = (page) => page.evaluate(() => window.__carrier.state());

/* ---------- every staged scene, three screen shapes ---------- */
const SCENES = ['menu', 'far', 'mid', 'final', 'over-stern', 'touchdown', 'rollout', 'stopped', 'splash', 'results'];
for (const device of [DESKTOP, PORTRAIT, LANDSCAPE]) {
    const page = await open(device);
    for (const scene of SCENES) {
        await page.evaluate((name) => window.__carrier.scene(name), scene);
        await page.waitForTimeout(350);
        await page.screenshot({ path: join(SHOTS, `${device.name}-${scene}.png`) });
    }
    // Nothing may scroll the page sideways.
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${device.name} overflows`);
    if (device === DESKTOP) {
        for (let mission = 1; mission < 5; mission++) {
            await page.evaluate((m) => window.__carrier.setMission(m), mission);
            for (const scene of ['mid', 'final', 'stopped']) {
                await page.evaluate((name) => window.__carrier.scene(name), scene);
                await page.waitForTimeout(350);
                await page.screenshot({ path: join(SHOTS, `${device.name}-mission${mission + 1}-${scene}.png`) });
            }
        }
    }
    await page.context().close();
    console.log(`screens: ${device.name} done`);
}

/* ---------- the low quality tier, built low from the first frame ---------- */
for (const device of [DESKTOP, LANDSCAPE, PORTRAIT]) {
    const page = await open({ ...device, query: '&tier=low' });
    assert.equal((await state(page)).tier, 'low');
    for (const [mission, scene] of [[0, 'far'], [0, 'final'], [0, 'stopped'], [3, 'final'], [4, 'final']]) {
        await page.evaluate(([m, name]) => { window.__carrier.setMission(m); window.__carrier.scene(name); }, [mission, scene]);
        await page.waitForTimeout(350);
        await page.screenshot({ path: join(SHOTS, `low-${device.name}-mission${mission + 1}-${scene}.png`) });
    }
    await page.context().close();
}
console.log('screens: low tier done');

/* ---------- a device that cannot draw into half-float targets ---------- */
{
    // The extensions are really taken away, so any half-float target that was
    // still made would fail.
    const page = await open({
        ...DESKTOP, name: 'no-half-float', init: () => {
            const proto = WebGL2RenderingContext.prototype, get = proto.getExtension, list = proto.getSupportedExtensions;
            const gone = /color_buffer_(half_)?float/;
            proto.getExtension = function (name) { return gone.test(name) ? null : get.call(this, name); };
            proto.getSupportedExtensions = function () { return list.call(this).filter((name) => !gone.test(name)); };
        }
    });
    for (const [mission, scene] of [[0, 'final'], [0, 'stopped'], [3, 'final']]) {
        await page.evaluate(([m, name]) => { window.__carrier.setMission(m); window.__carrier.scene(name); }, [mission, scene]);
        await page.waitForTimeout(350);
        await page.screenshot({ path: join(SHOTS, `nohdr-mission${mission + 1}-${scene}.png`) });
    }
    const error = await page.evaluate(() => document.getElementById('view').getContext('webgl2').getError());
    assert.equal(error, 0, `GL error ${error} without half-float targets`);
    await page.context().close();
    console.log('screens: no half-float done');
}

/* ---------- the graphics context goes and comes back ---------- */
{
    const page = await open({ ...DESKTOP, name: 'context-restore' });
    const noise = [];
    page.on('console', (m) => /GL_|WebGL:|does not belong/.test(m.text()) && !/CONTEXT_LOST|context lost|Context (Lost|Restored)/i.test(m.text()) && noise.push(m.text()));
    await page.evaluate(() => window.__carrier.scene('final'));
    await page.evaluate(async () => {
        const lose = document.getElementById('view').getContext('webgl2').getExtension('WEBGL_lose_context');
        const view = document.getElementById('view');
        const heard = (name) => new Promise((resolve, reject) => {
            view.addEventListener(name, () => setTimeout(resolve, 100), { once: true });
            setTimeout(() => reject(new Error(`no ${name}`)), 10000);
        });
        const lost = heard('webglcontextlost');
        lose.loseContext();
        await lost;
        const restored = heard('webglcontextrestored');
        lose.restoreContext();
        await restored;
    });
    await page.evaluate(() => { window.__carrier.setMission(1); window.__carrier.scene('final'); });
    await page.setViewportSize({ width: 1200, height: 700 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(SHOTS, 'restored-final.png') });
    assert.deepEqual(noise, [], noise.slice(0, 3).join('\n'));
    await page.context().close();
    console.log('context restore: ok');
}

/* ---------- going round again puts the Ace lever back ---------- */
{
    const page = await open({ ...DESKTOP, name: 'ace-retry' });
    for (const key of ['Space', 'KeyE']) {
        await page.evaluate(() => {
            window.__carrier.setMission(0);
            window.__carrier.setHelp('ace');
            window.__carrier.start();
            // Fly past the ship, high, to where going round is offered.
            window.__carrier.step(0.1, { pitch: 1, throttle: 1 });
            for (let i = 0; i < 90 && !window.__carrier.state().canGoAround; i++) window.__carrier.step(0.5, { pitch: 0.45, throttle: 0.7 });
        });
        assert.equal((await state(page)).canGoAround, true, 'a missed pass offers another go');
        await page.keyboard.down(key);
        await page.evaluate(() => window.__carrier.step(1.2));
        await page.keyboard.up(key);
        const left = (await state(page)).throttle;
        assert.ok(key === 'Space' ? left < 0.1 : left > 0.9, `${key} left the power at ${left}`);
        await page.locator('#goaround').click();
        await page.evaluate(() => window.__carrier.step(1.5));
        const { throttle } = await state(page);
        assert.ok(throttle > 0.42 && throttle < 0.48, `${key}: power after going round is ${throttle}`);
    }
    await page.context().close();
    console.log('ace retry: ok');
}

/* ---------- keyboard focus, and turning the screen while paused ---------- */
{
    const page = await open({ ...DESKTOP, name: 'focus' });
    const focused = () => page.evaluate(() => document.activeElement?.id);
    await page.locator('[data-help="pilot"]').click();
    assert.equal(await focused(), 'fly', 'picking a level leaves Enter ready to fly');
    await page.locator('[data-help="rookie"]').click();
    await page.keyboard.press('Enter');
    assert.equal((await state(page)).screen, 'playing');
    await page.keyboard.press('KeyP');
    assert.equal(await focused(), 'resume', 'pause offers Keep flying');
    await page.keyboard.press('Space');
    assert.equal((await state(page)).screen, 'playing', 'Space presses the focused button');
    await page.locator('#pause-btn').click();
    await page.keyboard.press('Enter');
    assert.equal((await state(page)).screen, 'playing', 'Enter presses it too');
    await page.keyboard.press('KeyP');
    const wide = (await state(page)).aspect;
    await page.setViewportSize({ width: 600, height: 900 });
    await page.waitForTimeout(400);
    const turned = await state(page);
    assert.equal(turned.screen, 'paused');
    assert.ok(wide > 1.5 && Math.abs(turned.aspect - 600 / 900) < 0.01, `camera still ${turned.aspect} after turning`);
    await page.screenshot({ path: join(SHOTS, 'paused-turned.png') });
    await page.context().close();
    console.log('focus and paused turn: ok');
}

/* ---------- nothing overlaps on phones, and the deck view holds the plane ---------- */
{
    const page = await open(LANDSCAPE);
    for (const [width, height] of [[844, 390], [667, 375], [390, 844], [360, 740]]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => window.__carrier.scene('final'));
        await page.waitForTimeout(300);
        const bad = await page.evaluate(() => {
            // Show the two buttons that only come and go, so they are measured too.
            const extra = ['recentre', 'goaround'].map((id) => document.getElementById(id));
            extra.forEach((el) => { el.hidden = false; });
            // And the longest notice, as it shows in flight.
            const toast = document.getElementById('toast');
            toast.style.transition = 'none';
            toast.textContent = 'Tilt stopped sending. Use the touch stick instead.';
            toast.classList.add('show');
            const top = ['.home', '#title-chip', '#recentre', '#mute', '#pause-btn'];
            const boxes = [...top, '#ball', '#chevron', '#callout', '#stick', '#throttle', '#gauge', '#goaround', '#toast']
                .map((q) => ({ q, r: document.querySelector(q).getBoundingClientRect() }));
            const found = [];
            boxes.forEach((a, i) => {
                if (!a.r.width || a.r.left < 0 || a.r.top < 0 || a.r.right > innerWidth || a.r.bottom > innerHeight) found.push(`${a.q} is missing or off screen`);
                for (const b of boxes.slice(i + 1)) {
                    const gap = Math.max(Math.max(a.r.left, b.r.left) - Math.min(a.r.right, b.r.right), Math.max(a.r.top, b.r.top) - Math.min(a.r.bottom, b.r.bottom));
                    // Buttons sharing the top row may sit closer.
                    if (gap < (top.includes(a.q) && top.includes(b.q) ? 6 : 12)) found.push(`${a.q} to ${b.q}: ${Math.round(gap)} px`);
                }
            });
            extra.forEach((el) => { el.hidden = true; });
            toast.classList.remove('show');
            return found;
        });
        assert.deepEqual(bad, [], `${width}x${height}: ${bad.join(', ')}`);
    }
    await page.context().close();
    console.log('spacing: ok on four phone sizes');
}
for (const device of [DESKTOP, PORTRAIT, LANDSCAPE]) {
    const page = await open(device);
    for (const scene of ['over-stern', 'touchdown', 'rollout', 'stopped']) {
        await page.evaluate((name) => window.__carrier.scene(name), scene);
        const { frame } = await state(page);
        const margin = Math.min(frame.left, frame.top, 1 - frame.right, 1 - frame.bottom);
        assert.ok(margin >= 0.06, `${device.name} ${scene}: plane only ${(margin * 100).toFixed(1)}% from the edge`);
    }
    await page.context().close();
}
console.log('framing on deck: ok');

/* ---------- frame rate in flight ---------- */
async function frameRate(page, seconds) {
    return page.evaluate((s) => new Promise((resolve) => {
        const times = [];
        const frame = (now) => {
            times.push(now);
            if (now - times[0] < s * 1000) return requestAnimationFrame(frame);
            const gaps = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
            resolve({
                average: (gaps.length * 1000) / (times.at(-1) - times[0]),
                slowest5pc: 1000 / gaps[Math.floor(gaps.length * 0.95)]
            });
        };
        requestAnimationFrame(frame);
    }), seconds);
}

for (const device of [DESKTOP, { ...DESKTOP, name: 'retina', deviceScaleFactor: 2 }, PORTRAIT]) {
    const page = await open(device);
    const gpu = await page.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl2');
        const info = gl.getExtension('WEBGL_debug_renderer_info');
        return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown';
    });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(1500);
    const fps = await frameRate(page, 6);
    const s = await state(page);
    assert.equal(s.state, 'flying');
    console.log(`fps: ${device.name} average ${fps.average.toFixed(1)}, slowest 5% ${fps.slowest5pc.toFixed(1)}, ` +
        `tier ${s.tier}, render scale ${s.resolution.toFixed(2)}, ${s.calls} draw calls, ${s.triangles} triangles (${gpu})`);
    // A software renderer (CI without a GPU) says nothing about real speed.
    if (!/swiftshader|llvmpipe|software/i.test(gpu)) assert.ok(fps.average > 30, `${device.name} only ${fps.average.toFixed(1)} fps`);
    await page.context().close();
}

/* ---------- slow frames drop the render resolution, and it still draws ---------- */
{
    const page = await open({ ...DESKTOP, name: 'slow' });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    const width = () => page.evaluate(() => document.getElementById('view').width);
    const full = await width();
    const scale = await page.evaluate(() => window.__carrier.load(40, 200));
    assert.ok(scale < 0.8 && scale >= 0.55, `resolution scale ${scale}`);
    await page.waitForTimeout(400);
    const small = await width();
    assert.ok(small < full * 0.8, `canvas ${full} -> ${small}`);
    await page.screenshot({ path: join(SHOTS, 'desktop-scaled-down.png') });
    console.log(`resolution scaler: ${full} px wide -> ${small} px at scale ${scale.toFixed(2)}`);
    await page.context().close();
}

/* ---------- a whole landing on the real keyboard and the real loop ---------- */
{
    const page = await open(DESKTOP);
    const hold = async (key, ms) => {
        await page.keyboard.down(key);
        await page.waitForTimeout(ms);
        await page.keyboard.up(key);
    };
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__carrier.state().screen === 'playing');

    await page.keyboard.press('KeyP');
    assert.equal((await state(page)).screen, 'paused');
    const held = (await state(page)).z;
    await page.waitForTimeout(400);
    assert.equal((await state(page)).z, held, 'paused flight keeps still');
    await page.keyboard.press('KeyP');
    assert.equal((await state(page)).screen, 'playing');

    await hold('ArrowRight', 700);
    assert.ok((await state(page)).bank > 0.1, 'right arrow banks right');
    // Held until it answers, so a slow machine has time to.
    await page.keyboard.down('ArrowLeft');
    await page.waitForFunction(() => window.__carrier.state().bank < -0.05, null, { timeout: 10000, polling: 50 });
    await page.keyboard.up('ArrowLeft');
    assert.ok((await state(page)).bank < 0, 'left arrow banks left');
    const before = (await state(page)).pitch;
    await hold('ArrowDown', 700);
    assert.ok((await state(page)).pitch > before, 'down arrow raises the nose');
    assert.equal(await page.evaluate(() => scrollY), 0);

    await page.keyboard.press('KeyR');
    assert.ok((await state(page)).z > 700, 'R starts again');

    // Rookie help brings it home hands off, but three stars need a player.
    await page.waitForFunction(() => window.__carrier.state().screen === 'results', null, { timeout: 120000, polling: 250 });
    const s = await state(page);
    assert.equal(s.outcome, 'landed', `real-time landing ended ${s.outcome} ${s.fail}`);
    assert.equal(s.result.stars, 2, `hands off scored ${s.result.score}`);
    console.log(`hands-off flight: landed, score ${s.result.score}, ${s.result.stars} stars, wire ${s.wire}`);
    await page.screenshot({ path: join(SHOTS, 'played-results.png') });
    const best = await page.evaluate(() => JSON.parse(localStorage.getItem('carrierLanding.v1') || '{}').best);
    assert.ok(best?.rookie?.calm?.score > 0, 'best score saved under its help level');

    /* ---------- the autopilot, stepped, on every mission ---------- */
    for (let mission = 0; mission < 5; mission++) {
        const end = await page.evaluate((m) => {
            const c = window.__carrier;
            c.setMission(m);
            c.setHelp('pilot');
            c.start();
            for (let i = 0; i < 300 && c.state().screen !== 'results'; i++) c.step(0.5, 'auto');
            return c.state();
        }, mission);
        assert.equal(end.outcome, 'landed', `mission ${mission + 1} autopilot ended ${end.outcome} ${end.fail}`);
        console.log(`autopilot mission ${mission + 1}: score ${end.result.score}, ${end.result.stars} stars`);
    }

    // And a miss ends in a splash with a way back.
    const wet = await page.evaluate(() => {
        const c = window.__carrier;
        c.setMission(0);
        c.setHelp('ace');
        c.start();
        for (let i = 0; i < 300 && c.state().screen !== 'results'; i++) c.step(0.5, { pitch: -1, throttle: 0.4 });
        return c.state();
    });
    assert.equal(wet.outcome, 'splash');
    await page.screenshot({ path: join(SHOTS, 'played-splash-results.png') });
    await page.context().close();
}

/* ---------- tilt to fly ---------- */
const tipper = (page) => (beta, gamma, ms) => page.evaluate(async ([b, g, time]) => {
    const end = performance.now() + time;
    do {
        dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: b, gamma: g }));
        await new Promise((r) => setTimeout(r, 30));
    } while (performance.now() < end);
}, [beta, gamma, ms]);
{
    const page = await open(PORTRAIT);
    const tip = tipper(page);

    await page.locator('#tilt').tap();
    await tip(45, 0, 300);
    assert.equal((await state(page)).tilt.on, true, 'tilt turns on');
    await page.locator('#fly').tap();
    await tip(45, 0, 300);
    await tip(45, 40, 1200);
    let s = await state(page);
    assert.ok(s.tilt.roll > 0.4 && s.bank > 0.15, `tipping right banks right (${s.tilt.roll}, ${s.bank})`);
    await tip(45, -40, 1500);
    s = await state(page);
    assert.ok(s.tilt.roll < -0.4 && s.bank < -0.1, 'tipping left banks left');
    await tip(65, 0, 800);
    assert.ok((await state(page)).tilt.pitch > 0.4, 'top of the phone toward you is nose up');
    await page.screenshot({ path: join(SHOTS, 'played-tilt.png') });
    assert.equal(await page.locator('#stick').isVisible(), false, 'no stick while tilt works');

    // Held sideways, gravity must still point down the screen.
    const sideways = await page.evaluate(async () => {
        const { screenGravity } = await import('./assets/carrier-landing/tilt.js');
        return [screenGravity(0, -90, 90), screenGravity(0, 90, 270)];
    });
    for (const [x, y] of sideways) assert.ok(Math.abs(x) < 1e-6 && Math.abs(y + 1) < 1e-6, `sideways gravity ${x}, ${y}`);
    await page.context().close();
    console.log('tilt: ok');
}

/* ---------- tilt held sideways: screen turned 90 degrees ---------- */
{
    const page = await open({ ...LANDSCAPE, name: 'tilt-landscape' });
    await page.evaluate(() => Object.defineProperty(screen.orientation, 'angle', { get: () => 90, configurable: true }));
    const tip = tipper(page);
    await page.locator('#tilt').tap();
    await tip(0, -45, 300);
    await page.locator('#fly').tap();
    await tip(0, -45, 400);
    await tip(30, -45, 1200);
    let s = await state(page);
    assert.ok(s.tilt.roll > 0.4 && s.bank > 0.15, `sideways: right side down banks right (${s.tilt.roll}, ${s.bank})`);
    await page.screenshot({ path: join(SHOTS, 'played-tilt-landscape.png') });
    await tip(-30, -45, 1500);
    s = await state(page);
    assert.ok(s.tilt.roll < -0.4 && s.bank < -0.1, 'sideways: left side down banks left');
    await page.context().close();
    console.log('tilt, landscape: ok');
}

/* ---------- tilt with no sensor says so and leaves the stick working ---------- */
{
    const page = await open(PORTRAIT);
    await page.locator('#tilt').tap();
    await page.waitForFunction(() => /touch stick/.test(document.getElementById('toast').textContent), null, { timeout: 5000 });
    assert.equal((await state(page)).tilt.on, false);
    await page.context().close();
    console.log('tilt without a sensor: ok');
}

await browser.close();
server.close();
assert.deepEqual(failures, [], failures.join('\n'));
console.log(`Carrier Landing checks passed. Screenshots: ${SHOTS}`);
