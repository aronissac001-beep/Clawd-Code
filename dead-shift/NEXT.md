# Next

Milestones 1 to 4 are finished in emulated phones. None has been tried on a **physical phone** or a **public host**.

Hosting must stay free: keep the server inside a tenth of a processor and 512 MB (`tests/e2e/load.mjs`).

## Milestone 5, "Full departments", in this order
1. Chemistry and drugs: dispenser, mixing, syringes, hyposprays. Medicine is packs and pens until then.
2. Cargo: orders, bounties, the supply shuttle, salvage.
3. Science: research, protolathe, machines and boards. Wire hacking, bolts and welding doors shut.
4. Silicon: a station AI and borgs, then the ion storm event.
5. The rest of the traitor shop as the systems it needs appear (`content/generated/uplink.json`, `missing`).

## Known weak spots in the round
- Outcomes swing widely: in twelve Classic shifts with bots only (seeds 41 to 52), deaths ran from 0 to 6, but in the tuning set two shifts killed 20 or more. Short Shift is harsher because meteor swarms come twice as often.
- Traitor success is near the top of its range (54%). Security is the thing to strengthen, not the traitors to weaken.
- In two of those twelve shifts more than half the crew still missed the shuttle.
- `tests/e2e/run.mjs` fails now and then, at a different step each time: once walking after a reconnect (360x640), once a tapped hand-over not showing on the other phone (844x390). Two other full runs the same day passed. Cause not found; it may be the test or a lost tap.
- Emagged doors stay open to anyone, since there are no wires to mend.
- Clowns are still slipped on a great deal.
- Measure with `LOUD=1 node tests/round.ts 1 <seed> classic 140`; see every role on screen with `tests/e2e/stage.ts`.

## Known weak spots in the crew
- Science, cargo and command staff mostly stand at their posts; their machines do nothing until milestone 5.
- A full plasma canister set alight still kills one to three people, some of them bots who stayed too long.
- They understand set patterns of English. The optional AI layer has been tested only with a fake service, never a real key.
- Bots do not remember anything from one shift to the next.
- Shutters block sight but the crew do not reason about who could have passed.

## Left out of milestone 2
2. Building airlocks and machines from boards; wire hacking with colours that change each round.
3. Heaters, freezers, pumps, filters and mixers that can be operated; building pipes.
4. Grab stages, disarming, wielding.

## Known limits carried over
- There is no lobby timer. A solo shift is lost if the page is reloaded.
- The PDA has no messages.
- Eight rooms have a single exit (`npm run check-map` lists them).
- Frame rate has only been measured with software rendering on a desktop.
