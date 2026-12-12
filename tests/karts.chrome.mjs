// npm run test:karts — uses the installed Google Chrome. No network or server.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] });
const failures = [];
async function openGame(mobile = false) {
    const page = await browser.newPage({
        viewport: mobile ? { width: 375, height: 760 } : { width: 1231, height: 710 },
        hasTouch: mobile,
        isMobile: mobile,
    });
    page.on('pageerror', (e) => failures.push(e.message));
    page.on('console', (m) => {
        if (m.type() === 'error') failures.push(m.text());
    });
    const origin = 'https://karts.test/';
    const types = {
        '.html': 'text/html',
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.woff2': 'font/woff2',
        '.webp': 'image/webp',
    };
    await page.route('**/*', async (route) => {
        const url = route.request().url();
        if (!url.startsWith(origin)) {
            failures.push(url);
            return route.abort();
        }
        const file = url.slice(origin.length);
        if (file === 'kart-racer.html') {
            // Run the production simulation at 60 Hz without waiting for GPU
            // presentation. The harness exists only in this intercepted page.
            const html = await readFile(file, 'utf8');
            return route.fulfill({
                contentType: 'text/html',
                body: html.replace(
                    'renderer.setAnimationLoop(() => {',
                    `
                window.test = {renderer, readInput, renderRace, Sfx, BIND, quitToMenu,
                    advance(n){
                        for(let i=0;i<n && !race.paused && !race.resultsShown;i++) {
                            stepRace(1/60);
                            for (const k in pressed) delete pressed[k];
                        }
                    }
                };
                renderer.setAnimationLoop(() => {
                    if (race) return;
            `,
                ),
            });
        }
        return route.fulfill({ path: file, contentType: types[extname(file)] });
    });
    await page.addInitScript(() => {
        window.enginePans = [];
        const pan = AudioContext.prototype.createStereoPanner;
        AudioContext.prototype.createStereoPanner = function () {
            const node = pan.call(this);
            window.enginePans.push(node);
            return node;
        };
        let seed = 781;
        Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    });
    await page.goto(origin + 'kart-racer.html');
    await page.waitForFunction(() => window.test);
    return page;
}
try {
    const page = await openGame();
    const comet = page.locator('#swatches [aria-label="Pink Comet"]');
    await comet.click();
    assert.equal(await page.textContent('#preview-name'), 'Pink Comet');
    assert.equal(await comet.getAttribute('aria-pressed'), 'true');
    await page.click('#swatches [aria-label="Red Rocket"]');
    assert.equal(await comet.getAttribute('aria-pressed'), 'false');
    await page.click('#quality');
    await page.click('#seg-laps [data-v="5"]');
    await page.click('[data-players="2"]');
    await page.keyboard.press('s');
    await page.keyboard.press('s');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('w');
    await page.keyboard.press('ArrowUp');
    await page.waitForSelector('#tracks.show');
    await page.hover('.track-card:first-child');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.textContent('#course-name'), 'Desert Dash');
    assert.match(await page.textContent('#course-stats'), /5 laps/);
    await page.click('.track-card:nth-child(4)');
    await page.evaluate(() => test.advance(282));
    assert.deepEqual(await page.evaluate(() => [__kart.settings.quality, ...__kart.race.humans.map((r) => r.assist)]), [
        'Medium',
        2,
        1,
    ]);
    assert.equal(await page.locator('.assist-tag').count(), 2);
    await page.keyboard.press('ArrowRight');
    await page.evaluate(() => test.advance(1));
    assert.equal(await page.evaluate(() => __kart.race.humans[0].boostCd), 0);
    await page.keyboard.press('q');
    await page.evaluate(() => test.advance(1));
    assert.equal(await page.evaluate(() => __kart.race.humans[0].boostCd), 5.5);
    // Read both halves after post-processing, in the same frame.
    const views = await page.evaluate(() => {
        test.renderRace();
        const gl = test.renderer.getContext(),
            pixels = new Uint8Array(4);
        return [0, 1].map((i) => {
            const colors = new Set();
            for (let j = 1; j < 16; j++) {
                gl.readPixels(
                    Math.floor((gl.drawingBufferWidth * (i + 0.5)) / 2),
                    Math.floor((gl.drawingBufferHeight * j) / 16),
                    1,
                    1,
                    gl.RGBA,
                    gl.UNSIGNED_BYTE,
                    pixels,
                );
                colors.add(pixels.join());
            }
            return colors.size;
        });
    });
    assert(views.every((n) => n > 4));
    assert(
        await page.evaluate(
            () => document.querySelector('#minimap').getContext('2d').getImageData(170, 170, 1, 1).data[3] > 0,
        ),
    );
    assert.deepEqual(
        await page.evaluate(() => window.enginePans.slice(0, 2).map((p) => Math.round(p.pan.value * 10) / 10)),
        [-0.6, 0.6],
    );
    await page.keyboard.press('p');
    for (const button of ['#pause-sound', '#pause-music']) {
        const initial = await page.textContent(button);
        await page.click(button);
        assert.notEqual(await page.textContent(button), initial);
        await page.click(button);
        assert.equal(await page.textContent(button), initial);
    }
    const before = await page.evaluate(() => __kart.race.time);
    await page.evaluate(() => test.advance(60));
    assert.equal(await page.evaluate(() => __kart.race.time), before);
    await page.click('#p-restart');
    assert.deepEqual(await page.evaluate(() => [__kart.race.time, __kart.race.projectiles.length, __kart.race.state]), [
        0,
        0,
        'countdown',
    ]);
    await page.keyboard.press('Escape');
    await page.click('#p-quit');
    await page.reload();
    await page.waitForFunction(() => window.test);
    assert.deepEqual(
        await page.evaluate(() => [__kart.settings.laps, __kart.settings.track, ...__kart.settings.assist]),
        [5, 3, 2, 1],
    );

    // Manual rocket start with the alternate bindings. Check boost and drift
    // independently from the assist controller.
    await page.evaluate(() => {
        Object.assign(__kart.settings, { players: 1, assist: [0, 0], cpus: 0 });
        __kart.startRace(0);
        test.advance(209);
    });
    await page.keyboard.down('ArrowUp');
    await page.evaluate(() => test.advance(80));
    assert(await page.evaluate(() => __kart.race.humans[0].boostTime > 0));
    await page.keyboard.down('a');
    await page.keyboard.down('ShiftLeft');
    await page.evaluate(() => test.advance(2));
    assert(await page.evaluate(() => __kart.race.humans[0].drifting));
    await page.keyboard.up('a');
    await page.keyboard.up('ShiftLeft');
    await page.keyboard.up('ArrowUp');
    await page.keyboard.press('.');
    await page.evaluate(() => test.advance(1));
    assert.equal(await page.evaluate(() => __kart.race.humans[0].boostCd), 5.5);

    // Steer Help holds the throttle while the player changes lanes and drifts.
    await page.evaluate(() => {
        Object.assign(__kart.settings, { assist: [1, 0], laps: 2 });
        __kart.startRace(2);
        test.advance(362);
    });
    await page.keyboard.down('ArrowRight');
    await page.keyboard.down('Enter');
    const levels = await page.evaluate(() => {
        const a = __kart.race.humans[0],
            seen = new Set();
        for (let i = 0; i < 230; i++) {
            test.advance(1);
            if (a.drifting) seen.add(a.driftLevel);
        }
        return [...seen];
    });
    assert.deepEqual(levels, [0, 1, 2, 3]);
    await page.keyboard.up('Enter');
    await page.keyboard.up('ArrowRight');
    assert(
        await page.evaluate(() => {
            test.advance(1);
            const h = __kart.race.humans[0];
            return h.boostTime >= 1.49 && h.boostCd === 0 && h.lat > 0;
        }),
    );
    await page.keyboard.press('e');
    assert(
        await page.evaluate(() => {
            test.advance(1);
            if (__kart.race.humans[0].boostCd !== 5.5) return false;
            test.advance(7000);
            return __kart.race.resultsShown && JSON.parse(localStorage.getItem('turboKarts.best'))['snow-2'] > 0;
        }),
    );

    // Every supported key should turbo the Auto-Drive kart, on either side.
    await page.evaluate(() => {
        Object.assign(__kart.settings, { players: 2, assist: [2, 2] });
        __kart.startRace(0);
        test.advance(279);
        for (const [p, bind] of test.BIND.entries())
            for (const code of Object.values(bind).flat()) {
                const [a, b] = [__kart.race.humans[p], __kart.race.humans[1 - p]];
                a.boostCd = b.boostCd = 0;
                const e = new KeyboardEvent('keydown', { code, cancelable: true });
                dispatchEvent(e);
                dispatchEvent(new KeyboardEvent('keyup', { code }));
                test.advance(1);
                if (!e.defaultPrevented || a.boostCd !== 5.5 || b.boostCd !== 0)
                    throw Error(
                        JSON.stringify({
                            code,
                            boost: a.boostCd,
                            other: b.boostCd,
                            spin: a.spin,
                            prevent: e.defaultPrevented,
                            state: __kart.race.state,
                        }),
                    );
            }
    });
    // Five laps, no teleports or checkpoint changes. Continue tapping boosts
    // while racing four competitors on all five circuits.
    for (const players of [1, 2])
        for (let i = 0; i < 5; i++) {
            const result = await page.evaluate(
                ([i, players]) => {
                    Object.assign(__kart.settings, { players, sel: [i, 5], assist: [2, 1], cpus: 4, laps: 5 });
                    __kart.startRace(i);
                    const R = __kart.race,
                        a = R.humans[0];
                    test.advance(270);
                    test.renderRace();
                    if (!a.boostTime) throw Error('Missing automatic rocket start');
                    let drifts = 0,
                        boosts = 0,
                        walls = 0;
                    for (let frame = 0; frame < 60 * 200 && !R.resultsShown; frame++) {
                        if (!a.boostCd && a.spin <= 0 && !a.finished) {
                            dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
                            dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
                        }
                        test.advance(1);
                        if (a.boostCd === 5.5) boosts++;
                        if (a.drifting && !a.finished) drifts++;
                        if (R.humans.some((h) => Math.abs(h.lat) >= R.track.limit)) walls++;
                    }
                    return {
                        name: R.def.id,
                        players,
                        boosts,
                        drifts,
                        walls,
                        finished: R.resultsShown && R.humans.every((h) => h.finished && h.lap === 6),
                        record: JSON.parse(localStorage.getItem('turboKarts.best'))[R.def.id + '-5'],
                    };
                },
                [i, players],
            );
            console.log(result);
            assert(result.finished && result.boosts > 5 && result.drifts && result.walls === 0 && result.record > 0);
        }
    assert.equal(await page.locator('#res-list img').count(), 6);
    await page.click('#res-again');
    assert.equal(await page.evaluate(() => __kart.race.state), 'countdown');
    await page.evaluate(() => test.advance(12000));
    await page.click('#res-next');
    assert.equal(await page.evaluate(() => __kart.race.trackIndex), 0);
    const memories = await page.evaluate(() => {
        __kart.settings.cpus = 0;
        const samples = [];
        for (let j = 0; j < 6; j++) {
            __kart.startRace(3);
            test.advance(20);
            test.renderRace();
            samples.push({ ...test.renderer.info.memory });
        }
        return samples;
    });
    assert.deepEqual(memories[0], memories.at(-1));
    await page.close();

    const phone = await openGame(true);
    await phone.tap('[data-players="1"]');
    await phone.tap('#car-panels .btn');
    await phone.waitForSelector('#tracks.show');
    await phone.tap('.track-card:first-child');
    await phone.evaluate(() => test.advance(350));
    const client = await phone.context().newCDPSession(phone);
    for (const [width, height] of [
        [375, 760],
        [740, 360],
    ]) {
        await phone.setViewportSize({ width, height });
        const touches = [];
        for (const id of ['right', 'drift']) {
            const b = await phone.locator('#t-' + id).boundingBox();
            touches.push({ x: b.x + b.width / 2, y: b.y + b.height / 2, id: touches.length + 1 });
            await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touches });
        }
        const input = await phone.evaluate(() => test.readInput(0));
        assert(input.drift && input.steer === 1);
        await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        assert.equal(await phone.evaluate(() => test.readInput(0).steer), 0);
    }
    await phone.evaluate(() => {
        __kart.settings.assist[0] = 2;
        __kart.startRace(0);
        test.advance(276);
    });
    await phone.touchscreen.tap(112, 185);
    assert.equal(
        await phone.evaluate(() => {
            test.advance(1);
            return __kart.race.humans[0].boostCd;
        }),
        5.5,
    );
    assert.deepEqual(failures, []);
    console.log('Chrome controls, race, rendering and cleanup checks passed.');
} finally {
    await browser.close();
}
