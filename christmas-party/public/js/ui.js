// Shared pieces every screen and game is made from.
import { html, useEffect, useRef, useState } from '../vendor/preact.js';
import { serverNow } from './net.js';
import { buzz, sfx } from './sound.js';

export { html, useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from '../vendor/preact.js';
export { serverNow } from './net.js';
export { sfx, buzz } from './sound.js';

export const cx = (...a) => a.filter(Boolean).join(' ');
export const listNames = (names) => names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const ordinal = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

/** Woolly picture. name is a path in /art without the extension, e.g. "items/bell". */
export const Art = ({ name, size, alt = '', class: c, style }) => html`<img class=${cx('art', c)} src=${`/art/${name}.webp`} alt=${alt} draggable=${false}
  style=${{ ...(size ? { width: size + 'px', height: size + 'px' } : {}), ...style }} />`;

export const Avatar = ({ p, size = 56, class: c }) => html`<img class=${cx('avatar', c, p && p.here === false && 'away')} src=${`/art/avatars/${p?.avatar || 'elf'}.webp`} alt=${p?.name || ''} draggable=${false} style=${{ width: size + 'px', height: size + 'px' }} />`;

/** kind: gold (main action), cream (choice), quiet (secondary) */
export const Btn = ({ kind = 'gold', big, onClick, children, class: c, quietly, ...rest }) => html`<button type="button" class=${cx('btn', 'btn-' + kind, big && 'btn-big', c)}
  onClick=${(e) => { if (!quietly) sfx('tap'); buzz(8); onClick?.(e); }} ...${rest}>${children}</button>`;

/** Re-renders on a clock. every=0 means every animation frame. Returns server time. */
export function useNow(every = 250, on = true) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    let h, live = true;
    if (every) { h = setInterval(() => set((n) => n + 1), every); return () => clearInterval(h); }
    const loop = () => { if (live) { set((n) => n + 1); h = requestAnimationFrame(loop); } };
    h = requestAnimationFrame(loop);
    return () => { live = false; cancelAnimationFrame(h); };
  }, [every, on]);
  return serverNow();
}

/** A strand of yarn that runs out. total is the full length in ms. */
export function Timer({ deadline, total }) {
  const now = useNow(200, !!deadline);
  const left = deadline ? Math.max(0, deadline - now) : 0;
  const secs = Math.ceil(left / 1000);
  const last = useRef(null);
  useEffect(() => { if (deadline && secs <= 5 && secs > 0 && last.current !== secs) { last.current = secs; sfx('tick'); } }, [secs, deadline]);
  if (!deadline) return null;
  return html`<div class=${cx('timer', secs <= 5 && 'timer-low')} role="timer" aria-label=${`${secs} seconds left`}>
    <div class="timer-track"><div class="timer-yarn" style=${{ transform: `scaleX(${Math.min(1, left / total)})` }}></div></div>
    <b>${secs >= 60 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : secs}</b></div>`;
}

/** Tap a person. picked = id, off = ids that can't be tapped. */
export const People = ({ players, onPick, picked, off = [], note }) => html`<div class=${cx('people', players.length > 6 && 'people-small', players.length === 4 && 'people-4')}>
  ${players.map((p) => html`<button type="button" key=${p.id} class=${cx('person', picked === p.id && 'on')} disabled=${off.includes(p.id) || !onPick}
    onClick=${() => { sfx('tap'); buzz(8); onPick(p.id); }}>
    <${Avatar} p=${p} size=${players.length > 6 ? 48 : 64} /><span class="person-name">${p.name}</span>${note?.(p) ?? null}</button>`)}</div>`;

/** Who we're still waiting for. done = array of ids. */
export function Waiting({ players, done, text = 'Waiting for' }) {
  const left = players.filter((p) => !done.includes(p.id) && p.here);
  return html`<div class="waiting"><p>${left.length ? `${text} ${left.length > 3 ? plural(left.length, 'person', 'people') : left.map((p) => p.name).join(', ')}` : 'Everyone is in!'}</p>
    <div class="waiting-row">${players.map((p) => html`<span key=${p.id} class=${cx('wait-face', done.includes(p.id) && 'in')}><${Avatar} p=${p} size=${36} /></span>`)}</div></div>`;
}

/** Points strip for games where the lead changes as you play. scores = { id: number } */
export const LiveBoard = ({ players, scores, me, max = 5 }) => {
  const rows = players.map((p) => ({ p, s: scores[p.id] ?? 0 })).sort((a, b) => b.s - a.s);
  const top = rows.slice(0, max);
  if (me && !top.some((r) => r.p.id === me)) { const mine = rows.find((r) => r.p.id === me); if (mine) top[top.length - 1] = mine; }
  return html`<div class="liveboard">${top.map((r) => html`<span key=${r.p.id} class=${cx('lb', r.p.id === me && 'me')}><${Avatar} p=${r.p} size=${30} /><b>${r.s}</b></span>`)}</div>`;
};

/** Yarn-and-felt confetti. Mount it to fire it. */
export function Confetti({ n = 70 }) {
  const ref = useRef();
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const c = ref.current, x = c.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1);
    const W = c.clientWidth, H = c.clientHeight;
    c.width = W * dpr; c.height = H * dpr; x.scale(dpr, dpr);
    const colors = ['#F8EBD3', '#E9B44C', '#2F6B51', '#BFD9E4', '#D9485A'];
    const bits = Array.from({ length: n }, () => ({ x: Math.random() * W, y: -20 - Math.random() * H * 0.6, r: 4 + Math.random() * 5, vy: 90 + Math.random() * 120, sway: Math.random() * 6, spin: Math.random() * 6, long: Math.random() < 0.4, c: colors[Math.floor(Math.random() * colors.length)] }));
    let h, last = performance.now(); const t0 = last;
    const draw = (t) => {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      x.clearRect(0, 0, W, H);
      let alive = false;
      for (const b of bits) {
        b.y += b.vy * dt; const px = b.x + Math.sin(t / 500 + b.sway) * 18;
        if (b.y < H + 20) alive = true;
        x.save(); x.translate(px, b.y); x.rotate(b.spin + t / 700);
        if (b.long) { x.strokeStyle = b.c; x.lineWidth = 3; x.lineCap = 'round'; x.beginPath(); x.moveTo(-9, 0); x.quadraticCurveTo(0, -8, 9, 2); x.stroke(); }
        else { x.fillStyle = b.c; x.beginPath(); x.arc(0, 0, b.r * 0.8, 0, 7); x.fill(); }
        x.restore();
      }
      if (alive && t - t0 < 9000) h = requestAnimationFrame(draw);
    };
    h = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(h);
  }, []);
  return html`<canvas ref=${ref} class="confetti" aria-hidden="true"></canvas>`;
}
