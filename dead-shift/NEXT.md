# Next

Milestones 1 to 6 are finished in emulated phones. None has been tried on a **physical phone** or a **public host**.

Hosting must stay free: keep the server inside a tenth of a processor and 512 MB (`tests/e2e/load.mjs`).

## Milestone 7, "Polish and balance"
0. **0.12.0 against 0.11.1**, 20 shifts each on seeds 101 to 112 and 201 to 208: 11.7 dead a shift against 8.0, and 18 of 58 traitors finished everything (31%) against 24 of 53 (45%). Over 47 earlier shifts 0.11.0 had 12.7 and 37%, so much of the gap is luck, but nobody has proved it. Look first at dragons, clown spiders and the rat king. Some people cut off by a breach still stand about until the shuttle has gone.
1. **Still too many deaths.** Over 47 traitor shifts with 24 crew (seeds 101 to 124 and 201 to 224), 12.7 died per shift, from 1 to 25, against 11.4 for 0.10.0 on the same seeds. With equal numbers of dragons the difference is +2.3, give or take 2.5: not proven, but it leans the wrong way. Part of it is chance (bombs in 33 shifts instead of 25). Vent animals, carp and dragons are the biggest causes. A few late changes (smaller objectives, keepsakes, brawls that follow the other one) came after this count.
2. **Traitors finish every order in 37% of cases** on those shifts (48 of 129; 31% for 0.10.0), inside the target of 30 to 55%. The first build of 0.11.0 read 24%: department objectives raised the score of urgent work, so security went on questioning suspects while being eaten. Objectives now only decide between ordinary jobs. One set of 24 shifts can read anywhere from 16% to 40%. Some of these seeds were looked at while tuning.
3. **One-sided kinds of shift.** In 70 bot-only shifts nobody beat zombies or an outbreak (7 of 7 lost), operatives won all 6, the growth won 2 of 2 before it was weakened (now about 6 of 8). The cult and hostile cyborgs won none of 4, the lone operative none of 2.
4. **200 shifts of each kind**, as the plan asks. Only 70 in all have been run: 28 kinds, two to six each, no crashes. Use `node tests/modes.ts <threat> <rounds>`.
5. The heretic has never been seen to finish, and the thief seldom does.

## Left out so far
- Exosuits, thermoelectric generator, singularity and Tesla engines. Cyborg cell swapping and brains from people.
- 8 of 159 traitor listings (`unsold` in `content/ours/contraband.json`, `missing` in `content/generated/uplink.json`). Bots buy only about fifteen.
- Bot operatives never call reinforcements, and no bot buys chameleon clothes, projectors, turrets, fultons, crushers or livestock.
- A solo shift is lost when the page reloads.
- Crew monitors have no map, and nobody can change another person's suit sensors.
- Bots do not repair hacked doors, close wire panels, brew the zombie cure or use the morgue. They print things they lack, carry out other departments' requests and rebuild wrecked machines, but never build a new room or machine nobody asked for.
- Some lathe recipes and technologies lead to things this game has no use for (`unused` in `content/ours/gadgets.json`): exosuits, signallers, body bags, stretchers. They are taken off every shelf. To add one, build it and take its name off that list.
- No gravity only slows people down.
- Backgammon and parchís boards are ornaments.
- The rest is in `PARITY.md`, row by row.

## Testing notes
- Run `npm run build` before the browser tests: `npx vite build` alone leaves the multiplayer server as it was.
- `tests/e2e/run.mjs` plays a live shift with two phones and fails about one time in four when several copies run at once (9 of 12 passed on this build and on the one before).
- `node tests/e2e/desks.mjs [folder]` opens every small-machine screen and table game with made-up contents, both ways up. Add a new panel there.
- `node tests/vents.ts <first seed> <how many> [minutes after] [minute it starts] [log]` stages an outbreak, `node tests/dragon.ts <seed> <minutes> log` a dragon.
- `LOUD=1 node tests/round.ts 1 <seed> classic 140` shows one shift; `tests/e2e/stage.ts` shows every role on screen; `node tests/fuzz.ts <seed> <steps>` looks for crashes.
- `tests/e2e/fight.mjs` runs six simulated phones at once and can fail on a slow machine. Give it one size: `node tests/e2e/fight.mjs 390x844`.
- One shift with 12 moving players and 24 bots used 6.4 s of processor in about 65 s on the build machine: right at the free limit of a tenth. It has not been measured again inside a container held to that limit.

## Known weak spots in the crew
- Petty theft, strikes, brawls and quizzes (`sim/mind/tide.ts`) are new and uneven: a quiet shift may have five thefts and no brawl. Most complaints in a calm shift are about food. Only eight kinds of thing are missed when they go.
- Security often cannot find a petty thief. They ask on the radio, and give up for a while if nobody answers.
- The quiz has twelve questions.
- Cook-offs and tastings are the weakest get-togethers: they often end early for want of food.
- Objectives are measured, not tuned: nobody has checked over many shifts which ones are always met or never met.
- Chemists do not make Leporazine (it needs plasma and a heater), so frozen patients thaw slowly and need watching.
- Packs of snakes still kill about four or five people per outbreak.
- Command staff still spend a good part of a quiet shift at their desks. Lending books and counselling failed about half the time because people walked off; people now stop when spoken to by name, and the rate has not been measured again.
- A full plasma canister set alight still kills one to three people.
- They understand set patterns of English. The optional AI layer has been tested only with a fake service, never a real key.
- Bots do not remember anything from one shift to the next.
- Shutters block sight but the crew do not reason about who could have passed.

## Known limits carried over
- Pumps, filters and mixers cannot be operated; pipes cannot be built. No grab stages or disarming.
- There is no lobby timer. A solo shift is lost if the page is reloaded.
- The PDA has no messages.
- Some rooms have a single exit (`npm run check-map` lists them).
- Frame rate has only been measured with software rendering on a desktop.
