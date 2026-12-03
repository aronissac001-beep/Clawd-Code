// STARVE (EMBERCROWN-CITY.md 12; js/game/people/forage.js): the starter aid of a hold founded from the title. A hold
// without s.colony.aid (old saves, bot and tool holds) never forages or drafts itself; starterAid paints the starter
// field, arms the band and turns the aid on; low stores bring Harvest marks on wild food near the Hearth and a cold Hearth Chop marks on trees; the band
// drafts itself only while the player has nobody drafted. Headless, a few game hours each.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { step } from '../../js/game/core/sim.js';
import { stateHash } from '../../js/game/core/state.js';
import { DESIG } from '../../js/game/core/grid.js';
import { TICKS_PER_HOUR } from '../../js/game/core/time.js';
import { aidOn, starterAid, storeDays, forageSystem, forageMarks, firewoodSystem, bandDefence } from '../../js/game/people/forage.js';

const hold = (seed) => { installSim({ stage: '2', reset: true }); return foundColony({ seed, name: 'Aid Hold' }); };
const marks = (s) => { let n = 0; for (const v of s.L.desig) if (v & DESIG.HARVEST) n++; return n; };
const emptyStores = (s) => { for (const it of s.items) if (it && /meal|hearthroot|berries|ration|grain/.test(it.k)) it.f = 1; };

test('starve: a hold without the aid never forages and keeps its hash', () => {
  const a = hold('AID-1'), b = hold('AID-1');
  assert.equal(aidOn(a), false);
  emptyStores(a); emptyStores(b);
  a.tick = b.tick = 37 + TICKS_PER_HOUR * 3;
  forageSystem(a); bandDefence(a);
  assert.equal(marks(a), marks(b));
  assert.equal(stateHash(a), stateHash(b));
});

test('starve: starterAid paints the starter field, arms the band and turns the aid on, once', () => {
  const s = hold('AID-2');
  const r = starterAid(s, { name: 'Starter field' });
  assert.equal(aidOn(s), true);
  assert.ok(r.field >= 20, `starter field ${r.field} tiles`);
  const z = s.zones.find((x) => x.id === s.colony.aid.field);
  assert.ok(z && z.type === 'grow' && z.name === 'Starter field');
  for (const c of s.col) assert.equal(c.gear.slots.weapon.k, 'spear');
  const n = s.zones.length;
  assert.deepEqual(starterAid(s), { field: 0 });
  assert.equal(s.zones.length, n);
});

test('starve: low stores bring Harvest marks on wild food by the Hearth, capped; full stores none', () => {
  const s = hold('AID-3');
  starterAid(s);
  s.tick = 37;
  forageSystem(s);
  assert.equal(marks(s), 0, 'stores are full at founding');
  emptyStores(s);
  assert.ok(storeDays(s) < 1);
  forageSystem(s);
  const m = marks(s);
  assert.ok(m > 0 && m <= 10, `marks ${m}`);
  assert.equal(forageMarks(s), 0, 'no more than the cap');
});

test('starve: the band never drafts while the player has someone drafted; deterministic', () => {
  const run = () => { const s = hold('AID-4'); starterAid(s); step(s, TICKS_PER_HOUR * 6); return s; };
  const a = run(), b = run();
  assert.equal(stateHash(a), stateHash(b));
  const s = a, c0 = s.col[0];
  c0.drafted = true;
  s.foes.push({ id: 999, kind: 'wolf', x: s.col[1].x, y: s.col[1].y, z: s.col[1].z | 0, st: {} });
  s.tick = 11 + 60 * 1000;
  bandDefence(s);
  assert.deepEqual(s.col.filter((c) => c.drafted).map((c) => c.id), [c0.id]);
  c0.drafted = false;
  bandDefence(s);
  assert.ok(s.col.filter((c) => c.drafted).length >= 2, 'the band stands together');
  s.foes.length = 0;
  s.tick += 60;
  bandDefence(s);
  assert.equal(s.col.filter((c) => c.drafted).length, 0, 'and stands down');
});

test('starve: a cold Hearth with no wood in store brings Chop marks on the trees by it, capped; a fed Hearth none', () => {
  const s = hold('AID-5');
  const chops = () => { let n = 0; for (const v of s.L.desig) if (v & DESIG.CHOP) n++; return n; };
  firewoodSystem(s);
  s.tick = 41;
  firewoodSystem(s);
  assert.equal(chops(), 0, 'no aid, no marks');
  starterAid(s);
  firewoodSystem(s);
  assert.equal(chops(), 0, 'the Hearth starts fed');
  s.colony.hearth.fuel = 0;
  for (const it of s.items) if (it && it.k === 'wood') it.f = 1;
  firewoodSystem(s);
  const n = chops();
  assert.ok(n > 0 && n <= 6, `chop marks ${n}`);
  firewoodSystem(s);
  assert.equal(chops(), n, 'no more than the cap');
  assert.equal(s.colony.aid.chopped, n);
});

test('starve: with no field of the player\'s own the food alert comes at 5 days, says paint a field and arms the Grow tool', async () => {
  const { ALERT_RULES } = await import('../../js/ui/alerts.js');
  const { GUIDE_STEPS } = await import('../../js/ui/guide.js');
  const { TICKS_PER_DAY } = await import('../../js/game/core/time.js');
  const { foodDays } = await import('../../js/data/advice.js');
  const rule = ALERT_RULES.find((r) => r.id === 'food'), grow = GUIDE_STEPS.find((g) => g.id === 'grow');
  const s = hold('AID-6');
  starterAid(s, { name: 'Starter field' });
  s.tick = TICKS_PER_DAY + 1;
  assert.equal(grow.done(s), false, 'the starter field does not count as the player\'s field');
  // trim the stores to about 4 days: under the 5-day line of an aid hold without a field of its own
  let guard = 0;
  while (foodDays(s) >= 4.5 && guard++ < 1000) { const it = s.items.find((x) => x && !x.f && /meal|hearthroot|berries|ration|grain/.test(x.k)); if (!it) break; it.f = 1; }
  const d = foodDays(s);
  assert.ok(d < 5 && d >= 1, `stores trimmed to ${d.toFixed(1)} days`);
  {
    const a = rule.test(s);
    assert.ok(a, `alert at ${d.toFixed(1)} days`);
    assert.match(a.text, /Food runs out (in \d+ days?|today): paint a field/);
    assert.deepEqual(a.target, { tool: { kind: 'zone', op: 'new', type: 'grow' } });
  }
  emptyStores(s);
  const a0 = rule.test(s);
  assert.ok(a0 && /paint a field/.test(a0.text));
});
