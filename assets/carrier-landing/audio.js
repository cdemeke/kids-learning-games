// All sound is synthesised: prop engine, wind, sea, tyres, wire and splash.

const LEVEL = 0.85;       // master volume when not muted
const TICK = 0.05;        // the steady sounds are steered 20 times a second
const DUCK = 0.65;        // the engine drops about 3.7 dB under a touchdown or wire
const DUCK_FOR = 0.25;

// make: hands back the audio context. The game uses the real one; a test can
// pass an offline one and measure what comes out.
export function createAudio(make) {
    let ctx = null, out = null, noise = null, engine = null, wind = null, sea = null;
    let muted = false, active = false, since = TICK, sleepTimer = 0;

    function chain(...nodes) {
        for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
        return nodes[0];
    }
    const gain = (value = 0) => {
        const g = ctx.createGain();
        g.gain.value = value;
        return g;
    };
    const filter = (type, frequency, q = 0.7, db = 0) => {
        const f = ctx.createBiquadFilter();
        f.type = type;
        f.frequency.value = frequency;
        f.Q.value = q;
        f.gain.value = db;
        return f;
    };
    const noiseSource = () => {
        const s = ctx.createBufferSource();
        s.buffer = noise;
        s.loop = true;
        return s;
    };
    const oscillator = (type, frequency) => {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = frequency;
        return o;
    };
    // A one-off sound lets go of its nodes as soon as it has finished.
    const tidy = (source, ...nodes) => {
        source.onended = () => [source, ...nodes].forEach((n) => n.disconnect());
    };

    // Three seconds of hiss and rumble whose end flows into its start.
    function noiseLoop() {
        const length = ctx.sampleRate * 3, fade = Math.floor(ctx.sampleRate * 0.25);
        const raw = new Float32Array(length + fade);
        let seed = 7, brown = 0;
        for (let i = 0; i < raw.length; i++) {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            const white = seed / 2147483648 - 1;
            brown = (brown + white * 0.04) / 1.02;
            raw[i] = white * 0.6 + brown * 1.6;
        }
        const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        data.set(raw.subarray(0, length));
        for (let i = 0; i < fade; i++) {
            const t = (i / fade) * (Math.PI / 2);
            data[i] = raw[i] * Math.sin(t) + raw[length + i] * Math.cos(t);
        }
        return buffer;
    }

    function build() {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!make && !Context) return;
        ctx = make ? make() : new Context();
        // Everything goes through one limiter, so a pile-up of sounds cannot clip.
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -3;
        limiter.knee.value = 0;
        limiter.ratio.value = 20;
        limiter.attack.value = 0.002;
        limiter.release.value = 0.22;
        out = gain(muted ? 0 : LEVEL);
        chain(out, limiter, gain(0.84), ctx.destination);
        noise = noiseLoop();

        // Engine: firing-pulse oscillators, amplitude-chopped by the propeller.
        // Its voice sits in the low middle, where small speakers can be heard.
        const bus = gain(0), duck = gain(1), tone = filter('lowpass', 1200, 0.8), chop = gain(1);
        const floor = filter('highpass', 95, 0.7), body = filter('peaking', 340, 0.8, 8);
        const oscillators = [['sawtooth', 1.5, 0.4], ['square', 1, 0.14], ['sawtooth', 3.02, 0.26], ['sawtooth', 4.01, 0.12]].map(([type, ratio, level]) => {
            const o = oscillator(type, 80 * ratio);
            chain(o, gain(level), tone);
            o.start();
            return { o, ratio };
        });
        // No engine turns perfectly evenly.
        for (const [rate, cents] of [[6.3, 14], [1.7, 9]]) {
            const wobble = oscillator('sine', rate), depth = gain(cents);
            chain(wobble, depth);
            for (const { o } of oscillators) depth.connect(o.detune);
            wobble.start();
        }
        const blade = oscillator('sine', 40), depth = gain(0.28);
        chain(blade, depth);
        depth.connect(chop.gain);
        blade.start();
        const rasp = noiseSource(), raspFilter = filter('bandpass', 620, 0.9), raspLevel = gain(0.3);
        chain(rasp, raspFilter, raspLevel, tone);
        rasp.start();
        chain(tone, floor, body, chop, bus, duck, out);
        engine = { bus, duck, tone, oscillators, blade, raspFilter };

        const windSource = noiseSource(), windFilter = filter('bandpass', 500, 0.5), windGain = gain(0);
        chain(windSource, windFilter, windGain, out);
        windSource.start();
        wind = { gain: windGain, filter: windFilter };

        // The swell rides on top of the level, so a level of nothing is silent.
        const seaSource = noiseSource(), seaFilter = filter('lowpass', 420), swelling = gain(1), seaGain = gain(0);
        const swell = oscillator('sine', 0.13), swellDepth = gain(0.4);
        chain(swell, swellDepth);
        swellDepth.connect(swelling.gain);
        chain(seaSource, seaFilter, swelling, seaGain, out);
        seaSource.start(0, 1.3);
        swell.start();
        sea = { gain: seaGain };
    }

    const set = (param, value, time = 0.08) => param.setTargetAtTime(value, ctx.currentTime, time);

    // Make room for a touchdown or the wire.
    function dip() {
        const t = ctx.currentTime, g = engine.duck.gain;
        g.cancelScheduledValues(t);
        g.setTargetAtTime(DUCK, t, 0.012);
        g.setTargetAtTime(1, t + DUCK_FOR, 0.08);
    }

    function envelope(g, t, peak, attack, length) {
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(peak, t + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    }
    // A one-off burst: filtered noise with an envelope.
    function burst({ type = 'bandpass', from, to = from, q = 1, peak, attack = 0.005, length, delay = 0 }) {
        if (!ctx) return;
        const t = ctx.currentTime + delay;
        const source = noiseSource(), f = filter(type, from, q), g = gain(0);
        f.frequency.setValueAtTime(from, t);
        f.frequency.exponentialRampToValueAtTime(to, t + length);
        envelope(g, t, peak, attack, length);
        chain(source, f, g, out);
        tidy(source, f, g);
        source.start(t, Math.random() * 2);
        source.stop(t + length + 0.05);
    }
    function note(type, from, to, peak, length, delay = 0) {
        if (!ctx) return;
        const t = ctx.currentTime + delay;
        const o = oscillator(type, from), g = gain(0);
        o.frequency.setValueAtTime(from, t);
        o.frequency.exponentialRampToValueAtTime(to, t + length);
        envelope(g, t, peak, 0.01, length);
        chain(o, g, out);
        tidy(o, g);
        o.start(t);
        o.stop(t + length + 0.05);
    }

    return {
        // Call from a tap or key press.
        start() {
            try {
                if (!ctx) build();
                clearTimeout(sleepTimer);
                if (ctx?.state === 'suspended') ctx.resume().catch(() => {});
                active = true;
            } catch {
                ctx = null;
            }
        },
        setMuted(value) {
            muted = value;
            if (ctx) set(out.gain, muted ? 0 : LEVEL, 0.02);
        },
        // Fades out before stopping the clock, so pausing does not click.
        pause(value) {
            if (!ctx) return;
            clearTimeout(sleepTimer);
            if (value) {
                set(out.gain, 0, 0.025);
                sleepTimer = setTimeout(() => ctx.suspend().catch(() => {}), 140);
            } else if (active) {
                ctx.resume().catch(() => {});
                set(out.gain, muted ? 0 : LEVEL, 0.05);
            }
        },
        update({ throttle, speed, engineOn, onDeck, dt = TICK }) {
            if (!ctx) return;
            since += dt;
            if (since < TICK) return;
            since = 0;
            const rpm = engineOn ? 0.32 + throttle * 0.55 + Math.max(0, speed - 25) * 0.006 : 0;
            const pitch = 48 + rpm * 86;
            for (const { o, ratio } of engine.oscillators) set(o.frequency, pitch * ratio);
            set(engine.blade.frequency, pitch * 0.5);
            set(engine.tone.frequency, 620 + rpm * 1100);
            set(engine.raspFilter.frequency, 380 + rpm * 340);
            set(engine.bus.gain, engineOn ? 0.07 + rpm * 0.11 : 0, 0.2);
            const air = Math.min(1, (speed / 45) ** 2);
            set(wind.gain.gain, air * (onDeck ? 0.05 : 0.11));
            set(wind.filter.frequency, 320 + speed * 14);
            set(sea.gain.gain, 0.085, 0.5);
        },
        // The chirp of rubber, then the weight coming onto the legs.
        tyre(sink) {
            if (!ctx) return;
            dip();
            burst({ from: 2300, to: 1500, q: 7, peak: 2.6, length: 0.24 });
            note('sawtooth', 1450, 900, 0.3, 0.18);
            burst({ type: 'lowpass', from: 320, to: 70, peak: Math.min(1.2, 0.45 + sink * 0.16), length: 0.35 });
        },
        // A clang, the cable singing out, and the thud of being held.
        wire() {
            if (!ctx) return;
            dip();
            note('square', 880, 610, 0.2, 0.18);
            note('sawtooth', 210, 68, 0.55, 0.9);
            note('triangle', 640, 230, 0.38, 1.3);
            burst({ from: 3000, to: 480, q: 2.4, peak: 0.75, length: 1.4 });
            burst({ type: 'lowpass', from: 420, to: 60, peak: 1.1, length: 0.5 });
        },
        scrape() {
            burst({ from: 1900, to: 700, q: 3, peak: 0.8, attack: 0.02, length: 0.55 });
            note('sawtooth', 160, 90, 0.2, 0.45);
        },
        splash() {
            burst({ type: 'lowpass', from: 3800, to: 240, peak: 1.1, attack: 0.02, length: 1.8 });
            burst({ from: 5200, to: 1600, q: 0.6, peak: 0.35, length: 1.4, delay: 0.25 });
        },
        bump() {
            burst({ type: 'lowpass', from: 500, to: 50, peak: 1.3, length: 0.6 });
            note('square', 120, 40, 0.25, 0.4);
        },
        // Two quick tones and a breath of static, well above the engine.
        radio() {
            if (!ctx) return;
            note('square', 1180, 1180, 0.12, 0.07);
            note('square', 1570, 1570, 0.12, 0.08, 0.085);
            burst({ from: 2600, to: 2600, q: 2, peak: 0.16, length: 0.16 });
        },
        cheer(stars) {
            [523, 659, 784, 1047].slice(0, stars + 1).forEach((f, i) => note('triangle', f, f, 0.22, 0.5, i * 0.13));
        },
        // For measurements.
        get duck() { return engine?.duck.gain.value ?? 1; },
        get noise() { return noise; }
    };
}
