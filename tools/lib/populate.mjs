// C2.10 (EMBERCROWN-CITY.md 3.3 gate rows, 11; owner J): a founded hold grown to `pop` people for the scale bench
// (bench.mjs --scene=pop200) and the 150-person soak (gate.mjs --c2-soak). Deterministic in its arguments: the hold is
// founded from a fixed seed text, the people are generated colonists (s.rng streams) set down on free tiles in rings
// around the Hearth, and meals for `mealDays` days are laid by them. The caller sets s.rules and s.st.v.
// `difficulty`: foundColony's (default steadfast). `root`: the game tree to import from (default this tree; a worktree for a capture).
export async function populatedHold({ w = 128, pop = 200, seed = 'BENCH-POP200', mealDays = 12, difficulty = null, root = null } = {}) {
  const base = root ? new URL(`file://${root.replace(/\/$/, '')}/js/game/`) : new URL('../../js/game/', import.meta.url);
  const [{ foundColony, FORTRESS_ZS }, G, P] = await Promise.all([
    import(new URL('core/setup.js', base)), import(new URL('core/grid.js', base)), import(new URL('people/colonists.js', base))]);
  const s = foundColony({ seed: `${seed}:${w}`, name: 'Bench Hold', w, d: 20, ...(difficulty ? { difficulty } : {}) });
  const zs = FORTRESS_ZS, hb = (s.colony.centre ? { x: s.colony.centre.x - 1, y: s.colony.centre.y - 1, z: s.colony.centre.z } : s.bld[s.colony.hearth.id]), spots = [];
  for (let rr = 2; spots.length < 80 && rr < 18; rr++) for (let dy = -rr; dy <= rr; dy++) for (let dx = -rr; dx <= rr; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== rr) continue;
    const x = hb.x + dx, y = hb.y + dy; if (!G.inB(x, y)) continue;
    const i = G.idx(x, y, zs); if (s.rt.walkCost[i] && s.rt.walkCost[i] < 15 && !s.L.plant[i] && s.rt.occ[i] < 0) spots.push([x, y]);
  }
  if (!spots.length) spots.push([hb.x, hb.y + 3]);
  await addPeople(s, pop, { root, spots });
  await layMeals(s, pop * mealDays, { root, spots });
  return { s, spots, zs };
}
/** Lay `n` meals in stacks of 50 on the given spots (the soak's daily relief keeps a 150-person hold fed). */
export async function layMeals(s, n, { root = null, spots }) {
  const base = root ? new URL(`file://${root.replace(/\/$/, '')}/js/game/`) : new URL('../../js/game/', import.meta.url);
  const [I, { FORTRESS_ZS }] = await Promise.all([import(new URL('work/items.js', base)), import(new URL('core/setup.js', base))]);
  for (let m = 0; m < Math.ceil(n / 50); m++) { const p = spots[m % spots.length]; I.spawn(s, 'meal', null, 1, 50, p[0], p[1], { z: FORTRESS_ZS }); }
}
/** Generated colonists set down on the spots until `pop` are living (the soak's arrivals keep it at 150). Returns how many. */
export async function addPeople(s, pop, { root = null, spots }) {
  const base = root ? new URL(`file://${root.replace(/\/$/, '')}/js/game/`) : new URL('../../js/game/', import.meta.url);
  const [P, { FORTRESS_ZS }] = await Promise.all([import(new URL('people/colonists.js', base)), import(new URL('core/setup.js', base))]);
  let n = s.col.filter((c) => !c.hp.dead).length, k = 0;
  while (n < pop) { const c = P.generateColonist(s); const p = spots[(s.col.length + k++) % spots.length]; P.spawnColonist(s, c, p[0], p[1]); c.z = FORTRESS_ZS; n++; }
  return k;
}
