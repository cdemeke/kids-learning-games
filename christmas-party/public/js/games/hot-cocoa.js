import { Art, Avatar, People, buzz, cx, html, listNames, plural, sfx, useEffect, useNow, useRef, useState } from '../ui.js';

export default function HotCocoa({ v, me, players, act }) {
  const [sentTo, setSentTo] = useState(null);
  const hadMug = useRef(false);
  const lastStep = useRef(v.step);

  const hasMug = v.step === 'pass' && !!v.mine;
  const splat = v.step === 'splat';
  const now = useNow(60, hasMug);
  const cooling = hasMug && now < v.mine.readyAt;

  // Reset optimistic throw banner when round or possession changes.
  useEffect(() => {
    if (!hasMug) setSentTo(null);
  }, [hasMug, v.round, v.passes]);

  // Two people can throw to the same friend at once. If the mug is still here, let them try again.
  useEffect(() => {
    if (!sentTo) return undefined;
    const h = setTimeout(() => setSentTo(null), 700);
    return () => clearTimeout(h);
  }, [sentTo]);

  // Tactile feedback when the mug lands on your phone!
  useEffect(() => {
    if (hasMug && !hadMug.current) {
      sfx('pop');
      buzz([35, 30, 35]);
    }
    hadMug.current = hasMug;
  }, [hasMug]);

  // Splash sound & vibration on reveal.
  useEffect(() => {
    if (splat && lastStep.current !== 'splat') {
      sfx('splash');
      buzz(v.splashed === me.id ? [90, 40, 120] : [40, 30, 60]);
    }
    lastStep.current = v.step;
  }, [splat, v.round]);

  const byId = (id) => players.find((p) => p.id === id);
  const mySpills = v.spills[me.id] || 0;
  const holders = v.holders.map(byId).filter(Boolean);
  const victim = byId(v.splashed);

  // Targets you can pass to (everyone else who is here and doesn't already hold a mug).
  const others = players.filter((p) => p.id !== me.id && p.here !== false);
  const off = [
    ...v.holders.filter((id) => id !== me.id),
    ...(v.mine?.blockedFrom ? [v.mine.blockedFrom] : []),
  ];

  const throwTo = (targetId) => {
    if (!hasMug || cooling || sentTo) return;
    sfx('whoosh');
    buzz(18);
    setSentTo(targetId);
    act({ to: targetId });
  };

  return html`<div class=${cx('hc full', hasMug && 'hc-hot', splat && 'hc-splat')}>
    <div class="hud hc-hud">
      <span class="round">Round ${v.round + 1} of ${v.rounds}</span>
      <span class="hc-my-spills">${plural(mySpills, 'spill')}</span>
    </div>

    ${splat ? html`
      <div class="mid grow hc-splat-box" key=${'splat-' + v.round}>
        <div class="hc-spill-art plop shake">
          <${Art} name="items/cocoa-spill" />
        </div>
        ${victim && html`<${Avatar} p=${victim} size=${88} class="plop" />`}
        <h2 class="big plop">${victim ? `Splash! Cocoa on ${victim.name}!` : 'Cocoa everywhere!'}</h2>
        <p class="say">${v.round + 1 < v.rounds ? `${victim ? victim.name : 'Someone'} starts the next round` : 'Final scores coming up'}</p>
      </div>
    ` : hasMug ? html`
      <div class=${cx('hc-hold grow', others.length > 11 && 'crowd')}>
        <div class="hc-mug-stage">
          <div class=${cx('hc-mug-wrap', others.length > 8 && 'small')}>
            <${Art} name="items/cocoa" class="hc-mug" alt="Steaming mug of hot cocoa" />
          </div>
          <h2 class="big hc-hot-title">${sentTo ? `Passing to ${byId(sentTo)?.name || '...'}` : cooling ? 'Hot cocoa!' : 'Tap a friend!'}</h2>
        </div>
        <div class="hc-targets grow">
          <${People}
            players=${others}
            onPick=${cooling ? null : throwTo}
            picked=${sentTo}
            off=${cooling ? others.map((p) => p.id) : off}
            note=${(p) => v.mine?.blockedFrom === p.id ? html`<span class="hc-tag">Just passed</span>` : v.holders.includes(p.id) ? html`<span class="hc-tag">Has mug</span>` : null}
          />
        </div>
      </div>
    ` : html`
      <div class="mid grow hc-wait">
        <div class="hc-holders">
          ${holders.map((p) => html`<div key=${p.id} class="hc-holder plop">
            <div class="hc-holder-pair">
              <${Avatar} p=${p} size=${holders.length > 1 ? 76 : 104} />
              <${Art} name="items/cocoa" size=${holders.length > 1 ? 66 : 86} class="hc-mini-mug" />
            </div>
            ${holders.length > 1 && html`<b class="hc-holder-name">${p.name}</b>`}
          </div>`)}
        </div>
        <h2 class="big">${holders.length > 1
          ? `${listNames(holders.map((p) => p.name))} have the cocoa`
          : `${holders[0]?.name || 'Someone'} has the cocoa`}</h2>
        <p class="say">${mySpills === 0 ? 'Stay dry! No spills yet.' : `You have ${plural(mySpills, 'spill')} so far.`}</p>
        <div class="hc-scores">
          ${players.map((p) => html`<span key=${p.id} class=${cx('hc-chip', p.id === me.id && 'me', v.holders.includes(p.id) && 'has')}>
            <${Avatar} p=${p} size=${28} />
            <b>${v.spills[p.id] || 0}</b>
          </span>`)}
        </div>
      </div>
    `}

    <style>
      .play-hot-cocoa { padding: 0; overflow: hidden; }
      .hc { flex: 1; display: flex; flex-direction: column; min-height: 0; padding: calc(var(--safe-t) + 10px) var(--pad) calc(var(--safe-b) + 14px); gap: 10px; align-items: center; transition: background .2s; }
      .hc > * { width: 100%; max-width: 560px; }
      .hc.hc-hot { background: url(/art/knit/crimson.webp) 0 0/128px; }
      .hc.hc-splat { background: rgb(70 32 18/.72); }
      .hc-hud { justify-content: space-between; }
      .hc-my-spills { background: rgb(0 0 0/.28); border-radius: 10px; padding: 5px 12px; font-weight: 800; font-size: 15px; }

      .hc-hold { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; min-height: 0; }
      .hc-mug-stage { flex: none; display: flex; flex-direction: column; align-items: center; gap: 6px; }
      .hc-mug-wrap { width: clamp(150px, 46vw, 236px); max-height: 29dvh; aspect-ratio: 1; display: grid; place-items: center; }
      .hc-mug-wrap.small { width: 104px; }
      .crowd .hc-mug-wrap { width: 72px; }
      .crowd .people { gap: 7px; }
      .crowd .person { padding: 6px 3px; gap: 1px; justify-content: center; }
      .crowd .hc-tag { font-size: 11px; line-height: 1; }
      .hc-mug { width: 100%; height: 100%; animation: hc-jitter .28s ease-in-out infinite alternate; }
      .hc-hot-title { color: var(--gold); }
      .hc-targets { width: 100%; flex: 0 1 auto; min-height: 0; overflow-y: auto; padding: 2px 0 4px; }
      .hc-tag { font-size: 12px; font-weight: 700; color: var(--crimson); opacity: .9; }

      .hc-wait { gap: 14px; }
      .hc-holders { display: flex; justify-content: center; flex-wrap: wrap; gap: 18px; }
      .hc-holder { display: flex; flex-direction: column; align-items: center; gap: 6px; }
      .hc-holder-pair { display: flex; align-items: center; gap: 4px;  }
      .hc-holder-name { font: 400 20px/1.1 var(--display); }
      .hc-mini-mug { animation: hc-jitter .36s ease-in-out infinite alternate; }
      .hc-scores { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; max-width: 440px; }
      .hc-chip { display: flex; align-items: center; gap: 5px; background: rgb(0 0 0/.28); border-radius: 12px; padding: 4px 10px 4px 5px; font-weight: 800; font-size: 15px; }
      .hc-chip.me { background: var(--gold); color: var(--deep); }
      .hc-chip.has { outline: 2px solid var(--cream); }

      .hc-splat-box { gap: 12px; }
      .hc-spill-art { width: clamp(160px, 48vw, 230px); aspect-ratio: 1; }
      .hc-spill-art .art { width: 100%; height: 100%; }

      @keyframes hc-jitter {
        0% { transform: translate(-3px, 1px) rotate(-4deg) scale(1); }
        50% { transform: translate(2px, -3px) rotate(3deg) scale(1.03); }
        100% { transform: translate(3px, 2px) rotate(5deg) scale(1.01); }
      }
    </style>
  </div>`;
}
