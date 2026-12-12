// v0.8 BRG: bridges over water (owner BRG; behind BRIDGES2, js/game/core/flags.js; tests and ?bridges2=1 force it with
// js/game/work/bridges.js setBridges2). Logic: js/game/work/bridges.js (the span rule, the record, building from the banks,
// taking a bridge down), js/game/tools/bridgetool.js (the drag preview), js/engine/art/bridges2.js (the decks).
//
// A bridge is a straight run of deck tiles over water (river, lake, the Mere, a cavern pool: any depth) from a walkable bank
// to a walkable bank. Each deck tile is one building of the row below for its material. Deck tiles over shallow water stand
// on a pier; the longest run over deep water between two piers or banks is at most BRIDGE2.span[material].
// Rows here are new content nothing uses until a player drags a bridge with the flag on: the Build menu never lists them
// (js/ui/architect.js hides them; the Bridge card starts the bridge tool instead).

/** Balance (docs: owner request "allow for bridges to be built over water"). */
export const BRIDGE2 = Object.freeze({
  mats: Object.freeze(['wood', 'stone', 'metal']),
  defs: Object.freeze({ wood: 'bridge_wood', stone: 'bridge_stone', metal: 'bridge_metal' }),
  // the longest run of deck over deep water between two supports (a bank or a pier in shallow water)
  span: Object.freeze({ wood: 8, stone: 14, metal: 20 }),
  // the longest bridge, piers or not (tiles of deck)
  maxLen: 40,
  // fluid depth at or below this is shallow enough for a pier (terrain 'shallow' and ice always are)
  pierDepth: 2,
  // taking a bridge down returns this percent of what its finished decks cost
  refundPct: 50,
  // taking it down takes this percent of the build work of its finished decks (at most takeMaxMin game minutes)
  takePct: 50, takeMaxMin: 600,
  // the bridge record's tick (ticks)
  every: 10,
  walk10: 10,
});

export const DATA = {
  structure: [
    { id: 'bridge_wood', name: 'Wooden bridge', cat: 'walls', kind: 'construct', size: [1, 1], cost: { wood: 6 }, work: 40, hp: 300, band: 'camp',
      flags: ['bridge', 'flammable'], art: 'struct.bridge_wood', stage: '2',
      text: 'Planks on timber trestles over water. Spans 8 tiles of deep water between piers or banks. Water still runs underneath.' },
    { id: 'bridge_stone', name: 'Stone bridge', cat: 'walls', kind: 'construct', size: [1, 1], cost: { block: 5 }, work: 60, hp: 900, band: 'camp',
      flags: ['bridge'], art: 'struct.bridge_stone', stage: '2',
      text: 'A paved deck on stone arches. Spans 14 tiles of deep water between piers or banks. Water still runs underneath.' },
    { id: 'bridge_metal', name: 'Iron bridge', cat: 'walls', kind: 'construct', size: [1, 1], cost: { ingot: 3 }, work: 80, hp: 1200, band: 'camp',
      flags: ['bridge'], art: 'struct.bridge_metal', stage: '2',
      text: 'Riveted plates on metal girders. Spans 20 tiles of deep water between piers or banks. Water still runs underneath.' },
  ],
};
