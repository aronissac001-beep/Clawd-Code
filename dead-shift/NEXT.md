# Next

Milestones 1 to 3 are finished in emulated phones. None has been tried on a **physical phone** or a **public host**.

Hosting must stay free: keep the server inside a tenth of a processor and 512 MB (`tests/e2e/load.mjs`).

## Milestone 4, "First real round", in this order
1. Traitors and objectives, chosen at the start, known only to their own client and mind.
2. Evidence that lasts: prints, fibres, blood, camera and door logs. Bots may cite it only once they have seen it.
3. Security: ask, search, detain, charge, release or jail. Suspicion, rumours and grudges already exist in `sim/mind/memory.ts`.
4. Player influence on bots: bribe, charm, threaten, blackmail, lie. Debt, fear and trust are stored and already change choices.
5. Round end, evacuation shuttle, results screen.

## Known weak spots in the crew
- Science, cargo and command staff mostly stand at their posts; their machines do nothing until milestone 5.
- A full plasma canister set alight still kills one to three people, some of them bots who stayed too long.
- They understand set patterns of English. The optional AI layer has been tested only with a fake service, never a real key.
- Bots do not remember anything from one shift to the next.
- Shutters block sight but the crew do not reason about who could have passed.

## Left out of milestone 2
1. Lag compensation for shots (keep half a second of positions, rewind to the shooter's tick).
2. Building airlocks and machines from boards; wire hacking with colours that change each round.
3. Heaters, freezers, pumps, filters and mixers that can be operated; building pipes.
4. Explosions and grenades.
5. Grab stages, disarming, wielding.

## Known limits carried over
- Rounds have no end or lobby timer. A solo shift is lost if the page is reloaded.
- The PDA has no messages or objectives.
- Eight rooms have a single exit (`npm run check-map` lists them).
- Frame rate has only been measured with software rendering on a desktop.
