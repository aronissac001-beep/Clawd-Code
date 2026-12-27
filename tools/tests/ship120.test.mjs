// v0.12.0 ship test: the rules mended with the new look.
//   node --test tools/tests/ship120.test.mjs
// Oracle: (a) a frostbitten limb heals with rest, also in an old save where frost had taken it to nothing, and a limb that was
// cut or crushed away still does not; (b) what works by water stands beside water, a fisher's hut near a shore and a quarry near
// rock: the ghost and the command refuse the rest with the same words, and what already stands in an old hold stays and works.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { checkPlace } from '../../js/game/core/apply.js';
import { all, structDef } from '../../js/game/core/content.js';
import { idx, TER, W, H, PLANE } from '../../js/game/core/grid.js';
import { PART_HP, PART_IDS } from '../../js/game/core/schema.js';
import { grantTech } from '../../js/game/colony/research.js';
import { holdCentre } from '../../js/game/colony/centre.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { setTerrain } from '../../js/game/world/terrain.js';
import { setFluid, FL } from '../../js/game/world/pass.js';
import * as HE from '../../js/game/people/health.js';
import * as PW from '../../js/game/world/power.js';
import { saveBlob, loadBlob, forgetPristine } from '../../js/game/save/colonysave.js';

function hold(seed) {
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed, name: 'Mended Hold', d: 20 });
  s.st.queue.length = 0;
  for (const t of all('tech')) grantTech(s, t.id);
  if (s.L.fog) s.L.fog.fill(255);
  return s;
}
const LARM = PART_IDS.indexOf('larm'), RLEG = PART_IDS.indexOf('rleg'), TORSO = PART_IDS.indexOf('torso');
const wound = (part, kind, dmg = 4) => ({ part, kind, dmg, bleed: 0, tended: 40, infected: 0, age: 0 });
const rest = (c, n) => { for (let k = 0; k < n; k++) HE.healStep(c); };

test('(a) frostbite heals with rest, from nothing to whole, and its wounds go with it', () => {
  const s = hold('MEND-a'), c = s.col[0];
  for (let k = 0; k < 9; k++) HE.damage(s, c, LARM, 'frost', 4);
  assert.equal(c.hp.parts[LARM], 0, 'the frost took all of it'); assert.ok(HE.frozenLimb(c, LARM));
  rest(c, 5); assert.equal(c.hp.parts[LARM], 5, 'it comes back a point at a time'); assert.ok(!HE.frozenLimb(c, LARM));
  rest(c, 40); assert.equal(c.hp.parts[LARM], PART_HP[LARM]); assert.equal(c.hp.wounds.length, 0, JSON.stringify(c.hp.wounds));
});

test('(a) an old hold: one frost wound left on each ruined limb is enough to know it by', async () => {
  const s = hold('MEND-b'), c = s.col[0], d = s.col[1];
  for (const k of [2, 3, 4, 5]) { c.hp.parts[k] = 0; c.hp.wounds.push(wound(k, 'frost')); }
  d.hp.parts[LARM] = 0; d.hp.wounds.push(wound(LARM, 'cut', 8)); d.hp.parts[RLEG] = 0; d.hp.wounds.push(wound(RLEG, 'frost'), wound(RLEG, 'blunt', 9));
  forgetPristine(); const o = await loadBlob(await saveBlob(s)), c1 = o.col[0], d1 = o.col[1];
  rest(c1, 40); rest(d1, 40);
  assert.deepEqual(c1.hp.parts, PART_HP.slice(), 'whole again'); assert.equal(c1.hp.wounds.length, 0);
  assert.equal(d1.hp.parts[LARM], 0, 'an arm cut off does not grow back'); assert.equal(d1.hp.parts[RLEG], 0, 'nor a leg that was crushed as well');
  assert.ok(!HE.frozenLimb(d1, LARM) && !HE.frozenLimb(d1, RLEG)); assert.ok(!HE.frozenLimb(c1, TORSO));
});

test('(b) river machines stand beside water, a fisher near a shore, a quarry near rock; ghost and command agree', () => {
  const s = hold('MEND-c'), [cx, cy, z] = holdCentre(s), x = Math.min(W - 30, Math.max(12, cx)), y = Math.min(H - 30, Math.max(12, cy));
  for (const b of s.bld.slice()) if (b) applyCommand(s, { t: 'deconstruct', ids: [b.id] });
  for (let v = y - 9; v < y + 20; v++) for (let u = x - 9; u < x + 20; u++) { const i = idx(u, v, z); s.L.plant[i] = 0; s.L.zone[i] = 0; if (s.rt.occ[i] < 0) setTerrain(s, i, TER.DIRT); }
  const at = (def, u, v) => { const why = checkPlace(s, def, u, v, 0, z), r = applyCommand(s, { t: 'place', def, x: u, y: v, z, rot: 0 }); assert.equal(r.ok ? null : r.reason, why, def); if (r.ok) applyCommand(s, { t: 'deconstruct', ids: [r.id] }); return why; };
  let free = null; for (let v = y - 5; v < y + 12 && !free; v++) for (let u = x - 5; u < x + 10 && !free; u++) { let ok = true; for (let b = v - 5; ok && b < v + 8; b++) for (let a = u - 5; ok && a < u + 11; a++) ok = s.rt.occ[idx(a, b, z)] < 0; if (ok) free = [u, v]; }
  assert.ok(free, 'an empty dry field'); const [u, v] = free;
  for (const def of ['waterwheel', 'watermill', 'millrace']) assert.match(at(def, u, v) || '', /beside water/, def);
  assert.match(at('fisher', u, v) || '', /shore/); assert.match(at('quarry', u, v) || '', /rock/);
  assert.equal(at('windmill', u, v), null, 'a windmill does not care');
  // a pond touching the corner of the footprint, then a channel somebody dug, then water a step away
  setTerrain(s, idx(u - 1, v - 1, z), TER.SHALLOW); for (const def of ['waterwheel', 'watermill', 'millrace', 'fisher']) assert.equal(at(def, u, v), null, def);
  setTerrain(s, idx(u - 1, v - 1, z), TER.DIRT); assert.match(at('waterwheel', u, v), /beside water/);
  setFluid(s, idx(u, v - 1, z), 4); assert.equal(at('waterwheel', u, v), null, 'a channel with water in it'); setFluid(s, idx(u, v - 1, z), 0);
  setFluid(s, idx(u, v - 1, z), FL.EMBER | 4); assert.match(at('waterwheel', u, v), /beside water/, 'ember is not water'); setFluid(s, idx(u, v - 1, z), 0);
  setTerrain(s, idx(u - 2, v, z), TER.DEEP); assert.match(at('waterwheel', u, v), /beside water/); assert.equal(at('fisher', u, v), null, 'a hut two steps from the shore'); setTerrain(s, idx(u - 2, v, z), TER.DIRT);
  setTerrain(s, idx(u - 3, v, z), TER.ROCK); assert.equal(at('quarry', u, v), null, 'rock within the masons\' reach'); setTerrain(s, idx(u - 3, v, z), TER.DIRT);
  void PLANE;
});

test('(b) a wheel that already stands on dry land in an old hold stays, and turns as it did', async () => {
  const s = hold('MEND-d'), [cx, cy, z] = holdCentre(s); let at = null;
  for (let r = 3; r < 40 && !at; r++) for (let v = cy - r; v <= cy + r && !at; v++) for (let u = cx - r; u <= cx + r && !at; u++) if (/beside water/.test(checkPlace(s, 'waterwheel', u, v, 0, z) || '')) at = [u, v];
  assert.ok(at); const { atLevelOf, addBuilding } = await import('../../js/game/core/apply.js'), b = atLevelOf(z, () => addBuilding(s, 'waterwheel', at[0], at[1], 0)); completeBuilding(s, b);
  const make = PW.sourceMake(s, b); assert.ok(make > 0);
  forgetPristine(); const o = await loadBlob(await saveBlob(s)), q = o.bld[b.id]; assert.ok(q && q.st === 'done' && structDef(q.def).id === 'waterwheel'); assert.equal(PW.sourceMake(o, q), make);
});
