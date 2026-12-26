// v0.9 ATM: atmospherics you can read and fix (step ATM; flag ATMOS2). Owner ATM.
// Logic: js/game/world/atmos2.js (the room air model, the thoughts and the work slowdown, and the read API airAt,
// roomAirInfo, weatherNow), render js/engine/render/atmos2fx.js (room haze, steam, wind motes, Thaw morning fog) and
// js/engine/audio/ambience.js (muffled weather under a ceiling near an opening). Text: js/ui/atmos2text.js (atm2.*).
//
// The room air model (ATMOS2 on), one line per enclosed room, every `every` ticks:
//   smoke' = smoke + made - max(1, round(smoke x clear / 100))   (integers; clamped 0-255)
//   made   each lit (fuel.isBurning) structure with heat in the room: a workshop (forge, kiln, stove, furnace ...)
//          `bench`, a plain fire (a brazier, a campfire: `fires`) `fire`, the smokehouse `bench`; a burning tile
//          `burning`. A chimney in the room takes the smoke up the flue (`flued` % of it is left).
//   clear  `base` % plus `door` % per door, `sky` % per open-sky tile (at most `skyMax`), `vent` % with a vent shaft,
//          `fan` % with a bellows fan, at most `clearMax`. A closed room with one door and a forge sits near
//          bench x 100 / (base + door) = 100: smoky. A chimney brings it to near nothing.
//   damp   a dug room `depth` or more levels under the surface with no fire, no vent and at most one door gains
//          `dampUp` a step up to `dampMax` while someone is in it (still air goes stale: mild); anything else loses
//          `dampDown`.
// Effects: smoke >= smoky gives 'Smoky room' and work at smokyPct %; >= choking gives 'Choking on smoke' (the W6.5
// row) and work at chokingPct %; leaving the choking smoke gives 'Fresh air at last'. damp >= dampAt gives 'Stale,
// damp air' (mood only). Outdoors (room 0) has no room air.

export const ATMOS2 = Object.freeze({
  every: 60,                 // ticks per room air step (6 game minutes)
  src: Object.freeze({ bench: 6, fire: 3, burning: 20 }),
  fires: Object.freeze(['campfire']),            // heat structures with a workbench that smoke like a plain fire
  extra: Object.freeze(['smokehouse']),          // smoke as a bench though they have no heat
  quiet: Object.freeze(['heat_vent', 'boiler', 'sewer', 'standingstone', 'endtable', 'radiator']),   // heat but no smoke of their own
  flued: 10,                 // % of the bench and fire smoke a chimney leaves in the room
  clear: Object.freeze({ base: 2, door: 4, doorMax: 5, sky: 3, skyMax: 60, vent: 25, fan: 15, chimney: 10, clearMax: 90 }),
  smoky: 60, choking: 150,
  smokyPct: 90, chokingPct: 75,
  depth: 2, dampUp: 1, dampDown: 4, dampMax: 100, dampAt: 60,
  // render: room haze from this smoke up; drifting wind motes (count by view, Battery saver halves, Reduce motion none)
  haze: 30, motes: 48,
});

export const DATA = {
  thought: [
    { id: 'smoky_room', label: 'Smoky room', value: -3, durationH: 0, tags: ['air', 'environment'], text: 'Smoke hangs under the ceiling: a chimney, a vent shaft or another door clears it.' },
    { id: 'damp_room', label: 'Stale, damp air', value: -1, durationH: 0, tags: ['air', 'environment'], text: 'A deep dead end with still air: a fire or a vent shaft freshens it.' },
  ],
};
