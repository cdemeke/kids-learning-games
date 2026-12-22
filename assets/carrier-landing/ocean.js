// The sea: a camera-centred radial grid out to the horizon, Gerstner swell from
// the same numbers the sim uses, scrolling wind ripples, sky reflection, glitter,
// foam, the ship's wake and the ship's own reflection and shadow.
import * as T from '../karts/vendor/three.module.min.js';
import { SKY_GLSL } from './sky.js';
import { waterNormalTexture, foamTexture } from './textures.js';

const WAVES = 6;

const VERT = /* glsl */`
uniform vec4 uWave[${WAVES}];   // dir x, dir z, k, amplitude
uniform vec2 uWaveB[${WAVES}];  // omega, steepness
uniform float uTime, uShipSpeed;
varying vec3 vWorld;
varying vec2 vBase;
varying float vCrest;

void main() {
    vec3 p = vec3(position.x + cameraPosition.x, 0.0, position.z + cameraPosition.z);
    float r = length(position.xz);
    vec2 base = p.xz;
    vec2 q = vec2(base.x, base.y - uShipSpeed * uTime);
    float height = 0.0;
    vec2 slide = vec2(0.0);
    for (int i = 0; i < ${WAVES}; i++) {
        vec4 w = uWave[i];
        float len = 6.2831853 / w.z;
        float fade = 1.0 - smoothstep(len * 7.0, len * 16.0, r);
        if (fade <= 0.0) continue;
        float f = w.z * dot(w.xy, q) - uWaveB[i].x * uTime;
        height += fade * w.w * sin(f);
        slide += fade * uWaveB[i].y * w.w * w.xy * cos(f);
    }
    p.x += slide.x;
    p.z += slide.y;
    p.y = height;
    vBase = base;
    vCrest = height;
    vWorld = p;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

const FRAG = /* glsl */`
precision highp float;
uniform vec4 uWave[${WAVES}];
uniform vec2 uWaveB[${WAVES}];
uniform float uTime, uShipSpeed, uSea, uSunPower, uShipHeave, uFoamAmount, uLights;
uniform vec3 uDeep, uScatter;
uniform vec4 uPlane;          // x, y, z, visible
uniform vec4 uSplash;         // x, z, seconds since, on
uniform sampler2D uNormalMap, uFoamMap;
varying vec3 vWorld;
varying vec2 vBase;
varying float vCrest;
${SKY_GLSL}

vec2 rot(vec2 p, float a) {
    float c = cos(a), s = sin(a);
    return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

// Slopes from one rotated, scrolling ripple layer.
vec2 ripple(vec2 p, float angle, float scale, vec2 drift) {
    vec2 uv = rot(p, angle) / scale + drift * uTime;
    vec3 n = texture2D(uNormalMap, uv).xyz * 2.0 - 1.0;
    return rot(n.xy / max(n.z, 0.35), -angle);
}

float sq(float x) { return x * x; }
// 1 below a, 0 above b (smoothstep is undefined with its edges the other way).
float fall(float a, float b, float x) { return 1.0 - smoothstep(a, b, x); }

// Nearest hit on a box, or -1.
float boxHit(vec3 ro, vec3 rd, vec3 mn, vec3 mx) {
    vec3 inv = 1.0 / rd;
    vec3 a = (mn - ro) * inv, b = (mx - ro) * inv;
    vec3 lo = min(a, b), hi = max(a, b);
    float tn = max(max(lo.x, lo.y), lo.z), tf = min(min(hi.x, hi.y), hi.z);
    return (tf > max(tn, 0.0)) ? max(tn, 0.0) : -1.0;
}

float hullHalf(float z) {
    float bow = clamp((z + 90.0) / 36.0, 0.0, 1.0);
    return 11.7 * pow(bow, 0.62);
}

void main() {
    vec3 toEye = cameraPosition - vWorld;
    float dist = length(toEye);
    vec3 V = toEye / dist;
    vec2 q = vec2(vBase.x, vBase.y - uShipSpeed * uTime);   // drifts with the sea
    float foot = max(length(dFdx(q)), length(dFdy(q)));

    // Swell slopes, each wave fading once it is smaller than a few pixels.
    vec2 slope = vec2(0.0);
    float lost = 0.0;
    for (int i = 0; i < ${WAVES}; i++) {
        vec4 w = uWave[i];
        float len = 6.2831853 / w.z;
        float fade = 1.0 - smoothstep(len * 0.12, len * 0.5, foot);
        float f = w.z * dot(w.xy, q) - uWaveB[i].x * uTime;
        float s = w.z * w.w;
        slope += fade * s * cos(f) * w.xy;
        lost += (1.0 - fade) * s * s * 0.5;
    }

    // Wind patches: gusty areas ripple harder, slicks stay smooth.
    float gust = texture2D(uFoamMap, q / 640.0 + vec2(0.0, uTime * 0.0021)).r;
    float gust2 = texture2D(uFoamMap, rot(q, 1.1) / 173.0 - vec2(uTime * 0.004, 0.0)).a;
    float patchy = 0.45 + 1.1 * smoothstep(0.25, 0.75, gust * 0.6 + gust2 * 0.4);
    float strength = patchy * (0.68 + 0.24 * uSea);

    // Silky: the two smallest layers are gentle and die away early.
    float nearFade = 1.0 / (1.0 + dist * 0.006);
    float farFade = 1.0 / (1.0 + dist * 0.0014);
    // The ripples slide past slower than the ship really steams: at full speed
    // their contrast crawls several pixels a frame up close, and reads as flicker.
    vec2 qr = vec2(vBase.x, vBase.y - uShipSpeed * uTime * 0.3);
    vec2 small = ripple(qr, 0.37, 9.5, vec2(0.008, 0.016)) * 0.14
               + ripple(qr, -1.13, 24.0, vec2(-0.007, 0.010)) * 0.25;
    vec2 fine = small * nearFade
              + (ripple(qr, 2.41, 46.0, vec2(0.007, -0.004)) * 0.36
               + ripple(qr, 0.93, 121.0, vec2(-0.003, 0.0035)) * 0.26) * farFade;
    slope += fine * strength;
    // What is too small to draw becomes roughness instead of sparkle.
    lost += ((1.0 - nearFade) * 0.03 + (1.0 - farFade) * 0.03) * strength;

    // Ship-local position (the ship never yaws).
    vec2 s = vWorld.xz;
    float outside = max(max(abs(s.x) - hullHalf(s.y), s.y - 75.2), -90.0 - s.y);

    // Wake: churned water behind the stern, a V off the bow.
    vec4 foamA = texture2D(uFoamMap, q / 23.0);
    vec4 foamB = texture2D(uFoamMap, rot(q, 0.7) / 8.3 + vec2(uTime * 0.013, 0.0));
    float astern = s.y - 74.0;
    float churn = 0.0, foam = 0.0;
    if (astern > 0.0 && astern < 520.0) {
        float wobble = (texture2D(uFoamMap, q / 61.0).a - 0.5) * 7.0;
        float width = 10.0 + astern * 0.075;
        float ax = abs(s.x + wobble * smoothstep(0.0, 40.0, astern));
        float core = fall(width * 0.35, width, ax) * exp(-astern / 135.0);
        float twin = exp(-sq((abs(s.x) - 5.6 - astern * 0.02) / (2.2 + astern * 0.03))) * exp(-astern / 75.0);
        // Drawn out along the way the ship went: long soft streaks, not a smear.
        float bend = wobble * 0.55 + (foamA.a - 0.5) * 3.0;
        float streak = texture2D(uFoamMap, vec2((q.x + bend) / 17.0, q.y / 74.0)).a * 0.6
                     + texture2D(uFoamMap, vec2((q.x - bend) / 7.3 + 0.31, q.y / 26.0)).a * 0.4;
        churn = clamp(core * 0.75 + twin, 0.0, 1.0) * (0.55 + 0.75 * smoothstep(0.25, 0.8, streak));
        float lace = foamB.g * 0.4 + foamA.g * 0.3 + streak * 0.6 - 0.3 + (foamA.a - 0.5) * 0.4;
        // Mostly green water full of air; broken white only close to the stern.
        foam += smoothstep(0.62 - churn * 0.3, 1.1 - churn * 0.3, lace) * smoothstep(0.05, 0.5, churn)
              * mix(0.95, 0.35, smoothstep(8.0, 70.0, astern));
        foam += exp(-astern / 6.0) * fall(7.0, 12.5, abs(s.x)) * smoothstep(0.2, 0.7, foamB.a + foamB.g * 0.4);
    }
    float fromBow = s.y + 89.0;
    if (fromBow > 0.0 && fromBow < 520.0) {
        float arm = 1.5 + min(fromBow, 44.0) * 0.23 + max(fromBow - 44.0, 0.0) * 0.33;
        float w = 0.9 + fromBow * 0.026;
        float e = (abs(s.x) - arm + (foamA.a - 0.5) * 2.0) / w;
        float v = exp(-e * e) * exp(-fromBow / 150.0);
        foam += v * smoothstep(0.35, 0.85, foamB.g + foamA.r * 0.4) * 0.95;
        churn = max(churn, v * 0.4);
        // The arm also stands up as a little wave.
        slope.x += sign(s.x) * e * v * 0.34;
    }
    if (outside > -0.6 && outside < 4.0) {
        float band = exp(-max(outside, 0.0) / (0.75 + foamA.a * 1.2));
        foam += band * smoothstep(0.28, 0.9, foamB.g * 0.7 + foamB.a * 0.5) * 0.95;
        churn = max(churn, band * 0.45);
    }

    // The boil and spreading ring where the plane went in.
    if (uSplash.w > 0.5) {
        vec2 d = vWorld.xz - vec2(uSplash.x, uSplash.y + uShipSpeed * uSplash.z);
        float r = length(d) + (foamA.a - 0.5) * 2.6;
        float reach = 2.5 + 6.5 * (1.0 - exp(-uSplash.z * 1.1));
        float boil = fall(0.0, reach * 0.75, r);
        float ring = exp(-sq((r - reach) / 0.9));
        float fade = exp(-uSplash.z / 7.0);
        float lace = foamB.g * 0.35 + foamA.g * 0.25 + foamA.a * 0.3 + (foamB.a - 0.5) * 0.9 + foamB.b * 0.2;
        foam += fade * (boil * smoothstep(0.2, 0.75, lace + boil * 0.4) + ring * smoothstep(0.4, 0.9, lace + 0.1) * 0.7);
        churn = max(churn, fade * boil);
        slope += normalize(d + 0.001) * cos((r - reach) * 2.4) * exp(-sq((r - reach) / 2.0)) * 0.35 * fade;
    }

    // Whitecaps on the biggest crests of a rough sea.
    float amp = 0.0;
    for (int i = 0; i < ${WAVES}; i++) amp += uWave[i].w;
    float crest = clamp(vCrest / (amp * 0.62), -1.0, 1.0);
    float cap = smoothstep(0.62, 1.0, crest + (gust2 - 0.5) * 0.9 + (foamA.r - 0.5) * 0.5);
    foam += cap * smoothstep(0.45, 0.85, foamB.g + foamA.g * 0.5) * uFoamAmount * fall(200.0, 900.0, dist);

    vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
    float ndv = dot(N, V);
    if (ndv < 0.04) {
        N = normalize(N + V * (0.04 - ndv));
        ndv = max(dot(N, V), 0.001);
    }
    float rough = clamp(0.14 + sqrt(lost) * 1.05 + 0.02 * patchy, 0.14, 0.5);
    // Where the surface turns quicker than the pixels can follow, blur the
    // highlight to match, or it twinkles.
    vec3 nx = dFdx(N), ny = dFdy(N);
    rough = sqrt(rough * rough + min(0.16, (dot(nx, nx) + dot(ny, ny)) * 1.2));

    vec3 R = reflect(-V, N);
    R.y = abs(R.y);
    vec3 Rs = normalize(vec3(R.x, R.y * (1.0 - rough * 0.4) + rough * rough * 0.9 + 0.012, R.z));
    // Water swallows red first, so what it mirrors leans green.
    // Soft reflections: the rougher the water, the blurrier the clouds in it.
    vec3 refl = skyColorBlur(Rs, 1.5 + rough * 9.0) * vec3(0.84, 0.97, 0.95);

    // The hull mirrored in the water, broken up by the ripples.
    vec3 ro = vWorld - vec3(0.0, uShipHeave, 0.0);
    vec3 Rh = normalize(vec3(R.x, max(R.y, 0.02), R.z));
    float hit = boxHit(ro, Rh, vec3(-12.0, -2.0, -80.0), vec3(12.0, 6.3, 75.0));
    float tower = boxHit(ro, Rh, vec3(-9.0, 6.0, -75.0), vec3(9.0, 16.0, -61.0));
    float mirrored = max(step(0.0, hit), step(0.0, tower) * 0.85);
    if (mirrored > 0.0) {
        float t = hit >= 0.0 ? hit : tower;
        float y = ro.y + Rh.y * t;
        vec3 paint = mix(vec3(0.02, 0.008, 0.007), vec3(0.075, 0.082, 0.09), smoothstep(0.9, 1.5, y));
        paint *= (uSunColor * uSunPower * 0.12 + uMid + uHorizon * 0.25) * 1.25;
        paint += vec3(1.0, 0.62, 0.3) * uLights * smoothstep(5.0, 6.2, y) * 0.3;
        refl = mix(refl, paint, mirrored * 0.88);
    }

    float fresnel = 0.02 + (max(1.0 - rough * 1.7, 0.25) - 0.02) * pow(1.0 - ndv, 5.0);

    // Water body: deep teal, lit from the sky, glowing where crests face the sun.
    vec3 L = uSunDir;
    float ndl = max(dot(N, L), 0.0);
    float facing = max(dot(normalize(V.xz), -normalize(L.xz)), 0.0);
    vec3 sunLight = uSunColor * uSunPower;
    vec3 skyLight = uMid + uZenith * 0.6 + uHorizon * 0.25;
    vec3 body = uDeep * (0.6 + skyLight * 2.2 + sunLight * 0.12);
    float through = clamp(0.42 + crest * 0.45, 0.0, 1.0);
    body += uScatter * through * (0.22 + 0.3 * ndl + 0.9 * pow(facing, 3.0) * clamp(1.0 - N.y * N.y, 0.0, 1.0) * 14.0)
          * (sunLight * 0.22 + skyLight * 0.7);
    body += uScatter * pow(ndv, 2.0) * 0.2 * (sunLight * 0.2 + skyLight);
    // Aerated water in the wake is a bright, milky turquoise.
    body = mix(body, vec3(0.072, 0.205, 0.195) * (sunLight * 0.14 + skyLight * 0.9), clamp(churn * 1.15, 0.0, 0.85));

    vec3 color = mix(body, refl, clamp(fresnel * (1.0 - churn * 0.35), 0.0, 1.0));

    // Ship and plane shadows on the water.
    float shade = 0.0;
    vec3 Ls = normalize(vec3(L.x, max(L.y, 0.08), L.z));
    // Ripples break up the edge, and a low sun throws a fainter shadow on water.
    vec3 so = ro + vec3(fine.x, 0.0, fine.y) * 5.0;
    if (boxHit(so, Ls, vec3(-12.2, -2.0, -84.0), vec3(12.2, 6.2, 75.0)) >= 0.0) shade = 0.72;
    else if (boxHit(so, Ls, vec3(-8.0, 6.0, -75.0), vec3(8.0, 15.0, -61.0)) >= 0.0) shade = 0.6;
    shade *= smoothstep(0.02, 0.5, L.y) * 0.6 + 0.4;
    if (uPlane.w > 0.5) {
        vec2 spot = uPlane.xz - L.xz * (uPlane.y / max(L.y, 0.12));
        vec2 d = vWorld.xz - spot;
        float wing = max(abs(d.x) - 4.0, abs(d.y) - 0.8);
        float fus = max(abs(d.x) - 0.6, abs(d.y - 0.6) - 3.2);
        float soft = 0.25 + uPlane.y * 0.028;
        shade = max(shade, (1.0 - smoothstep(-soft, soft, min(wing, fus))) * 0.7 / (1.0 + uPlane.y * 0.012));
    }
    color *= 1.0 - shade * 0.42;

    // Sun glitter.
    vec3 H = normalize(V + L);
    float ndh = max(dot(N, H), 0.0);
    float a = rough * rough + 0.006;
    float den = ndh * ndh * (a * a - 1.0) + 1.0;
    float D = a * a / (3.14159 * den * den);
    float fh = 0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0);
    color += min(D * fh / (4.0 * max(ndv, 0.12)), mix(3.2, 9.0, clamp(uSea - 1.0, 0.0, 1.0))) * sunLight * ndl * (1.0 - shade) * (1.0 - uOvercast * 0.5);

    // Foam is matte and lit like paint.
    foam = clamp(foam, 0.0, 1.0);
    vec3 foamCol = vec3(0.62, 0.68, 0.7) * (sunLight * (0.14 + 0.3 * max(L.y, 0.0)) * (1.0 - shade * 0.7) + skyLight * 0.75);
    color = mix(color, foamCol, foam * 0.9);

    // Deck lamps spill a warm pool round the hull at night.
    color += vec3(1.0, 0.6, 0.28) * uLights * 0.018 * exp(-max(outside, 0.0) / 9.0) * (0.4 + 2.0 * fresnel);

    // Air: blend into exactly the sky colour at the horizon.
    float flatDist = length(toEye.xz);
    float haze = 1.0 - exp(-pow(flatDist * 0.000085, 1.25));
    haze = max(haze, smoothstep(5000.0, 24000.0, flatDist));
    vec3 away = normalize(vec3(-V.x, 0.0, -V.z));
    color = mix(color, skyColor(vec3(away.x, 0.0015, away.z)), haze);

    gl_FragColor = vec4(color, 1.0);
}
`;

// Rings get exponentially wider with distance.
function radialGrid(rings, sectors, near, far) {
    const positions = [0, 0, 0];
    const index = [];
    for (let i = 0; i < rings; i++) {
        const r = near * Math.pow(far / near, i / (rings - 1));
        for (let j = 0; j < sectors; j++) {
            const a = ((j + (i % 2) * 0.5) / sectors) * Math.PI * 2;
            positions.push(Math.cos(a) * r, 0, Math.sin(a) * r);
        }
    }
    const id = (i, j) => 1 + i * sectors + (j % sectors);
    for (let j = 0; j < sectors; j++) index.push(0, id(0, j + 1), id(0, j));
    for (let i = 0; i < rings - 1; i++)
        for (let j = 0; j < sectors; j++) {
            index.push(id(i, j), id(i, j + 1), id(i + 1, j));
            index.push(id(i + 1, j), id(i, j + 1), id(i + 1, j + 1));
        }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    g.setIndex(index);
    return g;
}

export function createOcean(skyUniforms, quality) {
    const uniforms = {
        ...skyUniforms,
        uWave: { value: Array.from({ length: WAVES }, () => new T.Vector4()) },
        uWaveB: { value: Array.from({ length: WAVES }, () => new T.Vector2()) },
        uTime: { value: 0 },
        uShipSpeed: { value: 4.5 },
        uSea: { value: 1 },
        uSunPower: { value: 3 },
        uShipHeave: { value: 0 },
        uFoamAmount: { value: 0 },
        uLights: { value: 0 },
        uDeep: { value: new T.Vector3() },
        uScatter: { value: new T.Vector3() },
        uPlane: { value: new T.Vector4() },
        uSplash: { value: new T.Vector4() },
        uNormalMap: { value: waterNormalTexture(quality === 'low' ? 256 : 512) },
        uFoamMap: { value: foamTexture(quality === 'low' ? 256 : 512) }
    };
    const material = new T.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, fog: false, toneMapped: false });
    const mesh = new T.Mesh(new T.BufferGeometry(), material);
    mesh.frustumCulled = false;

    function setQuality(tier) {
        const [rings, sectors] = tier === 'high' ? [250, 420] : tier === 'medium' ? [160, 260] : [110, 180];
        mesh.geometry.dispose();
        mesh.geometry = radialGrid(rings, sectors, 2.5, 32000);
    }
    setQuality(quality);

    function setLook(look, waves, mission) {
        waves.forEach((w, i) => {
            uniforms.uWave.value[i].set(w.dx, w.dz, w.k, w.amp);
            uniforms.uWaveB.value[i].set(w.omega, w.steep);
        });
        uniforms.uSea.value = mission.sea;
        uniforms.uSunPower.value = look.sunPower;
        uniforms.uDeep.value.set(...look.deep);
        uniforms.uScatter.value.set(...look.scatter);
        uniforms.uFoamAmount.value = Math.max(0.04, Math.min(1, (mission.sea - 1) * 0.75));
        uniforms.uLights.value = look.night;
    }

    return {
        mesh,
        setQuality,
        setLook,
        forget() {
            mesh.geometry = mesh.geometry.clone();
        },
        // Foam left where something hit the water; age null removes it.
        splash(x, z, age) {
            if (age === null) uniforms.uSplash.value.w = 0;
            else uniforms.uSplash.value.set(x, z, age, 1);
        },
        update(time, shipHeave, plane) {
            uniforms.uTime.value = time;
            uniforms.uShipHeave.value = shipHeave;
            if (plane) uniforms.uPlane.value.set(plane.x, plane.y, plane.z, 1);
            else uniforms.uPlane.value.w = 0;
        }
    };
}
