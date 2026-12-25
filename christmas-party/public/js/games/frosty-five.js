import { Avatar, Timer, buzz, cx, html, sfx, useEffect, useMemo, useRef, useState } from '../ui.js';

const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
const RANK_STATE = { x: 1, y: 2, g: 3 };

function MiniDots({ rows }) {
  return html`<div class="ff-mini" aria-hidden="true">
    ${Array.from({ length: 6 }, (_, ri) => {
      const r = rows[ri];
      return html`<div key=${ri} class="ff-md-row">
        ${Array.from({ length: 5 }, (_, ci) => html`<span key=${ci} class=${cx('ff-md', r ? 'ff-c-' + r[ci] : '')}></span>`)}
      </div>`;
    })}
  </div>`;
}

export default function FrostyFive({ v, me, players, deadline, act }) {
  const [typed, setTyped] = useState('');
  const [shake, setShake] = useState(0);
  const [hint, setHint] = useState('');
  const [flipRow, setFlipRow] = useState(-1);
  const prevLen = useRef(v.mine.length);
  const byId = (id) => players.find((p) => p.id === id);

  useEffect(() => {
    if (v.mine.length > prevLen.current) {
      setFlipRow(v.mine.length - 1);
      setTyped('');
      const last = v.mine[v.mine.length - 1];
      if (last?.r === 'ggggg') { sfx('win'); buzz([30, 30, 60]); }
      else { sfx('pop'); buzz(10); }
    }
    prevLen.current = v.mine.length;
  }, [v.mine.length]);

  const keyStates = useMemo(() => {
    const map = {};
    for (const row of v.mine) {
      for (let i = 0; i < 5; i++) {
        const ch = row.w[i], st = row.r[i];
        if (!map[ch] || RANK_STATE[st] > RANK_STATE[map[ch]]) map[ch] = st;
      }
    }
    return map;
  }, [v.mine]);

  const playing = v.step === 'play' && !v.done;

  const nope = (why) => { setHint(why); setShake((n) => n + 1); sfx('bad'); buzz(30); };

  const pressKey = (k) => {
    if (!playing) return;
    if (k !== 'ENTER') setHint('');
    if (k === 'DEL') {
      setTyped((t) => t.slice(0, -1));
      sfx('tap');
      return;
    }
    if (k === 'ENTER') {
      if (typed.length < 5) {
        return nope('Type five letters first');
      }
      if (v.mine.some((r) => r.w === typed)) return nope('You tried that one already');
      act({ guess: typed });
      return;
    }
    if (/^[A-Z]$/.test(k) && typed.length < 5) {
      setTyped((t) => (t.length < 5 ? t + k : t));
      sfx('tap');
      buzz(5);
    }
  };

  useEffect(() => {
    if (!playing) return undefined;
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Backspace') { e.preventDefault(); pressKey('DEL'); }
      else if (e.key === 'Enter') { e.preventDefault(); pressKey('ENTER'); }
      else if (/^[a-zA-Z]$/.test(e.key)) { e.preventDefault(); pressKey(e.key.toUpperCase()); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playing, typed]);

  const others = v.progress.filter((p) => p.id !== me.id);
  const firstSolverName = v.firstSolver ? byId(v.firstSolver)?.name : null;

  return html`
    <div class="hud">
      <span class="round">Frosty Five</span>
      <${Timer} deadline=${deadline} total=${v.total} />
    </div>

    ${others.length > 0 && playing && html`
      <div class="ff-strip full" aria-label="Everyone else">
        ${others.map((o) => {
          const p = byId(o.id);
          return html`<div key=${o.id} class=${cx('ff-opp', o.done === 'won' && 'won')}>
            <${Avatar} p=${p} size=${28} />
            <${MiniDots} rows=${o.r} />
          </div>`;
        })}
      </div>
    `}

    ${playing && v.capped && firstSolverName && html`
      <div class="ff-cap plop">${firstSolverName} cracked it! Hurry up</div>
    `}

    ${playing ? html`
      <div class="ff-board-wrap grow">
        <div class="ff-board">
          ${Array.from({ length: 6 }, (_, ri) => {
            const committed = v.mine[ri];
            const isCur = ri === v.mine.length;
            const letters = committed ? committed.w : isCur ? typed : '';
            return html`<div key=${isCur ? `cur-${shake}` : ri} class=${cx('ff-row', isCur && shake > 0 && 'shake')}>
              ${Array.from({ length: 5 }, (_, ci) => {
                const ch = letters[ci] || '';
                const st = committed ? committed.r[ci] : '';
                const flipping = ri === flipRow && !!committed;
                return html`<div key=${ci}
                  class=${cx('ff-tile', ch && !committed && 'filled', st && 'ff-c-' + st, flipping && 'flip')}
                  style=${flipping ? { animationDelay: `${ci * 85}ms` } : undefined}>${ch}</div>`;
              })}
            </div>`;
          })}
        </div>
      </div>

      <p class="ff-hint" role="status">${hint}</p>

      <div class="ff-kb full">
        ${ROWS.map((row, ri) => html`<div key=${ri} class=${cx('ff-krow', ri === 1 && 'r2')}>
          ${ri === 2 && html`<button type="button" class="ff-key wide go" onClick=${() => pressKey('ENTER')}>GO</button>`}
          ${row.split('').map((ch) => html`<button type="button" key=${ch}
            class=${cx('ff-key', keyStates[ch] && 'ff-c-' + keyStates[ch])}
            onClick=${() => pressKey(ch)}>${ch}</button>`)}
          ${ri === 2 && html`<button type="button" class="ff-key wide del" onClick=${() => pressKey('DEL')}>DEL</button>`}
        </div>`)}
      </div>
    ` : html`
      <div class="ff-finish grow">
        ${v.step === 'end' && html`<div class="ff-word-reveal plop">
          ${(v.word || '     ').split('').map((ch, i) => html`<span key=${i} class="ff-tile ff-c-g">${ch}</span>`)}
        </div>`}
        <h2 class="big">${v.done === 'won' ? `You got it in ${v.mine.length}!` : v.done === 'lost' ? 'Out of tries!' : "Time's up!"}</h2>
        ${v.step !== 'end' && html`<p class="say">Shh, the others are still guessing</p>`}
        <div class="ff-all-grid">
          ${v.progress.map((o) => {
            const p = byId(o.id);
            return html`<div key=${o.id} class=${cx('ff-pcard', o.id === me.id && 'me', o.done === 'won' && 'won')}>
              <div class="ff-phead">
                <${Avatar} p=${p} size=${34} />
                <div class="ff-pinfo">
                  <b>${p?.name || ''}</b>
                  <span>${o.done === 'won' ? `Got it in ${o.r.length}` : o.done === 'lost' ? 'Out of tries' : `On try ${Math.min(6, o.r.length + 1)}`}</span>
                </div>
              </div>
              <${MiniDots} rows=${o.r} />
            </div>`;
          })}
        </div>
      </div>
    `}

    <style>
      .play-frosty-five { gap: 8px; padding-bottom: calc(var(--safe-b) + 10px); }
      .ff-strip { display: flex; gap: 6px; overflow-x: auto; padding: 2px 12px; justify-content: safe center; flex: none; scrollbar-width: none; }
      @media (max-width: 420px) { .ff-strip:has(:nth-child(4)) { mask-image: linear-gradient(90deg, #000 88%, transparent); -webkit-mask-image: linear-gradient(90deg, #000 88%, transparent); } }
      .ff-strip::-webkit-scrollbar { display: none; }
      .ff-opp { display: flex; align-items: center; gap: 5px; background: rgb(0 0 0/.28); border-radius: 12px; padding: 4px 7px 4px 4px; flex: none; }
      .ff-opp.won { outline: 2px solid var(--gold); }
      .ff-mini { display: flex; flex-direction: column; gap: 2px; }
      .ff-md-row { display: flex; gap: 2px; }
      .ff-md { width: 6px; height: 4px; border-radius: 1px; background: rgb(255 255 255/.16); }
      .ff-cap { background: var(--gold); color: var(--deep); font-weight: 800; font-size: 14px; text-align: center; padding: 5px 12px; border-radius: 99px; width: auto !important; flex: none; }
      .ff-board-wrap { display: flex; align-items: center; justify-content: center; width: 100%; overflow: hidden; }
      .ff-board { display: flex; flex-direction: column; gap: 5px; width: min(100%, 420px, calc((100dvh - 335px) * 0.80)); }
      .ff-row { display: grid; grid-template-columns: repeat(5, 1fr); gap: 5px; }
      .ff-tile { aspect-ratio: 1; border-radius: 11px; background: rgb(0 0 0/.28); border: 2px solid rgb(248 235 211/.22); display: grid; place-items: center; font: 400 clamp(20px, 6vw, 30px)/1 var(--display); color: var(--cream); box-shadow: inset 0 -2px 0 rgb(0 0 0/.2); }
      .ff-tile.filled { background: var(--cream); color: var(--ink); border-color: var(--gold); box-shadow: 0 3px 0 #c9ad83; }
      .ff-tile.flip { animation: ffFlip .42s ease both; }
      .ff-c-g { background: #2f7a58 !important; color: #ffffff !important; border-color: #246145 !important; box-shadow: 0 3px 0 #194530 !important; }
      .ff-c-y { background: #edb74a !important; color: #3d0a13 !important; border-color: #c89128 !important; box-shadow: 0 3px 0 #9f6d14 !important; }
      .ff-c-x { background: #7d7068 !important; color: #f8ebd3 !important; border-color: #635852 !important; box-shadow: 0 3px 0 #4d443f !important; }
      .ff-md.ff-c-g, .ff-md.ff-c-y, .ff-md.ff-c-x { border: 0 !important; box-shadow: none !important; }
      .ff-hint { min-height: 1.4em; text-align: center; font-weight: 800; color: var(--gold); flex: none; }
      .ff-kb { display: flex; flex-direction: column; gap: 6px; padding: 0 4px; max-width: 520px !important; flex: none; }
      .ff-krow { display: flex; gap: 4px; justify-content: center; }
      .ff-krow.r2 { padding: 0 4%; }
      .ff-key { flex: 1; min-width: 0; height: 46px; border: 0; border-radius: 9px; background: var(--cream); color: var(--ink); font-weight: 900; font-size: 16px; box-shadow: 0 3px 0 #c9ad83; padding: 0; }
      .ff-key:active { transform: translateY(2px); box-shadow: 0 1px 0 #c9ad83; }
      .ff-key.wide { flex: 1.55; font-size: 13px; letter-spacing: .02em; }
      .ff-key.go { background: var(--gold); color: var(--deep); box-shadow: 0 3px 0 var(--gold-dark); }
      .ff-key.del { background: #d9c2a0; color: var(--ink); }
      .ff-finish { display: flex; flex-direction: column; align-items: center; gap: 12px; overflow-y: auto; padding: 6px 0; }
      .ff-word-reveal { display: flex; gap: 6px; }
      .ff-word-reveal .ff-tile { width: 52px; height: 52px; }
      .ff-all-grid { width: 100%; display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; padding: 3px; }
      .ff-pcard { background: rgb(0 0 0/.26); border-radius: 14px; padding: 10px; display: flex; flex-direction: column; align-items: center; gap: 8px; }
      .ff-pcard.me { outline: 3px solid var(--gold); }
      .ff-phead { display: flex; align-items: center; gap: 7px; width: 100%; }
      .ff-pinfo { display: flex; flex-direction: column; min-width: 0; line-height: 1.15; }
      .ff-pinfo b { font-size: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .ff-pinfo span { font-size: 13px; opacity: .85; font-weight: 700; }
      .ff-pcard .ff-md { width: 14px; height: 9px; border-radius: 2px; }
      .ff-pcard .ff-md-row { gap: 3px; }
      .ff-pcard .ff-mini { gap: 3px; }
      @keyframes ffFlip {
        0% { transform: scaleY(1); }
        45% { transform: scaleY(0.05); }
        100% { transform: scaleY(1); }
      }
    </style>
  `;
}
