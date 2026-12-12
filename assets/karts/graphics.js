import * as T from './vendor/three.module.min.js';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';

export const pi = Math.PI,
    tau = 2 * pi;
export function mesh(group, geo, material, x = 0, y = 0, z = 0) {
    const m = new T.Mesh(geo, material);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = material.isMeshStandardMaterial && !material.transparent;
    group.add(m);
    return m;
}
export function group(parent, x = 0, y = 0, z = 0) {
    const g = new T.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
}
export const lit = (color, options = {}) => new T.MeshStandardMaterial({ color, ...options });
export const light = (color, intensity = 1) =>
    new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(intensity) });
export const box = (g, m, x, y, z, w, h, d, r = 0) =>
    mesh(g, r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d), m, x, y, z);
export const ball = (g, m, x, y, z, a, b = a, c = a, n = 20) =>
    mesh(g, new T.SphereGeometry(1, n, Math.ceil(n * 0.7)).scale(a, b, c), m, x, y, z);
export const hoop = (g, m, x, y, z, r, t, n = 32) => mesh(g, new T.TorusGeometry(r, t, 7, n), m, x, y, z);
export const rod = (g, m, a, b, r, n = 8) => {
    const start = new T.Vector3(...a),
        end = new T.Vector3(...b),
        center = start.clone().lerp(end, 0.5);
    const o = mesh(g, new T.CylinderGeometry(r, r, start.distanceTo(end), n), m, ...center.toArray());
    o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), end.sub(start).normalize());
    return o;
};
// Collapse rigid pieces, retaining separate pivots for driver, wheels and suspension.
export function batch(g) {
    const buckets = new Map();
    for (const o of g.children)
        if (o.isMesh && !o.isInstancedMesh && !o.isReflector && !o.material.transparent && !o.children.length) {
            if (!buckets.has(o.material)) buckets.set(o.material, []);
            buckets.get(o.material).push(o);
        }
    for (const [m, list] of buckets)
        if (list.length > 1) {
            const parts = list.map((o) => {
                g.remove(o);
                o.updateMatrix();
                const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
                return geo.applyMatrix4(o.matrix);
            });
            mesh(g, mergeGeometries(parts), m);
        }
}
export function disposeTree(root, keep = new Set()) {
    const resources = new Set();
    root.traverse((o) => {
        if (o.isInstancedMesh || o.isReflector) resources.add(o);
        if (o.shadow) resources.add(o.shadow);
        if (o.geometry && !o.isSprite) resources.add(o.geometry);
        for (const m of [o.material].flat())
            if (m) {
                resources.add(m);
                for (const v of Object.values(m)) if (v?.isTexture) resources.add(v);
            }
    });
    for (const item of resources) if (!keep.has(item)) item.dispose();
}

// One HDR buffer recycled sequentially. Blur never samples across the split.
export class FinishPass {
    constructor(high) {
        this.high = high;
        const target = (depthBuffer = false) => new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer });
        this.main = target(true);
        this.a = target();
        this.b = target();
        this.camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), null);
        this.quad.frustumCulled = false;
        const pass = (fragmentShader) =>
            new T.ShaderMaterial({
                depthTest: false,
                depthWrite: false,
                uniforms: {
                    source: { value: null },
                    glow: { value: this.b.texture },
                    stepUV: { value: new T.Vector2() },
                    surge: { value: 0 },
                    time: { value: 0 },
                },
                vertexShader: 'varying vec2 v; void main(){v=uv; gl_Position=vec4(position.xy,0.,1.);}',
                fragmentShader:
                    'varying vec2 v; uniform sampler2D source,glow; uniform vec2 stepUV; uniform float surge,time;\n' +
                    fragmentShader,
            });
        this.extract = pass(`
            vec3 bright(vec2 p){
                vec3 c=texture2D(source,p).rgb;
                return c*smoothstep(1.25,3.5,max(max(c.r,c.g),c.b));
            }
            void main(){
                vec2 d=stepUV, e=vec2(d.x,-d.y);
                gl_FragColor=vec4(.25*(bright(v+d)+bright(v-d)+bright(v+e)+bright(v-e)),1.);
            }`);
        this.blur = pass(`
            void main(){
                vec3 c=texture2D(source,v).rgb*.22;
                for(int i=1;i<=4;i++){
                    vec2 d=stepUV*float(i);
                    c+=(texture2D(source,v-d).rgb+texture2D(source,v+d).rgb)*(.18-.033*float(i));
                }
                gl_FragColor=vec4(c,1.);
            }`);
        this.finish = pass(`
            void main(){
                vec2 p=v-.5;
                vec3 c=texture2D(source,v).rgb+texture2D(glow,v).rgb*.48;
                c*=1.09-.56*dot(p,p);
                if(surge>.001){
                    float sector=floor(atan(p.y,p.x)*64.);
                    float hash=fract(sin(sector*23.17)*4321.7);
                    float streak=smoothstep(.73,1.,fract(hash*47.-time*2.+length(p)*.8));
                    c+=vec3(.55,.84,1.)*surge*smoothstep(.32,.61,length(p))*streak*hash*3.;
                }
                gl_FragColor=vec4(c,1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`);
    }
    draw(renderer, scene, cam, x, w, h, surge = 0, time = 0) {
        const ratio = renderer.getPixelRatio(),
            W = Math.round(w * ratio),
            H = Math.round(h * ratio);
        this.main.setSize(W, H);
        const scale = this.high ? 4 : 6;
        this.a.setSize(Math.ceil(W / scale), Math.ceil(H / scale));
        this.b.setSize(this.a.width, this.a.height);
        renderer.setRenderTarget(this.main);
        renderer.render(scene, cam);
        const run = (m, from, to, dx, dy) => {
            this.quad.material = m;
            m.uniforms.source.value = from.texture;
            m.uniforms.stepUV.value.set(dx / from.width, dy / from.height);
            renderer.setRenderTarget(to);
            if (!to) {
                renderer.setViewport(x, 0, w, h);
                renderer.setScissor(x, 0, w, h);
                renderer.setScissorTest(true);
            }
            renderer.render(this.quad, this.camera);
        };
        run(this.extract, this.main, this.b, 1, 1);
        run(this.blur, this.b, this.a, 1.5, 0);
        run(this.blur, this.a, this.b, 0, 1.5);
        this.finish.uniforms.surge.value = surge;
        this.finish.uniforms.time.value = time;
        run(this.finish, this.main, null, 0, 0);
        renderer.setScissorTest(false);
    }
    dispose() {
        for (const r of [this.main, this.a, this.b, this.quad.geometry, this.extract, this.blur, this.finish])
            r.dispose();
    }
}
