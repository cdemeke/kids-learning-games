import { Art, Avatar, Btn, Timer, Waiting, buzz, cx, html, sfx, useEffect, useRef, useState } from '../ui.js';

const MIN_GUESS = 1;
const MAX_GUESS = 40;
const START_GUESS = [5, 8, 12, 16, 22];

export default function JingleCount({ v, me, players, deadline, act }) {
  const [guess, setGuess] = useState(START_GUESS[0]);
  const [locked, setLocked] = useState(false);
  const holdTimer = useRef(null);
  const holdInt = useRef(null);
  const lastStep = useRef(v.step);

  const peek = v.step === 'peek';
  const guessing = v.step === 'guess';
  const reveal = v.step === 'reveal';
  const submitted = v.mine !== null || locked;

  // Reset picker for each new round.
  useEffect(() => {
    setGuess(START_GUESS[v.round] ?? 10);
    setLocked(false);
  }, [v.round]);

  // If the guess got lost on the way, unlock so it can be sent again.
  useEffect(() => {
    if (!locked || v.mine !== null) return undefined;
    const h = setTimeout(() => setLocked(false), 2000);
    return () => clearTimeout(h);
  }, [locked, v.mine]);

  // Sound cues when phases change.
  useEffect(() => {
    if (v.step === lastStep.current) return;
    lastStep.current = v.step;
    if (v.step === 'guess') { sfx('whoosh'); buzz(12); }
    else if (v.step === 'reveal') {
      const pts = v.roundPts?.[me.id] ?? 0;
      sfx(pts === 100 ? 'win' : pts >= 70 ? 'good' : 'pop');
      if (pts === 100) buzz([30, 30, 60]);
    }
  }, [v.step, v.round]);

  const stopHold = () => {
    clearTimeout(holdTimer.current);
    clearInterval(holdInt.current);
    holdTimer.current = null;
    holdInt.current = null;
  };

  useEffect(() => {
    addEventListener('blur', stopHold);
    addEventListener('pointerup', stopHold);
    addEventListener('pointercancel', stopHold);
    return () => {
      stopHold();
      removeEventListener('blur', stopHold);
      removeEventListener('pointerup', stopHold);
      removeEventListener('pointercancel', stopHold);
    };
  }, []);

  const stepVal = (delta) => {
    setGuess((n) => {
      const next = Math.max(MIN_GUESS, Math.min(MAX_GUESS, n + delta));
      if (next !== n) { sfx('tap'); buzz(6); }
      return next;
    });
  };

  const startHold = (delta) => (e) => {
    e.preventDefault();
    if (submitted) return;
    stopHold();
    stepVal(delta);
    holdTimer.current = setTimeout(() => {
      holdInt.current = setInterval(() => stepVal(delta), 85);
    }, 300);
  };

  const lockIn = () => {
    if (submitted || !guessing) return;
    stopHold();
    if (act({ guess }) === false) return; // offline: leave the button ready to try again
    setLocked(true);
    sfx('pop');
    buzz(16);
  };

  // Reveal rows sorted by closeness (guessers first, smallest error first).
  const revealRows = reveal
    ? players.map((p) => {
        const gVal = v.guesses?.[p.id];
        const has = gVal !== undefined;
        const off = has ? Math.abs(gVal - v.count) : Infinity;
        return { p, gVal, has, off, pts: v.roundPts?.[p.id] ?? 0 };
      }).sort((a, b) => a.off - b.off || b.pts - a.pts)
    : [];

  // Calculate non-overlapping item size during peek based on grid density.
  const cols = v.cols || 4;
  const rows = v.rows || 4;
  const cellPctW = (86 / cols) * 0.72;
  const cellPctH = (84 / rows) * 0.72;

  return html`<div class="jc full">
    <div class="hud jc-hud">
      <span class="round">${v.round + 1} of ${v.rounds}</span>
      ${reveal
        ? null : html`<${Timer} deadline=${deadline} total=${v.total} />`}
    </div>

    ${peek && html`
      <div class="jc-peek grow" key=${'peek-' + v.round}>
        <div class="jc-peek-head">
          <p class="big">Count the bells!</p>
        </div>
        <div class="jc-board grow">
          ${(v.items || []).map((it, i) => html`<div key=${i} class="jc-item"
            style=${{ left: `${it.x * 100}%`, top: `${it.y * 100}%`, width: `${cellPctW}%`, height: `${cellPctH}%`, transform: `translate(-50%, -50%) rotate(${it.r}deg)` }}>
            <${Art} name=${'items/' + it.kind} class="jc-item-art" />
          </div>`)}
        </div>
      </div>
    `}

    ${guessing && html`
      <div class="jc-guess grow" key=${'guess-' + v.round}>
        <div class="mid">
          <${Art} name="items/bell" size=${54} class="plop" />
          <h2 class="big">How many bells?</h2>
        </div>

        <div class="jc-picker card">
          <div class="jc-num-row">
            <button type="button" class="jc-pm" disabled=${submitted || guess <= MIN_GUESS}
              onPointerDown=${startHold(-1)} onPointerUp=${stopHold} onPointerCancel=${stopHold} onPointerLeave=${stopHold}
              onContextMenu=${(e) => e.preventDefault()} aria-label="Minus one">-</button>
            <output class="jc-num" aria-live="polite">${submitted && v.mine !== null ? v.mine : guess}</output>
            <button type="button" class="jc-pm" disabled=${submitted || guess >= MAX_GUESS}
              onPointerDown=${startHold(1)} onPointerUp=${stopHold} onPointerCancel=${stopHold} onPointerLeave=${stopHold}
              onContextMenu=${(e) => e.preventDefault()} aria-label="Plus one">+</button>
          </div>
          <div class="jc-slider-wrap">
            <span>${MIN_GUESS}</span>
            <input type="range" class="jc-slider" min=${MIN_GUESS} max=${MAX_GUESS} value=${submitted && v.mine !== null ? v.mine : guess}
              disabled=${submitted}
              onInput=${(e) => setGuess(Number(e.target.value))}
              aria-label="Number of bells" />
            <span>${MAX_GUESS}</span>
          </div>
        </div>

        <${Btn} big onClick=${lockIn} disabled=${submitted}>${submitted ? 'Locked in!' : 'Lock it in'}<//>
        <${Waiting} players=${players} done=${v.in} text="Waiting for" />
      </div>
    `}

    ${reveal && html`
      <div class="jc-reveal grow" key=${'rev-' + v.round}>
        <div class="jc-answer plop">
          <${Art} name="items/bell" size=${84} class="swing" />
          <div>
            <p class="jc-answer-label">There were</p>
            <h2 class="big jc-answer-num">${v.count} ${v.count === 1 ? 'bell' : 'bells'}</h2>
            ${v.guesses?.[me.id] !== undefined && html`<p class="jc-answer-label">You guessed ${v.guesses[me.id]}: +${v.roundPts?.[me.id] ?? 0}</p>`}
          </div>
        </div>
        <div class="jc-heads" aria-hidden="true"><span>Guess</span><span>Points</span></div>
        <ol class="jc-rows grow">
          ${revealRows.map((r) => html`<li key=${r.p.id} class=${cx('jc-row', r.p.id === me.id && 'me', r.off === 0 && 'exact')}>
            <${Avatar} p=${r.p} size=${38} />
            <span class="jc-rname"><b>${r.p.name}</b><span>${!r.has ? 'No guess' : r.off === 0 ? 'Spot on!' : `Off by ${r.off}`}</span></span>
            <b class="jc-rguess">${r.has ? r.gVal : '–'}</b>
            <span class="jc-rpts">+${r.pts}</span>
          </li>`)}
        </ol>
      </div>
    `}

    <style>
      .play-jingle-count { padding: 0; overflow: hidden; }
      .jc { flex: 1; display: flex; flex-direction: column; min-height: 0; padding: calc(var(--safe-t) + 10px) var(--pad) calc(var(--safe-b) + 14px); gap: 10px; align-items: center; }
      .jc > * { width: 100%; max-width: 560px; }
      .jc-hud .liveboard { gap: 4px; flex: 1; justify-content: flex-end; }
      .jc-hud .lb { font-size: 13.5px; padding: 2px 6px 2px 3px; gap: 3px; }
      .jc-hud .lb .avatar { width: 24px !important; height: 24px !important; }

      .jc-peek { display: flex; flex-direction: column; gap: 8px; min-height: 0; }
      .jc-peek-head { flex: none; display: flex; align-items: center; justify-content: center; gap: 10px; }
      .jc-board { position: relative; background: rgb(42 8 15/.55); border: 3px solid rgb(248 235 211/.25); border-radius: 22px; overflow: hidden; }
      .jc-item { position: absolute; display: grid; place-items: center; pointer-events: none; }
      .jc-item-art { width: 100%; height: 100%; object-fit: contain; filter: drop-shadow(0 3px 4px rgb(0 0 0/.35)); }

      .jc-guess { display: flex; flex-direction: column; justify-content: center; gap: 14px; min-height: 0; }
      .jc-picker { display: flex; flex-direction: column; gap: 16px; padding: 18px 16px; box-shadow: 0 5px 0 #c9ad83; }
      .jc-num-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
      .jc-pm { width: 72px; height: 72px; border: 0; border-radius: 20px; background: var(--crimson); color: var(--cream); font: 400 40px/1 var(--display); box-shadow: 0 5px 0 var(--deep); touch-action: none; user-select: none; -webkit-user-select: none; display: grid; place-items: center; }
      .jc-pm:active:not(:disabled) { transform: translateY(4px); box-shadow: 0 1px 0 var(--deep); }
      .jc-pm:disabled { opacity: .45; }
      .jc-num { flex: 1; text-align: center; font: 400 clamp(50px, 14vw, 68px)/1 var(--display); color: var(--ink); }
      .jc-slider-wrap { display: flex; align-items: center; gap: 10px; font-weight: 800; font-size: 15px; color: var(--ink-soft); }
      .jc-slider { flex: 1; height: 34px; accent-color: var(--crimson); touch-action: pan-x; cursor: pointer; }

      .jc-reveal { display: flex; flex-direction: column; gap: 12px; min-height: 0; }
      .jc-answer { flex: none; display: flex; align-items: center; justify-content: center; gap: 14px; padding: 6px 16px; }
      .jc-answer-label { font-weight: 700; font-size: 15px; opacity: .88; }
      .jc-answer-num { color: var(--gold); text-align: left; font-size: clamp(34px, 11vw, 54px); }
      .jc-rows { overflow-y: auto; display: flex; flex-direction: column; gap: 7px; padding: 4px; }
      .jc-heads { display: flex; justify-content: flex-end; gap: 14px; padding: 0 18px; margin-bottom: -8px; font-weight: 700; font-size: 14px; }
      .jc-row { display: flex; align-items: center; gap: 10px; background: rgb(0 0 0/.26); border-radius: 14px; padding: 7px 12px 7px 8px; }
      .jc-row.exact { background: var(--leaf); }
      .jc-row.me { outline: 3px solid var(--gold); }
      .jc-rname { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.2; }
      .jc-rname b { font-size: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .jc-rname span { font-size: 13.5px; opacity: .88; }
      .jc-rguess { font: 400 22px/1 var(--display); min-width: 34px; text-align: center; }
      .jc-rpts { font: 400 18px/1 var(--display); color: var(--gold); min-width: 46px; text-align: right; }
      .jc-row.exact .jc-rpts { color: #fff; }
    </style>
  </div>`;
}
