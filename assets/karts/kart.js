import * as T from './vendor/three.module.min.js';
import { pi, tau, mesh, group, lit, light, box, ball, hoop, rod, batch } from './graphics.js';

// Rounded cross-sections along the wheelbase, from tail to nose.
function fairing(parent, mat, sections) {
    const points = [],
        uv = [],
        indices = [],
        n = 24;
    const curve = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.65);
    sections.forEach(([z, w, h, y], i) => {
        for (let j = 0; j < n; j++) {
            const a = (tau * j) / n;
            points.push(w * curve(Math.cos(a)), y + h * curve(Math.sin(a)), z);
            uv.push(j / n, i / sections.length);
            const k = i * n + j,
                l = i * n + ((j + 1) % n);
            if (i) indices.push(k - n, l - n, k, k, l - n, l);
        }
    });
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return mesh(parent, geo, mat);
}
function star(g, m, x, y, z, size) {
    const path = new T.Shape();
    for (let i = 0; i < 10; i++) {
        const a = (i * pi) / 5,
            r = size * (i % 2 ? 0.52 : 1);
        path[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r);
    }
    path.closePath();
    return mesh(
        g,
        new T.ExtrudeGeometry(path, { depth: 0.045, bevelSize: 0.018, bevelThickness: 0.015, bevelSegments: 2 }),
        m,
        x,
        y,
        z,
    );
}

export function makeKart(car, number, canvasTex, blobTex, glowTex, night = false, detail = true) {
    const root = new T.Group(),
        body = group(root),
        chassis = group(body);
    const { id } = car,
        bug = id === 'gecko',
        muscle = id === 'thunder',
        bubble = id === 'zoom',
        pink = id === 'comet',
        bolt = id === 'bolt',
        rocket = id === 'rocket';
    const paint = new T.MeshPhysicalMaterial({
        color: rocket ? 0xff1022 : car.color,
        clearcoat: 1,
        clearcoatRoughness: 0.11,
        roughness: 0.24,
        metalness: 0.24,
        iridescence: pink ? 0.48 : 0,
    });
    const dark = lit(0x101730, { roughness: 0.36, metalness: 0.43 }),
        rubber = lit(0x141729, { roughness: 0.77 });
    const alloy = lit(0xbcd0ed, { metalness: 0.84, roughness: 0.21 }),
        gold = lit(0xffad15, { roughness: 0.26, metalness: 0.45 });
    const white = lit(0xfafaff, { roughness: 0.26 }),
        accent = lit(car.accent, { roughness: 0.27 });
    const trim = light(pink ? 0xff77ea : bolt ? 0x35daff : car.accent, pink ? 4 : 1.4);
    const lamp = light(0xfff8d7, 5),
        brake = light(0xff0916, 1.6);
    const sides = [-1, 1];
    const width = muscle ? 1.13 : bolt ? 0.68 : 0.89;
    box(chassis, dark, 0, 0.34, 0, 2.06, 0.24, 3.36, 0.12);
    const hull = [
        [-1.88, 0.01, 0.01, 0.74],
        [-1.78, width, 0.4, 0.76],
        [-1.2, width + 0.08, 0.46, 0.8],
        [-0.42, width, 0.34, 0.73],
        [0.28, width, 0.31, 0.72],
        [0.74, width, 0.39, 0.79],
        [1.24, bubble ? 0.98 : width * 0.86, bubble ? 0.54 : 0.34, 0.74],
        [1.76, bolt ? 0.33 : width * (rocket ? 0.69 : 0.89), bubble ? 0.41 : 0.3, 0.67],
        [2.04, bolt ? 0.25 : rocket ? 0.42 : 0.68, 0.21, 0.59],
        [2.13, 0.01, 0.01, 0.56],
    ];
    fairing(chassis, paint, hull);
    if (!bug && !muscle)
        for (const s of sides) {
            const stripe = hull.slice(4).map(([z, w, h, y]) => [z, w * 0.094, 0.013, y + h + 0.003]);
            const decal = fairing(chassis, accent, stripe);
            const p = decal.geometry.attributes.position;
            for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + s * hull[4 + Math.floor(i / 24)][1] * 0.18);
        }
    box(chassis, dark, 0, 0.33, 1.94, bolt ? 2.7 : 2, 0.19, 0.46, 0.085);
    box(chassis, paint, 0, 0.45, 1.97, bolt ? 2.7 : 1.95, 0.14, 0.42, 0.065);
    box(chassis, trim, 0, 0.37, 2.17, 1.78, 0.045, 0.04);
    box(chassis, dark, 0, 1, -0.8, 1.09, 0.92, 0.46, 0.2).rotation.x = -0.23;
    // Vented rear bumper, number roundel and inset lights.
    const badge = canvasTex(256, 256, (ctx) => {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, 256, 256);
        ctx.fillStyle = '#111835';
        ctx.font = 'italic 1000 148px Arial Black, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('0' + number, 120, 178);
    });
    const badgeMat = lit(0xffffff, { map: badge });
    box(chassis, dark, 0, 0.64, -1.84, 1.94, 0.63, 0.23, 0.1);
    for (let j = 0; j < 5; j++) box(chassis, alloy, (j - 2) * 0.14, 0.46, -1.98, 0.045, 0.24, 0.11);
    for (const s of sides) {
        const side = group(chassis, s * 1.01, 0.68, 0);
        box(side, paint, 0, 0, 0, 0.46, 0.64, 1.55, 0.18);
        box(side, accent, s * 0.215, -0.12, 0, 0.04, 0.13, 1.24, 0.02);
        box(side, dark, 0, -0.27, 0, 0.54, 0.13, 1.64, 0.055);
        box(side, trim, s * 0.26, -0.26, 0, 0.025, 0.048, 1.48);
        mesh(side, new T.CircleGeometry(0.265, 32), badgeMat, s * 0.247, 0.035, 0.12).rotation.y = (s * pi) / 2;
        for (let i = 0; i < 3; i++)
            box(side, dark, s * 0.224, 0.06, -0.32 - 0.1 * i, 0.035, 0.29, 0.058).rotation.x = 0.35;
        batch(side);
        const x = s * (bolt ? 0.53 : 0.72);
        ball(chassis, dark, x, 0.71, 1.75, 0.251, 0.153, 0.32);
        ball(chassis, lamp, x, 0.74, 1.835, 0.223, 0.107, 0.285);
        box(chassis, brake, s * 0.65, 1.02, -1.814, 0.46, 0.14, 0.144, 0.06);
        // Separate nozzle jackets, lips, hot cores.
        const exhaust = s * 0.567;
        rod(chassis, alloy, [exhaust, 0.72, -1.79], [exhaust, 0.72, -2.09], 0.25, 18);
        rod(chassis, dark, [exhaust, 0.72, -1.84], [exhaust, 0.72, -2.109], 0.202, 18);
        hoop(chassis, light(0xff5810, 3), exhaust, 0.72, -2.12, 0.151, 0.025);
        if (rocket) {
            ball(chassis, paint, s * 0.8, 1.03, -1.12, 0.318, 0.318, 0.91);
            hoop(chassis, white, s * 0.8, 1.03, -1.53, 0.284, 0.048);
            box(chassis, paint, s * 0.91, 1.32, -1.4, 0.1, 0.6, 0.49, 0.05).rotation.x = -0.4;
        }
        if (bolt) {
            box(chassis, accent, s * 1.33, 0.53, 1.94, 0.1, 0.4, 0.64, 0.04);
            const flash = new T.Shape();
            flash.moveTo(-0.8, 0);
            flash.lineTo(0.09, 0.31);
            flash.lineTo(0.01, 0.07);
            flash.lineTo(0.84, 0.42);
            flash.lineTo(-0.23, -0.14);
            flash.lineTo(-0.12, 0.08);
            flash.closePath();
            mesh(
                chassis,
                new T.ExtrudeGeometry(flash, { depth: 0.04, bevelEnabled: false }),
                accent,
                s * 1.19,
                1,
                0,
            ).rotation.y = (s * pi) / 2;
        }
        if (bug) {
            const cage = [
                [s * 0.82, 0.72, -1.56],
                [s * 0.83, 2.14, -1.02],
                [s * 0.83, 2.22, -0.64],
                [s * 0.91, 0.74, 0.73],
            ];
            for (let j = 1; j < cage.length; j++) rod(chassis, dark, cage[j - 1], cage[j], 0.084);
            for (const z of [-1.24, 1.25]) {
                rod(chassis, alloy, [s * 0.55, 1.06, z], [s * 1.18, 0.39, z], 0.074);
                for (let j = 0; j < 7; j++)
                    hoop(chassis, gold, s * (0.68 + j * 0.06), 0.96 - j * 0.067, z, 0.122, 0.029, 12).rotation.set(
                        pi / 2,
                        s * 0.74,
                        0,
                    );
            }
        }
        if (bubble)
            for (let j = 0; j < 5; j++)
                box(chassis, accent, s * 0.54, 1.172, 1.15, 0.052, 0.04, 0.59).rotation.y = (j - 2) * 0.42;
        if (muscle)
            for (let j = 0; j < 3; j++)
                rod(chassis, alloy, [s * 0.59, 1.06, 0.8 + j * 0.19], [s * 0.83, 1.32, 0.8 + j * 0.19], 0.092);
        if (pink) {
            star(chassis, trim, s * 1.12, 1.64, -1.66, 0.356);
            box(chassis, paint, s * 0.78, 1.54, -1.68, 0.98, 0.136, 0.52, 0.058).rotation.z = s * 0.27;
        }
    }
    if (bug) rod(chassis, dark, [-0.83, 2.22, -0.64], [0.83, 2.22, -0.64], 0.085);
    if (bubble) hoop(chassis, alloy, 0, 1.33, -0.99, 0.842, 0.074);
    if (bolt || muscle) {
        const y = muscle ? 1.33 : 1.84,
            z = muscle ? 1.05 : -1.13;
        box(chassis, alloy, 0, y, z, 0.92, 0.46, 0.91, 0.142);
        box(chassis, dark, 0, y, z + 0.43, 0.821, 0.33, 0.103, 0.05);
        for (let j = -2; j <= 2; j++) box(chassis, trim, j * 0.14, y, z + 0.49, 0.058, 0.22, 0.025);
    }
    if (!bubble && !bug) {
        for (const s of sides) {
            box(chassis, dark, s * 0.52, 1.25, -1.59, 0.1, 0.57, 0.26, 0.04).rotation.x = -0.3;
            if (!pink) box(chassis, paint, s * (bolt ? 1.32 : 1.17), 1.53, -1.7, 0.12, bolt ? 0.49 : 0.32, 0.74, 0.05);
        }
        box(chassis, paint, 0, 1.51, -1.71, pink ? 1.3 : bolt ? 2.7 : 2.38, 0.163, 0.618, 0.061).rotation.x = 0.12;
        box(chassis, accent, 0, 1.56, -2.002, pink ? 1.3 : 2.27, 0.07, 0.072);
        for (const s of sides) box(chassis, accent, s * 0.155, 1.606, -1.71, 0.18, 0.016, 0.594).rotation.x = 0.12;
    }
    batch(chassis);
    // Articulated copilots with tinted shield, emissive eyes and helmet crests.
    const pilot = group(chassis, 0, 1.01, -0.34);
    ball(pilot, paint, 0, 0.216, 0, 0.467, 0.47, 0.37);
    const head = group(pilot, 0, 0.941, 0);
    const shield = lit(0x05132c, { metalness: 0.36, roughness: 0.145 });
    ball(head, paint, 0, 0, 0, 0.686, 0.658, 0.666, 32);
    ball(head, dark, 0, -0.022, 0.232, 0.688, 0.468, 0.539, 32);
    ball(head, shield, 0, -0.022, 0.257, 0.677, 0.424, 0.538, 32);
    const eyes = group(head, 0, 0, 0.748);
    for (const s of sides) {
        ball(eyes, light(0xbaffff, 2.2), s * 0.225, 0.01, 0, 0.06, 0.139, 0.032).rotation.y = s * 0.34;
        ball(head, alloy, s * 0.663, -0.017, 0.011, 0.081, 0.234, 0.231);
        ball(head, accent, s * 0.722, -0.017, 0.011, 0.062, 0.151, 0.159);
        ball(head, paint, s * 0.76, -0.017, 0.011, 0.045, 0.101, 0.098);
        const stripe = hoop(head, accent, s * 0.111, 0, 0, 0.653, 0.052, 44);
        stripe.rotation.y = pi / 2;
        if (rocket || pink) {
            const ear = mesh(head, new T.ConeGeometry(0.208, pink ? 0.62 : 0.394, 12), paint, s * 0.419, 0.542, -0.061);
            ear.rotation.z = -s * 0.24;
            ball(head, accent, s * 0.424, 0.574, 0.055, 0.099, 0.102, 0.035).rotation.z = -s * 0.24;
        } else if (bug || bubble) {
            rod(head, dark, [s * 0.27, 0.47, 0], [s * 0.39, 0.775, -0.109], 0.037);
            ball(head, accent, s * 0.39, 0.785, -0.109, 0.13);
        } else box(head, accent, s * 0.275, 0.533, -0.142, 0.104, 0.342, 0.661, 0.05).rotation.x = -0.51;
    }
    if (pink) star(head, gold, 0, 0.443, 0.486, 0.146);
    batch(head);
    batch(pilot);
    const wheel = group(pilot, 0, 0.236, 0.651);
    hoop(wheel, dark, 0, 0, 0, 0.333, 0.057);
    box(wheel, alloy, 0, 0, 0, 0.65, 0.071, 0.069);
    ball(wheel, gold, 0, 0, 0, 0.112);
    const arms = [];
    for (const s of sides) {
        const arm = group(wheel, s * 0.34, 0, 0);
        rod(arm, paint, [s * 0.105, 0, -0.52], [0, 0, 0], 0.117);
        ball(arm, white, 0, 0, 0, 0.15, 0.154, 0.157);
        ball(arm, white, -s * 0.095, 0.056, 0.04, 0.083);
        batch(arm);
        arms.push(arm);
    }
    const wheels = [],
        fronts = [];
    for (const s of sides)
        for (const front of [false, true]) {
            const r = bug ? 0.576 : front ? 0.422 : 0.523,
                w = muscle && !front ? 0.728 : bug ? 0.588 : front ? 0.421 : 0.53;
            const pivot = group(body, s * (bug ? 1.29 : muscle ? 1.22 : 1.088), r, front ? 1.257 : -1.26);
            const spin = group(pivot);
            const profile = [
                [-0.5, 0],
                [-0.5, 0.76],
                [-0.485, 0.86],
                [-0.38, 0.973],
                [-0.24, 1],
                [0.24, 1],
                [0.38, 0.973],
                [0.485, 0.86],
                [0.5, 0.76],
                [0.5, 0],
            ];
            mesh(
                spin,
                new T.LatheGeometry(
                    profile.map(([x, y]) => new T.Vector2(y * r, x * w)),
                    detail ? 36 : 20,
                ),
                rubber,
            ).rotation.z = pi / 2;
            if (detail || bug)
                for (let i = 0; i < 24; i++) {
                    const a = (tau * i) / 24;
                    box(
                        spin,
                        rubber,
                        0,
                        r * Math.cos(a),
                        r * Math.sin(a),
                        w * 0.803,
                        bug ? 0.087 : 0.02,
                        bug ? 0.094 : 0.044,
                    ).rotation.set(a, 0.19, 0);
                }
            const x = s * (w * 0.5 + 0.012);
            hoop(spin, accent, x, 0, 0, r * 0.797, 0.014).rotation.y = pi / 2;
            hoop(spin, alloy, x, 0, 0, r * 0.62, 0.038).rotation.y = pi / 2;
            rod(spin, dark, [0, 0, 0], [x, 0, 0], r * 0.585, 20);
            for (let i = 0; i < 6; i++) {
                const a = (tau * i) / 6;
                box(spin, alloy, x, r * 0.3 * Math.cos(a), r * 0.3 * Math.sin(a), 0.081, 0.56 * r, 0.066).rotation.x =
                    a + 0.21;
            }
            rod(spin, paint, [x, 0, 0], [x + s * 0.076, 0, 0], 0.14, 14);
            rod(spin, gold, [x, 0, 0], [x + s * 0.089, 0, 0], 0.077, 6);
            batch(spin);
            wheels.push({ spin, r });
            if (front) fronts.push(pivot);
        }
    const transparent = { transparent: true, depthWrite: false, blending: T.AdditiveBlending };
    mesh(
        root,
        new T.PlaneGeometry(4.7, 6),
        new T.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }),
        0,
        0.037,
        0,
    ).rotation.x = -pi / 2;
    mesh(
        root,
        new T.PlaneGeometry(4.4, 5),
        new T.MeshBasicMaterial({ map: glowTex, color: car.color, opacity: night ? 0.8 : 0.27, ...transparent }),
        0,
        0.048,
        0,
    ).rotation.x = -pi / 2;
    const flames = [],
        rings = [],
        plasma = light(0x35baff, 4);
    for (const s of sides) {
        if (night) {
            const beam = mesh(
                chassis,
                new T.CylinderGeometry(0.12, 1.41, 7, 14, 1, true),
                new T.ShaderMaterial({
                    ...transparent,
                    vertexShader:
                        'varying float v;void main(){v=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
                    fragmentShader: 'varying float v;void main(){gl_FragColor=vec4(.42,.79,1.,.14*v*v);}',
                }),
                s * 0.76,
                0.64,
                5.55,
            );
            beam.rotation.x = -pi / 2;
            mesh(
                chassis,
                new T.PlaneGeometry(3, 8),
                new T.MeshBasicMaterial({ map: glowTex, color: 0xbbeeff, opacity: 0.42, ...transparent }),
                s * 0.83,
                0.131,
                5,
            ).rotation.x = -pi / 2;
        }
        const f = group(chassis, s * 0.567, 0.72, -2.12);
        flames.push(f);
        f.visible = false;
        for (const [color, r, len] of [
            [0xff4709, 0.224, 2.11],
            [0xffed85, 0.149, 1.35],
        ]) {
            const mat = light(color, 4);
            Object.assign(mat, transparent);
            mat.side = T.DoubleSide;
            mesh(f, new T.ConeGeometry(r, len, 14, 1, true).translate(0, len / 2, 0), mat).rotation.x = -pi / 2;
        }
        hoop(f, lamp, 0, 0, -0.45, 0.19, 0.023);
        const ring = group(body, s * 1.1, 0.5, -1.29);
        hoop(ring, plasma, s * 0.302, 0, 0, 0.55, 0.026).rotation.y = pi / 2;
        const arc = Array.from(
            { length: 13 },
            (_, j) =>
                new T.Vector3(
                    s * (0.29 + 0.088 * Math.sin(j * 8)),
                    0.52 * Math.cos(j * 0.39),
                    0.59 * Math.sin(j * 0.39),
                ),
        );
        mesh(ring, new T.TubeGeometry(new T.CatmullRomCurve3(arc), 22, 0.024, 4), plasma);
        rings.push(ring);
        ring.visible = false;
    }
    let compression = 0,
        air = false;
    function animate(t, dt, steer, drift, boost, spin, win, braking, hop, level) {
        if (air && !hop) compression = 0.148;
        air = hop > 0;
        compression *= Math.exp(-dt * 13);
        chassis.position.y = 0.016 + Math.sin(t * 24) * 0.009 - compression;
        chassis.scale.y = 1 + hop * 0.09 - compression * 0.45;
        pilot.rotation.z = steer * 0.17 + drift * 0.21 + spin * Math.sin(t * 23) * 0.46;
        head.rotation.y = -steer * 0.39 - drift * 0.43 + Math.sin(t * 2) * 0.09;
        head.rotation.x = Math.sin(t * 4) * 0.048 - (boost ? 0.12 : 0) + spin * 0.21;
        eyes.scale.y = Math.sin(t * 1.9) > 0.994 ? 0.08 : 1;
        wheel.rotation.z = -steer * 0.54;
        arms.forEach((a, i) => {
            a.position.y = win || (boost && i === 0) ? 0.586 + 0.16 * Math.sin(t * 16 + i) : 0;
            a.position.z = a.position.y * -0.42;
            a.rotation.x = -a.position.y * 1.31;
        });
        brake.color.set(0xff0818).multiplyScalar(braking ? 7 : 1.72);
        flames.forEach((f, i) => {
            f.visible = boost;
            f.scale.z = 1 + 0.24 * Math.sin(t * 39 + i);
            f.children[2].position.z = -0.2 - ((t * 5) % 1);
        });
        plasma.color.set([0xffffff, 0x009bff, 0xff6809, 0xc62cff][level]).multiplyScalar(4);
        for (const ring of rings) {
            ring.visible = !!level;
            ring.rotation.x = t * 15;
            ring.scale.setScalar(1 + level * 0.05);
        }
    }
    return { root, body, wheels, fronts, animate };
}
