import * as T from './vendor/three.module.min.js';
import { tau } from './graphics.js';

// Distance, checkpoints and collision stay in the original x/z plane. Project
// every visible contact point onto the same banked ribbon, including the seam.
export function sculpt(samples, spacing) {
    const n = samples.length;
    for (let i = 0; i < n; i++) {
        const a = (tau * i) / n,
            s = samples[i];
        const previous = samples[(i + n - 11) % n],
            next = samples[(i + 11) % n];
        const bend = (next.tx - previous.tx) * s.nx + (next.tz - previous.tz) * s.nz;
        const fade = T.MathUtils.smoothstep(Math.min(i, n - i), 40, 91);
        s.y = 1.7 + fade * (4.7 - 3.7 * Math.cos(a * 3) + 1.35 * Math.sin(a * 5));
        s.bank = -0.106 * Math.tanh(bend * 2.36) * fade;
        s.bend = bend;
    }
    samples.forEach((s, i) => {
        const a = samples[(i + n - 1) % n],
            b = samples[(i + 1) % n];
        s.grade = (b.y - a.y) / (2 * spacing);
        s.twist = (b.bank - a.bank) / (2 * spacing);
    });
}
export function surface(s, x, z) {
    const dx = x - s.x,
        dz = z - s.z;
    const lat = dx * s.nx + dz * s.nz,
        along = dx * s.tx + dz * s.tz;
    return s.y + lat * s.bank + along * (s.grade + s.twist * lat);
}
const up = new T.Vector3(0, 1, 0),
    normal = new T.Vector3(),
    yawQ = new T.Quaternion();
export function align(o, s, yaw, lat = 0) {
    const grade = s.grade + s.twist * lat;
    normal.set(-s.tx * grade - s.nx * s.bank, 1, -s.tz * grade - s.nz * s.bank).normalize();
    o.quaternion.setFromUnitVectors(up, normal).multiply(yawQ.setFromAxisAngle(up, yaw));
}
// Predict the tangent a short distance ahead and steer back toward a lane.
// Limit the slip angle on assisted karts. Pure pursuit alone cuts hairpins
// on ice when the driver is boosting and drifting at the same time.
export function guide(r, track, dt, steer) {
    const { heading, N } = track;
    const aim = heading[(r.idx + Math.round(3 + r.speed * 0.058)) % N];
    const help = r.assist === 1 && !r.autopilot;
    const input = help ? r.intent : 0;
    const lane = help ? input * track.hw * 0.76 : r.aiLane;
    const correction = Math.atan2(lane - r.lat, 12);
    const desired = aim - correction;
    const delta = Math.atan2(Math.sin(desired - r.moveYaw), Math.cos(desired - r.moveYaw));
    r.moveYaw += delta * (1 - Math.exp(-dt * (help ? 6.8 : 10)));
    const slip = (r.drifting ? 0.18 : 0.042) * steer;
    r.yaw = r.moveYaw - slip * (track.th.grip < 1 ? 1.26 : 1);
}
