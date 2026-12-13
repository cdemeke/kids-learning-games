// Tick-Tock Zoo — pure game logic, clock math, sky cycle, and progress persistence.
// Exposed as window.TickTockZooLogic in the browser and module.exports in Node tests.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.TickTockZooLogic = factory();
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const ROUND_LENGTH = 6;
    const STORAGE_KEY = 'tickTockZoo.progress.v1';

    const MODES = {
        oclock: {
            id: 'oclock',
            name: "O'Clock",
            icon: '☀️',
            desc: 'Whole hours like 3:00 and 7:00',
            stepMinutes: 60,
            nudgeMinutes: 60,
            allowedMinutes: [0],
            defaultHelpers: true,
            badge: 'Sunrise Keeper'
        },
        half: {
            id: 'half',
            name: 'Half-Past',
            icon: '🌤️',
            desc: 'Hours & :30 like 9:30 and 2:30',
            stepMinutes: 30,
            nudgeMinutes: 30,
            allowedMinutes: [0, 30],
            defaultHelpers: true,
            badge: 'Half-Hour Hero'
        },
        quarter: {
            id: 'quarter',
            name: 'Quarter Hours',
            icon: '🌅',
            desc: ':00, :15, :30 and :45',
            stepMinutes: 15,
            nudgeMinutes: 15,
            allowedMinutes: [0, 15, 30, 45],
            defaultHelpers: true,
            badge: 'Quarter Captain'
        },
        five: {
            id: 'five',
            name: '5-Minute Pro',
            icon: '🌟',
            desc: 'Every 5 minutes around the clock!',
            stepMinutes: 5,
            nudgeMinutes: 5,
            allowedMinutes: [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55],
            defaultHelpers: false,
            badge: 'Master Timekeeper'
        }
    };

    const ANIMALS = [
        {
            id: 'leo',
            name: 'Leo the Lion',
            shortName: 'Leo',
            species: 'Lion',
            emoji: '🦁',
            accent: '#f59e0b',
            windowHours: [6, 7],
            periodLabel: 'Early Morning',
            tasks: [
                'Wake up Leo for his big morning roar!',
                'Time for Leo to stretch in the sunrise!'
            ],
            cheer: 'ROAAAR! Leo is wide awake and ready to play!'
        },
        {
            id: 'pip',
            name: 'Pip the Penguin',
            shortName: 'Pip',
            species: 'Penguin',
            emoji: '🐧',
            accent: '#38bdf8',
            windowHours: [8, 9],
            periodLabel: 'Morning',
            tasks: [
                'Feed Pip a bucket of chilly breakfast fish!',
                'Slide into the splash pool with Pip!'
            ],
            cheer: 'Waddle-waddle! Pip loves his fishy breakfast!'
        },
        {
            id: 'gigi',
            name: 'Gigi the Giraffe',
            shortName: 'Gigi',
            species: 'Giraffe',
            emoji: '🦒',
            accent: '#eab308',
            windowHours: [10, 11],
            periodLabel: 'Late Morning',
            tasks: [
                'Reach the crunchy treetop leaves with Gigi!',
                'Time for Gigi’s sunny morning leaf snack!'
            ],
            cheer: 'Munch, crunch! Those tall leaves taste great!'
        },
        {
            id: 'ellie',
            name: 'Ellie the Elephant',
            shortName: 'Ellie',
            species: 'Elephant',
            emoji: '🐘',
            accent: '#60a5fa',
            windowHours: [12, 13],
            periodLabel: 'Midday',
            tasks: [
                'Splash under Ellie’s cool water sprinkler!',
                'Give Ellie a bubbly trunk bath!'
            ],
            cheer: 'PFFFT! Ellie sprays a sparkling rainbow!'
        },
        {
            id: 'momo',
            name: 'Momo the Monkey',
            shortName: 'Momo',
            species: 'Monkey',
            emoji: '🐒',
            accent: '#d97706',
            windowHours: [14, 15],
            periodLabel: 'Afternoon',
            tasks: [
                'Swing on the jungle vines with Momo!',
                'Share a bunch of sweet bananas with Momo!'
            ],
            cheer: 'Ooh-ooh aah-aah! Momo does a giant flip!'
        },
        {
            id: 'pao',
            name: 'Pao the Panda',
            shortName: 'Pao',
            species: 'Panda',
            emoji: '🐼',
            accent: '#34d399',
            windowHours: [16, 17],
            periodLabel: 'Late Afternoon',
            tasks: [
                'Join Pao for a cozy bamboo picnic!',
                'Roll down the grassy hill with Pao!'
            ],
            cheer: 'Yum! Pao waves a lucky bamboo stalk!'
        },
        {
            id: 'foxy',
            name: 'Foxy the Fox',
            shortName: 'Foxy',
            species: 'Fox',
            emoji: '🦊',
            accent: '#fb7185',
            windowHours: [18, 19],
            periodLabel: 'Sunset',
            tasks: [
                'Chase glowing fireflies at sunset with Foxy!',
                'Watch the golden sky turn pink with Foxy!'
            ],
            cheer: 'Yip-yip! Fireflies dance all around Foxy!'
        },
        {
            id: 'ollie',
            name: 'Ollie the Owl',
            shortName: 'Ollie',
            species: 'Owl',
            emoji: '🦉',
            accent: '#818cf8',
            windowHours: [20, 21],
            periodLabel: 'Bedtime',
            tasks: [
                'Read a starry bedtime story with Ollie!',
                'Count twinkling stars in the night sky with Ollie!'
            ],
            cheer: 'Hoo-hoo! Sweet dreams at Tick-Tock Zoo!'
        }
    ];

    function mulberry32(seed) {
        let a = seed >>> 0;
        return function () {
            a |= 0;
            a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function normalize12Hour(hour) {
        const mod = ((Math.trunc(hour) % 12) + 12) % 12;
        return mod === 0 ? 12 : mod;
    }

    function normalize24Hour(hour) {
        return ((Math.trunc(hour) % 24) + 24) % 24;
    }

    function to12Hour(hour24) {
        const h24 = normalize24Hour(hour24);
        return {
            hour12: normalize12Hour(h24),
            period: h24 < 12 ? 'AM' : 'PM'
        };
    }

    function pad2(n) {
        return String(Math.max(0, Math.trunc(n))).padStart(2, '0');
    }

    function formatDigital(hour12, minute) {
        return `${normalize12Hour(hour12)}:${pad2(((minute % 60) + 60) % 60)}`;
    }

    function formatDigital24As12(hour24, minute) {
        const { hour12, period } = to12Hour(hour24);
        return `${formatDigital(hour12, minute)} ${period}`;
    }

    const NUMBER_WORDS = [
        'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
        'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
        'twenty', 'twenty-one', 'twenty-two', 'twenty-three', 'twenty-four', 'twenty-five', 'twenty-six', 'twenty-seven', 'twenty-eight', 'twenty-nine',
        'thirty', 'thirty-one', 'thirty-two', 'thirty-three', 'thirty-four', 'thirty-five', 'thirty-six', 'thirty-seven', 'thirty-eight', 'thirty-nine',
        'forty', 'forty-one', 'forty-two', 'forty-three', 'forty-four', 'forty-five', 'forty-six', 'forty-seven', 'forty-eight', 'forty-nine',
        'fifty', 'fifty-one', 'fifty-two', 'fifty-three', 'fifty-four', 'fifty-five', 'fifty-six', 'fifty-seven', 'fifty-eight', 'fifty-nine'
    ];

    function formatSpokenTime(hour12, minute) {
        const h = normalize12Hour(hour12);
        const m = ((Math.trunc(minute) % 60) + 60) % 60;
        if (m === 0) return `${h} o'clock`;
        if (m === 15) return `quarter past ${h}`;
        if (m === 30) return `half past ${h}`;
        if (m === 45) return `quarter to ${normalize12Hour(h + 1)}`;
        if (m < 10) return `${h} oh ${NUMBER_WORDS[m]}`;
        return `${h} ${NUMBER_WORDS[m]}`;
    }

    function formatSpeechPrompt(stop) {
        const h = normalize12Hour(stop.hour12);
        const m = stop.minute;
        let timePhrase;
        if (m === 0) timePhrase = `${h} o'clock`;
        else if (m === 15) timePhrase = `${h} fifteen, quarter past ${h}`;
        else if (m === 30) timePhrase = `${h} thirty, half past ${h}`;
        else if (m === 45) timePhrase = `${h} forty-five, quarter to ${normalize12Hour(h + 1)}`;
        else if (m < 10) timePhrase = `${h} oh ${NUMBER_WORDS[m]}`;
        else timePhrase = `${h} ${NUMBER_WORDS[m]}`;
        return `Set the clock to ${timePhrase}. ${stop.task}`;
    }

    // Clock angles in degrees, 0 = 12 o'clock, increasing clockwise.
    function handAngles(hour12, minute) {
        const h = normalize12Hour(hour12) % 12;
        const m = ((minute % 60) + 60) % 60;
        return {
            minuteAngle: m * 6,
            hourAngle: (h + m / 60) * 30
        };
    }

    function normalizeAngle(deg) {
        return ((deg % 360) + 360) % 360;
    }

    function angleToMinute(angleDeg, stepMinutes) {
        const step = Math.max(1, stepMinutes || 5);
        const raw = (normalizeAngle(angleDeg) / 360) * 60;
        const snapped = Math.round(raw / step) * step;
        return ((snapped % 60) + 60) % 60;
    }

    function angleToHour(angleDeg) {
        const raw = (normalizeAngle(angleDeg) / 360) * 12;
        const snapped = Math.round(raw) % 12;
        return snapped === 0 ? 12 : snapped;
    }

    // Geared minute hand: dragging across 12 advances or rewinds the hour naturally.
    function applyMinuteDrag(prevHour24, prevMinute, newMinute) {
        const h = normalize24Hour(prevHour24);
        const pm = ((prevMinute % 60) + 60) % 60;
        const nm = ((newMinute % 60) + 60) % 60;
        let deltaHour = 0;
        const diff = nm - pm;
        if (diff < -30) deltaHour = 1;       // crossed 12 clockwise (e.g. 55 -> 0)
        else if (diff > 30) deltaHour = -1;  // crossed 12 counter-clockwise (e.g. 0 -> 55)
        return {
            hour24: normalize24Hour(h + deltaHour),
            minute: nm
        };
    }

    function stepTime(hour24, minute, deltaMinutes) {
        const total = normalize24Hour(hour24) * 60 + (((minute % 60) + 60) % 60) + Math.trunc(deltaMinutes);
        const wrapped = ((total % 1440) + 1440) % 1440;
        return {
            hour24: Math.floor(wrapped / 60),
            minute: wrapped % 60
        };
    }

    function animalForTime(hour24) {
        const h = normalize24Hour(hour24);
        for (const animal of ANIMALS) {
            if (animal.windowHours.includes(h)) return animal;
        }
        // Late night / pre-dawn defaults to Ollie the Owl
        return ANIMALS[ANIMALS.length - 1];
    }

    function pick(list, rng) {
        return list[Math.floor(rng() * list.length)];
    }

    function pickStartPosition(targetHour12, targetMinute, stepMinutes, rng) {
        const step = Math.max(5, Math.min(60, stepMinutes || 60));
        // Pick a start hour at least 2 hours away from the target
        const offsets = [2, 3, 4, 5, 7, 8, 9, 10];
        const startHour12 = normalize12Hour(targetHour12 + pick(offsets, rng));
        let startMinute = 0;
        if (step < 60) {
            const candidates = [];
            for (let m = 0; m < 60; m += step) {
                if (m !== targetMinute) candidates.push(m);
            }
            // Start on :00 half the time for clarity, or another valid tick
            startMinute = (targetMinute !== 0 && rng() < 0.5) ? 0 : pick(candidates, rng);
        }
        return { startHour12, startMinute };
    }

    // Build a chronological 6-stop zoo day for a given mode.
    function createRound(modeId, rng) {
        const rand = typeof rng === 'function' ? rng : Math.random;
        const mode = MODES[modeId] || MODES.oclock;

        // Always include Leo (dawn/morning) and Ollie (bedtime) so every round
        // travels from sunrise to starry night, plus 4 of the 6 daytime animals in order.
        const middle = ANIMALS.slice(1, -1);
        const indices = middle.map((_, idx) => idx);
        // Fisher-Yates shuffle indices, then pick 4 and sort to preserve chronological order
        for (let i = indices.length - 1; i > 0; i--) {
            const j = Math.floor(rand() * (i + 1));
            const tmp = indices[i];
            indices[i] = indices[j];
            indices[j] = tmp;
        }
        const chosenMiddle = indices.slice(0, ROUND_LENGTH - 2).sort((a, b) => a - b).map(i => middle[i]);
        const chosenAnimals = [ANIMALS[0], ...chosenMiddle, ANIMALS[ANIMALS.length - 1]];

        const usedClockFaces = new Set();
        return chosenAnimals.map((animal, index) => {
            let hour24 = pick(animal.windowHours, rand);
            let minute = pick(mode.allowedMinutes, rand);

            // Avoid repeating the same 12-hour face in a single round
            let tries = 0;
            while (usedClockFaces.has(`${normalize12Hour(hour24)}:${minute}`) && tries < 20) {
                hour24 = pick(animal.windowHours, rand);
                minute = pick(mode.allowedMinutes, rand);
                tries++;
            }
            const { hour12, period } = to12Hour(hour24);
            usedClockFaces.add(`${hour12}:${minute}`);

            // In non-oclock modes, ensure we don't accidentally generate all :00 rounds
            if (mode.allowedMinutes.length > 1 && index === 1 && minute === 0) {
                const nonZero = mode.allowedMinutes.filter(m => m !== 0);
                minute = pick(nonZero, rand);
            }

            const { startHour12, startMinute } = pickStartPosition(hour12, minute, mode.stepMinutes, rand);
            return {
                index,
                animal,
                hour24,
                hour12,
                period,
                minute,
                digital: formatDigital(hour12, minute),
                spoken: formatSpokenTime(hour12, minute),
                task: pick(animal.tasks, rand),
                startHour12,
                startMinute
            };
        });
    }

    function checkTimeAnswer(target, current) {
        const th = normalize12Hour(target.hour12);
        const tm = ((target.minute % 60) + 60) % 60;
        const ch = normalize12Hour(current.hour12);
        const cm = ((current.minute % 60) + 60) % 60;

        const hourMatch = th === ch;
        const minuteMatch = tm === cm;
        if (hourMatch && minuteMatch) {
            return { correct: true, hourMatch: true, minuteMatch: true, hint: 'Spot on!' };
        }
        if (hourMatch && !minuteMatch) {
            return {
                correct: false,
                hourMatch: true,
                minuteMatch: false,
                hint: `Nice! The red hour hand is on ${th}. Now adjust the blue minute hand to :${pad2(tm)}!`
            };
        }
        if (!hourMatch && minuteMatch) {
            return {
                correct: false,
                hourMatch: false,
                minuteMatch: true,
                hint: `Great blue minute hand! Now point the red hour hand to ${th}.`
            };
        }
        // Check if hands were swapped (e.g. target 3:30, player put hour=6, min=15)
        const expectedHourAsMin = (th % 12) * 5;
        const expectedMinAsHour = tm === 0 ? 12 : Math.round(tm / 5) || 12;
        if (ch === expectedMinAsHour && cm === expectedHourAsMin) {
            return {
                correct: false,
                hourMatch: false,
                minuteMatch: false,
                hint: 'Ooh, close! Remember: the short RED hand is hours, and the long BLUE hand is minutes.'
            };
        }
        return {
            correct: false,
            hourMatch: false,
            minuteMatch: false,
            hint: `Almost! Point the short red hand to ${th} and the long blue hand to :${pad2(tm)}.`
        };
    }

    // ---------- Sky interpolation ----------
    const SKY_KEYFRAMES = [
        { h: 0,  phase: 'night',     top: [14, 21, 56],   mid: [27, 38, 92],   bot: [44, 54, 114],  hillB: [29, 64, 72],   hillF: [20, 48, 56],   stars: 1.0, moon: 1.0, sun: 0.0 },
        { h: 5,  phase: 'night',     top: [24, 30, 74],   mid: [54, 56, 112],  bot: [112, 86, 134], hillB: [42, 76, 80],   hillF: [30, 58, 62],   stars: 0.7, moon: 0.85, sun: 0.0 },
        { h: 6.5, phase: 'dawn',     top: [72, 116, 198], mid: [244, 152, 148], bot: [255, 216, 148], hillB: [98, 178, 108], hillF: [72, 152, 84],  stars: 0.1, moon: 0.1, sun: 0.9 },
        { h: 9,  phase: 'morning',   top: [58, 162, 245], mid: [130, 212, 255], bot: [216, 246, 255], hillB: [108, 206, 108], hillF: [78, 184, 86], stars: 0.0, moon: 0.0, sun: 1.0 },
        { h: 13, phase: 'noon',      top: [38, 148, 246], mid: [104, 202, 255], bot: [204, 242, 255], hillB: [96, 204, 100], hillF: [64, 178, 78],  stars: 0.0, moon: 0.0, sun: 1.0 },
        { h: 16.5, phase: 'afternoon', top: [64, 142, 232], mid: [152, 196, 248], bot: [255, 226, 176], hillB: [112, 192, 98], hillF: [82, 166, 76], stars: 0.0, moon: 0.0, sun: 1.0 },
        { h: 18.5, phase: 'sunset',  top: [78, 72, 158],  mid: [232, 112, 128], bot: [255, 190, 114], hillB: [92, 134, 86],  hillF: [62, 106, 68],  stars: 0.25, moon: 0.25, sun: 0.85 },
        { h: 20, phase: 'dusk',      top: [26, 36, 86],   mid: [62, 58, 124],  bot: [122, 84, 134], hillB: [44, 82, 80],   hillF: [30, 62, 62],   stars: 0.85, moon: 0.9, sun: 0.0 },
        { h: 21.5, phase: 'night',   top: [14, 21, 56],   mid: [27, 38, 92],   bot: [44, 54, 114],  hillB: [29, 64, 72],   hillF: [20, 48, 56],   stars: 1.0, moon: 1.0, sun: 0.0 },
        { h: 24, phase: 'night',     top: [14, 21, 56],   mid: [27, 38, 92],   bot: [44, 54, 114],  hillB: [29, 64, 72],   hillF: [20, 48, 56],   stars: 1.0, moon: 1.0, sun: 0.0 }
    ];

    function lerp(a, b, t) {
        return a + (b - a) * t;
    }

    function lerpRgb(c1, c2, t) {
        const r = Math.round(lerp(c1[0], c2[0], t));
        const g = Math.round(lerp(c1[1], c2[1], t));
        const b = Math.round(lerp(c1[2], c2[2], t));
        return `rgb(${r}, ${g}, ${b})`;
    }

    function skyStateForTime(hour24, minute) {
        const t = (normalize24Hour(hour24) + (((minute % 60) + 60) % 60) / 60) % 24;
        let a = SKY_KEYFRAMES[0];
        let b = SKY_KEYFRAMES[SKY_KEYFRAMES.length - 1];
        for (let i = 0; i < SKY_KEYFRAMES.length - 1; i++) {
            if (t >= SKY_KEYFRAMES[i].h && t <= SKY_KEYFRAMES[i + 1].h) {
                a = SKY_KEYFRAMES[i];
                b = SKY_KEYFRAMES[i + 1];
                break;
            }
        }
        const span = Math.max(0.001, b.h - a.h);
        const f = Math.min(1, Math.max(0, (t - a.h) / span));

        // Sun rises at 6:00 and sets at 19:30
        const sunProgress = Math.min(1, Math.max(0, (t - 6) / 13.5));
        // Moon arcs across the sky from 19:00 to 6:00
        const nightHours = t >= 19 ? t - 19 : t + 5;
        const moonProgress = Math.min(1, Math.max(0, nightHours / 11));

        const isDark = t < 6.2 || t >= 19.3;

        return {
            hourFloat: t,
            phase: f < 0.5 ? a.phase : b.phase,
            isDark,
            top: lerpRgb(a.top, b.top, f),
            mid: lerpRgb(a.mid, b.mid, f),
            bottom: lerpRgb(a.bot, b.bot, f),
            hillBack: lerpRgb(a.hillB, b.hillB, f),
            hillFront: lerpRgb(a.hillF, b.hillF, f),
            starOpacity: Number(lerp(a.stars, b.stars, f).toFixed(3)),
            moonOpacity: Number(lerp(a.moon, b.moon, f).toFixed(3)),
            sunOpacity: Number(lerp(a.sun, b.sun, f).toFixed(3)),
            sunProgress: Number(sunProgress.toFixed(4)),
            moonProgress: Number(moonProgress.toFixed(4))
        };
    }

    // ---------- Progress storage ----------
    function createEmptyProgress() {
        return {
            roundsCompleted: 0,
            totalStars: 0,
            helpedAnimals: [],
            modeWins: { oclock: 0, half: 0, quarter: 0, five: 0 }
        };
    }

    function createMemoryStore() {
        const map = new Map();
        return {
            getItem: k => (map.has(k) ? map.get(k) : null),
            setItem: (k, v) => map.set(k, String(v))
        };
    }

    function safeStorage(store) {
        if (store && typeof store.getItem === 'function' && typeof store.setItem === 'function') {
            return store;
        }
        try {
            if (typeof localStorage !== 'undefined' && localStorage) {
                const probe = '__ttz_probe__';
                localStorage.setItem(probe, '1');
                localStorage.removeItem(probe);
                return localStorage;
            }
        } catch {
            // Fall through to in-memory store
        }
        return createMemoryStore();
    }

    function loadProgress(store) {
        const s = safeStorage(store);
        const base = createEmptyProgress();
        try {
            const raw = s.getItem(STORAGE_KEY);
            if (!raw) return base;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return base;
            const validIds = new Set(ANIMALS.map(a => a.id));
            return {
                roundsCompleted: Math.max(0, Number(parsed.roundsCompleted) || 0),
                totalStars: Math.max(0, Number(parsed.totalStars) || 0),
                helpedAnimals: Array.isArray(parsed.helpedAnimals)
                    ? [...new Set(parsed.helpedAnimals.filter(id => validIds.has(id)))]
                    : [],
                modeWins: {
                    oclock: Math.max(0, Number(parsed.modeWins && parsed.modeWins.oclock) || 0),
                    half: Math.max(0, Number(parsed.modeWins && parsed.modeWins.half) || 0),
                    quarter: Math.max(0, Number(parsed.modeWins && parsed.modeWins.quarter) || 0),
                    five: Math.max(0, Number(parsed.modeWins && parsed.modeWins.five) || 0)
                }
            };
        } catch {
            return base;
        }
    }

    function saveProgress(progress, store) {
        const s = safeStorage(store);
        try {
            s.setItem(STORAGE_KEY, JSON.stringify(progress));
        } catch {
            // Ignore storage quota failures
        }
        return progress;
    }

    function recordRoundWin(modeId, helpedIds, starsEarned, store) {
        const prev = loadProgress(store);
        const validIds = new Set(ANIMALS.map(a => a.id));
        const merged = new Set(prev.helpedAnimals);
        const newlyCollected = [];
        for (const id of helpedIds || []) {
            if (validIds.has(id) && !merged.has(id)) {
                merged.add(id);
                newlyCollected.push(id);
            }
        }
        const next = {
            roundsCompleted: prev.roundsCompleted + 1,
            totalStars: prev.totalStars + Math.max(0, Number(starsEarned) || 0),
            helpedAnimals: [...merged],
            modeWins: { ...prev.modeWins }
        };
        if (Object.prototype.hasOwnProperty.call(next.modeWins, modeId)) {
            next.modeWins[modeId] += 1;
        }
        saveProgress(next, store);
        return { progress: next, newlyCollected };
    }

    return {
        ROUND_LENGTH,
        STORAGE_KEY,
        MODES,
        ANIMALS,
        mulberry32,
        normalize12Hour,
        normalize24Hour,
        to12Hour,
        formatDigital,
        formatDigital24As12,
        formatSpokenTime,
        formatSpeechPrompt,
        handAngles,
        angleToMinute,
        angleToHour,
        applyMinuteDrag,
        stepTime,
        animalForTime,
        createRound,
        checkTimeAnswer,
        skyStateForTime,
        createEmptyProgress,
        createMemoryStore,
        loadProgress,
        saveProgress,
        recordRoundWin
    };
}));
