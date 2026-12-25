import { render } from '../vendor/preact.js';
import qrcode from '../vendor/qrcode.js';
import { APP_NAME, AVATARS, GAMES, gameById } from './catalog.js';
import { Net, createParty, myToken, store } from './net.js';
import { isMuted, setMuted } from './sound.js';
import { Art, Avatar, Btn, Confetti, cx, html, listNames, ordinal, plural, sfx, useEffect, useMemo, useNow, useRef, useState } from './ui.js';

const range = (g) => `${g.min}–${g.max} players`;
const FACT = (g) => html`<span class="facts"><b>${range(g)}</b> · ${g.mins} min · ages ${g.age}+</span>`;

// ---------- where are we? /ABCD is a party, /play/reindeer-race is a game ----------
const readUrl = () => {
  const [a, b] = location.pathname.split('/').filter(Boolean);
  if (a === 'play' && gameById(b)) return { game: b };
  if (a && /^[A-Za-z]{4}$/.test(a) && a !== 'play') return { code: a.toUpperCase() };
  return {};
};

function App() {
  const [at, setAt] = useState(readUrl);
  const go = (path) => { history.pushState(null, '', path); setAt(readUrl()); scrollTo(0, 0); };
  useEffect(() => { const f = () => setAt(readUrl()); addEventListener('popstate', f); return () => removeEventListener('popstate', f); }, []);
  if (at.code) return html`<${Party} key=${at.code} code=${at.code} go=${go} />`;
  return html`<${Home} game=${at.game} go=${go} />`;
}

// ---------- front door ----------
let openFirst = null; // { code, game } when a party was started from a game's own link
function Home({ game, go }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const picked = game && gameById(game);
  const begin = async (id) => {
    setBusy(true); setErr('');
    try { const c = await createParty(); openFirst = id ? { code: c, game: id } : null; go('/' + c); }
    catch { setErr("Couldn't start a party. Check your internet and try again."); setBusy(false); }
  };
  const join = (e) => {
    e.preventDefault();
    if (code.length !== 4) { setErr('Party codes have four letters.'); return; }
    go('/' + code);
  };
  return html`<main class="page home knit-crimson">
    <div class="fairisle" aria-hidden="true"></div>
    ${picked ? html`<header class="hero hero-game"><${Art} name=${`games/${picked.id}`} size=${190} /><h1>${picked.name}</h1><p>${picked.blurb}</p>${FACT(picked)}</header>`
      : html`<header class="hero"><${Art} name="scenes/hero" class="hero-art" /><h1>Ugly Sweater Club</h1><p>Twelve Christmas games. Everyone plays on their own phone.</p></header>`}
    <div class="col">
      <${Btn} big onClick=${() => begin(game)} disabled=${busy}>${busy ? 'Opening the door…' : 'Start a party'}<//>
      <form class="joinbar" onSubmit=${join}>
        <label for="code">Got a code?</label>
        <input id="code" value=${code} onInput=${(e) => { setErr(''); setCode(e.target.value.replace(/[^a-z]/gi, '').toUpperCase().slice(0, 4)); }}
          placeholder="ABCD" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck=${false} enterkeyhint="go" />
        <${Btn} kind="cream" type="submit" quietly onClick=${() => {}}>Join<//>
      </form>
      ${err && html`<p class="err" role="alert">${err}</p>`}
    </div>
    ${picked ? html`<div class="col"><${HowTo} g=${picked} /><${Btn} kind="quiet" onClick=${() => go('/')}>See all the games<//></div>`
      : html`<${GameList} onPick=${(g) => go('/play/' + g.id)} />`}
  </main>`;
}

const HowTo = ({ g }) => html`<ol class="howto">${g.how.map((h, i) => html`<li key=${i}><b>${i + 1}</b><span>${h}</span></li>`)}</ol>`;

function GameList({ onPick, count, wishes, mine, compact }) {
  const group = (title, list) => html`<section class="shelf"><h2>${title}</h2><div class="games">${list.map((g) => {
    const short = count !== undefined && count < g.min;
    const w = wishes?.[g.id] || [];
    return html`<button type="button" key=${g.id} class=${cx('game', short && 'short', mine === g.id && 'mine')} disabled=${short} onClick=${() => { sfx('tap'); onPick(g); }}>
      <${Art} name=${`games/${g.id}`} class="game-art" />
      <span class="game-text"><b>${g.name}</b>${!compact && html`<span>${g.blurb}</span>`}${compact && html`<span class="wide-only">${g.blurb}</span>`}
        ${short ? html`<span class="facts need">Needs ${g.min} players</span>` : count > g.max ? html`<span class="facts need">${g.max} can play, ${count - g.max} will watch</span>` : FACT(g)}</span>
      ${w.length > 0 && html`<span class="wishes" aria-label=${`${w.map((p) => p.name).join(', ')} want this one`}>${w.slice(0, 4).map((p) => html`<${Avatar} key=${p.id} p=${p} size=${28} />`)}</span>`}
    </button>`;
  })}</div></section>`;
  return html`<div class=${cx('shelves', compact && 'compact')}>
    ${group('No reading needed', GAMES.filter((g) => g.little))}
    ${group('For readers', GAMES.filter((g) => !g.little))}</div>`;
}

// ---------- a party ----------
function Party({ code, go }) {
  const [room, setRoom] = useState(null);
  const [door, setDoor] = useState(null); // who | oops
  const [blobs, setBlobs] = useState({});
  const [down, setDown] = useState(false);
  const [menu, setMenu] = useState(false);
  const net = useRef();
  useEffect(() => {
    let slow;
    net.current = new Net(code, (m) => {
      if (m.t === 'down') { clearTimeout(slow); slow = setTimeout(() => setDown(true), 1200); return; }
      clearTimeout(slow); setDown(false);
      if (m.t === 'state') { setRoom(m); setDoor(null); } else if (m.t === 'blobs') setBlobs(m.blobs);
      else if (m.t === 'who') { setRoom(null); setDoor(m); } else if (m.t === 'oops') setDoor({ t: 'oops', why: m.why });
      else if (m.t === 'removed') setDoor({ t: 'oops', why: 'removed' });
    });
    return () => { clearTimeout(slow); net.current.close(); };
  }, [code]);
  const send = (m) => net.current.send(m);
  useWakeLock(!!room);
  // Every new screen starts at the top, wherever the last one was scrolled to.
  useEffect(() => { scrollTo(0, 0); }, [room?.phase, room?.gameId]);

  // Came in through a game's own link: open that game straight away.
  useEffect(() => {
    if (openFirst?.code === code && room && room.me === room.hostId && room.phase === 'lobby') { send({ t: 'pick', game: openFirst.game }); openFirst = null; }
  }, [room]);

  if (door?.t === 'oops') return html`<${Dead} why=${door.why} go=${go} />`;
  if (door) return html`<${Dress} door=${door} code=${code} send=${send} />`;
  if (!room) return html`<main class="page centre knit-crimson"><${Art} name="items/bell" size=${110} class="swing" /><p class="lead">${down ? "Can't reach the party. Trying again…" : 'Finding the party…'}</p>${down && html`<${Btn} kind="quiet" onClick=${() => go('/')}>Back to the start<//>`}</main>`;

  const me = room.players.find((p) => p.id === room.me);
  if (!me) return null;
  const props = { room, me, send, host: room.hostId === me.id, blobs, openMenu: () => setMenu(true) };
  const playing = room.phase === 'playing' || room.phase === 'count';
  const inIt = room.inRound.includes(me.id);
  let view;
  if (playing && !inIt) view = html`<${Watching} ...${props} />`;
  else if (room.phase === 'count') view = html`<${Countdown} ...${props} />`;
  else if (room.phase === 'playing') view = html`<${Playing} key=${room.gameId + room.played} ...${props} />`;
  else if (room.phase === 'ready') view = html`<${Ready} ...${props} />`;
  else if (room.phase === 'results') view = html`<${Results} key=${room.played} ...${props} />`;
  else view = html`<${Lobby} ...${props} />`;
  return html`${view}
    ${down && html`<div class="offline" role="status">Lost the party for a second. Reconnecting…</div>`}
    ${menu && html`<${Menu} ...${props} close=${() => setMenu(false)} go=${go} />`}`;
}

function useWakeLock(on) {
  useEffect(() => {
    if (!on || !navigator.wakeLock) return undefined;
    let lock;
    const get = async () => { try { if (document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen'); } catch { /* battery saver */ } };
    get();
    document.addEventListener('visibilitychange', get);
    return () => { document.removeEventListener('visibilitychange', get); lock?.release?.().catch(() => {}); };
  }, [on]);
}

const DEAD = {
  nocode: ['No party with that code', 'Check the four letters with whoever started it.'],
  full: ['This party is full', 'Sixteen people is the limit.'],
  removed: ['You left the party', 'You can hop back in with the same code.'],
};
const Dead = ({ why, go }) => html`<main class="page centre knit-crimson"><${Art} name="avatars/snowman" size=${150} />
  <h1>${(DEAD[why] || DEAD.nocode)[0]}</h1><p class="lead">${(DEAD[why] || DEAD.nocode)[1]}</p><${Btn} big onClick=${() => go('/')}>Back to the start<//></main>`;

// Pick a name and a face.
function Dress({ door, code, send, me, done }) {
  const taken = (door?.taken || []).filter((a) => a !== me?.avatar);
  const free = AVATARS.filter((a) => !taken.includes(a));
  const [name, setName] = useState(me?.name || store.get('usc-name') || '');
  const [av, setAv] = useState(() => { const was = me?.avatar || store.get('usc-avatar'); return free.includes(was) ? was : free[Math.floor(Math.random() * free.length)] || AVATARS[0]; });
  const [err, setErr] = useState('');
  const submit = (e) => {
    e.preventDefault();
    if (!name.trim()) { setErr('Enter your name first.'); return; }
    store.set('usc-name', name.trim()); store.set('usc-avatar', av); sfx('pop');
    const token = myToken();
    if (me) { send({ t: 'me', name, avatar: av }); done(); } else send({ t: 'join', token, name, avatar: av });
  };
  return html`<form class=${cx(!me && 'page', 'dress knit-crimson')} onSubmit=${submit}>
    ${!me && html`<p class="eyebrow">Party ${code}</p>`}
    <${Art} key=${av} name=${`avatars/${av}`} size=${112} class="plop" />
    <label class="name-label" for="name">What should we call you?</label>
    <input id="name" class="name" maxlength="14" value=${name} onInput=${(e) => { setErr(''); setName(e.target.value); }} placeholder="Your name" autocomplete="off" enterkeyhint="done" />
    ${err && html`<p class="err" role="alert">${err}</p>`}
    <p class="name-label">Pick your character</p>
    <div class="faces" role="radiogroup" aria-label="Pick your character">${AVATARS.map((a) => html`<button type="button" key=${a} role="radio" aria-checked=${a === av} aria-label=${a} disabled=${taken.includes(a)}
      class=${cx('face', a === av && 'on')} onClick=${() => { sfx('tap'); setAv(a); }}><${Art} name=${`avatars/${a}`} /></button>`)}</div>
    <${Btn} big type="submit" quietly onClick=${() => {}}>${me ? 'Save' : "I'm in"}<//>
  </form>`;
}

const link = (code) => `${location.origin}/${code}`;
function Invite({ code, open }) {
  const [said, setSaid] = useState('');
  const qr = useMemo(() => { const q = qrcode(0, 'M'); q.addData(link(code)); q.make(); return { n: q.getModuleCount(), at: (r, c) => q.isDark(r, c) }; }, [code]);
  const ref = useRef();
  useEffect(() => {
    if (!open) return;
    const c = ref.current, s = 8, pad = 3; c.width = c.height = (qr.n + pad * 2) * s;
    const x = c.getContext('2d'); x.fillStyle = '#FDF6E8'; x.fillRect(0, 0, c.width, c.width); x.fillStyle = '#3d0a13';
    for (let r = 0; r < qr.n; r++) for (let k = 0; k < qr.n; k++) if (qr.at(r, k)) x.fillRect((k + pad) * s, (r + pad) * s, s, s);
  }, [qr, open]);
  const share = async () => {
    const url = link(code);
    try { if (navigator.share) { await navigator.share({ title: APP_NAME, text: `Join our Christmas games! Code ${code}`, url }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(url); setSaid('Link copied'); } catch { setSaid(url); }
    setTimeout(() => setSaid(''), 4000);
  };
  return html`<section class="invite">
    ${open && html`<canvas ref=${ref} class="qr" role="img" aria-label="Scan to join"></canvas>`}
    <div class="invite-text"><span>Join at ${location.host}</span><strong class="code">${code}</strong><${Btn} kind="berry" onClick=${share}>${said || 'Send the link'}<//></div></section>`;
}

const TopBar = ({ room, openMenu }) => html`<div class="topbar"><span class="topcode">Party <b>${room.code}</b></span><button type="button" class="menu-btn" onClick=${openMenu}>Menu</button></div>`;

function Lobby({ room, me, send, host, openMenu }) {
  const here = room.players.filter((p) => p.here);
  const rank = 1 + room.players.filter((p) => p.score > me.score).length;
  const boss = room.players.find((p) => p.id === room.hostId);
  const wishes = {};
  for (const p of room.players) if (p.wish) (wishes[p.wish] ||= []).push(p);
  const order = [...room.players].sort((a, b) => b.score - a.score);
  return html`<main class="page lobby knit-crimson">
    <${TopBar} room=${room} openMenu=${openMenu} />
    <header class=${cx('who', !room.played && 'small')}><${Avatar} p=${me} size=${room.played ? 120 : 72} class="plop" /><h1>${me.name}</h1>
      ${room.played > 0 && html`<p>${me.score} points, ${ordinal(rank)} of ${room.players.length}</p>`}</header>
    <${Invite} code=${room.code} open=${!room.played} />
    <section class="guests" aria-label="Who's here"><h2>${plural(here.length, 'person', 'people')} here</h2>
      <div class="guest-row">${order.map((p) => html`<span key=${p.id} class=${cx('guest', !p.here && 'gone')}><${Avatar} p=${p} size=${54} /><b>${p.name}</b>${room.played > 0 && html`<i>${p.score}</i>`}</span>`)}</div></section>
    <p class="call">${host ? 'You run the show. Pick a game' : html`${boss?.name || 'Someone'} is picking the next game. Tap one to vote for it`}</p>
    <${GameList} compact count=${host ? here.length : undefined} wishes=${wishes} mine=${host ? null : me.wish}
      onPick=${(g) => send(host ? { t: 'pick', game: g.id } : { t: 'wish', game: g.id })} />
  </main>`;
}

function Ready({ room, me, send, host, openMenu }) {
  const g = gameById(room.gameId);
  const here = room.players.filter((p) => p.here);
  const ok = room.ready.includes(me.id);
  const lack = g.min - here.length;
  return html`<main class=${`page ready knit-${g.knit}`}>
    <${TopBar} room=${room} openMenu=${openMenu} />
    <header class="ready-head"><${Art} name=${`games/${g.id}`} size=${96} class="plop" /><h1>${g.name}</h1></header>
    <${HowTo} g=${g} />
    ${g.opts && html`<fieldset class=${cx('opts', g.opts.values.length === 4 ? 'four' : 'three')} disabled=${!host}><legend>${g.opts.label}</legend>${g.opts.values.map(([v, label]) => html`<button type="button" key=${v} aria-pressed=${room.opts[g.opts.key] === v}
      class=${cx('opt', room.opts[g.opts.key] === v && 'on')} onClick=${() => { sfx('tap'); send({ t: 'opt', value: v }); }}>${label}</button>`)}</fieldset>`}
    <div class="ready-row">${here.map((p) => html`<span key=${p.id} class=${cx('ready-face', room.ready.includes(p.id) && 'in')}><${Avatar} p=${p} size=${50} /><b>${p.name}</b></span>`)}</div>
    ${here.length > g.max && html`<p class="lead">${g.max} can play this one. ${plural(here.length - g.max, 'person', 'people')} will watch.</p>`}
    <div class="dock">
      ${lack > 0 ? html`<p class="lead">Needs ${plural(lack, 'more player')}. Party code <b>${room.code}</b></p>`
        : html`<${Btn} big onClick=${() => { sfx('pop'); send({ t: 'ready' }); }} disabled=${ok}>${ok ? `Waiting for ${here.filter((p) => !room.ready.includes(p.id)).length + ' more'}` : "I'm ready"}<//>`}
      ${host && html`<div class="dock-row">${lack <= 0 && html`<${Btn} kind="quiet" onClick=${() => send({ t: 'start' })}>Start anyway<//>`}<${Btn} kind="quiet" onClick=${() => send({ t: 'lobby' })}>Different game<//></div>`}
    </div></main>`;
}

function Countdown({ room }) {
  const g = gameById(room.gameId);
  const now = useNow(80);
  const n = Math.min(3, Math.max(1, Math.ceil((room.deadline - now) / 1100)));
  useEffect(() => { sfx('tick'); }, [n]);
  useEffect(() => () => sfx('go'), []);
  return html`<main class=${`page centre knit-${g.knit}`}><${Art} name=${`games/${g.id}`} size=${150} /><div class="count" key=${n}>${n}</div></main>`;
}

const loaded = {};
function Playing(props) {
  const { room } = props;
  const [, poke] = useState(0);
  const [fail, setFail] = useState(false);
  const Game = loaded[room.gameId];
  const get = () => { setFail(false); import(`./games/${room.gameId}.js`).then((m) => { loaded[room.gameId] = m.default; poke((n) => n + 1); }, () => setFail(true)); };
  useEffect(() => { if (!Game) get(); }, []);
  const g = gameById(room.gameId);
  if (!Game) return html`<main class=${`page centre knit-${g.knit}`}><p class="lead">${fail ? "The game didn't load." : 'Getting the game out of the box…'}</p>${fail && html`<${Btn} onClick=${() => location.reload()}>Try again<//>`}</main>`;
  const players = room.inRound.map((id) => room.players.find((p) => p.id === id)).filter(Boolean);
  return html`<main class=${`play knit-${g.knit} play-${g.id}`}>
    <${Game} v=${room.v} me=${props.me} players=${players} deadline=${room.deadline} opts=${room.opts} blobs=${props.blobs} act=${(a) => props.send({ t: 'act', a, k: room.turn })} />
    ${props.host && html`<button type="button" class="stopgame" onClick=${props.openMenu} aria-label="Menu">Menu</button>`}
  </main>`;
}

function Watching({ room, openMenu }) {
  const g = gameById(room.gameId);
  return html`<main class=${`page centre knit-${g.knit}`}><${TopBar} room=${room} openMenu=${openMenu} /><${Art} name=${`games/${g.id}`} size=${170} /><h1>${g.name}</h1>
    <p class="lead">They're in the middle of this one. You're in the next game.</p></main>`;
}

function Results({ room, me, send, host, openMenu }) {
  const { rows, note, gameId } = room.results;
  const g = gameById(gameId);
  const find = (id) => room.players.find((p) => p.id === id);
  const live = rows.filter((r) => find(r.id));
  const star = find(room.results.star);
  const mine = live.find((r) => r.id === me.id);
  const winners = live.filter((r) => r.rank === 1 && r.score > 0);
  const won = winners.some((r) => r.id === me.id);
  useEffect(() => { sfx(won ? 'win' : 'good'); }, []);
  const title = star ? room.results.title : !winners.length ? 'Nobody won!' : won ? (winners.length > 1 ? "It's a tie!" : 'You won!') : winners.length > 2 ? `${winners.length}-way tie!` : `${listNames(winners.map((r) => find(r.id).name))} ${winners.length > 1 ? 'win' : 'wins'}!`;
  return html`<main class=${`page results knit-${g.knit}`}>
    ${won && html`<${Confetti} />`}
    <${TopBar} room=${room} openMenu=${openMenu} />
    <header class="hero"><div class="winners">${star ? html`<${Avatar} p=${star} size=${136} class="plop" />` : winners.slice(0, 4).map((r) => html`<span key=${r.id} class="winner"><${Art} name="items/crown" class="crown" /><${Avatar} p=${find(r.id)} size=${winners.length > 2 ? 84 : 136} class="plop" /></span>`)}</div>
      <h1>${title}</h1>${note && html`<p>${note}</p>`}${mine && !won && !star && html`<p>You came ${ordinal(mine.rank)}</p>`}</header>
    <div><p class="board-label">Party points</p><ol class="board">${live.map((r) => html`<li key=${r.id} class=${cx(r.id === me.id && 'me', r.rank === 1 && r.score > 0 && 'first')}><b class="rank">${r.rank}</b><${Avatar} p=${find(r.id)} size=${46} />
      <span class="board-name"><b>${find(r.id).name}</b><span>${r.detail}</span></span><span class="plus">+${r.points}</span></li>`)}</ol></div>
    <div class="dock">${host ? html`<${Btn} big onClick=${() => send({ t: 'lobby' })}>Pick the next game<//><${Btn} kind="quiet" onClick=${() => send({ t: 'again' })}>Play this again<//>`
      : html`<p class="lead">${find(room.hostId)?.name || 'Someone'} is choosing what's next</p>`}</div>
  </main>`;
}

function Menu({ room, me, send, host, close, go }) {
  const [mute, setMute] = useState(isMuted());
  const [edit, setEdit] = useState(false);
  const [sure, setSure] = useState('');
  const ref = useRef();
  useEffect(() => { ref.current.showModal(); }, []);
  const ask = (key, label, doIt) => html`<${Btn} kind=${sure === key ? 'berry' : 'cream'} class="danger" onClick=${() => { if (sure === key) doIt(); else setSure(key); }}>${sure === key ? 'Tap again to confirm' : label}<//>`;
  const others = room.players.filter((p) => p.id !== me.id);
  const busy = room.phase !== 'lobby';
  const live = room.phase === 'playing' || room.phase === 'count';
  return html`<dialog ref=${ref} class="sheet" onClose=${close} onClick=${(e) => { if (e.target === ref.current) ref.current.close(); }}>
    <div class="sheet-in">
    <div class="sheet-top"><h2>${edit ? 'Change your look' : 'Menu'}</h2><button type="button" class="menu-btn dark" onClick=${() => ref.current.close()}>Close</button></div>
    ${edit ? html`<${Dress} me=${me} door=${{ taken: room.players.map((p) => p.avatar) }} send=${send} done=${() => ref.current.close()} />` : html`
      <div class="sheet-btns">
        <${Btn} kind="cream" onClick=${() => { setMuted(!mute); setMute(!mute); }}>${mute ? 'Turn sound on' : 'Turn sound off'}<//>
        ${!(room.phase === 'playing' || room.phase === 'count') && html`<${Btn} kind="cream" onClick=${() => setEdit(true)}>Change my name or character<//>`}
        ${host && busy && (live ? ask('end', 'Stop this game', () => { send({ t: 'lobby' }); ref.current.close(); })
          : html`<${Btn} kind="cream" onClick=${() => { send({ t: 'lobby' }); ref.current.close(); }}>Back to the game list<//>`)}
        ${host && !busy && room.played > 0 && ask('reset', 'Set all points back to zero', () => { send({ t: 'reset' }); ref.current.close(); })}
        ${ask('leave', 'Leave the party', () => { send({ t: 'leave' }); go('/'); })}
      </div>
      <${Invite} code=${room.code} open />
      ${host && others.length > 0 && html`<h3>Everyone else</h3><ul class="manage">${others.map((p) => html`<li key=${p.id}><${Avatar} p=${p} size=${40} /><b>${p.name}</b>
        ${p.here && html`<button type="button" onClick=${() => { send({ t: 'give', id: p.id }); ref.current.close(); }}>Make host</button>`}
        <button type="button" class="danger" onClick=${() => { if (sure === p.id) send({ t: 'kick', id: p.id }); else setSure(p.id); }}>${sure === p.id ? 'Sure?' : 'Remove'}</button></li>`)}</ul>`}`}
    </div></dialog>`;
}

render(html`<${App} />`, document.getElementById('app'));
