import { Art, Avatar, Timer, buzz, cx, html, ordinal, sfx, useEffect, useRef, useState } from '../ui.js';

export default function SantaSnooze({ v, me, players, act }) {
  const [holding, setHolding] = useState(false);
  const [caughtFlash, setCaughtFlash] = useState(false);
  const holdRef = useRef(false);
  const lastSanta = useRef(v.santa);
  const lastCaughtAt = useRef(v.caughtAt || 0);

  const place = v.done.indexOf(me.id);
  const finished = place >= 0;
  const isCaught = v.caught.includes(me.id);
  const awake = v.santa === 'awake';
  const stirring = v.santa === 'stirring';

  const sendHold = (next) => {
    if (holdRef.current === next) return;
    holdRef.current = next;
    setHolding(next);
    act({ hold: next });
  };

  // Bulletproof release on blur, tab hide, global pointerup/cancel, or unmount.
  useEffect(() => {
    const release = () => sendHold(false);
    const onVis = () => { if (document.hidden) release(); };
    const onKeyDown = (e) => {
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        if (!v.over && !finished && !isCaught) { sfx('tap'); buzz(8); sendHold(true); }
      }
    };
    const onKeyUp = (e) => { if (e.code === 'Space') { e.preventDefault(); release(); } };
    addEventListener('blur', release);
    addEventListener('pointerup', release);
    addEventListener('pointercancel', release);
    document.addEventListener('visibilitychange', onVis);
    addEventListener('keydown', onKeyDown);
    addEventListener('keyup', onKeyUp);
    return () => {
      removeEventListener('blur', release);
      removeEventListener('pointerup', release);
      removeEventListener('pointercancel', release);
      document.removeEventListener('visibilitychange', onVis);
      removeEventListener('keydown', onKeyDown);
      removeEventListener('keyup', onKeyUp);
      if (holdRef.current) { holdRef.current = false; act({ hold: false }); }
    };
  }, [v.over, finished, isCaught]);

  // Release local state when game ends or player arrives.
  useEffect(() => {
    if (v.over || finished) sendHold(false);
  }, [v.over, finished]);

  // Audio/haptic tells for Santa transitions.
  useEffect(() => {
    if (v.santa === lastSanta.current) return;
    lastSanta.current = v.santa;
    if (v.santa === 'stirring') { sfx('snore'); buzz(14); }
    else if (v.santa === 'awake') { sfx('tick'); buzz([30, 30, 40]); }
  }, [v.santa]);

  // Clear 'Caught!' feedback when server registers a new catch.
  useEffect(() => {
    if (v.caughtAt && v.caughtAt !== lastCaughtAt.current) {
      lastCaughtAt.current = v.caughtAt;
      sfx('bad');
      buzz([70, 40, 90]);
      setCaughtFlash(true);
      const t = setTimeout(() => setCaughtFlash(false), 900);
      return () => clearTimeout(t);
    }
  }, [v.caughtAt]);

  useEffect(() => {
    if (finished) { sfx('win'); buzz([40, 40, 80]); }
  }, [finished]);

  const onDown = (e) => {
    e.preventDefault();
    if (v.over || finished || isCaught) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
    sfx('tap');
    buzz(10);
    sendHold(true);
  };

  const onUp = (e) => {
    e.preventDefault();
    sendHold(false);
  };

  const crowd = players.length > 8;
  const lane = Math.max(17, Math.min(44, Math.floor(crowd ? (innerHeight - 330) / players.length - 2 : 196 / Math.max(2, players.length))));
  const meMoving = (holding && !isCaught && !awake && !finished && !v.over) || v.moving.includes(me.id);

  const badgeText = awake ? 'Awake!' : stirring ? 'Mmmf...' : 'Zzz...';

  return html`<div class=${cx('snz full', crowd && 'crowd', awake && 'snz-awake', stirring && 'snz-stir', caughtFlash && 'shake')}>
    <div class="snz-top">
      <div class="snz-status-row">
        <span class=${cx('snz-pill', v.santa)} key=${v.santa}>${badgeText}</span>
        ${v.finishing && html`<div class="snz-end-timer"><${Timer} deadline=${v.endsAt} total=${6000} /></div>`}
      </div>
      <div class="snz-santa-wrap">
        <div class=${cx('snz-santa', v.santa)}>
          <${Art} name="sprites/santa-asleep" class=${cx('snz-img', awake && 'hide')} alt="Santa sleeping" />
          <${Art} name="sprites/santa-awake" class=${cx('snz-img', !awake && 'hide')} alt="Santa awake" />
        </div>
      </div>
    </div>

    <div class="snz-lanes grow">
      <div class="snz-lanes-in">
        ${players.map((p) => {
          const pos = v.pos[p.id] ?? 0;
          const moving = p.id === me.id ? meMoving : v.moving.includes(p.id);
          const pCaught = v.caught.includes(p.id);
          const pDone = v.done.includes(p.id);
          return html`<div key=${p.id} class=${cx('snz-lane', p.id === me.id && 'me', pCaught && 'caught')} style=${{ height: lane + 'px' }}>
            <span class="snz-name">${p.name}</span>
            <div class="snz-track">
              <div class=${cx('snz-runner', moving && 'tiptoe', pCaught && 'bonk')}
                style=${{ left: `calc(${pos}% - ${(pos / 100) * (lane * 0.9)}px)` }}>
                <${Avatar} p=${{ ...p, here: true }} size=${Math.round(lane * 0.88)} />
              </div>
            </div>
            <div class=${cx('snz-goal', pDone && 'won')}>
              <${Art} name="items/cookies" size=${Math.round(lane * 0.82)} />
            </div>
          </div>`;
        })}
      </div>
    </div>

    <div class="snz-foot">
      ${finished || v.over ? html`<div class="snz-done-box mid">
        <p class="big plop">${finished ? `Cookies! You came ${ordinal(v.place || place + 1)}!` : 'Time is up!'}</p>
        ${finished && !v.over && html`<p class="say">Watch the others sneak past Santa</p>`}
      </div>` : html`
        <button type="button"
          class=${cx('snz-btn', holding && !isCaught && 'down', isCaught && 'locked', (awake || stirring) && !isCaught && 'warn', stirring && !isCaught && 'wobble')}
          disabled=${isCaught}
          onPointerDown=${onDown}
          onPointerUp=${onUp}
          onPointerCancel=${onUp}
          onPointerLeave=${onUp}
          onLostPointerCapture=${onUp}
          onContextMenu=${(e) => e.preventDefault()}
          aria-label="Hold to sneak">
          <span class="snz-btn-main">${isCaught ? 'Caught!' : awake ? 'Freeze!' : stirring ? 'Let go!' : holding ? 'Sneaking...' : 'Hold to sneak'}</span>
          <span class="snz-btn-sub">${isCaught || awake ? 'Wait until Santa sleeps' : stirring ? "He's waking up" : 'Let go when Santa stirs'}</span>
        </button>`}
    </div>

    <style>
      .play-santa-snooze { padding: 0; background: #1d2f4f url(/art/scenes/livingroom.webp) center/cover; overflow: hidden; }
      .snz { flex: 1; display: flex; flex-direction: column; min-height: 0; position: relative; background: linear-gradient(180deg, rgb(14 23 40/.35) 0%, rgb(14 23 40/.18) 42%, rgb(14 23 40/.68) 100%); }
      .snz.snz-awake { box-shadow: inset 0 0 0 6px #d9485a; }
      .snz-top { flex: none; padding: calc(var(--safe-t) + 8px) 12px 2px; display: flex; flex-direction: column; align-items: center; }
      .snz-status-row { width: 100%; max-width: 540px; min-height: 40px; padding-right: 78px; display: flex; align-items: center; gap: 10px; }
      .snz-pill { font: 400 20px/1.1 var(--display); padding: 7px 14px; border-radius: 14px; background: rgb(29 47 79/.9); color: var(--cream); box-shadow: 0 3px 0 rgb(0 0 0/.35); letter-spacing: .02em; }
      .snz-pill.stirring { background: var(--gold); color: var(--deep); animation: snz-pulse .45s infinite alternate; }
      .snz-pill.awake { background: #c42136; color: #fff; animation: plop .22s both; }
      .snz-end-timer { flex: 1; max-width: 170px; background: rgb(0 0 0/.4); border-radius: 12px; padding: 4px 10px; }
      .snz-santa-wrap { width: 100%; display: flex; justify-content: center; margin-top: 2px; }
      .snz-santa { position: relative; width: clamp(156px, 45vw, 276px); max-height: 30dvh; aspect-ratio: 1; border-radius: 24px; transition: transform .15s; }
      .crowd .snz-santa { width: clamp(104px, 17dvh, 200px); }
      .crowd .snz-lanes-in { gap: 2px; }
      .crowd .snz-lane { border-bottom-width: 1px; }
      .snz-santa.asleep { animation: snz-breathe 2.6s ease-in-out infinite alternate; }
      .snz-santa.stirring { animation: snz-rock .32s ease-in-out infinite alternate; }
      .snz-santa.awake { transform: scale(1.06); }
      .snz-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
      .snz-img.hide { opacity: 0; pointer-events: none; }

      .snz-lanes { width: 100%; max-width: 560px; margin: 0 auto; padding: 4px 12px; overflow-y: auto; display: flex; flex-direction: column; justify-content: center; }
      .snz-lanes-in { background: rgb(20 31 52/.86); border-radius: 18px; padding: 6px 10px; display: flex; flex-direction: column; gap: 3px; }
      .snz-lane { position: relative; display: flex; align-items: center; gap: 6px; padding: 0 4px; border-radius: 10px; border-bottom: 2px dotted rgb(255 255 255/.18); }
      .snz-lane:last-child { border-bottom: 0; }
      .snz-lane.me { background: rgb(237 183 74/.34); }
      .snz-lane.caught { background: rgb(196 33 54/.45); }
      .snz-name { width: 64px; flex: none; font-weight: 800; font-size: 13px; color: var(--cream); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-shadow: 0 1px 2px rgb(0 0 0/.6); }
      .snz-track { flex: 1; position: relative; height: 100%; min-width: 0; }
      .snz-runner { position: absolute; top: 50%; transform: translateY(-50%); transition: left .23s linear; }
      .snz-runner.tiptoe .avatar { animation: snz-tip .26s infinite alternate ease-in-out; }
      .snz-runner.bonk .avatar { filter: saturate(1.4) brightness(1.1); animation: shake .4s; }
      .snz-goal { flex: none; display: grid; place-items: center; opacity: .9; }
      .snz-goal.won { transform: scale(1.14); opacity: 1; }

      .snz-foot { flex: none; width: 100%; max-width: 560px; margin: 0 auto; padding: 8px 14px calc(var(--safe-b) + 14px); display: flex; flex-direction: column; gap: 8px; }
      .snz-btn { width: 100%; min-height: clamp(92px, 16dvh, 130px); border: 0; border-radius: 26px; background: var(--gold); color: var(--deep); box-shadow: 0 7px 0 var(--gold-dark); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; touch-action: none; user-select: none; -webkit-user-select: none; transition: transform .06s, box-shadow .06s, background .12s; }
      .snz-btn.down { transform: translateY(6px); box-shadow: 0 1px 0 var(--gold-dark); background: #f6c963; }
      .snz-btn.warn { background: #8e1426; color: var(--cream); box-shadow: 0 7px 0 var(--deep); }
      .snz-awake .snz-btn.warn { background: #5a1220; box-shadow: none; transform: translateY(4px); }
      .snz-btn.wobble { border-radius: 40px; animation: snz-pulse .3s infinite alternate; }
      .snz-btn.locked { background: #5c4b59; color: var(--cream); box-shadow: 0 3px 0 #312530; opacity: .88; }
      .snz-btn-main { font: 400 clamp(24px, 7vw, 32px)/1.05 var(--display); pointer-events: none; }
      .snz-btn-sub { font-weight: 700; font-size: 14.5px; opacity: .88; pointer-events: none; }
      .snz-done-box { background: rgb(29 47 79/.88); border-radius: 22px; padding: 14px 16px; min-height: 92px; }

      @keyframes snz-breathe { from { transform: scale(1); } to { transform: scale(1.03) translateY(-2px); } }
      @keyframes snz-rock { from { transform: rotate(-6deg) translateX(-4px); } to { transform: rotate(6deg) translateX(4px); } }
      @keyframes snz-tip { from { transform: translateY(0) rotate(-7deg); } to { transform: translateY(-4px) rotate(7deg); } }
      @keyframes snz-pulse { from { transform: scale(1); } to { transform: scale(1.07); } }
    </style>
  </div>`;
}
