// v0.9 FLU (liquid physics polish): the balance of the FLUIDS2 water and magma rules. Read by js/game/world/fluids.js
// (stepCell2) and js/game/world/fluids2.js (evaporation, rain, Drain orders, floods) while flags.js FLUIDS2 is on.
// Integer values only; not a registry kind (DATA_FILES reuse entry).
//   levelReach   wet voxels a levelling search may visit (planar, through the pool); it runs only from a voxel with a
//                neighbour one step lower (on a gradient), so a flat lake never searches
//   pressReach   full voxels a pressure push may pass through
//   magmaStep    depth steps magma gives a lower neighbour per ember step (water gives half the difference)
//   obsidian     the stone made where water meets magma
//   evap         outdoor puddles (open sky, not a source) of depth <= maxDepth lose one step an hour with chance pct
//                in Highsun (season 1) or in a drought or heat wave, never while it rains
//   rain         in rain or a storm, open-sky water of depth 1..maxDepth (below the surface; at it, soak.puddle) gains one step an hour with chance pct
//   soak         at the surface natural ground (soil, sand, marsh, a river's own bed) takes water in and an open stone yard
//                runs dry, outside a river surge: a wet tile loses one step an hour with chance pct in any weather but rain;
//                in rain it holds a puddle of at most `puddle` steps. A flood is gone about a day after the river falls (v0.12.3)
//   drain        a Drain order: every `every` ticks the hold's bucket line bails one step from the deepest voxel of each
//                marked area (not a source, not magma); at most maxAreas marks, each at most maxTiles tiles
//   steamMax     steam puffs kept for the renderer (a ring, runtime only)
//   floodsMax    floods listed by activeFloods
export const FLU2 = Object.freeze({
  levelReach: 128,
  pressReach: 96,
  magmaStep: 1,
  obsidian: 'obsidian',
  evap: Object.freeze({ maxDepth: 2, pct: 35, kinds: Object.freeze(['drought', 'heatwave']) }),
  rain: Object.freeze({ maxDepth: 3, pct: 25, kinds: Object.freeze(['rain', 'storm']) }),
  soak: Object.freeze({ pct: 35, puddle: 2 }),
  drain: Object.freeze({ every: 50, maxAreas: 12, maxTiles: 1024 }),
  steamMax: 32,
  floodsMax: 8,
});
