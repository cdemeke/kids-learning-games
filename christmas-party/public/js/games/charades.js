import { Art, Avatar, Btn, LiveBoard, Timer, buzz, cx, html, listNames, plural, sfx, useEffect, useNow } from '../ui.js';

export default function Charades({ v, me, players, deadline, act }) {
  const now = useNow(120, v.step === 'play' && !v.isGuesser);
  const byId = (id) => players.find((p) => p.id === id);
  const guesserObjs = v.guessers.map(byId).filter(Boolean);
  const guesserNames = listNames(guesserObjs.map((p) => p.name)) || 'Guesser';

  useEffect(() => {
    if (v.step === 'summary') sfx(v.got.length > 0 ? 'good' : 'bad');
    else if (v.step === 'play') sfx('go');
  }, [v.step, v.ti]);

  const skipLeft = v.skipUntil ? Math.max(0, v.skipUntil - now) : 0;
  const gotCooling = v.gotUntil ? now < v.gotUntil : false;

  return html`
    <div class="hud">
      <span class="round">${v.step === 'summary' ? `${v.ti + 1} of ${v.totalTurns}` : `Turn ${v.ti + 1} of ${v.totalTurns}`}</span>
      ${v.step === 'summary' ? html`<${LiveBoard} players=${players} scores=${v.score} me=${me.id} max=${3} />` : html`<${Timer} deadline=${deadline} total=${v.total} />`}
    </div>

    ${v.step === 'ready' && html`
      <div class="grow mid">
        <div class="ch-avatars">
          ${guesserObjs.map((p) => html`<span key=${p.id} class="ch-g"><${Avatar} p=${p} size=${guesserObjs.length > 1 ? 82 : 108} class="plop" />${guesserObjs.length > 1 && html`<b>${p.name}</b>`}</span>`)}
        </div>
        ${v.isGuesser ? html`
          <h2 class="big plop">Your turn to guess!</h2>
          <p class="say">Put your phone down and watch the room.</p>
        ` : html`
          <h2 class="big plop">${guesserNames} ${guesserObjs.length > 1 ? 'are' : 'is'} guessing</h2>
          <p class="say">Everyone else acts out the words together. No talking!</p>
        `}
      </div>
      ${!v.isGuesser && html`<${Btn} big onClick=${() => { sfx('go'); act({ start: true }); }}>Start turn<//>`}
    `}

    ${v.step === 'play' && (v.isGuesser || v.word === undefined ? html`
      <div class="grow mid">
        <${Art} name="games/charades" size=${128} class="bob" />
        <h2 class="big">${v.isGuesser ? 'Watch the room!' : 'Acting in progress'}</h2>
        <div class="ch-score-pill">${plural(v.count, 'word')} so far</div>
      </div>
    ` : html`
      <div class="ch-top-meta">
        <span>Acting for <b>${guesserNames}</b></span>
        <span class="ch-badge">${v.count} correct</span>
      </div>
      <div class="grow mid">
        <div class="ch-card plop" key=${v.wi}>
          <span class="ch-word" style=${{ '--long': Math.max(...v.word.split(/[\s-]/).map((w) => w.length)) }}>${v.word}</span>
        </div>
      </div>
      <div class="ch-actions">
        <${Btn} big kind="gold"
          onClick=${() => { if (gotCooling) return; sfx('good'); buzz([20, 25]); act({ got: v.wi }); }}>They got it!<//>
        <${Btn} kind="cream" class="ch-skip" disabled=${skipLeft > 0}
          onClick=${() => { sfx('whoosh'); act({ skip: v.wi }); }}>${skipLeft > 0 ? `Skip` : 'Skip'}<//>
      </div>
    `)}

    ${v.step === 'summary' && html`
      <div class="grow mid ch-sum">
        <h2 class="big plop">${guesserNames} got ${v.got.length}!</h2>
        ${v.got.length > 0 ? html`<div class="card ch-list">
          ${v.got.map((w, i) => html`<span key=${i} class="ch-pill">${w}</span>`)}
        </div>` : html`<${Art} name="items/bell" size=${92} class="swing" />`}
      </div>
    `}

    <style>
      .play-charades { gap: 12px; }
      .ch-avatars { display: flex; justify-content: center; gap: 16px; flex-wrap: wrap; }
      .ch-g { display: flex; flex-direction: column; align-items: center; gap: 4px; font-weight: 800; font-size: 18px; }
      .ch-top-meta { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 16px; font-weight: 600; flex: none; }
      .ch-badge { white-space: nowrap; flex: none; }
      .ch-badge { background: var(--gold); color: var(--deep); font: 400 18px var(--display); padding: 4px 12px; border-radius: 14px; }
      .ch-card { width: 100%; min-height: 44dvh; background: var(--cream); color: var(--ink); border-radius: 24px; padding: 24px 18px; display: flex; align-items: center; justify-content: center; text-align: center; box-shadow: 0 7px 0 #c9ad83; }
      .ch-word { font: 400 min(84px, 13.5vw, 108vw / var(--long), 690px / var(--long))/1.08 var(--display); text-wrap: balance; overflow-wrap: break-word; }
      .ch-actions { display: flex; flex-direction: column; gap: 10px; flex: none; }
      .ch-skip { width: 100%; min-height: 52px; }
      .ch-score-pill { background: rgb(0 0 0/.28); border-radius: 14px; padding: 10px 22px; font: 400 24px var(--display); color: var(--gold); }
      .ch-list { width: 100%; display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; max-height: 46dvh; overflow-y: auto; }
      .ch-pill { width: 100%; font-weight: 800; font-size: 18px; }
    </style>
  `;
}
