import { Art, Avatar, Btn, LiveBoard, Timer, Waiting, buzz, cx, html, plural, serverNow, sfx, useEffect, useRef, useState } from '../ui.js';

const COLORS = [
  ['berry', '#5a0b18'],
  ['red', '#c81e32'],
  ['orange', '#e67322'],
  ['gold', '#edb74a'],
  ['green', '#2f7a58'],
  ['blue', '#2b6cb0'],
  ['brown', '#7c4a26'],
  ['black', '#221a1d'],
  ['pink', '#e26d95'],
  ['white', '#ffffff'],
];
const WIDTHS = [10, 22, 42];
const PAPER = '#fbf2df';
const MAX_BYTES = 13_400;

function drawStrokes(ctx, strokes, size) {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, size, size);
  if (!Array.isArray(strokes) || !strokes.length) return;
  const s = size / 1000;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const st of strokes) {
    const p = st.p;
    if (!p || p.length < 2) continue;
    const col = COLORS[st.c]?.[1] || '#221a1d';
    const lw = Math.max(1.5, st.w * s);
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = lw;
    if (p.length === 2 || (p.length === 4 && p[0] === p[2] && p[1] === p[3])) {
      ctx.beginPath();
      ctx.arc(p[0] * s, p[1] * s, lw / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(p[0] * s, p[1] * s);
    for (let i = 2; i < p.length - 2; i += 2) {
      const mx = ((p[i] + p[i + 2]) / 2) * s;
      const my = ((p[i + 1] + p[i + 3]) / 2) * s;
      ctx.quadraticCurveTo(p[i] * s, p[i + 1] * s, mx, my);
    }
    ctx.lineTo(p[p.length - 2] * s, p[p.length - 1] * s);
    ctx.stroke();
  }
}

function perpDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (!len2) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function rdp(pts, eps) {
  const n = pts.length / 2;
  if (n <= 2) return pts;
  let maxD = 0, idx = 0;
  const ax = pts[0], ay = pts[1], bx = pts[pts.length - 2], by = pts[pts.length - 1];
  for (let i = 1; i < n - 1; i++) {
    const d = perpDist(pts[i * 2], pts[i * 2 + 1], ax, ay, bx, by);
    if (d > maxD) { maxD = d; idx = i; }
  }
  if (maxD > eps) {
    const left = rdp(pts.slice(0, (idx + 1) * 2), eps);
    const right = rdp(pts.slice(idx * 2), eps);
    return left.slice(0, -2).concat(right);
  }
  return [ax, ay, bx, by];
}

// Long squiggles travel as several strokes joined end to end.
const MAX_NUMS = 400;
const split = (st) => {
  if (st.p.length <= MAX_NUMS) return [st];
  const out = [];
  for (let i = 0; i < st.p.length - 2; i += MAX_NUMS - 2) out.push({ ...st, p: st.p.slice(i, i + MAX_NUMS) });
  return out;
};

function packStrokes(strokes) {
  for (const eps of [3, 6, 11, 18, 28]) {
    const out = strokes.slice(-200).map((st) => ({
      c: st.c,
      w: st.w,
      p: st.p.length <= 4 ? st.p : rdp(st.p, eps),
    })).flatMap(split).slice(-200);
    if (JSON.stringify(out).length <= MAX_BYTES) return out;
  }
  const out = strokes.slice(-200).map((st) => ({ c: st.c, w: st.w, p: rdp(st.p, 28) })).flatMap(split).slice(-200);
  while (out.length > 0 && JSON.stringify(out).length > MAX_BYTES) out.shift();
  return out;
}

function SketchView({ strokes, class: c }) {
  const ref = useRef();
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const render = () => {
      const box = cv.getBoundingClientRect();
      const side = Math.max(80, Math.round(box.width || 240));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = side * dpr;
      cv.height = side * dpr;
      const ctx = cv.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawStrokes(ctx, strokes, side);
    };
    render();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(render) : null;
    ro?.observe(cv);
    return () => ro?.disconnect();
  }, [strokes]);
  return html`<canvas ref=${ref} class=${cx('sk-view', c)}></canvas>`;
}

function DrawPad({ v, players, deadline, act }) {
  const [col, setCol] = useState(0);
  const [wi, setWi] = useState(1);
  const [count, setCount] = useState(v.saved?.length || 0);
  const [sureClear, setSureClear] = useState(false);
  const [side, setSide] = useState(300);

  const stageRef = useRef();
  const cvRef = useRef();
  const strokesRef = useRef((v.saved || []).map((st) => ({ ...st, p: [...st.p] }))); // picks up where you left off after a reload
  const activePtr = useRef(null);
  const dirtyRef = useRef(false);
  const autoSentRef = useRef(false);
  const colRef = useRef(col);
  const wiRef = useRef(wi);
  colRef.current = col;
  wiRef.current = wi;

  const paint = () => {
    const cv = cvRef.current;
    if (!cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const sz = side;
    if (cv.width !== sz * dpr || cv.height !== sz * dpr) {
      cv.width = sz * dpr;
      cv.height = sz * dpr;
    }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawStrokes(ctx, strokesRef.current, sz);
  };

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      const s = Math.max(160, Math.floor(Math.min(r.width, r.height)));
      if (s > 0) setSide(s);
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [v.imDone]);

  useEffect(() => { paint(); }, [side, count, v.imDone]);

  // Autosave every 3.5s when dirty, and auto-submit 3s before deadline.
  useEffect(() => {
    if (v.imDone) return undefined;
    const saveTick = setInterval(() => {
      if (dirtyRef.current) {
        dirtyRef.current = act({ strokes: packStrokes(strokesRef.current) }) === false;
      }
    }, 3500);
    const endTick = setInterval(() => {
      if (!autoSentRef.current && deadline && deadline - serverNow() <= 3000) {
        autoSentRef.current = act({ strokes: packStrokes(strokesRef.current), done: true }) !== false;
      }
    }, 250);
    return () => { clearInterval(saveTick); clearInterval(endTick); };
  }, [v.imDone, deadline]);

  useEffect(() => {
    if (!sureClear) return undefined;
    const h = setTimeout(() => setSureClear(false), 3000);
    return () => clearTimeout(h);
  }, [sureClear]);

  const toCoord = (e) => {
    const r = cvRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(1000, Math.round(((e.clientX - r.left) / r.width) * 1000)));
    const y = Math.max(0, Math.min(1000, Math.round(((e.clientY - r.top) / r.height) * 1000)));
    return [x, y];
  };

  const onDown = (e) => {
    if (v.imDone || activePtr.current !== null) return;
    if (e.button && e.button !== 0) return;
    e.preventDefault();
    activePtr.current = e.pointerId;
    try { cvRef.current.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    setSureClear(false);
    const [x, y] = toCoord(e);
    strokesRef.current.push({ c: colRef.current, w: WIDTHS[wiRef.current], p: [x, y] });
    dirtyRef.current = true;
    setCount(strokesRef.current.length);
    paint();
  };

  const onMove = (e) => {
    if (e.pointerId !== activePtr.current) return;
    e.preventDefault();
    const st = strokesRef.current[strokesRef.current.length - 1];
    if (!st) return;
    const [x, y] = toCoord(e);
    const lx = st.p[st.p.length - 2], ly = st.p[st.p.length - 1];
    if (Math.hypot(x - lx, y - ly) < 6) return;
    st.p.push(x, y);
    dirtyRef.current = true;
    paint();
  };

  const finishStroke = (e) => {
    if (e.pointerId !== activePtr.current) return;
    activePtr.current = null;
    const st = strokesRef.current[strokesRef.current.length - 1];
    if (st && st.p.length > 4) st.p = rdp(st.p, 3);
    paint();
  };

  const undo = () => {
    if (!strokesRef.current.length) return;
    strokesRef.current.pop();
    dirtyRef.current = true;
    setSureClear(false);
    setCount(strokesRef.current.length);
    act({ strokes: packStrokes(strokesRef.current) });
    paint();
  };

  const clear = () => {
    if (!strokesRef.current.length) return;
    if (!sureClear) { setSureClear(true); return; }
    strokesRef.current = [];
    dirtyRef.current = false;
    setSureClear(false);
    setCount(0);
    act({ strokes: [] });
    paint();
  };

  const submit = () => {
    autoSentRef.current = true;
    dirtyRef.current = false;
    sfx('pop');
    buzz(16);
    act({ strokes: packStrokes(strokesRef.current), done: true });
  };

  if (v.imDone) {
    return html`<div class="sk-done grow mid">
      <h2 class="big plop">Submitted!</h2>
      <p class="say">${v.prompt}</p>
      <div class="sk-preview-box"><${SketchView} strokes=${strokesRef.current} /></div>
      <${Waiting} players=${players} done=${v.done} text="Still drawing:" />
    </div>`;
  }

  return html`
    <p class="sk-prompt">${v.prompt}</p>
    <div class="sk-stage grow" ref=${stageRef}>
      <canvas ref=${cvRef} class="sk-canvas" style=${{ width: side + 'px', height: side + 'px' }}
        onPointerDown=${onDown} onPointerMove=${onMove} onPointerUp=${finishStroke}
        onPointerCancel=${finishStroke} onLostPointerCapture=${finishStroke}></canvas>
    </div>
    <div class="sk-tools">
      <div class="sk-palette" role="radiogroup" aria-label="Pen color">
        ${COLORS.map(([name, hex], i) => html`<button type="button" key=${name} role="radio" aria-checked=${col === i}
          aria-label=${name} class=${cx('sk-swatch', col === i && 'on', name === 'white' && 'light')}
          onClick=${() => { sfx('tap'); setCol(i); }}><i style=${{ background: hex }}></i></button>`)}
      </div>
      <div class="sk-bar">
        <div class="sk-sizes" role="radiogroup" aria-label="Pen thickness">
          ${[7, 14, 23].map((d, i) => html`<button type="button" key=${i} role="radio" aria-checked=${wi === i}
            aria-label=${['Thin', 'Medium', 'Thick'][i]} class=${cx('sk-size', wi === i && 'on')}
            onClick=${() => { sfx('tap'); setWi(i); }}>
            <span style=${{ width: d + 'px', height: d + 'px' }}></span></button>`)}
        </div>
        <button type="button" class="sk-act" disabled=${count === 0} onClick=${() => { sfx('tap'); undo(); }}>Undo</button>
        <button type="button" class=${cx('sk-act', sureClear && 'danger')} disabled=${count === 0} onClick=${() => { sfx('tap'); clear(); }}>${sureClear ? 'Sure?' : 'Clear'}</button>
        <button type="button" class="sk-send" onClick=${submit}>Done</button>
      </div>
    </div>`;
}

export default function SketchOff({ v, me, players, deadline, blobs, act }) {
  const [zoom, setZoom] = useState(null);
  const byId = (id) => players.find((p) => p.id === id);

  useEffect(() => { setZoom(null); }, [v.step, v.r]);
  useEffect(() => { if (v.step === 'reveal' && !v.empty) sfx('good'); }, [v.step, v.r]);

  const vote = (key) => {
    sfx('pop');
    buzz(14);
    act({ vote: key });
    setZoom(null);
  };

  return html`
    <div class="hud">
      <span class="round">${v.step === 'reveal' ? `${v.r + 1} of ${v.rounds}` : `Round ${v.r + 1} of ${v.rounds}`}</span>
      ${v.step === 'reveal' ? html`<${LiveBoard} players=${players} scores=${v.score} me=${me.id} max=${3} />` : html`<${Timer} deadline=${deadline} total=${v.total} />`}
    </div>

    ${v.step === 'draw' && html`<${DrawPad} key=${v.r} v=${v} players=${players} deadline=${deadline} act=${act} />`}

    ${v.step === 'vote' && html`
      <div class="sk-head">
        <h2 class="big">Tap your favorite</h2>
        <p class="sk-sub">${v.entries.length > 8 ? `Scroll to see all ${v.entries.length}. Tap one to enlarge` : v.prompt}</p>
      </div>
      <div class="sk-gallery grow">
        <div class=${cx('sk-grid', v.entries.length > 8 && 'many')}>
          ${v.entries.map((e) => html`<button type="button" key=${e.key}
            class=${cx('sk-tile', v.mine === e.key && 'picked', e.mine && 'yours')}
            onClick=${() => { sfx('tap'); setZoom(e); }}>
            <${SketchView} strokes=${blobs[e.key]} />
            ${e.mine && html`<span class="sk-tag">Yours</span>`}
            ${v.mine === e.key && html`<span class="sk-tag gold">Your pick</span>`}
          </button>`)}
        </div>
      </div>
      <${Waiting} players=${players} done=${v.voted} text="Still voting:" />
      ${zoom && html`<div class="sk-modal" onClick=${(e) => { if (e.target === e.currentTarget) setZoom(null); }}>
        <div class="sk-modal-in plop">
          <div class="sk-modal-art"><${SketchView} strokes=${blobs[zoom.key]} /></div>
          ${zoom.mine ? html`<p class="say">This one is yours</p>` : html`<${Btn} big onClick=${() => vote(zoom.key)}>${v.mine === zoom.key ? 'Your favorite!' : 'Vote for this one'}<//>`}
          <${Btn} kind="cream" onClick=${() => setZoom(null)}>Back to gallery<//>
        </div>
      </div>`}
    `}

    ${v.step === 'reveal' && (v.empty ? html`
      <div class="grow mid">
        <${Art} name="items/pencil" size=${110} class="bob" />
        <h2 class="big">No drawings this round</h2>
        <p class="say">Get ready for the next prompt</p>
      </div>` : html`
      <div class="sk-reveal grow">
        ${(() => {
          const top = v.reveal[0];
          const winner = top && byId(top.pid);
          const rest = v.reveal.slice(1);
          return html`
            <p class="sk-prompt">${v.prompt}</p>
            ${top && html`<div class="sk-win-card plop">
              <div class="sk-win-art"><${SketchView} strokes=${blobs[top.key]} /></div>
              <div class="sk-win-meta">
                ${top.votes > 0 && html`<${Art} name="items/crown" size=${34} />`}
                <${Avatar} p=${winner} size=${44} />
                <div class="sk-win-txt">
                  <b>${winner?.name || 'Artist'}</b>
                  <span>${plural(top.votes, 'vote')}</span>
                </div>
              </div>
            </div>`}
            ${rest.length > 0 && html`<div class="sk-rest">
              ${rest.map((item) => {
                const p = byId(item.pid);
                return html`<div key=${item.key} class="sk-mini">
                  <${SketchView} strokes=${blobs[item.key]} />
                  <div class="sk-mini-meta">
                    <${Avatar} p=${p} size=${26} />
                    <b>${p?.name || ''}</b>
                    ${item.votes > 0 && item.votes === top.votes && html`<${Art} name="items/crown" size=${22} />`}
                    <span>${item.votes}</span>
                  </div>
                </div>`;
              })}
            </div>`}
          `;
        })()}
      </div>`)}

    <style>
      .play-sketch-off { gap: 8px; padding-bottom: calc(var(--safe-b) + 10px); }
      .sk-prompt { font: 400 clamp(19px, 5.2vw, 26px)/1.12 var(--display); text-align: center; text-wrap: balance; color: var(--cream); flex: none; }
      .sk-stage { display: flex; align-items: center; justify-content: center; width: 100%; overflow: hidden; }
      .sk-canvas { display: block; border-radius: 16px; background: #fbf2df; box-shadow: 0 6px 0 rgb(0 0 0/.28); touch-action: none; cursor: crosshair; }
      .sk-tools { display: flex; flex-direction: column; gap: 8px; flex: none; }
      .sk-palette { display: grid; grid-template-columns: repeat(5, 1fr); gap: 2px 6px; justify-items: center; max-width: 420px; width: 100%; margin: 0 auto; }
      .sk-swatch { width: 100%; height: 44px; border: 0; background: none; padding: 0; display: grid; place-items: center; }
      .sk-swatch i { width: 34px; height: 34px; border-radius: 50%; border: 2px solid rgb(255 255 255/.4); transition: transform .1s; }
      
      .sk-swatch.on i { transform: scale(1.2); border: 4px solid var(--cream); }
      .sk-bar { display: flex; align-items: center; gap: 5px; }
      .sk-sizes { display: flex; gap: 0; background: var(--cream-2); border-radius: 12px; padding: 3px; }
      .sk-size { width: 44px; height: 44px; border: 0; border-radius: 9px; background: transparent; display: grid; place-items: center; padding: 0; }
      .sk-size.on { background: var(--gold); }
      .sk-size span { display: block; border-radius: 50%; background: var(--ink); }
      .sk-act { border: 0; border-radius: 12px; min-height: 44px; padding: 0 9px; background: var(--cream); color: var(--ink); font-weight: 800; font-size: 14px; box-shadow: 0 3px 0 #c9ad83; white-space: nowrap; }
      .sk-act.danger { background: var(--crimson); color: var(--cream); box-shadow: 0 3px 0 var(--deep); }
      .sk-act:disabled { opacity: .45; box-shadow: none; }
      .sk-send { flex: 1; min-width: 0; border: 0; border-radius: 14px; min-height: 44px; padding: 0 10px; background: var(--gold); color: var(--deep); font: 400 16px var(--display); box-shadow: 0 4px 0 var(--gold-dark); white-space: nowrap; }
      @media (max-width: 379px) { .sk-act { padding: 0 7px; } }
      .sk-send:active { transform: translateY(3px); box-shadow: 0 1px 0 var(--gold-dark); }
      .sk-preview-box { width: min(220px, 55vw); aspect-ratio: 1; border-radius: 16px; overflow: hidden; box-shadow: 0 6px 0 rgb(0 0 0/.28); }
      .sk-view { width: 100%; height: 100%; display: block; background: #fbf2df; }
      .sk-head { text-align: center; flex: none; }
      .sk-sub { font-weight: 700; opacity: .9; font-size: 15px; margin-top: 2px; }
      .sk-gallery { overflow-y: auto; -webkit-overflow-scrolling: touch; padding: 2px 2px 8px; }
      .sk-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
      @media (min-width: 600px) { .sk-grid { grid-template-columns: repeat(3, 1fr); } }
      .sk-grid.many { grid-template-columns: repeat(3, 1fr); gap: 6px; }
      @media (min-width: 600px) { .sk-grid.many { grid-template-columns: repeat(4, 1fr); } }
      .sk-tile { position: relative; aspect-ratio: 1; border: 0; padding: 0; border-radius: 16px; overflow: hidden; background: #fbf2df; box-shadow: 0 4px 0 rgb(0 0 0/.3); }
      .sk-tile.picked { outline: 4px solid var(--gold); outline-offset: -2px; }
      .sk-tag { position: absolute; left: 8px; bottom: 8px; background: rgb(61 10 19/.86); color: var(--cream); font-weight: 800; font-size: 13px; padding: 3px 9px; border-radius: 10px; }
      .sk-tag.gold { background: var(--gold); color: var(--deep); }
      .play > .sk-modal { max-width: none; }
      .sk-modal { position: fixed; inset: 0; z-index: 50; background: rgb(26 6 18/.84); display: flex; align-items: center; justify-content: center; padding: 20px; }
      .sk-modal-in { width: min(100%, 400px); display: flex; flex-direction: column; gap: 12px; }
      .sk-modal-art { width: 100%; aspect-ratio: 1; border-radius: 18px; overflow: hidden; box-shadow: 0 8px 24px rgb(0 0 0/.45); }
      .sk-reveal { display: flex; flex-direction: column; gap: 12px; overflow-y: auto; align-items: center; padding-bottom: 24px; }
      .sk-win-card { width: min(100%, 34dvh, 290px); background: var(--cream); color: var(--ink); border-radius: 20px; padding: 10px; box-shadow: 0 5px 0 #c9ad83; flex: none; }
      .sk-win-art { width: 100%; aspect-ratio: 1; border-radius: 12px; overflow: hidden; }
      .sk-win-meta { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
      .sk-win-txt { display: flex; flex-direction: column; line-height: 1.15; }
      .sk-win-txt b { font: 400 20px var(--display); }
      .sk-win-txt span { font-weight: 700; color: var(--ink-soft); font-size: 15px; }
      .sk-rest { width: 100%; display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 8px; }
      .sk-mini { background: var(--cream); color: var(--ink); border-radius: 14px; padding: 6px; display: flex; flex-direction: column; gap: 5px; }
      .sk-mini .sk-view { aspect-ratio: 1; height: auto; border-radius: 8px; }
      .sk-mini-meta { display: flex; align-items: center; gap: 5px; font-size: 13.5px; }
      .sk-mini-meta b { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .sk-mini-meta span { font-weight: 800; color: var(--crimson); }
    </style>
  `;
}
