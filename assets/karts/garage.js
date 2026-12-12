import * as T from './vendor/three.module.min.js';
import { Reflector } from './vendor/Reflector.js';
import { pi, tau, mesh, group, lit, light, box, hoop, batch, disposeTree, FinishPass } from './graphics.js';

export function garage(renderer, environment, build, cars, settings, keep) {
    const scene = new T.Scene(),
        cam = new T.PerspectiveCamera(35, 1, 0.1, 90);
    scene.environment = environment;
    scene.environmentIntensity = 0.96;
    scene.background = new T.Color(0x101847);
    scene.fog = new T.FogExp2(0x192764, 0.046);
    const steel = lit(0x182140, { roughness: 0.32, metalness: 0.62 }),
        carbon = lit(0x0b1028, { roughness: 0.32 });
    const blue = light(0x008aff, 4),
        neon = light(0x40eaff, 6),
        pink = light(0xff218f, 5);
    const walls = group(scene);
    for (let x = -24; x <= 24; x += 4) {
        box(walls, steel, x, 4, -10, 3.92, 12, 0.44);
        box(walls, carbon, x, 3, -9.65, 3.51, 5, 0.52);
        for (let j = 0; j < 12; j++) box(walls, steel, x, 1 + j * 0.31, -9.34, 3.25, 0.26, 0.18);
        const edge = x > 6 ? pink : blue;
        for (let y of [0.49, 5.7, 6.12]) box(walls, edge, x, y, -9, 3.94, 0.071, 0.3);
        for (let j = 0; j < 3; j++)
            box(walls, edge, x - 0.82 + j * 0.79, 3.1, -9.14, 0.31, 1.762, 0.18).rotation.z = -0.48;
        box(walls, steel, x - 1.74, 3, -8.8, 0.45, 8, 0.87).rotation.z = -0.28;
        box(walls, x > 6 ? pink : neon, x - 1.74, 3, -8.34, 0.087, 8, 0.08).rotation.z = -0.28;
        for (let j = 0; j < 4; j++) {
            box(walls, carbon, x, 7, -9 + j * 4, 3.94, 0.42, 3.98);
            box(walls, neon, x, 6.76, -9 + j * 4, 2.83, 0.08, 0.44);
        }
    }
    batch(walls);
    const mirror = new Reflector(new T.PlaneGeometry(62, 42), {
        textureWidth: 768,
        textureHeight: 384,
        color: 0x242948,
        multisample: 0,
    });
    mirror.rotation.x = -pi / 2;
    mirror.position.y = -0.34;
    scene.add(mirror);
    const grid = new T.GridHelper(40, 28, 0x334d8a, 0x334d8a);
    grid.position.y = -0.33;
    scene.add(grid);
    scene.add(new T.HemisphereLight(0xe2ebff, 0x5152ad, 1.18));
    const key = new T.DirectionalLight(0xfff6e0, 2.58);
    key.position.set(-4, 7, 4);
    scene.add(key);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.normalBias = 0.013;
    Object.assign(key.shadow.camera, { left: -8, right: 8, top: 6, bottom: -6, near: 0.5, far: 26 });
    scene.add(key.target);
    for (const s of [-1, 1]) {
        const rim = new T.PointLight(s < 0 ? 0x169bff : 0xff329a, 98, 18);
        rim.position.set(s * 5, 3, -2.8);
        scene.add(rim);
    }
    const beams = [];
    for (let i = -2; i <= 2; i++) {
        const beam = mesh(
            scene,
            new T.CylinderGeometry(0.17, 2.36, 10, 22, 1, true).translate(0, -5, 0),
            new T.ShaderMaterial({
                transparent: true,
                blending: T.AdditiveBlending,
                depthWrite: false,
                vertexShader:
                    'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
                fragmentShader: 'varying vec2 v;void main(){gl_FragColor=vec4(.22,.54,1.,.24*v.y*v.y);}',
            }),
            i * 4,
            6.65,
            -3,
        );
        beams.push(beam);
    }
    const dust = new T.BufferGeometry();
    dust.setAttribute(
        'position',
        new T.Float32BufferAttribute(
            Array.from({ length: 960 }, () => Math.random() * 20 - 10),
            3,
        ),
    );
    const motes = new T.Points(
        dust,
        new T.PointsMaterial({ size: 0.032, color: 0x93eaff, transparent: true, opacity: 0.79 }),
    );
    scene.add(motes);
    let stages = [],
        screen = '',
        time = 0,
        pass;
    function clear() {
        for (const { stage } of stages) {
            scene.remove(stage);
            disposeTree(stage, keep);
        }
        stages = [];
        pass?.dispose();
        pass = null;
    }
    function init(name) {
        const count = name === 'cars' ? settings.players : 1;
        if (screen === name && stages.length === count && pass.high === (settings.quality === 'High')) {
            // Reuse the podiums and post-processing targets when browsing karts.
            stages.forEach((entry, i) => {
                if (entry.selection === settings.sel[i]) return;
                entry.stage.remove(entry.kart.root);
                disposeTree(entry.kart.root, keep);
                entry.selection = settings.sel[i];
                entry.kart = build(cars[entry.selection]);
                entry.stage.add(entry.kart.root);
                entry.start = time;
            });
            return;
        }
        clear();
        screen = name;
        pass = new FinishPass(settings.quality === 'High');

        for (let i = 0; i < count; i++) {
            const stage = group(scene),
                kart = build(cars[settings.sel[i]]);
            stage.add(kart.root);
            const disc = group(stage),
                color = light(count === 1 ? 0x00c7ff : i ? 0x2f89ff : 0xff214b, 4);
            const podium = lit(0x212c53, { roughness: 0.25, metalness: 0.72 });
            mesh(disc, new T.CylinderGeometry(3.13, 3.19, 0.316, 80), podium, 0, -0.163, 0);
            for (const [r, y, t] of [
                [3.137, -0.076, 0.032],
                [2.95, 0.009, 0.023],
                [2.61, 0.009, 0.009],
            ])
                hoop(disc, color, 0, y, 0, r, t, 96).rotation.x = pi / 2;
            for (let j = 0; j < 80; j++) {
                const a = (tau * j) / 80;
                box(
                    disc,
                    j % 5 ? podium : color,
                    Math.sin(a) * 2.815,
                    0.012,
                    Math.cos(a) * 2.815,
                    0.092,
                    0.014,
                    j % 5 ? 0.078 : 0.182,
                ).rotation.y = a;
            }
            batch(disc);
            stages.push({ stage, disc, kart, rev: 0, selection: settings.sel[i], start: time });
        }
    }
    function render(dt) {
        time += dt;
        const W = innerWidth,
            H = innerHeight,
            aspect = W / H,
            title = screen === 'title',
            duo = stages.length > 1;
        const vertical = aspect < 0.95;
        const size = title
            ? vertical
                ? Math.min(0.36, 0.77 * aspect)
                : Math.min(0.595, 0.35 * aspect)
            : duo
              ? Math.min(0.465, aspect * 0.37)
              : vertical
                ? Math.min(0.386, 0.75 * aspect)
                : Math.min(0.68, 0.46 * aspect);
        const dist = 4.73 / (2 * Math.tan((cam.fov * pi) / 360) * size);
        scene.fog.density = 0.041 * Math.min(1, 14 / dist);
        cam.aspect = aspect;
        cam.position.set(0, 1.18 + dist * 0.265, dist);
        cam.lookAt(0, 1.18, 0);
        const cx = title ? (vertical ? 0.5 : 0.704) : duo || vertical ? 0.5 : 0.67;
        const cy = title
            ? vertical
                ? 0.377
                : 0.397
            : duo || vertical
              ? Math.max(0.195, (H - document.getElementById('car-panels').offsetHeight + 52) / 2 / H)
              : 0.48;
        cam.setViewOffset(W, H, W * (0.5 - cx), H * (0.5 - cy), W, H);
        cam.updateProjectionMatrix();
        motes.rotation.y = time * 0.081;
        beams.forEach((b, i) => (b.rotation.z = Math.sin(time * 0.57 + i * 1.71) * 0.38));
        stages.forEach(({ stage, kart, disc, rev, start }, i) => {
            stage.position.x = duo ? ((i ? 1 : -1) * 0.25 * aspect * 4.89) / size : 0;
            kart.root.rotation.y =
                (i ? 1 : -1) * (title ? 0.73 + 0.21 * Math.sin(time * 0.54) : 0.78 + (time - start) * 0.37);
            disc.rotation.y = -time * 0.24;
            kart.animate(time, dt, 0.17 * Math.sin(time * 2), 0, rev > 0, 0, false, false, 0, 0);
            stages[i].rev -= dt;
        });
        renderer.shadowMap.autoUpdate = true;
        pass.draw(renderer, scene, cam, 0, W, H);
    }
    return {
        init,
        dispose() {
            clear();
            disposeTree(scene, keep);
        },
        render,
        rev(i) {
            stages[i].rev = 0.39;
        },
    };
}
