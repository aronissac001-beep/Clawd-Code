# Next

Milestones 1 to 5 are finished in emulated phones. None has been tried on a **physical phone** or a **public host**.

Hosting must stay free: keep the server inside a tenth of a processor and 512 MB (`tests/e2e/load.mjs`).

## Left out of milestone 5
- Thermoelectric generator, singularity and Tesla engines. Building solar panels and engines by hand.
- Exosuits. Cyborg modules, cell swapping and brains from people.
- 113 of 159 traitor listings (`content/generated/uplink.json`, `missing`). Bots do not buy the newest five: hypopen, nocturine, chemistry kit, Antimov board, binary key.
- Bots do not repair hacked doors, close open wire panels or rebuild destroyed machines.
- The rest is in `PARITY.md`, row by row.

## Milestone 6, "Full threat list"
Built: the director, zombies, revolution, creatures and ghost roles, operatives with the bomb.
1. Wizard, thief, changeling, hostile cyborgs, the mid-round visitors, and rounds led by the AI.
2. Smoke that blocks sight, then smoke grenades; the remaining shop items with their threats.
3. Locker, clerical and greytide events.

## Known weak spots in the round
- Traitors finished every objective in 9 of 24 cases (37.5%) over bot-only shifts with seeds 41 to 52. The target is 30 to 55%.
- In those twelve shifts 59 of about 290 crew died. Seeds 48, 50 and 51 lost 8, 9 and 13; most of the rest lost six or fewer. 12 anomalies went off and the crystal exploded twice.
- On seed 48 ten people missed the shuttle, most of them because the dock fell to about a quarter of normal pressure.
- `tests/e2e/run.mjs` fails now and then, at a different step each time. Cause not found; it may be the test or a lost tap.
- Clowns are still slipped on a great deal.
- Measure with `LOUD=1 node tests/round.ts 1 <seed> classic 140`; see every role on screen with `tests/e2e/stage.ts`; look for crashes with `node tests/fuzz.ts <seed> <steps>`.

## Known weak spots in the crew
- Command staff still spend a good part of a quiet shift at their desks. Lending books and counselling fail about half the time because people walk off.
- A full plasma canister set alight still kills one to three people.
- They understand set patterns of English. The optional AI layer has been tested only with a fake service, never a real key.
- Bots do not remember anything from one shift to the next.
- Shutters block sight but the crew do not reason about who could have passed.

## Known limits carried over
- Heaters, pumps, filters and mixers cannot be operated; pipes cannot be built. No grab stages, disarming or wielding.
- There is no lobby timer. A solo shift is lost if the page is reloaded.
- The PDA has no messages.
- Some rooms have a single exit (`npm run check-map` lists them).
- Frame rate has only been measured with software rendering on a desktop.
