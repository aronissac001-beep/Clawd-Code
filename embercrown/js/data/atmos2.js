// v0.9 ATM: atmospherics you can read and fix (owner ATM). Since v0.10.2 the air itself is the gas model (js/data/flow3.js,
// js/game/world/gas.js). What is left here: the lines the old 0-255 reads are judged by (world/atmos2.js roomAirInfo), the wind
// motes (js/engine/render/atmos2fx.js) and the two thoughts of bad air. Text: js/ui/atmos2text.js (atm2.*).

export const ATMOS2 = Object.freeze({
  every: 60,                 // ticks between looks at the work speed hook (world/atmos2.js)
  smoky: 60, choking: 150, dampAt: 60,
  motes: 48,                 // drifting wind motes (count by view, Battery saver halves, Reduce motion none)
});

export const DATA = {
  thought: [
    { id: 'smoky_room', label: 'Smoky room', value: -3, durationH: 0, tags: ['air', 'environment'], text: 'Smoke hangs under the ceiling: a chimney, a vent shaft or another door clears it.' },
    { id: 'damp_room', label: 'Stale, damp air', value: -1, durationH: 0, tags: ['air', 'environment'], text: 'A deep dead end with still air: a fire or a vent shaft freshens it.' },
  ],
};
