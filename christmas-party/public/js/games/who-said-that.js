import { Art, Avatar, Btn, LiveBoard, People, Timer, Waiting, buzz, cx, html, sfx, useEffect, useRef, useState } from '../ui.js';

function WriteStep({ v, players, act }) {
  const [text, setText] = useState(v.myAnswer || '');
  const [savedMsg, setSavedMsg] = useState(false);
  const draftRef = useRef(text);
  draftRef.current = text;

  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return undefined; }
    // Something rubbed out must never show up, so an empty box is sent straight away.
    const h = setTimeout(() => act({ draft: draftRef.current }), text.trim() ? 900 : 0);
    return () => clearTimeout(h);
  }, [text]);

  const submit = (e) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    sfx('pop');
    buzz(12);
    act({ text: clean });
    setSavedMsg(true);
    setTimeout(() => setSavedMsg(false), 2000);
  };

  return html`
    <form class="ws-form" onSubmit=${submit}>
      <h2 class="ws-q">${v.q}</h2>
      <div class="ws-input-wrap">
        <textarea class="ws-input" rows="2" maxlength="60" value=${text}
          onInput=${(e) => setText(e.target.value.replace(/[\r\n]+/g, ' ').slice(0, 60))}
          onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(e); } }}
          placeholder="Write something funny..." autocomplete="off" enterkeyhint="send"></textarea>
        <span class="ws-chars" aria-hidden="true">${60 - text.length}</span>
      </div>
      <${Btn} big type="submit" disabled=${!text.trim()} quietly onClick=${() => {}}>
        ${v.submitted ? (savedMsg ? 'Updated!' : 'Update answer') : 'Send answer'}
      <//>
      <p class="ws-sent">${v.submitted ? 'Sent! You can still change it until everyone is in.' : 'Nobody sees it until you tap Send answer.'}</p>
    </form>
    <div class="push"><${Waiting} players=${players} done=${v.in} text="Still writing:" /></div>
  `;
}

export default function WhoSaidThat({ v, me, players, deadline, act }) {
  const byId = (id) => players.find((p) => p.id === id);

  useEffect(() => {
    if (v.step === 'reveal') {
      const pts = v.gained?.[me.id] || 0;
      sfx(pts > 0 ? 'good' : 'pop');
      if (pts > 0) buzz([20, 30]);
    }
  }, [v.step, v.qi, v.ei]);

  // The author taps along too, so nobody can tell from across the room. It isn't sent anywhere.
  const [bluff, setBluff] = useState(null);
  useEffect(() => { setBluff(null); }, [v.qi, v.ei]);

  const author = v.author ? byId(v.author) : null;

  return html`
    <div class="hud">
      <span class="round">${v.step === 'reveal' ? `${v.ei + 1} of ${v.ne}` : v.step === 'guess' ? `Answer ${v.ei + 1} of ${v.ne}` : `Question ${v.qi + 1} of ${v.nq}`}</span>
      ${v.step === 'reveal' ? html`<${LiveBoard} players=${players} scores=${v.score} me=${me.id} max=${3} />` : html`<${Timer} deadline=${deadline} total=${v.total} />`}
    </div>

    ${v.step === 'write' && html`<${WriteStep} key=${v.qi} v=${v} players=${players} act=${act} />`}

    ${v.step === 'empty' && html`
      <div class="grow mid">
        <${Art} name="items/bubble" size=${112} class="bob" />
        <h2 class="big">Not enough answers!</h2>
        <p class="say">Moving on...</p>
      </div>
    `}

    ${v.step === 'guess' && html`
      <p class="ws-q-small">${v.isMine ? 'This one is yours. Pick anyone and keep a straight face.' : v.q}</p>
      <div class="card ws-quote plop" key=${`${v.qi}-${v.ei}`}>
        <p>${v.text}</p>
      </div>
      <p class="ws-ask">Who said that?</p>
      <div class="ws-people grow">
        <${People} players=${players} picked=${v.isMine ? bluff : v.mine} off=${[me.id]} onPick=${(pid) => (v.isMine ? setBluff(pid) : act({ pick: pid }))} />
      </div>
      <div class="ws-count">${v.votedCount} of ${v.totalVoters} voted</div>
    `}

    ${v.step === 'reveal' && html`
      <div class="grow mid ws-rev">
        <div class="card ws-quote"><p>${v.text}</p></div>
        <${Avatar} p=${author} size=${86} class="plop" />
        <h2 class="big plop">${author?.name || 'Someone'} said it!</h2>
        ${v.rightIds.length > 0 ? html`
          <div class="ws-rights">
            <span>Guessed right:</span>
            <div class="ws-rlist">
              ${v.rightIds.map((pid) => {
                const p = byId(pid);
                return html`<span key=${pid} class="ws-chip"><${Avatar} p=${p} size=${28} /><b>${p?.name || ''}</b></span>`;
              })}
            </div>
          </div>` : html`<p class="say">Fooled everybody!</p>`}
        ${v.gained?.[me.id] > 0 && html`<p class="ws-pts">+${v.gained[me.id]} ${v.gained[me.id] === 1 ? 'point' : 'points'}!</p>`}
      </div>
    `}

    <style>
      .play-who-said-that { gap: 10px; }
      .ws-form { display: flex; flex-direction: column; gap: 12px; width: 100%; }
      .ws-q { font: 400 clamp(22px, 6.4vw, 32px)/1.14 var(--display); text-align: center; text-wrap: balance; }
      .ws-input-wrap { position: relative; }
      .ws-input { width: 100%; min-height: 76px; border: 0; border-radius: 16px; background: var(--cream); color: var(--ink); font: 700 19px/1.25 var(--body); padding: 12px 44px 12px 16px; box-shadow: inset 0 3px 0 #d9c39e; resize: none; display: block; user-select: text; -webkit-user-select: text; }
      .ws-chars { position: absolute; right: 12px; bottom: 10px; font-weight: 800; font-size: 14px; color: var(--ink-soft); }
      .ws-sent { text-align: center; font-weight: 700; color: var(--gold); font-size: 15px; }
      .ws-q-small { text-align: center; font-weight: 700; font-size: 16px; flex: none; text-wrap: balance; min-height: 2.8em; display: grid; place-items: center; }
      .ws-quote { text-align: center; padding: 16px 18px; box-shadow: 0 5px 0 #c9ad83; flex: none; }
      .ws-quote p { font: 400 clamp(22px, 6.6vw, 34px)/1.16 var(--display); color: var(--ink); text-wrap: balance; overflow-wrap: anywhere; }
      .ws-ask { font: 400 21px/1.1 var(--display); text-align: center; color: var(--gold); flex: none; }
      .ws-people { display: grid; align-content: center; overflow-y: auto; -webkit-overflow-scrolling: touch; padding: 2px; }
      .ws-count { text-align: center; font-weight: 800; font-size: 16px; background: rgb(0 0 0/.24); border-radius: 99px; padding: 7px 16px; align-self: center; width: auto !important; flex: none; }
      .ws-rights { display: flex; flex-direction: column; align-items: center; gap: 6px; font-weight: 700; }
      .ws-rlist { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
      .ws-chip { display: flex; align-items: center; gap: 5px; background: rgb(0 0 0/.28); border-radius: 99px; padding: 3px 10px 3px 4px; font-size: 14px; }
      .ws-pts { font: 400 22px var(--display); color: var(--gold); }
    </style>
  `;
}
