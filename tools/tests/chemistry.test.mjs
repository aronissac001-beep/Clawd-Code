// v0.11 CHEM (docs/SYSTEMS-V10.md "How the modern age works", Alchemy): chemistry for machines, canisters and the sprayer.
// Oracles: the first age is exactly what it was (a digest of all 1,265 mixtures, taken from v0.10.4); every mixture by every delivery in
// every machine works or gives one plain sentence; nothing lights a fire but a burn mixture a person holds the button for; a hauler
// loads and reloads a machine by himself; each load does its one job and the books of air and pipes still balance; a harmful mist waits
// for our own people; a hold with no canister pays nothing; saves and determinism.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { installSim, foundColony, findSite } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash, checkState } from '../../js/game/core/state.js';
import { step, tick } from '../../js/game/core/sim.js';
import { idx, TER, N, PLANE, W, ctrW, tileOfW } from '../../js/game/core/grid.js';
import { newColonist, newZone, WORK_IDS } from '../../js/game/core/schema.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { TICKS_PER_HOUR as H, TICKS_PER_DAY as DAY } from '../../js/game/core/time.js';
import { all, def } from '../../js/game/core/content.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { addBuilding, removeBuilding } from '../../js/game/core/apply.js';
import { grantTech, hasTech } from '../../js/game/colony/research.js';
import { saveBlobSync, loadBlobSync, loadBlob, forgetPristine } from '../../js/game/save/colonysave.js';
import { spawn } from '../../js/game/work/items.js';
import { designateVertical, vdigList } from '../../js/game/work/vdig.js';
import { fireCount, canBurn, extinguish } from '../../js/game/world/fire.js';
import { setFluid, FL, isSeep } from '../../js/game/world/pass.js';
import { diseaseHour } from '../../js/game/people/disease.js';
import { hasThought } from '../../js/game/people/mood.js';
import { ASPECT, BASE, INGREDIENT, PAIR, DELIVERY, MACHINE, ALCH, CHEM } from '../../js/data/alchemy.js';
import { firePlate } from '../../js/game/world/mechanisms.js';
import * as PW from '../../js/game/world/power.js';
import * as PI from '../../js/game/world/pipes.js';
import * as G from '../../js/game/world/gas.js';
import * as C from '../../js/game/world/current.js';
import * as F from '../../js/game/threat/alchfight.js';
import * as A from '../../js/game/colony/alchemy.js';
import * as K from '../../js/game/colony/chemistry.js';

const Z = 3, SENTENCE = /^[A-Z][^{}_]{8,}[.!]$/;
// one mixture for each job in a machine
const SEAL = 'wax+clay', FILTER = 'steam+sand', PURE = 'water+lime', CLEAN = 'water+potash', COOL = 'water+ingot.copper', HEAL = 'water+honey', SLEEP = 'spirit+draught', FIRE = 'spirit+charcoal', HASTE = 'water+gem.garnet', BLAST = 'ember+saltpetre';

/** 64 x 64 x 5 of rock with open grass on level Z, every technology known. */
function scene(seed = 'CHEM', techs = all('tech').map((t) => t.id)) {
  installSim({ stage: '2', reset: true });
  const s = createColony(seed, { w: 64, d: 5, zS: Z });
  s.L.fluid = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const z = (i / PLANE) | 0; s.L.terrain[i] = z < Z ? TER.ROCK : z === Z ? TER.DIRT : TER.AIR; }
  s.L.mat.fill(3);
  s.colony.centre = { x: 32, y: 32, z: Z };
  for (const t of techs) grantTech(s, t);
  s.zones.push(newZone(1, 'stockpile'));
  for (let y = 1; y < 6; y++) for (let x = 1; x < 12; x++) s.L.zone[idx(x, y, Z)] = 1;
  initRuntime(s);
  s.tick = 1;
  return s;
}
const put = (s, id, x, y, rot = 0, z = Z) => { const b = addBuilding(s, id, x, y, rot, null, { z }); completeBuilding(s, b); return b; };
/** A closed room, walls on its rim, a door in the middle of its south side. */
function room(s, x0, y0, x1, y1, z = Z) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x === x0 || x === x1 || y === y0 || y === y1) put(s, x === ((x0 + x1) >> 1) && y === y1 ? 'door' : 'wall', x, y, 0, z);
  initRuntime(s);
}
function person(s, x, y, { haul = false, z = Z } = {}) {
  const c = newColonist(s.next.col++, { name: 'Ada Pell', x: ctrW(x), y: ctrW(y), z });
  c.prio.fill(0); if (haul) c.prio[WORK_IDS.indexOf('haul')] = 1;
  c.sched.fill(1); c.custom = true;
  s.col.push(c);
  return c;
}
const canister = (s, key, n = 1, x = 2, y = 2) => spawn(s, 'canister', key, 0, n, x, y, { z: Z });
const cmd = (s, c) => { const r = applyCommand(s, c); assert.ok(r.ok, `${c.t} ${c.key || ''}: ${r.reason}`); return r; };
const no = (s, c, re) => { const r = applyCommand(s, c); assert.equal(r.ok, false, `${c.t} ${c.key || ''} was taken`); assert.match(r.reason, re); };
const letters = (s, re) => (s.rt.events || []).filter((e) => e.name === 'letter' && re.test(e.data.title || ''));
const cans = (s, key) => s.items.reduce((n, it) => n + (it && it.k === 'canister' && it.m === key ? it.n : 0), 0);
const fed = (s) => { for (const c of s.col) c.need.fill(9000); };
const run = (s, n, until = () => false) => { for (let k = 0; k < n; k++) { fed(s); tick(s); if (until()) return k + 1; } return -1; };
/** Current for b without a power station: a full accumulator beside it on a wire. */
function powered(s, b, x, y) {
  spawn(s, 'ingot', 'copper', 0, 30, 3, 3, { z: Z });
  const a = put(s, 'accumulator', x, y);
  if (!C.circuitOf(s, b)) cmd(s, { t: 'wire', a: a.id, b: b.id });
  s.colony.current.s[0][1] = 600 * H; C.currentStale(s);
  s.tick++; C.currentSystem(s);
  assert.equal(C.currentOf(s, b), 100);
}

test('data: two bases, six ingredients, five effects and 23 named pairs more; the first age is exactly as it was', () => {
  const second = (r) => r.age === 2;
  assert.deepEqual(Object.keys(BASE), ['water', 'spirit', 'oil', 'brine', 'ember', 'steam', 'wax'], 'the order is inside saved keys');
  assert.deepEqual(Object.values(BASE).filter(second).map((b) => b.id), ['steam', 'wax']);
  assert.deepEqual(Object.keys(INGREDIENT).slice(-6), ['clay', 'sand', 'lime', 'potash', 'ingot.copper', 'ingot.silver']);
  assert.ok(Object.keys(INGREDIENT).slice(0, -6).every((k) => !INGREDIENT[k].age));
  const tools = Object.values(ASPECT).filter((a) => a.side === 'tool');
  assert.deepEqual(tools.map((a) => a.id), ['seal', 'filter', 'purify', 'clean', 'cool']); assert.ok(tools.every(second));
  const named = PAIR.filter((p) => p.ab.some((a) => ASPECT[a].age === 2));
  assert.ok(named.length >= 15 && named.length <= 25, `${named.length} new names`);
  assert.equal(A.allMixes(1).length, 1265); assert.equal(A.allMixes().length, 2842);
  assert.deepEqual(A.allMixes().filter((k) => A.allMixes(1).includes(k)), [...A.allMixes(1)], 'the old ones in the old order');
  const h = createHash('sha256');
  for (const k of A.allMixes(1)) { const m = { ...A.mixInfo(k) }; delete m.tools; delete m.inside; h.update(JSON.stringify([m, A.mixCost(k), ['potion', 'flask', 'coated', 'vessel'].map((d) => [A.whyNot(d, k), A.mixSay(k, d)])]) + '\n'); }
  assert.equal(h.digest('hex').slice(0, 16), '28777423fbf78327', 'names, sentences, effects, prices and reasons of v0.10.4');
  // every job has a machine, every machine a job, every row is gated
  for (const a of tools) assert.ok(Object.values(MACHINE).some((m) => m.takes.includes(a.id)), a.id);
  for (const m of Object.values(MACHINE)) for (const id of m.of || []) assert.ok(def('structure', id), id);
  for (const id of ['canister']) assert.equal(def('item', id).gate, 'MODERN');
  assert.equal(def('recipe', DELIVERY.canister.recipe).tech, 'chemistry'); assert.equal(def('structure', 'sprayer').tech, 'chemistry'); assert.equal(def('structure', 'sprayer').gate, 'MODERN');
  for (const k of ALCH.start2) { const m = A.mixInfo(k); assert.equal(m.key, k); assert.equal(m.tools.length, 1); assert.ok(m.ings.every((i) => def('item', INGREDIENT[i].k)), k); }
  assert.deepEqual(ALCH.start2.map((k) => A.mixInfo(k).tools[0]).sort(), ['clean', 'cool', 'filter', 'purify', 'seal'], 'one for each job');
});

test('EVERY mixture, by every delivery, in every machine: it works, or says why in a sentence; nothing lights a fire', () => {
  const s = scene('ALL'), M = {}, t0 = performance.now();
  room(s, 20, 20, 30, 28);
  M.tank = put(s, 'tank', 40, 10); PI.setPiece(s, idx(42, 10, Z), 'copper'); M.valve = put(s, 'valve', 43, 10); M.grille = put(s, 'grille', 44, 10);
  M.vent = put(s, 'ventshaft', 40, 16); M.fan = put(s, 'bellowsfan', 42, 16); M.heatvent = put(s, 'heat_vent', 21, 22); M.well = put(s, 'well', 46, 16);
  M.cistern = put(s, 'cistern', 48, 16); M.boiler = put(s, 'boiler', 52, 16); M.chiller = put(s, 'chiller', 56, 16); M.sprayer = put(s, 'sprayer', 25, 21);
  M.wall = put(s, 'wall', 50, 30);
  const wetWall = () => setFluid(s, idx(50, 31, Z), FL.SOURCE | 2);
  s.rt.skyZ[31 * W + 50] = Z + 1;   // under a roof of rock
  assert.deepEqual([...Object.keys(M), 'rock'].sort(), Object.keys(MACHINE).sort(), 'each kind of machine stands here');
  spawn(s, 'wood', null, 0, 5, 27, 22, { z: Z }); assert.ok(canBurn(s, idx(27, 22, Z)), 'something in the room that burns');
  const c = person(s, 25, 23), WAY = { drink: 'potion', throw: 'flask', shot: 'coated', siege: 'vessel' }, at = { x: 10, y: 50, z: Z };
  let ok = 0, why = 0, uses = 0, useNo = 0, lit = 0;
  const stand = (x, y) => { c.x = ctrW(x); c.y = ctrW(y); };
  const fresh = () => { delete c.hp.mx; delete s.colony.alchw; delete s.colony.chem; c.hp.blood = 100 * 1000; c.hp.wounds = []; c.hp.dead = false; c.hp.down = false; if (c.job) c.job = null; };
  for (const key of A.allMixes()) {
    const m = A.mixInfo(key);
    A.learnMix(s, key);
    // the five deliveries
    for (const how of Object.keys(WAY)) {
      if (!key.includes('steam') && !key.includes('wax') && !m.ings.some((i) => INGREDIENT[i].age === 2)) break;   // the old ones: alchfight.test, ship103.test
      fresh(); stand(10, 50);
      const r = F.useMix(s, key, how === 'drink' || how === 'shot' ? { how, by: c, target: c } : { how, by: c, at }), w = A.whyNot(WAY[how], key);
      if (!r.ok) { useNo++; assert.equal(r.why, w); assert.match(r.why, SENTENCE, `${key} ${how}`); continue; }
      uses++; assert.equal(w, null, `${key} ${how}`); assert.ok(m.effects.some((e) => ASPECT[e.aspect].side !== 'tool'), `${key} ${how} did nothing`);
    }
    // the canister, in every machine
    stand(25, 23);
    for (const [kind, b] of Object.entries(M)) {
      fresh();
      if (kind === 'wall') wetWall();
      const w = K.refuse(s, b, key), r = applyCommand(s, { t: 'load', id: b.id, key });
      assert.equal(r.ok, w === null, `${key} in ${kind}`);
      if (w) { why++; assert.equal(r.reason, w); assert.match(w, SENTENCE, `${key} in ${kind}: ${w}`); assert.ok(w.length < 160, w); assert.equal(K.loadOf(s, b), null); continue; }
      ok++;
      const now = Object.keys(CHEM.what).map((q) => K.chemPct(s, b, q));
      K.stow(s, b, key);
      const l = K.loadOf(s, b); assert.equal(l.key, key); assert.ok(l.pct >= 99 && l.left !== 0, `${key} ${kind}`);
      if (kind !== 'sprayer') {
        assert.notDeepEqual(Object.keys(CHEM.what).map((q) => K.chemPct(s, b, q)), now, `${key} does nothing in ${kind}`);
        if (kind === 'wall') assert.ok(!isSeep(s, idx(50, 31, Z)));
        else assert.ok(l.left >= 2 * DAY && l.left <= 30 * DAY, `${key} lasts ${(l.left / DAY).toFixed(1)} days in ${kind}`);
        continue;
      }
      const st = K.sprayState(s, b), a = K.sprayNow(s, b);
      if (m.lights) { assert.equal(a.code, 'fire'); assert.equal(st.danger, 'fire'); } else if (m.harms) { assert.equal(a.code, 'ours'); assert.equal(st.danger, 'ours'); assert.ok(st.ours); } else assert.ok(a.ok, `${key}: ${a.reason}`);
      assert.equal(fireCount(s), 0, `${key} lit something by itself`);
      if (!a.ok) { assert.match(a.reason, SENTENCE); s.tick++; const q = K.sprayNow(s, b, { sure: true }); assert.ok(q.ok, `${key}: ${q.reason}`); }
      assert.ok(F.liveClouds(s).length === 1 || F.effectsOn(c).length, `${key} sprayed`);
      assert.equal(fireCount(s), m.lights ? 1 : 0, `${key}: a fire only when a person held the button for one`);
      if (m.lights) { lit++; extinguish(s, idx(27, 22, Z), 1 << 20); assert.equal(fireCount(s), 0); }
    }
    assert.equal(A.whyNot('canister', key, 'rock') === null, m.effects.some((e) => e.aspect === 'blast'));
    assert.ok(m.spoils || Object.keys(MACHINE).some((q) => A.whyNot('canister', key, q) === null), `${key} fits nothing`);
  }
  assert.equal(ok + why, A.allMixes().length * 12);
  assert.ok(ok > 5000 && why > 25000 && uses > 3000 && useNo > 2000, `${ok} ${why} ${uses} ${useNo}`);
  console.log(`  ${A.allMixes().length} mixtures x 12 machines: ${ok} work, ${why} say why; the new ones by hand: ${uses} work, ${useNo} say why; ${lit} fires, each held for (${Math.round(performance.now() - t0)} ms)`);
});

test('what does not fit says so before anything is known, built or carried', () => {
  const s = scene('NO', ['alchemy', 'mixtures']), t = put(s, 'tank', 20, 20);
  assert.deepEqual(K.loadsFor(s, t), []); no(s, { t: 'load', id: t.id, key: SEAL }, /must learn Chemistry/);
  assert.match(A.canMake(s, 'canister', SEAL).why, /Chemistry|canister/); A.learnMix(s, SEAL); assert.match(A.canMake(s, 'canister', SEAL).why, /must learn Chemistry first/);
  assert.equal(A.usable(s, INGREDIENT.clay), false);
  grantTech(s, 'chemistry'); assert.ok(hasTech(s, 'chemistry'));
  assert.deepEqual(K.loadsFor(s, t).map((l) => l.aspect), ['seal', 'purify']); for (const l of K.loadsFor(s, t)) assert.match(l.why, SENTENCE);
  no(s, { t: 'load', id: t.id, key: HEAL }, /A tank needs a mixture that closes leaks or keeps water healthy\. This one does something to people\./);
  no(s, { t: 'load', id: t.id, key: 'mud+stones' }, /No such mixture/); no(s, { t: 'load', id: 9999, key: SEAL }, /nothing there/);
  no(s, { t: 'load', id: t.id, key: 'wax+lime' }, /no canister of it/);   // nobody has made that one yet
  const bed = put(s, 'bed', 24, 20), dry = put(s, 'wall', 28, 20), plan = addBuilding(s, 'tank', 30, 20, 0, null, { z: Z });
  no(s, { t: 'load', id: bed.id, key: SEAL }, /Nothing can be loaded/); no(s, { t: 'load', id: plan.id, key: SEAL }, /not finished/);
  no(s, { t: 'load', id: dry.id, key: SEAL }, /No water comes in/); assert.deepEqual(K.loadsFor(s, dry), []);
  assert.equal(s.colony.chem, undefined, 'and nothing was written');
  assert.deepEqual(K.loadsFor(s, put(s, 'sprayer', 34, 20)).map((l) => l.aspect), Object.keys(ASPECT).filter((a) => ASPECT[a].side !== 'tool' && a !== 'blast'));
});

test('a hauler loads it by himself, a day before it runs out he does it again, and it keeps working without', () => {
  const s = scene('HAUL'), b = put(s, 'boiler', 20, 20), c = person(s, 10, 10, { haul: true });
  A.learnMix(s, CLEAN);
  cmd(s, { t: 'load', id: b.id, key: CLEAN });
  assert.equal(K.wantOf(s, b), CLEAN); assert.equal(K.loadOf(s, b), null); assert.equal(K.chemPct(s, b, 'fuel'), 100, 'it works without');
  run(s, 300); assert.equal(K.loadOf(s, b), null, 'no canister in the hold yet: nobody runs about');
  canister(s, CLEAN, 3);
  assert.ok(run(s, 3000, () => K.loadOf(s, b)) > 0, 'loaded'); assert.equal(cans(s, CLEAN), 2, 'one canister'); assert.ok(!c.job || !c.job.carry);
  assert.equal(K.chemPct(s, b, 'fuel'), 80); assert.equal(K.chemPct(s, b, 'stand'), 120); assert.equal(K.wantOf(s, b), null);
  const l = K.loadOf(s, b); assert.ok(l.pct >= 99 && l.keep); assert.ok(l.left > 9 * DAY && l.left < 14 * DAY, `${l.left / DAY} days`);
  // time passes: with more than a day left nobody comes
  const e = s.colony.chem.l[0]; e[2] -= l.left - DAY - 200; run(s, 150); assert.equal(cans(s, CLEAN), 2);
  assert.ok(run(s, 3000, () => K.loadOf(s, b).left > l.left) > 0, 'the next one, and the rest of the old one is not lost'); const again = K.loadOf(s, b); assert.equal(cans(s, CLEAN), 1); assert.equal(again.pct, 100);
  // not kept loaded: it runs out, works on, and is forgotten
  cmd(s, { t: 'load', id: b.id, key: CLEAN, keep: false }); assert.equal(K.keepOf(s, b), false); assert.equal(K.loadOf(s, b).keep, false);
  e[2] -= again.left; assert.equal(K.loadOf(s, b), null); assert.equal(K.chemPct(s, b, 'fuel'), 100); run(s, 1500); assert.equal(cans(s, CLEAN), 1); assert.equal(s.colony.chem.l.length, 0);
  // changed his mind on the way: it is laid down again; taken out untouched it goes back to the stock
  cmd(s, { t: 'load', id: b.id, key: CLEAN }); assert.ok(run(s, 3000, () => K.loadOf(s, b)) > 0); assert.equal(cans(s, CLEAN), 0);
  cmd(s, { t: 'load', id: b.id, key: null }); assert.equal(cans(s, CLEAN), 1); assert.equal(K.loadOf(s, b), null); assert.deepEqual(checkState(s), []);
  cmd(s, { t: 'load', id: b.id, key: CLEAN }); removeBuilding(s, b, false); assert.equal(s.colony.chem.l.length, 0, 'it goes with its machine'); run(s, 600);
});

test('v0.11.1: a canister that nobody brings says why: nobody hauls, no way to the machine, no way to it, forbidden', () => {
  const s = scene('STUCK'), c = person(s, 10, 10), b = put(s, 'sprayer', 30, 30), say = () => { s.tick++; return K.sprayState(s, b).words; }, HAUL = WORK_IDS.indexOf('haul');
  A.learnMix(s, HEAL); assert.equal(K.loadStuck(s, b), null, 'it waits for nothing'); cmd(s, { t: 'load', id: b.id, key: HEAL });
  assert.equal(K.loadStuck(s, b), null, 'none in the hold: that is another matter'); assert.match(say(), /there is none in the hold/);
  canister(s, HEAL, 1, 5, 5); const it = s.items.find((x) => x && x.k === 'canister');
  assert.equal(K.loadStuck(s, b), 'who'); c.prio[HAUL] = 1; const h0 = stateHash(s); assert.equal(K.loadStuck(s, b), null); assert.match(say(), /on its way/);
  it.f = 1; assert.equal(K.loadStuck(s, b), 'kept'); assert.match(say(), /forbidden/); it.f = 0;
  // walls round the machine, then round the canister
  const ring = (x, y) => { const l = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) l.push(put(s, 'wall', x + dx, y + dy)); initRuntime(s); return l; };
  const open = (l) => { removeBuilding(s, l[1], false); initRuntime(s); };
  const w1 = ring(30, 30); assert.equal(K.loadStuck(s, b), 'way'); assert.match(say(), /nobody can get to the sprayer/); assert.equal(run(s, 400, () => K.loadOf(s, b) || (c.job && c.job.type === 'chemload')), -1, 'and nobody sets out');
  const w2 = ring(5, 5); open(w1); assert.equal(K.loadStuck(s, b), 'can'); assert.match(say(), /nobody can get to it/); open(w2); assert.equal(K.loadStuck(s, b), null);
  // on its way: also while the hauler has the last one in hand
  assert.ok(run(s, 3000, () => c.job && c.job.carry && c.job.type === 'chemload') > 0); assert.equal(cans(s, HEAL), 0); assert.ok(K.beingLoaded(s, b)); assert.equal(K.loadStuck(s, b), null); assert.match(say(), /on its way/);
  assert.ok(run(s, 3000, () => K.loadOf(s, b)) > 0); assert.equal(K.loadStuck(s, b), null); assert.ok(h0);
  const h1 = stateHash(s); K.loadStuck(s, b, HEAL); K.loadStuck(s, b, SEAL); assert.equal(stateHash(s), h1, 'asking changes nothing');
});

test('clean: a boiler burns a fifth less and stands a fifth more hours untended', () => {
  const burnt = (key) => {
    const s = scene('BOIL'), b = put(s, 'boiler', 20, 20); setFluid(s, idx(19, 20, Z), FL.SOURCE | 7);
    b.steam = { fuel: 400, lit: 0, p: 0, warn: -1 };
    if (key) { A.learnMix(s, key); K.stow(s, b, key); }
    let warn = 0, burst = 0, used = 0;
    for (let h = 1; h <= 100 && !used; h++) { s.tick = h * H; const f = b.steam.fuel, r = PW.boilerHour(s, b); assert.ok(f - b.steam.fuel <= PW.BOILER.fuel); if (!warn && b.steam.warn >= 0) warn = h; if (r === 'burst') burst = h; if (burst) break; }
    const s2 = scene('BOIL2'), q = put(s2, 'boiler', 20, 20); setFluid(s2, idx(19, 20, Z), FL.SOURCE | 7);
    if (key) { A.learnMix(s2, key); K.stow(s2, q, key); s2.colony.chem.l[0][2] = 10 * DAY; }
    q.steam = { fuel: 400, lit: 0, p: 0, warn: -1 };
    for (let h = 1; h <= 100; h++) { s2.tick = h * H; PW.boilerHour(s2, q); q.steam.p = 0; q.steam.warn = -1; assert.equal(q.steam.lit, 1); }
    return { used: 400 - q.steam.fuel, warn, burst };
  };
  const plain = burnt(null), clean = burnt(CLEAN);
  assert.deepEqual(plain, { used: 100 * PW.BOILER.fuel, warn: PW.BOILER.warnAt, burst: PW.BOILER.burstAt });
  assert.deepEqual(clean, { used: 80 * PW.BOILER.fuel, warn: Math.floor(PW.BOILER.warnAt * 1.2), burst: Math.floor(PW.BOILER.burstAt * 1.2) });
});

test('seal: cracks and tears of the network close at once and new cracks do not drip; the water books balance', () => {
  const s = scene('PIPE'), t = put(s, 'tank', 20, 20), X = (x) => idx(x, 20, Z);
  for (let x = 22; x <= 30; x++) PI.setPiece(s, X(x), 'copper');
  const v = put(s, 'valve', 26, 20), P = s.colony.pipes, R = s.colony.pipeNets, steps = (n) => { for (let k = 0; k < n * 20; k++) { s.tick++; PI.pipeSystem(s); } };
  const net = () => PI.netAt(s, X(20)), books = () => { const l = PI.ledger(s, 'water'); assert.equal(l.in, l.out + l.used + l.lost + l.held, JSON.stringify(l)); return l.out + l.lost; };
  const crack = (x, hp) => { P.p.find((e) => e[0] === X(x))[2] = hp; P.c++; };
  steps(1); assert.equal(R.n.length, 1); R.n[0][1] = 1; R.n[0][2] = 600; R.led.water = [600, 0, 0, 0];
  steps(10); assert.equal(books(), 0, 'a sound pipe holds');
  crack(23, 20); crack(28, 20); steps(1); assert.equal(net().leaks.length, 2);
  const a = books(); steps(5); const b = books(); assert.ok(b > a, 'they drip');
  A.learnMix(s, SEAL); K.stow(s, v, SEAL);
  assert.equal(net().leaks.length, 0, 'closed'); assert.ok(P.p.every((e) => e[2] === 100));
  crack(29, 20); const c = books(); steps(5); assert.equal(books(), c, 'a new crack does not drip');
  s.colony.chem.l[0][2] -= 40 * DAY; assert.equal(K.loadOf(s, v), null); steps(5); const d = books(); assert.ok(d > c, 'without it, it does');
  // a tear: loaded into the tank, the network is one again
  crack(24, 0); PI.setPiece(s, X(31), 'copper'); assert.notEqual(net().id, PI.netAt(s, X(30)).id); steps(1);
  K.stow(s, t, SEAL); assert.ok(P.p.every((e) => e[2] === 100), 'mended'); assert.equal(net().id, PI.netAt(s, X(30)).id); steps(5); books();
});

test('seal on a wall: the seep beside it, and beside the wall it is part of, dries for good; a well and a far one stay wet', () => {
  const s = scene('WALL'), z = 1, seep = (x, y) => { s.L.terrain[idx(x, y, z)] = TER.ROUGH; setFluid(s, idx(x, y, z), FL.SOURCE | 2); };
  for (let y = 10; y <= 14; y++) for (let x = 10; x <= 34; x++) s.L.terrain[idx(x, y, z)] = TER.ROUGH;
  initRuntime(s);
  const walls = []; for (let x = 12; x <= 32; x++) walls.push(put(s, 'wall', x, 12, 0, z));
  seep(12, 13); seep(17, 11); seep(30, 13); seep(15, 13); put(s, 'well', 15, 13, 0, z);
  A.learnMix(s, SEAL);
  assert.deepEqual(K.loadsFor(s, walls[0]).map((l) => l.aspect), ['seal']); assert.match(K.loadsFor(s, walls[0])[0].why, SENTENCE);
  cmd(s, { t: 'load', id: walls[0].id, key: SEAL }); K.stow(s, walls[0], SEAL);
  assert.ok(!isSeep(s, idx(12, 13, z)) && !isSeep(s, idx(17, 11, z)), 'dry'); assert.ok(isSeep(s, idx(30, 13, z)), 'eighteen tiles off'); assert.ok(isSeep(s, idx(15, 13, z)), 'the well keeps its water');
  const l = K.loadOf(s, walls[0]); assert.deepEqual([l.left, l.pct], [-1, 100]); assert.equal(K.wantOf(s, walls[0]), null);
  seep(13, 11); s.tick = 200 * DAY; K.chemSystem(s); assert.ok(!isSeep(s, idx(13, 11, z)), 'a year on it still holds'); assert.ok(K.loadOf(s, walls[0]));
});

test('filter: smoke, foul air and firedamp of a room turn into air, in a vent, a fan, a heat vent and a pipe grille; the books balance', () => {
  for (const kind of ['bellowsfan', 'heat_vent', 'grille', null]) {
    const s = scene('AIR'), z = 1; for (let y = 8; y <= 14; y++) for (let x = 8; x <= 16; x++) s.L.terrain[idx(x, y, z)] = TER.ROUGH;
    for (let x = 18; x <= 22; x++) s.L.terrain[idx(x, 11, z)] = TER.ROUGH;
    initRuntime(s);
    const at = kind === 'heat_vent' ? [16, 11] : [10, 10], b = put(s, kind || 'bellowsfan', at[0], at[1], 0, z);
    const i = idx(12, 12, z), bad = () => ['smoke', 'foul', 'firedamp'].reduce((n, k) => n + G.gasUnits(s, i, k), 0), step1 = (n) => { for (let k = 0; k < n; k++) { s.tick += 30; G.gasStep(s); } };
    for (const [k, n] of [['smoke', 9000], ['foul', 8000], ['firedamp', 2000]]) G.addGas(s, i, k, n);
    step1(1); const was = bad(); assert.ok(was > 15000, `${kind} ${was}`);
    if (kind) { A.learnMix(s, FILTER); assert.equal(K.refuse(s, b, FILTER), null); K.stow(s, b, FILTER); }
    // every step: nothing is made up and nothing is lost, only turned into air
    for (let k = 0; k < 20; k++) { step1(1); for (const [g, v] of Object.entries(G.gasBalance(s))) assert.equal(v.sum, v.want, `${kind}, step ${k}: the books of ${g}`); assert.equal(G.gasMapCheck(s), '', `${kind}: the kept map is the true one`); }
    if (kind) assert.ok(bad() < 1000, `${kind}: ${bad()} left of ${was}`); else assert.ok(bad() > was / 2, `without one ${bad()} of ${was} stays`);
  }
});

test('purify: nobody falls ill from wading by a purified well', () => {
  const ill = (key) => {
    const s = scene('WELL'), b = put(s, 'well', 20, 20); s.L.terrain[idx(24, 20, Z)] = TER.SHALLOW; initRuntime(s);
    for (let k = 0; k < 30; k++) person(s, 24, 20);
    if (key) { A.learnMix(s, key); K.stow(s, b, key); }
    for (let h = 0; h < 60; h++) { s.tick += H; diseaseHour(s); }
    return s.col.filter((c) => c.hp.illness || c.hp.inc).length;
  };
  assert.ok(ill(null) > 5, `${ill(null)} of 30 fell ill`); assert.equal(ill(PURE), 0);
});

test('cool: a chiller stands still without its coolant, and the hold is told once', () => {
  const s = scene('COLD'), b = put(s, 'chiller', 20, 20);
  assert.equal(K.chemPct(s, b, 'coolant'), 0); A.learnMix(s, COOL); cmd(s, { t: 'load', id: b.id, key: COOL }); K.stow(s, b, COOL); assert.equal(K.chemPct(s, b, 'coolant'), 100);
  s.tick = 40 * DAY; assert.equal(K.chemPct(s, b, 'coolant'), 0);
  for (let h = 1; h < 30; h++) { s.tick = 40 * DAY + h * H; K.chemSystem(s); }
  assert.equal(letters(s, /no coolant/).length, 1); assert.match(letters(s, /no coolant/)[0].data.text, /20, 20 .*mild cooling water/); assert.equal(K.wantOf(s, b), COOL);
  assert.equal(K.chemPct(s, put(s, 'heater', 24, 20), 'coolant'), 0); assert.equal(K.chemPct(s, b, 'nothing'), 100);
});

test('the sprayer: heals its whole room and only that, weaker and longer than a flask, twenty times a canister', () => {
  const s = scene('SPRAY'); room(s, 20, 20, 32, 30);
  const b = put(s, 'sprayer', 26, 21), a = person(s, 22, 28), d = person(s, 30, 22), out = person(s, 26, 33);
  assert.match(K.sprayState(s, b).words, /empty/); assert.equal(K.sprayState(s, b).why.fix, 'load'); no(s, { t: 'spray', id: b.id }, /It is empty/);
  A.learnMix(s, HEAL); cmd(s, { t: 'load', id: b.id, key: HEAL }); assert.match(K.sprayState(s, b).words, /waits for a canister of mild healing water/); canister(s, HEAL); s.tick++; assert.match(K.sprayState(s, b).words, /nobody does hauling/); a.prio[WORK_IDS.indexOf('haul')] = 1; s.tick++; assert.match(K.sprayState(s, b).words, /on its way/); a.prio.fill(0);
  K.stow(s, b, HEAL);
  assert.match(K.sprayState(s, b).words, /20 sprays of mild healing water left\. Without current it only reaches 3 tiles/);
  const near = person(s, 25, 22); cmd(s, { t: 'spray', id: b.id }); assert.ok(F.fxOf(near, 'heal')); assert.ok(!F.fxOf(a, 'heal'), 'three tiles without current');
  powered(s, b, 24, 21); s.tick += CHEM.gap;
  assert.equal(K.sprayState(s, b).reach, CHEM.reach); no(s, { t: 'spray', id: put(s, 'bed', 40, 40).id }, /not a sprayer/);
  const t = s.tick; cmd(s, { t: 'spray', id: b.id });
  for (const c of [a, d]) assert.ok(F.fxOf(c, 'heal'), 'everyone in the room'); assert.ok(!F.fxOf(out, 'heal'), 'nobody outside');
  const flask = A.mixInfo(HEAL).effects[0], x = F.fxOf(a, 'heal'); assert.equal(x[2], Math.max(1, flask.strength - CHEM.mild)); assert.equal(x[1] - t, flask.ticks * 2);
  assert.ok(K.sprayState(s, b).on); no(s, { t: 'spray', id: b.id }, /only just/); s.tick += CHEM.gap;
  assert.equal(K.sprayState(s, b).on, false); no(s, { t: 'spray', id: b.id }, /Nobody there needs it/);
  let n = 2; for (; n < 40 && K.loadOf(s, b); n++) { for (const c of [a, d, near]) delete c.hp.mx; s.tick += CHEM.gap; cmd(s, { t: 'spray', id: b.id }); }
  assert.equal(n, CHEM.sprays, 'twenty sprays'); assert.equal(K.loadOf(s, b), null); assert.equal(K.wantOf(s, b), HEAL, 'it waits for the next');
  assert.equal(fireCount(s), 0);
});

test('a harmful mist waits while one of ours is there; a person who holds the button is obeyed; fire is never set off by a machine', () => {
  const s = scene('GAS'); room(s, 20, 20, 32, 30);
  const b = put(s, 'sprayer', 26, 21), own = person(s, 24, 24), lever = put(s, 'lever', 40, 40), plate = put(s, 'plate', 26, 26);
  for (const k of [SLEEP, FIRE]) A.learnMix(s, k);
  powered(s, b, 28, 21);
  cmd(s, { t: 'link', bId: b.id, to: lever.id });
  K.stow(s, b, SLEEP);
  const st = K.sprayState(s, b); assert.ok(st.ours); assert.equal(st.danger, 'ours'); assert.match(st.why.text, /our own people/);
  no(s, { t: 'spray', id: b.id }, /our own people/);
  // by the lever: refused while ours is there, and it goes off once they are out
  const pull = () => { s.tick += CHEM.gap; const n = F.liveClouds(s).length; cmd(s, { t: 'lever', bId: lever.id, mode: 2 }); step(s, 2); cmd(s, { t: 'lever', bId: lever.id, mode: 1 }); step(s, 2); return F.liveClouds(s).length - n; };
  assert.equal(pull(), 0, 'one of ours in the mist'); assert.ok(!F.fxOf(own, 'sleep'));
  own.x = ctrW(45); own.y = ctrW(45); own.path = null; if (own.job) own.job = null;
  assert.ok(pull() > 0, 'by a lever'); assert.equal(K.loadOf(s, b).left, CHEM.sprays - 1);
  s.tick += CHEM.gap; cmd(s, { t: 'link', bId: b.id, to: plate.id }); firePlate(s, plate.id); assert.equal(K.loadOf(s, b).left, CHEM.sprays - 2, 'by a plate'); cmd(s, { t: 'link', bId: b.id, to: lever.id });
  // a person who means it
  own.x = ctrW(24); own.y = ctrW(24); own.path = null; delete own.hp.mx; delete s.colony.alchw; s.tick += CHEM.gap;
  cmd(s, { t: 'spray', id: b.id, sure: true }); assert.ok(F.fxOf(own, 'sleep')); assert.ok(hasThought(own, 'mix_hurt'), 'and they remember it');
  // fire: never by a lever, by the plain button or by a desk; only held
  delete own.hp.mx; own.x = ctrW(45); own.y = ctrW(45); delete s.colony.alchw; K.stow(s, b, FIRE); s.L.plant[idx(26, 21, Z)] = 0;
  assert.equal(pull(), 0, 'no lever sets a fire'); s.tick += CHEM.gap; no(s, { t: 'spray', id: b.id }, /set the room on fire/); assert.equal(fireCount(s), 0);
  cmd(s, { t: 'spray', id: b.id, sure: true }); assert.ok(F.liveClouds(s).length);
  // what works is told apart from what does not: a blast is no spray
  no(s, { t: 'load', id: b.id, key: BLAST }, /blow the sprayer off/); no(s, { t: 'load', id: b.id, key: SEAL }, /needs a mixture that does something to people/);
});

test('beside a pipe grille it blows out of the other grilles of that pipe', () => {
  const s = scene('NET'); room(s, 20, 20, 28, 28); room(s, 34, 20, 42, 28);
  const b = put(s, 'sprayer', 24, 21); put(s, 'grille', 25, 21); for (let x = 25; x <= 38; x++) PI.setPiece(s, idx(x, 21, Z), 'copper', 0); const far = put(s, 'grille', 38, 22, 2); PI.setPiece(s, idx(38, 22, Z), 'copper', 0);
  const c = person(s, 38, 24), d = person(s, 36, 27); void far; A.learnMix(s, HASTE); K.stow(s, b, HASTE); powered(s, b, 23, 21);
  cmd(s, { t: 'spray', id: b.id }); assert.ok(F.fxOf(c, 'haste'), 'in the other room'); assert.ok(!F.fxOf(d, 'haste'), 'but only by the grille');
});

test('a canister that explodes serves the Blast order: a tile further, never into another room or water, and no fire', () => {
  const dig = (kind, hollow) => {
    const s = scene('ROCK'), z = 1; for (let y = 10; y <= 14; y++) for (let x = 6; x <= 10; x++) s.L.terrain[idx(x, y, z)] = TER.ROUGH;
    if (hollow) for (let y = 9; y <= 15; y++) s.L.terrain[idx(15, y, z)] = TER.ROUGH;
    initRuntime(s);
    const c = person(s, 8, 12, { z }); c.prio[WORK_IDS.indexOf('mine')] = 1; A.learnMix(s, BLAST);
    spawn(s, kind, kind === 'canister' ? BLAST : null, 0, 2, 7, 11, { z });
    const r = designateVertical(s, { kind: 'blast', rect: { x0: 12, y0: 12, x1: 12, y1: 12, z }, add: true }); assert.ok(r.ok !== false, r.reason);
    const rock = () => { let n = 0; for (let y = 8; y <= 16; y++) for (let x = 11; x <= 16; x++) if (s.L.terrain[idx(x, y, z)] !== TER.ROCK) n++; return n; }, was = rock();
    assert.ok(run(s, 6000, () => vdigList(s).length === 0) > 0, `${kind}: the charge went off`);
    assert.equal(fireCount(s), 0); assert.equal(s.items.filter((it) => it && it.k === kind).reduce((n, it) => n + it.n, 0), 1);
    if (hollow) for (const y of [10, 11, 12, 13, 14]) assert.equal(s.L.terrain[idx(14, y, z)], TER.ROCK, 'the wall to the hollow stands');
    return rock() - was;
  };
  const powder = dig('blastcharge'), can = dig('canister'), safe = dig('canister', true);
  assert.equal(powder, 9); assert.ok(can > powder, `${can} tiles`); assert.ok(safe >= 9 && safe < can, `${safe} beside a hollow`);
  console.log(`  powder ${powder} tiles, a canister ${can}, beside a hollow ${safe}`);
});

test('its recipes come from people, papers and beaten foes once the hold knows Chemistry, and never before', () => {
  const s = scene('BOOK', ['alchemy', 'mixtures']), isNew = (k) => k.split('+').some((p) => (BASE[p] || INGREDIENT[p] || {}).age === 2);
  for (let h = 0; h < 200; h++) assert.ok(!isNew(A.bringRecipe(s, h * 2654435761) || ''), 'none before');
  s.tick = H; A.alchHour(s); assert.equal(letters(s, /Chemistry for machines/).length, 0);
  grantTech(s, 'chemistry'); A.alchHour(s); A.alchHour(s);
  const l = letters(s, /Chemistry for machines/); assert.equal(l.length, 1, 'one letter'); assert.match(l[0].data.text, SENTENCE); for (const k of ALCH.start2) assert.ok(A.knows(s, k), k);
  let n = 0; for (let h = 0; h < 200; h++) if (isNew(A.bringRecipe(s, h * 2654435761) || '')) n++; assert.ok(n > 40 && n < 160, `${n} of 200`);
  // a paper about one teaches it
  const key = 'wax+lime+clay', k2 = A.mixKey('wax', ['clay', 'lime']); void key; const book = { k: 'book', name: A.recipeTitle(k2), n: 1 }; assert.equal(A.recipeIn(s, book), k2);
  const plain = scene('BOOK2', ['alchemy', 'mixtures']); assert.equal(A.recipeIn(plain, book), null, 'and nothing to a hold that cannot read it');
  for (const q of A.allMixes().filter((x, i) => i % 97 === 0 && A.mixInfo(x).ings.length === 2)) assert.equal(A.recipeIn(scene === null ? s : s, { k: 'book', name: A.recipeTitle(q) }), A.knows(s, q) ? null : q, q);
});

test('saves and determinism: a loaded hold goes on the same; two alike stay alike; v0.10.3 keys load', async () => {
  const make = () => {
    installSim({ stage: '2', reset: true });
    const s = foundColony({ seed: 'CHEM-SAVE', name: 'Glass Hold' }), c = s.col[0], z = c.z | 0; step(s);
    for (const t of ['alchemy', 'mixtures', 'chemistry']) grantTech(s, t);
    const site = (w, h) => findSite(s, tileOfW(c.x), tileOfW(c.y), w, h, 1), set = (id, w) => { const at = site(w, w); return put(s, id, at[0], at[1], 0, z); };
    const b = set('boiler', 2), y = set('sprayer', 1), t = set('tank', 2);
    for (const k of [CLEAN, HEAL, SEAL]) { A.learnMix(s, k); const at = site(1, 1); spawn(s, 'canister', k, 0, 2, at[0], at[1], { z }); }
    cmd(s, { t: 'load', id: b.id, key: CLEAN }); cmd(s, { t: 'load', id: y.id, key: HEAL }); cmd(s, { t: 'load', id: t.id, key: SEAL, keep: false });
    assert.ok(run(s, 9000, () => K.loadOf(s, y) && K.loadOf(s, b) && K.loadOf(s, t)) > 0, 'settlers load all three'); if (K.loadOf(s, y)) applyCommand(s, { t: 'spray', id: y.id });
    return s;
  };
  const a = make(), b = make(); assert.equal(stateHash(a), stateHash(b)); assert.ok(a.colony.chem.l.filter((e) => e[1]).length >= 2, 'loaded');
  assert.deepEqual(a.colony.chem.l.map((e) => e[0]), a.colony.chem.l.map((e) => e[0]).sort((p, q) => p - q));
  forgetPristine(); const c = loadBlobSync(saveBlobSync(a)); step(a, 1500); step(c, 1500); step(b, 1500); assert.equal(stateHash(a), stateHash(b)); assert.equal(stateHash(c), stateHash(a)); assert.deepEqual(checkState(a), []);
  forgetPristine(); installSim({ stage: '2', reset: true });
  const old = await loadBlob(new Uint8Array(readFileSync(new URL('../fixtures/v16-w14-alch.ecsave', import.meta.url)))), book = A.bookOf(old); assert.ok(book.length > 4);
  for (const k of book) { const m = A.mixInfo(k); assert.equal(m.key, k); assert.equal(m.tools.length, 0); } step(old, 700); assert.equal(old.colony.chem, undefined, 'nothing is written in a hold that loads nothing'); assert.deepEqual(A.bookOf(old), book);
});

test('budget: ten loaded machines, a filter and a sprayer cost next to nothing; a hold with none, nothing', () => {
  const s = scene('FAST'); room(s, 20, 20, 32, 30);
  const L = [['boiler', 40, 20, CLEAN], ['boiler', 44, 20, CLEAN], ['tank', 48, 20, SEAL], ['cistern', 52, 20, PURE], ['well', 40, 26, PURE], ['chiller', 44, 26, COOL], ['ventshaft', 48, 26, FILTER], ['bellowsfan', 22, 22, FILTER], ['heat_vent', 21, 24, FILTER], ['sprayer', 26, 21, SLEEP]].map(([d, x, y, k]) => { const b = put(s, d, x, y); A.learnMix(s, k); K.stow(s, b, k); return b; });
  for (let k = 0; k < 20; k++) person(s, 22 + (k % 8), 23 + ((k / 8) | 0));
  G.addGas(s, idx(25, 25, Z), 'smoke', 9000);
  const time = (n, f) => { for (let k = 0; k < 200; k++) f(k); const t = performance.now(); for (let k = 0; k < n; k++) f(k); return (performance.now() - t) / n; };
  const sys = time(6000, () => { s.tick++; K.chemSystem(s); }), reads = time(3000, () => { for (const b of L) { K.chemPct(s, b, 'fuel'); K.chemPct(s, b, 'coolant'); } }), look = time(500, () => { s.tick++; const q = K.sprayState(s, L[9]); void q.on; void q.words; }), full = time(300, () => { s.tick++; void K.sprayState(s, L[9]).ours; });
  assert.ok(sys < 0.05 && reads < 0.2 && look < 0.2 && full < 2, `${sys} ${reads} ${look} ${full}`);
  console.log(`  the tick ${(sys * 1000).toFixed(2)} us, 20 reads ${(reads * 1000).toFixed(1)} us, a sprayer's card ${(look * 1000).toFixed(1)} us, with who stands there ${(full * 1000).toFixed(1)} us`);
});
