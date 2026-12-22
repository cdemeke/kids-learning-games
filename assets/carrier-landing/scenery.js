// Things far away: a hazy headland with a lighthouse and harbour buildings, and
// a few small boats bobbing on the swell.
import * as T from '../karts/vendor/three.module.min.js';
import { Builder, skin, cap } from './geo.js';
import { rng, perlin } from './textures.js';
import { SKY_GLSL } from './sky.js';

const L = window.CarrierLogic;

function headland(seed, length, height, depth) {
    const random = rng(seed);
    const rows = [];
    const N = 150, M = 18;
    for (let i = 0; i <= N; i++) {
        const u = i / N;
        const x = (u - 0.5) * length;
        const ends = Math.min(1, u * 9) * Math.min(1, (1 - u) * 14);
        const hill = 0.12
            + 0.7 * Math.exp(-(((u - 0.68) / 0.13) ** 2))
            + 0.3 * Math.exp(-(((u - 0.36) / 0.1) ** 2))
            + perlin(u * 13, 1.5) * 0.11 + perlin(u * 41, 7.5) * 0.06 + perlin(u * 120, 3.5) * 0.025;
        const h = Math.max(2, hill * height * ends);
        const row = [];
        for (let j = 0; j <= M; j++) {
            const v = j / M;
            const lump = 1 + perlin(u * 30 + 3, v * 7) * 0.3 + (random() - 0.5) * 0.07;
            const y = -3 + Math.sin(v * Math.PI) ** 0.6 * h * lump;
            row.push([x + perlin(v * 5, u * 9) * 25, y, (v - 0.5) * depth * (0.3 + 0.7 * ends)]);
        }
        rows.push(row);
    }
    return skin(rows, (i, j) => [i / N, j / M], { flip: true });
}

export function createScenery(skyUniforms) {
    const root = new T.Group();

    // Distance does the colouring: dark land washed with the air in front of it.
    const hazeMaterial = (color, amount, lamp = 0) => new T.ShaderMaterial({
        uniforms: {
            ...skyUniforms,
            uColor: { value: new T.Color(color) },
            uHazeAmount: { value: amount },
            uLamp: { value: lamp },
            uLights: { value: 0 }
        },
        vertexShader: `
            varying vec3 vWorld; varying vec3 vN;
            void main() {
                vec4 w = modelMatrix * vec4(position, 1.0);
                vWorld = w.xyz;
                vN = normalize(mat3(modelMatrix) * normal);
                gl_Position = projectionMatrix * viewMatrix * w;
            }`,
        fragmentShader: `
            precision highp float;
            uniform vec3 uColor; uniform float uHazeAmount, uLamp, uLights;
            varying vec3 vWorld; varying vec3 vN;
            ${SKY_GLSL}
            float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
            void main() {
                vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
                float mottle = 0.75 + 0.5 * h21(floor(vWorld.xy / 14.0)) * 0.6 + 0.2 * h21(floor(vWorld.zy / 5.0));
                vec3 lit = uColor * mottle * (uSunColor * max(dot(n, uSunDir), 0.0) * (1.0 - uOvercast * 0.7) * 1.6 + uMid * 1.3 + uHorizon * 0.35);
                vec3 v = normalize(vWorld - cameraPosition);
                vec3 air = skyColor(normalize(vec3(v.x, 0.004 + max(v.y, 0.0), v.z)));
                float low = 1.0 - smoothstep(0.0, 140.0, vWorld.y);
                vec3 c = mix(lit, air, clamp(uHazeAmount + low * 0.09, 0.0, 1.0));
                c += vec3(1.0, 0.72, 0.36) * uLamp * uLights * 3.0;
                gl_FragColor = vec4(c, 1.0);
            }`,
        side: T.DoubleSide,
        toneMapped: false
    });
    const materials = {
        land: hazeMaterial(0x223028, 0.55),
        far: hazeMaterial(0x26343a, 0.72),
        town: hazeMaterial(0xa9a59a, 0.56),
        dark: hazeMaterial(0x24282c, 0.5),
        lamp: hazeMaterial(0x8a8478, 0.36, 1),
        hullWhite: hazeMaterial(0xc9ccc8, 0.16),
        hullDark: hazeMaterial(0x23303c, 0.16),
        hullRed: hazeMaterial(0x7d2a20, 0.16),
        buoy: hazeMaterial(0xc04a18, 0.12)
    };

    /* ---- the island off to the left ---- */
    const island = new T.Group();
    island.position.set(-2350, 0, -3300);
    island.rotation.y = 0.72;
    island.add(new T.Mesh(headland(12, 1550, 175, 380), materials.land));
    const distant = new T.Mesh(headland(29, 1900, 80, 320), materials.far);
    distant.position.set(-1500, 0, -700);
    island.add(distant);
    const town = new Builder(10);
    const random = rng(58);
    for (let i = 0; i < 46; i++) {
        const x = -560 + random() * 1020, w = 10 + random() * 24, h = 7 + random() ** 2 * 22;
        const y = 4 + random() * 9;
        town.box('town', x, y + h / 2, 185 - random() * 20, w, h, 14, 0);
        if (i % 3 === 0) town.box('dark', x, y + h + 2, 185, w * 1.04, 4, 15, 0);
        if (i % 2 === 0) town.box('lamp', x, y + h * 0.6, 196, 3, 2.4, 1, 0);
    }
    // Lighthouse on the high point.
    town.cyl('town', 290, 140, 30, 9, 46, 10);
    town.cyl('dark', 290, 167, 30, 7, 9, 10);
    town.box('lamp', 290, 166, 39, 6, 5, 2, 0);
    town.build(materials, island, { cast: false, receive: false });
    root.add(island);

    /* ---- boats and buoys ---- */
    const boats = [];
    const boat = (hull, x, z, yaw, size, mast) => {
        const g = new T.Group();
        const b = new Builder(3);
        const stations = [[-5, 0.05], [-3.4, 1.1], [-1, 1.7], [2.5, 1.7], [4.4, 1.5]];
        for (const side of [-1, 1]) {
            const rows = stations.map(([sz, w]) => [[w * side, 1.25, sz], [w * 0.85 * side, 0.4, sz], [w * 0.4 * side, -0.4, sz]]);
            b.add(hull, skin(rows, (i, j) => [i, j]));
        }
        b.add(hull, cap([[1.5, 1.25, 4.4], [1.27, 0.4, 4.4], [0.6, -0.4, 4.4], [-0.6, -0.4, 4.4], [-1.27, 0.4, 4.4], [-1.5, 1.25, 4.4]], true));
        b.add('hullWhite', skin(stations.map(([sz, w]) => [[-w, 1.24, sz], [w, 1.24, sz]]), (i, j) => [i, j]));
        b.box('hullWhite', 0, 2.0, 1.2, 2.2, 1.5, 2.8, 0.2);
        b.box('dark', 0, 2.35, 1.2, 2.3, 0.5, 2.3, 0.05);
        if (mast) {
            b.bar('dark', [0, 1.2, -1], [0, 11, -1], 0.12, 5);
            b.add('hullWhite', cap([[0, 10.6, -0.9], [0, 2.4, -0.9], [0, 2.4, 2.9]]));
        } else {
            b.bar('dark', [0, 2.7, 1.5], [0, 4.6, 1.6], 0.08, 4);
        }
        b.build(materials, g, { cast: false, receive: false });
        g.position.set(x, 0, z);
        g.rotation.y = yaw;
        g.scale.setScalar(size);
        root.add(g);
        boats.push({ g, x, z, phase: x * 0.013 });
    };
    boat('hullDark', -760, -520, 1.1, 1.8, false);
    boat('hullRed', -1210, -1100, -0.5, 1.6, false);
    boat('hullWhite', -610, -1180, 2.0, 1.2, true);
    boat('hullDark', -1750, -900, 1.6, 2.4, false);
    boat('hullWhite', 980, -1500, -2.2, 1.3, true);
    const buoys = new Builder(2);
    for (const [x, z] of [[190, -420], [-260, -760], [620, -950]]) {
        buoys.cyl('buoy', x, 1.0, z, 1.2, 2.2, 10, 0, 0, 0, 0.5);
        buoys.cyl('dark', x, 2.8, z, 0.16, 1.6, 6);
    }
    buoys.build(materials, root, { cast: false, receive: false });

    return {
        root,
        setLights(night) {
            for (const m of Object.values(materials)) m.uniforms.uLights.value = night;
        },
        update(time, waves) {
            for (const b of boats) {
                b.g.position.y = L.waveHeight(waves, b.x, b.z, time) * 0.8;
                b.g.rotation.x = Math.sin(time * 0.9 + b.phase) * 0.035;
                b.g.rotation.z = Math.sin(time * 1.3 + b.phase * 2) * 0.05;
            }
        }
    };
}
