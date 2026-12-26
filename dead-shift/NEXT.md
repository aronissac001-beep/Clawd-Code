# Next

Milestones 1 and 2 are finished in emulated phones. Neither has been tried on a **physical phone** or a **public host**.

Hosting must stay free: keep the server inside a tenth of a processor and 512 MB (`tests/e2e/load.mjs`). One busy shift fits; two run about a tenth slow, so milestone 3's bots need savings first (`Room.snapshot` and `View.update` cost the most).

## Left out of milestone 2
In rough order of how much a player would miss them:
1. Lag compensation for shots (keep half a second of positions, rewind to the shooter's tick).
2. Building airlocks and machines from boards; wire hacking with colours that change each round.
3. Heaters, freezers, pumps, filters and mixers that can be operated; building pipes.
4. Explosions and grenades.
5. Grab stages, disarming, wielding.

## Milestone 3, "Living crew", in this order
1. Replace `sim/bots.ts` stand-ins: needs, memory, relationships, a plan made from what the bot has seen.
2. Jobs as goals: engineers mend breaches, atmospherics refills rooms, doctors treat, security responds. They must use `act()` like players do.
3. A headless 30-minute shift with no humans, then with things broken on purpose.
4. Keep bot thinking inside the free host's budget; spread it over ticks.

Nobody but a player repairs anything until this is done, so a damaged station stays damaged.

## Known limits carried over
- Rounds have no end or lobby timer. A solo shift is lost if the page is reloaded.
- The PDA has no messages or objectives.
- Eight rooms have a single exit (`npm run check-map` lists them).
- Frame rate has only been measured with software rendering on a desktop.
