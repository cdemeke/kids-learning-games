import { Art, Avatar, Btn, LiveBoard, People, Timer, Waiting, buzz, cx, html, sfx, useEffect, useNow, useState } from '../ui.js';

function HoldCard({ v, compact, onSeen }) {
  const [open, setOpen] = useState(false);
  const start = (e) => { e.preventDefault(); setOpen(true); onSeen?.(); buzz(6); };
  const stop = () => { if (open) onSeen?.(); setOpen(false); };
  useEffect(() => {
    const up = () => setOpen(false);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('blur', up);
    return () => { window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); window.removeEventListener('blur', up); };
  }, []);

  if (compact) {
    return html`<button type="button" class=${cx('ei-mini-peek', open && 'open')}
      onPointerDown=${start} onPointerUp=${stop} onPointerLeave=${stop} onPointerCancel=${stop}
      onKeyDown=${(e) => { if (e.key === ' ' || e.key === 'Enter') setOpen(true); }}
      onKeyUp=${stop}>
      ${open ? (v.impostor ? html`<b>Impostor</b> · ${v.topic}` : html`<b>${v.word}</b> · ${v.topic}`)
        : html`Hold to peek again`}
    </button>`;
  }

  return html`<button type="button" class=${cx('ei-card', open && 'open')}
    onPointerDown=${start} onPointerUp=${stop} onPointerLeave=${stop} onPointerCancel=${stop}
    onKeyDown=${(e) => { if (e.key === ' ' || e.key === 'Enter') setOpen(true); }}
    onKeyUp=${stop}>
    ${open ? (v.impostor ? html`
      <strong class="ei-secret">Impostor</strong>
      <span class="ei-hint">That's you! Blend in and work out the word</span>
    ` : v.word ? html`
      <strong class="ei-secret">${v.word}</strong>
      <span class="ei-hint">Give a one-word clue without giving it away</span>
    ` : html`
      <span class="ei-hint">You are watching this round</span>
    `) : html`
      <${Art} name="games/elf-impostor" size=${108} class="bob" />
      <strong class="ei-cover">Hold to peek</strong>
      <span class="ei-hint">Make sure nobody is looking</span>
    `}
  </button>`;
}

export default function ElfImpostor({ v, me, players, deadline, act }) {
  const now = useNow(250, v.step === 'clues');
  const byId = (id) => players.find((p) => p.id === id);

  useEffect(() => {
    if (v.step === 'reveal') {
      const gained = v.gained?.[me.id] || 0;
      sfx(gained > 0 ? 'good' : 'bad');
      if (gained > 0) buzz([20, 30, 40]);
    } else if (v.step === 'suspense') {
      sfx('whoosh');
    }
  }, [v.step, v.r]);

  const [seen, setSeen] = useState(-1);
  const speaker = v.speaker ? byId(v.speaker) : null;
  const isMyTurn = v.step === 'clues' && v.speaker === me.id;
  const canNudge = v.step === 'clues' && now >= v.unlockAt;
  const imp = v.who ? byId(v.who) : null;

  return html`
    <div class="hud">
      <span class="round">${v.step === 'reveal' ? `${v.r + 1} of ${v.rounds}` : `Round ${v.r + 1} of ${v.rounds}`}</span>
      ${v.step === 'reveal' ? html`<${LiveBoard} players=${players} scores=${v.score} me=${me.id} max=${3} />` : html`<${Timer} deadline=${deadline} total=${v.total} />`}
    </div>

    ${v.step === 'peek' && html`
      <p class="say">Topic: <b>${v.topic}</b></p>
      <div class="grow mid"><${HoldCard} key=${'p-' + v.r} v=${v} onSeen=${() => setSeen(v.r)} /></div>
      <${Btn} big onClick=${() => act({ ready: true })} disabled=${v.ready || seen !== v.r} class=${seen !== v.r && !v.ready && 'unseen'}>${v.ready ? 'Ready!' : seen === v.r ? 'Got it' : 'Hold the card to peek'}<//>
      <${Waiting} players=${players} done=${v.gotIt} text="Still peeking:" />
    `}

    ${v.step === 'clues' && html`
      <div class="ei-order" aria-label="Speaking order">
        ${v.turns.map((pid, idx) => {
          const p = byId(pid);
          return html`<span key=${idx} class=${cx('ei-chip', idx < v.ti && 'done', idx === v.ti && 'now')}>
            <${Avatar} p=${p} size=${26} /><span>${p?.name || ''}</span></span>`;
        })}
      </div>
      <div class="grow mid">
        <${Avatar} key=${v.ti} p=${speaker} size=${96} class="plop" />
        <h2 class="big plop" key=${'t-' + v.ti}>${isMyTurn ? 'Your turn!' : speaker?.name || 'Someone'}</h2>
        <p class="say">${isMyTurn ? 'Say ONE word out loud about the secret' : 'Listen to their one-word clue'}</p>
      </div>
      <div class="stack">
        ${isMyTurn ? html`<${Btn} big onClick=${() => { sfx('pop'); act({ next: true }); }}>Said it<//>`
          : canNudge ? html`<${Btn} kind="cream" onClick=${() => act({ next: true })}>Next speaker<//>`
          : html`<p class="ei-wait-note">Waiting for ${speaker?.name || 'them'} to finish</p>`}
        ${(v.word || v.impostor) && html`<${HoldCard} v=${v} compact />`}
      </div>
    `}

    ${v.step === 'vote' && html`
      <div class="ei-vhead">
        <h2 class="big">Who is the impostor?</h2>
        <p class="say">Talk it out, then tap your suspect</p>
      </div>
      <div class="ei-people grow">
        <${People} players=${players} picked=${v.mine} off=${[me.id]} onPick=${(pid) => act({ vote: pid })} />
      </div>
      <${Waiting} players=${players} done=${v.voted} text="Still voting:" />
    `}

    ${v.step === 'suspense' && html`
      <div class="grow mid">
        <${Art} name="items/elf-tiny" size=${128} class="swing" />
        <h2 class="big plop">It was...</h2>
      </div>
    `}

    ${v.step === 'steal' && html`
      <div class="ei-steal-top">
        <${Avatar} p=${imp} size=${56} class="plop" />
        <div>
          <h2 class="ei-h2">${v.isImpostor ? 'You were caught!' : `${imp?.name || 'The elf'} was caught!`}</h2>
          <p class="ei-sub">${v.isImpostor ? 'Guess the secret word for 2 points!' : 'Can they guess the secret word?'}</p>
        </div>
      </div>
      ${v.isImpostor ? html`
        <div class="ei-choices grow">
          ${v.choices.map((w) => html`<button type="button" key=${w} class="ei-choice" onClick=${() => { sfx('pop'); buzz(14); act({ steal: w }); }}>${w}</button>`)}
        </div>` : html`
        <div class="grow mid">
          <${Art} name="items/elf-tiny" size=${112} class="bob" />
          <p class="big">Waiting for ${imp?.name || 'impostor'}...</p>
          <p class="say">Topic: ${v.topic}</p>
        </div>`}
    `}

    ${v.step === 'reveal' && html`
      <div class="grow mid ei-rev">
        <${Avatar} p=${imp} size=${90} class="plop" />
        <h2 class="big plop">${!v.caught ? `${imp?.name || 'Impostor'} escaped!` : v.stole ? `${imp?.name} stole the word!` : `${imp?.name} was caught!`}</h2>
        <div class="card ei-rev-card">
          <span class="ei-rev-lbl">The secret word was</span>
          <strong class="ei-rev-word">${v.word}</strong>
          ${v.caught && v.stealPick && html`<p class="ei-rev-sub">${imp?.name} guessed <b>${v.stealPick}</b></p>`}
          ${v.gained?.[me.id] > 0 && html`<p class="ei-rev-pts">+${v.gained[me.id]} points for you!</p>`}
        </div>
        ${(() => {
          const rightVoters = players.filter((p) => v.votes[p.id] === v.who);
          return rightVoters.length > 0 && html`<div class="ei-voters-wrap">
            <span class="ei-voters-lbl">Spotted ${imp?.name || 'them'}:</span>
            <div class="ei-voters">
              ${rightVoters.map((p) => html`<span key=${p.id} class="ei-voter"><${Avatar} p=${p} size=${28} /><b>${p.name}</b></span>`)}
            </div>
          </div>`;
        })()}
      </div>
    `}

    <style>
      .play-elf-impostor { gap: 10px; }
      .unseen { visibility: hidden; }
      .ei-card { width: min(100%, 460px); min-height: min(270px, 38dvh); border: 0; border-radius: 24px; padding: 22px 18px; background: var(--cream); color: var(--ink); box-shadow: 0 7px 0 #c9ad83; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; touch-action: none; user-select: none; -webkit-user-select: none; }
      .ei-card.open { background: #fff9ec; box-shadow: 0 4px 0 var(--gold-dark); outline: 4px solid var(--gold); }
      .ei-cover { font: 400 28px/1.1 var(--display); }
      .ei-topic { font-weight: 800; font-size: 16px; opacity: .85; }
      .ei-secret { font: 400 clamp(32px, 9.5vw, 48px)/1.05 var(--display); text-wrap: balance; }
      .ei-hint { font-weight: 600; font-size: 16px; opacity: .88; text-wrap: balance; }
      .ei-order { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; flex: none; }
      .ei-chip { display: flex; align-items: center; gap: 5px; background: rgb(0 0 0/.24); border-radius: 99px; padding: 3px 10px 3px 4px; font-weight: 700; font-size: 14px; }
      .ei-chip.done { opacity: .45; }
      .ei-chip.now { background: var(--gold); color: var(--deep); transform: scale(1.06); }
      .ei-wait-note { text-align: center; font-weight: 700; opacity: .85; padding: 8px 0; }
      .ei-mini-peek { width: 100%; border: 2px solid transparent; border-radius: 14px; background: rgb(0 0 0/.22); color: var(--cream); min-height: 46px; padding: 8px 14px; font-weight: 700; font-size: 16px; touch-action: none; user-select: none; -webkit-user-select: none; }
      .ei-mini-peek.open { background: var(--cream); color: var(--ink); border-style: solid; border-color: var(--gold); }
      .ei-vhead { text-align: center; flex: none; }
      .ei-people { display: grid; align-content: center; overflow-y: auto; -webkit-overflow-scrolling: touch; padding: 2px; }
      .ei-steal-top { display: flex; align-items: center; gap: 12px; background: rgb(0 0 0/.25); border-radius: 18px; padding: 10px 14px; flex: none; }
      .ei-h2 { font: 400 22px/1.1 var(--display); text-align: left; }
      .ei-sub { font-weight: 600; font-size: 15px; opacity: .9; }
      .ei-choices { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; align-content: center; }
      .ei-choice { border: 0; border-radius: 18px; min-height: 68px; padding: 12px; background: var(--cream); color: var(--ink); font: 400 21px/1.12 var(--display); box-shadow: 0 5px 0 #c9ad83; }
      .ei-choice:active { transform: translateY(3px); box-shadow: 0 2px 0 #c9ad83; }
      .ei-rev-card { width: 100%; max-width: 340px; text-align: center; display: flex; flex-direction: column; gap: 4px; }
      .ei-rev-lbl { font-weight: 700; color: var(--ink-soft); font-size: 15px; }
      .ei-rev-word { font: 400 34px/1.1 var(--display); color: var(--ink); }
      .ei-rev-sub { font-weight: 600; font-size: 15px; margin-top: 4px; }
      .ei-rev-pts { font-weight: 800; color: var(--leaf); font-size: 18px; margin-top: 4px; }
      .ei-voters-wrap { display: flex; flex-direction: column; align-items: center; gap: 6px; }
      .ei-voters-lbl { font-weight: 700; font-size: 14px; opacity: .9; }
      .ei-voters { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
      .ei-voter { display: flex; align-items: center; gap: 5px; background: rgb(0 0 0/.26); border-radius: 99px; padding: 3px 10px 3px 4px; font-size: 14px; }
    </style>
  `;
}
