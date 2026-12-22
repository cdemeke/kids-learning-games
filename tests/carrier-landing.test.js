'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../assets/carrier-landing/logic.js');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const HELPS = Object.keys(L.HELP);

// Fly until the flight ends, collecting everything it reports.
function run(flight, pilot, limit = 150) {
    const events = [];
    L.start(flight);
    for (let t = 0; t < limit && flight.state !== 'results'; t += L.STEP) {
        L.step(flight, L.STEP, pilot ? pilot(flight) : {});
        events.push(...flight.events.splice(0));
    }
    return events;
}

// Put a flight just above a spot on the ship.
function place(flight, z, wheels, extra = {}) {
    L.start(flight);
    Object.assign(flight, { z, x: 0, heading: 0, bank: 0, speed: 33, path: -3.5 * L.DEG, pitch: 1 * L.DEG }, extra);
    const deck = L.deckHeight(flight.pose, flight.x, L.clamp(z, L.SHIP.towerZ, L.SHIP.sternZ));
    flight.y = deck + wheels + L.gearDrop(flight.pitch);
    return flight;
}

function until(flight, done, input = {}, limit = 20) {
    const events = [];
    for (let t = 0; t < limit && !done(flight); t += L.STEP) {
        L.step(flight, L.STEP, input);
        events.push(...flight.events.splice(0));
    }
    return events;
}

test('there are five missions, each with its own wind, sea and deck', () => {
    assert.deepEqual(L.MISSIONS.map((m) => m.id), ['calm', 'golden', 'crosswind', 'rolling', 'night']);
    const rolling = L.MISSIONS[3], calm = L.MISSIONS[0];
    assert.ok(rolling.sea > calm.sea && rolling.deck.pitch > calm.deck.pitch);
    assert.ok(Math.abs(L.MISSIONS[2].wind) > 3);
});

test('the sea is repeatable and stays near mean level', () => {
    const waves = L.waveSet(L.MISSIONS[3]);
    for (let i = 0; i < 200; i++) {
        const h = L.waveHeight(waves, i * 7 - 600, i * 3, i * 0.4);
        assert.ok(Number.isFinite(h) && Math.abs(h) < 2.5);
        assert.equal(h, L.waveHeight(waves, i * 7 - 600, i * 3, i * 0.4));
    }
});

test('the same inputs always give the same flight', () => {
    const a = L.createFlight(2, 'pilot'), b = L.createFlight(2, 'pilot');
    run(a, L.autopilot, 20);
    run(b, L.autopilot, 20);
    for (const key of ['x', 'y', 'z', 'speed', 'heading', 'bank']) assert.equal(a[key], b[key], key);
});

test('a flight waits on the start line until started', () => {
    const f = L.createFlight(0, 'rookie');
    L.step(f, L.STEP, { pitch: 1 });
    assert.equal(f.state, 'ready');
    assert.equal(f.z, L.START.z);
});

for (const [index, mission] of L.MISSIONS.entries()) {
    for (const help of HELPS) {
        test(`a steady pilot can land ${mission.name} on ${help}`, () => {
            const f = L.createFlight(index, help);
            const events = run(f, L.autopilot);
            assert.equal(f.outcome, 'landed', `ended ${f.state} ${f.fail || ''} at z=${f.z.toFixed(1)}`);
            assert.ok(f.z - 3 > L.SHIP.towerZ, 'stopped short of the superstructure');
            assert.ok(f.result.score >= 65, `score ${f.result.score}`);
            assert.ok(events.some((e) => e.type === 'touchdown'));
        });
    }

}

test('the ship is close enough to see, and touchdown comes in well under half a minute', () => {
    assert.ok(L.START.z - L.SHIP.sternZ <= 870);
    for (const index of L.MISSIONS.keys()) {
        const f = L.createFlight(index, 'pilot');
        L.start(f);
        let t = 0;
        for (; f.state === 'flying' && t < 100; t += L.STEP) L.step(f, L.STEP, L.autopilot(f));
        assert.ok(t >= 21 && t <= 24.5, `${L.MISSIONS[index].name}: ${t.toFixed(1)} s`);
    }
});

test('down on the stick raises the nose and climbs', () => {
    const up = L.createFlight(0, 'ace'), level = L.createFlight(0, 'ace');
    run(up, () => ({ pitch: 1, throttle: 0.8 }), 3);
    run(level, () => ({ pitch: 0, throttle: 0.8 }), 3);
    assert.ok(up.y > level.y + 3);
    assert.ok(up.pitch > level.pitch);
});

test('banking turns, and letting go levels the wings', () => {
    const f = L.createFlight(0, 'ace');
    L.start(f);
    until(f, () => false, { roll: 1, throttle: 0.45 }, 2);
    assert.ok(f.bank > 25 * L.DEG && f.heading > 0.1 && f.x > L.MISSIONS[0].start.x);
    until(f, () => false, { roll: 0, throttle: 0.45 }, 3);
    assert.ok(Math.abs(f.bank) < 1 * L.DEG);
});

test('flying too slowly makes the plane mush and sink', () => {
    const f = L.createFlight(0, 'ace');
    L.start(f);
    f.y = 200;
    f.speed = 23;
    until(f, (s) => s.stall > 0.2 && s.vy < 0, { pitch: 1, throttle: 0.3 }, 20);
    assert.ok(f.stall > 0.2 && f.vy < 0, `stall ${f.stall} vy ${f.vy}`);
});

test('missing the ship into the sea is a splash, not a landing', () => {
    const f = place(L.createFlight(0, 'ace'), 300, 1, { path: -8 * L.DEG });
    f.y = 3;
    const events = until(f, (s) => s.state === 'results');
    assert.equal(f.outcome, 'splash');
    assert.equal(f.result, null);
    assert.ok(events.some((e) => e.type === 'splash'));
});

test('arriving below the deck bumps the stern', () => {
    const f = place(L.createFlight(0, 'ace'), L.SHIP.sternZ + 1, -2.5, { path: 0 });
    until(f, (s) => s.state !== 'flying');
    assert.equal(f.state, 'crash');
    assert.equal(f.fail, 'ramp');
});

test('the superstructure stops a plane that flies into it', () => {
    const f = place(L.createFlight(0, 'ace'), L.SHIP.towerZ + 12, 3, { path: 0 });
    until(f, (s) => s.state !== 'flying', { pitch: 0.36, throttle: 0.5 });
    assert.equal(f.fail, 'tower');
});

test('the hook catches a wire and stops the plane quickly', () => {
    const f = place(L.createFlight(0, 'pilot'), 52, 0.3);
    const events = until(f, (s) => s.state === 'stopped' || s.state === 'crash');
    assert.equal(f.state, 'stopped');
    assert.ok(f.wire >= 1 && f.wire <= 4);
    assert.ok(events.some((e) => e.type === 'wire'));
});

test('a hard arrival bounces', () => {
    const f = place(L.createFlight(0, 'ace'), 62, 0.1, { path: -13 * L.DEG });
    const events = until(f, (s) => s.state !== 'flying');
    assert.ok(events.some((e) => e.type === 'bounce'));
    assert.ok(f.bounces >= 1);
});

test('landing on the side walkway or on one wing is a bump', () => {
    const side = place(L.createFlight(0, 'ace'), 40, 0.1, { x: 11 });
    until(side, (s) => s.state !== 'flying');
    assert.equal(side.fail, 'side');
    const wing = place(L.createFlight(0, 'ace'), 40, 0.1, { bank: 30 * L.DEG });
    until(wing, (s) => s.state !== 'flying', { roll: 1 });
    assert.equal(wing.fail, 'wingtip');
});

test('touching down far up the deck with power on goes round again', () => {
    const f = place(L.createFlight(0, 'ace'), 10, 0.3);
    f.throttle = 1;
    const events = until(f, (s) => s.state === 'bolter' || s.state === 'crash', { throttle: 1 });
    assert.equal(f.state, 'bolter');
    assert.ok(events.some((e) => e.type === 'bolter'));
    until(f, (s) => s.z < L.SHIP.bowZ - 40 || s.state !== 'bolter', { throttle: 1 });
    assert.notEqual(f.state, 'crash');
    assert.equal(f.canGoAround, true);
});

test('going around restarts the approach without counting a crash', () => {
    const f = L.createFlight(0, 'ace');
    L.start(f);
    assert.equal(L.goAround(f), false);
    f.canGoAround = true;
    assert.equal(L.goAround(f), true);
    assert.equal(f.state, 'flying');
    assert.equal(f.z, L.START.z);
    assert.equal(f.goArounds, 1);
    assert.equal(f.fail, null);
});

test('a plane that sails past is brought back automatically', () => {
    const f = L.createFlight(0, 'ace');
    L.start(f);
    Object.assign(f, { z: -519, y: 80, x: 0 });
    until(f, (s) => s.goArounds > 0, { pitch: 0.4, throttle: 0.6 }, 2);
    assert.equal(f.goArounds, 1);
});

test('the radio tells you which way to go', () => {
    const f = L.createFlight(0, 'ace');
    const calls = run(f, () => ({ throttle: 0.42 }), 26).filter((e) => e.type === 'callout');
    assert.ok(calls.some((e) => /Line up left/.test(e.text) || /low|high/i.test(e.text)));
});

test('bad input cannot break the simulation', () => {
    const f = L.createFlight(99, 'nonsense');
    L.start(f);
    for (let i = 0; i < 400; i++) L.step(f, i % 2 ? NaN : 5, { roll: 'x', pitch: Infinity, throttle: -9, boost: {} });
    for (const key of ['x', 'y', 'z', 'speed', 'heading', 'bank', 'throttle']) assert.ok(Number.isFinite(f[key]), key);
    assert.equal(f.help.id, 'rookie');
});

test('scoring rewards a steady run, the centre line, the target wire, a soft touch and the right speed', () => {
    const perfect = L.scoreLanding({ offset: 0, z: 35, sink: 1.2, speed: 33 }, 3, 0);
    assert.equal(perfect.score, 100);
    assert.equal(perfect.stars, 3);
    assert.equal(perfect.parts.length, 5);
    assert.ok(L.scoreLanding({ offset: 0, z: 35, sink: 1.2, speed: 33 }, 3, 0, { steady: 0.2 }).score < 100);
    assert.ok(L.scoreLanding({ offset: 0, z: 35, sink: 1.2, speed: 33 }, 3, 0, { scraped: true }).score < 100);
    for (const part of perfect.parts) assert.ok(part.text.length > 3 && part.text.length < 50);
    const worse = (touch, wire = 3, bounces = 0) =>
        L.scoreLanding({ offset: 0, z: 35, sink: 1.2, speed: 33, ...touch }, wire, bounces).score;
    assert.ok(worse({}, 2) < 100, 'wire 3 is the target');
    assert.ok(worse({}, 4) < worse({}, 2));
    assert.ok(worse({ offset: 5 }) < 100);
    assert.ok(worse({}, 1) < 100);
    assert.ok(worse({}, 0) < worse({}, 1));
    assert.ok(worse({ sink: 4 }) < 100);
    assert.ok(worse({ speed: 40 }) < 100);
    assert.ok(worse({}, 3, 1) < 100);
    assert.equal(L.starsFor(20), 1);
});

/* ---------- going round again ---------- */
// Come in too long with full power, so the plane bolters.
function miss(flight) {
    place(flight, 14, 0.2);
    flight.throttle = 1;
    until(flight, (s) => s.state !== 'flying' && s.state !== 'rollout', { boost: 1, throttle: 1 });
    assert.equal(flight.state, 'bolter', `${flight.state} ${flight.fail}`);
}

function landsNormally(flight) {
    const events = run(flight, L.autopilot);
    assert.equal(flight.outcome, 'landed', `${flight.state} ${flight.fail}`);
    assert.ok(!events.some((e) => e.type === 'bolter'), 'no second bolter');
    assert.ok(flight.wire > 0, 'caught a wire');
    assert.ok(flight.result.score >= 85, `score ${flight.result.score}`);
}

for (const help of HELPS) {
    test(`after a missed landing and Go around, ${help} can land for a normal score`, () => {
        const f = L.createFlight(0, help);
        miss(f);
        until(f, (s) => s.canGoAround, { throttle: 1, boost: 1 });
        assert.equal(L.goAround(f), true);
        assert.equal(f.boltered, false);
        assert.equal(f.outcome, null);
        landsNormally(f);
    });

    test(`after an automatic go-around, ${help} can land for a normal score`, () => {
        const f = L.createFlight(0, help);
        miss(f);
        until(f, (s) => s.goArounds === 1, { throttle: 1 }, 60);
        assert.equal(f.goArounds, 1);
        assert.equal(f.boltered, false);
        landsNormally(f);
    });
}

test('Ace power left high still catches a wire before giving up on the landing', () => {
    const f = place(L.createFlight(0, 'ace'), 50, 0.1);
    until(f, (s) => s.state === 'stopped' || s.state === 'bolter' || s.state === 'crash', { throttle: 0.8 });
    assert.equal(f.state, 'stopped');
    assert.ok(f.wire >= 1);
});

test('pushing the nose down during a bolter cannot fly into the bridge', () => {
    for (const help of HELPS) {
        for (const z of [50, 25, 10, -5]) {
            const f = place(L.createFlight(0, help), z, 0.2);
            f.state = 'rollout';
            f.onDeck = true;
            f.boltered = true;
            until(f, (s) => s.state === 'crash' || s.z < L.SHIP.towerBackZ - 10, { pitch: -1, throttle: 0 });
            assert.notEqual(f.state, 'crash', `${help} from z=${z}: ${f.fail}`);
        }
    }
});

/* ---------- the glide path ---------- */
// Fly one landing and note how the plane crossed the stern.
function crossing(index, help, pilot, phase = 0) {
    const f = L.createFlight(index, help);
    f.t = phase;
    L.start(f);
    let stern = null;
    for (let t = 0; t < 90 && f.state !== 'results' && !f.canGoAround; t += L.STEP) {
        const z = f.z;
        L.step(f, L.STEP, pilot(f));
        f.events.length = 0;
        if (!stern && z > L.SHIP.sternZ && f.z <= L.SHIP.sternZ) {
            stern = { clear: L.wheelHeight(f), ball: f.cue.glide, error: f.cue.glideError };
        }
    }
    return { f, stern };
}

test('the glide path crosses the stern with at least 2 m to spare, reading ON PATH', () => {
    for (const index of L.MISSIONS.keys()) {
        for (let phase = 0; phase < 24; phase += 3.1) {
            const { f, stern } = crossing(index, 'pilot', L.autopilot, phase);
            assert.ok(stern.clear >= 1.85, `${L.MISSIONS[index].name} @${phase}: ${stern.clear.toFixed(2)} m`);
            if (index !== 3) assert.ok(stern.clear >= 2, `${stern.clear.toFixed(2)} m`);
            assert.equal(stern.ball, 'on');
            assert.equal(f.outcome, 'landed', `${L.MISSIONS[index].name} @${phase}: ${f.state} ${f.fail}`);
        }
    }
});

test('a calm approach traps wire 2 or 3', () => {
    for (const help of HELPS) {
        const { f } = crossing(0, help, L.autopilot);
        assert.ok(f.wire === 2 || f.wire === 3, `wire ${f.wire}`);
    }
});

/* ---------- Rookie help ---------- */
// A player who has only what is on the screen (the arrows, and the HIGH or LOW
// by the ball), reacts 300 ms late and presses keys as the browser hears them:
// held for as long as a cue shows ('hold'), or in a short tap every 300 ms.
function follower(mode, vertical = true) {
    const seen = [];
    let steps = 0, want = 0, climb = 0, roll = 0, pitch = 0, held = 0, way = 0, lever = 0.45, cutAt = Infinity, powerAt = Infinity;
    return (f) => {
        const flying = f.state === 'flying' && f.z - L.SHIP.sternZ > -20;
        seen.push(!flying ? [0, 0] : [{ left: -1, right: 1, on: 0 }[f.cue.line], { high: -1, low: 1, on: 0 }[f.cue.glide]]);
        const [line, glide] = seen.length > 36 ? seen.shift() : seen[0];
        if (f.callout === 'Cut the power!' && cutAt === Infinity) cutAt = steps + 36;
        if (f.callout && f.callout.startsWith('Full power') && powerAt === Infinity) powerAt = steps + 36;
        if (steps % 2 === 0) {
            if (mode === 'hold') [want, climb] = [line, glide];
            else if (steps % 36 === 0) [want, climb] = [line, glide];
            else if (steps % 36 === 16) want = climb = 0;
            held = want && want === way ? held + 1 / 60 : want ? 1 / 60 : 0;
            way = want;
            roll += (want * L.keyAuthority(held) - roll) * 0.15;
            pitch += ((vertical ? climb : 0) - pitch) * 0.15;
        }
        if (steps >= cutAt) lever = 0;
        const power = steps++ >= powerAt;
        return { roll, pitch: power && !f.help.autoThrottle ? 1 : pitch, throttle: power ? 1 : lever };
    };
}

test('a player following the arrows and ball, a little late, gets down', () => {
    const targets = [['rookie', 'hold', 1], ['pilot', 'hold', 0.8], ['pilot', 'tap', 1], ['ace', 'tap', 0.85]];
    for (const [help, mode, share] of targets) {
        let landed = 0, flights = 0;
        for (const index of L.MISSIONS.keys()) {
            for (let phase = 0; phase < 24; phase++) {
                const { f } = crossing(index, help, follower(mode), phase);
                flights++;
                if (f.outcome === 'landed') landed++;
            }
        }
        assert.ok(landed >= flights * share, `${help} ${mode}: ${landed} of ${flights}`);
    }
});

test('hands-off Rookie lands every time, for two stars at most', () => {
    for (const index of L.MISSIONS.keys()) {
        for (let phase = 0; phase < 24; phase += 1.7) {
            const { f } = crossing(index, 'rookie', () => ({}), phase);
            const name = `${L.MISSIONS[index].name} @${phase.toFixed(1)}`;
            assert.equal(f.outcome, 'landed', `${name}: ${f.state} ${f.fail}`);
            assert.ok(f.result.score >= 60 && f.result.score <= 78, `${name}: ${f.result.score}`);
        }
    }
});

test('steering with a slow thumb always beats doing nothing', () => {
    for (const index of L.MISSIONS.keys()) {
        for (let phase = 0; phase < 24; phase += 2.9) {
            const idle = crossing(index, 'rookie', () => ({}), phase).f;
            const active = crossing(index, 'rookie', follower('tap', false), phase).f;
            const name = `${L.MISSIONS[index].name} @${phase.toFixed(1)}`;
            assert.equal(active.outcome, 'landed', `${name}: ${active.state} ${active.fail}`);
            assert.ok(active.result.score > idle.result.score, `${name}: ${active.result.score} vs ${idle.result.score}`);
        }
    }
});

test('a brief full tap near the stern does not wreck a Rookie', () => {
    for (const index of L.MISSIONS.keys()) {
        for (const at of [190, 150, 120, 95, 85, 76, 60]) {
            for (const side of [-1, 1]) {
                for (const length of [0.3, 0.8]) {
                    let started = null;
                    const { f } = crossing(index, 'rookie', (s) => {
                        if (started === null && s.z <= at) started = s.t;
                        return { roll: started !== null && s.t - started < length ? side : 0 };
                    });
                    assert.equal(f.outcome, 'landed', `${L.MISSIONS[index].name} tap ${side} ${length}s at z=${at}: ${f.state} ${f.fail}`);
                }
            }
        }
    }
});

/* ---------- bank limit, arrows and ball ---------- */
test('the bank limit tightens near the deck, except for Aces', () => {
    const deg = (help, z) => Math.round(L.bankLimit(Object.assign(L.createFlight(0, help), { z })) / L.DEG);
    assert.equal(deg('rookie', L.SHIP.sternZ + 300), 40);
    assert.equal(deg('rookie', L.SHIP.sternZ), 11);
    assert.equal(deg('rookie', 0), 11);
    assert.equal(deg('pilot', L.SHIP.sternZ), 18);
    assert.equal(deg('ace', L.SHIP.sternZ), 28);
});

test('the radio warns about a dipped wing close to the deck', () => {
    const f = place(L.createFlight(0, 'ace'), L.SHIP.sternZ + 50, 4, { bank: 20 * L.DEG });
    const events = until(f, () => false, { roll: 0.5 }, 0.2);
    assert.ok(events.some((e) => e.text === 'Level your wings.'));
});

test('the arrows allow for wind drift', () => {
    const f = L.createFlight(2, 'pilot');
    Object.assign(f, { x: 0, vx: 3, bank: 0 });
    assert.ok(L.lineupError(f) < -5, 'drifting right means steer left');
    Object.assign(f, { x: -6.6, vx: 3 });
    assert.ok(Math.abs(L.lineupError(f)) < 0.1, 'left of centre but drifting on to it');
});

test('the ball and radio wait a moment before changing their minds', () => {
    const f = L.createFlight(0, 'ace');
    const out = 200, z = L.SHIP.sternZ + out;
    place(f, z, Math.tan(L.GLIDE) * (z - L.AIM_Z) + 12);
    L.updateCues(f, 0.1);
    assert.equal(f.cue.glide, 'on');
    L.updateCues(f, 0.1);
    L.updateCues(f, 0.2);
    assert.equal(f.cue.glide, 'high');
    const events = until(f, () => false, { throttle: 0.45 }, 1);
    assert.ok(events.every((e) => e.text !== 'Looking good.'), 'no praise while the ball is off');
});

test('an arrow goes dark early and is slow to point back the other way', () => {
    const f = place(L.createFlight(0, 'pilot'), L.SHIP.sternZ + 300, 22, { x: 6 });
    const cue = () => f.cue.line;
    const look = (seconds, changes) => {
        Object.assign(f, changes);
        for (let t = 0; t < seconds; t += L.STEP) L.updateCues(f, L.STEP);
        return cue();
    };
    assert.equal(look(0.3, {}), 'left');
    // Still right of centre, but banked enough to get there: let go now.
    assert.equal(look(0.2, { bank: -20 * L.DEG }), 'on');
    // A moment too far the other way is not worth an arrow; staying there is.
    assert.equal(look(0.25, { bank: 0, x: -6 }), 'on');
    assert.equal(look(0.2, {}), 'right');
});

test('the ball sits on the green lines whenever it reads ON PATH', () => {
    for (const index of L.MISSIONS.keys()) {
        for (const help of HELPS) {
            crossing(index, help, ((pilot) => (f) => {
                if (f.z > L.SHIP.sternZ - 20 && f.state === 'flying') {
                    if (f.cue.glide === 'on') assert.ok(Math.abs(f.cue.ball) <= 0.111, `on path at ${f.cue.ball}`);
                    else assert.ok(Math.abs(f.cue.ball) > 0.109 && Math.sign(f.cue.ball) === (f.cue.glide === 'high' ? 1 : -1), `${f.cue.glide} at ${f.cue.ball}`);
                }
                return pilot(f);
            })(follower('hold')), index * 3);
        }
    }
});

test('"Steady" is only said while neither the ball nor an arrow asks for anything', () => {
    let said = 0;
    for (const index of L.MISSIONS.keys()) {
        for (let phase = 0; phase < 24; phase += 3) {
            const f = L.createFlight(index, 'pilot');
            f.t = phase;
            f.pose = L.shipPose(f.mission, phase);
            const pilot = follower('tap');
            L.start(f);
            for (let t = 0; t < 40 && f.state === 'flying'; t += L.STEP) {
                L.step(f, L.STEP, pilot(f));
                for (const e of f.events.splice(0)) {
                    if (e.text !== 'Steady. Hold it there.') continue;
                    said++;
                    assert.deepEqual([f.cue.glide, f.cue.line], ['on', 'on']);
                }
            }
        }
    }
    assert.ok(said > 20, `said ${said} times`);
});

test('a deck heaving up to meet the wheels is not a heavy landing', () => {
    const seen = { calm: [], rolling: [] };
    for (const [name, index] of [['calm', 0], ['rolling', 3]]) {
        for (let phase = 0; phase < 30; phase += 1) {
            for (const degrees of [8, 9, 10]) {
                const f = L.createFlight(index, 'ace');
                f.t = phase;
                f.pose = L.shipPose(f.mission, phase);
                place(f, 45, 0.02, { path: -degrees * L.DEG, pitch: 4 * L.DEG, vz: -33 });
                const events = until(f, (s) => s.state !== 'flying' || s.bounces, { pitch: -0.6, throttle: 0.4 }, 0.5);
                const hit = events.find((e) => e.type === 'bounce' || e.type === 'touchdown');
                if (hit && hit.sink > 3.9 && hit.sink < 4.3) seen[name].push(hit.type);
            }
        }
    }
    assert.ok(seen.calm.length && seen.rolling.length, 'both decks met at that sink rate');
    assert.ok(seen.calm.every((type) => type === 'bounce'), 'a flat deck bounces it');
    assert.ok(seen.rolling.every((type) => type === 'touchdown'), 'a heaving one does not');
});

/* ---------- Ace go-around ---------- */
test('an Ace told to go round can, from anywhere along the deck', () => {
    for (const index of L.MISSIONS.keys()) {
        for (let z = 20; z >= -45; z -= 5) {
            for (const phase of [0, 4.5, 9, 13.5]) {
                for (const [wheels, speed] of [[1, 33], [4, 33], [0, 10], [0, 24]]) {
                    const f = L.createFlight(index, 'ace');
                    f.t = phase;
                    f.pose = L.shipPose(f.mission, phase);
                    place(f, z, wheels, wheels ? { goCall: true } : { goCall: true, speed, path: 0, state: 'rollout', onDeck: true });
                    until(f, (s) => s.state === 'results' || s.fail || s.z < L.SHIP.towerBackZ - 30, { pitch: 1, throttle: 1 }, 10);
                    assert.equal(f.fail, null, `${L.MISSIONS[index].name} z=${z} @${phase} wheels ${wheels} v=${speed}: ${f.fail}`);
                }
            }
        }
    }
});

test('the go-round call is the only thing an Ace hears, and the button is there at once', () => {
    const f = place(L.createFlight(0, 'ace'), L.SHIP.sternZ - 20, 9, {});
    const events = until(f, (s) => s.goCall, { throttle: 0.45 }, 2);
    assert.ok(events.some((e) => e.text === 'Full power and pull up!'));
    assert.equal(f.canGoAround, true);
    const after = until(f, (s) => s.state !== 'flying', { throttle: 0.45 }, 6);
    assert.ok(after.every((e) => !/Cut|Nose down/.test(e.text || '')), 'no calls to come down');
    assert.equal(f.cue.glide, 'on');
});

/* ---------- going round without hitting anything ---------- */
test('no helped plane ever meets the bridge, however late or oddly it arrives', () => {
    for (const help of ['rookie', 'pilot']) {
        for (const index of L.MISSIONS.keys()) {
            for (const z of [10, 0, -15, -30, -45]) {
                for (const pitch of [-1, 0, 1]) {
                    for (const speed of [20, 28, 33, 38]) {
                        for (const onDeck of [false, true]) {
                            const f = L.start(L.createFlight(index, help));
                            f.t = (z + speed) % 7;
                            f.pose = L.shipPose(f.mission, f.t);
                            place(f, z, onDeck ? 0 : 0.25, { speed, pitch: 3 * L.DEG, vz: -speed });
                            if (onDeck) Object.assign(f, { state: 'rollout', onDeck: true, path: 0 });
                            until(f, (s) => s.state === 'results' || s.fail || s.z < -200, { pitch, throttle: 0, cut: true }, 30);
                            assert.notEqual(f.fail, 'tower', `${help} mission ${index} z=${z} pitch ${pitch} v=${speed} deck ${onDeck}`);
                        }
                    }
                }
            }
        }
    }
});

test('once told to go round, nothing on the radio says otherwise', () => {
    const f = place(L.createFlight(0, 'pilot'), 12, 3, { speed: 34 });
    const events = run(f, () => ({}), 12);
    const at = events.findIndex((e) => e.type === 'bolter');
    assert.ok(at >= 0, 'waved off');
    assert.ok(events.slice(at).every((e) => e.text !== 'Cut the power!' && e.type !== 'wire'), 'no mixed messages');
});

/* ---------- radio, wires and keys ---------- */
test('a direction call comes off the screen as soon as the arrows change', () => {
    const f = place(L.createFlight(0, 'ace'), L.SHIP.sternZ + 400, 30, { x: 14 });
    const events = until(f, (s) => s.callout === 'Line up left.', { throttle: 0.5 }, 3);
    assert.ok(events.some((e) => e.text === 'Line up left.'));
    f.x = 0;
    const after = until(f, () => false, { throttle: 0.5 }, 1);
    assert.ok(after.some((e) => e.type === 'hush'), 'taken down');
});

test('the wires end at the sheaves: a hook outside them catches nothing', () => {
    const catches = (x) => {
        const f = place(L.createFlight(0, 'pilot'), 60, 0, { x, speed: 30, pitch: 3 * L.DEG });
        Object.assign(f, { state: 'rollout', onDeck: true, path: 0 });
        until(f, (s) => s.wire || s.z < 0 || s.state !== 'rollout', { cut: true }, 4);
        return f.wire;
    };
    assert.ok(catches(0) > 0);
    assert.ok(catches(8.4) > 0);
    assert.equal(catches(9.3), 0);
    const f = Object.assign(L.createFlight(0, 'pilot'), { x: 1, z: 40, heading: 0.1, pitch: 3 * L.DEG });
    assert.ok(L.hookPoint(f).x < 1 && L.hookPoint(f).z > 40, 'the hook trails behind, off to the side of a turned plane');
});

test('a keyboard tap is gentler than a held key', () => {
    assert.ok(L.keyAuthority(0.1) >= 0.7 && L.keyAuthority(0.1) <= 0.75);
    assert.equal(L.keyAuthority(0.5), 1);
});

test('an Ace scrapes a wingtip before breaking one', () => {
    const touch = (bank) => {
        const f = place(L.createFlight(0, 'ace'), 50, 0.05, { bank: bank * L.DEG, speed: 32, pitch: 4 * L.DEG, path: -3 * L.DEG });
        const events = until(f, (s) => s.state !== 'flying', {}, 2);
        return { f, events };
    };
    const scraped = touch(19);
    assert.equal(scraped.f.fail, null);
    assert.ok(scraped.events.some((e) => e.type === 'scrape'));
    assert.ok(scraped.events.some((e) => e.text === 'Watch your wings!'));
    assert.equal(touch(25).f.fail, 'wingtip');
});

/* ---------- bests and unlocking ---------- */
test('missions open in order for Pilot and Ace together; Rookies count only for themselves', () => {
    const none = L.migrateBest();
    assert.equal(L.isUnlocked(4, none, 'rookie'), true);
    assert.equal(L.isUnlocked(0, none, 'ace'), true);
    assert.equal(L.isUnlocked(1, none, 'pilot'), false);
    assert.equal(L.isUnlocked(5, none, 'rookie'), false);
    const win = { score: 90, stars: 3 };
    let best = L.recordBest(none, 'rookie', 'calm', win);
    assert.equal(L.isUnlocked(1, best, 'pilot'), false);
    best = L.recordBest(best, 'pilot', 'calm', win);
    assert.equal(L.isUnlocked(1, best, 'ace'), true);
    assert.equal(L.isUnlocked(2, best, 'ace'), false);
    // A late win alone does not skip the missions before it.
    best = L.recordBest(best, 'ace', 'rolling', win);
    assert.equal(L.isUnlocked(4, best, 'pilot'), false);
});

test('each help level keeps its own best, and only a better score replaces it', () => {
    const first = L.recordBest(L.migrateBest(), 'pilot', 'calm', { score: 70, stars: 2 });
    assert.equal(L.bestFor(first, 'rookie', 'calm'), null);
    assert.deepEqual(L.recordBest(first, 'pilot', 'calm', { score: 60, stars: 1 }), first);
    assert.equal(L.recordBest(first, 'pilot', 'calm', { score: 90, stars: 3 }).pilot.calm.score, 90);
});

test('scores saved by the first version become Rookie scores', () => {
    const best = L.migrateBest({ calm: { score: 100, stars: 3 } });
    assert.equal(best.rookie.calm.score, 100);
    assert.deepEqual(best.pilot, {});
    assert.equal(L.isUnlocked(1, best, 'pilot'), false);
    assert.deepEqual(L.migrateBest(best), best);
});

/* ---------- controls ---------- */
// Just enough of a page for controls.js to run in Node.
function fakePage() {
    const windowEvents = new Map();
    const element = () => {
        const listeners = new Map(), classes = new Set();
        const self = {
            style: { setProperty(k, v) { this[k] = v; } },
            classList: {
                add: (c) => classes.add(c), remove: (c) => classes.delete(c),
                toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c)
            },
            textContent: '',
            addEventListener: (type, fn) => listeners.set(type, [...(listeners.get(type) || []), fn]),
            fire: (type, event) => (listeners.get(type) || []).forEach((fn) => fn({ preventDefault() {}, ...event })),
            setPointerCapture() {},
            releasePointerCapture() {},
            getBoundingClientRect: () => ({ top: 100, height: 200 }),
            querySelector: () => self.child || (self.child = element())
        };
        return self;
    };
    const elements = { view: element(), stick: element(), knob: element(), throttle: element(), 'throttle-grip': element() };
    let now = 0;
    const page = {
        window: { CarrierLogic: L, isSecureContext: true, DeviceOrientationEvent: function () {} },
        document: { getElementById: (id) => elements[id] },
        screen: { orientation: { angle: 0 } },
        innerWidth: 390,
        addEventListener: (type, fn) => windowEvents.set(type, [...(windowEvents.get(type) || []), fn]),
        removeEventListener: (type, fn) => windowEvents.set(type, (windowEvents.get(type) || []).filter((f) => f !== fn)),
        performance: { now: () => now }
    };
    const originals = {};
    for (const [key, value] of Object.entries(page)) {
        originals[key] = Object.getOwnPropertyDescriptor(globalThis, key);
        Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
    }
    return {
        elements,
        key: (type, code) => (windowEvents.get(type) || []).forEach((fn) => fn({ code, preventDefault() {} })),
        orientation: (beta, gamma) => (windowEvents.get('deviceorientation') || []).forEach((fn) => fn({ alpha: 0, beta, gamma })),
        pass: (ms) => (now += ms),
        close() {
            for (const [key, value] of Object.entries(originals)) {
                if (value) Object.defineProperty(globalThis, key, value);
                else delete globalThis[key];
            }
        }
    };
}

async function withControls(body) {
    const page = fakePage();
    try {
        const { createControls } = await import('../assets/carrier-landing/controls.js');
        const toasts = [], tiltStates = [];
        const controls = createControls({ canPlay: () => true, onToast: (t) => toasts.push(t), onTiltChange: (on) => tiltStates.push(on) });
        await body({ page, controls, toasts, tiltStates });
    } finally {
        page.close();
    }
}

test('pausing lets go of the stick and keys but keeps the Ace throttle', () => withControls(({ page, controls }) => {
    controls.setAce(true);
    controls.reset();
    page.key('keydown', 'KeyQ');
    for (let i = 0; i < 120; i++) controls.read(1 / 60);
    page.key('keyup', 'KeyQ');
    assert.equal(controls.read(1 / 60).throttle, 0);
    page.elements.view.fire('pointerdown', { pointerType: 'touch', pointerId: 7, clientX: 90, clientY: 600 });
    page.elements.view.fire('pointermove', { pointerId: 7, clientX: 200, clientY: 600 });
    page.key('keydown', 'ArrowRight');
    for (let i = 0; i < 60; i++) controls.read(1 / 60);
    assert.ok(controls.read(1 / 60).roll > 0.9);
    controls.release();
    const after = controls.read(1 / 60);
    assert.equal(after.roll, 0);
    assert.equal(after.throttle, 0, 'the lever stays where it was put');
    // A new finger works straight away, and a new flight resets the lever.
    page.elements.view.fire('pointerdown', { pointerType: 'touch', pointerId: 8, clientX: 90, clientY: 600 });
    page.elements.view.fire('pointermove', { pointerId: 8, clientX: 20, clientY: 600 });
    assert.ok(controls.read(1 / 60).roll < -0.5);
    page.elements.view.fire('lostpointercapture', { pointerId: 8 });
    assert.equal(controls.read(1 / 60).roll, 0);
    controls.reset();
    assert.equal(controls.read(1 / 60).throttle, 0.45);
}));

/* Ways a phone can be moved, in screen coordinates: x right, y up, z out. */
const spin = ([x, y, z], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z]; // steering wheel
const tip = ([x, y, z], a) => [x * Math.cos(a) - z * Math.sin(a), y, x * Math.sin(a) + z * Math.cos(a)];  // right side down
// The three ways up, each held `hold` degrees from flat: portrait and both landscapes.
const holds = (screenGravity, hold) => [
    ['portrait', 0, screenGravity(hold, 0, 0)],
    ['landscape 90', 90, screenGravity(0, -hold, 90)],
    ['landscape 270', 270, screenGravity(0, hold, 270)]
];
// Re-centre on one reading of gravity, move to another, and read the controls.
const after = (createTiltFilter, angle, neutral, moved) => {
    const filter = createTiltFilter({ sensitivity: 1 });
    let now = 0;
    for (; now < 320; now += 16) filter.sample(neutral, angle, now);
    for (; now < 900; now += 16) filter.sample(moved, angle, now);
    return filter.read(now);
};

test('tipping one side down rolls without pitching, however the phone is held', async () => {
    const { screenGravity, createTiltFilter } = await import('../assets/carrier-landing/tilt.js');
    for (const hold of [0, 10, 20, 45, 70]) {
        for (const [name, angle, level] of holds(screenGravity, hold)) {
            // Each way up really is held at that angle.
            assert.ok(Math.abs(level[0]) < 1e-9 && Math.abs(level[1] + Math.sin(hold * L.DEG)) < 1e-9, name);
            for (const side of [-1, 1]) {
                const out = after(createTiltFilter, angle, level, tip(level, side * 20 * L.DEG));
                assert.ok(Math.abs(out.pitch) < 0.05, `pitch ${out.pitch} at ${name} ${hold}`);
                assert.ok(out.roll * side > (hold > 60 ? 0.05 : 0.3), `roll ${out.roll} at ${name} ${hold}`);
            }
        }
    }
});

test('a steering-wheel turn rolls with little pitch when the phone is held up', async () => {
    const { screenGravity, createTiltFilter } = await import('../assets/carrier-landing/tilt.js');
    for (const hold of [45, 60, 70]) {
        for (const [name, angle, level] of holds(screenGravity, hold)) {
            for (const turn of [-24, -15, 15, 24]) {
                const out = after(createTiltFilter, angle, level, spin(level, turn * L.DEG));
                assert.ok(Math.abs(out.pitch) < 0.1, `pitch ${out.pitch} at ${name} ${hold}/${turn}`);
                assert.ok(out.roll * turn > 0 && Math.abs(out.roll) > 0.3, `roll ${out.roll} at ${name} ${hold}/${turn}`);
            }
        }
    }
    // Held sideways either way round, gravity still points down the screen.
    for (const [gamma, angle] of [[-90, 90], [90, 270]]) {
        const [x, y] = screenGravity(0, gamma, angle);
        assert.ok(Math.abs(x) < 1e-9 && Math.abs(y + 1) < 1e-9);
    }
});

test('tilt never jumps: small movements make small changes from any neutral', async () => {
    const { tiltFrame, tiltAngles } = await import('../assets/carrier-landing/tilt.js');
    let seed = 41;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const sphere = () => {
        const z = random() * 2 - 1, a = random() * Math.PI * 2, r = Math.sqrt(1 - z * z);
        return [r * Math.cos(a), r * Math.sin(a), z];
    };
    for (let n = 0; n < 3000; n++) {
        const rest = sphere();
        if (Math.abs(rest[0]) > 0.9) continue; // stood on its side edge
        const frame = tiltFrame(rest);
        const still = tiltAngles(frame, rest);
        assert.ok(Math.abs(still.roll) < 1e-9 && Math.abs(still.pitch) < 1e-9, 'neutral reads zero');
        const g = sphere(), step = sphere().map((v) => v * 0.002);
        const near = g.map((v, i) => v + step[i]);
        const a = tiltAngles(frame, g), b = tiltAngles(frame, near);
        // asin is steepest at its ends, where a 0.002 step is worth under 4 degrees.
        for (const key of ['roll', 'pitch']) assert.ok(Math.abs(a[key] - b[key]) < 0.07, `${key} jumped at ${rest} ${g}`);
    }
});

test('tilt takes a fresh neutral, goes quiet without readings and then says so', async () => {
    const { createTiltFilter, screenGravity } = await import('../assets/carrier-landing/tilt.js');
    const filter = createTiltFilter({ sensitivity: 1 });
    let now = 0;
    const hold = (beta, gamma, ms) => {
        for (const end = now + ms; now < end; now += 16) filter.sample(screenGravity(beta, gamma, 0), 0, now);
    };
    hold(65, 0, 400);
    hold(65, 45, 400);
    assert.ok(filter.read(now).roll > 0.5);
    filter.recentre();
    assert.deepEqual(filter.read(now), { roll: 0, pitch: 0, lost: false });
    hold(45, 0, 600);
    const still = filter.read(now);
    assert.equal(still.roll, 0);
    assert.equal(still.pitch, 0, 'no leftover command from the old angle');
    hold(65, 0, 300);
    assert.ok(filter.read(now).pitch > 0.4, 'top toward you is nose up');
    // Flat on the lap it still responds.
    filter.recentre();
    hold(20, 0, 400);
    hold(20, 20, 400);
    assert.ok(filter.read(now).roll > 0.5, `flat roll ${filter.read(now).roll}`);
    assert.deepEqual(filter.read(now + 600), { roll: 0, pitch: 0, lost: false });
    assert.equal(filter.read(now + 1600).lost, true);
});

test('tilt turns off and offers the stick when the sensor stops', () => withControls(({ page, controls, toasts, tiltStates }) => {
    controls.startTilt();
    controls.startTilt();
    page.orientation(45, 0);
    assert.equal(controls.tilt.on, true);
    page.pass(1600);
    controls.read(1 / 60);
    assert.equal(controls.tilt.on, false);
    assert.equal(tiltStates.at(-1), false);
    assert.match(toasts.at(-1), /touch stick/);
}));

test('tilt allows the sensor a moment after a pause before giving up on it', async () => {
    const { createTiltFilter, screenGravity } = await import('../assets/carrier-landing/tilt.js');
    const filter = createTiltFilter({ sensitivity: 1 });
    for (let now = 0; now < 500; now += 16) filter.sample(screenGravity(45, 0, 0), 0, now);
    filter.wake(60000);
    assert.deepEqual(filter.read(60000), { roll: 0, pitch: 0, lost: false });
    assert.equal(filter.read(61400).lost, false);
    assert.equal(filter.read(61600).lost, true);
    // Commands stay at rest until a fresh neutral has been taken.
    for (let now = 70000; now < 70150; now += 16) filter.sample(screenGravity(45, 40, 0), 0, now);
    assert.equal(filter.read(70150).roll, 0);
});

test('tilt is only watched while the plane is being flown', () => withControls(async ({ page, controls }) => {
    const { createControls } = await import('../assets/carrier-landing/controls.js');
    let playing = true;
    const toasts = [];
    const own = createControls({ canPlay: () => playing, onToast: (t) => toasts.push(t), onTiltChange() {} });
    own.startTilt();
    page.orientation(45, 0);
    playing = false;
    page.pass(5000);
    own.read(1 / 60);
    assert.equal(own.tilt.on, true);
    playing = true;
    own.wake();
    page.pass(1000);
    own.read(1 / 60);
    assert.equal(own.tilt.on, true);
}));

test('the motion question is only ever asked once at a time', () => withControls(async ({ controls }) => {
    let asked = 0, answer;
    globalThis.window.claude = { use: async () => ({ request: () => { asked++; return new Promise((r) => (answer = r)); } }) };
    const first = controls.prepareTilt(), second = controls.prepareTilt();
    assert.equal(first, second);
    await new Promise((r) => setImmediate(r));
    answer(true);
    assert.equal(await first, true);
    assert.equal(asked, 1);
}));

test('refusing motion does not stop tilt: only orientation counts', () => withControls(async ({ page, controls }) => {
    globalThis.window.DeviceOrientationEvent.requestPermission = async () => 'granted';
    globalThis.window.DeviceMotionEvent = { requestPermission: async () => 'denied' };
    controls.startTilt();
    await new Promise((r) => setImmediate(r));
    page.orientation(45, 0);
    assert.equal(controls.tilt.on, true);
}));

test('a refused motion permission is reported, not hidden', () => withControls(async ({ controls, toasts }) => {
    globalThis.window.claude = { use: async () => ({ request: async () => { throw new Error('no'); } }) };
    assert.equal(controls.needsPrepare(), true);
    assert.equal(await controls.prepareTilt(), false);
    assert.match(toasts.at(-1), /not allowed/);
    assert.equal(controls.needsPrepare(), true);
}));

test('the page works offline, links home and carries the parental lock', () => {
    const html = read('carrier-landing.html');
    assert.match(html, /assets\/parental-lock\/parental-lock\.js/);
    assert.match(html, /href="index\.html"/);
    const dir = 'assets/carrier-landing';
    const sources = [html, ...fs.readdirSync(path.join(root, dir)).map((name) => read(`${dir}/${name}`))];
    for (const source of sources) {
        assert.doesNotMatch(source, /https?:\/\//, 'no network addresses');
        assert.doesNotMatch(source, /(?:src|href)="\//, 'relative paths only');
        assert.doesNotMatch(source, /\bfetch\(|XMLHttpRequest|WebSocket/);
    }
});
