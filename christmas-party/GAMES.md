# How a game is built

Each game is two files with the same id (see `public/js/catalog.js`):

- `src/games/<id>.js` – the rules. Runs on the server. Plain JS, no imports except `./data/*`.
- `public/js/games/<id>.js` – what a phone shows. Preact + htm via `../ui.js`. No build step.

Worked examples: `trivia` (turn-based) and `reindeer-race` (realtime).

## Server module

```js
export default {
  start(g) {},          // set up g.s, then g.until(ms)
  act(g, id, a) {},     // player `id` did something. Never trust `a`: check types and ranges.
  timeout(g) {},        // the g.until() time ran out
  left(g) {},           // someone went quiet: stop waiting for them (optional but nearly always needed)
  turn: (s) => `${s.i}`, // which turn it is; a tap sent during an earlier turn is ignored (optional)
  drop(g, id) {},       // player `id` lost connection this instant (optional)
  view(g, id) {},       // plain JSON for one phone. id is null for onlookers. NEVER include secrets.
};
```

`g.s` is the game's state and must stay plain JSON (no Map, Date, functions). All other state is forbidden: many
parties share one module. `g` also has: `ids` (players in this game), `opts`, `now` (ms), `rand()`, `int(a,b)`,
`pick(arr)`, `shuffle(arr)`, `fresh(key, arr, n, idOf?)` (n random items this party hasn't had), `here()` (ids still
connected), `isHere(id)`, `exists(id)` (false once they left for good), `name(id)`, `allIn(map, ids?)` (has every connected player got an entry?), `until(ms)` (one
deadline at a time; null clears it), `blob(key, value)` (send big data once, arrives in the client's `blobs` prop; everyone
can read it), `end({scores, detail, note, title, star})` (higher score is better; ties share a place; detail is a short line per player).

Rules: every step has a deadline, so a game can never hang, whoever walks off. Use only `g.now` and `g.rand`, never `Date.now`
or `Math.random`. Views go out at most 11 times a second and to every phone, so keep them small. For the realtime games let the
phone animate and the server decide.

## Phone component

`export default function Game({ v, me, players, deadline, opts, blobs, act })`: `v` is `view()`, `me` is you ({id,name,avatar}),
`players` are the people in this game, `act(obj)` sends an action. `deadline` is server time; use `<Timer>` or `useNow()`.
The component stays mounted for the whole game, so key children by round. It renders inside `.play`, a fixed full-screen flex
column (padding, 14px gap). Game CSS goes in a `<style>` at the end of the component, with class names prefixed for the game.
Never use `100vh`. It must fit 360x640 without scrolling, and look right on 390x844 and an iPad.

Copy: short, warm, plain. Say what to do. No emoji, no exclamation pile-ups.
