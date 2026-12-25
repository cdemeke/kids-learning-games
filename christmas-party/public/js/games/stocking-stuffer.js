import { Art, LiveBoard, Timer, buzz, html, serverNow, sfx, useEffect, useRef, useState } from '../ui.js';

const CATCH_Y = 0.84;
const POINTS = { 'gift-red': 1, 'gift-green': 1, candycane: 1, orange: 1, bell: 2, star: 5, coal: -3 };
const SPRITES = ['gift-red', 'gift-green', 'candycane', 'orange', 'bell', 'star', 'coal', 'stocking'];

export default function StockingStuffer({ v, me, players, deadline, blobs, act }) {
  const canvasRef = useRef(null);
  const [localScore, setLocalScore] = useState(() => v.mine ?? 0);
  const scoreRef = useRef(v.mine ?? 0);
  const dropsRef = useRef([]);
  const caughtRef = useRef(new Set());
  const overRef = useRef(v.over);
  const t0Ref = useRef(v.t0);
  const touchedRef = useRef(false);
  const [touched, setTouched] = useState(false);
  const stockRef = useRef({ x: 0.5, targetX: 0.5, vx: 0, squish: 0, shake: 0 });
  const keysRef = useRef({ left: false, right: false });
  const popsRef = useRef([]);
  const actRef = useRef(act);
  actRef.current = act;
  overRef.current = v.over;
  t0Ref.current = v.t0;

  // Keep drops synced once blob arrives.
  const drops = blobs?.[v.blobKey];
  useEffect(() => {
    if (Array.isArray(drops)) dropsRef.current = drops;
  }, [drops]);

  // Gently reconcile local optimistic score with authoritative server score.
  useEffect(() => {
    if (typeof v.mine === 'number' && v.mine > scoreRef.current) {
      scoreRef.current = v.mine;
      setLocalScore(v.mine);
    } else if (v.over && typeof v.mine === 'number') {
      scoreRef.current = v.mine;
      setLocalScore(v.mine);
    }
  }, [v.mine, v.over]);

  // Arrow keys / A & D support.
  useEffect(() => {
    const down = (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { e.preventDefault(); keysRef.current.left = true; }
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { e.preventDefault(); keysRef.current.right = true; }
    };
    const up = (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keysRef.current.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keysRef.current.right = false;
    };
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); };
  }, []);

  // 60fps Canvas loop — zero Preact re-renders per frame!
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Preload all woolly webp art.
    const imgs = {};
    for (const name of SPRITES) {
      const img = new Image();
      img.src = `/art/items/${name}.webp`;
      imgs[name] = img;
    }

    let W = 360;
    let H = 480;
    let dpr = 1;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      W = Math.max(200, rect.width);
      H = Math.max(200, rect.height);
      dpr = Math.min(2, devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);
    addEventListener('resize', resize);

    let rafId;
    let lastTs = performance.now();

    const frame = (ts) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      const st = stockRef.current;
      // Until you touch it, the stocking sways to show it can move.
      if (!touchedRef.current && !reduced) st.targetX = 0.5 + Math.sin((serverNow() - t0Ref.current) / 420) * 0.2;
      // Keyboard motion
      const dir = (keysRef.current.right ? 1 : 0) - (keysRef.current.left ? 1 : 0);
      if (dir !== 0) {
        touchedRef.current = true;
        st.targetX = Math.max(0.08, Math.min(0.92, st.targetX + dir * 0.95 * dt));
      }

      // Snappy smooth stocking motion
      const prevX = st.x;
      const lerp = 1 - Math.exp(-26 * dt);
      st.x += (st.targetX - st.x) * lerp;
      st.vx = (st.x - prevX) / dt;
      st.squish = Math.max(0, st.squish - dt * 4.5);
      st.shake = Math.max(0, st.shake - dt * 3.8);

      const now = serverNow();
      const elapsed = now - t0Ref.current;
      const list = dropsRef.current;
      const itemPx = Math.max(42, Math.min(62, W * 0.145));
      const stockPx = Math.max(68, Math.min(98, W * 0.23));
      const catchHalfX = Math.max(0.095, (stockPx * 0.56) / W);

      // Clear playfield
      ctx.clearRect(0, 0, W, H);

      const lineY = CATCH_Y * H;

      const batch = [];

      // Draw & test active drops
      for (let i = 0; i < list.length; i++) {
        if (caughtRef.current.has(i)) continue;
        const d = list[i];
        const age = (elapsed - d.t) / 1000;
        if (age < 0) continue;
        const yNorm = -0.06 + age * d.speed;
        if (yNorm > 1.12) continue;

        // Collision check around the stocking rim
        if (touchedRef.current && !overRef.current && yNorm >= CATCH_Y - 0.09 && yNorm <= CATCH_Y + 0.075 && Math.abs(d.x - st.x) <= catchHalfX) {
          caughtRef.current.add(i);
          batch.push(i);
          const pts = POINTS[d.kind] ?? 0;
          scoreRef.current = Math.max(0, scoreRef.current + pts);
          setLocalScore(scoreRef.current);

          if (pts >= 5) {
            sfx('good'); buzz([20, 20, 35]);
            st.squish = 1;
          } else if (pts > 0) {
            sfx('pop'); buzz(10);
            st.squish = 0.8;
          } else {
            sfx('bad'); buzz(45);
            st.shake = 1;
          }

          popsRef.current.push({
            x: d.x * W,
            y: lineY - stockPx * 0.45,
            text: pts > 0 ? `+${pts}` : `${pts}`,
            color: pts >= 5 ? '#edb74a' : pts > 0 ? '#f8ebd3' : '#ff6b7a',
            big: pts >= 5,
            life: 1,
          });
          continue;
        }

        const img = imgs[d.kind];
        const px = d.x * W;
        const py = yNorm * H;
        const size = d.kind === 'star' ? itemPx * 1.08 : itemPx;

        if (img && img.complete && img.naturalWidth > 0) {
          ctx.save();
          ctx.translate(px, py);
          if (!reduced) {
            const sway = Math.sin(age * 4.2 + i) * 0.14;
            ctx.rotate(sway);
          }
          ctx.drawImage(img, -size / 2, -size / 2, size, size);
          ctx.restore();
        }
      }

      if (batch.length === 1) actRef.current({ catch: batch[0] });
      else if (batch.length > 1) actRef.current({ catches: batch });

      // Draw stocking
      const sImg = imgs.stocking;
      if (sImg && sImg.complete && sImg.naturalWidth > 0) {
        const shakeX = !reduced && st.shake > 0 ? Math.sin(st.shake * 38) * 9 * st.shake : 0;
        const sq = reduced ? 0 : st.squish;
        const sx = 1 + sq * 0.22;
        const sy = 1 - sq * 0.16;
        const tilt = reduced ? 0 : Math.max(-0.22, Math.min(0.22, st.vx * 0.16));
        ctx.save();
        ctx.translate(st.x * W + shakeX, lineY);
        ctx.rotate(tilt);
        ctx.scale(sx, sy);
        ctx.drawImage(sImg, -stockPx / 2, -stockPx / 2, stockPx, stockPx);
        ctx.restore();
      }

      // Draw floating catch pops
      const nextPops = [];
      for (const p of popsRef.current) {
        p.life -= dt * 1.45;
        if (p.life <= 0) continue;
        if (!reduced) p.y -= dt * 58;
        ctx.save();
        ctx.globalAlpha = Math.min(1, p.life * 1.4);
        ctx.font = `400 ${p.big ? 34 : 26}px "Bowlby One", "Arial Black", sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(30, 10, 14, 0.85)';
        ctx.strokeText(p.text, p.x, p.y);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, p.x, p.y);
        ctx.restore();
        nextPops.push(p);
      }
      popsRef.current = nextPops;

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      removeEventListener('resize', resize);
    };
  }, []);

  const movePointer = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / Math.max(1, rect.width);
    stockRef.current.targetX = Math.max(0.08, Math.min(0.92, x));
  };

  const onDown = (e) => {
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    touchedRef.current = true;
    setTouched(true);
    movePointer(e);
  };

  const onMove = (e) => {
    if (e.buttons === 0) return;
    movePointer(e);
  };

  // Merge optimistic local score for me into LiveBoard so it feels instantaneous.
  const boardScores = { ...v.score, [me.id]: Math.max(v.score[me.id] ?? 0, localScore) };

  return html`<div class="stk full">
    <div class="stk-head">
      <div class="hud">
        <span class="stk-pts" aria-label="Your score">${localScore}</span>
        <${Timer} deadline=${v.over ? null : deadline} total=${v.total} />
      </div>
      <div class="stk-board">
        <${LiveBoard} players=${players} scores=${boardScores} me=${me.id} max=${5} />
      </div>
    </div>

    <div class="stk-stage grow"
      onPointerDown=${onDown}
      onPointerMove=${onMove}
      onContextMenu=${(e) => e.preventDefault()}>
      <canvas ref=${canvasRef} class="stk-canvas" aria-label="Slide to move the stocking"></canvas>
      ${!touched && !v.over && html`<p class="big stk-tip">Slide the stocking</p>`}
      ${v.over && html`<div class="stk-over mid"><div class="card mid plop"><${Art} name="items/stocking" size=${120} /><p class="say">Time's up! You scored</p><p class="stk-final">${v.mine}</p></div></div>`}
    </div>

    <style>
      .play-stocking-stuffer { padding: 0; overflow: hidden; }
      .stk { flex: 1; display: flex; flex-direction: column; min-height: 0; }
      .stk-head { flex: none; width: 100%; max-width: 560px; margin: 0 auto; padding: calc(var(--safe-t) + 8px) 12px 6px; display: flex; flex-direction: column; gap: 6px; }
      .stk-pts { font: 400 24px/1 var(--display); background: var(--gold); color: var(--deep); border-radius: 12px; padding: 6px 12px; min-width: 52px; text-align: center; box-shadow: 0 3px 0 var(--gold-dark); }
      .stk-board { display: flex; justify-content: center; }
      .stk-stage { position: relative; width: 100%; max-width: 620px; margin: 0 auto; touch-action: none; user-select: none; -webkit-user-select: none; overflow: hidden; }
      .stk-canvas { display: block; width: 100%; height: 100%; touch-action: none; }
      .stk-over { position: absolute; inset: 0; }
      .stk:has(.stk-over) .stk-canvas { opacity: 0; transition: opacity .2s; }
      .stk-over .card { gap: 6px; padding: 22px 40px; }
      .stk-final { font: 400 72px/1 var(--display); color: var(--crimson); }
      .stk-tip { position: absolute; left: 0; right: 0; bottom: 34%; pointer-events: none; }
      .stk-pts { flex: none; }
    </style>
  </div>`;
}
