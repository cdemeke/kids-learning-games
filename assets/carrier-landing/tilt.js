// The sums behind "tilt to fly", with no DOM or sensors in them so they can be
// tested: orientation angles in, roll and pitch commands out.
const DEG = Math.PI / 180;
const ROLL_FULL = 24 * DEG;      // a turn of the phone this big is full stick
const PITCH_FULL = 20 * DEG;
const SETTLE_MS = 200;           // how long "hold still" lasts after re-centring
export const STALE_MS = 500;     // no readings for this long: hands off
export const LOST_MS = 1500;     // and this long: the sensor has gone

// Gravity as the screen sees it, from the orientation angles. Screen x is to the
// right of what you are looking at, y up it, z out of the glass.
export function screenGravity(beta, gamma, screenAngle) {
    const b = beta * DEG, g = gamma * DEG, a = screenAngle * DEG;
    const gx = Math.cos(b) * Math.sin(g), gy = -Math.sin(b), gz = -Math.cos(b) * Math.cos(g);
    return [gx * Math.cos(a) - gy * Math.sin(a), gx * Math.sin(a) + gy * Math.cos(a), gz];
}

/* Tilt is measured as how far gravity has moved, across the screen, from where
 * it was when the player re-centred (the neutral). At the neutral we take two
 * directions that lie flat against gravity there:
 *   right - toward the right-hand side of the screen (roll),
 *   up    - the way gravity moves as the top of the screen comes toward you (pitch).
 * Each command is gravity's share along one of them. That is smooth everywhere,
 * with no angle that can jump from one end to the other, and it reads the same
 * whether the phone is held like a tray, at a slant or bolt upright.
 */
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => {
    const length = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / length, v[1] / length, v[2] / length];
};

export function tiltFrame(gravity) {
    const rest = unit(gravity);
    // Screen x with its share along gravity taken out. It only vanishes with the
    // phone stood on its side edge; screen y stands in there.
    let across = [1 - rest[0] * rest[0], -rest[0] * rest[1], -rest[0] * rest[2]];
    if (Math.hypot(...across) < 0.2) across = [-rest[1] * rest[0], 1 - rest[1] * rest[1], -rest[1] * rest[2]];
    const right = unit(across);
    // How much gravity moves for a tip (flat holds) or a steering-wheel turn
    // (upright holds), whichever this hold gives more of. In between, each gives
    // less, so it takes a smaller movement to reach full stick.
    const reach = clamp(Math.max(Math.hypot(rest[0], rest[1]), Math.abs(rest[2])), 0.75, 1);
    return { rest, right, up: cross(rest, right), reach };
}

export function tiltAngles(frame, gravity) {
    const g = unit(gravity);
    return {
        roll: Math.asin(clamp(dot(g, frame.right), -1, 1)),
        pitch: Math.asin(clamp(dot(g, frame.up), -1, 1))
    };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function shape(v, dead) {
    const m = Math.abs(v);
    if (m <= dead) return 0;
    const t = Math.min(1, (m - dead) / (1 - dead));
    return Math.sign(v) * (t * 0.45 + t * t * 0.55);
}

export function createTiltFilter(settings) {
    let gravity = null, angle = null, neutral = null, samples = [], last = -Infinity;
    let roll = 0, pitch = 0, woke = -Infinity;

    // Forget everything and take a fresh neutral from the next readings.
    function recentre() {
        gravity = neutral = null;
        samples = [];
        roll = pitch = 0;
    }

    function sample(g, screenAngle, now) {
        // Turning the screen, or a long silence, means starting over.
        if ((angle !== null && screenAngle !== angle) || now - last > STALE_MS && gravity) recentre();
        angle = screenAngle;
        last = now;
        gravity = gravity ? gravity.map((v, i) => v + (g[i] - v) * 0.35) : g.slice();
        if (!neutral) {
            samples.push({ g: g.slice(), at: now });
            if (now - samples[0].at < SETTLE_MS) return;
            const mean = [0, 1, 2].map((i) => samples.reduce((sum, s) => sum + s.g[i], 0) / samples.length);
            neutral = tiltFrame(mean);
            samples = [];
            gravity = mean;
        }
        const a = tiltAngles(neutral, gravity);
        const s = settings.sensitivity;
        roll = shape(clamp((a.roll / neutral.reach / ROLL_FULL) * s, -1, 1), 0.05);
        // Top of the screen toward you is nose up.
        pitch = shape(clamp((a.pitch / PITCH_FULL) * s, -1, 1), 0.07);
    }

    return {
        recentre,
        sample,
        // Starting, resuming or coming back to the tab: phones stop sending while
        // away, so take a fresh neutral and give the sensor time to speak again.
        wake(now) {
            recentre();
            woke = now;
        },
        read(now) {
            const quiet = now - last;
            if (quiet > STALE_MS) return { roll: 0, pitch: 0, lost: now - Math.max(last, woke) > LOST_MS };
            return { roll, pitch, lost: false };
        }
    };
}
