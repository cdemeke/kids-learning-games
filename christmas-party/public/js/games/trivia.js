import { Avatar, Btn, LiveBoard, Timer, Waiting, cx, html, sfx, buzz, useEffect } from '../ui.js';

export default function Trivia({ v, me, players, deadline, act }) {
  const show = v.step === 'show';
  const got = show && v.mine === v.right;
  useEffect(() => { if (show) { sfx(got ? 'good' : 'bad'); if (got) buzz([20, 30, 40]); } }, [show, v.i]);
  return html`
    <div class="hud"><span class="round">${v.i + 1} of ${v.n}</span>${show ? html`<${LiveBoard} players=${players} scores=${v.score} me=${me.id} max=${3} />` : html`<${Timer} deadline=${deadline} total=${v.total} />`}</div>
    <div class="grow mid"><h2 class="big plop" key=${v.i}>${v.q}</h2>
      ${show && html`<p class="say">${got ? `You got it! +${v.last[me.id]}` : `The answer was ${v.a[v.right]}.`} ${v.fact}</p>`}</div>
    <div class="stack">${v.a.map((a, i) => html`<button type="button" key=${v.i + '-' + i} disabled=${show || v.mine !== undefined}
      class=${cx('tq', `tq-${i}`, v.mine === i && 'mine', show && (i === v.right ? 'right' : 'wrong'))} onClick=${() => { sfx('tap'); buzz(8); act({ pick: i }); }}>
      <span>${a}${show && i === v.right ? html`<small>Correct</small>` : show && v.mine === i ? html`<small>Your pick</small>` : ''}</span>${show && html`<span class="tq-who">${players.filter((p) => v.picks[p.id] === i).slice(0, 6).map((p) => html`<${Avatar} key=${p.id} p=${p} size=${32} />`)}</span>`}</button>`)}</div>
    ${show ? html`<div class="tq-gap"></div>` : html`<${Waiting} players=${players} done=${v.in} />`}
    <style>
      .tq-gap { height: 64px; }
      @media (max-height: 720px) { .tq-gap { height: 0; } .play-trivia .big { font-size: 25px; } .play-trivia .say { font-size: 16px; } .tq { min-height: 56px; font-size: 17.5px; } }
      .tq { display: flex; align-items: center; justify-content: space-between; gap: 10px; border: 0; border-radius: 18px; min-height: 64px; padding: 10px 18px; background: var(--cream); color: var(--ink); font-weight: 800; font-size: 19px; text-align: left; box-shadow: 0 4px 0 #c9ad83; }
      .tq:active:not(:disabled) { transform: translateY(3px); box-shadow: 0 1px 0 #c9ad83; }
      .tq.mine { background: var(--gold); box-shadow: 0 4px 0 var(--gold-dark); }
      .tq.right { background: var(--leaf); color: #fff; box-shadow: 0 4px 0 #17452f; }
      .tq.wrong { background: #b9a58f; box-shadow: none; } .tq small { display: block; font-size: 14px; font-weight: 700; }
      .tq-who { display: flex; } .tq-who .avatar + .avatar { margin-left: -8px; }
    </style>`;
}
