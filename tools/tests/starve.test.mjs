// STARVE (EMBERCROWN-CITY.md 12; js/game/people/forage.js): the starter aid of a hold founded from the title. A hold
// without s.colony.aid (old saves, bot and tool holds) never forages or drafts itself; starterAid paints the starter
// field (v0.6.2: no field; provisions instead), arms the band and turns the aid on; low stores bring Harvest marks on wild food near the
// hold centre and low-fuelled fires Chop marks on trees; the band
// drafts itself only while the player has nobody drafted. Headless, a few game hours each.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { step } from '../../js/game/core/sim.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { stateHash } from '../../js/game/core/state.js';
import { DESIG } from '../../js/game/core/grid.js';
import { TICKS_PER_HOUR } from '../../js/game/core/time.js';
import { aidOn, starterAid, storeDays, forageSystem, forageMarks, firewoodSystem, bandDefence } from '../../js/game/people/forage.js';
import { centrePlaza } from '../../js/game/colony/centre.js';
import { def } from '../../js/game/core/content.js';

const hold = (seed) => { installSim({ stage: '2', reset: true }); return foundColony({ seed, name: 'Aid Hold' }); };
const marks = (s) => { let n = 0; for (const v of s.L.desig) if (v & DESIG.HARVEST) n++; return n; };
const emptyStores = (s) => { for (const it of s.items) if (it && /meal|hearthroot|berries|ration|grain|provisions/.test(it.k)) it.f = 1; };

test('starve: a hold without the aid never forages and keeps its hash', () => {
  const a = hold('AID-1'), b = hold('AID-1');
  assert.equal(aidOn(a), false);
  emptyStores(a); emptyStores(b);
  a.tick = b.tick = 37 + TICKS_PER_HOUR * 3;
  forageSystem(a); bandDefence(a);
  assert.equal(marks(a), marks(b));
  assert.equal(stateHash(a), stateHash(b));
});

test('starve: starterAid paints no field (v0.6.2), arms the band, sets down provisions and turns the aid on, once', () => {
  const s = hold('AID-2');
  const r = starterAid(s, { name: 'Starter field' });
  assert.equal(aidOn(s), true);
  assert.equal(r.field, 0, 'no starter field');
  assert.equal(s.zones.filter((x) => x.type === 'grow').length, 0, 'no grow zone');
  assert.ok(s.colony.aid.prov > 0, 'provisions');
  for (const c of s.col) assert.equal(c.gear.slots.weapon.k, 'spear');
  const n = s.zones.length;
  assert.deepEqual(starterAid(s), { field: 0 });
  assert.equal(s.zones.length, n);
});

test('starve: low stores bring Harvest marks on wild food by the hold centre, capped; full stores none', () => {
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

test('starve: low-fuelled fires with no wood in store bring Chop marks on the trees by the centre, capped; no fire, none', () => {
  const s = hold('AID-5');
  const chops = () => { let n = 0; for (const v of s.L.desig) if (v & DESIG.CHOP) n++; return n; };
  firewoodSystem(s);
  s.tick = 41;
  firewoodSystem(s);
  assert.equal(chops(), 0, 'no aid, no marks');
  starterAid(s);
  firewoodSystem(s);
  assert.equal(chops(), 0, 'no fire: nothing to feed');
  const p = centrePlaza(s), g = addBuilding(s, 'hearth', p.x, p.y, 0, null, { st: 'done' });
  g.fuel = 3 * 14400;
  firewoodSystem(s);
  assert.equal(chops(), 0, 'a fed fire with wood in store');
  g.fuel = 600;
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
  // v0.7.1: the provisions come in sacks of 40 person-days (Founding stores): keep one sack, trimmed to 4 days for the band
  const sacks = s.items.filter((x) => x && !x.f && x.k === 'provisions');
  sacks.forEach((x, k) => { if (k) x.f = 1; else x.n = Math.max(1, Math.floor((4 * 33 * s.col.filter((c) => !c.hp.dead).length) / def('item', 'provisions').food.nutr)); });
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
