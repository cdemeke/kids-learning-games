// Keyboard, touch (floating stick + power slider) and tilt. Everything boils down
// to roll, pitch and power for the flight model.
import { screenGravity, createTiltFilter } from './tilt.js';

const L = window.CarrierLogic;
const clamp = L.clamp;

const KEYS = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    ShiftLeft: 'more', ShiftRight: 'more', KeyE: 'more',
    ControlLeft: 'less', ControlRight: 'less', KeyQ: 'less',
    Space: 'cut'
};

export function createControls({ canPlay, onToast, onTiltChange, onTiltBusy = () => {}, touch = true }) {
    const held = new Set();
    const settings = { invert: false, sensitivity: 1 };
    let ace = false, urgent = false, lever = 0.45, roll = 0, pitch = 0, rollHeld = 0, rollWay = 0;

    addEventListener('keydown', (e) => {
        const action = KEYS[e.code];
        if (!action || e.metaKey || e.altKey) return;
        if (!canPlay()) return;
        // Space on a button that has the focus presses that button.
        if (e.code === 'Space' && document.activeElement?.matches?.('button, a, input')) return;
        e.preventDefault();
        held.add(e.code);
    });
    addEventListener('keyup', (e) => held.delete(e.code));
    addEventListener('blur', () => held.clear());
    const pressed = (action) => [...held].some((code) => KEYS[code] === action);

    /* ---------- touch ---------- */
    const stickEl = document.getElementById('stick'), knob = document.getElementById('knob');
    const slider = document.getElementById('throttle'), grip = document.getElementById('throttle-grip');
    const stick = { id: null, x0: 0, y0: 0, x: 0, y: 0 };
    const power = { id: null, value: 0.5 };
    const RADIUS = 62;

    const zone = document.getElementById('view');
    zone.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' || !canPlay() || tilt.on || stick.id !== null || e.clientX > innerWidth * 0.62) return;
        e.preventDefault();
        stick.id = e.pointerId;
        stick.x0 = e.clientX;
        stick.y0 = e.clientY;
        stick.x = stick.y = 0;
        stickEl.style.left = `${e.clientX}px`;
        stickEl.style.top = `${e.clientY}px`;
        stickEl.classList.add('held');
        knob.style.transform = 'translate(-50%, -50%)';
        try { zone.setPointerCapture(e.pointerId); } catch {}
    });
    zone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== stick.id) return;
        let dx = e.clientX - stick.x0, dy = e.clientY - stick.y0;
        const m = Math.hypot(dx, dy);
        if (m > RADIUS) {
            dx *= RADIUS / m;
            dy *= RADIUS / m;
        }
        stick.x = dx / RADIUS;
        stick.y = dy / RADIUS;
        knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    });
    function dropStick() {
        const id = stick.id;
        stick.id = null;
        stick.x = stick.y = 0;
        stickEl.classList.remove('held');
        stickEl.style.left = stickEl.style.top = '';
        knob.style.transform = 'translate(-50%, -50%)';
        if (id !== null) try { zone.releasePointerCapture(id); } catch {}
    }
    const liftStick = (e) => e.pointerId === stick.id && dropStick();
    zone.addEventListener('pointerup', liftStick);
    zone.addEventListener('pointercancel', liftStick);
    zone.addEventListener('lostpointercapture', liftStick);

    const showPower = (v) => grip.style.setProperty('--v', v.toFixed(3));
    const setPower = (e) => {
        const box = slider.querySelector('.track').getBoundingClientRect();
        const v = clamp(1 - (e.clientY - box.top) / box.height, 0, 1);
        power.value = v;
        if (ace) lever = v;
        showPower(v);
    };
    slider.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        power.id = e.pointerId;
        try { slider.setPointerCapture(e.pointerId); } catch {}
        setPower(e);
    });
    slider.addEventListener('pointermove', (e) => e.pointerId === power.id && setPower(e));
    function dropPower() {
        const id = power.id;
        power.id = null;
        // With automatic power the lever goes back to showing what the engine does.
        if (!ace) power.value = 0.5;
        if (id !== null) try { slider.releasePointerCapture(id); } catch {}
    }
    const letGo = (e) => e.pointerId === power.id && dropPower();
    slider.addEventListener('pointerup', letGo);
    slider.addEventListener('pointercancel', letGo);
    slider.addEventListener('lostpointercapture', letGo);

    /* ---------- tilt ---------- */
    const tilt = { on: false, waiting: false, timer: 0, prepared: false, preparing: null };
    const filter = createTiltFilter(settings);
    const instead = touch ? 'Use the touch stick instead.' : 'Use the arrow keys or WASD to fly.';

    function fail(message) {
        stopTilt();
        onToast(`${message} ${instead}`);
    }
    function stopTilt() {
        clearTimeout(tilt.timer);
        removeEventListener('deviceorientation', onOrientation);
        tilt.on = tilt.waiting = false;
        onTiltBusy(false);
        filter.recentre();
        onTiltChange(false);
    }
    function onOrientation(e) {
        if (e.beta === null || e.gamma === null || e.beta === undefined) return;
        const angle = screen.orientation?.angle ?? window.orientation ?? 0;
        filter.sample(screenGravity(e.beta, e.gamma, angle), angle, performance.now());
        if (tilt.waiting) {
            tilt.waiting = false;
            tilt.on = true;
            onTiltBusy(false);
            clearTimeout(tilt.timer);
            dropStick();
            onTiltChange(true);
            onToast('Tilt is on. Hold it how you like, then tap Re-centre.');
        }
    }
    function listen() {
        clearTimeout(tilt.timer);
        addEventListener('deviceorientation', onOrientation);
        tilt.timer = setTimeout(() => {
            if (tilt.waiting) fail('No tilt signal from this device.');
        }, 1000);
    }
    // Must be called straight from a tap: iOS only allows the question then.
    function startTilt() {
        if (tilt.waiting) return;
        if (tilt.on) return stopTilt();
        if (!window.isSecureContext) return fail('Tilt only works on a secure (https) page.');
        const Orientation = window.DeviceOrientationEvent;
        if (!Orientation) return fail('This device has no tilt sensor.');
        tilt.waiting = true;
        onTiltBusy(true);
        if (typeof Orientation.requestPermission !== 'function') return listen();
        // Orientation is all the game reads, so it is all that is asked for.
        let asked;
        try {
            asked = Orientation.requestPermission();
        } catch {
            return fail('Tilt was not allowed.');
        }
        asked.then(
            (answer) => (answer === 'granted' ? listen() : fail('Tilt was not allowed.')),
            () => fail('Tilt was not allowed.')
        );
    }
    // The hosted copy of the game has to ask its host for motion first. Resolves
    // true when the player may tap again to finish turning tilt on. There is only
    // ever one question waiting, however often the button is tapped.
    function prepareTilt() {
        if (!tilt.preparing) {
            onTiltBusy(true);
            tilt.preparing = askHost().finally(() => {
                tilt.preparing = null;
                onTiltBusy(false);
            });
        }
        return tilt.preparing;
    }
    async function askHost() {
        try {
            const p = await window.claude.use('permissions');
            const answer = await p.request(['motion']);
            if (answer === false || answer === 'denied' || answer?.granted === false || answer?.motion === 'denied') throw new Error('denied');
        } catch {
            fail('This page was not allowed to use motion.');
            return false;
        }
        tilt.prepared = true;
        onToast('Motion is allowed. Now tap the tilt button once more to turn tilt on.');
        return true;
    }

    function release() {
        held.clear();
        roll = pitch = rollHeld = rollWay = 0;
        dropStick();
        dropPower();
        if (ace) showPower(lever);
    }

    return {
        settings,
        startTilt,
        stopTilt,
        needsPrepare: () => !!window.claude?.use && !tilt.prepared && !tilt.on,
        prepareTilt,
        recentre() {
            filter.recentre();
        },
        // Called as play starts or comes back.
        wake() {
            filter.wake(performance.now());
        },
        get tilt() {
            const now = filter.read(performance.now());
            return { on: tilt.on, waiting: tilt.waiting, roll: tilt.on ? now.roll : 0, pitch: tilt.on ? now.pitch : 0 };
        },
        setAce(value) {
            ace = value;
            slider.classList.toggle('auto', !ace);
            slider.querySelector('b').textContent = ace ? 'POWER' : 'AUTO';
            power.value = ace ? lever : 0.5;
            showPower(power.value);
        },
        setUrgent(value) {
            urgent = value;
        },
        // Let go of everything held, without touching the Ace power setting.
        release,
        // A brand new flight.
        reset() {
            release();
            lever = 0.45;
            power.value = ace ? lever : 0.5;
            showPower(power.value);
        },
        // With automatic power the lever shows what the engine is doing.
        showThrottle(value) {
            if (!ace && power.id === null) showPower(value);
        },
        read(dt) {
            const keyRoll = (pressed('right') ? 1 : 0) - (pressed('left') ? 1 : 0);
            // Down (or S) pulls back: nose up.
            const keyPitch = (pressed('down') ? 1 : 0) - (pressed('up') ? 1 : 0);
            const k = Math.min(1, dt * 9);
            // A tap turns a little more gently than a held key.
            rollHeld = keyRoll && keyRoll === rollWay ? rollHeld + dt : keyRoll ? dt : 0;
            rollWay = keyRoll;
            roll += (keyRoll * L.keyAuthority(rollHeld) - roll) * k;
            pitch += (keyPitch - pitch) * k;
            let r = roll + stick.x * Math.abs(stick.x) * 0.35 + stick.x * 0.65;
            let p = pitch + stick.y * Math.abs(stick.y) * 0.35 + stick.y * 0.65;
            if (tilt.on) {
                const now = filter.read(performance.now());
                if (now.lost && canPlay()) fail('Tilt stopped sending.');
                r += now.roll;
                p += now.pitch;
            }
            if (settings.invert) p = -p;

            const more = pressed('more') ? 1 : 0, less = pressed('less') ? 1 : 0;
            if (ace) {
                // Told to go round, the power comes up at once.
                lever = clamp(lever + (more * (urgent ? 2.5 : 0.55) - less * 0.55) * dt, 0, 1);
                if (pressed('cut')) lever = 0;
                if ((more || less || pressed('cut')) && power.id === null) showPower(lever);
            }
            const touch = ace ? 0 : (power.value - 0.5) * 2;
            const boost = clamp(more - less + (Math.abs(touch) > 0.2 ? touch : 0), -1, 1);
            return {
                roll: clamp(r, -1, 1),
                pitch: clamp(p, -1, 1),
                throttle: lever,
                boost,
                cut: pressed('cut') || (!ace && touch < -0.85)
            };
        }
    };
}
