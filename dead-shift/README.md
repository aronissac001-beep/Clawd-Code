# Dead Shift

A multiplayer space-station game for phone and desktop browsers. A phone gets thumb controls; a mouse and keyboard bring up the desktop layout by themselves (H lists the keys). You take a job on Overdue Station and bots fill the rest of the crew.
**Status: milestone 6 of 7, "Full threat list".** Every department has work that matters, and a story director now picks the trouble: traitors, operatives with a bomb, zombies, revolution, wizard, cult, hostile cyborgs, plus some twenty smaller threats that can join a shift. The dead can come back as many of them. Bots play every role by the same rules as people. Balance is rough until milestone 7. See `PARITY.md` for exactly what exists.

**Play alone:** in the Clawd Arcade, `https://aronissac001-beep.github.io/Clawd-Code/dead-shift/`. It is a copy, so refresh it after a milestone: `VITE_SOLO_ONLY=1 OUT=<folder> npx vite build`, leave out `sw.js`, and replace `dead-shift/` on the `gh-pages` branch.

## Play

| Want | Do |
|---|---|
| Online, on your own computer | `docker compose up`, then open `http://<your computer's address>:8080` on phones on the same Wi-Fi. Host a shift and share the code. |
| Without Docker | Node 22.18+: `npm ci && npm run build && npm start` |
| Development | `npm run serve` and `npm run dev` |

Installing it as an app and playing solo offline need HTTPS, so use a host as below.

**Build your own station** from the title screen. It is saved on the device; share it as a file, or host it.

## Put it online for free (Render)

Render's free plan costs nothing and is reported to need no payment card. You need an account.

1. Open <https://dashboard.render.com> and sign in with GitHub.
2. Choose **New > Blueprint** and pick the `clawd-code` repository.
3. Set the branch to `claude/ecstatic-cray-ufagac`. Render reads `render.yaml` and shows one service, `dead-shift`, on the **Free** plan. If it shows a price or asks for a card, stop.
4. Apply. The first build takes a few minutes. Your address appears at the top, ending in `.onrender.com`.

What free means here (reported by third-party sites on 26 December 2026; confirm at render.com/docs/free):

- It sleeps after 15 minutes with nobody connected. The next visitor waits about a minute. It stays awake while someone plays.
- 750 hours a month, enough for one service running non-stop.
- About 5 GB of traffic a month. A first visit is about 4 MB and play is about 4 MB an hour each, so roughly a thousand first visits.
- A tenth of a processor and 512 MB of memory. In a container held to that, one shift with 12 moving players and 24 thinking bots got 19.4 to 19.8 of the 20 updates a second, using about 100 MB. Two such shifts at once got about 17.7, so clocks run roughly a tenth slow. Starting a shift costs a few seconds of catching up, and hiccups of up to about 0.8 s happen now and then. Render's own processors have not been measured.
- A new push to this branch rebuilds the server and ends running shifts.

Any server with Docker also works. Point a domain at it and run `BIND=127.0.0.1 TRUST_PROXY=1 DOMAIN=play.example.com docker compose --profile web up -d`; Caddy fetches the certificate.
Restarting or redeploying ends every running shift.

Settings: `EMPTY_STATION=1` opens shifts without bots (for tests), `PORT`, `MAX_ROOMS`, `LOG_DIR` (action logs, one JSON line each), `TRUST_PROXY=1` only behind a proxy, `IP_HEADER` if the host puts the visitor's address in its own header.

Optional AI small talk, off by default and **not free**: set `ANTHROPIC_API_KEY` and `WIT_BUDGET_USD` (for example `2`) on the server. It can reword a bot's reply and sort a message the bots did not understand, which sends that message to Anthropic, so tell your players. It stops at the budget, counted in `LOG_DIR`; on a host that wipes its disk, such as Render's free plan, the count starts again after each restart, so also set a spending limit in the Anthropic Console. `WIT_MODEL` changes the model from `claude-opus-5-6`, which requires 30-day data retention.

In development, `npm run dev` and a solo shift show a **Minds** button: what each bot senses, believes, plans, and why. Public builds do not contain it.

## Checks

| Command | What it covers |
|---|---|
| `npm test` | Simulation, rooms, reconnect, information leaks, determinism, cheating input |
| `node tests/modes.ts <threat> [rounds] [seed] [crew]` | Whole bot-only rounds of one kind, one line of JSON each; `report <file>` turns them into a table |
| `node tests/threat.ts <event> [seed] [rounds] [minutes]` | One danger alone against an ordinary bot crew: who falls, to what, and when it is dealt with. `V=1` prints what security was doing. Join events with + to run them together |
| `node tests/fuzz.ts [seed] [steps]` | Random actions with random things in hand, looking for crashes |
| `npm run e2e` | After a build. Two phones trade, one drops off for 17 s and returns; touch controls; at 360×640, 390×844 and 844×390. Screenshots go to `shots/` |
| `npm run e2e:breach` | The milestone 2 playthrough at the three phone sizes, about two and a half minutes: suit up, smash a window, lose the air, get hurt, mend it, refill the room |
| `node tools/bench-gas.ts` | Gas cost with the whole station on fire |
| `node tests/e2e/menus.mjs` | Menus keep their scroll place, open folds and typed words while the station changes them, and a tap counts while buttons are being redrawn |
| `npm run e2e:mouse` | The desktop with a mouse and keyboard at 900×620, 1280×720 and 1920×1080, and changing over to touch and back |
| `node tests/e2e/bar.mjs` | The bar along the bottom by touch, at four phone sizes: pockets, belt, bag, stow, dragging, and no control overlapping another |
| `node tests/vents.ts <first seed> <how many>` | The same outbreak from the vents over many seeds, and how many it kills |
| `node tests/dragon.ts <seed> <minutes> log` | A space dragon and an ordinary crew: do they hide, gather and break the rift? |
| `node tests/e2e/desks.mjs [folder]` | Every small-machine screen and table game, both ways up |
| `node tests/e2e/reply.mjs` | Complaining, being accused, and answering with one tap |
| `node tests/e2e/talk.mjs` | Holding a finger on one of the crew, choosing Talk, and getting answers |
| `node tests/e2e/slow.mjs` | Walking at 200 ms ping with 3% of packets resent |
| `node tests/e2e/load.mjs <url> <players> <seconds> <shifts>` | How evenly a running server keeps up with many players |
| `npm run check-map` | Rooms, doors, lights, power, air, cameras |
| `npm run e2e:edit [size]` | Draws a station by touch, checks it, plays it and hosts it for a second phone |
| `npm run soak` | A full crew for 20 minutes: tick time and traffic |
| `npm run shift [minutes] [seed] [chat]` | A shift with nobody but bots: power, meals, deaths, stuck crew, and what they said |
| `npm run trouble [seed] [chat]` | The same with a casualty, a hull breach, a blackout and a fire. `INFERNO=1` for a much worse fire |
| `npm run e2e:shift [minutes]` | A real-time shift on a phone-sized screen, visiting and talking to the crew |

## Layout

`sim` is the whole game with no browser or Node code. `server` hosts it online, `client/worker.ts` hosts it solo. `client` draws. `content` is data. `tools` imports and builds content: `node tools/import-ss14/main.ts <space-station-14 checkout>`, then `build-atlas`, `build-sounds` and `build-map`.

Licences: `LICENSE` for code and data, `NOTICE.md` for art and sound.
