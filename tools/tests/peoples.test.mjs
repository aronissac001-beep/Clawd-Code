// Workstream F, step W4.2 (EMBERCROWN-WORLD.md 4.2, 12.6): the people mechanics of the ten peoples, one case (or
// more) per row of 4.2 except swimming (W4.3). The whole file runs with the PEOPLES2 gate open through its debug URL
// (?peoples=1, js/data/schema.js gateOpen), set before the modules load, so the registry lists the six new peoples;
// needs.js setPeoples2(false) checks the neutral (legacy) reading of the four old rows.
// Oracle examples (12.6): a Kilnfolk with coal and no meals does not starve for 10 days; a Thornwake with no sky for
// 2 days has the -4 thought; a Murrow in a 3 x 3 room has +3; Greyborn thoughts are halved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { centrePlaza } from '../../js/game/colony/centre.js';

globalThis.location = { search: '?peoples=1' };
const { installSim, foundColony, findSite } = await import('../../js/game/core/setup.js');
const { tick } = await import('../../js/game/core/sim.js');
const { FIX, SKILL_IDS } = await import('../../js/game/core/schema.js');
const { TICKS_PER_HOUR, TICKS_PER_DAY } = await import('../../js/game/core/time.js');
const { stateHash, initRuntime } = await import('../../js/game/core/state.js');
const { addBuilding } = await import('../../js/game/core/apply.js');
const { idx, ROOF, TER, PLANE } = await import('../../js/game/core/grid.js');
const { completeBuilding } = await import('../../js/game/work/construct.js');
const { spawn } = await import('../../js/game/work/items.js');
const { rebuildFromJobs } = await import('../../js/game/work/reserve.js');
const { toilHandler, RUN, NEXT } = await import('../../js/game/work/jobs.js');
const { saveBlobSync, loadBlobSync } = await import('../../js/game/save/colonysave.js');
const { CONTENT } = await import('../../js/data/index.js');
const N = await import('../../js/game/people/needs.js');
const M = await import('../../js/game/people/mood.js');
const J = await import('../../js/game/people/needjobs.js');
const HL = await import('../../js/game/people/health.js');
const P = await import('../../js/game/people/personality.js');
const SO = await import('../../js/game/people/social.js');
const { generateColonist, spawnColonist } = await import('../../js/game/people/colonists.js');

const hearth = (s) => centrePlaza(s);
function colony(seed = 'F-W42') {
  N.setPeoples2(null);
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed, name: 'W42 Hold' });
  // v0.6.2: no Hearth at founding: a lit Great fire on the plaza, as a player's first build (the heat source these oracles use)
  const p = centrePlaza(s), g = addBuilding(s, 'hearth', p.x, p.y, 0, null, { st: 'done' });
  g.fuel = 3 * 14400; s.rt.dirty.light = true; s.rt.dirty.temperature = true;
  return s;
}
/** A colonist of people `anc`, standing at (dx, dy) from the Hearth, doing nothing. */
function person(s, anc, dx = 5, dy = 0) {
  const hb = hearth(s);
  const c = spawnColonist(s, generateColonist(s, { anc }), hb.x + dx, hb.y + dy);
  c.custom = true; c.prio = c.prio.fill(0); c.job = null; c.traits.length = 0;   // no trait in the way
  return c;
}
const has = (c, id) => c.thoughts.some((t) => t[0] === id);
const val = (c, id) => { const t = c.thoughts.find((x) => x[0] === id); return t ? M.thoughtValue(t) / FIX : null; };
const tileOf = (c) => idx(Math.floor(c.x / 32), Math.floor(c.y / 32), c.z | 0);
/** Run only the needs system for `days` (every tick, as the tick slot does). */
function needsFor(s, days) { const t1 = s.tick + days * TICKS_PER_DAY; while (s.tick < t1) { s.tick++; N.needsSystem(s); } }
/** A walled room with an n x n interior at (dx, dy) from the Hearth, walls of `mat`; returns its centre tile. */
function walledRoom(s, n, mat, dx = 6, dy = 6) {
  const hb = hearth(s), z = hb.z | 0, w = n + 2;
  const [x0, y0] = findSite(s, hb.x + dx, hb.y + dy, w, w, 1);
  for (let x = x0; x < x0 + w; x++) for (let y = y0; y < y0 + w; y++) if (x === x0 || y === y0 || x === x0 + w - 1 || y === y0 + w - 1) completeBuilding(s, addBuilding(s, 'wall', x, y, 0, mat));
  for (let k = 0; k < 3; k++) tick(s);
  const cx = x0 + 1 + (n >> 1), cy = y0 + 1 + (n >> 1);
  return { i: idx(cx, cy, z), x: cx, y: cy };
}
const place = (c, r) => { c.x = r.x * 32 + 16; c.y = r.y * 32 + 16; };

test('data in play: new peoples always, the four old rows only with PEOPLES2 (neutral defaults otherwise)', () => {
  const s = colony();
  const t = person(s, 'sylvari'), m = person(s, 'murrow', 6);
  assert.deepEqual(N.ancOf(t, 'needs'), ['sky']);
  assert.equal(t.need.length, 6, 'a Thornwake generated with PEOPLES2 has the sky need');
  assert.equal(t.need[N.xneedIdx(t, 'sky')], 80 * FIX, 'it starts at 80 like the other needs');
  N.setPeoples2(false);
  assert.deepEqual(N.ancOf(t, 'needs'), [], 'PEOPLES2 off: the old row reads the neutral default');
  assert.deepEqual(N.comfortOf(person(s, 'emberkin', 7)), [10, 25]);
  assert.equal(N.ancOf(m, 'carry'), 75, 'a new people is always in play');
  const h = person(s, 'sylvari', 8);
  assert.equal(h.need.length, 5, 'PEOPLES2 off: no extra need is written');
  N.setPeoples2(null);
});

test('metabolism: hunger scales Food; a mineral eater eats coal (one unit for a meal), never meals', () => {
  const s = colony();
  const h = person(s, 'human'), w = person(s, 'wendrel', 6), k = person(s, 'kilnfolk', 7);
  assert.equal(N.fallPerDay(w, 'food'), Math.floor((N.fallPerDay(h, 'food') * 130) / 100), 'Wendrel eat 130 %');
  assert.ok(N.mineralEater(k) && !N.mineralEater(h));
  const hb = hearth(s);
  spawn(s, 'meal', null, 0, 5, hb.x + 7, hb.y + 1);
  spawn(s, 'coal', null, 0, 20, hb.x + 7, hb.y + 3);
  const f = J.foodFor(s, k);
  assert.ok(f && f.k === 'coal', `Kilnfolk look for coal (${f && f.k})`);
  assert.notEqual(J.foodFor(s, h).k, 'coal', 'others never eat coal');
  k.need[0] = 10 * FIX;
  const job = J.eatJob(s, k).job, eat = job.toils.find((x) => x.t === 'eat');
  assert.equal(eat.min, 1); assert.equal(eat.table, 0);
  job.carry = { k: 'coal', n: 2 }; job.work = eat.n;
  assert.equal(toilHandler('eat')(s, k, job, eat), NEXT);
  assert.equal(k.need[0], 50 * FIX, 'two coal = two simple meals (+40)');
  assert.ok(!has(k, 'ate_meal') && !has(k, 'ate_floor'), 'no meal thoughts');
  assert.deepEqual(N.eaters(s), { meals: s.col.length - 1, coal: 1 });
  assert.ok(N.coalDays(s) >= 1);
});

test('v0.10.4: with no coal a Kilnfolk burns plain logs beside full stores of meals, and does not starve for 10 days', () => {
  const s = colony('F-W104-logs');
  s.col.length = 0; s.rt.res = rebuildFromJobs(s);
  for (const it of s.items) if (it && N.MINERAL_FOOD.includes(it.k)) it.f = true;
  const hb = hearth(s), k = spawnColonist(s, generateColonist(s, { anc: 'kilnfolk' }), hb.x + 4, hb.y);
  spawn(s, 'meal', null, 0, 10, hb.x + 5, hb.y + 1);
  for (let n = 0; n < 4; n++) spawn(s, 'wood', 'wood', 0, 50, hb.x + 5 + n, hb.y + 2);
  let min = Infinity, logs = false, meals = 0;
  for (let t = 0; t < 10 * TICKS_PER_DAY && !k.hp.dead; t++) {
    if (s.tick % 600 === 0) s.st.queue.length = 0;
    tick(s);
    if (k.job && k.job.type === 'eat' && k.job.carry && k.job.carry.k !== 'wood') meals++;
    logs = logs || has(k, 'ate_logs'); min = Math.min(min, k.need[0]);
  }
  assert.ok(!k.hp.dead, `alive after 10 days (${k.hp.cause || ''})`);
  assert.ok(min > 0, `Food never reached 0 (lowest ${min / FIX})`); assert.ok(logs, 'and says it was logs');
  assert.equal(meals, 0, 'never a meal');
  spawn(s, 'coal', null, 0, 5, hb.x + 9, hb.y + 4);
  assert.equal(J.foodFor(s, k).k, 'coal', 'coal first, wherever it lies');
});

test('v0.10.4: with nothing left to burn a Kilnfolk forces down cooked meals at half their worth, and lives', () => {
  const s = colony('F-W104-last');
  s.col.length = 0; s.rt.res = rebuildFromJobs(s);
  const hb = hearth(s), k = spawnColonist(s, generateColonist(s, { anc: 'kilnfolk' }), hb.x + 4, hb.y);
  const clear = () => { for (const it of s.items) if (it && (N.MINERAL_FOOD.includes(it.k) || it.k === 'wood')) it.f = true; };
  let min = Infinity, ate = 0;
  for (let t = 0; t < 6 * TICKS_PER_DAY && !k.hp.dead; t++) {
    if (s.tick % 600 === 0) { s.st.queue.length = 0; clear(); }
    if (s.tick % TICKS_PER_DAY === 0 || t === 0) spawn(s, 'meal', null, 0, 10, hb.x + 5, hb.y + 1);
    tick(s);
    min = Math.min(min, k.need[0]); ate = Math.max(ate, has(k, 'ate_logs') ? 1 : 0);
  }
  assert.ok(!k.hp.dead && min > 0, `alive and fed (lowest ${min / FIX})`); assert.ok(ate, 'and grumbles');
  assert.equal(N.fuelNutr('meal'), N.fuelNutr('coal') / 2); assert.ok(N.fuelNutr('wood') > 0);
});

test('v0.10.4: a carer brings a bedridden Kilnfolk logs before a meal', async () => {
  const { FEED_GIVER } = await import('../../js/game/work/givers/care.js');
  const s = colony('F-W104-feed'), k = person(s, 'kilnfolk', 7), h = person(s, 'human'), hb = hearth(s);
  spawn(s, 'meal', null, 0, 10, hb.x + 5, hb.y + 1);
  for (const it of s.items) if (it && (N.MINERAL_FOOD.includes(it.k) || it.k === 'wood')) it.f = true;
  k.hp.down = true; k.need[0] = 5 * FIX;
  const m = { id: k.id, key: 0 }; assert.ok(FEED_GIVER.valid(s, h, m), 'a meal when there is nothing else');
  assert.ok(m.plan.job.toils.length);
  spawn(s, 'wood', 'wood', 0, 40, hb.x + 6, hb.y + 1);
  const t = { id: k.id, key: 0 }; assert.ok(FEED_GIVER.valid(s, h, t));
  const eat = t.plan.job.toils.find((x) => x.t === 'feed');
  h.x = k.x; h.y = k.y; h.job = t.plan.job; h.job.carry = { k: 'wood', m: 'wood', q: 0, n: 10 };
  toilHandler('feed')(s, h, h.job, eat);
  assert.equal(k.need[0], 55 * FIX, 'ten logs at 5'); assert.ok(has(k, 'ate_logs')); h.job = null;
});

test('oracle: a Kilnfolk with coal and no meals does not starve for 10 days', () => {
  const s = colony('F-W42-coal');
  s.col.length = 0; s.rt.res = rebuildFromJobs(s);
  for (const it of s.items) if (it && CONTENT.get('item', it.k) && CONTENT.get('item', it.k).food) it.f = true;   // no food at all
  const hb = hearth(s);
  const k = spawnColonist(s, generateColonist(s, { anc: 'kilnfolk' }), hb.x + 4, hb.y);
  spawn(s, 'coal', null, 0, 50, hb.x + 5, hb.y + 2);
  spawn(s, 'coal', null, 0, 50, hb.x + 6, hb.y + 2);
  let minFood = Infinity, coalAte = 0, other = 0;
  for (let t = 0; t < 10 * TICKS_PER_DAY; t++) {
    if (s.tick % 600 === 0) s.st.queue.length = 0;
    const was = k.job && k.job.type === 'eat' ? k.job.carry : null;
    tick(s);
    if (was && (!k.job || k.job.type !== 'eat')) { if (N.MINERAL_FOOD.includes(was.k)) coalAte += was.n; else other++; }
    if (k.need[0] < minFood) minFood = k.need[0];
    if (k.hp.dead) break;
  }
  assert.ok(!k.hp.dead, `alive after 10 days (${k.hp.cause || ''})`);
  assert.ok(minFood > 0, `Food never reached 0 (lowest ${minFood / FIX})`);
  assert.ok(coalAte >= 10, `ate coal (${coalAte} units)`);
  assert.equal(other, 0, 'never a meal');
  assert.ok(!has(k, 'starving'));
});

test('extra needs: oracle, a Thornwake with no sky for 2 days has the -4 thought; damp and heat sources', () => {
  const s = colony();
  const t = person(s, 'sylvari'), h = person(s, 'human', 6);
  const i = tileOf(t);
  s.L.roof[i] = ROOF.MOUNTAIN;   // under rock
  assert.ok(!N.sourceOf(s, t, 'sky'));
  needsFor(s, 2);
  assert.equal(N.xneedOf(t, 'sky'), 0);
  M.refreshConditions(s, t);
  assert.equal(val(t, 'sky_starved'), -4, 'Starved of sky (-4)');
  assert.ok(!has(t, 'sky_longing'), 'only the lowest threshold shows');
  s.L.roof[i] = ROOF.OPEN;   // under the sky again: 25 an hour
  needsFor(s, 4 / 24);
  assert.equal(N.xneedOf(t, 'sky'), 100 * FIX);
  M.refreshConditions(s, t);
  assert.ok(!has(t, 'sky_starved') && !has(t, 'sky_longing'));
  assert.equal(h.need.length, 5);
  // damp: a pool beside them; heat: within 3 tiles of the lit Hearth
  const tf = person(s, 'tarnfolk', 9), kf = person(s, 'kilnfolk', 2, 1);
  assert.ok(!N.sourceOf(s, tf, 'damp'));
  const j = tileOf(tf) + 1, old = s.L.terrain[j];
  s.L.terrain[j] = TER.SHALLOW;
  assert.ok(N.sourceOf(s, tf, 'damp'), 'beside a pool');
  s.L.terrain[j] = old;
  assert.equal(N.sourceOf(s, kf, 'heat'), !!N.heatNear(s, tileOf(kf), 3));
  assert.ok(N.heatNear(s, tileOf(kf), 3), 'the lit Hearth warms within 3 tiles');
  assert.ok(N.xneedRate(s, tf, 'damp') < 0, 'damp falls away from water');
});

test('heat: any fire that warms a room keeps a Kilnfolk warm, and they walk to it from another level', () => {
  for (const id of ['hearth', 'campfire', 'brazier', 'hearthfire', 'hearthniche', 'stove', 'forge', 'kiln', 'glassworks']) assert.ok(N.hotDef(id), id);
  for (const id of ['wall', 'bed', 'torch', 'soapworks', 'alchemist']) assert.ok(!N.hotDef(id), id);
  const s = foundColony({ seed: 'F-W42', name: 'Deep', d: 20 });
  const p = centrePlaza(s), z = s.col[0].z | 0, g = addBuilding(s, 'brazier', p.x, p.y, 0, null, { st: 'done', z });
  g.fuel = 3 * 14400; s.rt.dirty.light = true;
  // a room on the level below, three tiles off, with a stair up
  const at = (x, y, k) => idx(x, y, k), x = p.x + 4, y = p.y;
  for (let dx = 0; dx < 3; dx++) s.L.terrain[at(x + dx, y, z - 1)] = TER.ROUGH;
  s.L.terrain[at(x, y, z - 1)] = TER.STAIR_U; s.L.terrain[at(x, y, z)] = TER.STAIR_D;
  initRuntime(s);
  const kf = s.col[0]; kf.anc = 'kilnfolk'; kf.need.length = 5; N.ensureXNeeds(kf, 0); kf.x = (x + 2.5) * 32; kf.y = (y + 0.5) * 32; kf.z = z - 1;
  const i = J.heatSpot(s, kf);
  assert.equal((i / PLANE) | 0, z, 'beside the brazier on the level above');
  assert.ok(N.sourceAt(s, i, 'heat'));
});

test('comfort band: Warmth and the heat thoughts follow comfortC (Emberkin [18, 35], Tarnfolk [6, 22])', () => {
  const s = colony();
  const h = person(s, 'human'), e = person(s, 'emberkin', 6), tf = person(s, 'tarnfolk', 7);
  assert.equal(N.warmBelow(h), 10); assert.equal(N.warmBelow(e), 18); assert.equal(N.warmBelow(tf), 6);
  assert.equal(J.seekTempOf(e), 22);
  for (const c of [h, e, tf]) P.heatConditions(s, c, 40, 60);
  assert.ok(has(h, 'sweltering'), 'a Human swelters at 40 C');
  assert.ok(!has(e, 'sweltering') && !has(e, 'sweltering2'), 'an Emberkin does not');
  assert.ok(has(tf, 'sweltering'));
  P.heatConditions(s, tf, 46, 60);
  assert.ok(has(tf, 'sweltering2'), 'Tarnfolk feel heat 3 degrees sooner (46 C is past 42)');
});

test('dormancy: Kilnfolk go dormant beside a fire for 4 hours instead of sleeping 8', () => {
  const s = colony();
  const k = person(s, 'kilnfolk', 6), h = person(s, 'human', 8);
  const job = J.sleepJob(s, k);
  assert.ok(job && job.dorm === 1 && job.type === 'sleep');
  assert.equal(job.toils[0].t, 'goto', 'walks to the fire');
  const hb = hearth(s), gi = job.toils[0].i;
  assert.ok(Math.max(Math.abs((gi % s.w) - (hb.x + 1)), Math.abs(Math.floor(gi / s.w) - (hb.y + 1))) <= 3, 'beside the Hearth');
  const run = (c, jb, toil) => { c.need[1] = 0; jb.work = 0; let n = 0; while (n < 12 * TICKS_PER_HOUR && toilHandler('sleep')(s, c, jb, toil) === RUN) n++; return n; };
  const nk = run(k, job, job.toils[1]);
  const hj = J.sleepJob(s, h, { collapse: true }), ht = hj.toils[0];
  ht.g = 0;   // as in a bed
  const nh = run(h, hj, ht);
  assert.ok(nk <= 4 * TICKS_PER_HOUR && nk > 3 * TICKS_PER_HOUR, `dormant ${nk / TICKS_PER_HOUR} h`);
  assert.ok(Math.abs(nh - 2 * nk) <= 2, `a Human sleeps twice as long (${nh / TICKS_PER_HOUR} h, dormant ${nk / TICKS_PER_HOUR} h)`);
  assert.ok(!has(k, 'slept_ground') && !has(k, 'slept_bed'), 'dormancy is not sleep');
});

test('stone mending: Kilnfolk are tended with Masonry and stone blocks, and never fall ill', () => {
  const s = colony();
  const k = person(s, 'kilnfolk'), h = person(s, 'human', 6), mason = person(s, 'human', 7), doc = person(s, 'human', 8);
  const lv = (c, sk, v) => { c.sk[SKILL_IDS.indexOf(sk)][0] = v; };
  lv(mason, 'masonry', 12); lv(mason, 'medicine', 0); lv(doc, 'medicine', 12); lv(doc, 'masonry', 0);
  assert.equal(HL.healOf(k).skill, 'masonry'); assert.equal(HL.healOf(h).skill, 'medicine');
  assert.deepEqual(HL.healOf(k).items, [{ k: 'block' }]);
  assert.ok(HL.tendQuality(s, mason, k, 'block') > HL.tendQuality(s, doc, k, 'block'), 'the mason mends stone better than the doctor');
  assert.ok(HL.tendQuality(s, mason, k, 'block') > HL.tendQuality(s, mason, k, 'herbs'), 'blocks, not herbs');
  assert.equal(HL.tendQuality(s, doc, h, 'herbs'), HL.tendQuality(s, doc, h, 'herbs'));
  assert.ok(HL.tendQuality(s, doc, h, 'poultice') > HL.tendQuality(s, mason, h, 'poultice'), 'others still need Medicine');
  assert.equal(HL.infect(s, k, 'grey_cough'), false, 'never ill');
  assert.equal(HL.infect(s, h, 'grey_cough'), true);
});

test('sun glare: Lamplost under the open sky by day take -4 and work at 80 %; their lantern spares them the dark', () => {
  const s = colony();
  const l = person(s, 'lamplost'), h = person(s, 'human', 6);
  s.tick = 12 * TICKS_PER_HOUR;   // noon
  assert.equal(N.sourceOf(s, l, 'sky'), true, 'standing under the sky');
  M.peopleHour(s, l); M.peopleHour(s, h);
  assert.equal(val(l, 'sun_glare'), -4);
  assert.ok(!has(h, 'sun_glare'));
  assert.equal(M.ancWorkPct(s, l), 80); assert.equal(M.ancWorkPct(s, h), 100);
  s.tick = 23 * TICKS_PER_HOUR;   // night
  M.peopleHour(s, l);
  assert.ok(!has(l, 'sun_glare'), 'not at night');
  s.rt.light[tileOf(l)] = 0; s.rt.light[tileOf(h)] = 0;
  assert.ok(N.lightRate(s, l) > 0, 'their own lantern: no dread in the dark');
  assert.ok(N.lightRate(s, h) < 0);
  assert.equal(M.ancWorkPct(s, l), 125, 'the lantern cancels the 80 % dark penalty');
});

test('mood scale: oracle, Greyborn thoughts are halved', () => {
  const s = colony();
  const g = person(s, 'greyborn'), h = person(s, 'human', 6);
  for (const c of [g, h]) { c.thoughts.length = 0; P.setPsy(s, c, { f: [0, 0, 0, 0, 0, 0], v: [0, 0, 0, 0] }); }
  const base = M.moodTarget(s, h);
  assert.equal(M.moodTarget(s, g), base);
  for (const c of [g, h]) { M.addThought(s, c, 'raid_repelled'); M.addThought(s, c, 'married'); }
  const dh = M.moodTarget(s, h) - base, dg = M.moodTarget(s, g) - base;
  assert.ok(dh > 0);
  assert.equal(dg, Math.trunc(dh / 2), `x0.5 (${dg / FIX} of ${dh / FIX})`);
});

test('build style and close ceilings: oracle, a Murrow in a 3 x 3 room has +3; Emberkin in a brick room', () => {
  const s = colony();
  const m = person(s, 'murrow'), h = person(s, 'human', 6);
  const r = walledRoom(s, 3, 'granite');
  const info = M.peopleHour && s.rt.room[r.i] ? s.rt.rooms[s.rt.room[r.i]] : null;
  assert.ok(info && info.n === 9, `a 3 x 3 room (${info && info.n} tiles)`);
  place(m, r); place(h, r);
  M.peopleHour(s, m); M.peopleHour(s, h);
  assert.equal(val(m, 'snug_burrow'), 3, 'Snug as a burrow (+3)');
  assert.ok(!has(h, 'snug_burrow'));
  const big = walledRoom(s, 6, 'granite', -14, 8);
  place(m, big); M.peopleHour(s, m);
  assert.ok(!has(m, 'snug_burrow'), 'gone in a 36-tile room');
  const e = person(s, 'emberkin', 7), e2 = person(s, 'emberkin', 8);
  const br = walledRoom(s, 3, 'brick', 8, -12);
  place(e, br); place(e2, big);
  M.peopleHour(s, e); M.peopleHour(s, e2);
  assert.equal(M.wallShare(s, s.rt.room[br.i], ['brick', 'basalt']), 100);
  assert.equal(val(e, 'build_emberkin'), 2, 'Brick by the forge (+2)');
  assert.ok(!has(e2, 'build_emberkin'), 'not in a granite room');
});

test('preferred band: bedded in it +2, far from it -2', () => {
  const s = colony();
  const t = person(s, 'sylvari'), d = person(s, 'deepforge', 6), w = person(s, 'wendrel', 7);
  const hb = hearth(s);
  for (const [c, dx] of [[t, -6], [d, -8], [w, -10]]) {
    const at = findSite(s, hb.x + dx, hb.y + 6, 1, 2, 1);
    const b = addBuilding(s, 'bed', at[0], at[1], 0, 'wood'); completeBuilding(s, b);
    b.owner = c.id; c.bed = b.id;
  }
  for (const c of [t, d]) M.peopleHour(s, c);
  assert.equal(val(t, 'band_home'), 2, 'Thornwake bedded on the surface');
  assert.equal(val(d, 'band_wrong'), -2, 'Deepforge (Middle Stone) bedded on the surface');
  N.setPeoples2(false);
  const t2 = person(s, 'sylvari', 9); t2.bed = t.bed;
  M.peopleHour(s, t2);
  assert.ok(!has(t2, 'band_home'), 'PEOPLES2 off: an old people feels nothing');
  N.setPeoples2(null);
});

test('mixed holds: relations offsets add to chats; clashes of custom at about 5 % a day when an act offends', () => {
  const s = colony();
  const m = person(s, 'murrow'), e = person(s, 'emberkin', 6), d = person(s, 'deepforge', 7);
  assert.equal(SO.relOffset(m, e), -1, 'Murrow are cool to Emberkin');
  assert.equal(SO.relOffset(m, d), 1, 'warm to Deepforge');
  N.setPeoples2(false);
  assert.equal(SO.relOffset(e, d), 0);
  N.setPeoples2(null);
  const tf = person(s, 'tarnfolk', 8), kf = person(s, 'kilnfolk', 9);
  assert.equal(SO.clashAxis(tf, kf), -1, 'no act offends: no clash');
  M.addThought(s, tf, 'offend_water');
  assert.equal(SO.clashAxis(tf, kf), 3, 'still water: Tarnfolk +2, Kilnfolk -2');
  for (const c of s.col) if (c !== tf && c !== kf) c.hp.dead = true;
  let n = 0;
  const days = 2000;
  for (let k = 0; k < days; k++) { s.tick = (k + 1) * TICKS_PER_DAY; n += SO.clashes(s); }
  assert.ok(n > 0.03 * days && n < 0.07 * days, `${n} clashes in ${days} days`);
  assert.ok(has(tf, 'clash_of_custom') && has(kf, 'clash_of_custom'));
  assert.ok(SO.opinion(s, tf.id, kf.id) < 0);
});

test('Greyborn: others are uneasy near them unless Reverence <= -1; values bias the personality', () => {
  const s = colony();
  const g = person(s, 'greyborn'), a = person(s, 'human', 6), b = person(s, 'human', 6, 1);
  P.setPsy(s, a, { f: [0, 0, 0, 0, 0, 0] }); P.setPsy(s, b, { f: [0, 0, 0, 0, 0, -1] });
  M.peopleHour(s, a); M.peopleHour(s, b); M.peopleHour(s, g);
  assert.equal(val(a, 'uneasy_grey'), -2);
  assert.ok(!has(b, 'uneasy_grey'), 'Reverence -1 scorns the old powers');
  assert.ok(!has(g, 'uneasy_grey'));
  // values: Murrow kin +2, valour -1 (bell2 is -2..2, so kin >= 0 and valour <= 1 every time)
  for (let id = 1000; id < 1040; id++) {
    const p = P.genPsy(s, { id, anc: 'murrow', sk: [[0]] });
    assert.ok(p.v[P.VALUES.indexOf('kin')] >= 0 && p.v[P.VALUES.indexOf('valour')] <= 1);
    const pg = P.genPsy(s, { id, anc: 'greyborn', sk: [[0]] });
    assert.ok(pg.f[P.FACETS.indexOf('reverence')] >= -1, 'Greyborn reverence +2');
  }
});

test('a founding band never has a semi-playable people; migrants may', () => {
  const s = colony();
  const semi = new Set(['lamplost', 'kilnfolk', 'greyborn']);
  let found = 0, mig = 0;
  for (let k = 0; k < 120; k++) {
    if (semi.has(generateColonist(s, { found: true }).anc)) found++;
    if (semi.has(generateColonist(s).anc)) mig++;
  }
  assert.equal(found, 0);
  assert.ok(mig > 0, `${mig} semi-playable migrants in 120`);
  const life = (anc) => { let lo = 1e9, hi = 0; for (let k = 0; k < 60; k++) { const a = generateColonist(s, { anc }).age; lo = Math.min(lo, a); hi = Math.max(hi, a); } return [lo, hi]; };
  const [klo, khi] = life('kilnfolk');
  assert.ok(klo >= 40 && khi <= 210 && khi > 70, `Kilnfolk ages ${klo}-${khi} (lifespan 40/200/320)`);
});

test('determinism: a mixed band runs the same twice, and the extra needs survive a save', () => {
  const run = () => {
    const s = colony('F-W42-det');
    for (const [a, dx] of [['murrow', 5], ['tarnfolk', 6], ['kilnfolk', 7], ['wendrel', 8], ['sylvari', 9]]) { const c = person(s, a, dx); c.custom = false; }
    for (let k = 0; k < TICKS_PER_DAY / 2; k++) { if (s.tick % 600 === 0) s.st.queue.length = 0; tick(s); }
    return s;
  };
  const a = run(), b = run();
  assert.equal(stateHash(a), stateHash(b));
  const t = a.col.find((c) => c.anc === 'tarnfolk');
  assert.equal(t.need.length, 6);
  const back = loadBlobSync(saveBlobSync(a)).s || loadBlobSync(saveBlobSync(a));
  const t2 = (back.col || []).find((c) => c.id === t.id);
  assert.ok(t2, 'reloaded');
  assert.deepEqual(t2.need, t.need, 'the damp need is saved with the others');
  assert.equal(stateHash(back), stateHash(a));
});
