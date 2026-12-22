// HDR render with MSAA, soft bloom, ACES tone mapping, a cool grade, vignette,
// a little film grain, and sRGB output.
import * as T from '../karts/vendor/three.module.min.js';

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const DOWN = /* glsl */`
uniform sampler2D uMap;
uniform vec2 uTexel;
uniform float uThreshold;
varying vec2 vUv;
vec3 tap(vec2 o) { return min(texture2D(uMap, vUv + o * uTexel).rgb, vec3(40.0)); }
void main() {
    vec3 c = tap(vec2(0.0)) * 0.5
        + (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) * 0.125;
    if (uThreshold > 0.0) {
        float l = max(c.r, max(c.g, c.b));
        c *= max(l - uThreshold, 0.0) / max(l, 0.001);
    }
    gl_FragColor = vec4(c, 1.0);
}
`;

const UP = /* glsl */`
uniform sampler2D uMap;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
    vec3 c = texture2D(uMap, vUv).rgb * 4.0;
    c += (texture2D(uMap, vUv + vec2(uTexel.x, 0.0)).rgb + texture2D(uMap, vUv - vec2(uTexel.x, 0.0)).rgb
        + texture2D(uMap, vUv + vec2(0.0, uTexel.y)).rgb + texture2D(uMap, vUv - vec2(0.0, uTexel.y)).rgb) * 2.0;
    c += texture2D(uMap, vUv + uTexel).rgb + texture2D(uMap, vUv - uTexel).rgb
        + texture2D(uMap, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture2D(uMap, vUv - vec2(uTexel.x, -uTexel.y)).rgb;
    gl_FragColor = vec4(c / 16.0, 1.0);
}
`;

const COMPOSITE = /* glsl */`
precision highp float;
uniform sampler2D uScene, uBloom;
uniform float uExposure, uBloomAmount, uTime, uVignette, uGrain, uFlash;
uniform vec2 uTexel;
varying vec2 vUv;

vec3 aces(vec3 v) {
    const mat3 inM = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
    const mat3 outM = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
    v = inM * v;
    vec3 a = v * (v + 0.0245786) - 0.000090537;
    vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
    return clamp(outM * (a / b), 0.0, 1.0);
}
float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}

void main() {
    vec2 centred = vUv - 0.5;
    vec3 c = texture2D(uScene, vUv).rgb;
    c += texture2D(uBloom, vUv).rgb * uBloomAmount;
    c *= uExposure / 0.6;
    c = aces(c);

    // Teal in the shadows, a touch of warmth up top.
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c *= mix(vec3(0.93, 1.02, 1.07), vec3(1.02, 1.0, 0.975), smoothstep(0.02, 0.55, l));
    c = mix(vec3(l), c, 0.88);
    c = max(c, 0.0);

    float v = 1.0 - smoothstep(0.22, 0.95, length(centred * vec2(1.0, 0.92)));
    c *= mix(1.0 - uVignette, 1.0, v);

    // sRGB, then grain.
    c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    float g = hash(gl_FragCoord.xy + fract(uTime * 7.13) * 431.0) - 0.5;
    c += g * uGrain;
    c += uFlash;
    gl_FragColor = vec4(c, 1.0);
}
`;

// hdr: whether this device can draw into half-float targets. Without them the
// scene goes into an sRGB byte target instead, and there is no bloom.
export function createPost(renderer, hdr = true) {
    const quadGeometry = new T.BufferGeometry();
    quadGeometry.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    quadGeometry.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    const quad = new T.Mesh(quadGeometry);
    quad.frustumCulled = false;
    const flat = new T.Scene();
    flat.add(quad);
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const pass = (fragmentShader, uniforms, extra = {}) => new T.ShaderMaterial({
        uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...extra
    });
    const down = pass(DOWN, { uMap: { value: null }, uTexel: { value: new T.Vector2() }, uThreshold: { value: 0 } });
    const up = pass(UP, { uMap: { value: null }, uTexel: { value: new T.Vector2() } }, { blending: T.AdditiveBlending, transparent: true });
    const composite = pass(COMPOSITE, {
        uScene: { value: null }, uBloom: { value: null }, uExposure: { value: 1 }, uBloomAmount: { value: 0.06 },
        uTime: { value: 0 }, uVignette: { value: 0.3 }, uGrain: { value: 0.022 }, uFlash: { value: 0 }, uTexel: { value: new T.Vector2() }
    });

    let target = null, mips = [], samples = 4;
    const options = {
        type: hdr ? T.HalfFloatType : T.UnsignedByteType, colorSpace: hdr ? T.NoColorSpace : T.SRGBColorSpace,
        magFilter: T.LinearFilter, minFilter: T.LinearFilter, depthBuffer: false
    };
    const black = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    black.needsUpdate = true;

    function setSize(width, height, msaa) {
        samples = msaa;
        target?.dispose();
        mips.forEach((m) => m.dispose());
        target = new T.WebGLRenderTarget(width, height, { ...options, depthBuffer: true, samples });
        mips = [];
        let w = width, h = height;
        for (let i = 0; hdr && i < 6 && Math.min(w, h) > 8; i++) {
            w = Math.max(1, w >> 1);
            h = Math.max(1, h >> 1);
            mips.push(new T.WebGLRenderTarget(w, h, options));
        }
    }

    function draw(material, to) {
        quad.material = material;
        renderer.setRenderTarget(to);
        renderer.render(flat, camera);
    }

    return {
        setSize,
        // After a lost context the old targets are gone already: drop them
        // without asking the new context to delete them.
        forget() {
            target = null;
            mips = [];
        },
        uniforms: composite.uniforms,
        render(scene, view, time) {
            renderer.setRenderTarget(target);
            renderer.clear();
            renderer.render(scene, view);
            renderer.autoClear = false;
            let source = target;
            mips.forEach((mip, i) => {
                down.uniforms.uMap.value = source.texture;
                down.uniforms.uTexel.value.set(1 / source.width, 1 / source.height);
                down.uniforms.uThreshold.value = i === 0 ? 1.25 : 0;
                draw(down, mip);
                source = mip;
            });
            for (let i = mips.length - 1; i > 0; i--) {
                up.uniforms.uMap.value = mips[i].texture;
                up.uniforms.uTexel.value.set(1 / mips[i].width, 1 / mips[i].height);
                draw(up, mips[i - 1]);
            }
            composite.uniforms.uScene.value = target.texture;
            composite.uniforms.uBloom.value = mips[0]?.texture ?? black;
            composite.uniforms.uTime.value = time;
            draw(composite, null);
            renderer.autoClear = true;
        }
    };
}
