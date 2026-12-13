// Run with: node --test tests/tick-tock-zoo.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const L = require('../assets/tick-tock-zoo/logic.js');

test('hand angles place the hour hand fractionally between hours like a real clock', () => {
    assert.deepEqual(L.handAngles(12, 0), { minuteAngle: 0, hourAngle: 0 });
    assert.deepEqual(L.handAngles(3, 0), { minuteAngle: 0, hourAngle: 90 });
    assert.deepEqual(L.handAngles(3, 30), { minuteAngle: 180, hourAngle: 105 });
    assert.deepEqual(L.handAngles(6, 45), { minuteAngle: 270, hourAngle: 202.5 });
    assert.deepEqual(L.handAngles(12, 15), { minuteAngle: 90, hourAngle: 7.5 });
});

test('angle snapping maps degrees cleanly to hours and mode minute steps', () => {
    assert.equal(L.angleToHour(0), 12);
    assert.equal(L.angleToHour(359), 12);
    assert.equal(L.angleToHour(90), 3);
    assert.equal(L.angleToHour(182), 6);
    assert.equal(L.angleToHour(270), 9);

    assert.equal(L.angleToMinute(0, 5), 0);
    assert.equal(L.angleToMinute(358, 5), 0);
    assert.equal(L.angleToMinute(90, 15), 15);
    assert.equal(L.angleToMinute(175, 30), 30);
    assert.equal(L.angleToMinute(265, 15), 45);
    assert.equal(L.angleToMinute(330, 5), 55);
});

test('geared minute drag advances or rewinds the hour when crossing 12', () => {
    // Clockwise across 12: 7:55 -> 8:00
    assert.deepEqual(L.applyMinuteDrag(7, 55, 0), { hour24: 8, minute: 0 });
    // Counter-clockwise across 12: 8:00 -> 7:55
    assert.deepEqual(L.applyMinuteDrag(8, 0, 55), { hour24: 7, minute: 55 });
    // Midnight wrap forward and backward
    assert.deepEqual(L.applyMinuteDrag(23, 55, 5), { hour24: 0, minute: 5 });
    assert.deepEqual(L.applyMinuteDrag(0, 5, 55), { hour24: 23, minute: 55 });
    // Normal drag without crossing 12 keeps the hour unchanged
    assert.deepEqual(L.applyMinuteDrag(14, 15, 30), { hour24: 14, minute: 30 });
});

test('stepTime wraps cleanly across hours and midnight', () => {
    assert.deepEqual(L.stepTime(10, 45, 30), { hour24: 11, minute: 15 });
    assert.deepEqual(L.stepTime(0, 10, -20), { hour24: 23, minute: 50 });
    assert.deepEqual(L.stepTime(23, 55, 15), { hour24: 0, minute: 10 });
});

test('spoken and digital time strings read naturally for kids', () => {
    assert.equal(L.formatDigital(7, 5), '7:05');
    assert.equal(L.formatDigital(12, 0), '12:00');
    assert.equal(L.formatDigital24As12(0, 30), '12:30 AM');
    assert.equal(L.formatDigital24As12(15, 45), '3:45 PM');

    assert.equal(L.formatSpokenTime(3, 0), "3 o'clock");
    assert.equal(L.formatSpokenTime(9, 15), 'quarter past 9');
    assert.equal(L.formatSpokenTime(4, 30), 'half past 4');
    assert.equal(L.formatSpokenTime(12, 45), 'quarter to 1');
    assert.equal(L.formatSpokenTime(6, 5), '6 oh five');
    assert.equal(L.formatSpokenTime(8, 25), '8 twenty-five');
});

test('every mode generates fair, chronological 6-stop rounds that never start already solved', () => {
    for (const modeId of Object.keys(L.MODES)) {
        const mode = L.MODES[modeId];
        const rng = L.mulberry32(101 + modeId.length);
        for (let r = 0; r < 40; r++) {
            const stops = L.createRound(modeId, rng);
            assert.equal(stops.length, L.ROUND_LENGTH);
            assert.equal(stops[0].animal.id, 'leo', 'round starts at sunrise with Leo');
            assert.equal(stops[stops.length - 1].animal.id, 'ollie', 'round finishes at bedtime with Ollie');

            const seenAnimals = new Set();
            let prevHour24 = -1;
            for (const stop of stops) {
                assert.ok(!seenAnimals.has(stop.animal.id), 'no duplicate animal in one round');
                seenAnimals.add(stop.animal.id);
                assert.ok(stop.hour24 >= prevHour24, `${modeId}: chronological day progression`);
                prevHour24 = stop.hour24;

                assert.ok(mode.allowedMinutes.includes(stop.minute), `${modeId}: minute ${stop.minute} allowed`);
                assert.ok(stop.hour12 >= 1 && stop.hour12 <= 12);
                assert.ok(
                    stop.startHour12 !== stop.hour12 || stop.startMinute !== stop.minute,
                    `${modeId}: clock never starts already solved`
                );
            }
        }
    }
});

test('checkTimeAnswer validates exact matches and gives specific teaching hints', () => {
    assert.equal(L.checkTimeAnswer({ hour12: 3, minute: 30 }, { hour12: 3, minute: 30 }).correct, true);

    const badMin = L.checkTimeAnswer({ hour12: 3, minute: 30 }, { hour12: 3, minute: 15 });
    assert.equal(badMin.correct, false);
    assert.equal(badMin.hourMatch, true);
    assert.equal(badMin.minuteMatch, false);
    assert.match(badMin.hint, /blue minute hand/i);

    const badHour = L.checkTimeAnswer({ hour12: 3, minute: 30 }, { hour12: 5, minute: 30 });
    assert.equal(badHour.correct, false);
    assert.equal(badHour.hourMatch, false);
    assert.equal(badHour.minuteMatch, true);
    assert.match(badHour.hint, /red hour hand/i);

    const swapped = L.checkTimeAnswer({ hour12: 3, minute: 30 }, { hour12: 6, minute: 15 });
    assert.equal(swapped.correct, false);
    assert.match(swapped.hint, /RED hand is hours/i);
});

test('sky transitions smoothly from sunny day to starry night', () => {
    const noon = L.skyStateForTime(13, 0);
    assert.equal(noon.isDark, false);
    assert.equal(noon.sunOpacity, 1);
    assert.equal(noon.starOpacity, 0);

    const sunset = L.skyStateForTime(18, 30);
    assert.equal(sunset.phase, 'sunset');
    assert.ok(sunset.sunOpacity > 0 && sunset.moonOpacity > 0);

    const night = L.skyStateForTime(22, 0);
    assert.equal(night.isDark, true);
    assert.equal(night.starOpacity, 1);
    assert.equal(night.moonOpacity, 1);
    assert.equal(night.sunOpacity, 0);
});

test('progress storage tracks collected zoo stickers and handles memory store fallback', () => {
    const store = L.createMemoryStore();
    const initial = L.loadProgress(store);
    assert.equal(initial.roundsCompleted, 0);
    assert.deepEqual(initial.helpedAnimals, []);

    const first = L.recordRoundWin('oclock', ['leo', 'pip', 'ollie'], 3, store);
    assert.deepEqual(first.newlyCollected, ['leo', 'pip', 'ollie']);
    assert.equal(first.progress.roundsCompleted, 1);
    assert.equal(first.progress.totalStars, 3);
    assert.equal(first.progress.modeWins.oclock, 1);

    // Repeating Leo/Pip only counts newly collected Gigi
    const second = L.recordRoundWin('half', ['leo', 'pip', 'gigi'], 2, store);
    assert.deepEqual(second.newlyCollected, ['gigi']);
    assert.equal(second.progress.helpedAnimals.length, 4);
    assert.equal(second.progress.totalStars, 5);
    assert.equal(second.progress.modeWins.half, 1);
});

test('tick-tock-zoo.html loads parental lock and game scripts and is linked from index.html', () => {
    const page = fs.readFileSync('tick-tock-zoo.html', 'utf8');
    const lockIdx = page.indexOf('<script src="assets/parental-lock/parental-lock.js"></script>');
    const logicIdx = page.indexOf('<script defer src="assets/tick-tock-zoo/logic.js"></script>');
    const gameIdx = page.indexOf('<script defer src="assets/tick-tock-zoo/game.js"></script>');
    assert.ok(lockIdx > 0 && lockIdx < page.indexOf('</head>'), 'loads parental lock in head');
    assert.ok(logicIdx > lockIdx, 'loads logic after parental lock');
    assert.ok(gameIdx > logicIdx, 'loads game after logic');

    const home = fs.readFileSync('index.html', 'utf8');
    assert.match(home, /href="tick-tock-zoo\.html"/);
});
