import { Art, Avatar, buzz, cx, html, ordinal, sfx, useEffect, useRef, useState } from '../ui.js';

export default function ReindeerRace({ v, me, players, act }) {
  const [next, setNext] = useState('L');
  const [trip, setTrip] = useState(0);
  const [taps, setTaps] = useState(0);
  const steps = useRef(0), nextRef = useRef('L');
  useEffect(() => {
    const h = setInterval(() => { if (steps.current) { act({ n: steps.current }); steps.current = 0; } }, 120);
    return () => clearInterval(h);
  }, []);
  const place = v.done.indexOf(me.id);
  const finished = place >= 0;
  useEffect(() => { if (finished) { sfx('win'); buzz([40, 40, 80]); } }, [finished]);
  const hoof = (side) => (e) => {
    e.preventDefault();
    if (v.over || finished) return;
    if (side !== nextRef.current) { setTrip((n) => n + 1); return; }
    steps.current += 1; setTaps((n) => n + 1);
    nextRef.current = side === 'L' ? 'R' : 'L'; setNext(nextRef.current);
    sfx('hoof'); buzz(6);
  };
  const eat = (e) => { e.preventDefault(); act({ eat: 1 }); sfx('pop'); buzz(20); };
  // Bigger groups get slimmer lanes so everyone fits.
  const lane = Math.max(17, Math.min(innerWidth > 700 ? 92 : 62, Math.max(330, innerHeight * 0.4) / players.length, (innerHeight - 236) / players.length - 3));
  return html`<div class="race full">
    <div class="race-track">${players.map((p) => html`<div key=${p.id} class=${cx('race-lane', p.id === me.id && 'me', lane < 34 && 'slim')} style=${{ height: lane + 'px' }}>
      <span class="race-name">${v.done.includes(p.id) && html`<b>${ordinal(v.places[p.id])}</b>`}<span>${p.name}</span></span>
      <div class="race-way"><div class="race-run" style=${{ left: `calc(${v.pos[p.id]}% - ${(v.pos[p.id] / 100) * lane * 1.75}px)`, width: lane * 1.75 + 'px' }}>
        <${Avatar} p=${{ ...p, here: true }} size=${lane * 0.8} class="race-rider" />
        <${Art} name="sprites/racer" class=${cx('race-deer', v.pos[p.id] > 0 && !v.over && !v.done.includes(p.id) && 'go')} style=${{ width: lane * 1.0 + 'px', height: lane * 1.0 + 'px' }} /></div></div></div>`)}
      <div class="race-line" aria-hidden="true"></div></div>
    <div class="race-pads grow">
      ${finished || v.over ? html`<div class="mid grow"><p class="big plop">${finished ? `You came ${ordinal(v.places[me.id])}!` : 'Race over!'}</p>${finished && !v.over && html`<p class="say">Cheer the others on</p>`}</div>` : html`
      ${v.carrot > 0 && html`<button type="button" key=${v.carrot} class="race-carrot plop" onPointerDown=${eat} aria-label="Eat the carrot"><${Art} name="items/carrot" /></button>`}
      <button type="button" class=${cx('race-hoof', next === 'L' && 'now')} onPointerDown=${hoof('L')} aria-label="Left hoof"><${Art} name="items/hoof" />${taps < 4 && next === 'L' && html`<b class="race-tap">Tap!</b>`}</button>
      <button type="button" class=${cx('race-hoof right', next === 'R' && 'now')} onPointerDown=${hoof('R')} aria-label="Right hoof"><${Art} name="items/hoof" />${taps < 4 && next === 'R' && html`<b class="race-tap">Tap!</b>`}</button>`}
    </div>
    <style>
      .play-reindeer-race { padding: 0; background: #33506e url(/art/scenes/snowfield.webp) center/cover; }
      .race { flex: 1; display: flex; flex-direction: column; min-height: 0; }
      .race-track { position: relative; padding: calc(var(--safe-t) + 54px) 12px 10px; }
      .race-way { flex: 1; position: relative; height: 100%; margin-right: 12px; }
      .race-lane { display: flex; align-items: center; position: relative; background: #e9f1f3; margin-bottom: 3px; border-radius: 12px; }
      .race-lane.slim { border-radius: 8px; }
      .slim .race-name { flex-direction: row; justify-content: flex-start; align-items: baseline; gap: 4px; font-size: 13px; }
      .slim .race-name b { font-size: 12px; }
      .race-lane.me { background: #f7dc9c; box-shadow: 0 0 0 3px var(--gold); }
      .race-name { flex: none; width: 82px; padding-left: 10px; font-weight: 800; font-size: 14px; line-height: 1.1; color: #3f5468; display: flex; flex-direction: column; }
      .race-name span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .race-lane.me .race-name { color: var(--ink); }
      .race-name b { font: 400 15px var(--display); }
      .race-run { position: absolute; bottom: 0; top: 0; display: flex; align-items: center; transition: left .16s linear; }
      .race-deer { display: block; margin-left: -8%; }
      .race-deer.go { animation: gallop .26s infinite alternate ease-in-out; }
      .race-line { position: absolute; right: 10px; top: calc(var(--safe-t) + 54px); bottom: 6px; width: 10px; background: repeating-linear-gradient(#a5182b 0 10px, #f8ebd3 10px 20px); border-radius: 5px; }
      .race-pads { position: relative; display: flex; gap: 12px; padding: 12px 14px calc(var(--safe-b) + 16px); max-width: 640px; width: 100%; margin: 0 auto; }
      .race-pads .mid { background: rgb(29 47 79/.8); border-radius: 24px; }
      .race-hoof { flex: 1; border: 0; border-radius: 28px; background: rgb(29 47 79/.55); display: grid; place-items: center; position: relative; touch-action: none; min-height: 130px; }
      .race-hoof .art { width: min(86%, 230px); height: auto; opacity: .5; pointer-events: none; transition: transform .06s; }
      .race-tap { position: absolute; bottom: 10px; font: 400 24px/1 var(--display); color: var(--cream); pointer-events: none; }
      .race-hoof.right .art { transform: scaleX(-1); }
      .race-hoof.now { background: var(--crimson); box-shadow: 0 7px 0 var(--deep); }
      .race-hoof.now .art { opacity: 1; }
      .race-carrot { position: absolute; z-index: 5; left: 50%; top: 38%; width: 128px; height: 128px; margin: -64px; border: 0; border-radius: 50%; background: var(--gold); box-shadow: 0 6px 0 var(--gold-dark); padding: 16px; touch-action: none; }
      .race-carrot .art { width: 100%; pointer-events: none; }
      @keyframes gallop { from { transform: rotate(5deg); } to { transform: rotate(-6deg) translateY(-9%); } }
    </style></div>`;
}
