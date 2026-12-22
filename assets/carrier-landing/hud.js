// The glassy overlay: landing-light "meatball", line-up chevron, instrument
// panel, radio callouts, menus and the results card.
const L = window.CarrierLogic;
const $ = (id) => document.getElementById(id);

export function createHud() {
    const gauge = $('gauge'), g = gauge.getContext('2d');
    const ball = $('ball-dot'), ballBox = $('ball'), chevron = $('chevron');
    const callout = $('callout'), toast = $('toast');
    let calloutTimer = 0, toastTimer = 0;

    function sizeGauge() {
        const ratio = Math.min(2, devicePixelRatio || 1);
        const box = gauge.getBoundingClientRect();
        const w = Math.round((box.width || 240) * ratio), h = Math.round((box.height || 150) * ratio);
        if (gauge.width !== w || gauge.height !== h) {
            gauge.width = w;
            gauge.height = h;
        }
        return ratio;
    }

    function drawGauge(info) {
        const ratio = sizeGauge();
        const W = gauge.width / ratio, H = gauge.height / ratio;
        g.setTransform(ratio, 0, 0, ratio, 0, 0);
        g.clearRect(0, 0, W, H);
        const small = W < 200;
        const cx = W / 2, cy = H * (small ? 0.46 : 0.56);
        // Ladder.
        g.strokeStyle = 'rgba(235,250,252,0.75)';
        g.lineWidth = 1;
        const step = H / 11;
        const shift = ((info.altitude / 5) % 1) * step;
        for (let i = -6; i <= 6; i++) {
            const y = cy + i * step + shift;
            if (y < (small ? 28 : 8) || y > H - (small ? 40 : 8) || Math.abs(y - cy) < 10) continue;
            const half = Math.round((info.altitude / 5) - i) % 2 ? 6 : 12;
            g.beginPath();
            g.moveTo(cx - half, y);
            g.lineTo(cx + half, y);
            g.stroke();
        }
        // Horizon.
        g.save();
        g.translate(cx, cy);
        g.rotate(-info.bank);
        const lift = L.clamp(info.pitch / L.DEG, -20, 20) * 1.6;
        g.strokeStyle = 'rgba(235,250,252,0.9)';
        g.beginPath();
        const reach = small ? 0.24 : 0.34;
        g.moveTo(-W * reach, lift);
        g.lineTo(-16, lift);
        g.moveTo(16, lift);
        g.lineTo(W * reach, lift);
        g.stroke();
        g.setLineDash([2, 3]);
        g.beginPath();
        g.moveTo(-W * 0.6, lift);
        g.lineTo(-W * reach, lift);
        g.moveTo(W * reach, lift);
        g.lineTo(W * 0.6, lift);
        g.stroke();
        g.setLineDash([]);
        g.restore();
        // The plane symbol.
        g.strokeStyle = '#fff';
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(cx - 30, cy);
        g.lineTo(cx - 10, cy);
        g.arc(cx, cy, 10, Math.PI, 0, true);
        g.lineTo(cx + 30, cy);
        g.stroke();
        g.fillStyle = '#fff';
        g.beginPath();
        g.moveTo(cx, cy - 4);
        g.lineTo(cx + 4, cy + 4);
        g.lineTo(cx - 4, cy + 4);
        g.fill();
        // Readouts.
        g.fillStyle = '#fff';
        g.textBaseline = 'alphabetic';
        const read = (label, value, unit, x, align) => {
            g.textAlign = align;
            g.font = '600 9px system-ui, sans-serif';
            g.fillStyle = 'rgba(226,246,250,0.72)';
            g.fillText(label, x, H - 30);
            g.font = '700 19px system-ui, sans-serif';
            g.fillStyle = '#fff';
            g.fillText(value, x, H - 11);
            const w = g.measureText(value).width;
            g.font = '600 10px system-ui, sans-serif';
            g.fillStyle = 'rgba(226,246,250,0.72)';
            if (align === 'left') g.fillText(unit, x + w + 3, H - 11);
        };
        read('ABOVE DECK', String(Math.max(0, Math.round(info.altitude))), '', W - 12, 'right');
        read('SPEED kt', String(Math.round(info.speed * 1.944)), '', 12, 'left');
        g.textAlign = 'right';
        g.font = '600 11px system-ui, sans-serif';
        g.fillStyle = 'rgba(226,246,250,0.85)';
        g.fillText(info.distance > 0 ? `${Math.round(info.distance)} m${small ? '' : ' to deck'}` : small ? 'deck' : 'over the deck', W - 12, 18);
        // Power bar.
        g.textAlign = 'left';
        g.fillText('PWR', 12, 18);
        g.fillStyle = 'rgba(255,255,255,0.22)';
        const bar = small ? 36 : 50;
        g.fillRect(40, 11, bar, 6);
        g.fillStyle = info.throttle > 0.02 ? '#8ff0d8' : '#ffb46a';
        g.fillRect(40, 11, bar * info.throttle, 6);
    }

    const show = (id, on) => ($(id).hidden = !on);

    return {
        show,
        flight(info) {
            drawGauge(info);
            // Once told to go round, nothing keeps asking you to come down.
            const approaching = info.distance > -20 && info.airborne && !info.goRound;
            ballBox.classList.toggle('off', !approaching);
            if (approaching) {
                // The dot sits on the green lines for as long as it says ON PATH.
                ball.style.top = `${50 - info.ball * 40}%`;
                ball.dataset.level = info.glide;
                $('ball-word').textContent = info.glide === 'high' ? 'HIGH' : info.glide === 'low' ? 'LOW' : 'ON PATH';
            }
            const show = approaching && info.line !== 'on';
            chevron.style.opacity = show ? L.clamp(0.45 + Math.abs(info.lineError) / 8, 0, 1) : 0;
            if (show) chevron.dataset.side = info.line;
        },
        callout(text, ms = 2400) {
            callout.textContent = text;
            callout.classList.add('show');
            clearTimeout(calloutTimer);
            calloutTimer = setTimeout(() => callout.classList.remove('show'), ms);
        },
        clearCallout() {
            clearTimeout(calloutTimer);
            callout.classList.remove('show');
        },
        clearToast() {
            clearTimeout(toastTimer);
            toast.classList.remove('show');
        },
        toast(text) {
            toast.textContent = text;
            toast.classList.add('show');
            clearTimeout(toastTimer);
            toastTimer = setTimeout(() => toast.classList.remove('show'), 4200);
        },
        menu({ mission, help, best }) {
            const records = best[help] || {};
            const list = $('missions');
            list.textContent = '';
            L.MISSIONS.forEach((m, i) => {
                const open = L.isUnlocked(i, best, help);
                const stars = records[m.id]?.stars || 0;
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'mission';
                b.dataset.mission = i;
                b.disabled = !open;
                b.setAttribute('aria-pressed', String(i === mission));
                b.innerHTML = `<span class="num">${open ? i + 1 : '🔒'}</span><span class="name">${m.name}</span>` +
                    `<span class="stars" aria-label="${stars} of 3 stars">${'★'.repeat(stars)}<i>${'★'.repeat(3 - stars)}</i></span>`;
                list.appendChild(b);
            });
            $('mission-blurb').textContent = L.MISSIONS[mission].blurb;
            document.querySelectorAll('[data-help]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.help === help)));
            $('help-blurb').textContent = L.HELP[help].blurb;
            // Only an Ace works the throttle.
            $('keys-power').hidden = help !== 'ace';
            const record = records[L.MISSIONS[mission].id];
            $('best-line').textContent = record ? `${L.HELP[help].name} best: ${record.score} points` : '';
        },
        mission(name, windText) {
            $('mission-name').textContent = name;
            $('wind').textContent = windText;
        },
        results({ outcome, result, why, best, hasNext }) {
            const landed = outcome === 'landed';
            const titles = {
                splash: ['Splash!', 'The sea caught you this time. Try again!'],
                tower: ['Bump!', 'You met the bridge. Touch down sooner, or go around.'],
                ramp: ['Bump!', 'You clipped the back of the ship. Come in a little higher.'],
                side: ['Bump!', 'Too far to one side. Aim for the white lines.'],
                wingtip: ['Bump!', 'Level your wings before you touch down.'],
                hard: ['Bump!', 'That was too hard. Ease the nose up near the deck.'],
                hull: ['Bump!', 'You hit the side of the ship. Come in higher.']
            };
            const [title, line] = landed
                ? [result.stars === 3 ? 'Brilliant landing!' : result.stars === 2 ? 'Great landing!' : 'You made it!', '']
                : titles[why] || titles.splash;
            $('result-title').textContent = outcome === 'splash' ? 'Splash!' : title;
            $('result-line').textContent = outcome === 'splash' && why !== 'water' ? titles.splash[1] : line;
            $('result-line').hidden = landed;
            $('result-stars').hidden = !landed;
            $('result-score').hidden = !landed;
            $('result-parts').hidden = !landed;
            if (landed) {
                $('result-stars').innerHTML = '★'.repeat(result.stars) + `<i>${'★'.repeat(3 - result.stars)}</i>`;
                $('result-stars').setAttribute('aria-label', `${result.stars} of 3 stars`);
                $('result-score').innerHTML = `<b>${result.score}</b><small>out of 100${best ? ' · new best!' : ''}</small>`;
                $('result-parts').innerHTML = result.parts.map((p) =>
                    `<li><span class="label">${p.name}</span><span class="bar"><i style="width:${(p.points / p.max) * 100}%"></i></span>` +
                    `<span class="pts">${p.points}</span><span class="why">${p.text}</span></li>`).join('');
            }
            $('next').hidden = !(landed && hasNext);
        }
    };
}
