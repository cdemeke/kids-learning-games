# Ugly Sweater Club

Twelve Christmas party games for a room full of people. Everyone opens one link on their own phone: no app, no accounts.
One person starts a party, the rest join with a four-letter code, a QR code or a sent link, and the first person in picks the games.

This folder is self-contained. It uses nothing from the rest of the repo and can be moved to its own repo as is.

| Game | Players | About | Ages |
|---|---|---|---|
| Reindeer Race | 2–16 | 1 min | 3+ |
| Santa Snooze | 2–16 | 2 min | 4+ |
| Stocking Stuffer | 1–16 | 1 min | 3+ |
| Hot Cocoa | 3–16 | 2 min | 4+ |
| Find the Elf | 1–16 | 2 min | 3+ |
| Jingle Count | 1–16 | 2 min | 5+ |
| Christmas Trivia | 1–16 | 3 min | 6+ |
| Sketch-Off | 3–16 | 4 min | 4+ |
| Elf Impostor | 3–12 | 5 min | 7+ |
| Reverse Charades | 3–16 | 5 min | 5+ |
| Who Said That? | 3–12 | 5 min | 8+ |
| Frosty Five | 1–16 | 4 min | 8+ |

Every game also has its own link, for example `/play/reindeer-race`.

## Put it online (Cloudflare, free plan)

```sh
cd christmas-party
npm install
npx wrangler login     # once; opens the browser
npm run deploy
```

It prints a `https://ugly-sweater-club.<you>.workers.dev` address. That is the link to share. To use your own domain, add it
under the Worker's Settings, Domains & Routes.

## Or play tonight from a laptop

```sh
npm install
npm start
```

It prints an address for everyone on the same wifi. If another app is using port 8787 it picks the next free one, so use the address it prints.

## Or any host that runs Node

`npm start` listens on `$PORT`, and there is a `Dockerfile`. Run one instance only, since parties live in memory there.

## Working on it

- `npm run dev` restarts on save. `npm test` plays every game with pretend players.
- `node tools/shoot-shell.mjs <folder>` plays in real Chrome and saves screenshots.
- `GAMES.md` explains how a game is built. Questions and words are in `src/games/data/`.
- The name lives in `public/js/catalog.js`, `public/index.html`, `public/manifest.webmanifest` and `wrangler.jsonc`.
- Fonts: Bowlby One and Figtree (SIL Open Font License). Libraries: Preact, htm, qrcode-generator.
