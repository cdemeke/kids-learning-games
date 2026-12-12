import * as T from './vendor/three.module.min.js';
import { surface } from './road.js';
import { batch, mesh, group, hoop, tau } from './graphics.js';

// Circular buffers of world-space quads. Age in the shader so old skid
// marks, turbo ribbons and zap wakes can all fade in two draw calls.
function ribbons(scene, count, additive, time) {
    const geo = new T.BufferGeometry();
    const attr = (name, size) => {
        const a = new T.BufferAttribute(new Float32Array(count * 4 * size), size).setUsage(T.DynamicDrawUsage);
        geo.setAttribute(name, a);
        return a;
    };
    const pos = attr('position', 3),
        col = attr('tint', 3),
        age = attr('birth', 2);
    const idx = [];
    for (let j = 0; j < count * 4; j += 4) idx.push(j, j + 1, j + 2, j + 2, j + 1, j + 3);
    geo.setIndex(idx);
    const mat = new T.ShaderMaterial({
        uniforms: { time },
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        blending: additive ? T.AdditiveBlending : T.NormalBlending,
        vertexShader: `attribute vec2 birth; attribute vec3 tint; uniform float time; varying vec4 rgba;
            void main(){
                rgba=vec4(tint,.74*max(0.,1.-(time-birth.x)*birth.y));
                gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
            }`,
        fragmentShader: 'varying vec4 rgba;void main(){gl_FragColor=rgba;}',
    });
    const obj = mesh(scene, geo, mat);
    obj.frustumCulled = false;
    let offset = 0;
    return function (prev, next, color, life) {
        if (prev) {
            const i = offset * 4;
            for (const [j, p] of [prev, next].entries()) {
                pos.setXYZ(i + j * 2, p.x - p.dx, p.y, p.z - p.dz);
                pos.setXYZ(i + j * 2 + 1, p.x + p.dx, p.y, p.z + p.dz);
                for (let k = 0; k < 2; k++) {
                    age.setXY(i + j * 2 + k, time.value, 1 / life);
                    col.setXYZ(i + j * 2 + k, color.r, color.g, color.b);
                }
            }
            offset = (offset + 1) % count;
            pos.needsUpdate = col.needsUpdate = age.needsUpdate = true;
        }
        return next;
    };
}

export function makeEffects(race) {
    const time = { value: 0 };
    const marks = ribbons(race.scene, 1600, false, time),
        jets = ribbons(race.scene, 360, true, time);
    const black = new T.Color(0x080b20),
        fire = new T.Color(0xff5408).multiplyScalar(3),
        electric = new T.Color(0x35dfff).multiplyScalar(4);
    const impacts = [];
    for (let j = 0; j < 4; j++) {
        const g = group(race.scene),
            m = new T.ShaderMaterial({
                uniforms: { tint: { value: electric }, fade: { value: 1 } },
                depthWrite: false,
                blending: T.AdditiveBlending,
                // Fade arcs near each chase camera independently. A hit behind
                // one driver can still be fully visible to the other.
                vertexShader: `varying float visibility;
                    void main(){
                        vec4 p=modelViewMatrix*vec4(position,1.);
                        visibility=smoothstep(3.,7.,-p.z);
                        gl_Position=projectionMatrix*p;
                    }`,
                fragmentShader: `uniform vec3 tint; uniform float fade; varying float visibility;
                    void main(){gl_FragColor=vec4(tint,fade*visibility);}`,
            });
        hoop(g, m, 0, 0, 0, 1, 0.022).rotation.x = Math.PI / 2;
        for (let i = 0; i < 9; i++) {
            const a = (i * tau) / 9;
            const path = Array.from(
                { length: 7 },
                (_, k) => new T.Vector3(Math.sin(a) * k * 0.17, (k % 2) * 0.18 + k * 0.12, Math.cos(a) * k * 0.17),
            );
            mesh(g, new T.TubeGeometry(new T.CatmullRomCurve3(path), 12, 0.016, 3), m);
        }
        // The arcs and ring share an additive material, so they can draw together.
        batch(g);
        m.transparent = true;
        g.visible = false;
        impacts.push({ g, m, age: 1 });
    }
    const paper = new T.InstancedMesh(new T.BoxGeometry(0.15, 0.035, 0.29), new T.MeshBasicMaterial(), 320);
    paper.frustumCulled = false;
    paper.count = 0;
    race.scene.add(paper);
    const bits = [],
        dummy = new T.Object3D();
    race.anim.push((dt) => {
        time.value = race.clock;
        for (const { g, m, age } of impacts) {
            g.visible = age < 0.48;
            if (g.visible) {
                g.scale.setScalar(0.18 + age * 13);
                m.uniforms.fade.value = 1 - age / 0.48;
            }
        }
        for (const hit of impacts) hit.age += dt;
        let i = 0;
        for (const b of bits) {
            b.life -= dt;
            if (b.life < 0) continue;
            b.v.y -= 14 * dt;
            b.p.addScaledVector(b.v, dt);
            dummy.position.copy(b.p);
            dummy.rotation.set(i + race.clock * 6, i * 4 + race.clock * 9, i + race.clock * 3);
            dummy.updateMatrix();
            paper.setMatrixAt(i, dummy.matrix);
            paper.setColorAt(i++, b.col);
        }
        paper.count = i;
        if (i) paper.instanceMatrix.needsUpdate = paper.instanceColor.needsUpdate = true;
    });
    return {
        celebrate(r) {
            for (let i = 0; i < 160; i++) {
                const d = 5 + Math.random() * 72;
                const s = race.track.samples[(r.idx + Math.round(d)) % race.track.N];
                const off = (Math.random() - 0.5) * 17;
                bits.push({
                    p: new T.Vector3(s.x + s.nx * off, s.y + 4 + Math.random() * 5, s.z + s.nz * off),
                    v: new T.Vector3(Math.random() * 5 - 2.5, Math.random() * 9 + 3, Math.random() * 5 - 2.5),
                    col: new T.Color().setHSL(Math.random(), 1, 0.59).multiplyScalar(2),
                    life: 3,
                });
            }
        },
        hit(p) {
            const hit = impacts.shift();
            impacts.push(hit);
            hit.g.position.copy(p.mesh.position);
            hit.age = 0;
        },
        zap(p) {
            p.trail = jets(
                p.trail,
                { x: p.x, y: p.mesh.position.y, z: p.z, dx: Math.cos(p.dir) * 0.18, dz: -Math.sin(p.dir) * 0.18 },
                electric,
                0.26,
            );
        },
        kart(r) {
            const a = r.yaw + r.visDrift,
                c = Math.cos(a),
                s = Math.sin(a);
            const point = (offset, d, w, h) => {
                const x = r.x + offset * c - d * s,
                    z = r.z - offset * s - d * c;
                return { x, z, y: surface(race.track.samples[r.idx], x, z) + h, dx: c * w, dz: -s * w };
            };
            for (const side of [-1, 1]) {
                const mark = 'mark' + side,
                    jet = 'jet' + side;
                r[mark] =
                    r.drifting && !r.hop && !r.offroad
                        ? marks(r[mark], point(side * 1.09, 1.22, 0.184, 0.079), black, 5)
                        : null;
                r[jet] =
                    r.boostTime > 0 ? jets(r[jet], point(side * 0.567, 2.75, 0.074, 1 + r.hop), fire, 0.125) : null;
            }
        },
    };
}
