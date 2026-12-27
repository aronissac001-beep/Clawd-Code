# Next

Milestones 1 to 6 are finished in emulated phones. None has been tried on a **physical phone** or a **public host**.

Hosting must stay free: keep the server inside a tenth of a processor and 512 MB (`tests/e2e/load.mjs`).

## Milestone 7, "Polish and balance"
1. **Still too many deaths.** Over the last 12 fresh traitor shifts (seeds 81 to 92) with 24 crew, 1 to 25 died, about 13 on average. Three of those shifts sent nobody home. Vent slimes, carp and the growth do most of it.
2. **Traitors finish every order in 33% of cases** on 12 shifts never used for tuning (11 of 33, seeds 81 to 92), and 38% on the 12 used for tuning (seeds 61 to 72). The target is 30 to 55%, so this is inside it but near the floor. The sample is small: a few points either way is chance. "Cannot find them" is still the commonest reason a killing fails.
3. **One-sided kinds of shift.** In 70 bot-only shifts nobody beat zombies or an outbreak (7 of 7 lost), operatives won all 6, the growth won 2 of 2 before it was weakened (now about 6 of 8). The cult and hostile cyborgs won none of 4, the lone operative none of 2.
4. **200 shifts of each kind**, as the plan asks. Only 70 in all have been run: 28 kinds, two to six each, no crashes. Use `node tests/modes.ts <threat> <rounds>`.
5. The heretic has never been seen to finish, and the thief seldom does.

## Left out so far
- Exosuits, thermoelectric generator, singularity and Tesla engines. Cyborg modules, cell swapping and brains from people.
- 89 of 159 traitor listings (`content/generated/uplink.json`, `missing`). Bots buy only about a dozen.
- Crew monitors have no map, and nobody can change another person's suit sensors.
- Bots do not repair hacked doors, close wire panels, rebuild destroyed machines, brew the zombie cure or use the morgue.
- The rest is in `PARITY.md`, row by row.

## Testing notes
- `LOUD=1 node tests/round.ts 1 <seed> classic 140` shows one shift; `tests/e2e/stage.ts` shows every role on screen; `node tests/fuzz.ts <seed> <steps>` looks for crashes.
- `tests/e2e/fight.mjs` runs six simulated phones at once and can fail on a slow machine. Give it one size: `node tests/e2e/fight.mjs 390x844`.
- One shift with 12 moving players and 24 bots used 6.4 s of processor in about 65 s on the build machine: right at the free limit of a tenth. It has not been measured again inside a container held to that limit.

## Known weak spots in the crew
- Command staff still spend a good part of a quiet shift at their desks. Lending books and counselling fail about half the time because people walk off.
- A full plasma canister set alight still kills one to three people.
- They understand set patterns of English. The optional AI layer has been tested only with a fake service, never a real key.
- Bots do not remember anything from one shift to the next.
- Shutters block sight but the crew do not reason about who could have passed.

## Known limits carried over
- Heaters, pumps, filters and mixers cannot be operated; pipes cannot be built. No grab stages or disarming.
- There is no lobby timer. A solo shift is lost if the page is reloaded.
- The PDA has no messages.
- Some rooms have a single exit (`npm run check-map` lists them).
- Frame rate has only been measured with software rendering on a desktop.
