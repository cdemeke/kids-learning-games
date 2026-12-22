// Carrier Landing: builds the world, runs the loop, and ties the flight model to
// the camera, sound, menus and controls.
import * as T from '../karts/vendor/three.module.min.js';
import { createSky, createSkyUniforms, LOOKS } from './sky.js';
import { createOcean } from './ocean.js';
import { createShip } from './ship.js';
import { createPlane } from './plane.js';
import { createScenery } from './scenery.js';
import { createEffects } from './effects.js';
import { createPost } from './post.js';
import { createControls } from './controls.js';
import { createAudio } from './audio.js';
import { createHud } from './hud.js';

const L = window.CarrierLogic;
const { SHIP, DEG, STEP } = L;
const $ = (id) => document.getElementById(id);
const clamp = L.clamp;
const STORE = 'carrierLanding.v1';
const QUERY = new URLSearchParams(location.search);
const DEBUG = QUERY.has('debug');

const saved = (() => {
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
})();
const prefs = {
    best: L.migrateBest(saved.best),
    help: L.HELP[saved.help] ? saved.help : 'rookie',
    mission: clamp(Math.floor(saved.mission) || 0, 0, L.MISSIONS.length - 1),
    muted: !!saved.muted,
    invert: !!saved.invert,
    sensitivity: clamp(Number(saved.sensitivity) || 1, 0.5, 1.8)
};
const save = () => {
    try { localStorage.setItem(STORE, JSON.stringify(prefs)); } catch {}
};
if (!L.isUnlocked(prefs.mission, prefs.best, prefs.help)) prefs.mission = 0;

// Let the loading card paint before the heavy texture work.
await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 30)));

/* ---------- renderer and quality ---------- */
const canvas = $('view');
let renderer;
try {
    renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
} catch (error) {
    $('loading').firstElementChild.textContent = 'This device can’t draw 3D graphics right now.';
    throw error;
}
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;

const touchDevice = matchMedia('(pointer: coarse)').matches;
const TIERS = {
    high: { shadow: 4096, samples: 4, cloud: 4096, dpr: 2, textures: 1 },
    medium: { shadow: 2048, samples: 2, cloud: 2048, dpr: 1.5, textures: 1 },
    low: { shadow: 1024, samples: 2, cloud: 1024, dpr: 1.25, textures: 0.5 }
};
function detectTier() {
    const gl = renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    if (/swiftshader|llvmpipe|software/i.test(gpu) || renderer.capabilities.maxTextureSize < 4096) return 'low';
    const cores = navigator.hardwareConcurrency || 4;
    const memory = navigator.deviceMemory || 8;
    if (touchDevice) return cores <= 4 && memory <= 4 ? 'low' : 'medium';
    return cores <= 4 || memory <= 4 ? 'medium' : 'high';
}
// ?debug&tier=low builds the whole world at that tier, for testing.
const forced = DEBUG ? QUERY.get('tier') : null;
let tier = Object.hasOwn(TIERS, forced ?? '') ? forced : detectTier();
const quality = () => TIERS[tier];
const phone = () => Math.min(innerWidth, innerHeight) < 600 && touchDevice;

/* ---------- world ---------- */
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(55, 1, 0.8, 60000);
camera.rotation.order = 'YXZ';

// Can this device draw into half-float targets? Asked before anything that would
// need one is built. (?debug&nohdr tries the other path anywhere.)
const hdr = !(DEBUG && QUERY.has('nohdr'))
    && (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));

const skyUniforms = createSkyUniforms();
const sky = createSky(renderer, skyUniforms, quality().cloud, hdr);
const ocean = createOcean(skyUniforms, tier);
const ship = createShip(quality().textures);
const plane = createPlane();
const scenery = createScenery(skyUniforms);
const effects = createEffects(scene);
const post = createPost(renderer, hdr);
scene.add(sky.dome, ocean.mesh, ship.root, plane.root, scenery.root);

const sun = new T.DirectionalLight(0xffffff, 3);
sun.castShadow = true;
sun.shadow.bias = -0.00025;
sun.shadow.normalBias = 0.035;
sun.shadow.radius = 2;
sun.shadow.camera.near = 20;
sun.shadow.camera.far = 520;
scene.add(sun, sun.target);
// The sky lights the scene through a half-float map; without one, two plain
// colours stand in for it.
const skylight = hdr ? null : new T.HemisphereLight();
if (skylight) scene.add(skylight);
function setShadowSize() {
    if (sun.shadow.mapSize.x !== quality().shadow) {
        sun.shadow.mapSize.setScalar(quality().shadow);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
    }
}
setShadowSize();
// Count draw calls across every pass of a frame.
renderer.info.autoReset = false;

// Flood lamps over the deck and a soft fill on the plane, lit only at night.
const floods = [50, 2, -46].map((z) => {
    const lamp = new T.PointLight(0xffc98a, 0, 70, 1.6);
    lamp.position.set(0, SHIP.deckY + 11, z);
    ship.root.add(lamp);
    return lamp;
});
const fill = new T.PointLight(0xaac4ff, 0, 30, 1.4);
scene.add(fill);

let look = LOOKS.calm;
let missionShown = -1;
function applyMission(index, force = false) {
    const mission = L.MISSIONS[index];
    if (missionShown === index && !force) return;
    missionShown = index;
    look = LOOKS[mission.id];
    scene.environment = sky.setLook(look);
    scene.environmentIntensity = look.ambient;
    if (skylight) {
        skylight.color.setRGB(...look.mid);
        skylight.groundColor.setRGB(...look.deep);
        skylight.intensity = look.ambient * 2.4;
    }
    sun.color.setRGB(...look.sunColor);
    sun.intensity = look.sunPower;
    sun.shadow.intensity = look.overcast ? 0.75 : 1;
    scene.fog = new T.FogExp2(new T.Color().setRGB(...look.horizon), look.fog);
    ocean.setLook(look, L.waveSet(mission), mission);
    ship.setNight(look.night);
    ship.setWet(look.overcast > 0);
    plane.setNight(look.night);
    plane.setOvercast(look.overcast, mission.id === 'golden');
    scenery.setLights(look.night);
    for (const lamp of floods) lamp.intensity = look.night * 190;
    fill.intensity = look.night * 22;
    const light = look.night ? 0.16 : look.overcast ? 0.8 : 1;
    effects.setLight(light * (0.55 + look.sunColor[0] * 0.45), light * (0.55 + look.sunColor[1] * 0.45), light * (0.55 + look.sunColor[2] * 0.45));
    post.uniforms.uExposure.value = look.exposure;
    post.uniforms.uBloomAmount.value = look.night ? 0.22 : 0.07;
}

/* ---------- sizing ---------- */
let resolution = 1;
function resize() {
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
    const cap = phone() ? Math.min(1.5, quality().dpr) : quality().dpr;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, cap) * resolution);
    renderer.setSize(w, h, false);
    const size = renderer.getDrawingBufferSize(new T.Vector2());
    post.setSize(size.x, size.y, quality().samples);
}

/* ---------- state ---------- */
let screenName = 'menu';
let flight = null;
let frozen = false;
let shake = 0;
let cameraTime = 0;
const cam = { x: 0, y: 0, yaw: 0, dist: 14.2, height: 3.1, deck: 0, lift: 0, tug: 0, tugSpeed: 0, snap: true, position: new T.Vector3() };
let wingRock = 0, rockSide = 1;

const audio = createAudio();
audio.setMuted(prefs.muted);
const hud = createHud();
const controls = createControls({
    touch: touchDevice,
    canPlay: () => screenName === 'playing',
    onToast: (text) => hud.toast(text),
    onTiltChange: (on) => {
        $('tilt').setAttribute('aria-pressed', String(on));
        $('tilt').textContent = on ? '📱 Tilt is on' : '📱 Tilt to fly';
        $('recentre').hidden = !on;
        // Steering by tilt: the thumb stick steps aside.
        $('touch').classList.toggle('tilting', on);
        tilting = on;
        showTouchHelp();
    },
    // One question at a time.
    onTiltBusy: (busy) => ($('tilt').disabled = busy)
});
// Tilting is for things you can hold, not for a mouse.
if (!touchDevice && !navigator.maxTouchPoints) {
    $('tilt').hidden = true;
    $('sensitivity').closest('label').hidden = true;
}
// How to fly, in the words that match how you are holding it.
let tilting = false;
function showTouchHelp() {
    const flip = prefs.invert;
    const how = tilting
        ? `Turn the phone like a steering wheel. Tip the top ${flip ? 'away from' : 'toward'} you to climb.`
        : `Left thumb: left or right to turn, ${flip ? 'push up' : 'pull down'} to climb.`;
    $('touch-help').textContent = `${how} Keep the orange ball between the green lines.`;
    $('key-up').textContent = flip ? '↑' : '↓';
    $('key-down').textContent = flip ? '↓' : '↑';
}
controls.settings.invert = prefs.invert;
showTouchHelp();
controls.settings.sensitivity = prefs.sensitivity;

function windLabel(mission) {
    if (Math.abs(mission.wind) < 0.6) return 'Light wind';
    return `Wind ${Math.round(Math.abs(mission.wind) * 1.944)} kt ${mission.wind > 0 ? '→' : '←'}`;
}

let splashMark = null;
function freshFlight(help = prefs.help) {
    applyMission(prefs.mission);
    flight = L.createFlight(prefs.mission, help);
    controls.setAce(help === 'ace');
    effects.reset();
    splashMark = null;
    plane.reset();
    shake = wingRock = cam.tug = cam.tugSpeed = 0;
    cam.snap = true;
    hud.clearCallout();
    hud.mission(flight.mission.name, windLabel(flight.mission));
}

// The menu backdrop: the plane holding off the stern of the ship.
function poseAttract(t) {
    const z = SHIP.sternZ + 74;
    flight.x = 3.2 + Math.sin(t * 0.23) * 1.6;
    flight.z = z;
    flight.y = L.glideHeight(SHIP.deckY, z) + 5.4 + Math.sin(t * 0.61) * 0.5;
    flight.bank = Math.sin(t * 0.47) * 4 * DEG;
    flight.heading = -0.015 + Math.sin(t * 0.19) * 0.02;
    flight.pitch = 2 * DEG + Math.sin(t * 0.53) * 1.2 * DEG;
    flight.speed = 33;
    flight.throttle = 0.5;
    flight.lastAileron = Math.cos(t * 0.47) * 0.3;
    flight.lastElevator = Math.cos(t * 0.53) * 0.2;
}

function setScreen(name) {
    screenName = name;
    hud.show('menu', name === 'menu');
    hud.show('paused', name === 'paused');
    hud.show('results', name === 'results');
    hud.show('hud', name === 'playing' || name === 'paused');
    hud.show('touch', name === 'playing' && touchDevice);
    hud.show('pause-btn', name === 'playing');
    hud.show('title-chip', name !== 'menu');
    hud.show('goaround', false);
    // In flight the notices move to the very top, clear of the flight display.
    document.body.classList.toggle('in-flight', name === 'playing' || name === 'paused');
    cam.snap ||= name === 'menu';
    if (name === 'playing') keepAwake();
    else letSleep();
}

function showMenu() {
    frozen = false;
    freshFlight('rookie');
    controls.setAce(prefs.help === 'ace');
    poseAttract(0);
    setScreen('menu');
    hud.menu(prefs);
}

function startFlight() {
    frozen = false;
    audio.start();
    audio.pause(false);
    freshFlight();
    controls.reset();
    controls.wake();
    L.start(flight);
    setScreen('playing');
    hud.clearToast();
    document.activeElement?.blur?.();
    if (prefs.help !== 'ace') {
        hud.callout(controls.tilt.on ? 'Turn toward the arrows. Level out when they fade.'
            : touchDevice ? 'Slide toward the arrows. Let go when they fade.'
            : 'Tap toward the arrows. Let go when they fade.', 3600);
    }
    else hud.callout('You have the power. Good luck!');
}

function pause() {
    if (screenName !== 'playing') return;
    controls.release();
    setScreen('paused');
    audio.pause(true);
    $('resume').focus({ preventScroll: true });
}
function resume() {
    if (screenName !== 'paused') return;
    audio.pause(false);
    controls.release();
    controls.wake();
    setScreen('playing');
    document.activeElement?.blur?.();
}
function goAround() {
    if (screenName === 'playing' && L.goAround(flight)) handleEvents();
}

let wakeLock = null;
async function keepAwake() {
    try {
        if (!wakeLock && navigator.wakeLock) {
            wakeLock = await navigator.wakeLock.request('screen');
            wakeLock.addEventListener('release', () => { wakeLock = null; });
        }
    } catch {}
}
function letSleep() {
    try { wakeLock?.release()?.catch?.(() => {}); } catch {}
    wakeLock = null;
}

function showResults(e) {
    const next = flight.missionIndex + 1;
    let isBest = false;
    controls.release();
    if (e.outcome === 'landed') {
        const id = flight.mission.id, help = flight.help.id;
        const old = L.bestFor(prefs.best, help, id);
        isBest = !old || e.result.score > old.score;
        prefs.best = L.recordBest(prefs.best, help, id, e.result);
        save();
    }
    hud.results({
        outcome: e.outcome, result: e.result, why: e.why, best: isBest,
        hasNext: L.isUnlocked(next, prefs.best, prefs.help)
    });
    setScreen('results');
    $('again').focus({ preventScroll: true });
}

function handleEvents() {
    for (const e of flight.events) {
        if (e.type === 'callout') {
            hud.callout(e.text);
            audio.radio();
        } else if (e.type === 'again') {
            // By button, by Enter or by itself: start clean, power lever included.
            controls.reset();
            controls.setUrgent(false);
            effects.reset();
            cam.snap = true;
            hud.callout('Round we go. Line up again.');
        } else if (e.type === 'hush') {
            hud.clearCallout();
        } else if (e.type === 'scrape') {
            const tip = e.x + e.side * L.PLANE.halfSpan;
            const deck = L.deckHeight(flight.pose, tip, e.z);
            for (let i = 0; i < 14; i++) effects.sparks(tip, deck, e.z);
            audio.scrape();
            wingRock = 1;
            rockSide = e.side;
            shake = Math.max(shake, 0.18);
        } else if (e.type === 'touchdown' || e.type === 'bounce') {
            const deck = L.deckHeight(flight.pose, flight.x, flight.z);
            audio.tyre(e.sink);
            effects.tyreSmoke(flight.x, deck, flight.z, clamp(0.45 + e.sink * 0.25, 0.4, 1.3));
            plane.thump(e.sink);
            shake = Math.max(shake, 0.05 + e.sink * 0.06);
            try { navigator.vibrate?.(30); } catch {}
        } else if (e.type === 'wire') {
            audio.wire();
            // The wire grabs: the camera lurches forward and settles.
            cam.tugSpeed = 9;
            shake = Math.max(shake, 0.2);
        } else if (e.type === 'splash') {
            audio.splash();
            effects.splash(e.x, L.waveHeight(flight.waves, e.x, e.z, flight.t), e.z, e.speed);
            splashMark = { x: e.x, z: e.z, t: flight.t };
            shake = 0.35;
        } else if (e.type === 'crash') {
            audio.bump();
            effects.tyreSmoke(e.x, e.y - 0.8, e.z + 2, 1.6);
            shake = 0.4;
        } else if (e.type === 'stopped') {
            audio.cheer(e.result.stars);
        } else if (e.type === 'results') {
            showResults(e);
        }
    }
    flight.events.length = 0;
}

/* ---------- visuals ---------- */
const sunDir = new T.Vector3(), right = new T.Vector3(), above = new T.Vector3(), centre = new T.Vector3();
let shadowHalf = 0;
function updateShadow() {
    const near = flight.z < SHIP.sternZ + 150 && Math.abs(flight.x) < 90;
    const half = near ? (tier === 'high' ? 52 : 40) : 96;
    const z = near ? clamp(flight.z - 18, -48, tier === 'high' ? 44 : 50) : 0;
    centre.set(0, SHIP.deckY, z);
    sunDir.set(...look.sun).normalize();
    right.set(0, 1, 0).cross(sunDir).normalize();
    above.copy(sunDir).cross(right);
    // Snap to whole texels so edges don't crawl.
    const texel = (half * 2) / sun.shadow.mapSize.x;
    const a = centre.dot(right), b = centre.dot(above);
    centre.addScaledVector(right, Math.round(a / texel) * texel - a).addScaledVector(above, Math.round(b / texel) * texel - b);
    sun.target.position.copy(centre);
    sun.position.copy(centre).addScaledVector(sunDir, 240);
    if (half !== shadowHalf) {
        shadowHalf = half;
        Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half });
        sun.shadow.camera.updateProjectionMatrix();
    }
}

const airborne = () => flight.state === 'flying' || flight.state === 'bolter' || flight.state === 'ready';
const onDeck = () => flight.onDeck && flight.state !== 'bolter';

function planeHeight() {
    return onDeck() && flight.state !== 'crash' && flight.state !== 'splash'
        ? L.deckHeight(flight.pose, flight.x, flight.z) + L.gearDrop(flight.pitch)
        : flight.y;
}

function updateCamera(dt) {
    const aspect = innerWidth / Math.max(1, innerHeight);
    const portrait = aspect < 1;
    const menu = screenName === 'menu';
    const snap = cam.snap || frozen;
    cam.snap = false;
    const ease = (k) => (snap ? 1 : 1 - Math.exp(-dt * k));
    const y = planeHeight();
    const deck = onDeck();
    const wrecked = flight.state === 'splash' || flight.state === 'crash' || flight.fail;

    let vfov = 47;
    // A longer lens from further back in portrait, so the ship is not a speck.
    if (portrait) vfov = clamp((2 * Math.atan(Math.tan(13 * DEG) / aspect)) / DEG, 50, 66);
    vfov += clamp((flight.speed - 33) * 0.28, -2.5, 5) * (deck ? 0.4 : 1);

    // Behind and only a little above, so we look along the plane at the ship.
    // On the deck: further back and higher, to keep the tail wheel in the picture.
    cam.deck += ((deck ? 1 : 0) - cam.deck) * ease(2.6);
    const air = portrait ? { dist: 26, height: 5.8, pitch: -5 } : { dist: 14.2, height: 3.1, pitch: -5 };
    const ground = portrait ? { dist: 28, height: 4.8, pitch: -4.5 } : { dist: 15.4, height: 3.6, pitch: -6 };
    // A touch higher for the last few metres, so the deck opens up.
    const wheels = y - L.gearDrop(flight.pitch) - L.deckHeight(flight.pose, 0, clamp(flight.z, SHIP.towerZ, SHIP.sternZ));
    const lift = deck ? 0 : 0.4 * (1 - L.smooth(2, 10, wheels)) * (1 - L.smooth(30, 120, flight.z - SHIP.sternZ));
    cam.lift += (lift - cam.lift) * ease(3);
    cam.dist = L.lerp(air.dist, ground.dist, cam.deck);
    cam.height = L.lerp(air.height, ground.height, cam.deck) + cam.lift;
    cam.x += (flight.x - cam.x) * ease(7);
    cam.y += (y - cam.y) * ease(6);
    cam.yaw += (clamp(flight.heading, -0.6, 0.6) * 0.72 - cam.yaw) * ease(3.5);

    // And looks down a little further there, which keeps the hook in the picture.
    let pitch = (L.lerp(air.pitch, ground.pitch, cam.deck) - cam.lift * 2.4) * DEG;
    let roll = -flight.bank * 0.2;
    let yaw = cam.yaw;
    if (!wrecked) {
        cam.position.set(
            cam.x - Math.sin(cam.yaw) * cam.dist,
            cam.y + cam.height,
            flight.z + Math.cos(cam.yaw) * cam.dist
        );
    } else {
        // Hang back and watch.
        const goal = new T.Vector3(flight.x + (flight.x > 0 ? 5 : -5), Math.max(y + 5, flight.z < SHIP.sternZ ? SHIP.deckY + 6 : 5.5), flight.z + 17);
        cam.position.lerp(goal, ease(1.6));
        const dx = flight.x - cam.position.x, dy = Math.max(y, 1) - cam.position.y, dz = flight.z - cam.position.z;
        yaw = Math.atan2(dx, -dz);
        pitch = Math.atan2(dy, Math.hypot(dx, dz)) + 3 * DEG;
        roll = 0;
    }
    // Keep the lens out of the water and the deck.
    const overShip = L.overDeck(cam.position.x, cam.position.z);
    const floor = overShip ? L.deckHeight(flight.pose, cam.position.x, cam.position.z) + 2.4 : 2.2;
    camera.position.copy(cam.position);
    camera.position.y = Math.max(camera.position.y, floor);
    if (dt > 0 && !frozen) {
        cam.tugSpeed += (-120 * cam.tug - 14 * cam.tugSpeed) * dt;
        cam.tug += cam.tugSpeed * dt;
        camera.position.z -= cam.tug;
        pitch -= cam.tug * 0.035;
    }

    if (menu) {
        // A slow drift for the backdrop.
        camera.position.x += Math.sin(cameraTime * 0.12) * 2.2 + 1.2;
        camera.position.y += Math.sin(cameraTime * 0.17) * 0.5 + 0.4;
        camera.position.z += 2.5;
        yaw += Math.sin(cameraTime * 0.09) * 0.03;
    }

    if (shake > 0.001 && !frozen) {
        camera.position.x += Math.sin(cameraTime * 57) * shake * 0.5;
        camera.position.y += Math.sin(cameraTime * 71 + 1) * shake * 0.6;
        roll += Math.sin(cameraTime * 43) * shake * 0.03;
        shake *= Math.exp(-dt * 5.5);
    }

    camera.rotation.set(pitch, -yaw, roll);
    camera.fov = vfov;
    camera.aspect = aspect;
    camera.clearViewOffset();
    if (menu && !portrait && innerWidth > 700) {
        // Slide the picture right so the plane is clear of the menu.
        camera.setViewOffset(innerWidth, innerHeight, -Math.min(250, innerWidth * 0.19), 0, innerWidth, innerHeight);
    } else if (menu && portrait) {
        camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * 0.3, innerWidth, innerHeight);
    }
    camera.updateProjectionMatrix();
}

function updateWorld(dt) {
    const t = flight.t;
    const y = planeHeight();
    const deck = onDeck();
    const wrecked = flight.state === 'splash' || flight.state === 'crash' || !!flight.fail;

    // The wire is let go once the plane has all but stopped.
    const hooked = flight.wire && deck && !wrecked;
    ship.update(t, flight.pose, hooked ? flight.wire : 0, hooked ? L.hookPoint(flight) : null);
    // The light unit on the port walkway shows what the ball on screen shows.
    const goRound = flight.goCall && !flight.help.autoThrottle;
    const approach = flight.state === 'flying' && !goRound && flight.z > SHIP.sternZ - 20;
    ship.setBall(approach ? flight.cue.ball : 0, approach && flight.cue.glide === 'low', camera.position);

    plane.root.position.set(flight.x, y, flight.z);
    plane.root.rotation.set(
        flight.pitch + (deck ? flight.pose.pitch : 0),
        -flight.heading,
        -flight.bank + (deck ? flight.pose.roll : 0) - rockSide * wingRock * Math.sin(wingRock * 26) * 7 * DEG
    );
    let rpm = 0.34 + flight.throttle * 0.66;
    if (wrecked) rpm = 0;
    else if (flight.state === 'stopped' || (flight.state === 'results' && deck)) rpm = 0.13;
    // The air keeps the blades a blur until the plane has really slowed.
    else if (flight.speed > 18) rpm = Math.max(rpm, 0.5);
    plane.update(dt, {
        roll: deck ? 0 : flight.lastAileron,
        elevator: flight.lastElevator,
        rpm,
        pitch: flight.pitch,
        onGround: deck && !wrecked,
        speed: flight.speed,
        hook: deck || flight.z < SHIP.sternZ + 45
    });
    fill.position.set(flight.x + 3, y + 6, flight.z + 9);

    ocean.update(t, flight.pose.heave, !wrecked && !deck && y < 70 ? { x: flight.x, y, z: flight.z } : null);
    scenery.update(t, flight.waves);
    skyUniforms.uCloudDrift.value = (t * 0.00045) % 1;
    ocean.splash(splashMark?.x, splashMark?.z, splashMark ? t - splashMark.t : null);

    const above = L.overDeck(flight.x, flight.z) && !wrecked
        ? Math.max(0, y - L.gearDrop(flight.pitch) - L.deckHeight(flight.pose, flight.x, flight.z))
        : null;
    effects.contactShadow(flight.x, L.deckHeight(flight.pose, flight.x, flight.z), flight.z, flight.heading, above, flight.pose, look.overcast ? 1 : 0.75);
    if (dt > 0) {
        effects.sea(dt, t, flight.pose.heave, flight.mission.sea);
        if (flight.state === 'rollout' && flight.speed > 7 && !flight.boltered) {
            const hook = L.hookPoint(flight);
            const hy = L.deckHeight(flight.pose, hook.x, hook.z);
            for (let i = 0; i < 2; i++) effects.sparks(hook.x, hy, hook.z);
        }
        effects.update(dt);
        wingRock = Math.max(0, wingRock - dt * 1.3);
    }
    updateShadow();
    updateCamera(dt);
}

function updateHud() {
    if (screenName !== 'playing' && screenName !== 'paused') return;
    const out = flight.z - SHIP.sternZ;
    const wheels = planeHeight() - L.gearDrop(flight.pitch);
    // Always height above the deck, so it never jumps at the stern.
    const deckY = L.deckHeight(flight.pose, 0, clamp(flight.z, SHIP.towerZ, SHIP.sternZ));
    const flying = flight.state === 'flying';
    controls.showThrottle(flight.throttle);
    hud.flight({
        altitude: Math.max(0, wheels - deckY),
        speed: flight.speed,
        distance: out,
        bank: flight.bank,
        pitch: flight.pitch,
        throttle: flight.throttle,
        airborne: airborne(),
        goRound: flight.goCall,
        glide: flying ? flight.cue.glide : 'on',
        ball: flying ? flight.cue.ball : 0,
        // The same reading the radio uses: -1 go left, 1 go right.
        line: flying ? flight.cue.line : 'on',
        lineError: flying ? flight.cue.lineError : 0
    });
    hud.show('goaround', screenName === 'playing' && flight.canGoAround);
}

/* ---------- loop ---------- */
let last = performance.now();
let accumulator = 0;
const perf = { frames: 0, time: 0, fps: 60, slow: 0, fast: 0 };

function tick(dt) {
    cameraTime += dt;
    if (screenName === 'paused') return;
    if (screenName === 'menu') {
        flight.t += dt;
        flight.pose = L.shipPose(flight.mission, flight.t);
        poseAttract(cameraTime);
    } else {
        controls.setUrgent(flight.goCall);
        let input = controls.read(dt);
        accumulator = Math.min(0.1, accumulator + dt);
        while (accumulator >= STEP) {
            accumulator -= STEP;
            L.step(flight, STEP, input);
            if (flight.events.length) {
                const again = flight.events.some((e) => e.type === 'again');
                handleEvents();
                if (again) input = controls.read(0);
            }
        }
    }
    updateWorld(dt);
    updateHud();
    audio.update({
        throttle: flight.throttle,
        speed: screenName === 'playing' ? flight.speed : 6,
        engineOn: screenName === 'playing' && !flight.fail,
        onDeck: onDeck(),
        dt
    });
}

function render() {
    renderer.info.reset();
    post.render(scene, camera, frozen ? 1 : cameraTime);
}

function adapt(ms) {
    if (document.hidden || frozen || ms > 500) return;
    perf.frames++;
    perf.time += ms;
    if (perf.time < 1000) return;
    perf.fps = (perf.frames * 1000) / perf.time;
    perf.slow = perf.fps < 50 ? perf.slow + 1 : 0;
    perf.fast = perf.fps > 57 ? perf.fast + 1 : 0;
    perf.frames = perf.time = 0;
    if (perf.slow >= 2 && resolution > 0.55) {
        resolution = Math.max(0.55, resolution * 0.84);
        perf.slow = 0;
        resize();
    } else if (perf.fast >= 8 && resolution < 1) {
        resolution = Math.min(1, resolution * 1.08);
        perf.fast = 0;
        resize();
    }
}

const locked = () => !!document.getElementById('parental-lock')?.shadowRoot?.querySelector('.overlay.show');

renderer.setAnimationLoop((now) => {
    const ms = now - last;
    last = now;
    if (screenName === 'playing' && locked()) pause();
    adapt(ms);
    if (!frozen) tick(clamp(ms / 1000, 0, 0.05));
    render();
});

/* ---------- input ---------- */
$('fly').addEventListener('click', startFlight);
$('missions').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mission]');
    if (!b) return;
    chooseMission(Number(b.dataset.mission));
    readyToFly(e);
});
// Picked with a mouse or a finger: Enter should now fly, not pick it again.
function readyToFly(e) {
    if (e.detail) $('fly').focus({ preventScroll: true });
}
function chooseMission(i) {
    if (!L.isUnlocked(i, prefs.best, prefs.help)) return;
    prefs.mission = i;
    save();
    const keep = cameraTime;
    freshFlight('rookie');
    flight.t = keep;
    poseAttract(keep);
    controls.setAce(prefs.help === 'ace');
    hud.menu(prefs);
}
document.querySelectorAll('[data-help]').forEach((b) => b.addEventListener('click', (e) => {
    prefs.help = b.dataset.help;
    if (!L.isUnlocked(prefs.mission, prefs.best, prefs.help)) chooseMission(0);
    controls.setAce(prefs.help === 'ace');
    save();
    hud.menu(prefs);
    readyToFly(e);
}));
$('resume').addEventListener('click', resume);
$('restart').addEventListener('click', startFlight);
$('quit').addEventListener('click', showMenu);
$('again').addEventListener('click', startFlight);
$('next').addEventListener('click', () => {
    prefs.mission = Math.min(L.MISSIONS.length - 1, flight.missionIndex + 1);
    save();
    startFlight();
});
$('menu-btn').addEventListener('click', showMenu);
$('pause-btn').addEventListener('click', pause);
$('goaround').addEventListener('click', goAround);
$('recentre').addEventListener('click', (e) => {
    if (e.detail) e.currentTarget.blur(); // Space stays "cut the power"
    controls.recentre();
    hud.toast('Re-centred.');
});
const muteButton = $('mute');
function showMute() {
    muteButton.textContent = prefs.muted ? '🔇' : '🔊';
    muteButton.setAttribute('aria-label', prefs.muted ? 'Sound off' : 'Sound on');
}
showMute();
muteButton.addEventListener('click', () => {
    prefs.muted = !prefs.muted;
    if (!prefs.muted) audio.start();
    audio.setMuted(prefs.muted);
    showMute();
    save();
    muteButton.blur();
});
$('tilt').addEventListener('click', () => {
    audio.start();
    if (controls.needsPrepare()) {
        controls.prepareTilt().then((ok) => {
            if (ok) $('tilt').textContent = '📱 Tap to enable tilt';
        });
        return;
    }
    controls.startTilt();
});
$('sensitivity').value = String(prefs.sensitivity);
$('sensitivity').addEventListener('input', (e) => {
    prefs.sensitivity = controls.settings.sensitivity = Number(e.target.value);
    save();
});
$('invert').checked = prefs.invert;
$('invert').addEventListener('change', (e) => {
    prefs.invert = controls.settings.invert = e.target.checked;
    showTouchHelp();
    save();
});

addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey && e.code !== 'ControlLeft' && e.code !== 'ControlRight' || e.altKey) return;
    const onButton = document.activeElement?.matches?.('button, a, input');
    if (e.code === 'KeyR' && screenName !== 'menu') {
        e.preventDefault();
        startFlight();
    } else if (e.code === 'KeyP' || e.code === 'Escape') {
        if (screenName === 'playing') { e.preventDefault(); pause(); }
        else if (screenName === 'paused') { e.preventDefault(); resume(); }
        else if (screenName === 'results' && e.code === 'Escape') showMenu();
    } else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
        // A button with the focus does its own job with Enter.
        if (!onButton) {
            if (screenName === 'playing' && flight.canGoAround) { e.preventDefault(); goAround(); }
            else if (screenName === 'menu') { e.preventDefault(); startFlight(); }
            else if (screenName === 'paused') { e.preventDefault(); resume(); }
            else if (screenName === 'results') { e.preventDefault(); startFlight(); }
        }
    } else if (screenName === 'menu' && (e.code === 'ArrowUp' || e.code === 'ArrowDown') && !e.target.matches('input')) {
        e.preventDefault();
        chooseMission(prefs.mission + (e.code === 'ArrowDown' ? 1 : -1));
    }
});

document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
        pause();
        audio.pause(true);
    } else {
        last = performance.now();
        controls.wake();
        if (screenName !== 'paused') audio.pause(false);
    }
});
document.addEventListener('contextmenu', (e) => e.preventDefault());
let resizeTimer = 0;
const later = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
        resize();
        cam.snap = true;
        // Nothing else moves the camera or the instruments while held still.
        if (frozen || screenName === 'paused') {
            updateWorld(0);
            updateHud();
        }
    }, 60);
};
addEventListener('resize', later);
addEventListener('orientationchange', later);
canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    pause();
    hud.toast('Graphics paused. Reload if the picture does not come back.');
});
canvas.addEventListener('webglcontextrestored', () => {
    sky.forget();
    post.forget();
    ocean.forget();
    sun.shadow.map = null;
    missionShown = -1;
    applyMission(flight.missionIndex, true);
    resize();
    hud.clearToast();
});

resize();
showMenu();
updateWorld(0);
render();
$('loading').hidden = true;

/* ---------- test hook ---------- */
function stage(name) {
    frozen = true;
    freshFlight();
    cameraTime = 8;
    const mission = flight.mission;
    flight.t = 12.4;
    flight.pose = L.shipPose(mission, flight.t);
    if (name === 'menu') {
        setScreen('menu');
        poseAttract(cameraTime);
        hud.menu(prefs);
        for (let i = 0; i < 90; i++) effects.sea(1 / 60, flight.t, 0, mission.sea), effects.update(1 / 60);
        for (let i = 0; i < 60; i++) plane.update(1 / 60, { roll: 0, elevator: 0, rpm: 0.67, pitch: flight.pitch, onGround: false, speed: 33, hook: false });
        updateWorld(0);
        render();
        return;
    }
    L.start(flight);
    setScreen('playing');
    flight.flightTime = 20;
    flight.speed = 33;
    flight.throttle = 0.5;
    const fly = (z, o) => {
        Object.assign(flight, { z, x: 0, heading: 0, bank: 0, pitch: 0.5 * DEG, path: -4 * DEG, vz: -flight.speed }, o);
        const deckY = L.deckHeight(flight.pose, 0, clamp(z, SHIP.towerZ, SHIP.sternZ));
        // Placed against the very path the ball is read from.
        flight.y = (o.wheels !== undefined ? deckY + o.wheels : L.glideTarget(flight) + (o.above || 0)) + L.gearDrop(flight.pitch);
    };
    const roll = (z, o) => {
        Object.assign(flight, { z, x: 0, heading: 0, bank: 0, state: 'rollout', onDeck: true, path: 0, throttle: 0 }, o);
        flight.y = L.deckHeight(flight.pose, flight.x, z) + L.gearDrop(flight.pitch);
    };
    let settle = 0, callout = '';
    if (name === 'far') {
        fly(SHIP.sternZ + 620, { x: 17, heading: -0.012, bank: -3 * DEG, above: 1 });
        callout = 'Line up left.';
    } else if (name === 'mid') {
        fly(SHIP.sternZ + 380, { x: 6, bank: 3 * DEG, above: 0.5 });
        callout = 'Line up left.';
    } else if (name === 'final') {
        fly(SHIP.sternZ + 135, { x: 0.8, bank: -1 * DEG, above: 0.6 });
        callout = 'Looking good.';
    } else if (name === 'over-stern') {
        fly(SHIP.sternZ - 2, { x: 0.2, wheels: 1.9, pitch: 3 * DEG });
    } else if (name === 'touchdown') {
        roll(41, { x: -0.25, speed: 31, pitch: 3 * DEG });
        const deck = L.deckHeight(flight.pose, flight.x, flight.z);
        effects.tyreSmoke(flight.x, deck, flight.z, 1.1);
        settle = 16;
    } else if (name === 'rollout') {
        roll(12, { x: -0.5, speed: 17, pitch: 8 * DEG, wire: 2 });
        callout = 'Caught the wire!';
        settle = 8;
    } else if (name === 'stopped' || name === 'results') {
        roll(-27, { x: -0.3, speed: 0, pitch: L.PLANE.groundPitch, state: 'stopped', wire: 2 });
        callout = name === 'stopped' ? 'Beautiful landing!' : '';
    } else if (name === 'splash') {
        Object.assign(flight, { x: -20, z: 118, y: 0.15, speed: 12, pitch: -0.22, bank: 0.08, heading: -0.16, state: 'splash', fail: 'water', throttle: 0 });
        effects.splash(flight.x, 0, flight.z, 26);
        splashMark = { x: flight.x, z: flight.z, t: flight.t - 0.9 };
        settle = 34;
        callout = 'Splash!';
    }
    for (let i = 0; i < 120; i++) effects.sea(1 / 60, flight.t, 0, mission.sea), effects.update(1 / 60);
    if (name === 'touchdown') effects.tyreSmoke(flight.x, L.deckHeight(flight.pose, flight.x, flight.z), flight.z, 1.1);
    if (name === 'splash') effects.splash(flight.x, 0, flight.z, 26);
    for (let i = 0; i < settle; i++) effects.update(1 / 60);
    if (name === 'rollout') for (let i = 0; i < 40; i++) {
        const hook = L.hookPoint(flight);
        effects.sparks(hook.x, L.deckHeight(flight.pose, hook.x, hook.z), hook.z);
        if (i % 3 === 0) effects.update(1 / 120);
    }
    const stopped = flight.state === 'stopped';
    for (let i = 0; i < 90; i++) plane.update(1 / 60, { roll: 0, elevator: 0, rpm: stopped ? 0.13 : name === 'splash' ? 0 : 0.67, pitch: flight.pitch, onGround: onDeck(), speed: flight.speed, hook: onDeck() || flight.z < SHIP.sternZ + 45 });
    L.updateCues(flight, 1);
    hud.clearCallout();
    if (callout) hud.callout(callout);
    updateWorld(0);
    updateHud();
    if (name === 'results') {
        const result = L.scoreLanding({ offset: -0.4, z: 46, sink: 1.5, speed: 33.6 }, 2, 0, { steady: 0.9 });
        hud.results({ outcome: 'landed', result, best: true, hasNext: true });
        setScreen('results');
    }
    render();
}

if (DEBUG) {
    window.__carrier = {
        setMission(i) {
            prefs.mission = clamp(i | 0, 0, L.MISSIONS.length - 1);
            showMenu();
        },
        setHelp(id) {
            if (L.HELP[id]) prefs.help = id;
            showMenu();
        },
        start: startFlight,
        scene: stage,
        // Advance by hand. input may be an object, or 'auto' for the autopilot.
        step(seconds, input) {
            frozen = true;
            const n = Math.round(seconds / STEP);
            for (let i = 0; i < n; i++) {
                const inp = input === 'auto' ? L.autopilot(flight) : input || controls.read(STEP);
                L.step(flight, STEP, inp);
                if (flight.events.length) handleEvents();
                if (i % 4 === 3) updateWorld(STEP * 4);
            }
            updateWorld(0);
            updateHud();
            render();
        },
        state() {
            // The plane's outline on screen, as fractions from the top left.
            const corner = new T.Vector3();
            const frame = { left: 1, top: 1, right: 0, bottom: 0 };
            camera.updateMatrixWorld();
            plane.root.updateMatrixWorld(true);
            plane.root.traverseVisible((mesh) => {
                const at = mesh.isMesh && mesh.geometry.attributes.position;
                for (let i = 0; at && i < at.count; i++) {
                    corner.fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld).project(camera);
                    const x = (corner.x + 1) / 2, y = (1 - corner.y) / 2;
                    frame.left = Math.min(frame.left, x);
                    frame.right = Math.max(frame.right, x);
                    frame.top = Math.min(frame.top, y);
                    frame.bottom = Math.max(frame.bottom, y);
                }
            });
            return {
                frame,
                aspect: camera.aspect,
                screen: screenName, state: flight.state, outcome: flight.outcome || null, fail: flight.fail,
                mission: flight.missionIndex, help: flight.help.id,
                x: flight.x, y: flight.y, z: flight.z, speed: flight.speed, heading: flight.heading,
                bank: flight.bank, pitch: flight.pitch, throttle: flight.throttle, wire: flight.wire,
                result: flight.result, cue: flight.cue, canGoAround: flight.canGoAround, goArounds: flight.goArounds,
                fps: perf.fps, tier, resolution, tilt: controls.tilt,
                calls: renderer.info.render.calls, triangles: renderer.info.render.triangles
            };
        },
        setQuality(next) {
            if (!TIERS[next]) return;
            tier = next;
            resolution = 1;
            setShadowSize();
            ocean.setQuality(tier);
            resize();
        },
        // Pretend the last frames took this long, to drive the resolution scaler.
        load(ms, frames) {
            for (let i = 0; i < frames; i++) adapt(ms);
            return resolution;
        },
        // Move only the water on by this long, camera and plane held, and hand
        // back the picture: for measuring flicker.
        advance(seconds) {
            flight.t += seconds;
            flight.pose = L.shipPose(flight.mission, flight.t);
            updateWorld(0);
            render();
        },
        renderOnce() {
            updateWorld(0);
            render();
        }
    };
}
