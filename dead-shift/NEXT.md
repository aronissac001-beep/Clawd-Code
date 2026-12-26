# Next

Milestone 1 is finished in emulated phones. It has **not** been tried on a physical phone, or on a public host.

Hosting must stay free: keep the server inside a tenth of a processor and 512 MB (`tests/e2e/load.mjs`).

## Milestone 2, "It can kill you", in this order
1. Gas grid in `sim/` with typed arrays and active regions. Benchmark a plasma fire on it before building on it.
2. Power: HV, MV and LV networks, APCs, lights and doors that lose power.
3. Damage types, critical state, death, bloodloss, stamina, body temperature, breathing.
4. Weapons, combat toggle, aim stick, lag compensation. Time-to-kill test within 5% of SS14.
5. Building and taking apart: walls, windows, doors, wires, tools.
6. Radio that depends on working telecoms, then space you can fall into.

## Known limits carried over
- Bots are stand-ins (`sim/bots.ts`), to be replaced in milestone 3.
- Space is a wall. The radio always works. Rounds have no end or lobby timer.
- A solo shift is lost if the page is reloaded.
- The PDA has a crew list, map, notes and guide, but no messages or objectives.
- Eight rooms have a single exit (`npm run check-map` lists them).
- Frame rate has only been measured with software rendering on a desktop.
