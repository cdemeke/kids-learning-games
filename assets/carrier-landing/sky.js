// The sky: gradient scattering, sun, baked cirrus and a contrail. The ocean and
// the environment map sample exactly the same function, so reflections and the
// horizon always agree with what is overhead.
import * as T from '../karts/vendor/three.module.min.js';

const v3 = (a) => new T.Vector3(...a);
const dirFrom = (azimuth, elevation) => {
    const a = (azimuth * Math.PI) / 180, e = (elevation * Math.PI) / 180;
    return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
};

// One look per mission. Colours are linear light, before tone mapping.
export const LOOKS = {
    calm: {
        sun: dirFrom(-68, 33), sunColor: [1.0, 0.9, 0.76], sunPower: 3.6, disc: 30,
        zenith: [0.0095, 0.025, 0.064], mid: [0.056, 0.135, 0.285], horizon: [0.35, 0.54, 0.8], haze: [0.45, 0.65, 0.92],
        glow: [0.42, 0.4, 0.38],
        cloudLit: [0.66, 0.68, 0.76], cloudShade: [0.26, 0.32, 0.46], cirrus: 0.38, overcast: 0, contrail: 0.42,
        deep: [0.006, 0.027, 0.031], scatter: [0.017, 0.088, 0.083],
        ambient: 1.35, exposure: 1.02, fog: 0.00005, night: 0, seed: 1.7
    },
    golden: {
        sun: dirFrom(-48, 9.5), sunColor: [1.0, 0.56, 0.24], sunPower: 4.2, disc: 36,
        zenith: [0.025, 0.05, 0.135], mid: [0.17, 0.2, 0.34], horizon: [0.95, 0.52, 0.27], haze: [0.92, 0.5, 0.3],
        glow: [1.5, 0.7, 0.24],
        cloudLit: [1.25, 0.6, 0.34], cloudShade: [0.24, 0.2, 0.32], cirrus: 0.62, overcast: 0, contrail: 0.45,
        deep: [0.012, 0.028, 0.032], scatter: [0.048, 0.09, 0.07],
        ambient: 0.95, exposure: 0.98, fog: 0.00007, night: 0, seed: 4.2
    },
    crosswind: {
        sun: dirFrom(58, 44), sunColor: [1.0, 0.94, 0.85], sunPower: 3.6, disc: 30,
        zenith: [0.018, 0.058, 0.16], mid: [0.09, 0.24, 0.48], horizon: [0.46, 0.57, 0.7], haze: [0.55, 0.61, 0.69],
        glow: [0.4, 0.36, 0.3],
        cloudLit: [0.86, 0.88, 0.93], cloudShade: [0.3, 0.38, 0.54], cirrus: 0.8, overcast: 0, contrail: 0.3,
        deep: [0.004, 0.031, 0.045], scatter: [0.014, 0.105, 0.108],
        ambient: 1.05, exposure: 1.0, fog: 0.00006, night: 0, seed: 9.4
    },
    rolling: {
        // Storm light: a low dark ceiling with one bright break off the bow.
        sun: dirFrom(-30, 17), sunColor: [1.0, 0.9, 0.75], sunPower: 2.9, disc: 0,
        zenith: [0.028, 0.04, 0.062], mid: [0.062, 0.082, 0.115], horizon: [0.21, 0.25, 0.295], haze: [0.22, 0.255, 0.29],
        glow: [0.28, 0.23, 0.17], gap: 1,
        cloudLit: [0.27, 0.31, 0.36], cloudShade: [0.022, 0.03, 0.048], cirrus: 0.2, overcast: 0.97, contrail: 0,
        deep: [0.006, 0.024, 0.028], scatter: [0.022, 0.07, 0.064],
        ambient: 0.95, exposure: 1.1, fog: 0.00016, night: 0, seed: 2.9
    },
    night: {
        sun: dirFrom(-28, 27), sunColor: [0.55, 0.68, 0.95], sunPower: 0.75, disc: 5,
        zenith: [0.0018, 0.0036, 0.0105], mid: [0.005, 0.01, 0.026], horizon: [0.016, 0.028, 0.052], haze: [0.018, 0.03, 0.054],
        glow: [0.028, 0.04, 0.065],
        cloudLit: [0.045, 0.062, 0.098], cloudShade: [0.006, 0.01, 0.022], cirrus: 0.5, overcast: 0, contrail: 0,
        deep: [0.0008, 0.004, 0.008], scatter: [0.001, 0.008, 0.012],
        ambient: 1.3, exposure: 1.35, fog: 0.00007, night: 1, seed: 6.3
    }
};

export function createSkyUniforms() {
    return {
        uSunDir: { value: new T.Vector3(0, 1, 0) },
        uSunColor: { value: new T.Vector3() },
        uDisc: { value: 30 },
        uZenith: { value: new T.Vector3() },
        uMid: { value: new T.Vector3() },
        uHorizon: { value: new T.Vector3() },
        uHaze: { value: new T.Vector3() },
        uGlow: { value: new T.Vector3() },
        uCloudLit: { value: new T.Vector3() },
        uCloudShade: { value: new T.Vector3() },
        uCirrus: { value: 1 },
        uOvercast: { value: 0 },
        uContrail: { value: 1 },
        uNight: { value: 0 },
        uCloudDrift: { value: 0 },
        uGap: { value: 0 },
        uCloudTex: { value: null }
    };
}

export const SKY_GLSL = /* glsl */`
uniform vec3 uSunDir, uSunColor, uZenith, uMid, uHorizon, uHaze, uGlow, uCloudLit, uCloudShade;
uniform float uCirrus, uOvercast, uContrail, uNight, uCloudDrift, uDisc, uGap;
uniform sampler2D uCloudTex;

vec3 skyGradient(vec3 d) {
    float h = clamp(d.y, 0.0, 1.0);
    vec3 c = mix(uHorizon, uMid, pow(smoothstep(0.0, 0.27, h), 0.8));
    c = mix(c, uZenith, smoothstep(0.12, 0.58, h));
    c = mix(c, uHaze, exp(-h * 24.0) * 0.75);
    float mu = max(dot(d, uSunDir), 0.0);
    c += uGlow * (pow(mu, 5.0) * 0.14 + pow(mu, 40.0) * 0.25 + pow(mu, 500.0) * 1.1);
    return c;
}

// lod: how blurred the clouds should be (0 for the sky itself).
vec3 skyColorBlur(vec3 d, float lod) {
    vec3 c = skyGradient(d);
    float az = atan(d.x, -d.z) * 0.15915494 + 0.5 + uCloudDrift;
    float el = sqrt(clamp(d.y, 0.0, 1.0));
    vec4 cl = textureLod(uCloudTex, vec2(az, el), lod);
    float mu = max(dot(d, uSunDir), 0.0);
    float forward = pow(mu, 6.0);
    // Heavy cloud first, high wisps on top of it.
    vec3 deckCol = mix(uCloudShade, uCloudLit, smoothstep(0.2, 0.85, cl.b));
    float cover = uOvercast * smoothstep(0.0, 0.05, d.y);
    c = mix(c, deckCol, cover * (0.55 + 0.45 * smoothstep(0.15, 0.7, cl.b)));
    // A ragged break in the storm, under the sun.
    if (uGap > 0.0) {
        float toward = max(dot(normalize(d.xz + 1e-5), normalize(uSunDir.xz + 1e-5)), 0.0);
        float tall = (d.y - 0.09) / 0.085;
        float shape = pow(toward, 7.0) * exp(-tall * tall);
        float hole = smoothstep(0.28, 0.8, shape + (0.55 - cl.b) * 0.75) * smoothstep(0.0, 0.3, shape);
        c = mix(c, uSunColor * 1.15, uGap * hole * smoothstep(0.004, 0.03, d.y));
        c += uSunColor * uGap * shape * 0.14;
    }
    vec3 wisp = mix(uCloudShade, uCloudLit, clamp(0.55 + cl.b * 0.6, 0.0, 1.0)) + uGlow * forward * 0.35;
    c = mix(c, wisp, clamp(cl.r * uCirrus, 0.0, 0.92));
    c = mix(c, uCloudLit * 1.12 + uGlow * forward * 0.3, clamp(cl.g * uContrail, 0.0, 0.9));
    return c;
}

vec3 skyColor(vec3 d) {
    return skyColorBlur(d, 0.0);
}
`;

const DOME_VERT = /* glsl */`
varying vec3 vDir;
void main() {
    vDir = position;
    vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
    gl_Position = p.xyww;
}
`;

const DOME_FRAG = /* glsl */`
precision highp float;
varying vec3 vDir;
uniform float uEnv;
uniform vec3 uBelow;
${SKY_GLSL}

float hash13(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
}

void main() {
    vec3 d = normalize(vDir);
    vec3 c = skyColor(vec3(d.x, max(d.y, 0.0), d.z));
    if (uEnv > 0.5) {
        c = mix(c, uBelow, 1.0 - smoothstep(-0.12, 0.0, d.y));
    } else if (d.y > 0.0) {
        float mu = dot(d, uSunDir);
        float disc = smoothstep(0.99996, 0.999985, mu);
        if (uNight > 0.5) {
            // Moon: a soft-edged face with darker seas.
            disc = smoothstep(0.999900, 0.999935, mu);
            vec3 q = d * 260.0;
            float mare = hash13(floor(q * 0.9)) * 0.25 + hash13(floor(q * 2.3)) * 0.12;
            c = mix(c, uSunColor * uDisc * (0.75 - mare), disc);
            vec3 cell = floor(d * 420.0);
            float s = hash13(cell);
            if (s > 0.9965) {
                vec3 f = fract(d * 420.0) - 0.5;
                c += vec3(0.7, 0.8, 1.0) * (1.0 - smoothstep(0.02, 0.3, length(f))) * (s - 0.9965) * 260.0 * smoothstep(0.02, 0.25, d.y);
            }
        } else {
            c += uSunColor * uDisc * disc;
        }
    }
    gl_FragColor = vec4(c, 1.0);
}
`;

const BAKE_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform float uSeed, uOver;

float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p, int oct) {
    float s = 0.0, a = 0.5, n = 0.0;
    mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
    for (int i = 0; i < 8; i++) {
        if (i >= oct) break;
        s += a * noise(p);
        n += a;
        p = m * p + 13.1;
        a *= 0.55;
    }
    return s / n;
}
float segment(vec2 p, vec2 a, vec2 b, out float t) {
    vec2 pa = p - a, ba = b - a;
    t = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * t);
}

void main() {
    float az = (vUv.x - 0.5) * 6.2831853;
    float y = vUv.y * vUv.y;
    float r = sqrt(max(0.0, 1.0 - y * y));
    vec3 d = vec3(sin(az) * r, y, -cos(az) * r);
    vec2 p = d.xz / (d.y + 0.085);

    // Cirrus: long combed streaks, warped so they curl and never line up.
    float ca = 0.62, sa = sin(ca), co = cos(ca);
    vec2 q = mat2(co, -sa, sa, co) * p;
    vec2 warp = vec2(fbm(q * 0.55 + uSeed, 4), fbm(q * 0.55 + uSeed + 7.3, 4)) - 0.5;
    vec2 s1 = q * vec2(0.34, 1.6) + warp * vec2(0.55, 1.35);
    float body = fbm(s1 + uSeed * 3.1, 6);
    float combed = fbm(q * vec2(0.8, 8.0) + warp * vec2(1.1, 3.8) + uSeed, 6);
    float patches = smoothstep(0.46, 0.72, fbm(q * vec2(0.2, 0.34) + uSeed * 5.0, 4));
    float cirrus = smoothstep(0.42, 0.9, body) * (0.2 + 0.7 * smoothstep(0.34, 0.84, combed)) * patches;
    // Fine dappled puffs in a couple of places.
    float dapple = smoothstep(0.55, 0.8, fbm(q * 5.5 + warp * 4.0, 5)) * smoothstep(0.58, 0.75, fbm(q * 0.6 + 31.0 + uSeed, 3));
    cirrus = max(cirrus, dapple * 0.36);
    // A thin veil low over the sea.
    float veil = smoothstep(0.5, 0.75, fbm(vec2(az * 2.6 + sin(az) * 1.3, d.y * 38.0) + uSeed, 5));
    cirrus += veil * 0.3 * smoothstep(0.012, 0.045, d.y) * (1.0 - smoothstep(0.07, 0.17, d.y));
    cirrus *= smoothstep(0.008, 0.07, d.y);

    // Contrail high on the left, older end wider and broken up.
    float t;
    float dist = segment(p, vec2(-1.02, -1.42), vec2(-1.5, -3.35), t);
    float rough = fbm(p * 26.0, 4);
    float width = mix(0.018, 0.05, 1.0 - t) * (0.6 + rough * 0.9);
    float off = (dist + (fbm(p * 7.0, 3) - 0.5) * 0.02) / width;
    float trail = exp(-off * off);
    trail *= smoothstep(0.0, 0.3, 1.0 - t) * 0.35 + 0.55 + rough * 0.2;
    trail *= (1.0 - smoothstep(0.93, 1.0, t)) * smoothstep(0.0, 0.25, t);

    // Stratus structure (only shows when the look is overcast).
    float big = fbm(p * 0.55 + warp * 1.6 + uSeed, 6);
    float fine = fbm(p * 2.2 + warp * 3.0 - uSeed, 5);
    float stratus = clamp((big - 0.5) * 2.3 + (fine - 0.5) * 0.8 + 0.5, 0.0, 1.0);
    stratus = mix(0.55, stratus, smoothstep(0.015, 0.14, d.y));
    float shade = mix(clamp((body - 0.45) * 2.0, 0.0, 1.0), stratus, step(0.5, uOver));

    gl_FragColor = vec4(clamp(cirrus, 0.0, 1.0), clamp(trail, 0.0, 1.0), shade, 1.0);
}
`;

const domeMaterial = (uniforms, env) => new T.ShaderMaterial({
    uniforms: { ...uniforms, uEnv: { value: env ? 1 : 0 }, uBelow: { value: new T.Vector3() } },
    vertexShader: DOME_VERT,
    fragmentShader: DOME_FRAG,
    side: T.BackSide,
    depthWrite: false,
    toneMapped: false,
    fog: false
});

// env: whether to build the reflection map, which needs half-float targets.
export function createSky(renderer, uniforms, cloudSize = 4096, env = true) {
    const geometry = new T.SphereGeometry(1, 48, 24);
    const dome = new T.Mesh(geometry, domeMaterial(uniforms, false));
    dome.frustumCulled = false;
    dome.renderOrder = 50; // after the opaque scene, so covered sky costs nothing

    const envScene = new T.Scene();
    const envDome = new T.Mesh(geometry, domeMaterial(uniforms, true));
    envDome.scale.setScalar(10);
    envDome.frustumCulled = false;
    envScene.add(envDome);

    const cloudTarget = new T.WebGLRenderTarget(cloudSize, cloudSize / 4, {
        depthBuffer: false, magFilter: T.LinearFilter, minFilter: T.LinearMipmapLinearFilter, generateMipmaps: true
    });
    cloudTarget.texture.wrapS = T.RepeatWrapping;
    uniforms.uCloudTex.value = cloudTarget.texture;

    const bakeMaterial = new T.ShaderMaterial({
        uniforms: { uSeed: { value: 1 }, uOver: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: BAKE_FRAG,
        depthTest: false,
        depthWrite: false
    });
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), bakeMaterial);
    quad.frustumCulled = false;
    const bakeScene = new T.Scene();
    bakeScene.add(quad);
    const bakeCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    let pmrem = env ? new T.PMREMGenerator(renderer) : null;
    let envTarget = null;

    function setLook(look) {
        uniforms.uSunDir.value.copy(v3(look.sun)).normalize();
        uniforms.uSunColor.value.copy(v3(look.sunColor));
        uniforms.uDisc.value = look.disc;
        uniforms.uZenith.value.copy(v3(look.zenith));
        uniforms.uMid.value.copy(v3(look.mid));
        uniforms.uHorizon.value.copy(v3(look.horizon));
        uniforms.uHaze.value.copy(v3(look.haze));
        uniforms.uGlow.value.copy(v3(look.glow));
        uniforms.uCloudLit.value.copy(v3(look.cloudLit));
        uniforms.uCloudShade.value.copy(v3(look.cloudShade));
        uniforms.uCirrus.value = look.cirrus;
        uniforms.uOvercast.value = look.overcast;
        uniforms.uContrail.value = look.contrail;
        uniforms.uNight.value = look.night;
        uniforms.uGap.value = look.gap || 0;

        bakeMaterial.uniforms.uSeed.value = look.seed;
        bakeMaterial.uniforms.uOver.value = look.overcast;
        const previous = renderer.getRenderTarget();
        renderer.setRenderTarget(cloudTarget);
        renderer.render(bakeScene, bakeCamera);

        const sea = envDome.material.uniforms.uBelow.value;
        sea.copy(v3(look.deep)).multiplyScalar(1.4)
            .addScaledVector(v3(look.horizon), 0.09)
            .addScaledVector(v3(look.scatter), 0.35);
        if (pmrem) {
            envTarget?.dispose();
            envTarget = pmrem.fromScene(envScene, 0, 0.1, 100);
        }
        renderer.setRenderTarget(previous);
        return envTarget ? envTarget.texture : null;
    }

    // After a lost context: start again without deleting what no longer exists.
    function forget() {
        if (pmrem) pmrem = new T.PMREMGenerator(renderer);
        envTarget = null;
    }

    return { dome, setLook, forget };
}
