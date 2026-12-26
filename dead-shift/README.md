# Dead Shift

A multiplayer space-station game for phone browsers. You take a job on Overdue Station and bots fill the rest of the crew.
**Status: milestone 1 of 7, "Walk the station".** There is no damage, atmosphere, power or antagonist yet. See `PARITY.md` for exactly what exists.

## Play

| Want | Do |
|---|---|
| Online, on your own computer | `docker compose up`, then open `http://<your computer's address>:8080` on phones on the same Wi-Fi. Host a shift and share the code. |
| Without Docker | Node 22.18+: `npm ci && npm run build && npm start` |
| Development | `npm run serve` and `npm run dev` |

Installing it as an app and playing solo offline need HTTPS, so use a host as below.

## Put it online (Fly.io)

Fly gives you an HTTPS address and needs no domain name. It needs an account and a payment card.

1. Install `flyctl` and run `fly auth login`.
2. In this folder: `fly launch --copy-config --no-deploy`, and choose a name and a region near your players.
3. `fly deploy --ha=false`. One machine only: shifts live in its memory.
4. Open `https://<name>.fly.dev`.

**Expected cost: roughly US$3 to 5 a month** if it runs all the time, less because it sleeps when empty. This comes from search results on 26 December 2026 that disagreed with each other; Fly's own page could not be opened from the build machine. **Check fly.io/docs/about/pricing before you sign up.** Hetzner's CX23 (about €6 with an IPv4 address) was the other candidate, but was reported as closed to new orders.

Any server with Docker also works. Point a domain at it and run `BIND=127.0.0.1 TRUST_PROXY=1 DOMAIN=play.example.com docker compose --profile web up -d`; Caddy fetches the certificate.
Restarting or redeploying ends every running shift.

Settings: `PORT`, `MAX_ROOMS`, `LOG_DIR` (action logs, one JSON line each), `TRUST_PROXY=1` only behind a proxy.

## Checks

| Command | What it covers |
|---|---|
| `npm test` | Simulation, rooms, reconnect, information leaks, determinism, cheating input |
| `npm run e2e` | After a build. Two phones trade, one drops off for 17 s and returns; touch controls; at 360×640, 390×844 and 844×390. Screenshots go to `shots/` |
| `node tests/e2e/slow.mjs` | Walking at 200 ms ping with 3% of packets resent |
| `npm run check-map` | Rooms, doors, lights, power, air, cameras |
| `npm run soak` | A full crew for 20 minutes: tick time and traffic |

## Layout

`sim` is the whole game with no browser or Node code. `server` hosts it online, `client/worker.ts` hosts it solo. `client` draws. `content` is data. `tools` imports and builds content: `node tools/import-ss14/main.ts <space-station-14 checkout>`, then `build-atlas`, `build-sounds` and `build-map`.

Licences: `LICENSE` for code and data, `NOTICE.md` for art and sound.
