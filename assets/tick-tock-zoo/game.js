// Tick-Tock Zoo — interactive SVG clock, animal illustrations, Web Audio, speech, and sky animation.
(function () {
    'use strict';

    const L = window.TickTockZooLogic;
    if (!L) return;

    const SVG_NS = 'http://www.w3.org/2000/svg';
    const MODE_ORDER = ['oclock', 'half', 'quarter', 'five'];

    // ---------- Handcrafted cute inline SVG illustrations for all 8 zoo animals ----------
    const ANIMAL_SVGS = {
        leo: `
            <svg viewBox="0 0 120 120" aria-hidden="true">
                <g class="animal-svg-inner">
                    <!-- Scalloped sunny mane -->
                    <g fill="#d97706">
                        <circle cx="60" cy="24" r="16"/><circle cx="84" cy="31" r="15"/>
                        <circle cx="96" cy="54" r="16"/><circle cx="91" cy="79" r="15"/>
                        <circle cx="72" cy="94" r="15"/><circle cx="48" cy="94" r="15"/>
                        <circle cx="29" cy="79" r="15"/><circle cx="24" cy="54" r="16"/>
                        <circle cx="36" cy="31" r="15"/>
                    </g>
                    <!-- Ears -->
                    <circle cx="36" cy="36" r="11" fill="#fbbf24"/>
                    <circle cx="36" cy="36" r="6" fill="#fde68a"/>
                    <circle cx="84" cy="36" r="11" fill="#fbbf24"/>
                    <circle cx="84" cy="36" r="6" fill="#fde68a"/>
                    <!-- Face -->
                    <circle cx="60" cy="60" r="30" fill="#fbbf24"/>
                    <ellipse cx="60" cy="72" rx="16" ry="12" fill="#fef3c7"/>
                    <!-- Eyes & cheeks -->
                    <circle cx="48" cy="55" r="4.5" fill="#1e293b"/>
                    <circle cx="49.5" cy="53.5" r="1.5" fill="#fff"/>
                    <circle cx="72" cy="55" r="4.5" fill="#1e293b"/>
                    <circle cx="73.5" cy="53.5" r="1.5" fill="#fff"/>
                    <circle cx="40" cy="66" r="5" fill="#fb7185" opacity="0.45"/>
                    <circle cx="80" cy="66" r="5" fill="#fb7185" opacity="0.45"/>
                    <!-- Nose & smile -->
                    <path d="M54,65 Q60,62 66,65 L60,72 Z" fill="#92400e"/>
                    <path d="M52,75 Q60,82 68,75" fill="none" stroke="#92400e" stroke-width="3" stroke-linecap="round"/>
                </g>
            </svg>`,
        pip: `
            <svg viewBox="0 0 120 120" aria-hidden="true">
                <g class="animal-svg-inner">
                    <!-- Feet -->
                    <ellipse cx="45" cy="100" rx="11" ry="6" fill="#f97316"/>
                    <ellipse cx="75" cy="100" rx="11" ry="6" fill="#f97316"/>
                    <!-- Flippers -->
                    <ellipse cx="24" cy="68" rx="10" ry="22" transform="rotate(18 24 68)" fill="#1e293b"/>
                    <ellipse cx="96" cy="68" rx="10" ry="22" transform="rotate(-18 96 68)" fill="#1e293b"/>
                    <!-- Body -->
                    <ellipse cx="60" cy="62" rx="33" ry="38" fill="#1e293b"/>
                    <!-- White belly & face heart -->
                    <path d="M36,64 C36,42 47,34 60,44 C73,34 84,42 84,64 C84,86 73,96 60,96 C47,96 36,86 36,64 Z" fill="#f8fafc"/>
                    <!-- Eyes & rosy cheeks -->
                    <circle cx="48" cy="53" r="4.5" fill="#0f172a"/>
                    <circle cx="49.5" cy="51.5" r="1.5" fill="#fff"/>
                    <circle cx="72" cy="53" r="4.5" fill="#0f172a"/>
                    <circle cx="73.5" cy="51.5" r="1.5" fill="#fff"/>
                    <circle cx="41" cy="62" r="5" fill="#fda4af" opacity="0.7"/>
                    <circle cx="79" cy="62" r="5" fill="#fda4af" opacity="0.7"/>
                    <!-- Beak -->
                    <path d="M52,60 Q60,56 68,60 L60,71 Z" fill="#fb923c"/>
                    <!-- Little scarf -->
                    <path d="M35,76 Q60,86 85,76 L83,84 Q60,93 37,84 Z" fill="#38bdf8"/>
                </g>
            </svg>`,
        gigi: `
            <svg viewBox="0 0 120 120" aria-hidden="true">
                <g class="animal-svg-inner">
                    <!-- Neck -->
                    <rect x="46" y="72" width="28" height="36" rx="12" fill="#facc15"/>
                    <circle cx="54" cy="90" r="5" fill="#b45309" opacity="0.65"/>
                    <circle cx="67" cy="98" r="4" fill="#b45309" opacity="0.65"/>
                    <!-- Ossicones (horns) -->
                    <line x1="47" y1="34" x2="43" y2="17" stroke="#ca8a04" stroke-width="5" stroke-linecap="round"/>
                    <circle cx="43" cy="15" r="6" fill="#92400e"/>
                    <line x1="73" y1="34" x2="77" y2="17" stroke="#ca8a04" stroke-width="5" stroke-linecap="round"/>
                    <circle cx="77" cy="15" r="6" fill="#92400e"/>
                    <!-- Ears -->
                    <ellipse cx="29" cy="41" rx="13" ry="7" transform="rotate(-22 29 41)" fill="#facc15"/>
                    <ellipse cx="91" cy="41" rx="13" ry="7" transform="rotate(22 91 41)" fill="#facc15"/>
                    <!-- Head -->
                    <ellipse cx="60" cy="56" rx="26" ry="28" fill="#fde047"/>
                    <circle cx="42" cy="45" r="5" fill="#b45309" opacity="0.5"/>
                    <circle cx="78" cy="47" r="4" fill="#b45309" opacity="0.5"/>
                    <!-- Snout -->
                    <ellipse cx="60" cy="70" rx="20" ry="14" fill="#fef9c3"/>
                    <circle cx="53" cy="67" r="2.6" fill="#92400e"/>
                    <circle cx="67" cy="67" r="2.6" fill="#92400e"/>
                    <path d="M51,75 Q60,82 69,75" fill="none" stroke="#92400e" stroke-width="3" stroke-linecap="round"/>
                    <!-- Eyes -->
                    <circle cx="48" cy="52" r="4.5" fill="#1e293b"/>
                    <circle cx="49.5" cy="50.5" r="1.5" fill="#fff"/>
                    <circle cx="72" cy="52" r="4.5" fill="#1e293b"/>
                    <circle cx="73.5" cy="50.5" r="1.5" fill="#fff"/>
                </g>
            </svg>`,
        ellie: `
            <svg viewBox="0 0 120 120" aria-hidden="true">
                <g class="animal-svg-inner">
                    <!-- Big floppy ears -->
                    <ellipse cx="24" cy="58" rx="19" ry="27" fill="#60a5fa"/>
                    <ellipse cx="26" cy="60" rx="12" ry="18" fill="#fbcfe8"/>
                    <ellipse cx="96" cy="58" rx="19" ry="27" fill="#60a5fa"/>
                    <ellipse cx="94" cy="60" rx="12" ry="18" fill="#fbcfe8"/>
                    <!-- Head -->
                    <circle cx="60" cy="58" r="31" fill="#93c5fd"/>
                    <!-- Cute water droplets -->
                    <circle cx="88" cy="24" r="4" fill="#38bdf8"/>
                    <circle cx="96" cy="32" r="3" fill="#7dd3fc"/>
                    <!-- Eyes & cheeks -->
                    <circle cx="47" cy="52" r="4.5" fill="#1e293b"/>
                    <circle cx="48.5" cy="50.5" r="1.5" fill="#fff"/>
                    <circle cx="73" cy="52" r="4.5" fill="#1e293b"/>
                    <circle cx="74.5" cy="50.5" r="1.5" fill="#fff"/>
                    <circle cx="39" cy="63" r="5" fill="#f9a8d4" opacity="0.65"/>
                    <circle cx="81" cy="63" r="5" fill="#f9a8d4" opacity="0.65"/>
                    <!-- Curled trunk -->
                    <path d="M52,63 C52,86 58,98 71,94 C78,92 80,83 73,81" fill="none" stroke="#60a5fa" stroke-width="13" stroke-linecap="round"/>
                    <path d="M52,63 C52,86 58,98 71,94 C78,92 80,83 73,81" fill="none" stroke="#93c5fd" stroke-width="8" stroke-linecap="round"/>
                </g>
            </svg>`,
        momo: `
            <svg viewBox="0 0 120 120" aria-hidden="true">
                <g class="animal-svg-inner">
                    <!-- Round ears -->
                    <circle cx="24" cy="56" r="14" fill="#92400e"/>
                    <circle cx="24" cy="56" r="8" fill="#fde68a"/>
                    <circle cx="96" cy="56" r="14" fill="#92400e"/>
                    <circle cx="96" cy="56" r="8" fill="#fde68a"/>
                    <!-- Head & hair tuft -->
                    <path d="M54,28 Q60,14 67,26 Q73,19 71,32" fill="none" stroke="#92400e" stroke-width="5" stroke-linecap="round"/>
                    <circle cx="60" cy="60" r="32" fill="#92400e"/>
                    <!-- Inner face -->
                    <circle cx="48" cy="53" r="15" fill="#fde68a"/>
                    <circle cx="72" cy="53" r="15" fill="#fde68a"/>
                    <ellipse cx="60" cy="70" rx="24" ry="18" fill="#fde68a"/>
                    <!-- Eyes & rosy cheeks -->
                    <circle cx="48" cy="53" r="4.5" fill="#1e293b"/>
                    <circle cx="49.5" cy="51.5" r="1.5" fill="#fff"/>
                    <circle cx="72" cy="53" r="4.5" fill="#1e293b"/>
                    <circle cx="73.5" cy="51.5" r="1.5" fill="#fff"/>
                    <circle cx="38" cy="66" r="5" fill="#fb7185" opacity="0.45"/>
                    <circle cx="82" cy="66" r="5" fill="#fb7185" opacity="0.45"/>
                    <!-- Nose & big grin -->
                    <circle cx="56" cy="63" r="2.2" fill="#78350f"/>
                    <circle cx="64" cy="63" r="2.2" fill="#78350f"/>
                    <path d="M46,72 Q60,84 74,72" fill="none" stroke="#78350f" stroke-width="3.5" stroke-linecap="round"/>
                </g>
            </svg>`,
        pao: `
            <svg viewBox="0 0 120 120" aria-hidden="true">
                <g class="animal-svg-inner">
                    <!-- Bamboo leaf -->
                    <path d="M88,24 Q104,16 106,32 Q92,38 88,24 Z" fill="#22c55e"/>
                    <!-- Black round ears -->
                    <circle cx="33" cy="34" r="14" fill="#1e293b"/>
                    <circle cx="87" cy="34" r="14" fill="#1e293b"/>
                    <!-- White head -->
                    <ellipse cx="60" cy="62" rx="34" ry="31" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
                    <!-- Eye patches -->
                    <ellipse cx="45" cy="58" rx="11" ry="13" transform="rotate(-14 45 58)" fill="#1e293b"/>
                    <ellipse cx="75" cy="58" rx="11" ry="13" transform="rotate(14 75 58)" fill="#1e293b"/>
                    <!-- Eyes -->
                    <circle cx="46" cy="56" r="3.5" fill="#fff"/>
                    <circle cx="46.8" cy="55.5" r="1.6" fill="#0f172a"/>
                    <circle cx="74" cy="56" r="3.5" fill="#fff"/>
                    <circle cx="74.8" cy="55.5" r="1.6" fill="#0f172a"/>
                    <!-- Cheeks -->
                    <circle cx="35" cy="70" r="5" fill="#fda4af" opacity="0.65"/>
                    <circle cx="85" cy="70" r="5" fill="#fda4af" opacity="0.65"/>
                    <!-- Nose & smile -->
                    <ellipse cx="60" cy="69" rx="6" ry="4.5" fill="#1e293b"/>
                    <path d="M52,77 Q60,84 68,77" fill="none" stroke="#1e293b" stroke-width="3" stroke-linecap="round"/>
                </g>
            </svg>`,
        foxy: `
            <svg viewBox="0 0 120 120" aria-hidden="true">
                <g class="animal-svg-inner">
                    <!-- Pointy ears -->
                    <polygon points="24,52 30,18 54,40" fill="#ea580c"/>
                    <polygon points="30,46 33,26 48,40" fill="#fef3c7"/>
                    <polygon points="96,52 90,18 66,40" fill="#ea580c"/>
                    <polygon points="90,46 87,26 72,40" fill="#fef3c7"/>
                    <!-- Fluffy head -->
                    <path d="M24,62 C24,38 40,30 60,30 C80,30 96,38 96,62 C96,82 76,94 60,94 C44,94 24,82 24,62 Z" fill="#f97316"/>
                    <!-- White cheeks -->
                    <path d="M25,64 Q42,60 60,82 Q78,60 95,64 C93,82 76,94 60,94 C44,94 27,82 25,64 Z" fill="#fff7ed"/>
                    <!-- Eyes -->
                    <circle cx="45" cy="56" r="4.5" fill="#1e293b"/>
                    <circle cx="46.5" cy="54.5" r="1.5" fill="#fff"/>
                    <circle cx="75" cy="56" r="4.5" fill="#1e293b"/>
                    <circle cx="76.5" cy="54.5" r="1.5" fill="#fff"/>
                    <!-- Nose & smile -->
                    <circle cx="60" cy="76" r="5" fill="#1e293b"/>
                    <path d="M53,84 Q60,89 67,84" fill="none" stroke="#1e293b" stroke-width="2.6" stroke-linecap="round"/>
                    <!-- Glowing firefly -->
                    <circle cx="98" cy="24" r="5" fill="#fde047"/>
                </g>
            </svg>`,
        ollie: `
            <svg viewBox="0 0 120 120" aria-hidden="true">
                <g class="animal-svg-inner">
                    <!-- Ear tufts -->
                    <polygon points="28,40 34,18 50,34" fill="#6366f1"/>
                    <polygon points="92,40 86,18 70,34" fill="#6366f1"/>
                    <!-- Plump owl body -->
                    <ellipse cx="60" cy="64" rx="34" ry="36" fill="#6366f1"/>
                    <!-- Wings -->
                    <ellipse cx="27" cy="70" rx="8" ry="20" fill="#4f46e5"/>
                    <ellipse cx="93" cy="70" rx="8" ry="20" fill="#4f46e5"/>
                    <!-- Belly -->
                    <ellipse cx="60" cy="80" rx="20" ry="16" fill="#e0e7ff"/>
                    <path d="M50,76 Q54,80 58,76 M62,76 Q66,80 70,76 M56,84 Q60,88 64,84" fill="none" stroke="#818cf8" stroke-width="2.5" stroke-linecap="round"/>
                    <!-- Big owl eyes -->
                    <circle cx="46" cy="54" r="14" fill="#fef9c3"/>
                    <circle cx="74" cy="54" r="14" fill="#fef9c3"/>
                    <circle cx="47" cy="54" r="7" fill="#1e293b"/>
                    <circle cx="49" cy="51.5" r="2.4" fill="#fff"/>
                    <circle cx="73" cy="54" r="7" fill="#1e293b"/>
                    <circle cx="75" cy="51.5" r="2.4" fill="#fff"/>
                    <!-- Beak -->
                    <polygon points="55,61 65,61 60,70" fill="#f59e0b"/>
                    <!-- Tiny golden star -->
                    <circle cx="96" cy="22" r="4" fill="#fde047"/>
                </g>
            </svg>`
    };

    // ---------- Lightweight Web Audio Synthesizer ----------
    let audioCtx = null;
    let soundEnabled = true;

    function ensureAudio() {
        if (!soundEnabled) return null;
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return null;
        if (!audioCtx) {
            try { audioCtx = new Ctor(); } catch { return null; }
        }
        if (audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => {});
        }
        return audioCtx;
    }

    function playTick(isHour) {
        const ctx = ensureAudio();
        if (!ctx) return;
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(isHour ? 520 : 760, t);
        osc.frequency.exponentialRampToValueAtTime(isHour ? 260 : 410, t + 0.045);
        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.055);
    }

    function playSuccessBell() {
        const ctx = ensureAudio();
        if (!ctx) return;
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, i) => {
            const t = ctx.currentTime + i * 0.08;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, t);
            gain.gain.setValueAtTime(0.16, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(t);
            osc.stop(t + 0.38);
        });
    }

    function playGentleBoing() {
        const ctx = ensureAudio();
        if (!ctx) return;
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(340, t);
        osc.frequency.exponentialRampToValueAtTime(220, t + 0.18);
        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.24);
    }

    function playFanfare() {
        const ctx = ensureAudio();
        if (!ctx) return;
        const notes = [523.25, 659.25, 783.99, 659.25, 1046.5];
        const times = [0, 0.11, 0.22, 0.33, 0.46];
        notes.forEach((freq, i) => {
            const t = ctx.currentTime + times[i];
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, t);
            gain.gain.setValueAtTime(0.18, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(t);
            osc.stop(t + 0.48);
        });
    }

    function speakText(text) {
        if (!soundEnabled || typeof window.speechSynthesis === 'undefined') return;
        try {
            window.speechSynthesis.cancel();
            const utter = new SpeechSynthesisUtterance(text);
            utter.rate = 0.96;
            utter.pitch = 1.08;
            window.speechSynthesis.speak(utter);
        } catch {
            // Ignore speech synthesis errors on restricted browsers
        }
    }

    // ---------- DOM Refs ----------
    const $ = id => document.getElementById(id);
    const screenMenu = $('screen-menu');
    const screenPlay = $('screen-play');
    const screenCelebrate = $('screen-celebrate');
    const btnMenu = $('btn-menu');
    const btnHelpers = $('btn-helpers');
    const btnSound = $('btn-sound');
    const progressTrail = $('progress-trail');
    const freeplayPill = $('freeplay-pill');

    const skyBackdrop = $('sky-backdrop');
    const skyStars = $('sky-stars');
    const skySun = $('sky-sun');
    const skyMoon = $('sky-moon');

    const albumCount = $('album-count');
    const stickerRow = $('sticker-row');
    const modesGrid = $('modes-grid');
    const btnFreeplay = $('btn-freeplay');

    const periodTag = $('period-tag');
    const animalStage = $('animal-stage');
    const animalName = $('animal-name');
    const missionText = $('mission-text');
    const targetLabel = $('target-label');
    const targetDigital = $('target-digital');
    const targetSpoken = $('target-spoken');
    const btnSpeak = $('btn-speak');
    const ampmToggle = $('ampm-toggle');
    const btnAm = $('btn-am');
    const btnPm = $('btn-pm');

    const clockSvg = $('zoo-clock');
    const clockMarks = $('clock-marks');
    const hourHandEl = $('hour-hand');
    const minuteHandEl = $('minute-hand');
    const ghostHourEl = $('ghost-hour');
    const ghostMinuteEl = $('ghost-minute');
    const nudgeMinutesGroup = $('nudge-minutes-group');
    const btnHourPrev = $('btn-hour-prev');
    const btnHourNext = $('btn-hour-next');
    const btnMinPrev = $('btn-min-prev');
    const btnMinNext = $('btn-min-next');
    const feedbackBanner = $('feedback-banner');
    const btnBell = $('btn-bell');

    const celebrateBadge = $('celebrate-badge');
    const celebrateTitle = $('celebrate-title');
    const celebrateStars = $('celebrate-stars');
    const celebrateSummary = $('celebrate-summary');
    const celebrateParade = $('celebrate-parade');
    const newStickersNote = $('new-stickers-note');
    const btnPlayAgain = $('btn-play-again');
    const btnNextMode = $('btn-next-mode');
    const btnBackModes = $('btn-back-modes');
    const confettiCanvas = $('confetti-canvas');

    // ---------- Game State ----------
    let progress = L.loadProgress();
    let view = 'menu'; // 'menu' | 'play' | 'freeplay' | 'celebrate'
    let currentMode = L.MODES.oclock;
    let roundStops = [];
    let stopIndex = 0;
    let wrongTriesOnStop = 0;
    let totalMistakes = 0;
    let isTransitioning = false;
    let showHelpers = true;

    // Current player-controlled clock state (24h so AM/PM & sky work seamlessly)
    let clockHour24 = 9;
    let clockMinute = 0;
    let activeDragHand = null; // 'hour' | 'minute' | null
    let advanceTimer = null;

    // ---------- Sky & Stars Setup ----------
    function populateSkyStars() {
        const frag = document.createDocumentFragment();
        const coords = [
            [8, 12], [18, 22], [27, 9], [36, 18], [46, 11], [58, 20],
            [68, 8], [76, 19], [86, 12], [92, 26], [14, 34], [62, 32],
            [82, 36], [42, 29], [23, 41], [72, 42]
        ];
        coords.forEach(([x, y], i) => {
            const dot = document.createElement('div');
            dot.className = 'sky-star';
            dot.style.left = `${x}%`;
            dot.style.top = `${y}%`;
            dot.style.animationDelay = `${(i * 0.37) % 2.8}s`;
            if (i % 3 === 0) {
                dot.style.width = '8px';
                dot.style.height = '8px';
            }
            frag.appendChild(dot);
        });
        skyStars.appendChild(frag);
    }

    function applySky(hour24, minute) {
        const sky = L.skyStateForTime(hour24, minute);
        const root = document.documentElement.style;
        root.setProperty('--sky-top', sky.top);
        root.setProperty('--sky-mid', sky.mid);
        root.setProperty('--sky-bot', sky.bottom);
        root.setProperty('--hill-back', sky.hillBack);
        root.setProperty('--hill-front', sky.hillFront);

        skyStars.style.opacity = String(sky.starOpacity);

        // Parabolic sun arc high across the upper sky
        const sunX = 10 + sky.sunProgress * 80;
        const sunArc = Math.sin(sky.sunProgress * Math.PI);
        const sunY = 24 - sunArc * 14;
        skySun.style.left = `${sunX}%`;
        skySun.style.top = `${sunY}%`;
        skySun.style.opacity = String(sky.sunOpacity);

        // Parabolic moon arc high across the upper night sky
        const moonX = 14 + sky.moonProgress * 72;
        const moonArc = Math.sin(sky.moonProgress * Math.PI);
        const moonY = 22 - moonArc * 12;
        skyMoon.style.left = `${moonX}%`;
        skyMoon.style.top = `${moonY}%`;
        skyMoon.style.opacity = String(sky.moonOpacity);

        // Soften clouds at night
        skyBackdrop.querySelectorAll('.cloud').forEach(cloud => {
            cloud.style.opacity = sky.isDark ? '0.2' : '0.78';
        });
    }

    // ---------- Build SVG Clock Dial ----------
    function createSvgEl(tag, attrs) {
        const el = document.createElementNS(SVG_NS, tag);
        for (const [k, v] of Object.entries(attrs)) {
            el.setAttribute(k, String(v));
        }
        return el;
    }

    function buildClockDial() {
        const cx = 180;
        const cy = 180;
        clockMarks.innerHTML = '';

        // 60 tick marks
        for (let i = 0; i < 60; i++) {
            const rad = ((i * 6) - 90) * (Math.PI / 180);
            const isMajor = i % 5 === 0;
            const rOuter = 148;
            const rInner = isMajor ? 136 : 142;
            const line = createSvgEl('line', {
                x1: (cx + Math.cos(rad) * rInner).toFixed(2),
                y1: (cy + Math.sin(rad) * rInner).toFixed(2),
                x2: (cx + Math.cos(rad) * rOuter).toFixed(2),
                y2: (cy + Math.sin(rad) * rOuter).toFixed(2),
                stroke: isMajor ? '#92400e' : '#cbd5e1',
                'stroke-width': isMajor ? 4 : 2,
                'stroke-linecap': 'round'
            });
            clockMarks.appendChild(line);
        }

        // 12 outer minute helpers (:00, :05 ... :55) and 12 bold hour numerals
        for (let h = 1; h <= 12; h++) {
            const rad = ((h * 30) - 90) * (Math.PI / 180);

            // Outer minute helper pill on rim
            const minVal = (h % 12) * 5;
            const rHelp = 162;
            const hx = cx + Math.cos(rad) * rHelp;
            const hy = cy + Math.sin(rad) * rHelp;
            clockMarks.appendChild(createSvgEl('circle', {
                cx: hx.toFixed(1),
                cy: hy.toFixed(1),
                r: 12.5,
                class: 'clock-min-helper-bg'
            }));
            const minTxt = createSvgEl('text', {
                x: hx.toFixed(1),
                y: hy.toFixed(1),
                class: 'clock-min-helper'
            });
            minTxt.textContent = String(minVal).padStart(2, '0');
            clockMarks.appendChild(minTxt);

            // Hour number inside dial
            const rNum = 114;
            const nx = cx + Math.cos(rad) * rNum;
            const ny = cy + Math.sin(rad) * rNum;
            const numEl = createSvgEl('text', {
                x: nx.toFixed(1),
                y: ny.toFixed(1),
                class: 'clock-hour-num',
                'data-hour': h
            });
            numEl.textContent = String(h);
            clockMarks.appendChild(numEl);
        }
    }

    function renderClockHands() {
        const { hour12 } = L.to12Hour(clockHour24);
        const { hourAngle, minuteAngle } = L.handAngles(hour12, clockMinute);
        hourHandEl.setAttribute('transform', `rotate(${hourAngle} 180 180)`);
        minuteHandEl.setAttribute('transform', `rotate(${minuteAngle} 180 180)`);
    }

    function updateHelperToggleUI() {
        clockSvg.classList.toggle('hide-helpers', !showHelpers);
        btnHelpers.classList.toggle('active', showHelpers);
        btnHelpers.setAttribute('aria-pressed', String(showHelpers));
    }

    function hideGhostHints() {
        ghostHourEl.classList.remove('visible');
        ghostMinuteEl.classList.remove('visible');
    }

    function showGhostHintsFor(stop) {
        const { hourAngle, minuteAngle } = L.handAngles(stop.hour12, stop.minute);
        ghostHourEl.setAttribute('transform', `rotate(${hourAngle} 180 180)`);
        ghostMinuteEl.setAttribute('transform', `rotate(${minuteAngle} 180 180)`);
        ghostHourEl.classList.add('visible');
        ghostMinuteEl.classList.add('visible');
    }

    // ---------- Menu Rendering ----------
    function renderMenu() {
        progress = L.loadProgress();
        const collected = new Set(progress.helpedAnimals);
        albumCount.textContent = `${collected.size} / ${L.ANIMALS.length} collected`;

        stickerRow.innerHTML = '';
        L.ANIMALS.forEach(animal => {
            const has = collected.has(animal.id);
            const slot = document.createElement('div');
            slot.className = `sticker-slot ${has ? 'collected' : 'locked'}`;
            slot.title = has ? `${animal.name} — Helped!` : `${animal.shortName} — Play to collect!`;
            slot.innerHTML = `${ANIMAL_SVGS[animal.id]}<span class="sticker-name">${has ? animal.shortName : '?'}</span>`;
            stickerRow.appendChild(slot);
        });

        modesGrid.innerHTML = '';
        MODE_ORDER.forEach(modeId => {
            const m = L.MODES[modeId];
            const wins = progress.modeWins[modeId] || 0;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'mode-card';
            btn.id = `mode-btn-${m.id}`;
            btn.innerHTML = `
                <span class="mode-icon-wrap" aria-hidden="true">${m.icon}</span>
                <span class="mode-info">
                    <span class="mode-name">${m.name}</span>
                    <span class="mode-desc">${m.desc}</span>
                    <span class="mode-wins">${wins > 0 ? `⭐ Completed ${wins}×` : 'Tap to start!'}</span>
                </span>
            `;
            btn.addEventListener('click', () => startChallenge(m.id));
            modesGrid.appendChild(btn);
        });
    }

    // ---------- Screen Switching ----------
    function showScreen(nextView) {
        if (advanceTimer) {
            clearTimeout(advanceTimer);
            advanceTimer = null;
        }
        view = nextView;
        screenMenu.hidden = nextView !== 'menu';
        screenPlay.hidden = nextView !== 'play' && nextView !== 'freeplay';
        screenCelebrate.hidden = nextView !== 'celebrate';

        btnMenu.hidden = nextView === 'menu';
        btnHelpers.hidden = nextView !== 'play' && nextView !== 'freeplay';
        progressTrail.hidden = nextView !== 'play';
        freeplayPill.hidden = nextView !== 'freeplay';

        if (nextView === 'menu') {
            renderMenu();
            applySky(9, 30);
        }
    }

    // ---------- Challenge Round Flow ----------
    function renderProgressTrail() {
        progressTrail.innerHTML = '';
        roundStops.forEach((stop, idx) => {
            const dot = document.createElement('span');
            dot.className = 'trail-dot';
            if (idx < stopIndex) {
                dot.classList.add('done');
                dot.textContent = '⭐';
            } else if (idx === stopIndex) {
                dot.classList.add('current');
                dot.textContent = stop.animal.emoji;
            } else {
                dot.textContent = stop.animal.emoji;
                dot.style.opacity = '0.5';
            }
            dot.title = stop.animal.name;
            progressTrail.appendChild(dot);
        });
    }

    function setDigitalDisplay(hour12, minute) {
        const h = L.normalize12Hour(hour12);
        const m = String(minute).padStart(2, '0');
        targetDigital.innerHTML = `<span class="h-part">${h}</span><span class="colon-part">:</span><span class="m-part">${m}</span>`;
    }

    function loadStop(index) {
        stopIndex = index;
        wrongTriesOnStop = 0;
        isTransitioning = false;
        hideGhostHints();

        const stop = roundStops[stopIndex];
        renderProgressTrail();

        const periodEmoji = stop.hour24 < 8 ? '🌅' : stop.hour24 < 12 ? '☀️' : stop.hour24 < 17 ? '🌤️' : stop.hour24 < 20 ? '🌇' : '🌙';
        periodTag.textContent = `${periodEmoji} ${stop.animal.periodLabel}`;
        animalStage.classList.remove('celebrating', 'nudging');
        animalStage.innerHTML = ANIMAL_SVGS[stop.animal.id];
        animalName.textContent = stop.animal.name;
        missionText.textContent = stop.task;

        targetLabel.textContent = 'Set the clock to';
        setDigitalDisplay(stop.hour12, stop.minute);
        targetSpoken.textContent = stop.spoken;
        ampmToggle.hidden = true;

        // Place player's hands on the randomized starting time (preserving stop's period for sky)
        const isPm = stop.hour24 >= 12;
        clockHour24 = (stop.startHour12 % 12) + (isPm ? 12 : 0);
        clockMinute = stop.startMinute;
        renderClockHands();

        // Sky reflects this moment of the zoo day (sunrise -> noon -> sunset -> night!)
        applySky(stop.hour24, stop.minute);

        // Configure nudge controls to match mode difficulty
        const isOclock = currentMode.id === 'oclock';
        clockSvg.classList.toggle('oclock-mode', isOclock);
        nudgeMinutesGroup.hidden = isOclock;
        if (!isOclock) {
            const step = currentMode.nudgeMinutes;
            btnMinPrev.textContent = `−${step}m`;
            btnMinNext.textContent = `+${step}m`;
        }

        feedbackBanner.className = 'feedback-banner';
        feedbackBanner.textContent = isOclock
            ? 'Drag the short red hour hand, or tap a number!'
            : 'Drag the clock hands or tap the + / − buttons!';
        btnBell.disabled = false;
        btnBell.classList.remove('success-state');
        btnBell.textContent = '🔔 Ring the Zoo Bell!';

        speakText(L.formatSpeechPrompt(stop));
    }

    function startChallenge(modeId) {
        ensureAudio();
        currentMode = L.MODES[modeId] || L.MODES.oclock;
        showHelpers = currentMode.defaultHelpers;
        updateHelperToggleUI();
        roundStops = L.createRound(currentMode.id);
        totalMistakes = 0;
        showScreen('play');
        loadStop(0);
    }

    function handleRingBell() {
        if (view === 'freeplay') {
            randomizeFreePlayTime();
            return;
        }
        if (view !== 'play' || isTransitioning) return;

        ensureAudio();
        const stop = roundStops[stopIndex];
        const current12 = L.to12Hour(clockHour24).hour12;
        const result = L.checkTimeAnswer(
            { hour12: stop.hour12, minute: stop.minute },
            { hour12: current12, minute: clockMinute }
        );

        if (result.correct) {
            isTransitioning = true;
            playSuccessBell();
            hideGhostHints();
            animalStage.classList.remove('nudging');
            void animalStage.offsetWidth;
            animalStage.classList.add('celebrating');

            feedbackBanner.className = 'feedback-banner good';
            feedbackBanner.textContent = `🎉 ${stop.animal.cheer}`;
            btnBell.disabled = true;
            btnBell.classList.add('success-state');
            btnBell.textContent = '✨ Right on Time!';
            speakText(`Yay! ${stop.spoken}! ${stop.animal.cheer}`);

            advanceTimer = setTimeout(() => {
                if (stopIndex + 1 < roundStops.length) {
                    loadStop(stopIndex + 1);
                } else {
                    finishRound();
                }
            }, 1550);
        } else {
            wrongTriesOnStop += 1;
            totalMistakes += 1;
            playGentleBoing();
            animalStage.classList.remove('nudging');
            void animalStage.offsetWidth;
            animalStage.classList.add('nudging');

            feedbackBanner.className = 'feedback-banner hint';
            feedbackBanner.textContent = result.hint;

            if (wrongTriesOnStop >= 2) {
                showGhostHintsFor(stop);
            }
            speakText(result.hint);
        }
    }

    function finishRound() {
        const stars = totalMistakes === 0 ? 3 : totalMistakes <= 3 ? 2 : 1;
        const helpedIds = roundStops.map(s => s.animal.id);
        const saved = L.recordRoundWin(currentMode.id, helpedIds, stars);
        progress = saved.progress;

        showScreen('celebrate');
        applySky(18, 30); // Warm golden celebration sunset!
        playFanfare();
        launchConfetti();

        celebrateBadge.textContent = `🏆 ${currentMode.badge}`;
        celebrateTitle.textContent = stars === 3 ? 'Perfect Zoo Day!' : 'Amazing Zoo Day!';
        celebrateStars.textContent = '⭐'.repeat(stars) + '☆'.repeat(3 - stars);
        celebrateSummary.textContent = `You helped all ${roundStops.length} zoo friends right on time in ${currentMode.name} mode!`;

        celebrateParade.innerHTML = '';
        roundStops.forEach((stop, i) => {
            const tile = document.createElement('div');
            tile.className = 'parade-friend';
            tile.style.animationDelay = `${i * 0.14}s`;
            tile.innerHTML = `${ANIMAL_SVGS[stop.animal.id]}<span>${stop.animal.shortName}</span>`;
            celebrateParade.appendChild(tile);
        });

        if (saved.newlyCollected.length > 0) {
            const names = saved.newlyCollected
                .map(id => L.ANIMALS.find(a => a.id === id))
                .filter(Boolean)
                .map(a => a.shortName);
            newStickersNote.hidden = false;
            newStickersNote.textContent = `✨ New Zoo Album sticker${names.length > 1 ? 's' : ''}: ${names.join(', ')}!`;
        } else {
            newStickersNote.hidden = true;
        }

        const nextIdx = MODE_ORDER.indexOf(currentMode.id) + 1;
        if (nextIdx < MODE_ORDER.length) {
            const nextMode = L.MODES[MODE_ORDER[nextIdx]];
            btnNextMode.hidden = false;
            btnNextMode.textContent = `Try ${nextMode.name} →`;
            btnNextMode.dataset.modeId = nextMode.id;
        } else {
            btnNextMode.hidden = true;
        }

        speakText(`Hooray! Amazing zoo day! You earned ${stars} stars!`);
    }

    // ---------- Free Play Sandbox ----------
    function renderFreePlay() {
        const { hour12, period } = L.to12Hour(clockHour24);
        const animal = L.animalForTime(clockHour24);
        const sky = L.skyStateForTime(clockHour24, clockMinute);

        const phaseMap = {
            night: '🌙 Starry Night',
            dawn: '🌅 Sunrise',
            morning: '☀️ Sunny Morning',
            noon: '☀️ Bright Midday',
            afternoon: '🌤️ Afternoon',
            sunset: '🌇 Golden Sunset',
            dusk: '🌆 Twilight'
        };
        periodTag.textContent = phaseMap[sky.phase] || '☀️ Zoo Day';

        if (animalStage.dataset.animalId !== animal.id) {
            animalStage.dataset.animalId = animal.id;
            animalStage.innerHTML = ANIMAL_SVGS[animal.id];
        }
        animalName.textContent = animal.name;
        missionText.textContent = animal.tasks[0];

        targetLabel.textContent = 'Clock shows';
        setDigitalDisplay(hour12, clockMinute);
        targetSpoken.textContent = `${L.formatSpokenTime(hour12, clockMinute)} (${period})`;
        ampmToggle.hidden = false;
        btnAm.classList.toggle('active', period === 'AM');
        btnPm.classList.toggle('active', period === 'PM');

        renderClockHands();
        applySky(clockHour24, clockMinute);
    }

    function startFreePlay() {
        ensureAudio();
        currentMode = L.MODES.five;
        showHelpers = true;
        updateHelperToggleUI();
        hideGhostHints();
        clockHour24 = 8;
        clockMinute = 30;
        animalStage.dataset.animalId = '';
        showScreen('freeplay');

        clockSvg.classList.remove('oclock-mode');
        nudgeMinutesGroup.hidden = false;
        btnMinPrev.textContent = '−5m';
        btnMinNext.textContent = '+5m';
        feedbackBanner.className = 'feedback-banner';
        feedbackBanner.textContent = 'Spin either hand to explore day & night at the zoo!';
        btnBell.disabled = false;
        btnBell.classList.remove('success-state');
        btnBell.textContent = '🎲 Surprise Time!';
        renderFreePlay();
    }

    function randomizeFreePlayTime() {
        ensureAudio();
        clockHour24 = 6 + Math.floor(Math.random() * 16); // 6 AM to 9 PM
        clockMinute = Math.floor(Math.random() * 12) * 5;
        playTick(true);
        renderFreePlay();
        const { hour12, period } = L.to12Hour(clockHour24);
        speakText(`${L.formatSpokenTime(hour12, clockMinute)} ${period === 'AM' ? 'in the morning' : ''}`);
    }

    // ---------- Interactive Clock Dragging & Clicking ----------
    function pointerAngleDeg(event) {
        const rect = clockSvg.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = event.clientX - cx;
        const dy = event.clientY - cy;
        const dist = Math.hypot(dx, dy) / (rect.width / 2); // normalized 0..1
        const rad = Math.atan2(dy, dx); // 0 = 3 o'clock
        const deg = (rad * 180) / Math.PI + 90; // 0 = 12 o'clock
        return { angle: ((deg % 360) + 360) % 360, dist };
    }

    function shortestAngleDiff(a, b) {
        let d = Math.abs(a - b) % 360;
        return d > 180 ? 360 - d : d;
    }

    function chooseDragHand(angle, dist, targetEl) {
        // In O'Clock mode, every drag controls the hour hand directly!
        if (view === 'play' && currentMode.id === 'oclock') return 'hour';

        if (targetEl && targetEl.closest && targetEl.closest('#hour-hand')) return 'hour';
        if (targetEl && targetEl.closest && targetEl.closest('#minute-hand')) return 'minute';

        const { hour12 } = L.to12Hour(clockHour24);
        const { hourAngle, minuteAngle } = L.handAngles(hour12, clockMinute);
        const diffH = shortestAngleDiff(angle, hourAngle);
        const diffM = shortestAngleDiff(angle, minuteAngle);

        // If closer to center & reasonably near hour hand, grab hour; else prefer whichever hand is nearer
        if (dist < 0.56 && diffH <= 42) return 'hour';
        return diffH + 8 < diffM && dist < 0.72 ? 'hour' : 'minute';
    }

    function applyDragAt(angle) {
        if (!activeDragHand) return;
        const prevH = clockHour24;
        const prevM = clockMinute;

        if (activeDragHand === 'hour') {
            const nextH12 = L.angleToHour(angle);
            const isPm = clockHour24 >= 12;
            clockHour24 = (nextH12 % 12) + (isPm ? 12 : 0);
            if (view === 'play' && currentMode.id === 'oclock') {
                clockMinute = 0;
            }
        } else {
            const step = view === 'freeplay' ? 5 : currentMode.stepMinutes;
            const snappedMin = L.angleToMinute(angle, step);
            const next = L.applyMinuteDrag(clockHour24, clockMinute, snappedMin);
            clockHour24 = next.hour24;
            clockMinute = next.minute;
        }

        if (clockHour24 !== prevH || clockMinute !== prevM) {
            playTick(activeDragHand === 'hour');
            renderClockHands();
            if (view === 'freeplay') renderFreePlay();
        }
    }

    clockSvg.addEventListener('pointerdown', event => {
        if ((view !== 'play' && view !== 'freeplay') || isTransitioning) return;
        ensureAudio();
        const { angle, dist } = pointerAngleDeg(event);

        // Direct tap on an hour number in O'Clock mode snaps straight to that hour
        const numTarget = event.target && event.target.closest && event.target.closest('.clock-hour-num');
        if (numTarget && view === 'play' && currentMode.id === 'oclock') {
            const h12 = Number(numTarget.getAttribute('data-hour'));
            const isPm = clockHour24 >= 12;
            clockHour24 = (h12 % 12) + (isPm ? 12 : 0);
            clockMinute = 0;
            playTick(true);
            renderClockHands();
            return;
        }

        activeDragHand = chooseDragHand(angle, dist, event.target);
        clockSvg.classList.add('dragging');
        hourHandEl.classList.toggle('active-hand', activeDragHand === 'hour');
        minuteHandEl.classList.toggle('active-hand', activeDragHand === 'minute');
        if (clockSvg.setPointerCapture) {
            try { clockSvg.setPointerCapture(event.pointerId); } catch {}
        }
        applyDragAt(angle);
        event.preventDefault();
    });

    clockSvg.addEventListener('pointermove', event => {
        if (!activeDragHand) return;
        const { angle } = pointerAngleDeg(event);
        applyDragAt(angle);
        event.preventDefault();
    });

    function endDrag() {
        if (!activeDragHand) return;
        activeDragHand = null;
        clockSvg.classList.remove('dragging');
        hourHandEl.classList.remove('active-hand');
        minuteHandEl.classList.remove('active-hand');
    }

    clockSvg.addEventListener('pointerup', endDrag);
    clockSvg.addEventListener('pointercancel', endDrag);

    // ---------- Nudge Buttons & Keyboard ----------
    function nudgeHours(deltaHours) {
        if ((view !== 'play' && view !== 'freeplay') || isTransitioning) return;
        ensureAudio();
        clockHour24 = L.normalize24Hour(clockHour24 + deltaHours);
        playTick(true);
        renderClockHands();
        if (view === 'freeplay') renderFreePlay();
    }

    function nudgeMinutes(direction) {
        if ((view !== 'play' && view !== 'freeplay') || isTransitioning) return;
        ensureAudio();
        const step = view === 'freeplay' ? 5 : currentMode.nudgeMinutes;
        const next = L.stepTime(clockHour24, clockMinute, direction * step);
        clockHour24 = next.hour24;
        clockMinute = next.minute;
        playTick(false);
        renderClockHands();
        if (view === 'freeplay') renderFreePlay();
    }

    btnHourPrev.addEventListener('click', () => nudgeHours(-1));
    btnHourNext.addEventListener('click', () => nudgeHours(1));
    btnMinPrev.addEventListener('click', () => nudgeMinutes(-1));
    btnMinNext.addEventListener('click', () => nudgeMinutes(1));
    btnBell.addEventListener('click', handleRingBell);

    btnSpeak.addEventListener('click', () => {
        ensureAudio();
        if (view === 'play') {
            speakText(L.formatSpeechPrompt(roundStops[stopIndex]));
        } else if (view === 'freeplay') {
            const { hour12, period } = L.to12Hour(clockHour24);
            const animal = L.animalForTime(clockHour24);
            speakText(`It is ${L.formatSpokenTime(hour12, clockMinute)} ${period}. ${animal.name} is awake!`);
        }
    });

    btnAm.addEventListener('click', () => {
        if (view !== 'freeplay') return;
        if (clockHour24 >= 12) clockHour24 -= 12;
        playTick(true);
        renderFreePlay();
    });

    btnPm.addEventListener('click', () => {
        if (view !== 'freeplay') return;
        if (clockHour24 < 12) clockHour24 += 12;
        playTick(true);
        renderFreePlay();
    });

    btnMenu.addEventListener('click', () => {
        if (typeof window.speechSynthesis !== 'undefined') {
            try { window.speechSynthesis.cancel(); } catch {}
        }
        showScreen('menu');
    });

    btnFreeplay.addEventListener('click', startFreePlay);

    btnHelpers.addEventListener('click', () => {
        showHelpers = !showHelpers;
        updateHelperToggleUI();
        playTick(false);
    });

    btnSound.addEventListener('click', () => {
        soundEnabled = !soundEnabled;
        btnSound.textContent = soundEnabled ? '🔊' : '🔇';
        btnSound.setAttribute('aria-pressed', String(soundEnabled));
        if (!soundEnabled && typeof window.speechSynthesis !== 'undefined') {
            try { window.speechSynthesis.cancel(); } catch {}
        }
    });

    btnPlayAgain.addEventListener('click', () => startChallenge(currentMode.id));
    btnNextMode.addEventListener('click', () => {
        const nextId = btnNextMode.dataset.modeId;
        if (nextId) startChallenge(nextId);
    });
    btnBackModes.addEventListener('click', () => showScreen('menu'));

    window.addEventListener('keydown', event => {
        if (view !== 'play' && view !== 'freeplay') return;
        if (event.key === 'ArrowUp') {
            event.preventDefault();
            nudgeHours(1);
        } else if (event.key === 'ArrowDown') {
            event.preventDefault();
            nudgeHours(-1);
        } else if (event.key === 'ArrowRight') {
            event.preventDefault();
            if (view === 'play' && currentMode.id === 'oclock') nudgeHours(1);
            else nudgeMinutes(1);
        } else if (event.key === 'ArrowLeft') {
            event.preventDefault();
            if (view === 'play' && currentMode.id === 'oclock') nudgeHours(-1);
            else nudgeMinutes(-1);
        } else if (event.key === 'Enter' || event.key === ' ') {
            if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
            event.preventDefault();
            handleRingBell();
        } else if (event.key === 'h' || event.key === 'H') {
            showHelpers = !showHelpers;
            updateHelperToggleUI();
        } else if (event.key === 'r' || event.key === 'R') {
            btnSpeak.click();
        }
    });

    // ---------- Lightweight Celebration Confetti ----------
    function launchConfetti() {
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const ctx = confettiCanvas.getContext('2d');
        if (!ctx) return;
        confettiCanvas.width = window.innerWidth;
        confettiCanvas.height = window.innerHeight;

        const colors = ['#fbbf24', '#ef4444', '#3b82f6', '#10b981', '#ec4899', '#a855f7'];
        const pieces = Array.from({ length: 80 }, () => ({
            x: Math.random() * confettiCanvas.width,
            y: -20 - Math.random() * 140,
            vx: (Math.random() - 0.5) * 4.5,
            vy: 2.5 + Math.random() * 4.2,
            size: 7 + Math.random() * 6,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 0.22,
            color: colors[Math.floor(Math.random() * colors.length)]
        }));

        let frames = 0;
        function tick() {
            frames++;
            ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
            let alive = false;
            for (const p of pieces) {
                p.x += p.vx;
                p.y += p.vy;
                p.rot += p.vrot;
                p.vy += 0.05;
                if (p.y < confettiCanvas.height + 30) alive = true;
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(p.rot);
                ctx.fillStyle = p.color;
                ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
                ctx.restore();
            }
            if (alive && frames < 200) {
                requestAnimationFrame(tick);
            } else {
                ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
            }
        }
        requestAnimationFrame(tick);
    }

    // ---------- Init ----------
    populateSkyStars();
    buildClockDial();
    updateHelperToggleUI();
    showScreen('menu');
})();
