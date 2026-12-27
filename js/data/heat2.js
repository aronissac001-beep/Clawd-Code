// v0.9 HEAT: heat and temperature you can manage (step HEAT; flag HEAT2). Owner HEAT.
// Logic: js/game/world/temperature.js (the HEAT2 room model, roomTempInfo, the fire modes), js/game/world/fuel.js (a fire
// that is Off or banked burns nothing), js/game/people/needjobs.js (seekWarmth, coldPeople). Text: js/ui/heat2text.js.
//
// The room model (HEAT2 on), one line per room:
//   temp = base + heat - lost
//   base   the room's ground: the outdoor air on the surface, blended toward the rock's own steady warmth below ground
//          (deeper is milder); an ice house holds its room at ICE (deep) or at most `cool` C (any dug room).
//   heat   each burning fire, stove or forge in the room gives heat x gainPct / 100 / max(tiles, 6) C; a heat vent adds
//          vent.pct % of the forge heat of the room behind its wall (at most vent.max), which that room loses.
//   lost   the heat leaks out by `leak` % per opening (doors by kind, windows, each open-sky tile) plus `wallLeak` %
//          scaled by the share of the room's bounding walls that are thin built walls (rock and `lined` walls do not
//          leak); an opening into another room leaks half. Rugs and tapestries (`insul`) cut the total leak by their %,
//          at most insulMax. The openings to the outside also let the outdoor air in: a draft of draftPct of the leak
//          (at most draftMax %) of the gap between the base and the outdoor air.
// Fire modes: 'on' Keep lit (the default), 'cold' Only when cold (burns while its room or spot would be below `comfort`
// without it), 'off' (burns nothing, is not refuelled).

export const HEAT2 = Object.freeze({
  gainPct: 150,             // fires warm a room this much more than the legacy model (it loses heat now)
  comfort: 14,              // C: comfortable at this and above (PEOPLE.warmth.seekTemp)
  cool: 10,                 // C: warmth stops falling at this and above (PEOPLE.warmth.below)
  hot: 36,                  // C: sweltering above this
  leak: Object.freeze({ door: 12, stonedoor: 8, gate: 18, fencegate: 25, padded_door: 4, draft_curtain: 7, window: 6, sky: 3 }),
  doorDefault: 12,          // a door kind not listed above
  wallLeak: 20,             // % lost when every bounding wall is a thin built wall
  lined: Object.freeze(['panel_wall']),   // built walls that hold heat like rock
  insul: Object.freeze({ rug: 5, tapestry: 6 }),
  insulMax: 60,
  leakMax: 90,
  draftPct: 50, draftMax: 50,
  vent: Object.freeze({ def: 'heat_vent', pct: 50, max: 200 }),
  coolDef: 'icehouse',
  modes: Object.freeze(['on', 'cold', 'off']),
});

export const DATA = {
  structure: [
    { id: 'heat_vent', name: 'Heat vent', cat: 'utility', kind: 'construct', size: [1, 1], cost: { 'ingot:iron': 4, block: 2 }, work: 60, hp: 300, band: 'hamlet',
      needs: ['wallAdjacent'], art: 'struct.heat_vent', stage: '2',
      text: 'An iron grate against a wall: half the heat of a forge, furnace or kiln in the room behind that wall comes through into this room. It burns nothing.' },
    { id: 'padded_door', name: 'Padded door', cat: 'walls', kind: 'construct', size: [1, 1], cost: { wood: 20, cloth: 4 }, work: 40, hp: 150, band: 'hamlet',
      flags: ['door', 'flammable'], art: 'struct.padded_door', stage: '2',
      text: 'A door lined with felt: it lets out a third of the heat a plain door does.' },
    { id: 'draft_curtain', name: 'Draft curtain', cat: 'walls', kind: 'construct', size: [1, 1], cost: { hide: 3 }, work: 10, hp: 40, band: 'camp',
      flags: ['door', 'flammable'], art: 'struct.draft_curtain', stage: '2',
      text: 'Hides hung across an open doorway: it closes the room so its fires warm it. People push through it.' },
    { id: 'panel_wall', name: 'Panelled wall', cat: 'walls', kind: 'construct', size: [1, 1], cost: { wood: 12 }, work: 30, hp: 250, band: 'camp',
      beauty: 1, flags: ['wall', 'support', 'flammable'], art: 'struct.panel_wall', stage: '2',
      text: 'A wall lined with boards inside: it holds heat like rock does. A thin built wall lets some heat out.' },
  ],
};
