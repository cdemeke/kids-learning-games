// Procedural textures: everything the game draws is made here or in canvas code.
import * as T from '../karts/vendor/three.module.min.js';

export function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

export function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
}

// Gradient noise that repeats every (px, py) lattice cells.
const PERM = (() => {
    const r = rng(9137);
    const p = new Uint8Array(512);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [p[i], p[j]] = [p[j], p[i]];
    }
    for (let i = 0; i < 256; i++) p[256 + i] = p[i];
    return p;
})();
const GRADS = Array.from({ length: 16 }, (_, i) => [Math.cos((i / 16) * Math.PI * 2), Math.sin((i / 16) * Math.PI * 2)]);

export function perlin(x, y, px = 256, py = 256) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px;
    const y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
    const dot = (ix, iy, dx, dy) => {
        const g = GRADS[PERM[PERM[ix & 255] + (iy & 255)] & 15];
        return g[0] * dx + g[1] * dy;
    };
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const a = dot(x0, y0, xf, yf), b = dot(x1, y0, xf - 1, yf);
    const c = dot(x0, y1, xf, yf - 1), d = dot(x1, y1, xf - 1, yf - 1);
    return (a + (b - a) * u + (c - a + (a - b + d - c) * u) * v) * 1.41;
}

// Tileable fractal noise over u, v in 0..1, roughly -1..1.
export function fbm(u, v, cellsX, cellsY, octaves, gain = 0.5) {
    let sum = 0, amp = 1, norm = 0;
    for (let o = 0; o < octaves; o++) {
        const sx = cellsX << o, sy = cellsY << o;
        sum += amp * perlin(u * sx + o * 17.3, v * sy + o * 9.7, sx, sy);
        norm += amp;
        amp *= gain;
    }
    return sum / norm;
}

// A grid of noise values, computed once and sampled by everything that wants grime.
export function noiseField(w, h, cellsX, cellsY, octaves, gain = 0.5) {
    const data = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) data[y * w + x] = fbm(x / w, y / h, cellsX, cellsY, octaves, gain);
    return { data, w, h, at: (x, y) => data[(((y % h) + h) % h) * w + (((x % w) + w) % w)] };
}

function dataTexture(data, w, h, { repeat = true, anisotropy = 8, srgb = false } = {}) {
    const t = new T.DataTexture(data, w, h, T.RGBAFormat);
    t.wrapS = t.wrapT = repeat ? T.RepeatWrapping : T.ClampToEdgeWrapping;
    t.magFilter = T.LinearFilter;
    t.minFilter = T.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = anisotropy;
    if (srgb) t.colorSpace = T.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
}

export function canvasTexture(c, { srgb = true, repeat = true, anisotropy = 16 } = {}) {
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = repeat ? T.RepeatWrapping : T.ClampToEdgeWrapping;
    t.anisotropy = anisotropy;
    if (srgb) t.colorSpace = T.SRGBColorSpace;
    return t;
}

// Tangent-space normal map from a height array (tiling).
function normalData(height, w, h, strength) {
    const out = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
        const up = ((y + 1) % h) * w, down = ((y - 1 + h) % h) * w, row = y * w;
        for (let x = 0; x < w; x++) {
            const dx = (height[row + ((x + 1) % w)] - height[row + ((x - 1 + w) % w)]) * strength;
            const dy = (height[up + x] - height[down + x]) * strength;
            const len = Math.hypot(dx, dy, 1);
            const i = (row + x) * 4;
            out[i] = 127.5 - (dx / len) * 127.5;
            out[i + 1] = 127.5 - (dy / len) * 127.5;
            out[i + 2] = 127.5 + (1 / len) * 127.5;
            out[i + 3] = 255;
        }
    }
    return out;
}

// Normal map from the brightness of a canvas. Canvas rows run top-down while
// texture v runs bottom-up, so flip rows to keep bumps the right way out.
export function normalFromCanvas(source, strength) {
    const w = source.width, h = source.height;
    const pixels = source.getContext('2d').getImageData(0, 0, w, h).data;
    const height = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) height[y * w + x] = pixels[((h - 1 - y) * w + x) * 4] / 255;
    const data = normalData(height, w, h, strength);
    return dataTexture(data, w, h, { anisotropy: 16 });
}

// Wind ripples for the sea: a tiling normal map with short, peaked wavelets.
export function waterNormalTexture(size = 512) {
    const height = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
            const u = x / size;
            const wx = fbm(u + 0.31, v + 0.77, 4, 4, 3) * 0.06;
            const wy = fbm(u + 0.63, v + 0.19, 4, 4, 3) * 0.06;
            let sum = 0, amp = 1;
            for (let o = 0; o < 5; o++) {
                const cx = 5 << o, cy = 7 << o;
                const n = perlin((u + wx) * cx + o * 5.1, (v + wy) * cy + o * 3.3, cx, cy);
                // Sharpen the crests a little.
                sum += amp * (1 - Math.sqrt(n * n + 0.015)) ;
                amp *= 0.52;
            }
            height[y * size + x] = sum;
        }
    }
    // Normalise to a known slope so the shader's strength means something.
    let slope = 0;
    for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
            const d = height[y * size + ((x + 1) % size)] - height[y * size + x];
            slope += d * d;
        }
    const rms = Math.sqrt(slope / (size * size));
    return dataTexture(normalData(height, size, size, 0.13 / rms), size, size);
}

// R: broad patches, G: bubbly foam lace, B: fine speckle, A: medium noise.
export function foamTexture(size = 512) {
    const r = rng(4417);
    const cells = 26;
    const points = Array.from({ length: cells * cells }, (_, i) => [
        (i % cells) + r(), Math.floor(i / cells) + r()
    ]);
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
            const u = x / size;
            const wu = u + fbm(u, v, 8, 8, 3) * 0.035;
            const wv = v + fbm(u + 0.5, v + 0.5, 8, 8, 3) * 0.035;
            const gx = wu * cells, gy = wv * cells;
            const cx = Math.floor(gx), cy = Math.floor(gy);
            let d1 = 9, d2 = 9;
            for (let j = -1; j <= 1; j++)
                for (let i = -1; i <= 1; i++) {
                    const ix = cx + i, iy = cy + j;
                    const mx = ((ix % cells) + cells) % cells, my = ((iy % cells) + cells) % cells;
                    const p = points[my * cells + mx];
                    const d = Math.hypot(p[0] + (ix - mx) - gx, p[1] + (iy - my) - gy);
                    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
                }
            const lace = Math.max(0, 1 - (d2 - d1) * 2.4);
            const k = (y * size + x) * 4;
            const byte = (n) => Math.max(0, Math.min(255, n * 255));
            data[k] = byte(0.5 + fbm(u, v, 3, 3, 5) * 0.95);
            data[k + 1] = byte(lace * (0.65 + fbm(u, v, 12, 12, 3) * 0.8));
            data[k + 2] = byte(0.5 + fbm(u, v, 48, 48, 3) * 0.9);
            data[k + 3] = byte(0.5 + fbm(u + 0.21, v + 0.4, 9, 9, 4) * 0.95);
        }
    }
    return dataTexture(data, size, size);
}

// A soft, lumpy round puff for smoke, spray and mist.
export function puffTexture(size = 128) {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
            const u = x / (size - 1), v = y / (size - 1);
            const d = Math.hypot(u - 0.5, v - 0.5) * 2;
            const n = 0.62 + fbm(u, v, 5, 5, 4) * 0.75;
            const a = Math.max(0, 1 - d * d) * Math.max(0, Math.min(1, n * 1.25));
            const k = (y * size + x) * 4;
            data[k] = data[k + 1] = data[k + 2] = 255;
            data[k + 3] = Math.round(a * 255);
        }
    return dataTexture(data, size, size, { repeat: false });
}

// A ragged upright sheet of thrown water: thick at the foot, torn into fingers
// at the top. Red carries the brightness, alpha the shape.
export function sheetTexture(w = 128, h = 256) {
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const u = x / (w - 1), v = y / (h - 1);
            // Bent about, so the fingers are not straight like icicles.
            const bend = fbm(u + 0.71, v + 0.53, 3, 4, 3) * 0.2;
            const streak = fbm(u + bend, v, 6, 4, 5, 0.66), clump = fbm(u + 0.37, v + bend + 0.11, 8, 17, 4, 0.66);
            const edge = Math.abs(u - 0.5) * 2 / (0.92 - v * 0.5);
            const body = 0.66 + streak * 1.1 + clump * 1.5 - edge * edge * 0.9 - v * v * 0.75;
            const fade = Math.min(1, v * 7) * Math.min(1, (1 - v) * 6) * Math.min(1, (1 - Math.abs(u - 0.5) * 2) * 5);
            const a = Math.max(0, Math.min(1, body * 2.2 - 0.25)) * fade;
            const k = (y * w + x) * 4;
            data[k] = data[k + 1] = data[k + 2] = Math.max(0, Math.min(255, Math.round(170 + clump * 190 + streak * 90)));
            data[k + 3] = Math.round(a * 255);
        }
    return dataTexture(data, w, h, { repeat: false });
}
