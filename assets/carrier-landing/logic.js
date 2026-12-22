/* Carrier Landing rules and flight model, shared by the browser game and Node tests.
 *
 * Pure: no DOM, no three.js, no clock and no randomness. Everything moves in
 * fixed steps, so the same inputs always give the same landing.
 *
 * World: metres. +y up, +x right, and the plane flies toward -z. The ship sits at
 * the origin with its stern (where you arrive) at +z and its bow at -z. The ship
 * is under way: instead of moving it, the sea slides past toward +z.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.CarrierLogic = factory();
})(typeof window !== 'undefined' ? window : globalThis, () => {
    'use strict';

    const STEP = 1 / 120;
    const G = 9.81;
    const DEG = Math.PI / 180;

    const SHIP = {
        deckY: 6.6,          // landing deck above mean water
        sternZ: 75,          // where the deck starts
        towerZ: -60,         // face of the superstructure
        towerBackZ: -76,
        bowZ: -90,
        halfWidth: 12.5,     // deck edge
        clearHalfWidth: 9.4, // wheels further out than this clip the gear on the side walkways
        towerHalfWidth: 10.5,
        towerHeight: 11,
        speed: 4.5,          // how fast the sea slides past (ship's way through the water)
        wires: [55, 45, 35, 25],
        wireHalf: 8.66       // each cable runs this far either side of the middle
    };

    const PLANE = {
        mainGear: { y: -1.7, z: -1.6 },   // bottom of the main wheels, plane coordinates
        groundPitch: 11 * DEG,            // tail-dragger sitting on its tailwheel
        hook: { y: -0.14, z: 2.45, length: 1.9 },   // the tail hook's hinge and reach
        halfSpan: 4.2,
        approachSpeed: 33,
        stallSpeed: 22,
        thrust: 3.2,
        drag: 0.0016
    };

    const GLIDE = 4 * DEG;               // the ideal approach angle
    const AIM_Z = 42;                    // glide path meets the deck here: 2.3 m over the stern
    const START_OUT = 700;               // metres short of the stern
    // On the glide path, wheels and all; each mission starts somewhere off this.
    const START = { z: SHIP.sternZ + START_OUT, y: SHIP.deckY + Math.tan(GLIDE) * (SHIP.sternZ + START_OUT - AIM_Z) + 1.9 };
    const FLARE = -4.4 * DEG;            // the path the ideal pilot rounds out to
    const TRIM = -GLIDE;                 // hands off, the plane holds the glide angle
    const PITCH_AUTHORITY = 10 * DEG;
    const MAX_BANK = 40 * DEG;

    // band: how far off centre the help is content to leave you, in metres.
    // nearBank: the steepest bank allowed right by the deck.
    // burble: how hard the sinking air behind the ship pulls you down, m/s.
    // Cues that stay ahead of a slow reaction. Lineup: metres counted per radian
    // of bank, seconds a change must hold, seconds a reversal must hold, and how
    // long the last arrow is remembered. lead: seconds the ball looks ahead.
    const CUE = { bank: 15, line: 0.12, reverse: 0.35, memory: 1.5, lead: 0.6 };
    const HELP = {
        rookie: { id: 'rookie', name: 'Rookie', blurb: 'It will get you there. Steer for 3 stars.', assist: 1, autoThrottle: true, brake: 11, band: 6.6, nearBank: 11 * DEG, burble: 0.12 },
        pilot: { id: 'pilot', name: 'Pilot', blurb: 'We control your speed. You line up and land.', assist: 0.22, autoThrottle: true, brake: 9.5, band: 0, nearBank: 18 * DEG, burble: 0.5 },
        ace: { id: 'ace', name: 'Ace', blurb: 'No help. You fly the power too.', assist: 0, autoThrottle: false, brake: 7, band: 0, nearBank: 28 * DEG, burble: 0.9 }
    };

    const MISSIONS = [
        {
            id: 'calm', name: 'Calm Morning', blurb: 'Teal water, a steady deck and clear sky.',
            sea: 1, wind: 0, gust: 0.15, lift: 0,
            deck: { heave: 0.07, pitch: 0.12 * DEG, roll: 0.18 * DEG },
            start: { x: 34, heading: 0.04, high: 3 }
        },
        {
            id: 'golden', name: 'Golden Hour', blurb: 'Low evening sun and long warm shadows.',
            sea: 1.15, wind: -1.1, gust: 0.35, lift: 0.1,
            deck: { heave: 0.12, pitch: 0.2 * DEG, roll: 0.35 * DEG },
            start: { x: -40, heading: -0.04, high: -5 }
        },
        {
            id: 'crosswind', name: 'Crosswind', blurb: 'A stiff breeze pushes you to the right.',
            sea: 1.45, wind: 3.6, gust: 1.1, lift: 0.3,
            deck: { heave: 0.2, pitch: 0.3 * DEG, roll: 0.6 * DEG },
            shift: 1.6,
            start: { x: 30, heading: -0.02, high: 9 }
        },
        {
            id: 'rolling', name: 'Rolling Sea', blurb: 'Grey sky and a deck that pitches and rolls.',
            sea: 2.5, wind: -1.6, gust: 1.3, lift: 0.55,
            deck: { heave: 0.85, pitch: 1.15 * DEG, roll: 2.1 * DEG },
            shift: -1.4,
            start: { x: -34, heading: -0.05, high: 7 }
        },
        {
            id: 'night', name: 'Night Landing', blurb: 'Moonlight and a lit deck.',
            sea: 1, wind: 0.9, gust: 0.35, lift: 0.1,
            deck: { heave: 0.14, pitch: 0.22 * DEG, roll: 0.35 * DEG },
            shift: 1.3,
            start: { x: 44, heading: 0.03, high: -4 }
        }
    ];

    const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
    const lerp = (a, b, t) => a + (b - a) * t;
    const smooth = (a, b, v) => {
        const t = clamp((v - a) / (b - a), 0, 1);
        return t * t * (3 - 2 * t);
    };
    const missionAt = (i) => MISSIONS[clamp(Math.floor(Number(i) || 0), 0, MISSIONS.length - 1)];
    const helpFor = (id) => (Object.prototype.hasOwnProperty.call(HELP, id) ? HELP[id] : HELP.rookie);

    /* ---------- The sea ----------
     * Gerstner waves. ocean.js feeds these same numbers to its shader, so the CPU
     * (splashes, floating boats) agrees with what is drawn.
     */
    const WAVE_BASE = [
        // length, amplitude, heading (radians), sideways steepness
        [83, 0.24, 0.35, 0.6],
        [47, 0.18, -0.55, 0.65],
        [29, 0.10, 0.95, 0.7],
        [17.5, 0.062, -0.15, 0.7],
        [11, 0.040, 1.55, 0.65],
        [6.8, 0.024, -1.1, 0.6]
    ];

    function waveSet(mission) {
        return WAVE_BASE.map(([length, amp, angle, steep]) => {
            const k = (2 * Math.PI) / length;
            return {
                length,
                amp: amp * mission.sea,
                dx: Math.sin(angle),
                dz: Math.cos(angle),
                k,
                omega: Math.sqrt(G * k),
                steep
            };
        });
    }

    // Offset of the water particle that started at (x, z).
    function waveDisplacement(waves, x, z, t, out) {
        const o = out || { x: 0, y: 0, z: 0 };
        o.x = o.y = o.z = 0;
        const zz = z - SHIP.speed * t;
        for (let i = 0; i < waves.length; i++) {
            const w = waves[i];
            const f = w.k * (w.dx * x + w.dz * zz) - w.omega * t;
            const c = Math.cos(f);
            o.x += w.steep * w.amp * w.dx * c;
            o.y += w.amp * Math.sin(f);
            o.z += w.steep * w.amp * w.dz * c;
        }
        return o;
    }

    // Height of the surface above a fixed point, undoing the sideways motion.
    function waveHeight(waves, x, z, t) {
        let px = x, pz = z;
        const d = { x: 0, y: 0, z: 0 };
        for (let i = 0; i < 3; i++) {
            waveDisplacement(waves, px, pz, t, d);
            px = x - d.x;
            pz = z - d.z;
        }
        return waveDisplacement(waves, px, pz, t, d).y;
    }

    /* ---------- The ship ---------- */
    function shipPose(mission, t) {
        const d = mission.deck;
        return {
            heave: d.heave * (Math.sin(t * 0.83 + 1.1) * 0.8 + Math.sin(t * 1.37) * 0.2),
            pitch: d.pitch * (Math.sin(t * 0.69) * 0.85 + Math.sin(t * 1.21 + 2) * 0.15),
            roll: d.roll * (Math.sin(t * 0.57 + 2.3) * 0.8 + Math.sin(t * 1.03 + 0.4) * 0.2)
        };
    }

    // Deck surface height under (x, z) for a ship pose.
    function deckHeight(pose, x, z) {
        return SHIP.deckY + pose.heave - z * Math.sin(pose.pitch) + x * Math.sin(pose.roll);
    }

    // How far the wheels hang below the centre of the plane at a given nose-up angle.
    function gearDrop(pitch) {
        return -(PLANE.mainGear.y * Math.cos(pitch) - PLANE.mainGear.z * Math.sin(pitch));
    }

    // With wheels on the deck: how far the hook is swung down, and where its tip
    // ends up (metres behind the centre, and above the deck). The model and the
    // wires both use this, so the hook really is what catches them.
    function hookReach(pitch) {
        const { y, z, length } = PLANE.hook;
        const hinge = gearDrop(pitch) + y * Math.cos(pitch) - z * Math.sin(pitch);
        const angle = clamp(Math.asin(clamp((hinge - 0.05) / length, -1, 1)) - pitch, -0.1, 1.1);
        const ty = y - Math.sin(angle) * length, tz = z + Math.cos(angle) * length;
        return {
            angle,
            back: ty * Math.sin(pitch) + tz * Math.cos(pitch),
            height: gearDrop(pitch) + ty * Math.cos(pitch) - tz * Math.sin(pitch)
        };
    }

    const overDeck = (x, z) => z <= SHIP.sternZ && z >= SHIP.towerZ && Math.abs(x) <= SHIP.halfWidth;

    // Height the wheels should be at, on the ideal glide path, this far out.
    function glideHeight(deckY, z) {
        return deckY + Math.tan(GLIDE) * (z - AIM_Z);
    }

    /* ---------- A flight ---------- */
    function createFlight(missionIndex, helpId) {
        const mission = missionAt(missionIndex);
        const help = helpFor(helpId);
        const flight = {
            missionIndex: MISSIONS.indexOf(mission),
            mission,
            help,
            waves: waveSet(mission),
            state: 'ready',
            t: 0,
            attempts: 1,
            goArounds: 0,
            events: [],
            pose: shipPose(mission, 0)
        };
        resetApproach(flight);
        return flight;
    }

    function resetApproach(f) {
        const s = f.mission.start;
        Object.assign(f, {
            x: s.x, y: START.y + s.high, z: START.z,
            speed: PLANE.approachSpeed,
            heading: s.heading,
            path: TRIM,
            bank: 0,
            pitch: TRIM + 5 * DEG,
            throttle: 0.42,
            vy: PLANE.approachSpeed * Math.sin(TRIM),
            vx: 0,
            vz: -PLANE.approachSpeed,
            flightTime: 0,
            groundTime: 0,
            endTime: 0,
            stall: 0,
            wire: 0,
            bounces: 0,
            touch: null,
            fail: null,
            result: null,
            canGoAround: false,
            onDeck: false,
            callout: '',
            calloutTime: -9,
            lastElevator: 0,
            lastAileron: 0,
            boltered: false,
            outcome: null,
            steered: 0,
            sink: null,
            waveoff: false,       // latched: once told to go round, nothing says otherwise
            goCall: false,
            gustCalled: false,
            steadyTime: 0,
            steadyGood: 0,
            steadyRun: 0,
            steadyCalled: false,
            scraped: false,
            said: {},
            calloutTag: null,
            cue: { glide: 'on', line: 'on', height: 0, ball: 0, glideError: 0, lineError: 0, glideWait: 0, lineWait: 0, glideNext: null, lineNext: null, lineWay: null, lineQuiet: 0 }
        });
        return f;
    }

    function start(f) {
        if (f.state === 'ready') f.state = 'flying';
        return f;
    }

    function goAround(f) {
        if (!f.canGoAround) return false;
        const n = f.goArounds + 1;
        resetApproach(f);
        f.goArounds = n;
        f.state = 'flying';
        emit(f, 'again', {});
        return true;
    }

    function emit(f, type, data) {
        f.events.push(Object.assign({ type }, data));
    }

    // tag: what must stay true for this call to stay on screen. repeat: the
    // shortest time before the same words are said again.
    function say(f, text, urgent, tag = null, repeat = 4.5) {
        if (!urgent && f.t - f.calloutTime < 2.6) return;
        if (f.t - (f.said[text] ?? -99) < repeat) return;
        f.callout = text;
        f.calloutTime = f.t;
        f.said[text] = f.t;
        f.calloutTag = tag;
        emit(f, 'callout', { text });
    }

    // Take a call down the moment it stops being true.
    function hush(f) {
        const tag = f.calloutTag;
        if (!tag) return;
        const holds = Object.entries(tag).every(([key, value]) => (
            key === 'banked' ? Math.abs(f.bank) > 7 * DEG : f.cue[key] === value
        ));
        if (holds && f.state === 'flying') return;
        f.calloutTag = null;
        emit(f, 'hush', {});
    }

    // Behind the ship the air sinks. Every approach crosses it.
    function burbleAt(f) {
        const out = f.z - SHIP.sternZ;
        return f.help.burble * smooth(15, 45, out) * (1 - smooth(100, 140, out));
    }

    // Some missions have one gust front, felt inside 350 m.
    function windAt(f) {
        return f.mission.wind + (f.mission.shift || 0) * (1 - smooth(300, 350, f.z - SHIP.sternZ));
    }

    // Wheel height above whatever is under the plane.
    function wheelHeight(f) {
        const surface = overDeck(f.x, f.z) ? deckHeight(f.pose, f.x, f.z) : 0;
        return f.y - gearDrop(f.pitch) - surface;
    }

    // The deck height the glide path is measured from. Far out it is the average
    // deck; close in it is where the stern will be when you get there, so a
    // pitching ship does not drag the path up and down.
    function glideDeck(f) {
        const out = f.z - SHIP.sternZ;
        if (out <= 0) return deckHeight(f.pose, 0, clamp(f.z, AIM_Z, SHIP.sternZ));
        const arrive = out / Math.max(20, -f.vz);
        const then = deckHeight(shipPose(f.mission, f.t + arrive), 0, SHIP.sternZ);
        return lerp(then, SHIP.deckY, smooth(320, 620, out));
    }

    // Where the wheels should be now. A heaving stern gets a little extra room.
    function glideTarget(f) {
        const out = f.z - SHIP.sternZ;
        const spare = f.mission.deck.heave * 0.5 * smooth(-10, 0, out) * (1 - smooth(60, 220, out));
        return glideHeight(glideDeck(f), f.z) + spare;
    }

    // Where a good pilot would point the plane. band leaves it that far off centre.
    function guidance(f, band = 0) {
        const look = clamp((f.z - AIM_Z) * 0.42, 70, 260);
        const crab = Math.asin(clamp(-windAt(f) / Math.max(20, f.speed), -0.4, 0.4));
        const spare = f.x - clamp(f.x, -band, band);
        const heading = crab + Math.atan2(-spare, look);
        const bank = clamp((heading - f.heading) * 2.4, -24 * DEG, 24 * DEG);
        const wanted = glideTarget(f);
        const wheels = f.y - gearDrop(f.pitch);
        let path = -GLIDE + clamp((wanted - wheels) * 0.014, -0.075, 0.09) + burbleAt(f) / Math.max(20, f.speed);
        // Flare: round out just above the deck so the wheels kiss it.
        const under = deckHeight(f.pose, 0, clamp(f.z, SHIP.towerZ, SHIP.sternZ));
        const h = wheels - under;
        if (f.z < SHIP.sternZ + 20 && h < 1.6) {
            path = lerp(FLARE, path, clamp(h / 1.6, 0, 1));
            if (f.z < SHIP.sternZ && f.z > SHIP.towerZ) path = Math.min(path, FLARE + 0.2 * DEG);
        }
        // A deck that is falling away still has to be caught up with.
        if (f.z < SHIP.sternZ && f.z > SHIP.towerZ) path = Math.min(path, closingPath(f, 1.7 + 0.8 * clamp(h, 0, 3)));
        return { heading, bank, path, wanted, crab };
    }

    // How fast the deck under a moving plane is coming up (or, below zero, dropping away).
    function deckRise(f) {
        const ahead = 0.1;
        const later = deckHeight(shipPose(f.mission, f.t + ahead), f.x, f.z + f.vz * ahead);
        return (later - deckHeight(f.pose, f.x, f.z)) / ahead;
    }

    // The flight path that still sinks toward a moving deck at `rate` metres a second.
    function closingPath(f, rate) {
        return Math.asin(clamp((deckRise(f) - rate) / Math.max(20, f.speed), -0.14, 0.1));
    }

    // How far right you need to go: where you will be in a couple of seconds.
    // The bank counts heavily, so an arrow goes dark while the wings are still
    // tipped and there is time to let go.
    function lineupError(f) {
        return -f.x - f.vx * 2.2 - f.bank * CUE.bank;
    }

    // The steepest bank allowed here: gentler the nearer the deck.
    function bankLimit(f) {
        return lerp(f.help.nearBank, MAX_BANK, smooth(0, 100, f.z - SHIP.sternZ));
    }

    // Where the hook's tip is, seen from above. The cables, the catch and the
    // sparks all use this one point.
    function hookPoint(f) {
        const back = hookReach(f.pitch).back;
        return { x: f.x - Math.sin(f.heading) * back, z: f.z + Math.cos(f.heading) * back };
    }

    // Keyboard taps are a little gentler than a held key.
    const keyAuthority = (held) => (held < 0.3 ? 0.72 : 1);

    function autoThrottle(f, target) {
        const need = PLANE.drag * f.speed * f.speed + 0.7 * G * Math.sin(f.path) + 0.9 * (target - f.speed);
        return clamp(need / PLANE.thrust, 0, 1);
    }

    // A hands-on pilot that flies the plane well. Used by the tests and demos.
    function autopilot(f) {
        const g = guidance(f);
        const elevator = clamp((g.path - TRIM) / PITCH_AUTHORITY + (g.path - f.path) * 2, -1, 1);
        const onGround = f.state === 'rollout';
        const goRound = f.goCall && !f.help.autoThrottle;
        return {
            roll: onGround ? clamp(-f.x * 0.04 - f.heading * 4, -1, 1) : clamp(g.bank / MAX_BANK, -1, 1),
            pitch: elevator,
            throttle: goRound ? 1 : onGround ? 0 : autoThrottle(f, PLANE.approachSpeed),
            cut: onGround && !goRound
        };
    }

    function step(f, dt, input) {
        const h = clamp(dt || STEP, 0, 0.05);
        const inp = input || {};
        const roll = clamp(Number(inp.roll) || 0, -1, 1);
        const elevator = clamp(Number(inp.pitch) || 0, -1, 1);
        f.t += h;
        f.pose = shipPose(f.mission, f.t);
        f.lastAileron = roll;
        f.lastElevator = elevator;
        if (f.state === 'flying' || f.state === 'bolter') stepAir(f, h, roll, elevator, inp);
        else if (f.state === 'rollout') stepDeck(f, h, roll, elevator, inp);
        else if (f.state === 'stopped') {
            f.y = deckHeight(f.pose, f.x, f.z) + gearDrop(f.pitch);
            f.endTime += h;
            if (f.endTime > 2.2) finish(f);
        } else if (f.state === 'splash' || f.state === 'crash') {
            stepWreck(f, h);
            f.endTime += h;
            if (f.endTime > 2.4) finish(f);
        }
        return f;
    }

    function throttleFor(f, inp) {
        if (inp.cut) return 0;
        if (!f.help.autoThrottle) return clamp(Number(inp.throttle) || 0, 0, 1);
        const target = PLANE.approachSpeed + (f.state === 'bolter' ? 6 : 0);
        return clamp(autoThrottle(f, target) + clamp(Number(inp.boost) || 0, -1, 1) * 0.55, 0, 1);
    }

    function stepAir(f, h, roll, elevator, inp) {
        f.flightTime += h;
        // Ace, told to go round: full power with the nose up commits to it, and
        // from here the plane is flown clear of the bridge.
        if (f.state === 'flying' && f.goCall && !f.help.autoThrottle && !inp.cut && Number(inp.throttle) > 0.75 && elevator > 0.2) {
            f.waveoff = f.boltered = true;
            f.state = 'bolter';
            emit(f, 'bolter', { waveoff: true });
        }
        const bolting = f.state === 'bolter';
        const assist = bolting ? 0 : f.help.assist;
        const past = f.z < SHIP.sternZ - 140 || f.z < SHIP.bowZ - 5;
        const out = f.z - SHIP.sternZ;
        if (Math.abs(roll) > 0.12) f.steered += h;
        // Until you take over, a Rookie is flown down safely but off to one side.
        const passenger = isPassenger(f);
        const g = guidance(f, f.help.band);
        if (passenger) {
            const park = guidance(Object.assign({}, f, { x: f.x - Math.sign(f.mission.start.x) * f.help.band }));
            g.bank = park.bank;
        }
        // Missed the deck: full power until clear, whatever the lever says.
        const climbing = bolting && f.z > SHIP.towerBackZ - 6;
        f.throttle += ((climbing ? 1 : throttleFor(f, inp)) - f.throttle) * Math.min(1, h * 4);

        // Bank: the stick asks for an angle, letting go rolls back level.
        const limit = bankLimit(f);
        let bankTarget = roll * limit;
        if (assist && !past) {
            // Rookies are steered to the deck. Pilots are only helped to fly
            // straight into the wind: finding the middle is up to them.
            const aim = f.help.band ? g.bank : clamp((g.crab - f.heading) * 2.4, -24 * DEG, 24 * DEG);
            let help = aim * assist * (1 - 0.75 * Math.abs(roll));
            // Rookies are never allowed to drift off the side of the ship.
            if (f.help.band && out < 260) {
                const drift = f.x + f.vx * 1.6;
                const spill = drift - clamp(drift, -f.help.band + 0.4, f.help.band - 0.4);
                help -= spill * 0.16 * (1 - smooth(150, 260, out));
            }
            bankTarget += help;
        }
        f.stall = smooth(PLANE.stallSpeed + 2.5, PLANE.stallSpeed - 2, f.speed);
        bankTarget = clamp(bankTarget, -limit, limit) + f.stall * Math.sin(f.t * 5.3) * 14 * DEG;
        f.bank += (clamp(bankTarget, -MAX_BANK, MAX_BANK) - f.bank) * Math.min(1, h * 2.6);

        // Coordinated turn.
        f.heading += (G * Math.tan(f.bank) / Math.max(18, f.speed)) * h;
        if (f.heading > Math.PI) f.heading -= 2 * Math.PI;
        if (f.heading < -Math.PI) f.heading += 2 * Math.PI;

        // Climbing out: steep enough, whatever the stick says.
        const need = bolting ? towerPath(f) : -1;

        // Flight path follows the stick with a little lag.
        let pathTarget = TRIM + elevator * PITCH_AUTHORITY;
        // No pushing the nose down into the bridge on the way round.
        if (bolting) pathTarget = bolterPath(f) + (climbing ? Math.max(0, elevator) : elevator) * PITCH_AUTHORITY;
        if (assist && !past) {
            const share = assist >= 1 ? 1 - 0.65 * Math.abs(elevator) : assist;
            pathTarget = lerp(pathTarget, g.path, share) + (assist >= 1 ? elevator * 2.5 * DEG : 0);
        }
        // Right over the deck, helped pilots can round out but not balloon away.
        if (f.help.autoThrottle && elevator > 0 && !bolting && out < 30 && f.z > SHIP.towerZ && wheelHeight(f) < 3.5) {
            pathTarget = Math.min(pathTarget, closingPath(f, 0.9));
        }
        // An Ace who opens the throttle right up has the power to climb steeply.
        if (!f.help.autoThrottle && !bolting && elevator > 0) pathTarget += elevator * smooth(0.65, 1, f.throttle) * 9 * DEG;
        // Without thrust there is nothing to climb with.
        if (f.throttle < 0.3) pathTarget = Math.min(pathTarget, lerp(-4.5 * DEG, 12 * DEG, f.throttle / 0.3));
        if (f.stall) pathTarget = lerp(pathTarget, -11 * DEG, f.stall);
        const authority = clamp((f.speed - 14) / 18, 0.25, 1);
        f.path += (pathTarget - f.path) * Math.min(1, h * 1.9 * authority);
        f.path = clamp(f.path, -16 * DEG, 24 * DEG);
        if (need > f.path) f.path = need;

        // Speed trades with height.
        f.speed += (PLANE.thrust * f.throttle - PLANE.drag * f.speed * f.speed - 0.7 * G * Math.sin(f.path)) * h;
        f.speed = clamp(f.speed, 16, 55);

        const aoa = clamp(4.4 * DEG + (PLANE.approachSpeed - f.speed) * 0.42 * DEG, 1.5 * DEG, 12 * DEG);
        f.pitch += (f.path + aoa - f.pitch) * Math.min(1, h * 6);

        const gust = f.mission.gust * (Math.sin(f.t * 0.71 + 0.6) * 0.65 + Math.sin(f.t * 1.93) * 0.35);
        if (f.mission.shift && !f.gustCalled && out < 390 && out > 0 && !bolting) {
            f.gustCalled = true;
            say(f, 'Wind’s picking up.', true);
        }
        const lift = f.mission.lift * (Math.sin(f.t * 1.31) * 0.6 + Math.sin(f.t * 2.77 + 1) * 0.4);

        // Ground effect: a cushion of air softens the last few metres.
        const before = wheelHeight(f);
        let vy = f.speed * Math.sin(f.path) + lift;
        // The cushion rides with the surface, so a falling deck does not leave you floating.
        const rise = overDeck(f.x, f.z) ? deckRise(f) : 0;
        if (vy < rise && before < 7) {
            const near = 1 - clamp(before / 7, 0, 1);
            vy = rise + (vy - rise) * (1 - 0.28 * near * near);
        }
        vy -= f.stall * 3.5 + (bolting ? 0 : burbleAt(f));

        const prevZ = f.z;
        f.vx = f.speed * Math.cos(f.path) * Math.sin(f.heading) + windAt(f) + gust;
        f.vz = -f.speed * Math.cos(f.path) * Math.cos(f.heading);
        f.vy = vy;
        f.x += f.vx * h;
        f.y = Math.min(400, f.y + vy * h);
        f.z += f.vz * h;

        collide(f, prevZ, h, inp);
        if (f.state === 'flying') judgeLanding(f, h);
        if (f.state === 'flying' || f.state === 'bolter') {
            const lost = f.z < SHIP.bowZ - 30 || Math.abs(f.x) > 650 || f.z > START.z + 500;
            f.canGoAround = lost || toldToGo(f);
            if (f.z < -520 || Math.abs(f.x) > 900 || f.z > START.z + 900) goAround(f);
            else if (f.state === 'flying') {
                updateCues(f, h);
                trackSteady(f, h);
                if (toldToGo(f)) say(f, GO_ROUND, true);
                else coach(f);
            }
        }
        hush(f);
    }

    const isPassenger = (f) => f.help.band > 0 && f.steered < 0.5;

    // An Ace who must go round: nothing may now say "nose down" or "cut".
    const toldToGo = (f) => f.goCall && !f.help.autoThrottle && !f.wire;
    const GO_ROUND = 'Full power and pull up!';

    // Over the stern and still in the air: will this end on a wire, or stop in
    // time? If neither, say so now, while there is still room to climb away.
    function judgeLanding(f, h) {
        if (f.z > SHIP.sternZ + 15 || f.z < SHIP.towerZ || Math.abs(f.x) > SHIP.halfWidth + 4) return;
        const height = f.y - gearDrop(f.pitch) - deckHeight(f.pose, f.x, clamp(f.z, SHIP.towerZ, SHIP.sternZ));
        const sink = deckRise(f) - f.vy;
        f.sink = f.sink === null ? sink : f.sink + (sink - f.sink) * Math.min(1, h * 6);
        const after = Math.max(0, height) / Math.max(1.8, f.sink);
        const touch = f.z + f.vz * after;
        const stopBy = SHIP.towerZ + 7 + (f.speed * f.speed) / (2 * f.help.brake);
        const long = !(touch >= stopBy && (f.z > stopBy - 6 || height < 0.15));
        // Coming down with a wheel over the side: helped pilots go round instead.
        const wide = f.help.autoThrottle && f.z < SHIP.sternZ + 2 && height < 2.5 && Math.abs(f.x + f.vx * Math.min(after, 0.8)) > SHIP.clearHalfWidth - 0.2;
        if (!long && !wide) return;
        if (!f.help.autoThrottle) {
            if (!f.goCall) {
                f.goCall = true;
                say(f, GO_ROUND, true);
            }
            return;
        }
        f.waveoff = f.goCall = f.boltered = true;
        f.state = 'bolter';
        emit(f, 'bolter', { waveoff: true });
        say(f, 'Go around! Full power.', true);
    }

    // The climb that just clears the top of the superstructure from here.
    function towerPath(f) {
        if (f.z < SHIP.towerBackZ - 4) return -1;
        const top = deckHeight(f.pose, 0, SHIP.towerZ) + SHIP.towerHeight + 3;
        if (f.y >= top) return 0;
        return Math.min(60 * DEG, Math.atan2(top - f.y, Math.max(2, f.z - 3.5 - SHIP.towerZ)));
    }

    // A steady run in, from 450 m to 100 m, earns points of its own.
    function trackSteady(f, h) {
        const out = f.z - SHIP.sternZ;
        if (out > 450 || out < 100) return;
        const good = !isPassenger(f) && Math.abs(f.x) < 5 && Math.abs(f.cue.height) < 1.6;
        f.steadyTime += h;
        if (good) f.steadyGood += h;
        f.steadyRun = good ? f.steadyRun + h : 0;
        // Never while an arrow or the ball is asking for something.
        if (f.steadyRun > 2.5 && !f.steadyCalled && f.cue.glide === 'on' && f.cue.line === 'on') {
            f.steadyCalled = true;
            say(f, 'Steady. Hold it there.', true, { glide: 'on', line: 'on' });
        }
    }

    // Where the orange ball sits, -1 (bottom) to 1 (top), on the screen and on
    // the ship's light alike. While it reads ON PATH it stays on the green lines
    // (0.11 of the travel is about 6 px); outside them it moves off smoothly.
    const BALL_ON = 0.11;
    function placeBall(c, h) {
        const way = c.glide === 'high' ? 1 : c.glide === 'low' ? -1 : 0;
        const target = way
            ? way * clamp(0.2 + Math.max(0, way * c.glideError - 0.65) * 0.5, 0.2, 1)
            : clamp(c.glideError * 0.09, -BALL_ON, BALL_ON);
        // It leaves from the edge of the lines on the side the word names.
        if (way && way * c.ball < BALL_ON) c.ball = way * BALL_ON;
        c.ball += (target - c.ball) * Math.min(1, h * 12);
        if (!way) c.ball = clamp(c.ball, -BALL_ON, BALL_ON);
    }

    // A cue changes only once the same new answer has held for a moment, so
    // nothing flickers.
    function settle(cue, key, wanted, h, hold = 0.35) {
        if (wanted === cue[key] || wanted !== cue[`${key}Next`]) {
            cue[`${key}Next`] = wanted;
            cue[`${key}Wait`] = 0;
        }
        if (wanted !== cue[key] && (cue[`${key}Wait`] += h) >= hold) {
            cue[key] = wanted;
            cue[`${key}Wait`] = 0;
        }
    }

    // The one reading of "high, low, left, right" that the ball, arrows and radio share.
    function updateCues(f, h) {
        const c = f.cue;
        const out = Math.max(0, f.z - SHIP.sternZ);
        const wheels = f.y - gearDrop(f.pitch);
        const scale = 0.9 + out * 0.016;
        c.height = (wheels - glideTarget(f)) / scale;
        // The ball reads where you will be in a moment, so it answers as soon
        // as you pull or push, and settles before you overshoot.
        c.glideError = c.height + CUE.lead * f.speed * (f.path - TRIM) / scale;
        if (toldToGo(f)) {
            c.glide = c.line = 'on';
            c.glideError = c.lineError = c.ball = 0;
            return;
        }
        const edge = c.glide === 'on' ? 1 : 0.65;
        settle(c, 'glide', c.glideError > edge ? 'high' : c.glideError < -edge ? 'low' : 'on', h);
        placeBall(c, h);
        c.lineError = lineupError(f);
        const width = (1 + out * 0.004) * (c.line === 'on' ? 1 : 0.7);
        const line = c.lineError > width ? 'right' : c.lineError < -width ? 'left' : 'on';
        // An arrow goes dark quickly. Pointing the other way takes an error that
        // lasts, so the arrows never chase the plane from side to side.
        const back = line !== 'on' && c.lineWay && line !== c.lineWay && c.lineQuiet < CUE.memory;
        settle(c, 'line', line, h, back ? CUE.reverse : CUE.line);
        if (c.line === 'on') c.lineQuiet += h;
        else {
            c.lineWay = c.line;
            c.lineQuiet = 0;
        }
    }

    function collide(f, prevZ, h, inp) {
        const drop = gearDrop(f.pitch);
        const wheels = f.y - drop;

        // The superstructure.
        if (f.z - 3 < SHIP.towerZ && f.z > SHIP.towerBackZ - 4 &&
            Math.abs(f.x) < SHIP.towerHalfWidth + PLANE.halfSpan * 0.7 &&
            f.y - 1 < deckHeight(f.pose, f.x, f.z) + SHIP.towerHeight) {
            return wreck(f, 'crash', 'tower');
        }

        const deckY = deckHeight(f.pose, f.x, clamp(f.z, SHIP.towerZ, SHIP.sternZ));
        const inside = overDeck(f.x, f.z);
        // The ramp: arriving at the stern below deck height.
        if (prevZ > SHIP.sternZ && f.z <= SHIP.sternZ && Math.abs(f.x) < SHIP.halfWidth + 1.5 && wheels < deckY - 0.3) {
            if (f.y > 1) return wreck(f, 'crash', 'ramp');
        }
        // Alongside the hull, below the deck.
        if (f.z <= SHIP.sternZ && f.z > SHIP.towerBackZ && Math.abs(f.x) < SHIP.halfWidth + 1.2 && f.y < deckY - 1.2 && f.y > 0.5) {
            return wreck(f, 'crash', 'hull');
        }

        if (inside) {
            const deckRate = (deckHeight(shipPose(f.mission, f.t + h), f.x, f.z) - deckY) / h;
            const sink = deckRate - f.vy;
            if (wheels <= deckY && f.y > deckY - 1.2) {
                if (sink > -0.4) return touchdown(f, Math.max(0, sink), deckY, inp);
                f.y = deckY + drop;
            }
        } else {
            const water = waveHeight(f.waves, f.x, f.z, f.t);
            if (wheels <= water + 0.05 || f.y < water + 0.9) return wreck(f, 'splash', 'water');
        }
    }

    function touchdown(f, sink, deckY, inp) {
        // Told to go round and the wheels brush the deck: a touch and go.
        if (f.waveoff) {
            f.y = deckY + gearDrop(f.pitch) + 0.02;
            f.path = Math.max(f.path, 6 * DEG);
            emit(f, 'touchdown', { sink, x: f.x, z: f.z });
            return;
        }
        if (Math.abs(f.x) > SHIP.clearHalfWidth) return wreck(f, 'crash', 'side');
        if (Math.abs(f.bank) > 22 * DEG) return wreck(f, 'crash', 'wingtip');
        if (sink > 7) return wreck(f, 'crash', 'hard');
        // A wingtip kisses the deck: it rocks, it costs points, it is not a crash.
        if (Math.abs(f.bank) > 16 * DEG && !f.scraped) {
            f.scraped = true;
            emit(f, 'scrape', { side: Math.sign(f.bank), x: f.x, z: f.z });
            say(f, 'Watch your wings!', true);
        }

        if (!f.touch) f.touch = { offset: f.x, z: f.z, sink, speed: f.speed, bank: f.bank };
        // A deck coming up to meet you is not a heavy landing.
        if (sink > 3.8 + f.mission.deck.heave * 0.65 && f.bounces < 2) {
            f.bounces++;
            f.y = deckY + gearDrop(f.pitch) + 0.02;
            f.path = Math.asin(clamp(sink * 0.26 / f.speed, 0, 0.3));
            f.speed *= 0.93;
            f.touch.sink = Math.max(f.touch.sink, sink);
            emit(f, 'bounce', { sink });
            say(f, 'Bounce!', true);
            return;
        }
        if (!f.bounces) Object.assign(f.touch, { offset: f.x, z: f.z, sink, speed: f.speed, bank: f.bank });
        f.state = 'rollout';
        f.onDeck = true;
        f.groundTime = 0;
        f.y = deckY + gearDrop(f.pitch);
        f.vy = 0;
        f.path = 0;
        emit(f, 'touchdown', { sink, x: f.x, z: f.z });
    }

    function stepDeck(f, h, roll, elevator, inp) {
        f.groundTime += h;
        const help = f.help;
        const lever = clamp(Number(inp.throttle) || 0, 0, 1);
        const wantPower = help.autoThrottle ? Number(inp.boost) > 0.5 : lever > 0.7 && !inp.cut;
        let power = help.autoThrottle || inp.cut ? (wantPower ? 1 : 0) : lever;
        const prevZ = f.z;
        if (f.boltered) power = 1;
        f.throttle += (power - f.throttle) * Math.min(1, h * 5);

        // Steering on the wheels, gentle self-straightening with help.
        const grip = clamp(f.speed / 24, 0, 1);
        f.heading += roll * 0.32 * grip * h;
        f.heading -= f.heading * Math.min(1, h * (0.6 + help.assist * 2.4));
        if (help.assist >= 1 && Math.abs(roll) < 0.1) f.x -= clamp(f.x * 0.22, -1.2, 1.2) * grip * h;
        f.bank *= Math.max(0, 1 - h * 8);

        let accel;
        if (f.boltered) accel = 6;
        else if (f.wire) accel = -16;
        else if (f.throttle < 0.25) accel = -help.brake;
        else accel = PLANE.thrust * f.throttle - 1.8;
        f.speed = Math.max(0, f.speed + accel * h);

        f.vx = f.speed * Math.sin(f.heading);
        f.vz = -f.speed * Math.cos(f.heading);
        f.x += f.vx * h;
        f.z += f.vz * h;

        const ground = f.boltered ? 7 * DEG : lerp(PLANE.groundPitch, 2.5 * DEG, smooth(9, 30, f.speed));
        f.pitch += (ground - f.pitch) * Math.min(1, h * 3);
        const deckY = deckHeight(f.pose, f.x, f.z);
        f.y = deckY + gearDrop(f.pitch);

        // The hook catches the first wire it sweeps across.
        if (!f.wire && !f.boltered) {
            const hook = hookPoint(f);
            const before = hook.z + (prevZ - f.z);
            for (let i = 0; i < SHIP.wires.length; i++) {
                if (before > SHIP.wires[i] && hook.z <= SHIP.wires[i] && Math.abs(hook.x) <= SHIP.wireHalf) {
                    f.wire = i + 1;
                    f.goCall = f.canGoAround = false;
                    emit(f, 'wire', { wire: f.wire, speed: f.speed });
                    say(f, 'Caught the wire!', true);
                    break;
                }
            }
        }

        // The hook gets first go. Only then does power mean "go round again":
        // once past the last wire, or if nothing is caught after it has crossed
        // the first one and had half a second.
        if (!f.wire && !f.boltered) {
            const hook = hookPoint(f).z;
            const pastWires = hook < SHIP.wires[SHIP.wires.length - 1];
            // Too late to stop? With help on, the plane powers up and goes around.
            const room = f.z - 3 - SHIP.towerZ;
            const needed = (f.speed * f.speed) / (2 * help.brake);
            const overshoot = help.autoThrottle && pastWires && f.speed > 12 && needed > room - 4;
            if (overshoot || (wantPower && (pastWires || (hook < SHIP.wires[0] && f.groundTime > 0.45)))) {
                f.boltered = f.goCall = true;
            } else if (!help.autoThrottle && pastWires && f.speed > 12 && (f.speed > 24 || needed > room - 4)) {
                f.goCall = true;
            } else if (!help.autoThrottle && !f.goCall && !inp.cut && lever >= 0.25 && f.groundTime > 0.25) {
                say(f, 'Cut the power!', true);
            }
        }

        f.canGoAround = !f.boltered && toldToGo(f);
        if (f.canGoAround) say(f, GO_ROUND, true);

        if (Math.abs(f.x) > SHIP.clearHalfWidth + 0.6) return wreck(f, 'crash', 'side');
        if (f.boltered && (f.speed > 29 || f.z < -30)) {
            f.state = 'bolter';
            f.onDeck = false;
            f.speed = Math.max(f.speed, 31);
            f.path = bolterPath(f);
            f.y += 0.5;
            emit(f, 'bolter', {});
            say(f, 'Bolter! Fly around again.', true);
            return;
        }
        if (f.z - 3 < SHIP.towerZ) return wreck(f, 'crash', 'tower');
        if (f.speed < 0.25) {
            f.speed = 0;
            f.vx = f.vz = 0;
            f.throttle = 0;
            f.state = 'stopped';
            f.canGoAround = false;
            f.endTime = 0;
            f.result = scoreLanding(f.touch, f.wire, f.bounces, {
                passenger: isPassenger(f),
                steady: f.steadyTime > 1 ? f.steadyGood / f.steadyTime : undefined,
                scraped: f.scraped
            });
            emit(f, 'stopped', { result: f.result });
            say(f, f.result.stars === 3 ? 'Beautiful landing!' : 'Welcome aboard!', true);
        }
        hush(f);
    }

    // Climb steeply enough to clear the superstructure after a missed landing.
    function bolterPath(f) {
        const room = f.z - 3 - SHIP.towerZ;
        if (f.z < SHIP.towerBackZ - 6 || f.y > SHIP.deckY + SHIP.towerHeight + 6) return 4 * DEG;
        return clamp(Math.atan2(SHIP.deckY + SHIP.towerHeight + 3.5 - f.y, Math.max(8, room)), 9 * DEG, 23 * DEG);
    }

    function wreck(f, state, why) {
        f.state = state;
        f.fail = why;
        f.endTime = 0;
        f.result = null;
        f.canGoAround = false;
        emit(f, state, { why, x: f.x, y: f.y, z: f.z, speed: f.speed });
        say(f, state === 'splash' ? 'Splash!' : 'Bump!', true);
    }

    function stepWreck(f, h) {
        f.throttle = 0;
        if (f.state === 'splash') {
            f.speed *= Math.max(0, 1 - h * 3.2);
            const water = waveHeight(f.waves, f.x, f.z, f.t);
            f.y += (water - 0.2 - f.y) * Math.min(1, h * 3);
            f.pitch += (-0.22 - f.pitch) * Math.min(1, h * 2);
            f.bank += (0.06 - f.bank) * Math.min(1, h * 2);
        } else {
            f.speed *= Math.max(0, 1 - h * 6);
            const surface = overDeck(f.x, f.z) ? deckHeight(f.pose, f.x, f.z) + 1.2 : 0.2;
            f.y += (surface - f.y) * Math.min(1, h * 2.5);
            if (!overDeck(f.x, f.z) && f.y < 1.5) f.state = 'splash';
            f.bank += (0.16 - f.bank) * Math.min(1, h * 3);
        }
        f.x += f.speed * Math.sin(f.heading) * h * 0.25;
        f.z -= f.speed * Math.cos(f.heading) * h * 0.25;
    }

    function finish(f) {
        if (f.state === 'results') return;
        const landed = f.state === 'stopped';
        f.outcome = landed ? 'landed' : f.state;
        f.state = 'results';
        emit(f, 'results', { outcome: f.outcome, result: f.result, why: f.fail });
    }

    // Short radio-style coaching on the way in.
    function coach(f) {
        const out = f.z - SHIP.sternZ;
        // Leave the first few seconds to the opening advice.
        if (out > START_OUT - 115 || f.z < SHIP.sternZ - 20) return;
        const c = f.cue;
        if (f.speed < PLANE.stallSpeed + 3) return say(f, 'Speed! Nose down.', true);
        if (Math.abs(f.bank) > 10 * DEG && out < 90) return say(f, 'Level your wings.', true, { banked: true });
        if (!f.help.autoThrottle && !f.goCall && out < 30 && out > -5 && f.throttle > 0.25) return say(f, 'Cut the power!', true);
        const glide = { glide: c.glide };
        if (c.glide === 'low') return say(f, c.glideError < -2.4 || out < 200 ? 'You’re low! Pull up.' : 'A little low.', out < 150, glide);
        if (c.line !== 'on') return say(f, c.line === 'left' ? 'Line up left.' : 'Line up right.', false, { line: c.line }, 9);
        if (c.glide === 'high') return say(f, c.glideError > 2.4 ? 'Too high. Nose down.' : 'A little high. Nose down.', out < 150, glide);
        if (out < 420 && c.glide === 'on' && c.line === 'on' && Math.abs(c.glideError) < 0.65 && Math.abs(c.lineError) < 1) return say(f, 'Looking good.', false, { glide: 'on', line: 'on' }, 9);
    }

    /* ---------- Scoring ---------- */
    const WIRE_POINTS = [0, 19, 23, 25, 19];       // wire 3 is the one to aim for
    const WIRE_WORDS = ['', '', ' Great spot.', ' Perfect: the target wire.', ''];
    const fade = (value, perfect, zero) => clamp((zero - value) / (zero - perfect), 0, 1);

    // passenger: a Rookie who hardly steered. It counts, but not for three stars.
    // steady: share of the run in (450 m to 100 m) flown on the line and the ball.
    function scoreLanding(touch, wire, bounces, { passenger = false, steady, scraped = false } = {}) {
        const t = touch || { offset: 9, z: 0, sink: 5, speed: PLANE.approachSpeed };
        const offset = Math.abs(t.offset);
        const speedError = t.speed - PLANE.approachSpeed;
        const run = passenger ? 0 : steady ?? 1;
        const parts = [
            {
                id: 'line', name: 'Centre line', max: 22,
                points: Math.round(22 * fade(offset, 0.6, 8.5)),
                text: offset < 1 ? 'Right down the middle.' : `${offset.toFixed(1)} m ${t.offset > 0 ? 'right' : 'left'} of centre.`
            },
            {
                id: 'steady', name: 'Steady approach', max: 8,
                points: Math.round(8 * clamp((run - 0.3) / 0.5, 0, 1)),
                text: passenger ? 'Fly it yourself to earn these.' : run >= 0.75 ? 'Steady all the way in.' : run >= 0.4 ? 'A bit of wandering on the way in.' : 'Hold it steady on the way in.'
            },
            {
                id: 'spot', name: 'Touchdown spot', max: 25,
                points: wire ? WIRE_POINTS[wire] : Math.round(10 * fade(Math.abs(t.z - 40), 0, 70)),
                text: wire ? `Caught wire ${wire} of 4.${WIRE_WORDS[wire]}` : 'Missed every wire, stopped on brakes.'
            },
            {
                id: 'sink', name: 'Softness', max: 25,
                points: Math.max(0, Math.round(25 * fade(t.sink, 1.7, 6.5)) - (bounces || 0) * 6 - (scraped ? 10 : 0)),
                text: scraped ? 'Scraped a wingtip.' : bounces ? 'Bounced on the way in.' : t.sink < 1.9 ? 'Feather soft.' : t.sink < 3.3 ? 'A firm, safe arrival.' : 'That was a thump.'
            },
            {
                id: 'speed', name: 'Speed', max: 20,
                points: Math.round(20 * fade(Math.abs(speedError), 2, 12)),
                text: Math.abs(speedError) <= 2.5 ? 'Spot-on approach speed.' : speedError > 0 ? 'A bit fast.' : 'A bit slow.'
            }
        ];
        if (passenger) {
            parts[0].points = Math.min(parts[0].points, 6);
            parts[0].text = 'Steer to the middle yourself for 3 stars.';
        }
        const score = parts.reduce((sum, p) => sum + p.points, 0);
        return { score, stars: starsFor(score), parts, wire: wire || 0 };
    }

    function starsFor(score) {
        return score >= 85 ? 3 : score >= 65 ? 2 : 1;
    }

    // Bests are kept for each help level: { rookie: { calm: { score, stars } }, ... }.
    // The first version kept one flat list; it becomes the Rookie list.
    function migrateBest(saved) {
        const best = { rookie: {}, pilot: {}, ace: {} };
        if (!saved || typeof saved !== 'object') return best;
        for (const id of Object.keys(HELP)) Object.assign(best[id], saved[id]);
        for (const m of MISSIONS) if (saved[m.id] && !best.rookie[m.id]) best.rookie[m.id] = saved[m.id];
        return best;
    }

    // Rookies may fly anything. Pilot and Ace share one path through the
    // missions, opened in order; Rookie landings do not count toward it.
    function isUnlocked(index, best, helpId) {
        if (index < 0 || index >= MISSIONS.length) return false;
        if (index === 0 || helpId === 'rookie') return true;
        return MISSIONS.slice(0, index).every((m) => ['pilot', 'ace'].some((h) => best?.[h]?.[m.id]?.stars > 0));
    }

    const bestFor = (best, helpId, missionId) => best?.[helpId]?.[missionId] || null;

    function recordBest(best, helpId, missionId, result) {
        const next = Object.assign({}, best, { [helpId]: Object.assign({}, best?.[helpId]) });
        const old = next[helpId][missionId];
        if (result && (!old || result.score > old.score)) next[helpId][missionId] = { score: result.score, stars: result.stars };
        return next;
    }

    return {
        STEP, DEG, SHIP, PLANE, START, GLIDE, AIM_Z, HELP, MISSIONS, MAX_BANK,
        clamp, lerp, smooth, missionAt, helpFor,
        waveSet, waveDisplacement, waveHeight,
        shipPose, deckHeight, gearDrop, overDeck, glideHeight, wheelHeight, glideDeck, guidance,
        glideTarget, lineupError, bankLimit, updateCues, hookReach, hookPoint, keyAuthority, burbleAt, windAt,
        createFlight, resetApproach, start, step, goAround, autopilot,
        scoreLanding, starsFor, isUnlocked, recordBest, bestFor, migrateBest
    };
});
