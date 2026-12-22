// The little red aerobatic tail-dragger: lofted fuselage, aerofoil wings with
// moving control surfaces, bubble canopy, spatted wheels, tail hook and a prop
// that blurs into a disc.
import * as T from '../karts/vendor/three.module.min.js';
import { mergeGeometries } from '../karts/vendor/BufferGeometryUtils.js';
import { skin, cap, boxUV } from './geo.js';
import { rng, canvas, canvasTexture, normalFromCanvas, noiseField } from './textures.js';

const L = window.CarrierLogic;
const DEG = Math.PI / 180;

// Make a mostly closed skin face outwards.
function orient(g) {
    const p = g.attributes.position, index = g.index;
    g.computeBoundingBox();
    const centre = g.boundingBox.getCenter(new T.Vector3());
    const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), n = new T.Vector3(), m = new T.Vector3();
    let sum = 0;
    for (let i = 0; i < index.count; i += 3) {
        a.fromBufferAttribute(p, index.getX(i));
        b.fromBufferAttribute(p, index.getX(i + 1));
        c.fromBufferAttribute(p, index.getX(i + 2));
        n.subVectors(b, a).cross(m.subVectors(c, a));
        sum += n.dot(m.copy(a).add(b).add(c).divideScalar(3).sub(centre));
    }
    if (sum < 0) {
        for (let i = 0; i < index.count; i += 3) {
            const t = index.getX(i + 1);
            index.setX(i + 1, index.getX(i + 2));
            index.setX(i + 2, t);
        }
        g.computeVertexNormals();
        const nm = g.attributes.normal;
        // Keep the seam smooth after recomputing.
        const seen = new Map();
        for (let i = 0; i < p.count; i++) {
            const key = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
            if (!seen.has(key)) seen.set(key, []);
            seen.get(key).push(i);
        }
        for (const list of seen.values()) {
            if (list.length < 2) continue;
            n.set(0, 0, 0);
            for (const i of list) n.add(m.fromBufferAttribute(nm, i));
            n.normalize();
            for (const i of list) nm.setXYZ(i, n.x, n.y, n.z);
        }
    }
    return g;
}

// Catmull-Rom through a table of [z, ...values].
function profile(table, z) {
    let i = 0;
    while (i < table.length - 2 && z > table[i + 1][0]) i++;
    const p0 = table[Math.max(0, i - 1)], p1 = table[i], p2 = table[i + 1], p3 = table[Math.min(table.length - 1, i + 2)];
    const t = Math.min(1, Math.max(0, (z - p1[0]) / (p2[0] - p1[0])));
    return p1.map((v, k) => {
        if (k === 0) return z;
        const m1 = ((p2[k] - p0[k]) / Math.max(1e-6, p2[0] - p0[0])) * (p2[0] - p1[0]);
        const m2 = ((p3[k] - p1[k]) / Math.max(1e-6, p3[0] - p1[0])) * (p2[0] - p1[0]);
        const t2 = t * t, t3 = t2 * t;
        return (2 * t3 - 3 * t2 + 1) * v + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[k] + (t3 - t2) * m2;
    });
}

// z, half width, half height, centre height, squareness
const BODY = [
    [-3.02, 0.37, 0.37, 0.02, 2.0], [-2.9, 0.48, 0.49, 0.01, 2.1], [-2.5, 0.56, 0.59, -0.01, 2.25],
    [-1.8, 0.585, 0.67, -0.02, 2.45], [-0.9, 0.565, 0.70, 0.0, 2.45], [0.2, 0.52, 0.66, 0.03, 2.35],
    [1.2, 0.41, 0.55, 0.09, 2.2], [2.2, 0.27, 0.40, 0.15, 2.1], [3.2, 0.14, 0.29, 0.19, 2.0],
    [3.9, 0.065, 0.2, 0.22, 2.0], [4.1, 0.018, 0.14, 0.23, 2.0]
];
const NOSE = BODY[0][0], TAIL = BODY[BODY.length - 1][0];
const bodyTop = (z) => {
    const [, , hh, cy] = profile(BODY, z);
    return cy + hh;
};

function fuselageGeometry() {
    const rows = [];
    const N = 70, M = 56;
    for (let i = 0; i <= N; i++) {
        const z = NOSE + (TAIL - NOSE) * (i / N);
        const [, hw, hh, cy, n] = profile(BODY, z);
        const ring = [];
        for (let j = 0; j < M; j++) {
            const a = (j / M) * Math.PI * 2;
            const c = Math.cos(a), s = Math.sin(a);
            ring.push([Math.sign(c) * Math.abs(c) ** (2 / n) * hw, cy + Math.sign(s) * Math.abs(s) ** (2 / n) * hh, z]);
        }
        rows.push(ring);
    }
    return orient(skin(rows, (i, j) => [i / N, j / M], { closed: true }));
}

/* ---------- paint ---------- */
const RED = [128, 36, 31], WHITE = [216, 214, 206], DARK = [34, 34, 38];

// Roughness maps are read from the green channel: 0 is a mirror, 255 chalk.
const rough = (value) => `rgb(${value},${value},${value})`;
const LACQUER = 100;

function fuselagePaint() {
    const W = 2048, H = 1024;
    const color = canvas(W, H), relief = canvas(W, H), gloss = canvas(W, H);
    const c = color.getContext('2d', { willReadFrequently: true });
    const q = gloss.getContext('2d');
    const img = c.createImageData(W, H), d = img.data;
    const finish = q.createImageData(W, H), m = finish.data;
    const broad = noiseField(256, 128, 8, 4, 5, 0.6);
    const fine = noiseField(512, 256, 48, 24, 3, 0.6);
    const random = rng(99);
    for (let y = 0; y < H; y++) {
        const a = (1 - y / H) * Math.PI * 2;
        const s = Math.asin(Math.sin(a));       // height on the side: -1.57 belly .. 1.57 spine
        for (let x = 0; x < W; x++) {
            const u = x / W;
            const z = NOSE + u * (TAIL - NOSE);
            const n = broad.at(x >> 3, y >> 3), g = fine.at(x >> 2, y >> 2);
            let col = RED;
            // Sweeping white flash along each side.
            const sweep = -0.12 - (z + 0.5) * 0.1 + Math.max(0, z - 1.4) * 0.3;
            if (z > -2.35 && z < 3.5) {
                const w = 0.12 * Math.min(1, (z + 2.35) * 0.9) * Math.min(1, (3.5 - z) * 0.8);
                if (Math.abs(s - sweep) < w) col = WHITE;
                else if (Math.abs(s - sweep + w + 0.075) < 0.028) col = WHITE;
                else if (Math.abs(s - sweep - w - 0.04) < 0.016) col = DARK;
            }
            if (z < -2.72) col = WHITE;
            else if (z < -2.66) col = DARK;
            if (s > 1.08 && z > -2.6 && z < -0.75) col = DARK;           // anti-glare panel
            let tone = 1 + n * 0.24 + g * 0.1 + (random() - 0.5) * 0.05;
            let dull = LACQUER + n * 46 + g * 34;
            if (s > 1.08 && z > -2.6 && z < -0.75) dull = 210;         // anti-glare paint is matt
            // Exhaust and oil smear along the belly.
            if (s < -0.75 && z > -2.3) {
                const soot = Math.min(1, (-s - 0.75) * 1.6) * Math.exp(-(z + 2.3) / 3.2) * (0.65 + g * 1.4 + n);
                tone *= 1 - Math.max(0, Math.min(0.62, soot));
                dull += Math.max(0, Math.min(1, soot * 1.8)) * 120;
            }
            tone *= 1 - Math.max(0, -n - 0.1) * 0.35;
            // Light never reaches the belly, the wing roots, the canopy sill
            // or the tops of the gear legs as well as it does the flanks.
            const near = (value, at, spread) => Math.exp(-(((value - at) / spread) ** 2));
            tone *= 1 - 0.34 * L.smooth(0.15, 1.25, -s);
            tone *= 1 - 0.45 * near(s, -0.34, 0.3) * L.smooth(-1.65, -1.2, z) * (1 - L.smooth(0.25, 0.75, z));
            tone *= 1 - 0.4 * near(s, 0.82, 0.16) * L.smooth(-0.9, -0.6, z) * (1 - L.smooth(1.3, 1.7, z));
            tone *= 1 - 0.4 * near(z, -1.45, 0.22) * L.smooth(0.55, 0.95, -s);
            const i = (y * W + x) * 4;
            d[i] = col[0] * tone;
            d[i + 1] = col[1] * tone;
            d[i + 2] = col[2] * tone;
            d[i + 3] = 255;
            m[i] = m[i + 1] = m[i + 2] = dull;
            m[i + 3] = 255;
        }
    }
    c.putImageData(img, 0, 0);
    q.putImageData(finish, 0, 0);

    const h = relief.getContext('2d');
    h.fillStyle = 'rgb(128,128,128)';
    h.fillRect(0, 0, W, H);
    const px = (z) => ((z - NOSE) / (TAIL - NOSE)) * W;
    const py = (a) => (1 - (((a / (Math.PI * 2)) % 1) + 1) % 1) * H;
    const line = (x0, y0, x1, y1) => {
        c.strokeStyle = 'rgba(30,8,6,0.55)';
        c.lineWidth = 2;
        c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
        // Grime settles along every seam and takes the shine off it.
        q.strokeStyle = 'rgba(200,200,200,0.75)';
        q.lineWidth = 7;
        q.beginPath(); q.moveTo(x0, y0); q.lineTo(x1, y1); q.stroke();
        h.strokeStyle = 'rgb(70,70,70)';
        h.lineWidth = 3;
        h.beginPath(); h.moveTo(x0, y0); h.lineTo(x1, y1); h.stroke();
        const len = Math.hypot(x1 - x0, y1 - y0);
        for (let k = 8; k < len; k += 17) {
            const x = x0 + ((x1 - x0) * k) / len + (y1 === y0 ? 0 : 6), y = y0 + ((y1 - y0) * k) / len + (x1 === x0 ? 0 : 6);
            h.fillStyle = 'rgb(175,175,175)';
            h.fillRect(x - 1.5, y - 1.5, 3, 3);
            c.fillStyle = 'rgba(255,220,210,0.14)';
            c.fillRect(x - 1, y - 1, 2, 2);
        }
    };
    for (const z of [-2.66, -1.95, -0.9, 0.55, 1.7, 2.75]) line(px(z), 0, px(z), H);
    for (const a of [0.62, Math.PI - 0.62, Math.PI + 0.55, -0.55]) line(px(-1.95), py(a), px(2.75), py(a));
    // Access hatches and cowl fasteners.
    for (const [z, a, w, hh] of [[-2.35, 0.35, 90, 70], [-2.35, Math.PI - 0.5, 90, 70], [1.95, Math.PI + 0.1, 130, 60]]) {
        line(px(z), py(a), px(z) + w, py(a)); line(px(z), py(a) + hh, px(z) + w, py(a) + hh);
        line(px(z), py(a), px(z), py(a) + hh); line(px(z) + w, py(a), px(z) + w, py(a) + hh);
    }
    // Registration on both sides, the right way round on each.
    c.fillStyle = 'rgb(226,224,216)';
    c.font = 'italic 800 74px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.save();
    c.translate(px(1.85), py(Math.PI - 0.34));
    c.scale(1, -1.25);
    c.fillText('PT-07', 0, 0);
    c.restore();
    c.save();
    c.translate(px(1.85), py(0.34));
    c.scale(-1, 1.25);
    c.fillText('PT-07', 0, 0);
    c.restore();
    return { map: canvasTexture(color), normalMap: normalFromCanvas(relief, 1.3), roughnessMap: canvasTexture(gloss, { srgb: false }) };
}

// Upper surface in the top half of the canvas, underside in the bottom half.
function wingPaint() {
    const W = 2048, H = 1024;
    const color = canvas(W, H), relief = canvas(W, H), gloss = canvas(W, H);
    const c = color.getContext('2d', { willReadFrequently: true });
    const h = relief.getContext('2d'), q = gloss.getContext('2d');
    h.fillStyle = 'rgb(128,128,128)';
    h.fillRect(0, 0, W, H);
    q.fillStyle = rough(LACQUER);
    q.fillRect(0, 0, W, H);
    const px = (x) => ((x + 4.3) / 8.6) * W;
    const rgb = (a) => `rgb(${a[0]},${a[1]},${a[2]})`;
    for (const half of [0, 1]) {
        const top = half * (H / 2);
        c.fillStyle = rgb(RED);
        c.fillRect(0, top, W, H / 2);
        for (const side of [-1, 1]) {
            const band = (x0, x1, col, skew = 0) => {
                c.fillStyle = rgb(col);
                c.beginPath();
                c.moveTo(px(side * x0), top);
                c.lineTo(px(side * x1), top);
                c.lineTo(px(side * (x1 - skew)), top + H / 2);
                c.lineTo(px(side * (x0 - skew)), top + H / 2);
                c.fill();
            };
            if (half === 0) {
                band(3.45, 3.78, WHITE, 0.22);
                band(3.86, 3.94, WHITE, 0.22);
                band(3.36, 3.41, DARK, 0.22);
            } else {
                for (let x = 1.1; x < 4.2; x += 0.8) band(x, x + 0.36, WHITE, 0.5);
            }
        }
    }
    const random = rng(7);
    const field = noiseField(512, 256, 16, 8, 5, 0.62);
    const img = c.getImageData(0, 0, W, H), d = img.data;
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
            const i = (y * W + x) * 4;
            const tone = 1 + field.at(x >> 2, y >> 2) * 0.3 + (random() - 0.5) * 0.05;
            d[i] *= tone;
            d[i + 1] *= tone;
            d[i + 2] *= tone;
        }
    c.putImageData(img, 0, 0);
    const finish = q.getImageData(0, 0, W, H), m = finish.data;
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
            const i = (y * W + x) * 4;
            m[i] = m[i + 1] = m[i + 2] = LACQUER + field.at(x >> 2, y >> 2) * 70;
        }
    q.putImageData(finish, 0, 0);
    // Leading edges wear dull and chipped where grit and rain hit them. The
    // edge sweeps back a little toward each tip.
    for (let k = 0; k < 2600; k++) {
        const x = (random() - 0.5) * 8.4;
        const lead = (0.44 * Math.min(1, Math.abs(x) / 4.2)) / 2;
        const back = random() ** 2 * 0.07;
        const at = [px(x), (k % 2) * (H / 2) + (lead + back / 2) * (H / 2) + 2];
        const w = 2 + random() * 9, hh = 1 + random() * 3;
        q.fillStyle = 'rgba(205,205,205,0.55)';
        q.fillRect(at[0], at[1], w * 2, hh * 2);
        if (random() < 0.3) {
            c.fillStyle = `rgba(178,168,160,${0.12 + random() * 0.3})`;
            c.fillRect(at[0], at[1], w * 0.6, hh);
        }
    }
    // The underside sits in its own shade, and both sides darken into the roots.
    c.fillStyle = 'rgba(8,2,2,0.3)';
    c.fillRect(0, H / 2, W, H / 2);
    const root = c.createLinearGradient(px(-1.25), 0, px(1.25), 0);
    for (const [at, a] of [[0, 0], [0.3, 0.55], [0.7, 0.55], [1, 0]]) root.addColorStop(at, `rgba(8,2,2,${a})`);
    c.fillStyle = root;
    c.fillRect(px(-1.25), 0, px(1.25) - px(-1.25), H);
    for (const x of [-3.6, -3, -2.35, -1.62, -0.9, 0.9, 1.62, 2.35, 3, 3.6]) {
        c.fillStyle = 'rgba(30,8,6,0.3)';
        c.fillRect(px(x), 0, 2, H);
        q.fillStyle = 'rgba(200,200,200,0.7)';
        q.fillRect(px(x) - 2, 0, 7, H);
        h.fillStyle = 'rgb(84,84,84)';
        h.fillRect(px(x), 0, 3, H);
    }
    for (const y of [0.3, 0.66]) {
        for (const off of [0, H / 2]) {
            c.fillStyle = 'rgba(30,8,6,0.3)';
            c.fillRect(0, off + (y * H) / 2, W, 2);
            q.fillStyle = 'rgba(200,200,200,0.7)';
            q.fillRect(0, off + (y * H) / 2 - 2, W, 7);
            h.fillStyle = 'rgb(84,84,84)';
            h.fillRect(0, off + (y * H) / 2, W, 3);
        }
    }
    return {
        map: canvasTexture(color, { repeat: false }), normalMap: normalFromCanvas(relief, 1.2),
        roughnessMap: canvasTexture(gloss, { srgb: false, repeat: false })
    };
}

// Paint for the plain red parts (tail, fairings, spats): a repeating patch of
// mottling, panel seams and rivets. White here means "the paint's own colour".
const PATCH = 1.7; // metres per repeat
function patchPaint() {
    const S = 512;
    const color = canvas(S, S), relief = canvas(S, S), gloss = canvas(S, S);
    const c = color.getContext('2d', { willReadFrequently: true });
    const h = relief.getContext('2d'), q = gloss.getContext('2d', { willReadFrequently: true });
    const img = c.createImageData(S, S), d = img.data;
    const finish = q.createImageData(S, S), m = finish.data;
    const broad = noiseField(256, 256, 5, 5, 5, 0.6);
    const fine = noiseField(256, 256, 40, 40, 2, 0.6);
    for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
            const i = (y * S + x) * 4;
            const n = broad.at(x >> 1, y >> 1), g = fine.at(x >> 1, y >> 1);
            d[i] = d[i + 1] = d[i + 2] = 238 + n * 56 + g * 24;
            m[i] = m[i + 1] = m[i + 2] = LACQUER + n * 56 + g * 40;
            d[i + 3] = m[i + 3] = 255;
        }
    c.putImageData(img, 0, 0);
    q.putImageData(finish, 0, 0);
    h.fillStyle = 'rgb(128,128,128)';
    h.fillRect(0, 0, S, S);
    const seam = (x, y, w, hh) => {
        c.fillStyle = 'rgba(40,12,10,0.5)';
        c.fillRect(x, y, w, hh);
        q.fillStyle = 'rgba(200,200,200,0.8)';
        q.fillRect(x - 2, y - 2, w + 4, hh + 4);
        h.fillStyle = 'rgb(76,76,76)';
        h.fillRect(x, y, w + 1, hh + 1);
        const along = w > hh;
        for (let k = 10; k < (along ? w : hh); k += 22) {
            h.fillStyle = 'rgb(172,172,172)';
            h.fillRect(along ? x + k : x + 7, along ? y + 7 : y + k, 3, 3);
        }
    };
    for (const x of [S * 0.18, S * 0.7]) seam(x, 0, 2, S);
    for (const y of [S * 0.34, S * 0.86]) seam(0, y, S, 2);
    return {
        map: canvasTexture(color), normalMap: normalFromCanvas(relief, 1.1),
        roughnessMap: canvasTexture(gloss, { srgb: false })
    };
}

// Box-projected coordinates for that paint, and shade baked into whatever
// faces the sea.
function dress(geometry) {
    boxUV(geometry, PATCH);
    geometry.attributes.uv.needsUpdate = true;
    const n = geometry.attributes.normal;
    const shade = new Float32Array(n.count * 3);
    for (let i = 0; i < n.count; i++) shade.fill(1 - 0.5 * L.smooth(0, 0.85, -n.getY(i)), i * 3, i * 3 + 3);
    geometry.setAttribute('color', new T.BufferAttribute(shade, 3));
}

/* ---------- aerofoil surfaces ---------- */
const naca = (s, t) => 5 * t * (0.2969 * Math.sqrt(s) - 0.126 * s - 0.3516 * s * s + 0.2843 * s ** 3 - 0.1015 * s ** 4);

// A lofted piece of wing between stations. station(k) returns
// {span, chord, lead, lift, thick}; map(span, up, z) places a point.
function foil(station, kFrom, kTo, sFrom, sTo, place, uvAt, steps = 14) {
    const rows = [];
    const N = 12;
    const uvs = [];
    for (let i = 0; i <= steps; i++) {
        const k = kFrom + ((kTo - kFrom) * i) / steps;
        const st = station(k);
        const ring = [], ringUV = [];
        const add = (s, sign) => {
            const z = st.lead + s * st.chord;
            const y = st.lift + sign * naca(Math.max(s, 0), st.thick) * st.chord;
            const p = place(st.span, y, z);
            ring.push(p);
            ringUV.push(uvAt(p, sign > 0));
        };
        const sAt = (j) => sFrom + (sTo - sFrom) * (0.5 - 0.5 * Math.cos((j / N) * Math.PI));
        for (let j = N; j >= 0; j--) add(sAt(j), 1);
        for (let j = 0; j <= N; j++) add(sAt(j), -1);
        rows.push(ring);
        uvs.push(ringUV);
    }
    const body = orient(skin(rows, (i, j) => uvs[i][j]));
    return { body, ends: [rows[0], rows[rows.length - 1]] };
}

// Fold the fixed parts of a group into one mesh per material: far fewer draw
// calls, in the main pass and again in the shadow pass.
function mergeStatic(group, moving) {
    const skip = new Set(moving);
    const found = [];
    group.updateMatrixWorld(true);
    const walk = (node) => {
        for (const child of node.children) {
            if (skip.has(child)) continue;
            if (child.isMesh && !child.material.transparent && !child.material.isShaderMaterial) found.push(child);
            walk(child);
        }
    };
    walk(group);
    const inverse = group.matrixWorld.clone().invert();
    const byMaterial = new Map();
    for (const m of found) {
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        g.applyMatrix4(inverse.clone().multiply(m.matrixWorld));
        for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
        if (!byMaterial.has(m.material)) byMaterial.set(m.material, []);
        byMaterial.get(m.material).push(g);
        m.removeFromParent();
    }
    for (const [material, list] of byMaterial) {
        const merged = new T.Mesh(mergeGeometries(list, false), material);
        merged.castShadow = merged.receiveShadow = true;
        group.add(merged);
        list.forEach((g) => g.dispose());
    }
}

export function createPlane() {
    const root = new T.Group();
    root.name = 'plane';
    root.rotation.order = 'YXZ';
    const body = new T.Group();
    root.add(body);

    const fusePaint = fuselagePaint();
    const wings = wingPaint();
    const patch = patchPaint();
    // Lacquer whose shine follows the roughness map, in both coats.
    const painted = (paint, o) => physical({
        map: paint.map, normalMap: paint.normalMap, roughnessMap: paint.roughnessMap, roughness: 1,
        clearcoatRoughnessMap: paint.roughnessMap, clearcoatRoughness: 0.45, side: T.DoubleSide, ...o
    });
    const physical = (o) => new T.MeshPhysicalMaterial({
        roughness: 0.4, metalness: 0.1, clearcoat: 0.5, clearcoatRoughness: 0.18, envMapIntensity: 0.7,
        specularIntensity: 0.6, ...o
    });
    const M = {
        fuse: painted(fusePaint),
        wing: painted(wings),
        red: painted(patch, { color: 0x84221d, vertexColors: true }),
        white: physical({ color: 0xdedcd4 }),
        black: new T.MeshStandardMaterial({ color: 0x131416, roughness: 0.6, metalness: 0.2 }),
        rubber: new T.MeshStandardMaterial({ color: 0x0d0d0e, roughness: 0.9 }),
        metal: new T.MeshStandardMaterial({ color: 0xaeb4ba, roughness: 0.28, metalness: 0.92 }),
        dullMetal: new T.MeshStandardMaterial({ color: 0x5c6066, roughness: 0.5, metalness: 0.85 }),
        hook: new T.MeshStandardMaterial({ color: 0xc9a21c, roughness: 0.45, metalness: 0.4 }),
        cabin: new T.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.85 }),
        helmet: physical({ color: 0xe8e6e0 }),
        visor: new T.MeshStandardMaterial({ color: 0x151a22, roughness: 0.1, metalness: 0.9 }),
        suit: new T.MeshStandardMaterial({ color: 0x35402f, roughness: 0.9 }),
        glass: new T.MeshPhysicalMaterial({
            color: 0x243746, roughness: 0.02, metalness: 0.0, transparent: true, opacity: 0.34,
            clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.6, depthWrite: false,
            specularIntensity: 1, side: T.FrontSide
        }),
        navRed: new T.MeshStandardMaterial({ color: 0x600d08, emissive: 0xff2010, emissiveIntensity: 0.2, roughness: 0.2 }),
        navGreen: new T.MeshStandardMaterial({ color: 0x08401c, emissive: 0x18ff60, emissiveIntensity: 0.2, roughness: 0.2 }),
        navWhite: new T.MeshStandardMaterial({ color: 0x777777, emissive: 0xffffff, emissiveIntensity: 0.1, roughness: 0.2 })
    };

    const mesh = (geometry, material, parent = body, x = 0, y = 0, z = 0) => {
        const m = new T.Mesh(geometry, material);
        m.position.set(x, y, z);
        m.castShadow = m.receiveShadow = !material.transparent;
        parent.add(m);
        return m;
    };
    const rod = (a, b, radius, material, parent = body, segments = 8) => {
        const start = new T.Vector3(...a), end = new T.Vector3(...b);
        const dir = end.clone().sub(start);
        const m = mesh(new T.CylinderGeometry(radius, radius, dir.length(), segments), material, parent);
        m.position.copy(start).addScaledVector(dir, 0.5);
        m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize());
        return m;
    };
    const tube = (points, radius, material, parent = body, segments = 24) =>
        mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), segments, radius, 8), material, parent);
    const blob = (table, material, parent, x, y, z, n = 28) => {
        const rows = [];
        const from = table[0][0], to = table[table.length - 1][0];
        for (let i = 0; i <= n; i++) {
            const t = from + ((to - from) * i) / n;
            const [, hw, hh, cy] = profile(table, t);
            rows.push(Array.from({ length: 20 }, (_, j) => {
                const a = (j / 20) * Math.PI * 2;
                return [Math.cos(a) * Math.max(0.001, hw), cy + Math.sin(a) * Math.max(0.001, hh), t];
            }));
        }
        return mesh(orient(skin(rows, (i, j) => [i / n, j / 20], { closed: true })), material, parent, x, y, z);
    };

    /* ---- fuselage, cowl ---- */
    mesh(fuselageGeometry(), M.fuse);
    {
        const [, hw, hh, cy] = BODY[0];
        const ring = Array.from({ length: 40 }, (_, j) => {
            const a = (j / 40) * Math.PI * 2;
            return [Math.cos(a) * hw, cy + Math.sin(a) * hh, NOSE];
        });
        mesh(cap(ring, true), M.black);
        mesh(new T.TorusGeometry(hw - 0.012, 0.035, 8, 40), M.white, body, 0, cy, NOSE);
        for (const side of [-1, 1]) {
            const intake = mesh(new T.TorusGeometry(0.11, 0.035, 8, 20), M.metal, body, side * 0.2, cy + 0.06, NOSE - 0.02);
            intake.scale.set(1.25, 0.85, 1);
        }
        for (const side of [-1, 1]) tube([[side * 0.22, -0.55, -2.3], [side * 0.24, -0.72, -1.95], [side * 0.25, -0.74, -1.55]], 0.055, M.dullMetal);
    }

    /* ---- wings ---- */
    const HALF = L.PLANE.halfSpan;
    const wingStation = (x) => {
        const t = Math.min(1, x / HALF);
        const tip = Math.max(0, (x - 3.92) / (HALF - 3.92));
        const round = Math.sqrt(Math.max(0, 1 - tip * tip * 0.86));
        const chord = (1.78 - 0.82 * t) * round;
        return {
            span: x,
            chord,
            lead: -1.3 + 0.44 * t + (1 - round) * 0.34,
            lift: -0.2 + x * Math.tan(1.6 * DEG),
            thick: (0.125 - 0.03 * t) * (0.55 + 0.45 * round)
        };
    };
    const wingUV = (p, up) => {
        const v = Math.min(1, Math.max(0, 1 - (p[2] + 1.3) / 2.0));
        return [(p[0] + 4.3) / 8.6, up ? 0.5 + v * 0.5 : v * 0.5];
    };
    const ailerons = [];
    for (const side of [-1, 1]) {
        const place = (span, y, z) => [span * side, y, z];
        const piece = (k0, k1, s0, s1, steps, parent = body) => {
            const f = foil(wingStation, k0, k1, s0, s1, place, wingUV, steps);
            mesh(f.body, M.wing, parent);
            for (const end of f.ends) mesh(cap(end.slice(0, -1)), M.red, parent);
            return f;
        };
        piece(0.3, 1.6, 0, 1, 6);
        piece(1.6, 3.9, 0, 0.7, 10);
        piece(3.9, HALF, 0, 1, 10);
        // Aileron: its own pivot on the hinge line.
        const inner = wingStation(1.65), outer = wingStation(3.86);
        const h0 = new T.Vector3(side * 1.65, inner.lift, inner.lead + inner.chord * 0.72);
        const h1 = new T.Vector3(side * 3.86, outer.lift, outer.lead + outer.chord * 0.72);
        const pivot = new T.Group();
        pivot.position.copy(h0).add(h1).multiplyScalar(0.5);
        body.add(pivot);
        const f = foil(wingStation, 1.64, 3.86, 0.715, 1, place, wingUV, 10);
        for (const g of [f.body, ...f.ends.map((e) => cap(e.slice(0, -1)))]) {
            g.translate(-pivot.position.x, -pivot.position.y, -pivot.position.z);
            mesh(g, g === f.body ? M.wing : M.red, pivot);
        }
        const axis = h1.clone().sub(h0).normalize();
        if (axis.x < 0) axis.negate();
        ailerons.push({ pivot, axis, side });
        // Aileron spade hanging ahead of the hinge.
        const sx = side * 2.85 - pivot.position.x;
        const st = wingStation(2.85);
        const sy = st.lift - pivot.position.y, sz = st.lead + st.chord * 0.72 - pivot.position.z;
        rod([sx, sy - 0.02, sz + 0.04], [sx, sy - 0.33, sz - 0.34], 0.022, M.black, pivot, 6);
        mesh(new T.BoxGeometry(0.34, 0.025, 0.2), M.red, pivot, sx, sy - 0.34, sz - 0.4);
        // Wingtip sighting frame.
        const tip = wingStation(HALF - 0.02);
        const tx = side * (HALF + 0.05), tz = tip.lead + tip.chord * 0.45;
        rod([side * (HALF - 0.05), tip.lift, tz - 0.22], [tx + side * 0.07, tip.lift + 0.02, tz], 0.014, M.black, body, 5);
        rod([tx + side * 0.07, tip.lift + 0.02, tz], [side * (HALF - 0.05), tip.lift, tz + 0.24], 0.014, M.black, body, 5);
        rod([tx + side * 0.07, tip.lift - 0.2, tz], [tx + side * 0.07, tip.lift + 0.24, tz], 0.013, M.black, body, 5);
        mesh(new T.SphereGeometry(0.05, 10, 8), side < 0 ? M.navRed : M.navGreen, body, side * (HALF + 0.005), tip.lift, tip.lead + 0.06);
        // Wing root fairing.
        blob([[-1.45, 0.02, 0.02, 0], [-1.0, 0.16, 0.14, 0], [-0.2, 0.17, 0.13, 0], [0.5, 0.1, 0.08, 0], [0.85, 0.01, 0.01, 0]], M.red, body, side * 0.5, -0.24, 0);
    }

    /* ---- tail ---- */
    const planar = (p) => [0.5 + (p[0] * 0.03), 0.75 + p[2] * 0.02];
    const stabStation = (x) => {
        const t = Math.min(1, x / 1.7);
        const round = Math.sqrt(Math.max(0, 1 - Math.max(0, (x - 1.45) / 0.25) ** 2 * 0.8));
        return { span: x, chord: (1.08 - 0.45 * t) * round, lead: 2.82 + 0.36 * t + (1 - round) * 0.2, lift: 0.25, thick: 0.09 };
    };
    const elevators = [];
    for (const side of [-1, 1]) {
        const place = (span, y, z) => [span * side, y, z];
        const fixed = foil(stabStation, 0.05, 1.7, 0, 0.55, place, planar, 10);
        mesh(fixed.body, M.red);
        for (const end of fixed.ends) mesh(cap(end.slice(0, -1)), M.red);
        const mid = stabStation(0.85);
        const pivot = new T.Group();
        pivot.position.set(side * 0.85, mid.lift, mid.lead + mid.chord * 0.57);
        body.add(pivot);
        const f = foil(stabStation, 0.1, 1.69, 0.565, 1, place, planar, 10);
        for (const g of [f.body, ...f.ends.map((e) => cap(e.slice(0, -1)))]) {
            g.translate(-pivot.position.x, -pivot.position.y, -pivot.position.z);
            mesh(g, M.red, pivot);
        }
        // White tip flash.
        mesh(new T.BoxGeometry(0.26, 0.012, 0.3), M.white, body, side * 1.42, 0.285, 3.36);
        elevators.push(pivot);
        rod([side * 0.9, 0.22, 3.2], [side * 0.14, -0.02, 3.3], 0.012, M.dullMetal, body, 5);
    }
    // Fin and rudder: the same section stood upright.
    const finStation = (y) => {
        const t = Math.min(1, Math.max(0, (y - 0.3) / 1.55));
        const round = Math.sqrt(Math.max(0, 1 - Math.max(0, (y - 1.62) / 0.23) ** 2 * 0.82));
        return { span: y, chord: (1.45 - 0.78 * t) * round, lead: 2.45 + 0.95 * t + (1 - round) * 0.2, lift: 0, thick: 0.085 };
    };
    const upright = (span, y, z) => [y, span, z];
    {
        const fin = foil(finStation, 0.32, 1.85, 0, 0.55, upright, planar, 12);
        mesh(fin.body, M.red);
        for (const end of fin.ends) mesh(cap(end.slice(0, -1)), M.red);
    }
    const rudder = new T.Group();
    {
        const st = finStation(1.0);
        rudder.position.set(0, 1.0, st.lead + st.chord * 0.57);
        body.add(rudder);
        const f = foil(finStation, 0.02, 1.84, 0.565, 1.04, upright, planar, 14);
        for (const g of [f.body, ...f.ends.map((e) => cap(e.slice(0, -1)))]) {
            g.translate(0, -rudder.position.y, -rudder.position.z);
            mesh(g, M.red, rudder);
        }
        // Stripes across the rudder.
        for (const [y, hh] of [[1.34, 0.14], [1.56, 0.06]]) {
            const s = finStation(y);
            mesh(new T.BoxGeometry(0.075, hh, s.chord * 0.36), M.white, rudder, 0, y - rudder.position.y, s.lead + s.chord * 0.76 - rudder.position.z);
        }
        mesh(new T.SphereGeometry(0.045, 10, 8), M.navWhite, rudder, 0, 1.83 - rudder.position.y, 4.0 - rudder.position.z);
    }

    /* ---- cockpit and canopy ---- */
    const CANOPY = [
        [-0.95, 0.12, 0.0], [-0.72, 0.3, 0.2], [-0.38, 0.4, 0.42], [0.12, 0.43, 0.54],
        [0.6, 0.4, 0.52], [1.05, 0.3, 0.36], [1.5, 0.16, 0.13], [1.78, 0.03, 0.0]
    ];
    const canopyRows = [], sill = [[], []];
    for (let i = 0; i <= 36; i++) {
        const z = -0.95 + (2.73 * i) / 36;
        const [, w, h] = profile(CANOPY, z);
        const base = bodyTop(z) - 0.09;
        const ring = [];
        for (let j = 0; j <= 20; j++) {
            const a = (j / 20) * Math.PI;
            const c = Math.cos(a);
            ring.push([Math.sign(c) * Math.abs(c) ** 0.85 * Math.max(w, 0.01), base + Math.sin(a) ** 0.82 * Math.max(h, 0.001), z]);
        }
        canopyRows.push(ring);
        sill[0].push([w + 0.008, base + 0.02, z]);
        sill[1].push([-w - 0.008, base + 0.02, z]);
    }
    const canopy = mesh(orient(skin(canopyRows, (i, j) => [i / 36, j / 20])), M.glass);
    canopy.castShadow = false;
    canopy.renderOrder = 3;
    for (const line of sill) tube(line, 0.028, M.red, body, 40);
    const bow = (z, radius, material) => {
        const [, w, h] = profile(CANOPY, z);
        const base = bodyTop(z) - 0.09;
        tube(Array.from({ length: 13 }, (_, j) => {
            const a = (j / 12) * Math.PI;
            const c = Math.cos(a);
            return [Math.sign(c) * Math.abs(c) ** 0.85 * w * 1.006, base + Math.sin(a) ** 0.82 * h * 1.006, z];
        }), radius, material, body, 28);
    };
    bow(-0.42, 0.028, M.red);
    bow(0.98, 0.018, M.red);
    // Coaming, seat back, pilot.
    blob([[-0.8, 0.02, 0.01, 0], [-0.55, 0.3, 0.09, 0], [-0.2, 0.3, 0.06, 0], [0.0, 0.05, 0.02, 0]], M.cabin, body, 0, bodyTop(-0.4) - 0.04, 0);
    blob([[-0.1, 0.02, 0.02, 0], [0.1, 0.3, 0.04, 0], [1.1, 0.26, 0.04, 0], [1.4, 0.02, 0.01, 0]], M.cabin, body, 0, bodyTop(0.5) - 0.06, 0);
    mesh(new T.SphereGeometry(0.165, 24, 18), M.helmet, body, 0, 0.93, 0.34);
    const visor = mesh(new T.SphereGeometry(0.168, 24, 10, 0, Math.PI * 2, 1.0, 0.6), M.visor, body, 0, 0.93, 0.34);
    visor.rotation.x = -1.25;
    blob([[0.18, 0.05, 0.05, 0], [0.3, 0.24, 0.17, 0], [0.5, 0.22, 0.14, 0], [0.62, 0.03, 0.03, 0]], M.suit, body, 0, 0.66, 0);
    mesh(new T.BoxGeometry(0.34, 0.42, 0.1), M.cabin, body, 0, 0.78, 0.62);
    // Aerials.
    mesh(new T.BoxGeometry(0.016, 0.24, 0.13), M.white, body, 0, bodyTop(2.0) + 0.1, 2.0).rotation.x = -0.35;

    /* ---- spinner and propeller ---- */
    const prop = new T.Group();
    prop.position.set(0, 0.02, -3.12);
    body.add(prop);
    const spin = new T.Group();
    prop.add(spin);
    {
        const profilePoints = [];
        for (let i = 0; i <= 14; i++) {
            const t = i / 14;
            profilePoints.push(new T.Vector2(Math.max(0.001, 0.27 * Math.sin((t * Math.PI) / 2) ** 0.75), 0.46 * (1 - t)));
        }
        const spinner = new T.LatheGeometry(profilePoints.reverse(), 32);
        spinner.rotateX(-Math.PI / 2);
        spinner.computeVertexNormals();
        mesh(spinner, M.white, spin, 0, 0, 0.07);
        mesh(new T.TorusGeometry(0.265, 0.018, 6, 32), M.red, spin, 0, 0, 0.03);
    }
    const blades = new T.Group();
    spin.add(blades);
    for (const turn of [0, Math.PI]) {
        const rows = [];
        for (let i = 0; i <= 12; i++) {
            const r = 0.18 + (0.86 * i) / 12;
            const chord = 0.09 + 0.11 * Math.sin((i / 12) * Math.PI * 0.86 + 0.25);
            const twist = 1.05 - (i / 12) * 0.78;
            const thick = 0.022 * (1 - (i / 12) * 0.7);
            const ring = [];
            for (let j = 0; j < 10; j++) {
                const a = (j / 10) * Math.PI * 2;
                const along = Math.cos(a) * chord * 0.5, across = Math.sin(a) * thick;
                ring.push([along * Math.cos(twist) - across * Math.sin(twist), r, along * Math.sin(twist) + across * Math.cos(twist)]);
            }
            rows.push(ring);
        }
        const blade = orient(skin(rows.slice(0, 11), (i, j) => [i / 12, j / 10], { closed: true }));
        const tip = orient(skin(rows.slice(10), (i, j) => [i / 2, j / 10], { closed: true }));
        for (const [g, m] of [[blade, M.black], [tip, M.hook]]) {
            const b = mesh(g, m, blades);
            b.rotation.z = turn;
        }
        mesh(cap(rows[12], true), M.hook, blades).rotation.z = turn;
    }
    const discMaterial = new T.ShaderMaterial({
        uniforms: { uPhase: { value: 0 }, uAmount: { value: 0 }, uLight: { value: 1 } },
        vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
            uniform float uPhase, uAmount, uLight;
            varying vec2 vP;
            void main() {
                float r = length(vP) / 1.34;
                float a = atan(vP.y, vP.x) - uPhase;
                // An even smoky-glass disc, denser toward a crisp edge, so the
                // arc above the canopy reads as a propeller and not a puff.
                float ring = smoothstep(0.17, 0.3, r) * (1.0 - smoothstep(0.955, 0.995, r));
                float edge = smoothstep(0.55, 0.96, r);
                float sweep = pow(abs(cos(a + r * 0.5)), 3.0);
                float alpha = ring * (0.12 + edge * 0.14 + sweep * 0.12) * uAmount;
                // Pale enough to show on dark water, dark enough to show on sky.
                vec3 col = mix(vec3(0.13, 0.14, 0.155), vec3(0.27, 0.285, 0.31), edge * 0.6 + sweep * 0.4);
                gl_FragColor = vec4(col * uLight, alpha);
            }`,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide
    });
    const disc = new T.Mesh(new T.CircleGeometry(1.34, 64), discMaterial);
    disc.position.z = -0.02;
    disc.renderOrder = 4;
    prop.add(disc);

    /* ---- undercarriage ---- */
    const gear = new T.Group();
    root.add(gear);
    const wheels = [];
    for (const side of [-1, 1]) {
        tube([[side * 0.3, -0.55, -1.42], [side * 0.7, -0.86, -1.48], [side * 0.93, -1.2, -1.55], [side * 0.99, -1.43, -1.6]], 0.052, M.red, gear);
        const wheel = new T.Group();
        wheel.position.set(side * 1.06, -1.45, -1.6);
        gear.add(wheel);
        const roller = new T.Group();
        wheel.add(roller);
        mesh(new T.TorusGeometry(0.165, 0.085, 12, 28), M.rubber, roller).rotation.y = Math.PI / 2;
        mesh(new T.CylinderGeometry(0.11, 0.11, 0.13, 20), M.metal, roller).rotation.z = Math.PI / 2;
        for (let k = 0; k < 3; k++) mesh(new T.BoxGeometry(0.15, 0.2, 0.025), M.dullMetal, roller).rotation.x = (k * Math.PI) / 3;
        // Spat over the top of the wheel; the tyre shows underneath.
        blob([[-0.46, 0.01, 0.01, 0.02], [-0.34, 0.11, 0.14, 0.05], [-0.08, 0.15, 0.2, 0.07], [0.2, 0.12, 0.16, 0.08], [0.55, 0.015, 0.02, 0.1]], M.red, wheel, 0, 0, 0);
        mesh(new T.BoxGeometry(0.306, 0.035, 0.42), M.white, wheel, 0, 0.09, -0.06);
        wheels.push(roller);
    }
    // A shallow keel under the tail and a short leaf spring, so the little wheel
    // sits under the plane and does not look like a stick hanging off it.
    blob([[2.5, 0.01, 0.01, -0.08], [3.0, 0.05, 0.11, -0.12], [3.45, 0.05, 0.13, -0.15], [3.78, 0.008, 0.02, -0.2]], M.red, body, 0, 0, 0, 14);
    tube([[0, -0.2, 3.42], [0, -0.32, 3.82], [0, -0.45, 4.03]], 0.03, M.dullMetal, gear, 8);
    const tailWheel = new T.Group();
    tailWheel.position.set(0, -0.5, 4.05);
    gear.add(tailWheel);
    mesh(new T.TorusGeometry(0.07, 0.04, 10, 18), M.rubber, tailWheel).rotation.y = Math.PI / 2;
    mesh(new T.CylinderGeometry(0.045, 0.045, 0.07, 12), M.metal, tailWheel).rotation.z = Math.PI / 2;

    /* ---- tail hook ---- */
    const hook = new T.Group();
    hook.position.set(0, -0.14, 2.45);
    root.add(hook);
    // Yellow and black bands, so it reads as a hook. It slides in when stowed.
    const HOOK = L.PLANE.hook.length;
    for (let i = 0; i < 7; i++) rod([0, 0, (HOOK * i) / 7], [0, 0, (HOOK * (i + 1)) / 7], 0.03, i % 2 ? M.black : M.hook, hook);
    tube([[0, 0, HOOK - 0.02], [0, -0.05, HOOK + 0.05], [0, -0.1, HOOK + 0.01], [0, -0.08, HOOK - 0.08]], 0.03, M.dullMetal, hook, 14);

    let phase = 0, roll = 0, elevator = 0, squash = 0, squashSpeed = 0, hookAngle = 0.38, wheelTurn = 0;

    mergeStatic(body, [...ailerons.map((a) => a.pivot), ...elevators, rudder, prop]);
    mergeStatic(gear, wheels);
    for (const part of [...ailerons.map((a) => a.pivot), ...elevators, rudder, ...wheels, blades, hook]) mergeStatic(part, []);
    root.traverse((node) => node.isMesh && node.material === M.red && dress(node.geometry));

    return {
        root,
        // Under a grey sky the lacquer mirrors too much white and turns pink;
        // at sunset the blue overhead turns it mauve. Both want less shine.
        setOvercast(overcast, warm = false) {
            M.red.color.setHex(overcast ? 0x80140f : warm ? 0x8a2416 : 0x84221d);
            for (const m of [M.fuse, M.wing]) m.color.setRGB(1, overcast ? 0.66 : warm ? 0.9 : 1, overcast ? 0.64 : warm ? 0.74 : 1);
            for (const m of [M.fuse, M.wing, M.red]) {
                m.envMapIntensity = overcast ? 0.3 : warm ? 0.35 : 0.7;
                m.clearcoat = overcast ? 0.25 : warm ? 0.3 : 0.5;
                m.specularIntensity = overcast ? 0.3 : warm ? 0.3 : 0.6;
            }
        },
        setNight(night) {
            M.navRed.emissiveIntensity = night ? 7 : 0.25;
            M.navGreen.emissiveIntensity = night ? 7 : 0.25;
            M.navWhite.emissiveIntensity = night ? 5 : 0.1;
            discMaterial.uniforms.uLight.value = night ? 0.18 : 1;
        },
        // A bump through the undercarriage.
        thump(sink) { squashSpeed += Math.min(2.4, sink * 0.55); },
        reset() { squash = squashSpeed = 0; },
        update(dt, f) {
            const k = Math.min(1, dt * 12);
            roll += (f.roll - roll) * k;
            elevator += (f.elevator - elevator) * k;
            for (const a of ailerons) a.pivot.quaternion.setFromAxisAngle(a.axis, -a.side * roll * 0.36);
            for (const e of elevators) e.rotation.x = -elevator * 0.34;
            rudder.rotation.y = roll * 0.2;

            const rpm = f.rpm;
            phase += dt * (3 + rpm * 120);
            spin.rotation.z = phase % (Math.PI * 2);
            const fast = L.smooth(0.12, 0.45, rpm);
            blades.visible = fast < 0.85;
            disc.visible = fast > 0.02;
            discMaterial.uniforms.uAmount.value = fast;
            discMaterial.uniforms.uPhase.value = (phase * 0.13) % (Math.PI * 2);

            // Spring suspension.
            const rest = f.onGround ? 0.45 : 0;
            squashSpeed += ((rest - squash) * 110 - squashSpeed * 13) * dt;
            squash = Math.max(-0.25, Math.min(1.4, squash + squashSpeed * dt));
            body.position.y = -squash * 0.11;

            if (f.onGround) wheelTurn += (f.speed / 0.25) * dt;
            for (const w of wheels) w.rotation.x = -wheelTurn;

            // Housed in the tail until the last moment (from behind, a trailing
            // hook just looks like a stick); on deck it reaches right down.
            const down = f.hook !== false;
            // Already swung to where it meets the deck, so it is fully down
            // before the wheels are.
            const want = down ? L.hookReach(f.pitch).angle : 0;
            const out = down ? 1 : 0.05;
            const ease = f.onGround ? 1 : Math.min(1, dt * 14);
            hookAngle += (want - hookAngle) * ease;
            hook.rotation.x = hookAngle;
            hook.scale.z += (out - hook.scale.z) * ease;
            hook.visible = hook.scale.z > 0.12;
        }
    };
}
