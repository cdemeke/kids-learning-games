// The improvised carrier: a long flat-deck working ship with a painted landing
// strip, arrestor wires, side walkways full of kit, and a bridge at the bow.
import { mergeGeometries } from '../karts/vendor/BufferGeometryUtils.js';
import * as T from '../karts/vendor/three.module.min.js';
import { Builder, skin, cap } from './geo.js';
import { rng, canvas, canvasTexture, normalFromCanvas, noiseField } from './textures.js';

const L = window.CarrierLogic;
const { SHIP } = L;
const DY = SHIP.deckY;
const RUNWAY = 8.6;                    // half width of the dark landing strip
const DECK_LEN = SHIP.sternZ - SHIP.towerZ;

/* ---------- painted textures ---------- */

const bilinear = (field, x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const a = field.at(xi, yi), b = field.at(xi + 1, yi), c = field.at(xi, yi + 1), d = field.at(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
};

function deckTextures(scale) {
    const W = 1024 * scale, H = 4096 * scale;
    const width = RUNWAY * 2;
    const px = (x) => ((x + RUNWAY) / width) * W;
    const py = (z) => ((z - SHIP.towerZ) / DECK_LEN) * H;
    const sx = W / width, sz = H / DECK_LEN;
    const random = rng(5531);
    const broad = noiseField(256, 1024, 6, 22, 5, 0.58);
    const fine = noiseField(512, 512, 64, 64, 4, 0.6);

    const color = canvas(W, H), relief = canvas(W, H), rough = canvas(W / 2, H / 2);
    const c = color.getContext('2d', { willReadFrequently: true });
    const h = relief.getContext('2d', { willReadFrequently: true });
    const r = rough.getContext('2d');

    h.fillStyle = 'rgb(128,128,128)';
    h.fillRect(0, 0, W, H);
    r.fillStyle = 'rgb(222,222,222)';
    r.fillRect(0, 0, W / 2, H / 2);
    c.fillStyle = 'rgb(62,62,64)';
    c.fillRect(0, 0, W, H);

    // Repair patches of newer and older non-skid.
    for (let i = 0; i < 90; i++) {
        const w = (1 + random() * 4.5) * sx, d = (1 + random() * 7) * sz;
        const x = random() * (W - w), y = random() * (H - d);
        const tone = 46 + random() * 34;
        c.fillStyle = `rgba(${tone},${tone},${tone + 2},${0.35 + random() * 0.4})`;
        c.fillRect(x, y, w, d);
        c.strokeStyle = 'rgba(18,18,20,0.55)';
        c.lineWidth = 2 * scale;
        c.strokeRect(x, y, w, d);
        h.fillStyle = 'rgba(160,160,160,0.6)';
        h.fillRect(x, y, w, d);
    }

    // Plate seams: faint, and no two bays quite alike.
    const seam = (x0, y0, x1, y1) => {
        c.strokeStyle = `rgba(14,14,16,${0.2 + random() * 0.24})`;
        c.lineWidth = (1.6 + random()) * scale;
        c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
        c.strokeStyle = 'rgba(150,148,142,0.08)';
        c.lineWidth = 1.2 * scale;
        c.beginPath(); c.moveTo(x0, y0 + 3 * scale); c.lineTo(x1, y1 + 3 * scale); c.stroke();
        h.strokeStyle = 'rgb(92,92,92)';
        h.lineWidth = 2.4 * scale;
        h.beginPath(); h.moveTo(x0, y0); h.lineTo(x1, y1); h.stroke();
    };
    const lanes = [-RUNWAY, -4.4, 4.4, RUNWAY];
    for (let z = SHIP.towerZ + 4; z < SHIP.sternZ; z += 4.5 + random() * 5) {
        for (let i = 0; i < 3; i++) {
            if (random() < 0.18) continue;
            const at = py(z + (random() - 0.5) * 2.6);
            seam(px(lanes[i]), at, px(lanes[i + 1]), at + (random() - 0.5) * 3 * scale);
        }
    }
    for (const x of [-4.4, 4.4]) {
        for (let z = SHIP.towerZ; z < SHIP.sternZ;) {
            const to = Math.min(SHIP.sternZ, z + 9 + random() * 22);
            if (random() < 0.85) seam(px(x), py(z), px(x), py(to));
            z = to;
        }
    }

    // Paint is drawn on its own layer so it can be chipped afterwards.
    const paint = canvas(W, H);
    const p = paint.getContext('2d', { willReadFrequently: true });
    const stripe = (x, w, style, z0 = SHIP.towerZ, z1 = SHIP.sternZ) => {
        p.fillStyle = style;
        p.fillRect(px(x - w / 2), py(z0), w * sx, (z1 - z0) * sz);
    };
    stripe(-3.05, 1.45, 'rgb(212,210,200)');
    stripe(3.05, 1.45, 'rgb(212,210,200)');
    stripe(0, 0.24, 'rgb(214,208,188)');
    stripe(-7.7, 0.26, 'rgb(196,156,42)');
    stripe(7.7, 0.26, 'rgb(196,156,42)');
    stripe(-8.3, 0.2, 'rgb(190,188,180)');
    stripe(8.3, 0.2, 'rgb(190,188,180)');
    // Wire positions and the touchdown box.
    for (const z of SHIP.wires) {
        p.fillStyle = 'rgba(196,156,42,0.9)';
        for (const x of [-8.3, 6.9]) p.fillRect(px(x), py(z - 0.18), 1.4 * sx, 0.36 * sz);
    }
    // Stern threshold: hazard chevrons.
    p.save();
    p.beginPath();
    p.rect(0, py(SHIP.sternZ - 2.6), W, 2.6 * sz);
    p.clip();
    p.fillStyle = 'rgb(198,158,38)';
    p.fillRect(0, py(SHIP.sternZ - 2.6), W, 2.6 * sz);
    p.strokeStyle = 'rgb(26,24,22)';
    p.lineWidth = 0.75 * sx;
    for (let x = -12; x < 14; x += 1.7) {
        p.beginPath();
        p.moveTo(px(x), py(SHIP.sternZ));
        p.lineTo(px(x + 2.2), py(SHIP.sternZ - 2.6));
        p.stroke();
    }
    p.restore();
    stripe(0, width, 'rgb(205,203,195)', SHIP.sternZ - 3.3, SHIP.sternZ - 2.9);
    // A big deck number near the bridge.
    p.save();
    p.translate(px(0), py(SHIP.towerZ + 9));
    p.scale(1, (sz / sx) * 1.9);
    p.fillStyle = 'rgba(214,212,202,0.92)';
    p.font = `900 ${3.1 * sx}px system-ui, sans-serif`;
    p.textAlign = 'center';
    p.textBaseline = 'middle';
    p.fillText('07', 0, 0);
    p.restore();

    // Chip and wear the paint, grain the deck.
    const base = c.getImageData(0, 0, W, H), layer = p.getImageData(0, 0, W, H);
    const d = base.data, q = layer.data;
    for (let y = 0; y < H; y++) {
        const wz = y / sz + SHIP.towerZ;
        const landing = Math.exp(-(((wz - 36) / 22) ** 2));
        for (let x = 0; x < W; x++) {
            const i = (y * W + x) * 4;
            const n = bilinear(broad, (x / W) * 256, (y / H) * 1024);
            const g = fine.at(Math.floor(x / scale), Math.floor(y / scale));
            const speck = random();
            let tone = 1 + n * 0.42 + g * 0.22 + (speck - 0.5) * 0.2;
            const wx = x / sx - RUNWAY;
            // Traffic lanes polish darker.
            tone *= 1 - 0.14 * Math.exp(-(((Math.abs(wx) - 1.05) / 0.7) ** 2));
            let R = d[i] * tone, G = d[i + 1] * tone, B = d[i + 2] * tone;
            const a = q[i + 3] / 255;
            if (a > 0) {
                const wear = g * 1.1 + n * 0.75 + (speck - 0.5) * 0.18;
                let keep = a * (1 - Math.min(1, Math.max(0, (wear - 0.3) * 2.6)));
                if (speck > 0.985) keep *= 0.35;
                keep *= 1 - landing * 0.4 * Math.exp(-(((Math.abs(wx) - 1.1) / 1.1) ** 2));
                const dirty = 1 - Math.max(0, -n) * 0.55 - Math.abs(g) * 0.12;
                R += (q[i] * dirty - R) * keep;
                G += (q[i + 1] * dirty - G) * keep;
                B += (q[i + 2] * dirty - B) * keep;
            }
            d[i] = R; d[i + 1] = G; d[i + 2] = B;
        }
    }
    c.putImageData(base, 0, 0);

    // Tyre marks laid down by many landings.
    c.lineCap = 'round';
    for (let i = 0; i < 150; i++) {
        const z = 58 - Math.abs(random() + random() - 1) * 55 - random() * 6;
        const x = (random() - 0.5) * 3.4;
        const len = 3 + random() * 13;
        const drift = (random() - 0.5) * 0.7;
        const alpha = 0.05 + random() * 0.17;
        for (const side of [-1.02, 1.02]) {
            const grad = c.createLinearGradient(0, py(z), 0, py(z - len));
            grad.addColorStop(0, 'rgba(8,8,9,0)');
            grad.addColorStop(0.18, `rgba(8,8,9,${alpha})`);
            grad.addColorStop(1, 'rgba(8,8,9,0)');
            c.strokeStyle = grad;
            c.lineWidth = (0.16 + random() * 0.14) * sx;
            c.beginPath();
            c.moveTo(px(x + side), py(z));
            c.quadraticCurveTo(px(x + side + drift * 0.3), py(z - len / 2), px(x + side + drift), py(z - len));
            c.stroke();
        }
    }
    // Oil, water and rust stains.
    for (let i = 0; i < 130; i++) {
        const x = random() * W, y = random() * H;
        const radius = (0.2 + random() ** 3 * 2.4) * sx;
        const rust = random() < 0.2;
        const grad = c.createRadialGradient(x, y, 0, x, y, radius);
        const a = 0.14 + random() * 0.26;
        grad.addColorStop(0, rust ? `rgba(104,58,30,${a})` : `rgba(6,7,10,${a})`);
        grad.addColorStop(0.65, rust ? `rgba(104,58,30,${a * 0.4})` : `rgba(6,7,10,${a * 0.6})`);
        grad.addColorStop(1, 'rgba(6,7,10,0)');
        c.fillStyle = grad;
        c.beginPath();
        c.ellipse(x, y, radius * (0.4 + random() * 0.5), radius, random() * 0.6 - 0.3, 0, Math.PI * 2);
        c.fill();
        if (!rust && i % 2 === 0) {
            const g2 = r.createRadialGradient(x / 2, y / 2, 0, x / 2, y / 2, radius / 2);
            g2.addColorStop(0, 'rgba(96,96,96,0.85)');
            g2.addColorStop(1, 'rgba(96,96,96,0)');
            r.fillStyle = g2;
            r.beginPath();
            r.arc(x / 2, y / 2, radius / 2, 0, Math.PI * 2);
            r.fill();
        }
    }

    // Bumps: grit plus the raised paint.
    const relData = h.getImageData(0, 0, W, H), rd = relData.data;
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
            const i = (y * W + x) * 4;
            const g = fine.at(Math.floor((x * 1.7) / scale), Math.floor((y * 1.7) / scale));
            const v = rd[i] + g * 34 + (random() - 0.5) * 30 + (q[i + 3] > 128 ? 12 : 0);
            rd[i] = rd[i + 1] = rd[i + 2] = v;
        }
    h.putImageData(relData, 0, 0);
    r.globalAlpha = 0.45;
    r.drawImage(paint, 0, 0, W / 2, H / 2);

    return {
        map: canvasTexture(color, { repeat: false }),
        normalMap: normalFromCanvas(relief, 2.6),
        roughnessMap: canvasTexture(rough, { srgb: false, repeat: false })
    };
}

// Pale painted side walkway with a hazard band on its inner edge.
function walkwayTexture(scale) {
    const W = 256 * scale, H = 4096 * scale;
    const width = SHIP.halfWidth - RUNWAY;
    const sx = W / width, sz = H / DECK_LEN;
    const random = rng(881);
    const broad = noiseField(128, 1024, 3, 26, 5, 0.6);
    const fine = noiseField(256, 512, 32, 64, 4, 0.6);
    const out = canvas(W, H);
    const c = out.getContext('2d', { willReadFrequently: true });
    c.fillStyle = 'rgb(152,148,136)';
    c.fillRect(0, 0, W, H);
    // Hazard band: canvas x = 0 is the inner edge.
    c.fillStyle = 'rgb(192,152,34)';
    c.fillRect(0, 0, 0.62 * sx, H);
    c.save();
    c.beginPath();
    c.rect(0, 0, 0.62 * sx, H);
    c.clip();
    c.strokeStyle = 'rgb(30,28,24)';
    c.lineWidth = 0.34 * sx;
    for (let y = -20; y < H + 20; y += 1.0 * sz) {
        c.beginPath();
        c.moveTo(-4, y);
        c.lineTo(0.7 * sx, y + 0.75 * sz);
        c.stroke();
    }
    c.restore();
    for (let z = 0; z < DECK_LEN; z += 3) {
        c.fillStyle = 'rgba(30,28,26,0.45)';
        c.fillRect(0.62 * sx, z * sz, W, 2 * scale);
    }
    const img = c.getImageData(0, 0, W, H), d = img.data;
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
            const i = (y * W + x) * 4;
            const n = bilinear(broad, (x / W) * 128, (y / H) * 1024);
            const g = fine.at(Math.floor(x / scale), Math.floor(y / scale));
            const tone = 1 + n * 0.45 + g * 0.25 + (random() - 0.5) * 0.16;
            const chip = g * 1.2 + n * 0.6 > 0.34 ? 0.55 : 1;
            d[i] *= tone * chip;
            d[i + 1] *= tone * chip;
            d[i + 2] *= tone * chip;
        }
    c.putImageData(img, 0, 0);
    for (let i = 0; i < 220; i++) {
        const x = random() * W, y = random() * H, len = (0.3 + random() * 2.5) * sx;
        const grad = c.createLinearGradient(x, y, x + len, y);
        grad.addColorStop(0, `rgba(104,56,24,${0.2 + random() * 0.45})`);
        grad.addColorStop(1, 'rgba(104,56,24,0)');
        c.fillStyle = grad;
        c.fillRect(x, y, len, (0.04 + random() * 0.16) * sz);
    }
    return canvasTexture(out, { repeat: false });
}

// Hull side: grey paint, dark boot stripe at the waterline, weld seams, rust.
function hullTextures(scale) {
    const W = 2048 * scale, H = 512 * scale;
    const random = rng(2207);
    const color = canvas(W, H), relief = canvas(W, H);
    const c = color.getContext('2d', { willReadFrequently: true });
    const h = relief.getContext('2d');
    // v = (y + 3) / 10, canvas row 0 is v = 1.
    const py = (y) => (1 - (y + 3) / 10) * H;
    const sx = W / 170;
    c.fillStyle = 'rgb(122,128,132)';
    c.fillRect(0, 0, W, H);
    h.fillStyle = 'rgb(128,128,128)';
    h.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) {
        const w = (2 + random() * 8) * sx, hh = 20 * scale + random() * 90 * scale;
        const tone = 102 + random() * 36;
        c.fillStyle = `rgba(${tone},${tone + 4},${tone + 9},0.28)`;
        c.fillRect(random() * W, random() * H, w, hh);
    }
    c.fillStyle = 'rgb(86,34,28)';
    c.fillRect(0, py(0.95), W, H - py(0.95));
    c.fillStyle = 'rgb(20,21,23)';
    c.fillRect(0, py(1.4), W, py(0.95) - py(1.4));
    // Seams.
    const groove = (x, y, w, hh) => {
        c.fillStyle = 'rgba(24,28,32,0.42)';
        c.fillRect(x, y, w, hh);
        h.fillStyle = 'rgb(80,80,80)';
        h.fillRect(x, y, w, hh);
    };
    for (const y of [2.6, 4.1, 5.5]) groove(0, py(y), W, 2.5 * scale);
    for (let x = 0, k = 0; x < W; x += 5.5 * sx, k++) groove(x + (k % 2) * 2 * sx, py(5.5), 2.5 * scale, py(1.4) - py(5.5));
    // Rust weeping from scuppers and fittings.
    for (let i = 0; i < 190; i++) {
        const x = random() * W;
        const top = py(random() < 0.6 ? DY - 0.5 : 1.8 + random() * 3.5);
        const len = (0.4 + random() ** 2 * 4) * (H / 10);
        const w = (0.08 + random() * 0.4) * sx;
        const grad = c.createLinearGradient(0, top, 0, top + len);
        const a = 0.25 + random() * 0.5;
        grad.addColorStop(0, `rgba(116,54,20,${a})`);
        grad.addColorStop(0.45, `rgba(108,62,34,${a * 0.5})`);
        grad.addColorStop(1, 'rgba(108,62,34,0)');
        c.fillStyle = grad;
        c.fillRect(x, top, w, len);
        c.fillStyle = `rgba(70,30,12,${a})`;
        c.fillRect(x, top - 3 * scale, w * 1.6, 5 * scale);
    }
    // Salt and weed at the waterline.
    const field = noiseField(512, 128, 40, 10, 4, 0.6);
    const img = c.getImageData(0, 0, W, H), d = img.data;
    for (let y = 0; y < H; y++) {
        const worldY = (1 - y / H) * 10 - 3;
        for (let x = 0; x < W; x++) {
            const i = (y * W + x) * 4;
            const n = field.at(Math.floor((x / W) * 512 * 4), Math.floor((y / H) * 128 * 2));
            const tone = 1 + n * 0.34 + (random() - 0.5) * 0.1;
            let r = d[i] * tone, g = d[i + 1] * tone, b = d[i + 2] * tone;
            const salt = Math.max(0, 1 - Math.abs(worldY - 0.55 - n * 0.5) * 2.6);
            r += (128 - r) * salt * 0.5;
            g += (134 - g) * salt * 0.5;
            b += (118 - b) * salt * 0.5;
            d[i] = r; d[i + 1] = g; d[i + 2] = b;
        }
    }
    c.putImageData(img, 0, 0);
    const map = canvasTexture(color);
    const normalMap = normalFromCanvas(relief, 1.6);
    return { map, normalMap };
}

// Neutral grime, tinted by each painted material, with faint plate joints.
function grimeTextures(size) {
    const random = rng(63);
    const color = canvas(size, size), relief = canvas(size, size);
    const c = color.getContext('2d', { willReadFrequently: true });
    const h = relief.getContext('2d', { willReadFrequently: true });
    const broad = noiseField(size, size, 4, 4, 5, 0.6);
    const fine = noiseField(size, size, 48, 48, 3, 0.6);
    const img = c.createImageData(size, size), rel = h.createImageData(size, size);
    for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
            const i = (y * size + x) * 4;
            const n = broad.at(x, y), g = fine.at(x, y);
            const v = 222 + n * 70 + g * 26 + (random() - 0.5) * 14;
            const rust = Math.max(0, n * 1.3 + g - 0.5);
            img.data[i] = v;
            img.data[i + 1] = v - rust * 75;
            img.data[i + 2] = v - rust * 125;
            img.data[i + 3] = 255;
            const seam = x % (size / 2) < 2 || y % (size / 2) < 2 ? -55 : 0;
            rel.data[i] = rel.data[i + 1] = rel.data[i + 2] = 128 + g * 30 + n * 20 + seam;
            rel.data[i + 3] = 255;
        }
    c.putImageData(img, 0, 0);
    h.putImageData(rel, 0, 0);
    c.lineWidth = 1.5;
    for (let i = 0; i < 90; i++) {
        const x = random() * size, y = random() * size, len = 10 + random() * 80;
        const grad = c.createLinearGradient(x, y, x, y + len);
        grad.addColorStop(0, `rgba(92,52,28,${0.15 + random() * 0.3})`);
        grad.addColorStop(1, 'rgba(92,52,28,0)');
        c.strokeStyle = grad;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x, y + len);
        c.stroke();
    }
    return { map: canvasTexture(color), normalMap: normalFromCanvas(relief, 1.4) };
}

/* ---------- hull shape ---------- */
// z, deck half width, waterline half width
const STATIONS = [
    [75, 12.5, 11.5], [72, 12.5, 11.7], [50, 12.5, 11.8], [20, 12.5, 11.8], [-10, 12.5, 11.8], [-35, 12.5, 11.8],
    [-50, 12.5, 11.4], [-58, 12.45, 10.6], [-65, 11.9, 9.1], [-72, 10.4, 7.0], [-78, 8.4, 4.8],
    [-83, 6.0, 2.9], [-87, 3.6, 1.4], [-89.3, 1.6, 0.5], [-90.4, 0.12, 0.05]
];

function hullSection([z, wd, wl], side) {
    const pts = [
        [wd, DY - 0.02], [wd + 0.14, DY - 0.18], [wd + 0.14, DY - 0.55], [wd - 0.08, DY - 0.75],
        [wd * 0.35 + wl * 0.65 + 0.06, 2.6], [wl, 0.9], [wl * 0.985, -0.2], [wl * 0.9, -1.8], [wl * 0.45, -3]
    ];
    const bow = Math.max(0, -z - 60) / 30;
    return pts.map(([x, y]) => {
        // Raked bow above, undercut stern below.
        let zz = z + bow * bow * (DY - y) * 0.75;
        if (z > 74) zz = z - Math.max(0, 1.6 - y) * 0.9;
        return [x * side, y, zz];
    });
}

export function createShip(scale = 1) {
    const root = new T.Group();
    root.name = 'ship';

    const deck = deckTextures(scale);
    const walk = walkwayTexture(scale);
    const hull = hullTextures(scale);
    const grime = grimeTextures(512);

    const painted = (color, roughness = 0.55, metalness = 0.1, extra = {}) => new T.MeshStandardMaterial({
        color, roughness, metalness, map: grime.map, normalMap: grime.normalMap,
        normalScale: new T.Vector2(0.55, 0.55), ...extra
    });
    const materials = {
        grey: painted(0x9aa1a7, 0.56),
        dark: painted(0x687078, 0.58),
        pale: painted(0xb9bab2, 0.55),
        steel: painted(0xb4bbc0, 0.34, 0.65),
        red: painted(0xa3241b, 0.45),
        yellow: painted(0xd29a12, 0.5),
        black: painted(0x1e2023, 0.7),
        rubber: new T.MeshStandardMaterial({ color: 0x141516, roughness: 0.92 }),
        orange: painted(0xd9531e, 0.5),
        white: painted(0xdfe0da, 0.5),
        // Dark panes that pick up the sky, rather than mirrors.
        glass: new T.MeshStandardMaterial({ color: 0x3d5a6e, roughness: 0.05, metalness: 0.92, envMapIntensity: 1.4, emissive: 0xffb45e, emissiveIntensity: 0 }),
        lamp: new T.MeshStandardMaterial({ color: 0x3b3f42, roughness: 0.3, emissive: 0xffc86a, emissiveIntensity: 0.05 }),
        lampRed: new T.MeshStandardMaterial({ color: 0x4a0d0a, roughness: 0.3, emissive: 0xff2a14, emissiveIntensity: 0.15 }),
        lampGreen: new T.MeshStandardMaterial({ color: 0x0a3b1c, roughness: 0.3, emissive: 0x20ff70, emissiveIntensity: 0.15 }),
        hull: new T.MeshStandardMaterial({ map: hull.map, normalMap: hull.normalMap, roughness: 0.52, metalness: 0.15, side: T.DoubleSide })
    };

    /* ---- hull ---- */
    const uvHull = (i, j, p) => [(SHIP.sternZ - p[2]) / 170, (p[1] + 3) / 10];
    const right = STATIONS.map((s) => hullSection(s, 1));
    const left = STATIONS.map((s) => hullSection(s, -1));
    const builder = new Builder(5);
    builder.add('hull', skin(right, uvHull, { flip: true }), 0, 0, 0, 0, 0, 0, true);
    builder.add('hull', skin(left, uvHull), 0, 0, 0, 0, 0, 0, true);
    // Transom.
    const ring = [...right[0], ...left[0].slice().reverse()];
    const transom = cap(ring, true);
    {
        const p = transom.attributes.position, uv = transom.attributes.uv;
        for (let i = 0; i < p.count; i++) uv.setXY(i, 0.3 + p.getX(i) / 170, (p.getY(i) + 3) / 10);
    }
    builder.add('hull', transom, 0, 0, 0, 0, 0, 0, true);

    /* ---- decks ---- */
    const deckGeometry = new T.PlaneGeometry(RUNWAY * 2, DECK_LEN).rotateX(-Math.PI / 2);
    const deckMaterial = new T.MeshStandardMaterial({
        map: deck.map, normalMap: deck.normalMap, roughnessMap: deck.roughnessMap,
        roughness: 1, metalness: 0.02, normalScale: new T.Vector2(0.9, 0.9),
        emissiveMap: deck.map, emissive: 0x000000
    });
    // Fine grit up close, finer than the painted texture can hold.
    deckMaterial.onBeforeCompile = (shader) => {
        shader.uniforms.uGrit = { value: grime.map };
        shader.fragmentShader = 'uniform sampler2D uGrit;\n' + shader.fragmentShader.replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            float grit = texture2D(uGrit, vMapUv * vec2(9.0, 70.0)).r;
            float grit2 = texture2D(uGrit, vMapUv * vec2(2.3, 19.0) + 0.37).r;
            diffuseColor.rgb *= (0.45 + grit * 0.72) * (0.62 + grit2 * 0.5);`
        );
    };
    const deckMesh = new T.Mesh(deckGeometry, deckMaterial);
    deckMesh.position.set(0, DY, (SHIP.sternZ + SHIP.towerZ) / 2);
    deckMesh.receiveShadow = true;
    root.add(deckMesh);

    const walkBumps = grime.normalMap.clone();
    walkBumps.repeat.set(1, 34);
    walkBumps.needsUpdate = true;
    const walkMaterial = new T.MeshStandardMaterial({ map: walk, roughness: 0.72, metalness: 0.08, normalMap: walkBumps });
    const walkWidth = SHIP.halfWidth - RUNWAY;
    for (const side of [-1, 1]) {
        const g = new T.PlaneGeometry(walkWidth, DECK_LEN).rotateX(-Math.PI / 2);
        // u runs from the inner edge outward on both sides.
        const uv = g.attributes.uv, p = g.attributes.position;
        for (let i = 0; i < p.count; i++) uv.setX(i, (p.getX(i) * side) / walkWidth + 0.5);
        const mesh = new T.Mesh(g, walkMaterial);
        mesh.position.set(side * (RUNWAY + walkWidth / 2), DY + 0.14, (SHIP.sternZ + SHIP.towerZ) / 2);
        mesh.receiveShadow = true;
        root.add(mesh);
        // Its raised inner edge and end.
        builder.box('grey', side * (RUNWAY + 0.04), DY + 0.065, (SHIP.sternZ + SHIP.towerZ) / 2, 0.09, 0.14, DECK_LEN, 0.02);
        builder.box('grey', side * (RUNWAY + walkWidth / 2), DY + 0.065, SHIP.sternZ - 0.05, walkWidth, 0.14, 0.1, 0.02);
    }

    // Forecastle deck, forward of the landing strip.
    const fore = STATIONS.filter((s) => s[0] <= -58);
    const foreRows = [[SHIP.towerZ, 12.46], ...fore.filter((s) => s[0] < SHIP.towerZ)].map(([z, w]) =>
        [-1, -0.5, 0, 0.5, 1].map((k) => [k * w, DY - 0.005, z]));
    builder.add('dark', skin(foreRows, (i, j, p) => [p[0] / 5, p[2] / 5], { flip: true }));
    // Bulwark round the bow and the deck-edge coaming.
    for (const side of [-1, 1]) {
        for (let i = 0; i < STATIONS.length - 1; i++) {
            const [z0, w0] = STATIONS[i], [z1, w1] = STATIONS[i + 1];
            const forward = z1 <= -65;
            const len = Math.hypot(w1 - w0, z1 - z0);
            const yaw = Math.atan2((w1 - w0) * side, z1 - z0);
            const mx = ((w0 + w1) / 2 - 0.08) * side, mz = (z0 + z1) / 2;
            if (forward) {
                builder.box('grey', mx, DY + 0.6, mz, 0.16, 1.2, len + 0.1, 0.05, yaw);
                builder.box('dark', mx, DY + 1.24, mz, 0.28, 0.1, len + 0.1, 0.04, yaw);
            } else {
                builder.box('dark', mx, DY + 0.16, mz, 0.2, 0.32, len, 0.05, yaw);
            }
        }
    }

    /* ---- side details ---- */
    for (const side of [-1, 1]) {
        // Rubbing strake and tyre fenders.
        builder.box('black', side * 12.2, 4.15, 9, 0.3, 0.34, 130, 0.14);
        for (let z = 68; z > -52; z -= 9.5) {
            builder.add('rubber', new T.TorusGeometry(0.62, 0.24, 8, 18), side * 12.38, 2.35, z, 0, Math.PI / 2, 0);
            builder.bar('black', [side * 12.3, 3.0, z], [side * 12.55, DY - 0.5, z], 0.035);
        }
        // Scupper pipes.
        for (let z = 62; z > -50; z -= 14) builder.cyl('dark', side * 12.55, DY - 0.9, z, 0.13, 0.5, 8);
    }
    // Stern face: recessed hatches, ledge, fenders and ladder.
    builder.box('dark', 0, DY - 0.75, 75.14, 25, 0.22, 0.3, 0.08);
    builder.box('black', 0, DY - 0.2, 75.06, 25.2, 0.34, 0.16, 0.06);
    builder.box('grey', 0, 2.05, 75.08, 18.5, 0.2, 0.22, 0.06);
    for (const side of [-1, 1]) {
        builder.box('black', side * 9.6, 3.15, 75.06, 2.5, 2.3, 0.1, 0.03);
        builder.box('grey', side * 9.6, 4.42, 75.14, 2.9, 0.22, 0.26, 0.05);
        builder.box('grey', side * 9.6, 1.9, 75.14, 2.9, 0.2, 0.26, 0.05);
        for (const e of [-1, 1]) builder.box('grey', side * 9.6 + e * 1.34, 3.15, 75.14, 0.2, 2.5, 0.26, 0.05);
        builder.cyl('steel', side * 9.1, 2.9, 75.2, 0.22, 1.6, 10);
        builder.cyl('steel', side * 10.1, 2.7, 75.2, 0.14, 1.2, 8);
        builder.add('rubber', new T.TorusGeometry(0.66, 0.26, 8, 18), side * 5.2, 2.9, 75.3);
        for (const k of [-0.4, 0.4]) builder.bar('black', [side * 5.2 + k, 3.5, 75.3], [side * 5.2 + k * 1.3, DY - 0.5, 75.1], 0.035);
        builder.cyl('lampRed', side * 12.1, DY + 0.34, 74.7, 0.13, 0.2, 10);
    }
    for (let y = 1.3; y < DY - 0.6; y += 0.42) builder.bar('steel', [-0.35, y, 75.2], [0.35, y, 75.2], 0.03);
    for (const x of [-0.35, 0.35]) builder.bar('steel', [x, 1.0, 75.2], [x, DY - 0.4, 75.2], 0.04);

    /* ---- soft contact shadows ----
     * Little dark decals where things meet the deck, so nothing floats.
     */
    const shades = [];
    function shade(x, z, w, d, strength, y = DY + 0.152) {
        const g = new T.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, y, z);
        const color = new Float32Array(16);
        for (let i = 0; i < 4; i++) color[i * 4 + 3] = strength;
        g.setAttribute('color', new T.BufferAttribute(color, 4));
        shades.push(g);
    }
    // The raised walkways and the bridge house shade the deck beside them.
    for (const side of [-1, 1]) {
        shade(side * (RUNWAY - 0.12), (SHIP.sternZ + SHIP.towerZ) / 2, 0.9, DECK_LEN, 0.5, DY + 0.012);
        shade(side * 12.3, (SHIP.sternZ + SHIP.towerZ) / 2, 1.0, DECK_LEN, 0.45);
    }
    shade(0, SHIP.towerZ - 1.2, 25, 5.2, 0.7, DY + 0.014);

    /* ---- walkway kit ---- */
    const top = DY + 0.14;
    const random = rng(321);
    for (const side of [-1, 1]) {
        const X = (x) => x * side;
        // Guard rail.
        for (let z = 74.4; z > -59; z -= 2.4) builder.bar('steel', [X(12.2), top, z], [X(12.2), top + 1.12, z], 0.045);
        for (const [y, r] of [[1.12, 0.055], [0.62, 0.032], [0.22, 0.025]])
            builder.bar('steel', [X(12.2), top + y, 74.4], [X(12.2), top + y, -59.5], r);

        // The two sides carry different things, in different places.
        const port = side < 0;
        // Red fire lockers.
        for (const z of port ? [49, 3, -31] : [55, 21, -12, -43]) {
            builder.box('red', X(11.15), top + 0.82, z, 0.85, 1.35, 1.8, 0.08);
            builder.box('red', X(10.71), top + 0.82, z - 0.43, 0.05, 1.12, 0.78, 0.02);
            builder.box('red', X(10.71), top + 0.82, z + 0.43, 0.05, 1.12, 0.78, 0.02);
            builder.box('white', X(10.68), top + 1.02, z - 0.43, 0.02, 0.24, 0.4, 0.005);
            builder.box('steel', X(10.68), top + 0.85, z + 0.12, 0.05, 0.22, 0.05, 0.01);
            builder.box('red', X(11.15), top + 1.56, z, 1.0, 0.14, 1.95, 0.05);
            builder.box('dark', X(11.15), top + 0.08, z, 0.7, 0.16, 1.6, 0.03);
            shade(X(11.0), z, 2.1, 3.1, 0.62);
        }
        // Cream deck lockers and benches.
        for (const [z, long] of port ? [[61, 3.4], [-15, 2.0]] : [[68, 2.5], [4, 2.5], [-29, 1.6]]) {
            builder.box('pale', X(11.0), top + 0.36, z, 1.25, 0.66, long, 0.07);
            builder.box('pale', X(11.0), top + 0.74, z, 1.36, 0.14, long + 0.1, 0.06);
            for (const k of [-long / 3, long / 3]) builder.box('dark', X(10.36), top + 0.55, z + k, 0.05, 0.18, 0.12, 0.01);
            shade(X(11.0), z, 2.4, long + 1.2, 0.6);
        }
        // Bollard pairs.
        for (const z of port ? [69, 19, -46] : [72, 47, -20, -52]) {
            for (const k of [-0.42, 0.42]) {
                builder.cyl('black', X(11.45), top + 0.32, z + k, 0.2, 0.62, 12);
                builder.cyl('black', X(11.45), top + 0.66, z + k, 0.28, 0.12, 12);
            }
            builder.box('dark', X(11.45), top + 0.05, z, 0.66, 0.1, 1.5, 0.03);
            shade(X(11.45), z, 1.2, 2.1, 0.5);
        }
        // Drums.
        for (const z0 of port ? [55, -5] : [61, 29, -3, -36]) {
            const n = 2 + Math.floor(random() * 3);
            for (let i = 0; i < n; i++) {
                const x = X(11.0 + (i % 2) * 0.45), z = z0 - i * 0.6;
                const key = random() < 0.2 ? 'red' : 'black';
                builder.cyl(key, x, top + 0.48, z, 0.34, 0.95, 14);
                for (const y of [0.16, 0.5, 0.84]) builder.add('dark', new T.TorusGeometry(0.345, 0.022, 4, 16), x, top + y, z, Math.PI / 2);
                shade(x, z, 1.15, 1.15, 0.45);
            }
        }
        // Cable reels, hose coils and mushroom vents.
        for (const z of port ? [27, -40] : [44]) {
            for (const k of [-0.42, 0.42]) builder.cyl('dark', X(10.9), top + 0.68, z + k, 0.66, 0.1, 20, Math.PI / 2);
            builder.cyl('black', X(10.9), top + 0.68, z, 0.42, 0.78, 16, Math.PI / 2);
            builder.box('dark', X(10.9), top + 0.1, z, 1.2, 0.2, 1.1, 0.03);
            shade(X(10.9), z, 2.1, 1.9, 0.55);
        }
        for (const z of port ? [33] : [-8, 14]) {
            for (let k = 0; k < 3; k++) builder.add('rubber', new T.TorusGeometry(0.5 - k * 0.11, 0.07, 6, 22), X(10.3), top + 0.07 + k * 0.03, z, Math.PI / 2);
            shade(X(10.3), z, 1.5, 1.5, 0.4);
        }
        for (const z of port ? [13, -54] : [64, -23, -56]) {
            builder.cyl('grey', X(9.9), top + 0.32, z, 0.17, 0.62, 12);
            builder.cyl('grey', X(9.9), top + 0.68, z, 0.34, 0.16, 14, 0, 0, 0, 0.14);
            shade(X(9.9), z, 1.0, 1.0, 0.5);
        }
        // Life rings hung on the rail.
        for (const z of port ? [9, -36] : [50, -34]) {
            builder.add('orange', new T.TorusGeometry(0.42, 0.1, 10, 24), X(12.08), top + 0.72, z, 0, Math.PI / 2, 0);
            for (let k = 0; k < 4; k++) {
                const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
                builder.add('white', new T.TorusGeometry(0.42, 0.112, 8, 5, 0.3), X(12.08), top + 0.72, z, a, Math.PI / 2, 0);
            }
        }
        // The starboard side has the deck tractor and a hand cart.
        if (!port) {
            builder.box('yellow', 10.9, top + 0.55, 36, 1.3, 0.55, 2.5, 0.16);
            builder.box('yellow', 10.9, top + 1.0, 36.6, 1.1, 0.45, 0.9, 0.12);
            builder.box('black', 10.9, top + 1.45, 35.6, 0.8, 0.5, 0.12, 0.04);
            for (const k of [-0.62, 0.62]) for (const j of [-0.8, 0.85])
                builder.cyl('rubber', 10.9 + k, top + 0.3, 36 + j, 0.3, 0.24, 14, 0, 0, Math.PI / 2);
            builder.bar('dark', [10.9, top + 0.45, 34.7], [10.9, top + 0.4, 33.6], 0.05);
            shade(10.9, 36, 2.4, 3.8, 0.66);
            builder.box('steel', 10.8, top + 0.55, -2, 0.8, 0.1, 1.5, 0.03);
            builder.box('grey', 10.8, top + 0.85, -2.2, 0.6, 0.5, 0.8, 0.06);
            for (const k of [-0.36, 0.36]) builder.cyl('rubber', 10.8 + k, top + 0.2, -1.5, 0.2, 0.14, 12, 0, 0, Math.PI / 2);
            shade(10.8, -2, 1.5, 2.4, 0.5);
        }
        // Yellow marker posts.
        for (let z = port ? 66.8 : 70; z > -58; z -= 13) {
            builder.cyl('yellow', X(9.5), top + 0.62, z, 0.065, 1.25, 8);
            builder.cyl('black', X(9.5), top + 1.27, z, 0.085, 0.09, 8);
            builder.cyl('black', X(9.5), top + 0.04, z, 0.14, 0.08, 10);
        }
        // Deck edge lamps.
        for (let z = 73; z > -58; z -= 7) {
            builder.cyl('dark', X(8.95), top + 0.04, z, 0.14, 0.08, 10);
            builder.add('lamp', new T.SphereGeometry(0.09, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), X(8.95), top + 0.08, z);
        }
        // Wire sheaves.
        for (const z of SHIP.wires) {
            builder.box('yellow', X(8.82), DY + 0.19, z, 0.46, 0.26, 0.6, 0.07);
            builder.cyl('dark', X(8.66), DY + 0.14, z, 0.15, 0.2, 10);
        }
    }

    /* ---- superstructure ---- */
    const face = SHIP.towerZ - 1.6;
    // Base house and side wings.
    builder.box('grey', 0, DY + 2.1, face - 5.5, 10.4, 4.2, 11, 0.12);
    builder.box('dark', -7.4, DY + 1.7, face - 5, 4.4, 3.4, 9, 0.12);
    builder.box('dark', 7.4, DY + 1.55, face - 5.4, 4.4, 3.1, 9, 0.12);
    for (const [x, y, w] of [[-7.4, 3.45, 4.8], [7.4, 3.14, 4.8]]) builder.box('black', x, DY + y, face - 5.2, w, 0.16, 9.6, 0.05);
    // Bridge deck with its overhang.
    builder.box('black', 0, DY + 4.3, face - 4.9, 11.6, 0.22, 11.2, 0.07);
    builder.box('dark', 0, DY + 5.9, face - 5.2, 9.4, 3.0, 8.6, 0.16);
    builder.box('grey', 0, DY + 7.55, face - 5.0, 10.2, 0.32, 9.6, 0.1);
    // Bridge windows looking aft, and down the sides.
    for (const x of [-2.9, 0, 2.9]) {
        builder.box('black', x, DY + 6.25, face - 0.87, 2.35, 1.5, 0.14, 0.05);
        builder.box('glass', x, DY + 6.27, face - 0.79, 2.02, 1.18, 0.04, 0.02);
        builder.box('black', x, DY + 6.27, face - 0.755, 0.07, 1.18, 0.02, 0.005);
        builder.box('black', x - 0.3, DY + 5.98, face - 0.74, 0.04, 0.55, 0.02, 0.005, 0, 0, 0.7);
    }
    for (const side of [-1, 1])
        for (const k of [1.6, 3.9, 6.2]) {
            builder.box('black', side * 4.73, DY + 6.25, face - k, 0.1, 1.35, 1.9, 0.04);
            builder.box('glass', side * 4.79, DY + 6.26, face - k, 0.04, 1.1, 1.62, 0.01);
        }
    // Doors, portholes, ladder and pipework on the aft face.
    for (const x of [-2.6, 2.2]) {
        builder.box('dark', x, DY + 1.18, face + 0.06, 1.25, 2.25, 0.12, 0.05);
        builder.box('steel', x + 0.4, DY + 1.15, face + 0.15, 0.08, 0.26, 0.06, 0.02);
        builder.box('lamp', x, DY + 2.62, face + 0.14, 0.36, 0.2, 0.16, 0.05);
    }
    for (const x of [-4.3, -0.9, 0.6, 4.2]) {
        builder.add('steel', new T.TorusGeometry(0.27, 0.055, 8, 18), x, DY + 2.85, face + 0.05);
        builder.add('glass', new T.CircleGeometry(0.25, 18), x, DY + 2.85, face + 0.03);
    }
    for (let y = 0.3; y < 4.2; y += 0.36) builder.bar('steel', [3.55, DY + y, face + 0.2], [4.05, DY + y, face + 0.2], 0.026);
    for (const x of [3.55, 4.05]) builder.bar('steel', [x, DY, face + 0.2], [x, DY + 4.9, face + 0.2], 0.036);
    for (const x of [-5.0, -4.75]) builder.bar('dark', [x, DY, face + 0.14], [x, DY + 4.2, face + 0.14], 0.07);
    // Lockers in front of the house.
    builder.box('pale', 6.1, DY + 1.3, face + 0.55, 2.5, 2.6, 1.0, 0.1);
    builder.box('grey', 8.55, DY + 0.95, face + 0.45, 1.7, 1.9, 0.85, 0.08);
    for (let k = -0.8; k <= 0.8; k += 0.2) builder.box('dark', 6.1 + k, DY + 1.9, face + 1.07, 0.07, 0.7, 0.03, 0.01);
    builder.box('grey', -6.6, DY + 0.75, face + 0.5, 2.6, 1.5, 0.9, 0.08);
    builder.box('red', -9.0, DY + 0.7, face + 0.4, 0.9, 1.4, 0.7, 0.06);
    // Bridge wing rails and the roof rail.
    const rail = (x0, z0, x1, z1, y, h = 1.0) => {
        const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.5));
        for (let i = 0; i <= n; i++) {
            const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n;
            builder.bar('steel', [x, y, z], [x, y + h, z], 0.035);
        }
        builder.bar('steel', [x0, y + h, z0], [x1, y + h, z1], 0.042);
        builder.bar('steel', [x0, y + h * 0.55, z0], [x1, y + h * 0.55, z1], 0.026);
    };
    rail(-5.6, face - 0.2, 5.6, face - 0.2, DY + 4.4);
    rail(-5.6, face - 0.2, -5.6, face - 10, DY + 4.4);
    rail(5.6, face - 0.2, 5.6, face - 10, DY + 4.4);
    rail(-4.9, face - 0.35, 4.9, face - 0.35, DY + 7.7, 0.85);
    rail(-4.9, face - 0.35, -4.9, face - 9.5, DY + 7.7, 0.85);
    rail(4.9, face - 0.35, 4.9, face - 9.5, DY + 7.7, 0.85);
    // Funnels.
    for (const [x, r, h] of [[6.0, 0.5, 4.4], [7.5, 0.36, 3.7]]) {
        builder.cyl('grey', x, DY + 3.3 + h / 2, face - 6.5, r, h, 18);
        builder.cyl('black', x, DY + 3.3 + h + 0.35, face - 6.5, r * 1.06, 0.7, 18);
        builder.add('dark', new T.TorusGeometry(r * 1.02, 0.06, 6, 20), x, DY + 3.3 + h * 0.7, face - 6.5, Math.PI / 2);
    }
    // Lattice mast.
    const mz = face - 4.2, base = DY + 7.7, height = 9.2;
    const leg = (i, t) => {
        const w = 0.95 * (1 - t) + 0.3 * t;
        return [(i === 0 || i === 3 ? -1 : 1) * w, base + height * t, mz + (i < 2 ? -1 : 1) * w];
    };
    for (let i = 0; i < 4; i++) builder.bar('dark', leg(i, 0), leg(i, 1), 0.085);
    for (let k = 0; k < 7; k++) {
        const t0 = k / 7, t1 = (k + 1) / 7;
        for (let i = 0; i < 4; i++) {
            builder.bar('dark', leg(i, t1), leg((i + 1) % 4, t1), 0.045, 5);
            builder.bar('dark', leg(i, t0), leg((i + 1) % 4, t1), 0.035, 4);
        }
    }
    for (const [t, w] of [[0.56, 2.9], [0.82, 2.1], [1.0, 1.2]]) {
        const y = base + height * t;
        builder.bar('dark', [-w, y, mz], [w, y, mz], 0.075);
        for (const x of [-w, -w * 0.55, w * 0.55, w]) {
            builder.bar('dark', [x, y, mz], [x, y + 0.55, mz], 0.03, 5);
            builder.box('black', x, y + 0.62, mz, 0.16, 0.2, 0.16, 0.04);
        }
    }
    builder.bar('dark', [0, base + height, mz], [0, base + height + 2.4, mz], 0.05);
    builder.box('lamp', 0, base + height + 2.45, mz, 0.18, 0.18, 0.18, 0.05);
    builder.box('lampRed', -2.95, base + height * 0.56, mz, 0.2, 0.22, 0.2, 0.05);
    builder.box('lampGreen', 2.95, base + height * 0.56, mz, 0.2, 0.22, 0.2, 0.05);
    // Radome on a post, and searchlights.
    builder.cyl('grey', 3.7, DY + 8.9, face - 2.4, 0.1, 2.5, 10);
    builder.add('white', new T.SphereGeometry(0.55, 20, 14), 3.7, DY + 10.5, face - 2.4);
    builder.cyl('dark', 3.7, DY + 10.05, face - 2.4, 0.34, 0.16, 14);
    for (const x of [-3.8, -2.5]) {
        builder.cyl('steel', x, DY + 8.0, face - 1.3, 0.06, 0.5, 8);
        builder.cyl('dark', x, DY + 8.32, face - 1.3, 0.24, 0.4, 14, Math.PI / 2);
        builder.add('lamp', new T.CircleGeometry(0.2, 16), x, DY + 8.32, face - 1.08);
    }
    // Whip aerials.
    for (const [x, z, h] of [[-4.4, face - 8, 4.5], [4.4, face - 8.5, 3.6], [-1.8, face - 9, 2.6]])
        builder.bar('black', [x, DY + 7.7, z], [x + x * 0.03, DY + 7.7 + h, z - 0.3], 0.028, 4);

    // Shade gathering at the foot of the house and under the bridge overhang.
    // [x, width, z, bottom, top, dark at the top?, strength]
    const walls = [
        [0, 10.4, face, DY + 2.3, DY + 4.2, true, 0.55],
        [0, 10.4, face, DY, DY + 1.3, false, 0.45],
        [-7.4, 4.4, face - 0.5, DY, DY + 1.2, false, 0.55],
        [7.4, 4.4, face - 0.9, DY, DY + 1.2, false, 0.55],
        [-7.4, 4.4, face - 0.5, DY + 2.3, DY + 3.37, true, 0.55],
        [7.4, 4.4, face - 0.9, DY + 2.1, DY + 3.06, true, 0.55]
    ];
    const wallShades = walls.map(([x, w, z, low, high, above, strength]) => {
        const g = new T.PlaneGeometry(w, high - low).translate(x, (low + high) / 2, z + 0.025);
        const color = new Float32Array(16);
        // Plane corners run top pair first.
        for (let i = 0; i < 4; i++) color[i * 4 + 3] = (i < 2) === above ? strength : 0;
        g.setAttribute('color', new T.BufferAttribute(color, 4));
        return g;
    });

    /* ---- forecastle ---- */
    builder.cyl('dark', -2.2, DY + 0.55, -79, 0.45, 2.2, 14, 0, 0, Math.PI / 2);
    builder.box('grey', 1.8, DY + 0.5, -79, 2.4, 1.0, 1.6, 0.14);
    for (const x of [-4.5, 4.5]) for (const z of [-75.5, -77]) builder.cyl('black', x, DY + 0.35, z, 0.22, 0.7, 10);
    builder.bar('grey', [0, DY, -84], [0, DY + 6, -84.6], 0.14, 8);
    builder.bar('grey', [-1.4, DY + 4.4, -84.4], [1.4, DY + 4.4, -84.4], 0.06);
    builder.box('lamp', 0, DY + 6.1, -84.6, 0.22, 0.22, 0.22, 0.05);

    builder.build(materials, root);

    const soft = canvas(64, 64);
    {
        const g = soft.getContext('2d');
        const img = g.createImageData(64, 64);
        for (let y = 0; y < 64; y++)
            for (let x = 0; x < 64; x++) {
                const dx = Math.max(0, Math.abs(x - 31.5) - 10) / 21.5, dy = Math.max(0, Math.abs(y - 31.5) - 10) / 21.5;
                const a = Math.max(0, 1 - Math.hypot(dx, dy));
                img.data.set([255, 255, 255, Math.round(255 * a * a * (3 - 2 * a))], (y * 64 + x) * 4);
            }
        g.putImageData(img, 0, 0);
    }
    const shadeMaterial = (map) => new T.MeshBasicMaterial({
        color: 0x000000, map, vertexColors: true, transparent: true, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    });
    for (const [parts, map] of [[shades, canvasTexture(soft, { repeat: false })], [wallShades, null]]) {
        const mesh = new T.Mesh(mergeGeometries(parts), shadeMaterial(map));
        mesh.renderOrder = 1;
        root.add(mesh);
    }

    /* ---- the landing light ----
     * On the port walkway, facing aft: an amber ball that rides up and down a
     * short mast beside two green datum bars, exactly like the ball on screen.
     */
    const LIGHT = { x: -10.9, z: 40, datum: DY + 2.05, travel: 1.15 };
    const stand = new Builder(2);
    stand.box('dark', LIGHT.x, DY + 0.24, LIGHT.z, 1.2, 0.2, 0.9, 0.05);
    stand.cyl('dark', LIGHT.x, DY + 0.6, LIGHT.z, 0.14, 0.6, 10);
    stand.box('black', LIGHT.x, LIGHT.datum, LIGHT.z - 0.14, 0.7, 2.85, 0.2, 0.05);
    stand.box('black', LIGHT.x, LIGHT.datum, LIGHT.z - 0.1, 2.6, 0.26, 0.12, 0.03);
    stand.box('yellow', LIGHT.x, LIGHT.datum + 1.5, LIGHT.z - 0.14, 0.8, 0.14, 0.26, 0.04);
    stand.build(materials, root);
    shade(LIGHT.x, LIGHT.z, 2.6, 2.2, 0.6);
    const green = new T.MeshBasicMaterial({ color: new T.Color(0.25, 2.6, 0.9), fog: false });
    for (const k of [-1.14, -0.9, -0.66, 0.66, 0.9, 1.14]) {
        const lamp = new T.Mesh(new T.SphereGeometry(0.095, 10, 8), green);
        lamp.position.set(LIGHT.x + k, LIGHT.datum, LIGHT.z + 0.02);
        root.add(lamp);
    }
    const amber = new T.Color(3.4, 1.7, 0.2), red = new T.Color(3.4, 0.3, 0.1);
    const ballMaterial = new T.MeshBasicMaterial({ color: amber.clone(), fog: false });
    const ball = new T.Mesh(new T.SphereGeometry(0.23, 16, 12), ballMaterial);
    ball.position.set(LIGHT.x, LIGHT.datum, LIGHT.z + 0.06);
    root.add(ball);
    const halo = canvas(64, 64);
    {
        const g = halo.getContext('2d');
        const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        fade.addColorStop(0, 'rgba(255,255,255,1)');
        fade.addColorStop(0.25, 'rgba(255,255,255,0.45)');
        fade.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = fade;
        g.fillRect(0, 0, 64, 64);
    }
    const glow = new T.Sprite(new T.SpriteMaterial({
        map: canvasTexture(halo, { repeat: false }), color: amber.clone().multiplyScalar(0.4),
        blending: T.AdditiveBlending, transparent: true, depthWrite: false, fog: false
    }));
    glow.position.copy(ball.position);
    root.add(glow);
    const away = new T.Vector3();

    /* ---- turning radar ---- */
    const radar = new T.Group();
    radar.position.set(-2.4, DY + 9.0, face - 2.6);
    const rb = new Builder(2);
    rb.box('white', 0, 0.22, 0, 2.6, 0.24, 0.3, 0.09);
    rb.cyl('dark', 0, -0.05, 0, 0.16, 0.34, 10);
    rb.build(materials, radar);
    root.add(radar);
    const post = new Builder(2);
    post.cyl('grey', -2.4, DY + 8.3, face - 2.6, 0.12, 1.3, 10);
    post.build(materials, root);

    /* ---- name on the stern ---- */
    const nameCanvas = canvas(1024, 128);
    const nc = nameCanvas.getContext('2d');
    nc.font = '800 82px system-ui, sans-serif';
    nc.textAlign = 'center';
    nc.textBaseline = 'middle';
    nc.fillStyle = 'rgba(226,226,216,0.92)';
    nc.fillText('L I T T L E   P U F F I N', 512, 68);
    const nameRandom = rng(17);
    nc.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 2600; i++) {
        nc.fillStyle = `rgba(0,0,0,${nameRandom()})`;
        nc.fillRect(nameRandom() * 1024, nameRandom() * 128, 2 + nameRandom() * 5, 2 + nameRandom() * 3);
    }
    const name = new T.Mesh(new T.PlaneGeometry(9.6, 1.2), new T.MeshStandardMaterial({
        map: canvasTexture(nameCanvas, { repeat: false }), transparent: true, roughness: 0.6, depthWrite: false
    }));
    name.position.set(0, 4.55, 75.16);
    root.add(name);

    /* ---- arrestor wires ---- */
    // Old greased steel: dark and dull.
    const wireMaterial = new T.MeshStandardMaterial({ color: 0x2b2d2f, roughness: 0.62, metalness: 0.55 });
    const wireGeometry = new T.CylinderGeometry(0.028, 0.028, 1, 6, 1, true);
    const up = new T.Vector3(0, 1, 0), span = new T.Vector3();
    const stretch = (mesh, from, to) => {
        span.subVectors(to, from);
        const length = span.length();
        mesh.position.copy(from).addScaledVector(span, 0.5);
        mesh.scale.set(1, length, 1);
        mesh.quaternion.setFromUnitVectors(up, span.divideScalar(length));
    };
    const wires = SHIP.wires.map((z) => {
        const lengths = [0, 1, 2, 3].map(() => {
            const m = new T.Mesh(wireGeometry, wireMaterial);
            m.castShadow = true;
            root.add(m);
            return m;
        });
        return { z, lengths, pull: 0 };
    });
    // Each wire: two posts, the point the hook has it (or its middle), and a
    // little sag on either side.
    const points = [0, 1, 2, 3, 4].map(() => new T.Vector3());
    function setWire(w, x, z) {
        points[0].set(-8.66, DY + 0.1, w.z);
        points[4].set(8.66, DY + 0.1, w.z);
        points[2].set(x, DY + 0.05, z);
        for (const [mid, end] of [[1, 0], [3, 4]]) points[mid].lerpVectors(points[end], points[2], 0.5).setY(DY + 0.045);
        w.lengths.forEach((m, i) => stretch(m, points[i], points[i + 1]));
    }
    for (const w of wires) setWire(w, 0, w.z);

    let windowsLit = 0;
    return {
        root,
        setNight(night) {
            windowsLit = night;
            materials.glass.emissiveIntensity = night * 1.6;
            materials.lamp.emissiveIntensity = night ? 6 : 0.05;
            materials.lampRed.emissiveIntensity = night ? 5 : 0.15;
            materials.lampGreen.emissiveIntensity = night ? 5 : 0.15;
            deckMaterial.emissive.setRGB(night * 0.035, night * 0.04, night * 0.05);
        },
        get night() { return windowsLit; },
        // at: -1 to 1, the same place the ball has on screen. from: the viewer.
        setBall(at, low, from) {
            ball.position.y = LIGHT.datum + at * LIGHT.travel;
            ballMaterial.color.copy(low ? red : amber);
            glow.material.color.copy(ballMaterial.color).multiplyScalar(0.4);
            glow.position.copy(ball.position);
            // Big enough to read as a light from a long way out.
            const distance = away.copy(ball.position).add(root.position).distanceTo(from);
            glow.scale.setScalar(Math.max(1.1, distance * 0.007));
        },
        // Rain-soaked steel: darker, and it mirrors the sky.
        setWet(wet) {
            deckMaterial.roughness = wet ? 0.62 : 1;
            deckMaterial.color.setScalar(wet ? 0.7 : 1);
            walkMaterial.roughness = wet ? 0.5 : 0.72;
            walkMaterial.color.setScalar(wet ? 0.72 : 1);
        },
        // wire: 1-4 while the hook holds it; hook: {x, z} in ship coordinates.
        update(time, pose, wire, hook) {
            root.position.y = pose.heave;
            root.rotation.set(pose.pitch, 0, pose.roll);
            radar.rotation.y = time * 2.4;
            wires.forEach((w, i) => {
                if (wire === i + 1 && hook) {
                    setWire(w, hook.x, Math.min(w.z, hook.z));
                    w.pull = 1;
                } else if (w.pull) {
                    setWire(w, 0, w.z);
                    w.pull = 0;
                }
            });
        }
    };
}
