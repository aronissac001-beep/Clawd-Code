// The gaps filled in v0.12.3: what the game's own words promised and nothing did (calming tea, burial urns, cutting stone where it
// lies, matched sets, feast days, orchards, spider silk), the feelings nobody could ever have, and Guide pages without a word.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { newColonist, WORK_IDS, SKILL_IDS, FIX } from '../../js/game/core/schema.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, hourOf, dayOf } from '../../js/game/core/time.js';
import { idx, ctrW, TER, W } from '../../js/game/core/grid.js';
import { attachPristine, buildPristine } from '../../js/game/save/pristine.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { WORLD_KIND } from '../../js/game/save/codec.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { syncFurnitureBills, batchSystem } from '../../js/game/work/bills.js';
import { putAt, destroy } from '../../js/game/work/items.js';
import { grantTech } from '../../js/game/colony/research.js';
import { roomInfoAt } from '../../js/game/world/rooms.js';
import { ensureWorld } from '../../js/game/world/worldrec.js';
import { benchHasRule } from '../../js/game/work/addons.js';
import { health, breaks, mood, death, surround } from '../../js/game/people/index.js';
import { CONTENT as C } from '../../js/data/index.js';
import { DATA as THOUGHTS } from '../../js/data/thoughts.js';

const Z = 1, w = 40, v = (x, y, z = Z) => idx(x, y, z);
/** A flat meadow with `people` standing about, who do only the work named. */
function scene(seed, { people = 1, work = ['craft'] } = {}) {
  installSim({ stage: '2', reset: true, checks: false });
  const s = createColony(seed, { w, d: 6, zS: 1, terrain: TER.AIR });
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { s.L.terrain[v(x, y, 0)] = TER.ROCK; s.L.terrain[v(x, y)] = TER.GRASS; }
  s.L.mat.fill(3); s.L.fog.fill(255);
  attachPristine(s, buildPristine(s, { worldKind: WORLD_KIND.NATIVE }));
  initRuntime(s); s.tick = 8 * TICKS_PER_HOUR;   // in the morning: at midnight everybody sleeps
  for (let k = 0; k < people; k++) {
    const id = s.next.col++, c = newColonist(id, { name: 'Hand ' + k, x: ctrW(12 + k), y: ctrW(12), z: Z });
    c.prio.fill(0); for (const j of work) c.prio[WORK_IDS.indexOf(j)] = 3;
    s.col.push(c);
  }
  return s;
}
const build = (s, id, x, y, mat = null) => { const b = addBuilding(s, id, x, y, 0, mat, { z: Z, st: 'done' }); completeBuilding(s, b); return b; };
/** The bench's only order. */
const order = (s, b, recipe, cfg) => { b.bills = []; assert.equal(applyCommand(s, { t: 'bill', op: 'add', bId: b.id, bill: { recipe, ...cfg } }).ok, true, recipe); };
const skill = (c, id, n) => { c.sk[SKILL_IDS.indexOf(id)][0] = n; };
const fed = (s) => { for (const c of s.col) c.need.fill(90 * FIX); };
const run = (s, n, until = null) => { for (let k = 0; k < n; k++) { if (s.tick % 300 === 0) { fed(s); if (s.st) s.st.queue.length = 0; } tick(s); if (until && until()) return true; } return !until; };
/** All there is of a kind, wherever it lies (nothing here is in a stockpile). */
const totals = (s, k) => s.items.reduce((n, it) => n + (it && it.k === k ? it.n : 0), 0);
const put = (s, k, n, x, y, m = null, q = 0) => putAt(s, { k, n, m, q }, v(x, y));

// ---- 1. what the add-ons promised --------------------------------------------------------------------------------
test('calming tea ends a minor break, and only a minor one', () => {
  const s = scene('GAP-tea', { people: 2, work: ['care'] }), [healer, sad] = s.col;
  put(s, 'calmingtea', 2, 14, 14);
  assert.ok(breaks.startBreakOf(s, sad, 'sulk', 'minor'));
  sad.breakState.until = s.tick + 5 * TICKS_PER_DAY;
  assert.ok(run(s, 6000, () => !sad.breakState), 'the tea ended it');
  assert.equal(totals(s, 'calmingtea'), 1, 'one cup was drunk');
  assert.ok(mood.hasThought(sad, 'calming_tea'));
  assert.ok(!mood.hasThought(sad, 'talked_down') && !healer.breakState);
  sad.breakState = { id: C.all('break').find((b) => b.sev === 'major' && !b.trait).id, sev: 'major', until: s.tick + 5 * TICKS_PER_DAY };
  run(s, 4000);
  assert.equal(totals(s, 'calmingtea'), 1, 'a cup is not enough for worse');
});

test('a burial urn stands in a tomb and takes one of the dead', () => {
  const d = C.get('structure', 'burialurn');
  assert.ok(d && d.kind === 'furniture' && d.flags.includes('grave'), 'it can be placed');
  assert.ok(C.get('room', 'tomb').match.any.includes('burialurn'));
  const s = scene('GAP-urn', { people: 3, work: ['haul'] }), dead = s.col[2];
  const b = build(s, 'burialurn', 20, 12);
  health.kill(s, dead, 'wounds');
  assert.ok(run(s, TICKS_PER_DAY, () => death.graveNames(s, b.id).length > 0), 'buried');
  assert.equal(death.graveNames(s, b.id).length, 1);
});

test('beside a cutting yard the mason cuts stone where it lies', () => {
  const cut = (yard) => {
    const s = scene('GAP-yard'); skill(s.col[0], 'masonry', 6);
    const b = build(s, 'mason', 10, 10); if (yard) build(s, 'cutting_yard', 12, 10);
    order(s, b, 'cut_blocks', { mode: 'count', n: 1 });
    put(s, 'stone', 1, 14, 13, 'granite');
    assert.ok(run(s, 8000, () => totals(s, 'block') > 0), 'cut');
    const it = s.items.find((x) => x && x.k === 'block');
    return Math.max(Math.abs(it.x - 14), Math.abs(it.y - 13));
  };
  assert.ok(cut(true) <= 1, 'the blocks lie where the stone lay');
  assert.ok(cut(false) > 1, 'without the yard the stone goes to the bench');
});

test('a Master carpenter makes a room\'s furniture as one set, every piece as good as the best', () => {
  const sum = (r) => r.in.reduce((a, x) => a + x.n, 0);
  const bed = C.get('recipe', 'make_bedroom_set'), din = C.get('recipe', 'make_dining_set');
  assert.ok(bed && din);
  for (const r of [bed, din]) assert.equal(r.addon, 'matched_sets');
  assert.deepEqual(bed.out.map((o) => [o.k, o.n]), [['bed', 1], ['endtable', 1], ['wardrobe', 1]]);
  assert.deepEqual(din.out.map((o) => [o.k, o.n]), [['table', 1], ['chair', 4]]);
  assert.ok(sum(bed) < 35 + 20 + 40 && sum(din) < 30 + 4 * 15, 'and it saves wood');
  const s = scene('GAP-set'); skill(s.col[0], 'woodcraft', 15); grantTech(s, 'carpentry');
  const b = build(s, 'carpenter', 10, 10);
  order(s, b, 'make_dining_set', { mode: 'count', n: 1 });
  put(s, 'wood', 75, 13, 13, 'oak');
  assert.ok(run(s, 20000, () => totals(s, 'chair') === 4), 'made');
  assert.equal(new Set(s.items.filter((x) => x && (x.k === 'chair' || x.k === 'table')).map((x) => x.q)).size, 1, 'one quality');
  // a plan for one bed still asks for one bed
  const t = scene('GAP-set2'); skill(t.col[0], 'woodcraft', 15); grantTech(t, 'carpentry');
  const cb = build(t, 'carpenter', 10, 10); cb.bills = [];
  addBuilding(t, 'bed', 20, 20, 0, 'wood', { z: Z }); syncFurnitureBills(t);
  assert.deepEqual(cb.bills.map((x) => x.recipe), ['make_bed']);
});

test('an infirmary tends better on every level, and better still with soap in it', () => {
  const s = scene('GAP-ward', { people: 2, work: [] }), [inn, out] = s.col;
  for (let y = 25; y <= 31; y++) for (let x = 25; x <= 31; x++) if (x === 25 || x === 31 || y === 25 || y === 31) build(s, x === 28 && y === 25 ? 'door' : 'wall', x, y, 'granite'); else s.L.roof[v(x, y)] = 1;
  build(s, 'infirmary', 27, 27, 'wood'); initRuntime(s);
  inn.x = ctrW(29); inn.y = ctrW(29); tick(s);
  assert.equal(roomInfoAt(s, v(29, 29)).role, 'infirmary');
  const q = (c) => health.tendQuality(s, null, c, 'bandage'), plain = q(inn);
  assert.ok(plain > q(out), `inside ${plain}, outside ${q(out)}`);
  put(s, 'soap', 1, 30, 30);
  assert.equal(q(inn), plain + 10, 'washed hands');
  assert.ok(q(out) < plain, 'soap in the ward does nothing for a field');
});

test('a quench trough makes better weapons, a cask cellar more drink', () => {
  const ready = (s, b, col, mats) => { b.bills[0].batch = { until: s.tick, mats, maker: col ? col.id : -1 }; };   // work that is due
  const forge = (trough) => {
    const s = scene('GAP-temper', { work: [] }); skill(s.col[0], 'smithing', 8);
    const b = build(s, 'forge', 10, 10); if (trough) build(s, 'quench_trough', 12, 10);
    assert.equal(benchHasRule(s, b, 'temper'), trough);
    order(s, b, 'forge_sword', { mode: 'forever' }); tick(s);
    let sum = 0;
    for (let k = 0; k < 400; k++) {
      ready(s, b, s.col[0], ['iron']); s.tick += 60 - (s.tick % 60); batchSystem(s);
      const it = s.items.find((x) => x && x.k === 'sword'); sum += it.q; destroy(s, it.id);
    }
    return sum / 400;
  };
  const plain = forge(false), hard = forge(true);
  assert.ok(hard > plain + 0.15, `400 swords each: quality ${plain} without the trough, ${hard} with it`);
  const cask = (cellar) => {
    const s = scene('GAP-cellar', { work: [] }), b = build(s, 'cask', 10, 10); if (cellar) build(s, 'cask_cellar', 11, 10);
    order(s, b, 'ferment_ale', { mode: 'count', n: 1 }); ready(s, b, null, []);
    assert.ok(run(s, 200, () => totals(s, 'ale') > 0));
    return totals(s, 'ale');
  };
  assert.equal(cask(false), 6); assert.equal(cask(true), 8);
});

// ---- 2. the feast day ----------------------------------------------------------------------------------------------
test('a feast day: called in a dining hall with a Master cook, eaten by all the next evening, once a season', async () => {
  const F = await import('../../js/game/colony/feastday.js');
  const s = scene('GAP-feast', { people: 4, work: [] });
  for (let y = 18; y <= 24; y++) for (let x = 18; x <= 24; x++) if (x === 18 || x === 24 || y === 18 || y === 24) { if (x === 21 && y === 18) build(s, 'door', x, y, 'wood'); else build(s, 'wall', x, y, 'granite'); } else s.L.roof[v(x, y)] = 1;
  build(s, 'table', 20, 20, 'wood'); build(s, 'chair', 20, 21, 'wood'); build(s, 'stove', 26, 12);
  initRuntime(s); tick(s);
  const hall = () => s.rt.room[v(21, 22)];
  assert.equal(F.feastWhy(s, hall()), 'cook', 'nobody is a Master cook yet');
  skill(s.col[0], 'cooking', 15); tick(s);
  assert.equal(F.feastWhy(s, hall()), 'food');
  put(s, 'meal', 8, 22, 22); tick(s);
  assert.equal(F.feastWhy(s, hall()), null);
  assert.equal(applyCommand(s, { t: 'feast', roomId: hall() }).ok, true);
  assert.equal(F.feastWhy(s, hall()), 'called');
  const back = loadBlobSync(saveBlobSync(s)); assert.equal(stateHash(back), stateHash(s), 'it is saved');
  const day = dayOf(s.tick) + 1;
  for (const c of s.col) c.need.fill(80 * FIX);
  while (dayOf(s.tick) < day || hourOf(s.tick) < F.FEAST_HOUR + 1) { if (s.st) s.st.queue.length = 0; for (const c of s.col) c.need[0] = Math.max(c.need[0], 60 * FIX); tick(s); }
  for (const c of s.col) assert.ok(mood.hasThought(c, 'feast'), c.name);
  assert.ok(totals(s, 'meal') <= 4, 'they ate');
  assert.equal(F.feastWhy(s, hall()), 'season');
});

// ---- 3. goods with no source or no use ---------------------------------------------------------------------------------
test('apples grow on a tree, silk comes from tame spiders, and nothing is made that nobody can use', () => {
  const a = C.all('plant').filter((p) => p.yield && p.yield.apple);
  assert.equal(a.length, 1); assert.ok(a[0].sow && a[0].perennial, 'an orchard is planted once');
  const spin = C.all('animal').filter((x) => (x.products || []).some((p) => p.k === 'silk'));
  assert.deepEqual(spin.map((x) => x.id), ['spider', 'great_spider']);
  const used = new Set(['coins']), cats = new Set();
  const add = (x) => { if (x.k) used.add(x.k); if (x.cat) cats.add(x.cat); for (const o of x.or || []) add(o); };
  for (const r of C.all('recipe')) (r.in || []).forEach(add);
  for (const d of C.all('structure')) { for (const k of Object.keys(d.cost || {})) used.add(k.split(':')[0]); (d.costByMat || []).forEach(add); for (const l of d.levels || []) for (const k of Object.keys(l.cost || {})) used.add(k.split(':')[0]); }
  for (const k of ['rushlight', 'keystone']) assert.ok(!C.get('item', k), k + ' had no use and is gone');
});

test('an old hold\'s rushlights and keystones become candles and bricks', async () => {
  const { convertOf } = await import('../../js/game/core/migrate-items.js');
  assert.deepEqual(convertOf('rushlight', 8), { k: 'candle', n: 8 });
  assert.deepEqual(convertOf('keystone', 16), { k: 'brick', n: 16 });
});

// ---- 4. the feelings --------------------------------------------------------------------------------------------------
test('every thought in the list is one somebody can have', async () => {
  const { readdirSync, readFileSync, statSync } = await import('node:fs');
  const files = []; const walk = (d) => { for (const f of readdirSync(d)) { const p = d + '/' + f; if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js') && !p.endsWith('data/thoughts.js') && !p.endsWith('data/personality.js')) files.push(p); } };
  walk(new URL('../../js', import.meta.url).pathname);
  const src = files.map((f) => readFileSync(f, 'utf8')).join('\n');
  const never = THOUGHTS.thought.map((t) => t.id).filter((id) => !new RegExp(`['"\`]${id}['"\`]`).test(src));
  assert.deepEqual(never.filter((id) => !/^(rem_|v_)/.test(id) && !BUILT.some((p) => id.startsWith(p))), []);
});
// thoughts whose ids are put together in code from a stem
const BUILT = ['bedroom_t', 'dining_t', 'offend_'];

test('losing a limb is felt, and a cruel spree is regretted', () => {
  const s = scene('GAP-limb', { people: 2, work: [] }), [a, b] = s.col;
  health.damage(s, a, 'larm', 'cut', 5); assert.ok(!mood.hasThought(a, 'lost_limb'));
  health.damage(s, a, 'larm', 'cut', 500); assert.ok(mood.hasThought(a, 'lost_limb'));
  assert.ok(breaks.startBreakOf(s, b, 'insult_spree', 'minor')); breaks.endBreak(s, b);
  assert.ok(mood.hasThought(b, 'insult_spree_done') && mood.hasThought(b, 'catharsis'));
});

test('everyday feelings: mud, the first snow, a jewel, a fine table', () => {
  const s = scene('GAP-feel', { people: 2, work: [] }), [a, b] = s.col, has = (c, id) => mood.hasThought(c, id);
  const feel = (c) => surround.surroundings(s, c), sky = (o) => { ensureWorld(s).weather = { v: 2, kind: 'clear', since: s.tick, until: s.tick + 9e6, front: null, wind: [0, 0], cloud: 0, fog: 0, wet: 0, snow: 0, hourAt: s.tick, ...o }; };
  sky({ wet: 200 }); feel(a); assert.ok(has(a, 'mud_trudge'));
  s.L.floor[v(12, 12)] = 1; feel(a); assert.ok(!has(a, 'mud_trudge'), 'a floor is firm');
  sky({ kind: 'snow' }); feel(a); assert.ok(!has(a, 'first_snow'), 'not in spring');
  s.tick = 31 * TICKS_PER_DAY; sky({ kind: 'snow' }); feel(a); assert.ok(has(a, 'first_snow'));
  s.tick = 38 * TICKS_PER_DAY; sky({ kind: 'snow' }); feel(b); assert.ok(!has(b, 'first_snow'), 'by then nobody looks up');
  a.gear.slots.trinket = { k: 'ring', m: 'gold', q: 2, n: 1 }; feel(a); feel(b);
  assert.ok(has(a, 'wears_jewel') && !has(b, 'wears_jewel'));
  // a table of Fine make in a dining hall
  const t = build(s, 'table', 20, 12, 'wood');
  surround.roomThoughtsAfterMeal(s, a, v(20, 13)); assert.ok(!has(a, 'fine_table'));
  t.q = 3; surround.roomThoughtsAfterMeal(s, a, v(20, 13)); assert.ok(has(a, 'fine_table'));
});

// ---- 5. words ---------------------------------------------------------------------------------------------------------
test('no Guide page, room or law of nature is left without a description', () => {
  const blank = [];
  for (const k of ['animal', 'plant', 'item', 'room', 'structure']) for (const d of C.all(k)) if (!d.text || d.text.length < 12) blank.push(`${k}.${d.id}`);
  assert.deepEqual(blank, []);
  for (const a of C.all('addon').filter((x) => x.form === 'structure')) assert.ok(!/^An add-on: build it on a tile/.test(C.get('structure', a.id).text), `${a.id} says what it does`);
});
