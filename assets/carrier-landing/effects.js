// Particles: tyre smoke, hook sparks, splash spray, stern churn and sea mist,
// plus the soft contact shadow that helps judge height over the deck.
import * as T from '../karts/vendor/three.module.min.js';
import { puffTexture, sheetTexture, rng } from './textures.js';

const L = window.CarrierLogic;
const MAX = 1200;
const PUFF = 0, SHEET = 1, DROP = 2;

const VERT = /* glsl */`
attribute vec3 iPos;
attribute vec4 iData;    // size, rotation, alpha, stretch
attribute vec3 iColor;
attribute vec3 iVel;
attribute float iFloor;
attribute vec2 iShape;   // kind (0 puff, 1 sheet of water, 2 droplet), share of life gone
varying vec2 vShape;
varying vec2 vUv;
varying float vAbove;
varying vec4 vColor;
void main() {
    vUv = uv;
    vColor = vec4(iColor, iData.z);
    vec4 mv = viewMatrix * vec4(iPos, 1.0);
    vShape = iShape;
    float c = cos(iData.y), s = sin(iData.y);
    vec2 corner = mat2(c, s, -s, c) * position.xy * iData.x;
    if (iData.w > 0.0 || iShape.x > 0.5) {
        vec2 dir = (viewMatrix * vec4(iVel, 0.0)).xy;
        // A sheet of water stays the right way up as it falls back.
        if (iShape.x > 0.5 && iShape.x < 1.5) dir = vec2(dir.x * 0.6, abs(dir.y) + 5.0);
        float speed = length(dir);
        if (speed > 0.01) {
            dir /= speed;
            float wide = iShape.x > 1.5 ? 0.55 : 1.0;
            float reach = iShape.x > 0.5 && iShape.x < 1.5 ? 1.5 + min(speed, 16.0) * iData.w : 1.0 + speed * iData.w;
            corner = dir * position.y * iData.x * reach + vec2(dir.y, -dir.x) * position.x * iData.x * wide;
        }
    }
    mv.xy += corner;
    // How far this corner is above the water or deck, to soften where they meet.
    vAbove = iPos.y + viewMatrix[1][0] * corner.x + viewMatrix[1][1] * corner.y - iFloor;
    gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */`
uniform sampler2D uMap, uSheet;
uniform vec3 uLight;
varying vec2 vShape;
varying vec2 vUv;
varying vec4 vColor;
varying float vAbove;
void main() {
    float soft = smoothstep(-0.15, 0.7, vAbove);
    vec3 colour = vColor.rgb;
    float a;
    if (vShape.x > 0.5 && vShape.x < 1.5) {
        vec4 water = texture2D(uSheet, vUv);
        // Tears apart from the thin places as it ages.
        a = smoothstep(vShape.y * 0.75, vShape.y * 0.75 + 0.22, water.a) * vColor.a * soft;
        // Shaded blue-green at the foot, bright on the crest.
        float crest = clamp(vUv.y * 1.5 - 0.2 + (water.r - 0.66) * 1.5, 0.0, 1.0);
        colour *= mix(vec3(0.22, 0.38, 0.45), vec3(1.14, 1.18, 1.18), crest);
    } else {
        a = texture2D(uMap, vUv).a * vColor.a * soft;
    }
    if (a < 0.004) discard;
    gl_FragColor = vec4(colour * uLight, a);
}
`;

export function createEffects(scene) {
    const quad = new T.PlaneGeometry(1, 1);
    const geometry = new T.InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.attributes.position);
    geometry.setAttribute('uv', quad.attributes.uv);
    const attr = (name, size) => {
        const a = new T.InstancedBufferAttribute(new Float32Array(MAX * size), size);
        a.setUsage(T.DynamicDrawUsage);
        geometry.setAttribute(name, a);
        return a;
    };
    const iPos = attr('iPos', 3), iData = attr('iData', 4), iColor = attr('iColor', 3), iVel = attr('iVel', 3), iFloor = attr('iFloor', 1), iShape = attr('iShape', 2);
    const puff = puffTexture(128);
    const material = new T.ShaderMaterial({
        uniforms: { uMap: { value: puff }, uSheet: { value: sheetTexture() }, uLight: { value: new T.Vector3(1, 1, 1) } },
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
        toneMapped: false
    });
    const cloud = new T.Mesh(geometry, material);
    cloud.frustumCulled = false;
    cloud.renderOrder = 5;
    scene.add(cloud);

    let parts = [], random = rng(12), accumulator = 0;

    function spawn(p) {
        if (parts.length >= MAX) parts.shift();
        parts.push(Object.assign({
            x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, size: 1, grow: 0,
            alpha: 0.5, r: 1, g: 1, b: 1, gravity: 0, drag: 0.5, spin: (random() - 0.5) * 1.6,
            rot: random() * 6.28, stretch: 0, fadeIn: 0.1, floor: 0, kind: PUFF
        }, p));
    }
    const jitter = (v) => (random() - 0.5) * v;

    const contact = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({
        map: puff, color: 0x000000, transparent: true, depthWrite: false, opacity: 0, polygonOffset: true,
        polygonOffsetFactor: -3, polygonOffsetUnits: -3
    }));
    contact.renderOrder = 2;
    scene.add(contact);

    return {
        setLight(x, y, z) { material.uniforms.uLight.value.set(x, y, z); },
        reset() {
            parts = [];
            random = rng(12);
            accumulator = 0;
        },
        tyreSmoke(x, y, z, strength) {
            for (let i = 0; i < 46 * strength; i++) {
                const side = i % 2 ? 1 : -1;
                spawn({
                    x: x + side * 1.05 + jitter(0.3), y: y + 0.1 + random() * 0.15, z: z - 1.5 + jitter(0.8),
                    vx: side * random() * 1.6 + jitter(1), vy: 0.4 + random() * 1.8, vz: 3 + random() * 9,
                    life: 0.7 + random() * 1.3, size: 0.35 + random() * 0.4, grow: 2.2 + random() * 1.6,
                    alpha: 0.34, r: 0.62, g: 0.63, b: 0.65, drag: 1.9, floor: y
                });
            }
        },
        sparks(x, y, z) {
            spawn({
                x: x + jitter(0.2), y: y + 0.05, z: z + jitter(0.3), vx: jitter(5), vy: 1 + random() * 3, vz: 6 + random() * 10,
                floor: y - 1, life: 0.18 + random() * 0.3, size: 0.05, alpha: 1, r: 12, g: 5.5, b: 1.2, gravity: 12, drag: 0.6, stretch: 0.25, fadeIn: 0
            });
        },
        // Torn sheets and a crown first, streaks of spray with them, mist after.
        splash(x, y, z, speed) {
            const power = 0.6 + speed / 40;
            const carry = -speed * 0.12;
            const burst = (count, make) => {
                for (let i = 0; i < count; i++) spawn(make(random() * Math.PI * 2, i / count));
            };
            // The crown: a ragged ring of upright sheets.
            burst(58, (a, k) => {
                const turn = k * Math.PI * 2 + jitter(0.5), out = (2.6 + random() * 2.6) * power;
                return {
                    x: x + Math.cos(turn) * 1.9, y: y + 0.4, z: z + Math.sin(turn) * 1.9,
                    vx: Math.cos(turn) * out, vy: (3.5 + random() * 6) * power, vz: Math.sin(turn) * out + carry,
                    life: 0.55 + random() * 0.5, size: 0.7 + random() * 0.9, grow: 1.5, alpha: 0.86,
                    r: 0.93, g: 0.98, b: 1.0, gravity: 14, drag: 0.6, stretch: 0.07, fadeIn: 0.02, spin: 0, kind: SHEET
                };
            });
            // The column thrown up out of the middle.
            burst(18, () => ({
                x: x + jitter(2.2), y: y + 0.8, z: z + jitter(2.2),
                vx: jitter(2.5), vy: (7 + random() * 8) * power, vz: jitter(2.5) + carry,
                life: 0.7 + random() * 0.6, size: 1.0 + random() * 1.3, grow: 1.2, alpha: 0.82,
                r: 0.95, g: 0.99, b: 1.0, gravity: 15, drag: 0.4, stretch: 0.09, fadeIn: 0.02, spin: 0, kind: SHEET
            }));
            // Spray, drawn out along the way it is flying.
            burst(520, (a) => {
                const out = random() ** 0.6 * 8 * power;
                return {
                    x: x + Math.cos(a) * 1.8, y: y + random() * 1.2, z: z + Math.sin(a) * 1.8,
                    vx: Math.cos(a) * out, vy: 2 + random() ** 1.6 * 12 * power, vz: Math.sin(a) * out + carry * 1.4,
                    life: 0.6 + random() * 1.1, size: 0.05 + random() ** 2 * 0.15, grow: 0.04, alpha: 0.92,
                    r: 0.95, g: 1.0, b: 1.02, gravity: 11, drag: 0.5, stretch: 0.22, fadeIn: 0.02, kind: DROP
                };
            });
            // Broken white water at the foot.
            burst(90, (a) => {
                const out = (1.5 + random() * 4) * power;
                return {
                    x: x + Math.cos(a) * 1.5, y: y + 0.25, z: z + Math.sin(a) * 1.5,
                    vx: Math.cos(a) * out, vy: 0.5 + random() * 2.5, vz: Math.sin(a) * out + carry,
                    life: 0.8 + random() * 0.8, size: 0.5 + random() * 0.6, grow: 1.4, alpha: 0.32,
                    r: 0.74, g: 0.86, b: 0.9, gravity: 5, drag: 0.9
                };
            });
            // Mist that follows, hangs and drifts off.
            burst(90, (a) => {
                const out = random() * 3.5 * power;
                return {
                    x: x + jitter(3), y: y + 0.5 + random() * 3, z: z + jitter(3), age: -0.25 - random() * 0.4,
                    vx: Math.cos(a) * out, vy: random() ** 2 * 3, vz: Math.sin(a) * out,
                    life: 1.6 + random() * 2, size: 1.0 + random() * 1.5, grow: 1.6, alpha: 0.13,
                    r: 0.76, g: 0.84, b: 0.88, gravity: 0.9, drag: 1.1, fadeIn: 0.25
                };
            });
        },
        // Constant churn at the stern and along the bow.
        sea(dt, time, shipHeave, sea) {
            accumulator += dt;
            while (accumulator > 0.05) {
                accumulator -= 0.05;
                for (const x of [-6, 6])
                    spawn({
                        x: x + jitter(4), y: 0.1, z: 76 + random() * 3, vx: jitter(2), vy: 0.6 + random() * 1.7, vz: 2 + random() * 4,
                        life: 0.8 + random(), size: 0.5 + random() * 0.8, grow: 1.6, alpha: 0.2, r: 0.7, g: 0.8, b: 0.84, gravity: 2.5, drag: 0.6
                    });
                const side = random() < 0.5 ? -1 : 1;
                spawn({
                    x: side * (4.5 + random() * 2), y: 0.2, z: -77 + jitter(9), vx: side * (1 + random() * 2.5), vy: 0.8 + random() * 2 * sea, vz: 3 + random() * 3,
                    life: 0.7 + random(), size: 0.4 + random() * 0.8, grow: 1.4, alpha: 0.22, r: 0.72, g: 0.8, b: 0.84, gravity: 3.5, drag: 0.6
                });
                if (sea > 1.3 && random() < 0.35)
                    spawn({
                        x: jitter(500), y: 0.4, z: jitter(600), vx: jitter(1), vy: 0.3, vz: 4, life: 3 + random() * 3,
                        size: 5 + random() * 9, grow: 2, alpha: 0.045 * (sea - 1), r: 0.62, g: 0.7, b: 0.76, fadeIn: 0.4
                    });
            }
        },
        // height: wheels above the deck, or null when not over it.
        contactShadow(x, deckY, z, heading, height, pose, strength) {
            if (height === null || height > 14) {
                contact.material.opacity = 0;
                return;
            }
            contact.position.set(x, deckY + 0.04, z + 0.6);
            contact.rotation.set(pose.pitch, -heading, pose.roll);
            const spread = 1 + height * 0.1;
            contact.scale.set(5 * spread, 1, 6.5 * spread);
            contact.material.opacity = 0.62 * strength * (1 - height / 14) ** 1.6;
        },
        update(dt) {
            let n = 0;
            const alive = [];
            for (const p of parts) {
                p.age += dt;
                if (p.age >= p.life) continue;
                // Not thrown yet.
                if (p.age < 0) {
                    alive.push(p);
                    continue;
                }
                const damp = Math.max(0, 1 - p.drag * dt);
                p.vx *= damp;
                p.vz *= damp;
                p.vy = p.vy * damp - p.gravity * dt;
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                p.z += p.vz * dt;
                p.rot += p.spin * dt;
                if (p.y < -0.3 && p.gravity > 0) continue;
                alive.push(p);
                const t = p.age / p.life;
                const fade = Math.min(1, t / Math.max(0.001, p.fadeIn)) * (1 - t) ** 1.3;
                iPos.setXYZ(n, p.x, p.y, p.z);
                iData.setXYZW(n, p.size + p.grow * p.age, p.rot, p.alpha * fade, p.stretch);
                iColor.setXYZ(n, p.r, p.g, p.b);
                iVel.setXYZ(n, p.vx, p.vy, p.vz);
                iFloor.setX(n, p.floor);
                iShape.setXY(n, p.kind, t);
                n++;
            }
            parts = alive;
            geometry.instanceCount = n;
            cloud.visible = n > 0;
            for (const a of [iPos, iData, iColor, iVel, iFloor, iShape]) {
                a.clearUpdateRanges();
                a.addUpdateRange(0, Math.max(1, n) * a.itemSize);
                a.needsUpdate = true;
            }
        }
    };
}
