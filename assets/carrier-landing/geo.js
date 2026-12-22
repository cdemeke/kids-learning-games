// Geometry helpers: lofted skins and a builder that merges many small parts
// into one mesh per material.
import * as T from '../karts/vendor/three.module.min.js';
import { mergeGeometries } from '../karts/vendor/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from '../karts/vendor/RoundedBoxGeometry.js';

// Join rows of points into a skin. rows[i][j] = [x, y, z]; all rows are the
// same length. uvAt(i, j, point) gives texture coordinates.
export function skin(rows, uvAt, { closed = false, flip = false } = {}) {
    const n = rows.length, m = rows[0].length;
    const position = [], uv = [], index = [];
    const cols = closed ? m + 1 : m;
    for (let i = 0; i < n; i++)
        for (let j = 0; j < cols; j++) {
            const p = rows[i][j % m];
            position.push(p[0], p[1], p[2]);
            uv.push(...uvAt(i, j, p));
        }
    for (let i = 0; i < n - 1; i++)
        for (let j = 0; j < cols - 1; j++) {
            const a = i * cols + j, b = a + cols, c = b + 1, d = a + 1;
            if (flip) index.push(a, d, b, b, d, c);
            else index.push(a, b, d, b, c, d);
        }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    if (closed) {
        // Stitch the normals along the seam so it does not show.
        const nm = g.attributes.normal;
        for (let i = 0; i < n; i++) {
            const a = i * cols, b = a + m;
            const x = nm.getX(a) + nm.getX(b), y = nm.getY(a) + nm.getY(b), z = nm.getZ(a) + nm.getZ(b);
            const l = Math.hypot(x, y, z) || 1;
            nm.setXYZ(a, x / l, y / l, z / l);
            nm.setXYZ(b, x / l, y / l, z / l);
        }
    }
    return g;
}

// A flat fan closing a ring of points.
export function cap(ring, flip = false) {
    const c = ring.reduce((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]).map((v) => v / ring.length);
    const position = [], uv = [];
    for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        for (const p of flip ? [c, b, a] : [c, a, b]) {
            position.push(...p);
            uv.push(p[0] * 0.2, p[1] * 0.2);
        }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
}

// Project texture coordinates from whichever axis each face looks along, so
// grime has the same size on every part.
export function boxUV(geometry, scale = 4) {
    const p = geometry.attributes.position, n = geometry.attributes.normal, uv = geometry.attributes.uv;
    for (let i = 0; i < p.count; i++) {
        const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
        if (ay >= ax && ay >= az) uv.setXY(i, p.getX(i) / scale, p.getZ(i) / scale);
        else if (ax >= az) uv.setXY(i, p.getZ(i) / scale, p.getY(i) / scale);
        else uv.setXY(i, p.getX(i) / scale, p.getY(i) / scale);
    }
    return geometry;
}

const UP = new T.Vector3(0, 1, 0);
const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), ONE = new T.Vector3(1, 1, 1);

export class Builder {
    constructor(uvScale = 4) {
        this.parts = new Map();
        this.uvScale = uvScale;
    }

    add(key, geometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, keepUV = false) {
        const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
        M.compose(new T.Vector3(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), ONE);
        g.applyMatrix4(M);
        if (!keepUV) boxUV(g, this.uvScale);
        if (!this.parts.has(key)) this.parts.set(key, []);
        this.parts.get(key).push(g);
        return this;
    }

    // A box with softened edges so it catches the light.
    box(key, x, y, z, w, h, d, r = 0.06, ry = 0, rx = 0, rz = 0) {
        const radius = Math.min(r, w / 2.2, h / 2.2, d / 2.2);
        const g = radius > 0 ? new RoundedBoxGeometry(w, h, d, 2, radius) : new T.BoxGeometry(w, h, d);
        return this.add(key, g, x, y, z, rx, ry, rz);
    }

    cyl(key, x, y, z, radius, height, segments = 12, rx = 0, ry = 0, rz = 0, top = radius) {
        return this.add(key, new T.CylinderGeometry(top, radius, height, segments), x, y, z, rx, ry, rz);
    }

    // A round bar from a to b.
    bar(key, a, b, radius, segments = 6) {
        const start = new T.Vector3(...a), end = new T.Vector3(...b);
        const dir = end.clone().sub(start);
        const length = dir.length();
        const g = new T.CylinderGeometry(radius, radius, length, segments, 1, segments < 7).toNonIndexed();
        Q.setFromUnitVectors(UP, dir.normalize());
        M.compose(start.add(end).multiplyScalar(0.5), Q, ONE);
        g.applyMatrix4(M);
        boxUV(g, this.uvScale);
        if (!this.parts.has(key)) this.parts.set(key, []);
        this.parts.get(key).push(g);
        return this;
    }

    build(materials, parent, { cast = true, receive = true } = {}) {
        const meshes = {};
        for (const [key, list] of this.parts) {
            const merged = mergeGeometries(list, false);
            list.forEach((g) => g.dispose());
            const mesh = new T.Mesh(merged, materials[key]);
            mesh.castShadow = cast;
            mesh.receiveShadow = receive;
            parent.add(mesh);
            meshes[key] = mesh;
        }
        this.parts.clear();
        return meshes;
    }
}
