# Plan

One simulation, three hosts: Node for online rooms, a Web Worker for solo, and a headless runner for tests. All three run the same code, so a bug fixed once is fixed everywhere, and thousands of rounds can be played without a browser.

| # | Milestone | Passes when |
|---|---|---|
| 1 | Walk the station | Two phones share a room, trade an item, survive a dropped connection |
| 2 | It can kill you | A broken window vents a room, hurts people, and can be repaired |
| 3 | Living crew | Bots run a 30-minute shift with no humans |
| 4 | First real round | Traitors, objectives, shuttle, round end |
| 5 | Full departments | Every job has its full loop |
| 6 | Full threat list | Every mode balanced over 200 headless rounds |
| 7 | Polish | Tutorial, second map, accessibility, load and battery targets |

## Main risks

| Risk | What we do about it |
|---|---|
| **Size.** SS14 is years of work by hundreds of people | Import data rather than retype it. Playable build at every milestone. `PARITY.md` says what is missing |
| **Bots nobody believes** | They use the same intents and senses as players from day one. Planning arrives in milestone 3, before antagonists depend on it |
| **Gas and fire too slow for a phone** (solo runs everything on it) | Typed arrays, active regions, slower tick than movement. `tools/bench-gas.ts` burns the whole station: about 0.2 ms a tick on a desktop |
| **The free host is tiny** (a tenth of a processor) as gas, power and thinking bots arrive | Every milestone reruns the load test inside that limit. If it stops fitting, one player's device can host the shift |
| **Leaking secrets** through traffic or timing | The server sends only what a character perceives, and tests read the client's traffic. Each new hidden fact gets a leak test |
| **Thumbs hide the game, and actions are many** | Tap does the obvious thing, holding lists the rest. Tests run at the three phone sizes |
| **Bad mobile networks** | Prediction, a body that waits for you, tests on a slow line and a silent dropout |
| **Asset licences** | Automatic check per file. Refused files are redrawn |
| **Balance drift from SS14** | Numbers are imported. Differences are logged in `PARITY.md` |
| **Real phones differ from an emulator** | Not covered by automated tests. Needs a person with a phone each milestone |
