import { Art, Avatar, LiveBoard, Timer, buzz, cx, html, ordinal, sfx, useEffect, useNow, useRef, useState } from '../ui.js';

export default function FindTheElf({ v, me, players, deadline, act }) {
  const [tappedIdx, setTappedIdx] = useState(null);
  const lastWrongAt = useRef(v.wrongAt || 0);
  const lastFoundLen = useRef(v.found.length);

  const reveal = v.step === 'reveal';
  const myPlace = v.found.indexOf(me.id);
  const foundIt = myPlace >= 0;

  const now = useNow(100, !reveal && v.frozenUntil > 0);
  const frozen = !reveal && !foundIt && v.frozenUntil > now;

  // Preload snowflake so frozen overlay appears instantly with zero blank frame.
  useEffect(() => {
    const img = new Image();
    img.src = '/art/items/snowflake.webp';
  }, []);

  // Reset local tap highlight each round.
  useEffect(() => {
    setTappedIdx(null);
  }, [v.round]);

  // Frosty wrong-tap feedback.
  useEffect(() => {
    if (v.wrongAt && v.wrongAt !== lastWrongAt.current) {
      lastWrongAt.current = v.wrongAt;
      sfx('bad');
      buzz([50, 30, 50]);
    }
  }, [v.wrongAt]);

  // Cheer when you find it!
  useEffect(() => {
    if (foundIt) {
      sfx('good');
      buzz([20, 25, 40]);
    }
  }, [foundIt, v.round]);

  useEffect(() => {
    if (reveal && !foundIt) sfx('pop');
    lastFoundLen.current = v.found.length;
  }, [reveal, v.round]);

  // Whichever thing is nearest the fingertip is the one you meant.
  const tapPile = (e) => {
    e.preventDefault();
    if (reveal || foundIt || frozen) return;
    const box = e.currentTarget.getBoundingClientRect();
    let idx = -1, best = 46;
    v.items.forEach((it, i) => {
      const d = Math.hypot(e.clientX - box.left - it.x * box.width, e.clientY - box.top - it.y * box.height);
      if (d < best) { best = d; idx = i; }
    });
    if (idx < 0) return;
    setTappedIdx(idx);
    sfx('tap');
    buzz(8);
    act({ tap: idx });
  };

  const quickest = v.quickest ? players.find((p) => p.id === v.quickest) : null;
  const dense = v.items.length >= 38;
  const baseVw = dense ? 12.2 : v.items.length >= 30 ? 14 : 16.5;
  const maxPx = dense ? 64 : v.items.length >= 30 ? 72 : 82;

  return html`<div class="elf full">
    <div class="elf-head">
      <div class="hud">
        <span class="round">${v.round + 1} of ${v.rounds}</span>
        ${reveal
          ? html`<${LiveBoard} players=${players} scores=${v.score} me=${me.id} max=${3} />`
          : html`<${Timer} deadline=${deadline} total=${v.total} />`}
      </div>
      <div class=${cx('elf-prompt card', v.target === 'elf-tiny' && 'finale')} key=${'p-' + v.round}>
        <${Art} name=${'items/' + v.target} size=${46} class="plop" />
        <div class="elf-prompt-text">
          <b>${!reveal ? `Find the ${v.targetName}` : foundIt ? 'You found it!' : 'There it is!'}</b>
          <span>${foundIt
            ? `You came ${ordinal(myPlace + 1)}! +${v.minePts}`
            : reveal
              ? (quickest ? `Quickest: ${quickest.name} (${(v.quickestMs / 1000).toFixed(1)}s)` : 'Nobody spotted it!')
              : v.found.length > 0 ? `${v.found.length} found it so far` : 'Tap it on the table'}</span>
        </div>
        ${quickest && reveal && html`<${Avatar} p=${quickest} size=${42} class="plop" />`}
      </div>
    </div>

    <div class="elf-table grow" key=${'t-' + v.round}>
      <div class="elf-pile" onPointerDown=${tapPile}>
        ${v.items.map((it, i) => {
          const isTarget = reveal && i === v.targetIdx;
          const dim = reveal && i !== v.targetIdx;
          const w = `clamp(36px, ${(baseVw * it.s).toFixed(2)}vw, ${Math.round(maxPx * it.s)}px)`;
          return html`<div key=${i} data-i=${i}
            class=${cx('elf-item', tappedIdx === i && !reveal && 'ping', isTarget && 'spot', dim && 'dim')}
            style=${{ left: `${it.x * 100}%`, top: `${it.y * 100}%`, width: w, height: w, '--r': it.r + 'deg' }}>
            <${Art} name=${'items/' + it.kind} class="elf-item-art" />
          </div>`;
        })}
      </div>

      ${frozen && html`<div class="elf-frost mid shake" role="status">
        <${Art} name="items/snowflake" size=${82} class="bob" />
        <p class="big">Frozen!</p>
        <p class="say">Not that one. Hang on a second</p>
      </div>`}

      ${foundIt && !reveal && html`<div class="elf-found-pill plop" role="status">
        Found it! +${v.minePts} ${v.minePts === 1 ? 'point' : 'points'}
      </div>`}
    </div>

    <style>
      .play-find-the-elf { padding: 0; background: #472a18 url(/art/scenes/table.webp) center/cover; overflow: hidden; }
      .elf { flex: 1; display: flex; flex-direction: column; min-height: 0; }
      .elf-head { flex: none; width: 100%; max-width: 580px; margin: 0 auto; padding: calc(var(--safe-t) + 8px) 10px 6px; display: flex; flex-direction: column; gap: 6px;  }
      .elf-prompt { display: flex; align-items: center; gap: 12px; padding: 8px 14px; border-radius: 16px; box-shadow: 0 4px 0 #c9ad83; }
      .elf-prompt.finale { background: var(--gold); color: var(--deep); box-shadow: 0 4px 0 var(--gold-dark); }
      .elf-prompt-text { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.18; }
      .elf-prompt-text b { font: 400 clamp(19px, 5.4vw, 24px)/1.1 var(--display); }
      .elf-prompt-text span { font-size: 14px; font-weight: 700; opacity: .82; }

      .elf-table { position: relative; width: 100%; max-width: 780px; margin: 0 auto; touch-action: manipulation; overflow: hidden; }
      .elf-pile { position: absolute; inset: 4px 4px calc(var(--safe-b) + 6px); }
      .elf-item { position: absolute; padding: 2px; border: 0; background: none; display: grid; place-items: center; transform: translate(-50%, -50%); transition: opacity .25s, filter .25s; }
      .elf-item-art { width: 100%; height: 100%; object-fit: contain; pointer-events: none; transform: rotate(var(--r)); filter: drop-shadow(0 3px 2px rgb(0 0 0/.4)); transition: transform .15s; }
      .elf-item.ping .elf-item-art { transform: rotate(var(--r)) scale(.84); }
      .elf-item.dim { opacity: .22; filter: grayscale(.6); }
      .elf-item.spot { z-index: 20; }
      .elf-item.spot .elf-item-art { transform: rotate(var(--r)) scale(1.6); }

      .elf-frost { position: absolute; inset: 8px; z-index: 25; border-radius: 22px; background: rgb(190 222 234/.9); color: var(--navy); padding: 16px; }
      .elf-frost .big, .elf-frost .say { color: #162a47; }
      .elf-found-pill { position: absolute; left: 50%; bottom: calc(var(--safe-b) + 14px); transform: translateX(-50%); z-index: 22; background: var(--leaf); color: #fff; font: 400 20px/1.1 var(--display); padding: 10px 18px; border-radius: 16px; box-shadow: 0 4px 0 #17452f; white-space: nowrap; }
    </style>
  </div>`;
}
