# Next

Milestones 1 to 6 are finished in emulated phones. None has been tried on a **physical phone** or a **public host**, and the desktop version only in an emulated window.

Hosting must stay free: keep the server inside a tenth of a processor and 512 MB (`tests/e2e/load.mjs`).

## Milestone 7, "Polish and balance"
1. **Deaths are down but still uneven.** 0.13.0 over 24 shifts (seeds 1 to 24, 24 crew): 9.3 dead a shift, from 0 to 25, against 11.7 for 0.12.0 on other seeds. The worst shifts are carp (seed 4), adders from the vents (seed 20) and people. Medics now stay with a poisoned patient and give dylovene by needle (0.16.0).
   0.17.0 over nine classic shifts (seeds 1-3, 7-9, 13-15): 9.1 dead a shift and 10 of 22 traitors finishing (45%). Dragons made the three worst.
   0.16.0 over nine classic shifts (seeds 1-3, 7-9, 13-15): 11.4 dead a shift and 9 of 20 traitors finishing (45%). Too few shifts to call either a change.
2. **Traitors finished every order in 19 of 62 cases (31%)**, at the bottom of the target of 30 to 55%. One set of 24 shifts can read anywhere from 16% to 40%. 30 of the 62 died on the station and 15 were left behind or missed the shuttle, so living long enough to leave is what holds them back.
3. **One-sided kinds of shift.** In 70 bot-only shifts nobody beat zombies or an outbreak (7 of 7 lost), operatives won all 6, the growth won 2 of 2 before it was weakened (now about 6 of 8). The cult and hostile cyborgs won none of 4, the lone operative none of 2.
4. **200 shifts of each kind**, as the plan asks. Only 70 in all have been run: 28 kinds, two to six each, no crashes. Use `node tests/modes.ts <threat> <rounds>`.
5. The heretic has never been seen to finish, and the thief seldom does.

## Left out so far
- Pipes never burst from pressure, by the owner's choice: do not add it. No bot welds a vent shut.
- Gas chambers: no bot makes frezon or misuses the valve into the station air, and the editor cannot place chambers.
- Bots never splash chemicals at anybody or weld a locker shut, take out brains or look for implants, and use the pipe dispenser only to mend pipe. Only guards raise shields, and only against animals and the undead.
- Organs: no stomach, ears or tongue, no organs made of metal, and bots never take one out of a body. They grow new ones instead.
- A patient who wanders off can go unoperated for minutes; the doctor calls them in once and gives up for a while.
- Escape pods on stations made in the editor. Disposal tubes cannot be built or rerouted by hand, and no traitor bot uses a disposal unit to hide a body. No bot builds a thermoelectric generator.
- Every traitor listing is sold. Bots buy only about fifteen.
- Bot operatives never call reinforcements, and no bot buys chameleon clothes, projectors, turrets, fultons, crushers or livestock.
- Bots do not brew the zombie cure. They print things they lack, carry out other departments' requests and rebuild wrecked machines, but never build a new room or machine nobody asked for.
- Some lathe recipes and technologies lead to things this game has no use for (`unused` in `content/ours/gadgets.json`). They are taken off every shelf. To add one, build it and take its name off that list.
- Without gravity, loose things and animals stay where they are. Food does not rot.
- The parchís board is an ornament.
- The rest is in `PARITY.md`, row by row.

## Testing notes
- `node tests/plumber.ts <seed> <steps>` does random jobs with the pipe dispenser and says when gas appears from nowhere or vanishes. It should print `0 leaks`.
- `node tests/e2e/morgue.mjs [390x844]` tries the morgue, the dispenser's outline and the bridge's maintenance button; add `mouse` for a desktop.
- `node tests/e2e/chambers.mjs [390x844]` runs a whole burn from the gas chamber console by finger while its gauges move.
- `node tests/e2e/mouse.mjs [1280x720]` plays the desktop with a real mouse and keyboard in three window sizes. The desktop column stays last in the page, hidden on phones, or the phone tests find its buttons first.
- `node tests/e2e/keep.mjs 390x844` reloads the page in the middle of a solo shift. Any new live state must be kept with `aside()` (`sim/rng.ts`) and any new class listed in `WHOLE` (`sim/room.ts`), or a kept shift loses it.
- Run `npm run build` before the browser tests: `npx vite build` alone leaves the multiplayer server as it was.
- `tests/e2e/run.mjs` plays a live shift with two phones and fails about one time in four when several copies run at once (9 of 12 passed on this build and on the one before).
- `node tests/e2e/desks.mjs [folder]` opens every small-machine screen and table game with made-up contents, both ways up. Add a new panel there.
- `node tests/vents.ts <first seed> <how many> [minutes after] [minute it starts] [log]` stages an outbreak, `node tests/dragon.ts <seed> <minutes> log` a dragon.
- `LOUD=1 node tests/round.ts 1 <seed> classic 140` shows one shift; `tests/e2e/stage.ts` shows every role on screen; `node tests/fuzz.ts <seed> <steps>` looks for crashes.
- `tests/e2e/fight.mjs` runs six simulated phones at once and can fail on a slow machine. Give it one size: `node tests/e2e/fight.mjs 390x844`.
- One shift with 12 moving players and 24 bots used 6.4 s of processor in about 65 s on the build machine: right at the free limit of a tenth. It has not been measured again inside a container held to that limit.

## Balance, measured on 0.24.0
- The same 14 bot-only shifts: 10.2 deaths a shift, from 2 to 19, and 13 of 34 traitors (38%) finished every order. Rot, drifting and burning furniture did not make shifts deadlier. 14 shifts are too few to say they made them safer.
- A test that plays 14 minutes of a shift (`tests/tide.test.ts`, about 29 s alone) can pass its 60 s limit when the shifts run beside it. Run it alone before believing it.

## Balance, measured on 0.22.0
The same 14 shifts on 0.23.0 gave the same deaths and the same 14 of 33: the pipework did not change how a shift goes.
- 14 bot-only shifts (`tests/round.ts`, classic, seeds 1-3, 7-9, 13-20): 11.8 deaths a shift, from 1 to 25. Most of the late ones are carp, snakes and slimes.
- 14 of 33 traitors (42%) finished every order, inside the 30-55% target. Getting away alive still fails most often (15 of 37 did).
- Dragons: taking away the fear of facing one alone made things worse over twelve staged fights (2 killed against 4), so it was dropped.

**Known gaps:** lockers cannot be welded shut by bots, nobody throws acid, and a doctor without a crowbar waits behind a firelock.

## Balance, measured on 0.21.0
- 14 bot-only shifts (`tests/round.ts`, classic, seeds 1-3, 7-9, 13-20): 10.4 deaths a shift, from 2 to 20.
- 9 of 33 traitors (27%) finished every order, still just under the 30-55% target. Getting away alive is what fails most (17 of 38). Five of the 32 in the first run had finished everything else and then died fighting carp or slimes on the way out; people with only the shuttle left now walk away, which moved it from 7 of 32 to 9 of 33 on the same seeds. That is too small a change to be sure of.
- Twelve staged dragons (`tests/dragon.ts`, seeds 1-12, 14 minutes): rift broken in 5, dragon killed in 4, 11.6 dead. Before: 2, 3 and 11.3. A dragon still usually wins.

**Next for balance:** traitors should set off for the shuttle sooner. Guards against a dragon: those who meet it before the rift is announced still die alone. Then the hijack beacon: traitors switch it on with crew still about.

## Balance, measured on 0.20.0
- 28 bot-only shifts (`tests/round.ts`, classic, seeds 1-3, 7-9, 13-20, 31-44): 11.7 deaths a shift, from 1 to 22.
- 19 of 68 traitors (28%) finished every order, just under the 30-55% target. Getting away alive fails most (32 of 73); emptying the accounts is the hardest order (6 of 20).
- A space dragon came in 10 of the 28, on SS14's odds, and those shifts lost 18.6 people against 7.9 in the others.
- Escape pods left with somebody aboard in 21 of the 28.
- The 0.19.0 figures (8.9 deaths, 37%) came from 14 shifts, too few to compare closely. In twelve staged dragon attacks the creatures' footing and the door rescues changed nothing: 7.8 dead against 8.0.


## Known weak spots in the crew
- A wet corridor still catches people running through it for the first time. After one fall they watch the floor and walk the wet bits for 90 seconds.
- A space dragon kills 10.9 of the crew on average in twelve staged attacks (`tests/dragon.ts`), and the crew kill it in five of the twelve. Security tend to reach it one at a time. Hiding for longer made no difference.
- Petty theft, strikes, brawls and quizzes (`sim/mind/tide.ts`) are new and uneven: a quiet shift may have five thefts and no brawl. Most complaints in a calm shift are about food. Only eight kinds of thing are missed when they go.
- Security often cannot find a petty thief. They ask on the radio, and give up for a while if nobody answers.
- The quiz has twelve questions.
- Cook-offs and tastings are the weakest get-togethers: they often end early for want of food.
- Objectives are measured, not tuned: nobody has checked over many shifts which ones are always met or never met.
- Chemists do not make Leporazine (it needs plasma and a heater), so frozen patients thaw slowly and need watching.
- A pack out of the vents still kills seven or eight people in twelve minutes when it is staged (10.4 before the crew armed, sheltered and fought back in 0.13.0).
- Command staff still spend a good part of a quiet shift at their desks. Lending books and counselling failed about half the time because people walked off; people now stop when spoken to by name, and the rate has not been measured again.
- A full plasma canister set alight still kills one to three people.
- They understand set patterns of English. The optional AI layer has been tested only with a fake service, never a real key.
- Bots do not remember anything from one shift to the next.
- Shutters block sight but the crew do not reason about who could have passed.

## Known limits carried over
- Holding has one stage (SS14 has one too); there are no choke holds.
- There is no lobby timer.
- A kept solo shift goes back up to 20 seconds, and is thrown away when the game is updated.
- Some rooms have a single exit (`npm run check-map` lists them).
- Frame rate has only been measured with software rendering on a desktop.
