// v0.8 LIT: wall-mounted lights (step LIT; flag LIGHTS2). Owner LIT.
// Logic: js/game/tools/wallmount.js (placing them on a wall face), js/game/colony/verbs/lightnet.js (no footprint, the
// build giver, the wall check) and js/game/world/light.js (they light the open side). With LIGHTS2 no light burns fuel,
// so these rows carry none. `mount: 'wall'` (js/data/schema.js, v0.8 LIT section) marks a row that hangs on a wall: it
// takes no floor tile and blocks nothing. Costs follow the floor lights they mirror (torch sconce, lantern post), smaller
// because a bracket on the wall needs no post. Nothing uses these rows until a player hangs one.

export const DATA = {
  structure: [
    { id: 'wall_torch', name: 'Wall torch', cat: 'defence', kind: 'construct', size: [1, 1], cost: { wood: 4 }, work: 10, hp: 40, band: 'camp',
      mount: 'wall', light: { lvl: 2, r: 4 }, flags: ['light'], art: 'lit2.wall_torch', stage: '2',
      text: 'A torch in an iron ring on a wall face: light 2 within 4 tiles on the open side. It needs no fuel and takes no floor.' },
    { id: 'wall_sconce', name: 'Wall sconce', cat: 'defence', kind: 'construct', size: [1, 1], cost: { block: 2, wood: 2 }, work: 20, hp: 80, band: 'camp', tech: 'masonry',
      mount: 'wall', light: { lvl: 2, r: 5 }, flags: ['light'], art: 'lit2.wall_sconce', stage: '2',
      text: 'A carved stone cup for a flame, set into a wall face: light 2 within 5 tiles on the open side. No fuel, no floor.' },
    { id: 'wall_lantern', name: 'Wall lantern', cat: 'defence', kind: 'construct', size: [1, 1], cost: { 'ingot:iron': 2, glass: 2 }, work: 30, hp: 100, band: 'village', tech: 'lanterns',
      mount: 'wall', light: { lvl: 2, r: 6 }, flags: ['light'], art: 'lit2.wall_lantern', stage: '2',
      text: 'A glass lantern on an iron arm: light 2 within 6 tiles on the open side. No fuel, no floor.' },
    { id: 'crystal_sconce', name: 'Crystal sconce', cat: 'defence', kind: 'construct', size: [1, 1], cost: { gem: 1, block: 1 }, work: 30, hp: 120, band: 'village',
      mount: 'wall', light: { lvl: 2, r: 6 }, flags: ['light'], art: 'lit2.crystal_sconce', stage: '2',
      text: 'A rough gem set in a stone cup that glows a cold blue: light 2 within 6 tiles on the open side. Made for caverns: no flame, no fuel, no floor.' },
  ],
};
