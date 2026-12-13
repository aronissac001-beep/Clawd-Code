// v0.8 FSH: fishing and the early-food advisor (js/game/work/fishing.js, js/game/colony/advisor.js, js/data/fish.js).
// FISH2 is forced on per test with setFish2 (off in flags.js until the ship step). The scene: a founded Stage 2 hold
// (D = 1) with a small pond dug into open ground beside the first colonist, who has Cook work and Cooking 6.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { stateHash } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { WORK_IDS, SKILL_IDS } from '../../js/game/core/schema.js';
import { W, H, TER, ctrW, TER_PASSABLE } from '../../js/game/core/grid.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_SEASON } from '../../js/game/core/time.js';
import { setTerrain } from '../../js/game/world/terrain.js';
import { tryGiver } from '../../js/game/work/think.js';
import { stepJob } from '../../js/game/work/toils.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { spawnAt } from '../../js/game/work/items.js';
import { def, all } from '../../js/game/core/content.js';
import { foodDays } from '../../js/data/advice.js';
import * as F from '../../js/game/work/fishing.js';
import * as A from '../../js/game/colony/advisor.js';
import { FISH2, WATERS, SPECIES } from '../../js/data/fish.js';

const on = (fn) => { F.setFish2(true); try { return fn(); } finally { F.setFish2(null); } };
const WI = (w) => WORK_IDS.indexOf(w);
const SI = (k) => SKILL_IDS.indexOf(k);
const WK = (k) => WATERS.indexOf(k);

/** Open dry ground n x n (no water, all passable, unbuilt), top-left, or null. */
function dryBlock(s, n) {
  for (let y = 10; y < H - n - 10; y += 2) for (let x = 10; x < W - n - 10; x += 2) {
    let ok = true;
    for (let dy = 0; dy < n && ok; dy++) for (let dx = 0; dx < n; dx++) {
      const i = (y + dy) * W + x + dx, t = s.L.terrain[i];
      if (!TER_PASSABLE[t] || t === TER.SHALLOW || t === TER.MARSH || s.rt.occ[i] >= 0) { ok = false; break; }
    }
    if (ok) return { x, y };
  }
  return null;
}
/** The hold with a 3 x 3 pond (deep centre) inside a 9 x 9 dry block; the first colonist on its bank. */
function scene(seed = 'FSH-1') {
  installSim({ stage: '2', reset: true });
  const s = foundColony({ seed, name: 'Reedholt' });
  s.st.queue.length = 0;
  tick(s);
  const b = dryBlock(s, 9);
  assert.ok(b, 'open ground for a pond');
  const px = b.x + 3, py = b.y + 3;
  for (let y = py; y < py + 3; y++) for (let x = px; x < px + 3; x++) setTerrain(s, y * W + x, x === px + 1 && y === py + 1 ? TER.DEEP : TER.SHALLOW);
  const col = s.col[0];
  col.x = ctrW(px - 1); col.y = ctrW(py + 1); col.path = null;
  tick(s);
  for (const c of s.col) { c.job = null; c.path = null; }
  col.x = ctrW(px - 1); col.y = ctrW(py + 1);
  col.prio.fill(0); col.prio[WI('cook')] = 1;
  col.sk[SI('cooking')][0] = 6;
  return { s, col, pond: { x0: px, y0: py, x1: px + 2, y1: py + 2 }, deep: (py + 1) * W + px + 1 };
}
function runJob(s, col, max = 40000) {
  for (let k = 0; k < max && col.job; k++) {
    const toil = col.job.toils[col.job.i];
    if (toil && toil.t === 'goto') { col.x = ctrW(toil.i % W); col.y = ctrW((toil.i / W) | 0); col.path = null; col.job.i++; col.job.work = 0; continue; }
    stepJob(s, col);
    s.tick++;
  }
}
const catchOnGround = (s) => s.items.filter((it) => it && def('item', it.k) && def('item', it.k).cat === 'catch').reduce((n, it) => n + it.n, 0);

test('FSH off: the command refuses, the giver has no target and nothing is recorded', () => {
  F.setFish2(false);
  try {
    const { s, col, pond } = scene('FSH-off');
    const h0 = stateHash(s);
    const r = applyCommand(s, { t: 'fish2', rect: pond, add: true });
    assert.equal(r.ok, false);
    assert.equal(F.FISH2_GIVER.board(s), false);
    assert.deepEqual(F.FISH2_GIVER.candidates(s, col), []);
    assert.equal(s.colony.fish2, undefined);
    for (let k = 0; k < 2 * TICKS_PER_HOUR; k++) A.adviceTick(s);
    assert.equal(s.colony.fadv, undefined, 'no advice while off');
    assert.equal(stateHash(s), h0);
    // v0.9.0 (W7-SHIP): the Fishery row and its recipes are stage '2' now that FISH2 is on (stage '4' hid them before)
    assert.equal(def('structure', 'fishery').stage, '2');
    assert.ok(all('recipe').filter((x) => x.bench.includes('fishery')).every((x) => x.stage === '2'));
  } finally { F.setFish2(null); }
});

test('FSH spots: only water with an edge is marked; the body is measured once as a pond with a small cap', () => on(() => {
  const { s, pond, deep } = scene();
  const r = applyCommand(s, { t: 'fish2', rect: { x0: pond.x0 - 2, y0: pond.y0 - 2, x1: pond.x1 + 2, y1: pond.y1 + 2 }, add: true });
  assert.ok(r.ok, r.reason);
  assert.equal(r.n, 9, 'the nine water tiles, not the dry bank');
  const rec = F.fishRec(s);
  assert.equal(rec.b.length, 1, 'one body');
  const b = rec.b[0];
  assert.equal(b[4], 9); assert.equal(b[5], WK('pond'));
  assert.equal(b[2], F.capFor(9)); assert.equal(b[1], b[2]);
  assert.ok(F.spotAt(s, deep), 'the deep centre counts: it has an edge through the shallows');
  assert.equal(applyCommand(s, { t: 'fish2', rect: { x0: pond.x0 - 2, y0: pond.y0 - 2, x1: pond.x0 - 1, y1: pond.y0 - 1 }, add: true }).ok, false, 'dry ground refuses');
  // remove a corner, then the rest
  assert.equal(applyCommand(s, { t: 'fish2', rect: { x0: pond.x0, y0: pond.y0, x1: pond.x0, y1: pond.y0 }, add: false }).n, 1);
  assert.equal(F.spotsOf(s).length, 8);
  assert.ok(applyCommand(s, { t: 'fish2', rect: pond, add: false }).ok);
  assert.equal(F.spotsOf(s).length, 0); assert.equal(F.fishRec(s).b.length, 0);
}));

test('FSH catch: a Cook takes the spot, catches raw fish, deterministic for the same hold and ticks', () => on(() => {
  const run = () => {
    const { s, col, pond } = scene('FSH-det');
    assert.ok(applyCommand(s, { t: 'fish2', rect: pond, add: true }).ok);
    assert.ok(F.FISH2_GIVER.board(s));
    assert.ok(tryGiver(s, col, F.FISH2_GIVER), 'the cook goes fishing');
    assert.equal(col.job.type, 'fish2');
    runJob(s, col);
    // v0.9.1: bites are rarer now; a few more shifts at the water make the first catch certain for this hold
    for (let k = 0; k < 8 && !F.catchesOf(s) && tryGiver(s, col, F.FISH2_GIVER); k++) runJob(s, col);
    return { s, n: catchOnGround(s), caught: F.catchesOf(s), hash: stateHash(s) };
  };
  const a = run(), b = run();
  assert.ok(a.caught >= 1, `caught ${a.caught}`);
  assert.ok(a.n >= a.caught, 'raw catch on the ground');
  assert.equal(a.n, b.n); assert.equal(a.caught, b.caught); assert.equal(a.hash, b.hash);
  // raw catch is never food as it is
  for (const r of all('item').filter((x) => x.cat === 'catch')) assert.equal(r.food, undefined, `${r.id} is not eaten raw`);
}));

test('FSH stock: overfishing a pond empties it; it refills by day; ambient blindfish count once it is empty', () => on(() => {
  const { s, col, pond, deep } = scene('FSH-stock');
  assert.ok(applyCommand(s, { t: 'fish2', rect: pond, add: true }).ok);
  const b = F.bodyOf(s, F.spotAt(s, deep)[1]), cap = b[2];
  col.sk[SI('cooking')][0] = 20;
  let got = 0;
  for (let k = 0; k < 400 && b[1] > 0; k++) { s.tick++; const r = F.tryCatch(s, col, deep); if (r && r !== 'empty') got++; }
  assert.equal(b[1], 0, 'the pond is empty');
  assert.equal(got, cap);
  assert.equal(F.tryCatch(s, col, deep), 'empty');
  assert.equal(F.FISH2_GIVER.candidates(s, col).length, 0, 'no fisher goes to an empty pond');
  // two days later: regenPct of the cap a day
  s.tick += 2 * TICKS_PER_DAY;
  const per = Math.max(1, Math.floor((cap * FISH2.regenPct) / 100));
  assert.equal(F.stockAt(s, deep), Math.min(cap, 2 * per));
  // empty it again, then an ambient blindfish swimming in the pond is one more catch, and it is gone
  for (let k = 0; k < 200 && b[1] > 0; k++) { s.tick++; F.tryCatch(s, col, deep); }
  const a = { id: 999999, kind: 'blindfish', x: ctrW(pond.x0 + 1), y: ctrW(pond.y0 + 1), hp: { hp: 8, max: 8 } };
  s.anim.push(a);
  assert.equal(F.stockAt(s, deep), 1);
  let r = null;
  for (let k = 0; k < 400 && (!r || r === 'empty' || r === null) && s.anim.includes(a); k++) { s.tick++; r = F.tryCatch(s, col, deep); }
  assert.ok(r && r.id === 'blindfish', 'the blindfish is caught');
  assert.equal(s.anim.includes(a), false);
}));

test('FSH species: water, biome and season choose the fish; caverns ignore the season', () => {
  const ids = (k, b, se) => F.speciesFor(WK(k), b, se).map((f) => f.id).sort();
  assert.ok(SPECIES.length >= 8);
  assert.ok(ids('river', 'greenvale', 0).includes('trout'));
  assert.equal(ids('river', 'greenvale', 3).includes('trout'), false, 'no trout in the deep cold');
  assert.ok(ids('lake', 'taiga', 3).includes('pike'));
  assert.ok(ids('lake', 'tundra', 3).includes('char'));
  assert.ok(ids('pond', 'greenvale', 1).includes('carp'));
  assert.ok(ids('sea', 'shore', 2).includes('herring'));
  assert.equal(ids('river', 'greenvale', 1).includes('herring'), false, 'herring only on the shore');
  assert.deepEqual(ids('pool', 'greenvale', 0), ids('pool', 'ashlands', 3));
  assert.ok(ids('pool', 'greenvale', 0).includes('blindfish'));
  assert.ok(ids('mere', 'moor', 2).includes('glowfin'));
  for (const f of SPECIES) assert.ok(def('item', f.item), `item ${f.item}`);
  // a pick spread over many ticks gives several species in a greenvale river in thaw
  installSim({ stage: '2', reset: true });
  const s = foundColony({ seed: 'FSH-sp', name: 'X' });
  const seen = new Set();
  for (let t = 0; t < 300; t++) { const f = F.pickSpecies(s, 1234, t * 7, WK('river')); if (f) seen.add(f.id); }
  assert.ok(seen.size >= 3, [...seen].join(','));
  assert.deepEqual(F.pickSpecies(s, 99, 4242, WK('lake')), F.pickSpecies(s, 99, 4242, WK('lake')));
  // the season moves with the tick
  const winter = 3 * DAYS_PER_SEASON * TICKS_PER_DAY;
  for (let t = 0; t < 100; t++) { const f = F.pickSpecies(s, 77, winter + t, WK('river')); assert.notEqual(f.id, 'trout'); }
});

test('FSH fishery: the bench comes with its bills and cleans raw catch into fish', () => on(() => {
  const d = def('structure', 'fishery');
  assert.ok(d && d.workbench && d.workbench.workType === 'cook');
  const clean = def('recipe', 'clean_catch'), dry = def('recipe', 'rack_dry_fish');
  assert.ok(clean.bench.includes('fishery') && clean.in[0].cat === 'catch' && clean.out[0].k === 'fish');
  assert.equal(dry.out[0].k, 'smokedfish');
  assert.deepEqual(d.workbench.autoBills.map((x) => x.recipe), ['clean_catch', 'rack_dry_fish']);
  // fish already cooks into meals, smokes and salts
  const uses = all('recipe').filter((r) => r.in.some((x) => x.k === 'fish')).map((r) => r.id);
  for (const id of ['smoke_fish', 'salt_fish']) assert.ok(uses.includes(id), id);
  // the bench works: plan it, finish it, put raw catch beside it, a cook cleans it
  const { s, col } = scene('FSH-fishery');
  const x = Math.floor(col.x / 32) + 0, y = Math.floor(col.y / 32) - 4;
  for (let yy = y - 2; yy < y + 4; yy++) for (let xx = x - 2; xx < x + 4; xx++) { const j = yy * W + xx; s.L.fog[j >> 3] |= 1 << (j & 7); }   // seen by the hold
  const r = applyCommand(s, { t: 'place', def: 'fishery', x, y, rot: 0 });
  assert.ok(r.ok, r.reason);
  const bld = s.bld.find((q) => q && q.def === 'fishery');
  bld.st = 'done'; bld.hp = d.hp; bld.prog = undefined;
  assert.ok(bld.bills && bld.bills.length === 2, 'the two bills');
  tick(s);
  for (const c of s.col) { c.job = null; c.path = null; }
  col.prio.fill(0); col.prio[WI('cook')] = 1;
  const ci = (y + 2) * W + x;
  spawnAt(s, 'catch_perch', null, 0, 8, ci);
  const fishN = () => s.items.filter((it) => it && it.k === 'fish').reduce((n, it) => n + it.n, 0);
  const fish0 = fishN();
  let done = false;
  for (let k = 0; k < 8000 && !done; k++) { tick(s); done = fishN() > fish0; }
  assert.ok(done, 'fish cleaned from the catch');
}));

test('FSH advisor: one letter when food falls to 10 days, never again; quiet before day one', () => on(() => {
  const { s } = scene('FSH-adv');
  s.tick = Math.ceil(s.tick / TICKS_PER_HOUR) * TICKS_PER_HOUR;
  // the test hold founds with about a week of food: under the line from the first hour after day one
  const fd = foodDays(s);
  assert.ok(fd <= FISH2.advDays, `food days ${fd}`);
  assert.equal(A.adviceDue(s) && s.tick >= TICKS_PER_DAY, s.tick >= TICKS_PER_DAY);
  if (s.tick < TICKS_PER_DAY) s.tick = TICKS_PER_DAY;
  const ev0 = s.rt.events.length;
  A.adviceTick(s);
  const letters = s.rt.events.slice(ev0).filter((e) => e.name === 'letter');
  assert.equal(letters.length, 1);
  assert.match(letters[0].data.text, /Plant a field/);
  assert.match(letters[0].data.title, /running low/);
  assert.ok(s.colony.fadv && s.colony.fadv.d === Math.floor(s.tick / TICKS_PER_DAY));
  const waiting = s.st.letters.filter((l) => l.data && l.data.k === 'fsh2Advice');
  assert.equal(waiting.length, 1, 'a choice letter that waits');
  for (let h = 1; h <= 30; h++) { s.tick += TICKS_PER_HOUR; A.adviceTick(s); }
  assert.equal(s.rt.events.slice(ev0).filter((e) => e.name === 'letter' && /running low/.test(e.data.title || '')).length, 1, 'once only');
  // answering it works
  assert.ok(applyCommand(s, { t: 'letter', id: waiting[0].id, choice: 0 }).ok);
}));

test('FSH advisor timing: with forty days of stores the letter comes when ten remain', () => on(() => {
  const { s } = scene('FSH-adv40');
  const n = s.col.filter((c) => c && !(c.hp && c.hp.dead)).length;
  // fill the stores to about 40 days with provisions-like food: a unit of 'provisions' (or meals) per colonist-day
  const k = def('item', 'provisions') ? 'provisions' : 'meal';
  const c0 = s.col[0], ci = Math.floor(c0.y / 32) * W + Math.floor(c0.x / 32);
  for (let j = 0; j < 40; j++) spawnAt(s, k, null, 0, Math.max(1, Math.ceil(n * 1.2)), ci);
  s.tick = 2 * TICKS_PER_DAY;
  assert.ok(foodDays(s) > FISH2.advDays, `food ${foodDays(s)}`);
  A.adviceTick(s);
  assert.equal(s.colony.fadv, undefined, 'plenty of food: no letter');
  // eat the stores down to the line
  for (const it of s.items) if (it && it.k === k) it.n = Math.max(0, it.n - 1);
  while (foodDays(s) > FISH2.advDays) { const it = s.items.find((x) => x && x.n > 0 && (x.k === k || x.k === 'meal' || x.k === 'hearthroot' || x.k === 'fish' || x.k === 'smokedmeat' || x.k === 'cheese' || x.k === 'ration')); if (!it) break; it.n--; }
  s.tick += TICKS_PER_HOUR;
  A.adviceTick(s);
  assert.ok(s.colony.fadv, 'the letter at ten days');
  assert.ok(s.colony.fadv.f <= FISH2.advDays);
}));

test('FSH save and reload: the record and the hash survive, and play on the same', () => on(() => {
  const { s, col, pond } = scene('FSH-save');
  assert.ok(applyCommand(s, { t: 'fish2', rect: pond, add: true }).ok);
  assert.ok(tryGiver(s, col, F.FISH2_GIVER));
  for (let k = 0; k < 900; k++) tick(s);
  const a = loadBlobSync(saveBlobSync(s));
  assert.equal(stateHash(a), stateHash(s));
  assert.deepEqual(a.colony.fish2, s.colony.fish2);
  for (let k = 0; k < 900; k++) { tick(s); tick(a); }
  assert.equal(stateHash(a), stateHash(s), 'they play on the same');
}));
