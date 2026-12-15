# Rentopia

A polished 3D property-trading board game for the phone, built with Vite, TypeScript and
Three.js. Play solo against bots or host friends peer-to-peer from your own phone. It's
all static files on GitHub Pages: no server to run, nothing to pay for.

**Play:** `https://<user>.github.io/<repo-name>/rentopia/`, or from the Clawd Arcade at the site root
(for this repository: <https://aronissac001-beep.github.io/Clawd-Code/rentopia/>)

Rentopia is an original game. The city of Port Lumen, its streets, stations, the Glow and
Rain Works, the Fortune and Town Hall cards, the tokens, art, sounds and music were all
made for this project. The mechanics follow the classic property-trading rules.

## How to play

* **Roll:** tap the big **Roll** button, or swipe up on it to throw harder.
* **Buy or auction:** land on an unowned property to buy it at its price, or send it to a
  quick auction where everyone can bid.
* **Rent:** land on someone else's property and pay rent. Owning a full colour set doubles
  base rent and lets you build houses evenly, then a hotel.
* **Tap any tile** to see its deed card. On your turn your own deeds have Build, Sell,
  Mortgage and Lift buttons. **My properties** lists everything you own.
* **Trade:** tap a player at the top (or **Trade**) to offer properties, cash and Bail
  Passes. They can accept, reject or counter.
* **Lockup (jail):** three doubles in a row, or landing on **Busted!**, sends you there.
  Roll doubles, pay $50 or use a Bail Pass. After three failed tries you pay and move.
* **Can't pay?** Sell buildings or mortgage. If you still can't, you're bankrupt and your
  assets go to whoever you owed.

### Fast-game rules (on by default, each can be turned off in the lobby)

| Rule | What it does |
|---|---|
| Deal 2 properties | Everyone starts with two random properties |
| Speed die | A third die: 1, 2 or 3 adds to your move; **Bus** lets you move by one die or the total; **Express** carries you on to the next unowned property |
| 25-minute limit | When time runs out the highest net worth wins (cash + property prices + buildings) |
| 30-second turn timer | When it runs out the game plays a safe move for you, and keeps doing so until you tap again |
| Quick auctions | 10 seconds, extended by 3 seconds after each late bid |

## Host and join

1. One player taps **Host a game**. Their phone becomes the host: it runs the rules and
   keeps the game saved.
2. Friends join by scanning the QR code, opening the **Share invite link**, or typing the
   5-letter room code under **Join a game**.
3. The host can fill empty seats with Easy or Normal bots and change the rules, then taps
   **Start game**. 2–6 players.

If someone's phone locks or they switch apps, they reconnect automatically when they come
back and pick up exactly where the game is. While they are gone for more than 10 seconds
their turns play themselves. If the host reloads or closes the page, opening the game again
offers **Resume hosting room XXXXX**, and the other players reconnect on their own.

Keep the host's screen on if you can: Rentopia asks for a Screen Wake Lock during games,
but iOS still suspends a backgrounded tab.

## Architecture in brief

See [PLAN.md](PLAN.md) for the full picture. The host runs the only copy of the pure
TypeScript rules engine (`src/engine/`, seeded RNG, no DOM or network imports). Clients
send intents (roll, buy, bid, build, trade...). The host validates each one, then
broadcasts the full new state and an ordered event list; every device plays the events as
animations (the dice always land on the host's numbers) and then snaps to the state.

Networking uses WebRTC data channels via [Trystero](https://github.com/dmotz/trystero)
with its Nostr strategy, which signals through many public relays at once. PLAN.md explains
why it was chosen over PeerJS.

## TURN credentials (for cellular data)

Phones on mobile data are usually behind carrier-grade NAT, where a direct WebRTC
connection often fails. Wi-Fi to Wi-Fi usually works with the public STUN servers that ship
with the game; for cellular you need a **TURN** relay. There's no dependable free public
TURN server, so you bring your own:

* a free tier from a TURN provider (for example Metered, Twilio or Cloudflare Calls), or
* your own [coturn](https://github.com/coturn/coturn) server.

Then either:

1. **Edit** [`src/config/ice.ts`](src/config/ice.ts) and fill in the marked TURN slot, or
2. **Use repository secrets** (no code change): add `VITE_TURN_URL` (comma-separated
   `turn:`/`turns:` URLs), `VITE_TURN_USERNAME` and `VITE_TURN_CREDENTIAL` as Actions
   secrets. The **Publish Rentopia** workflow passes them to the build.

Anything compiled into a static site is visible to anyone who loads it, so use credentials
that are limited to TURN (and ideally short-lived or rate-limited).

## Run locally

```bash
cd rentopia-src
npm install
npm run dev          # http://localhost:5173  (also on your LAN with --host)
npm test             # rules-engine unit tests (Vitest)
npm run build        # type-check + production build into dist/
```

Useful URL flags:

* `?debug` shows FPS, draw calls, triangles and network state.
* `?net=local` swaps WebRTC for a same-browser BroadcastChannel, so two tabs can play
  each other with no network at all.
* `?turbo=10` speeds everything up; `?autoplay` lets a bot play your seat. Used by the
  tests to play whole games quickly.

### Smoke tests (Playwright)

```bash
npm run build && npx vite preview --port 4173 &
E2E_URL=http://localhost:4173/ npm run e2e                      # WebKit + iPhone emulation
E2E_URL=http://localhost:4173/ E2E_BROWSER=chromium npm run e2e # if WebKit isn't installed
```

They cover the lobby (screenshots at iPhone SE and iPhone 15 Pro Max sizes), a bot-only
game played to the end, and a two-tab game (host + joiner) with a dropped connection, a
closed and reopened tab, and a host reload. Screenshots go to `e2e/out/`. The `E2E smoke
tests` workflow runs them in WebKit on every push.

## Test on a real iPhone

WebRTC, the Wake Lock API and "Add to Home Screen" need **HTTPS**, so a plain
`http://192.168.x.x:5173` from your laptop won't do the multiplayer parts.

* **Easiest:** push to `main` and open the GitHub Pages URL in Safari.
* **From your laptop:** run `npm run dev` and expose it over HTTPS with a tunnel, for
  example `npx localtunnel --port 5173` or `cloudflared tunnel --url http://localhost:5173`,
  then open the https URL on the phone. (Vite may need the tunnel host added to
  `server.allowedHosts`.)
* Then in Safari tap **Share → Add to Home Screen** and launch it from the icon for
  full-screen play without browser chrome.

To test multiplayer, open the game on two devices (or one phone and one laptop), host on
one and join with the code on the other. Try locking the joiner's phone for a while and
unlocking it: it should reconnect and catch up.

## Deploying

GitHub Pages serves this repository's `gh-pages` branch: the **Clawd Arcade** hub at the
root, with each game in its own folder. Rentopia's source lives in `rentopia-src/` on
`main`; the built game lives in `gh-pages/rentopia/` and has a card in the arcade
(`gh-pages/index.html`).

* **Automatic:** the **Publish Rentopia** workflow runs on every push to `main` that touches
  `rentopia-src/`. It runs the unit tests, builds with `base = /<repo-name>/rentopia/`, and
  pushes the result to `gh-pages/rentopia/`.
* **By hand:** check out `gh-pages` somewhere, then
  `cd rentopia-src && OUT_DIR=/path/to/gh-pages/rentopia npm run publish` and commit there.

## Performance notes

* Renders only while something moves, and not at all when the tab is hidden.
* Device pixel ratio capped at 2; one shadow-casting light with a 1024² shadow map; baked
  contact shadows and a canvas-painted vignette instead of real ambient occlusion.
* Houses, hotels, owner markers, coins and confetti are instanced; each token is merged into
  one mesh per material.
* The board face is a 4096² canvas texture (2048² on low-memory devices) so tile text stays
  crisp when zoomed in.
* About 190 KB of gzipped JavaScript; all art and audio are generated at runtime.
