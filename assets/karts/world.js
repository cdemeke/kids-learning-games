import * as T from './vendor/three.module.min.js';
import { pi, tau, mesh, group, lit, light, box, ball, hoop, rod, batch } from './graphics.js';
import { align } from './road.js';

export function landmarks(R, random, tex, check, instanced) {
    const track = R.track,
        { def, samples, heading, N, wallLat: L, hw, group: world } = track;
    const kind = def.id,
        neon = kind === 'neon',
        lava = kind === 'lava',
        ice = kind === 'snow';
    const steel = lit(0x1b2546),
        white = lit(0xfafaff),
        yellow = lit(0xffba18),
        red = lit(0xf43938),
        wood = lit(0xaa6032);
    const glow = light(lava ? 0xff5412 : 0x19dfff, 4.5),
        pink = light(0xff178a, 4);
    const staticParts = group(world);
    function locate(i, lat = 0) {
        i = (i + N) % N;
        const s = samples[i],
            g = group(world, s.x + s.nx * lat, s.y + s.bank * lat, s.z + s.nz * lat);
        align(g, s, heading[i], lat);
        return g;
    }
    // Bake the local road frame into static props before combining by material.
    function bake(g) {
        g.updateMatrix();
        for (const o of [...g.children])
            if (o.isMesh && !o.userData.moving) {
                o.applyMatrix4(g.matrix);
                staticParts.add(o);
            }
        if (!g.children.length) world.remove(g);
    }
    const gantry = locate(0),
        lights = [];
    box(gantry, steel, 0, 6.75, 0, 10, 1.56, 1.38, 0.19);
    for (let j = -1; j <= 1; j++) {
        const m = light(0x381428);
        hoop(gantry, white, j * 2.24, 6.72, -0.73, 0.608, 0.063);
        ball(gantry, m, j * 2.24, 6.72, -0.729, 0.559, 0.559, 0.28);
        lights.push(m);
    }
    const flagMat = lit(0xffffff, { map: check, side: T.DoubleSide });
    const fans = [],
        seats = [],
        faces = [],
        hands = [];
    for (const side of [-1, 1]) {
        const x = side * (hw + 3);
        box(gantry, steel, x, 4.8, 0, 1.82, 9.6, 2, 0.2);
        box(gantry, yellow, x, 2, 0, 2.14, 4, 2.36, 0.23);
        box(gantry, glow, x, 6, -1.03, 0.29, 5, 0.1);
        box(gantry, white, x * 0.823, 7.08, 0, 6.4, 0.49, 0.77).rotation.z = side * 0.64;
        rod(gantry, steel, [x, 9, 0], [x, 13.6, 0], 0.089);
        const flag = mesh(gantry, new T.PlaneGeometry(4.5, 2.6, 16, 3), flagMat, x + side * 2.25, 12.19, 0);
        flag.userData.moving = true;
        const attr = flag.geometry.attributes.position;
        R.anim.push(() => {
            for (let i = 0; i < attr.count; i++) {
                const u = attr.getX(i) * side + 2.25;
                attr.setZ(i, 0.134 * u * Math.sin(u * 2 - R.clock * 6));
            }
            attr.needsUpdate = true;
        });
        for (let row = 0; row < 4; row++) {
            const y = 1.6 + row * 1.38,
                z = side * (L + 4.5 + row * 1.9);
            const stand = locate(1, z);
            box(stand, steel, 0, (y - 3) / 2, 0, 2.28, y + 4, 35);
            box(stand, row % 2 ? white : red, 0, y + 0.52, 0, 2.32, 0.18, 35);
            if (row === 3) {
                box(stand, red, side * 3, 11, 0, 11, 0.45, 37).rotation.z = -side * 0.12;
                box(stand, white, side * 3, 10.6, 0, 11, 0.34, 37).rotation.z = -side * 0.12;
                for (let j = -16; j <= 16; j += 8) box(stand, steel, 0, 8, j, 0.28, 6, 0.28);
            }
            bake(stand);
            for (let j = -16; j <= 16; j++) {
                const s = samples[1],
                    x = s.x + s.nx * z + s.tx * j,
                    zz = s.z + s.nz * z + s.tz * j;
                fans.push({
                    x,
                    z: zz,
                    y: s.y + y + 1.55 + random() * 0.3,
                    c: new T.Color().setHSL(random(), 0.83, 0.59),
                });
                seats.push({ x, z: zz, y: s.y + y + 1.07, c: new T.Color().setHSL(random(), 0.92, 0.47) });
            }
        }
    }
    const heads = instanced(new T.SphereGeometry(0.41, 9, 7), white, fans, false);
    world.add(heads, instanced(new T.CylinderGeometry(0.36, 0.469, 0.924, 7), white, seats, false));
    const eyes = instanced(new T.SphereGeometry(0.076, 5, 4), steel, faces, false);
    const cheers = instanced(new T.SphereGeometry(0.16, 6, 4), white, hands, false);
    world.add(eyes, cheers);
    R.anim.push(() => {
        cheers.position.y = 0.36 * Math.sin(R.clock * 10) + 0.19;
        heads.position.y = eyes.position.y = 0.19 * Math.sin(R.clock * 9);
        lights.forEach((m, i) =>
            m.color.set(R.state !== 'countdown' ? 0x00ff63 : R.cd <= 3 - i ? 0xff1017 : 0x160d26).multiplyScalar(5),
        );
    });
    bake(gantry);
    // Direction boards face the approaching driver, on the outside of bends.
    const signs = [1, -1].map((d) => light(0xffffff));
    signs.forEach((m, k) => {
        m.map = tex(256, 128, (c) => {
            c.fillStyle = '#10182f';
            c.fillRect(0, 0, 256, 128);
            c.strokeStyle = neon ? '#33fbff' : '#ffdb16';
            c.lineWidth = 26;
            for (let i = 0; i < 3; i++) {
                const x = i * 76 + (k ? 32 : 72);
                c.beginPath();
                c.moveTo(x, 10);
                c.lineTo(x + (k ? 44 : -44), 64);
                c.lineTo(x, 118);
                c.stroke();
            }
        });
        m.color.multiplyScalar(neon ? 3 : 1.24);
    });
    for (let i = 24; i < N - 24; i += 11) {
        const s = samples[i];
        if (Math.abs(s.bend) < 0.205) continue;
        const side = -Math.sign(s.bend),
            g = locate(i, side * (L + 0.38));
        box(g, steel, 0, 1, 0, 0.21, 3.1, 0.24);
        const b = mesh(g, new T.PlaneGeometry(4.5, 2.24), signs[side === 1 ? 0 : 1], 0, 2.59, 0);
        b.rotation.y = pi + side * 0.67;
        bake(g);
    }
    for (const pad of track.pads) {
        const p = locate(pad.idx, pad.lat);
        const curtain = mesh(
            p,
            new T.PlaneGeometry(4.56, 2.8),
            new T.ShaderMaterial({
                vertexShader:
                    'varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
                fragmentShader:
                    'varying vec2 v; void main(){gl_FragColor=vec4(1.,.47,.09,pow(1.-v.y,2.)*(.27+.48*pow(abs(sin(v.x*27.)),12.)));}',
                depthWrite: false,
                transparent: true,
                side: T.DoubleSide,
                blending: T.AdditiveBlending,
            }),
            0,
            1.46,
            0,
        );
        curtain.userData.moving = true;
        R.anim.push(() => (curtain.position.y = 1.49 + 0.26 * Math.sin(R.clock * 5)));
        for (const side of [-1, 1]) {
            box(p, glow, side * 2.31, 0.144, 0, 0.108, 0.09, 6.96);
            for (let j = -3; j <= 3; j += 2) box(p, glow, side * 2.31, 0.52, j, 0.062, 0.94, 0.064);
        }
        bake(p);
        for (let k = 0; k < (neon ? 9 : 4); k++) {
            const arch = locate(pad.idx + k * 5 - 6);
            mesh(arch, new T.TorusGeometry(L + 0.21, 0.17, 6, 40, pi), k % 2 && neon ? pink : glow);
            mesh(arch, new T.TorusGeometry(L + 0.36, 0.31, 6, 40, pi), steel, 0, 0, 0.39);
            bake(arch);
        }
    }
    // Foreground clusters are anchored on the sloped verge. Distant
    // scenery uses the valley floor, which can be several metres below it.
    if (!neon) {
        const clusters = [],
            caps = [],
            rocks = [],
            fissures = [];
        for (let i = 34; i < N - 31; i += 7) {
            const s = samples[i];
            for (const sign of [-1, 1]) {
                if (random() < 0.4) continue;
                const dz = 4 + random() * 9,
                    lat = (L + dz) * sign;
                const x = s.x + s.nx * lat,
                    z = s.z + s.nz * lat;
                const y = (s.y + s.bank * sign * L) * (1 - dz / 17) - 0.54;
                const size = 1 + random() * 2;
                if (ice) {
                    clusters.push({ x, z, y, sv: [2 * size, 7.6 * size, 2 * size] });
                    for (let j = 0; j < 3; j++)
                        caps.push({
                            x,
                            z,
                            y: y + (2 + j * 2) * size,
                            sv: [(2.01 - j * 0.49) * size, 3.65 * size, (2.01 - j * 0.49) * size],
                        });
                } else if (lava || kind === 'desert') {
                    const h = (lava ? 5 : 3) * size;
                    rocks.push({
                        x,
                        z,
                        y,
                        sv: [size * 1.5, h, size * 1.5],
                        ry: random() * 6,
                        c: lava ? 0x392039 : 0xd16c37,
                    });
                    fissures.push({
                        x,
                        z,
                        y: y + h * 0.57,
                        sv: [size * 1.16, 0.39 + random() * 0.38, size * 1.16],
                        ry: rocks[rocks.length - 1].ry,
                    });
                } else
                    clusters.push({
                        x,
                        z,
                        y,
                        sv: [2 * size, 2.2 * size, 2.44 * size],
                        c: random() > 0.5 ? 0x55ba16 : 0x2c9c43,
                    });
            }
        }
        if (ice) {
            world.add(instanced(new T.ConeGeometry(1, 1, 7).translate(0, 0.5, 0), lit(0x144263), clusters, false));
            world.add(instanced(new T.ConeGeometry(1, 1, 7).translate(0, 0.5, 0), lit(0xc6efff), caps, false));
        } else if (rocks.length) {
            world.add(
                instanced(
                    new T.CylinderGeometry(0.53, 1, 1, 6).translate(0, 0.5, 0),
                    lit(0xffffff, { flatShading: true }),
                    rocks,
                ),
            );
            world.add(instanced(new T.CylinderGeometry(0.97, 1, 1, 6), lava ? glow : lit(0xffb254), fissures, false));
        } else {
            world.add(instanced(new T.SphereGeometry(1, 9, 7), white, clusters, false));
        }
    }
    if (kind === 'meadow') {
        const leaf = lit(0x39861e),
            sail = lit(0xfff0c4);
        for (let i = 0; i < 7; i++) {
            const idx = 61 + Math.floor((i * N) / 7),
                s = samples[idx],
                d = (i % 2 ? 1 : -1) * 42;
            const x = s.x + s.nx * d,
                z = s.z + s.nz * d;
            const mill = group(world, x, 0, z);
            mill.rotation.y = heading[idx] + pi + (d < 0 ? -0.72 : 0.72);
            mesh(mill, new T.CylinderGeometry(3, 5, 19, 16), sail, 0, 9.5, 0);
            mesh(mill, new T.ConeGeometry(4.34, 5.6, 16), red, 0, 21, 0);
            box(mill, wood, 0, 2.4, 4.62, 2.2, 5, 0.52);
            for (const j of [-1, 1]) box(mill, steel, j * 1.68, 8, 3.66, 1.22, 2, 0.4);
            const rotor = group(mill, 0, 16, 4.76);
            ball(rotor, red, 0, 0, 0, 1.24);
            for (let j = 0; j < 4; j++) {
                const a = (j * pi) / 2;
                box(rotor, wood, Math.sin(a) * 5, Math.cos(a) * 5, 0, 0.46, 10, 0.48).rotation.z = -a;
                box(rotor, white, Math.sin(a) * 7, Math.cos(a) * 7, 0.26, 1.81, 6, 0.3).rotation.z = -a;
                box(rotor, red, Math.sin(a) * 9, Math.cos(a) * 9, 0.44, 1.81, 0.83, 0.1).rotation.z = -a;
            }
            batch(rotor);
            bake(mill);
            const balloon = group(world, x + 57, 40, z - 35);
            const cloth = [red, yellow, glow, pink][i % 4];
            for (let j = 0; j < 12; j++)
                mesh(
                    balloon,
                    new T.SphereGeometry(8, 4, 18, (j * tau) / 12, tau / 12).scale(1, 1.16, 1),
                    j % 2 ? cloth : sail,
                );
            mesh(balloon, new T.CylinderGeometry(6, 2, 6, 16), cloth, 0, -8, 0);
            box(balloon, wood, 0, -13, 0, 3.81, 3, 3.81);
            batch(balloon);
            R.anim.push(() => {
                rotor.rotation.z = R.clock * 0.81 + i;
                balloon.position.y = 42 + i * 4 + 5 * Math.sin(R.clock * 0.46 + i);
            });
        }
        const flowers = [],
            wings = [];
        for (let i = 26; i < N - 25; i += 5) {
            for (const side of [-1, 1]) {
                const fence = locate(i, side * (L + 2));
                box(fence, wood, 0, 0, 0, 0.26, 4.6, 0.24);
                for (const h of [0.77, 1.67]) box(fence, wood, 0, h, 0, 0.16, 0.26, 5.24);
                bake(fence);
                const s = samples[i],
                    d = side * (L + 1.12);
                for (let k = 0; k < 4; k++) {
                    const x = s.x + s.nx * d + s.tx * k,
                        z = s.z + s.nz * d + s.tz * k;
                    flowers.push({
                        x,
                        z,
                        y: s.y + s.bank * d + 1.06 + random() * 0.7,
                        c: [0xffc901, 0xff4490, 0xffffff, 0xff7820][k],
                    });
                    if (!k && i % 3 === 0)
                        wings.push({ x, z, y: s.y + 2 + random() * 2, c: random() > 0.5 ? 0xff56ce : 0xff9300 });
                }
            }
        }
        const blossoms = instanced(new T.SphereGeometry(0.29, 6, 5), white, flowers, false);
        const stems = instanced(
            new T.CylinderGeometry(0.043, 0.06, 2.42, 4).translate(0, -1.2, 0),
            leaf,
            flowers.map(({ x, y, z }) => ({ x, y, z })),
            false,
        );
        const flutter = [-1, 1].map((s) =>
            instanced(
                new T.SphereGeometry(0.24, 6, 4).scale(1, 0.16, 0.71).translate(0.2 * s, 0, 0),
                white,
                wings,
                false,
            ),
        );
        world.add(blossoms, stems, ...flutter);
        R.anim.push(() => {
            blossoms.position.x = 0.137 * Math.sin(R.clock * 2);
            flutter.forEach((o, i) => {
                o.position.y = Math.sin(R.clock * 3) * 0.57 + 0.132 * Math.sin(R.clock * 17);
                o.position.x = Math.cos(R.clock * 1.24) + (i ? 1 : -1) * 0.124 * Math.sin(R.clock * 17);
            });
        });
    }
    if (ice || lava || kind === 'desert') {
        const stone = ice
            ? lit(0x65eaff, { transparent: true, opacity: 0.74, roughness: 0.13, emissive: 0x0764bb })
            : lit(lava ? 0x23172a : 0xcf5225, { flatShading: true });
        const stripe = ice ? glow : lava ? light(0xff4508, 3) : lit(0xf29a49);
        for (let j = 0; j < 4; j++) {
            const arch = locate(Math.floor((0.087 + j * 0.248) * N));
            for (let a = 0; a <= 18; a++) {
                const angle = (a * pi) / 18,
                    r = L + 4 + random();
                const geo = ice ? new T.OctahedronGeometry(3.6) : new T.DodecahedronGeometry(3.7);
                const piece = mesh(
                    arch,
                    geo,
                    a % 4 === 1 ? stripe : stone,
                    Math.cos(angle) * r,
                    Math.sin(angle) * r,
                    0,
                );
                piece.rotation.z = angle;
                piece.scale.set(ice || lava ? 1.56 : 1, 1.26, 1.4);
            }
            bake(arch);
        }
    }
    if (kind === 'desert' || ice) {
        const water = lit(ice ? 0x66ccff : 0x08cbed, { roughness: 0.095, metalness: 0.43, emissive: 0x075566 });
        const palm = lit(0x53a833);
        for (let i = 0; i < 5; i++) {
            const s = samples[Math.floor(((i + 0.32) * N) / 5)],
                x = s.x - s.nx * 55,
                z = s.z - s.nz * 55;
            const lake = group(world, x, 0, z);
            ball(lake, water, 0, 0.18, 0, 27, 0.31, 19);
            if (!ice) {
                for (let j = 0; j < 6; j++) {
                    const a = (tau * j) / 6,
                        X = 26 * Math.sin(a),
                        Z = 18 * Math.cos(a);
                    rod(lake, wood, [X, 0, Z], [X + 1, 10, Z], 0.43);
                    for (let k = 0; k < 6; k++) {
                        const b = (tau * k) / 6;
                        ball(
                            lake,
                            palm,
                            X + 1 + 2 * Math.sin(b),
                            10,
                            Z + 2 * Math.cos(b),
                            1.24,
                            0.41,
                            3.6,
                            8,
                        ).rotation.set(0.32, b, 0, 'YXZ');
                    }
                }
                const dust = group(world, x + 26, 0, z + 25);
                const sand = lit(0xe79048, { transparent: true, opacity: 0.33 });
                for (let j = 0; j < 11; j++)
                    hoop(dust, sand, Math.sin(j) * 0.87, j * 1.34, 0, 0.74 + j * 0.412, 0.46, 14).rotation.x =
                        pi / 2 + 0.09;
                R.anim.push(() => (dust.rotation.y = R.clock * 3));
                mesh(lake, new T.ConeGeometry(68, 76, 4), yellow, s.nx * -254, 38, s.nz * -254);
            }
            bake(lake);
        }
    }
    if (neon) {
        const traffic = group(world);
        for (let i = 0; i < 56; i++)
            box(
                traffic,
                i % 2 ? pink : glow,
                (random() - 0.5) * 700,
                28 + random() * 95,
                (random() - 0.5) * 660,
                14,
                0.22,
                0.52,
            );
        batch(traffic);
        const board = light(0xffffff, 2);
        board.map = tex(512, 164, (c) => {
            c.fillStyle = '#391978';
            c.fillRect(0, 0, 512, 164);
            c.fillStyle = '#ff4bd4';
            c.font = 'italic 76px Russo, sans-serif';
            c.fillText('TURBO', 22, 89);
            c.fillStyle = '#19feff';
            c.fillRect(15, 118, 478, 10);
            for (let i = 0; i < 3; i++) c.fillText('›', 339 + i * 48, 89);
        });
        for (let i = 39; i < N; i += 87) {
            const g = locate(i, (i % 2 ? 1 : -1) * (L + 5));
            box(g, steel, 0, 6, 0, 0.72, 18, 0.6);
            mesh(g, new T.PlaneGeometry(16, 5), board, 0, 12, 0).rotation.y = pi + (i % 2 ? 0.74 : -0.74);
            bake(g);
        }
        R.anim.push(() => {
            traffic.position.x = Math.sin(R.clock * 0.27) * 130;
            board.color.setScalar(2.45 + Math.sin(R.clock * 4));
        });
    }
    if (lava && R.smokeAt) {
        const v = R.smokeAt,
            rad = v.y / 0.6;
        const hot = light(0xff4800, 5);
        hoop(staticParts, hot, v.x, v.y, v.z, 0.236 * rad, 1.15, 48).rotation.x = pi / 2;
        for (let j = 0; j < 13; j++) {
            const a = (tau * j) / 13;
            const line = [
                [0.228, 0.6],
                [0.27, 0.596],
                [0.37, 0.5],
                [0.59, 0.28],
                [0.81, 0.1],
                [1, 0.008],
                [1.18, 0.004],
            ].map(([r, h], i) => {
                const b = a + 0.042 * Math.sin(i * 3 + j);
                return new T.Vector3(v.x + rad * r * Math.cos(b), rad * h, v.z + rad * r * Math.sin(b));
            });
            mesh(staticParts, new T.TubeGeometry(new T.CatmullRomCurve3(line), 28, 1.36, 5), hot);
        }
        const stream = tex(
            128,
            256,
            (ctx) => {
                ctx.fillStyle = '#ff3900';
                ctx.fillRect(0, 0, 128, 256);
                for (let i = 0; i < 68; i++) {
                    ctx.fillStyle = random() > 0.5 ? '#ffae00' : '#b71200';
                    ctx.fillRect(random() * 128, random() * 256, random() * 9, random() * 68);
                }
            },
            { repeat: true },
        );
        const rivers = light(0xffffff, 2.7);
        rivers.map = stream;
        for (let i = 0; i < 6; i++) {
            const a = (tau * i) / 6;
            const pts = Array.from({ length: 9 }, (_, j) => {
                const b = a + 0.18 * Math.sin(j),
                    r = rad * (0.65 + 0.13 * j);
                return new T.Vector3(v.x + Math.sin(b) * r, 0.21, v.z + Math.cos(b) * r);
            });
            mesh(staticParts, new T.TubeGeometry(new T.CatmullRomCurve3(pts), 28, 4, 8), rivers).scale.y = 0.19;
        }
        R.anim.push((dt) => (stream.offset.x -= dt * 0.28));
        const under = new T.PointLight(0xff3909, 2900, 168);
        under.position.copy(v);
        world.add(under);
        R.anim.push((dt) => {
            const erupt = R.clock % 5 < 1.45;
            under.intensity = erupt ? 8600 : 3200;
            hot.color.set(0xff4104).multiplyScalar(4 + Math.sin(R.clock * 4));
            if (erupt)
                for (let i = 0; i < 6; i++)
                    R.sparks.emit(
                        v.x,
                        v.y + 1,
                        v.z,
                        (random() - 0.5) * 34,
                        26 + random() * 59,
                        (random() - 0.5) * 34,
                        hot.color,
                        3 + random() * 5,
                        3,
                        37,
                        0,
                        0.24,
                    );
        });
    }
    batch(staticParts);
}
