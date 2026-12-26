// v0.10.3 ship test: alchemy end to end, in real holds, by the commands the screen sends.
//   node --test tools/tests/ship103.test.mjs
// Oracle: (a) a hold that learns Mixtures builds the bench from wood and blocks, makes the healing flasks the bench offers, a
// squad carries them, and in a raid throws them at its own wounded, who stop bleeding and get up; (b) an arrow from a bow turns
// a raider into a small harmless animal, and it is itself again when the time is up; (c) a stonethrower's exploding vessel hurts
// a whole group of foes and breaks a wall, and lights nothing; (d) an untried mixture is made once, told in one letter, and is in
// the book; (e) a harmful flask stays in the hand while a friend stands there, and flies when they have gone; (f) each of these
// saved half way and loaded goes on to the same hash. Every mixture by every delivery is walked from the bench to its use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { installSim, foundColony, findSite } from '../../js/game/core/setup.js';
import { step } from '../../js/game/core/sim.js';
import { stateHash, checkState } from '../../js/game/core/state.js';
import { applyCommand, validateCommand } from '../../js/game/core/commands.js';
import { saveBlob, loadBlob, forgetPristine } from '../../js/game/save/colonysave.js';
import * as FLAGS from '../../js/game/core/flags.js';
import { def, all } from '../../js/game/core/content.js';
import { addBuilding, removeBuilding } from '../../js/game/core/apply.js';
import { idx, TER, W, H, ctrW, tileOfW } from '../../js/game/core/grid.js';
import { FIX, WORK_IDS, SKILL_IDS } from '../../js/game/core/schema.js';
import { grantTech, hasTech } from '../../js/game/colony/research.js';
import { setTerrain } from '../../js/game/world/terrain.js';
import { fireCount } from '../../js/game/world/fire.js';
import { spawn } from '../../js/game/work/items.js';
import { END } from '../../js/game/work/jobs.js';
import { endJob } from '../../js/game/work/reserve.js';
import { billWanted } from '../../js/game/work/bills.js';
import { bleedRate, damage } from '../../js/game/people/health.js';
import { storyteller, raidplan } from '../../js/game/threat/index.js';
import * as MIX from '../../js/game/colony/alchemy.js';
import * as F from '../../js/game/threat/alchfight.js';
import { DELIVERY, ASPECT } from '../../js/data/alchemy.js';
import { GUIDE } from '../../js/data/text/guide.js';
import { WHATSNEW_TEXT } from '../../js/data/text/help.js';
import { DECK } from '../../js/ui/intros.js';

const send = (s, c) => { const r = applyCommand(s, c); assert.ok(r.ok, `${JSON.stringify(c)}: ${r.reason}`); return r; };
const hold = (seed) => { installSim({ stage: '2', reset: true, checks: true }); const s = foundColony({ seed, name: 'Ship Hold' }); s.st.queue.length = 0; for (const id of ['herbalism', 'mixtures', 'masonry']) grantTech(s, id); step(s, 600); s.st.queue.length = 0; return s; };
const clone = async (s) => { forgetPristine(); const b = await loadBlob(await saveBlob(s)); assert.equal(stateHash(b), stateHash(s), 'as saved'); return b; };
/** A flat bare field of 25 x 25 tiles that cannot burn; its centre tile. */
function field(s, R = 12) {
  const cx = (W >> 1) + 20, cy = (H >> 1) + 20;
  for (let y = cy - R; y <= cy + R; y++) for (let x = cx - R; x <= cx + R; x++) {
    const i = idx(x, y, 0), b = s.rt.occ[i] >= 0 ? s.bld[s.rt.occ[i]] : null;
    if (b) removeBuilding(s, b, false);
    s.L.plant[i] = 0; if (s.L.growth) s.L.growth[i] = 0; s.L.floor[i] = 0; s.L.roof[i] = 0; setTerrain(s, i, TER.DIRT);
  }
  return [cx, cy];
}
const put = (e, x, y) => { e.x = ctrW(x); e.y = ctrW(y); e.z = 0; e.path = null; if (e.st && e.st.net) e.st.net = null; return e; };
/** A real raid on the map (its foes come in at the edge and are then stood where the story wants them). */
function raid(s, kinds, hp) {
  const e = storyteller.scheduleIncident(s, 'reaver_raid', s.tick, s.tick + 60);
  let sd = 'w', i = raidplan.edgeTile(s, sd);
  for (const x of ['s', 'e', 'n']) if (i === null) { sd = x; i = raidplan.edgeTile(s, x); }
  e.plan = { pts: 100, edge: { side: sd, i }, goal: 'core', members: kinds, nem: null };
  step(s, e.arriveTick + 1 - s.tick);
  assert.equal(s.foes.length, kinds.length, 'the raid came');
  if (hp) for (const f of s.foes) f.hp = { hp, max: hp };
  return s.foes.slice();
}
const free = (s) => s.col.forEach((c) => { if (c.job) endJob(s, c, END.CANCEL); });
const count = (s, k, m) => s.items.reduce((n, it) => n + (it && it.k === k && it.m === m ? it.n : 0), 0);
const near = (s, k, n, m = null) => spawn(s, k, m, 0, n, tileOfW(s.col[0].x) + 1, tileOfW(s.col[0].y) + 1, { z: s.col[0].z | 0 });
/** Builds and works the bench as the screen does: place, wait for the builders, one bill. */
function benchBy(s, bill, goal) {
  const c = s.col[0], p = findSite(s, tileOfW(c.x), tileOfW(c.y), 2, 1, 1);
  const care = WORK_IDS.indexOf('care'), con = WORK_IDS.indexOf('build'), haul = WORK_IDS.indexOf('haul');
  assert.ok(care >= 0 && con >= 0 && haul >= 0);
  for (const q of s.col) { q.prio.fill(0); q.prio[con] = 1; q.prio[haul] = 2; q.prio[care] = 1; q.sched.fill(1); }
  const id = send(s, { t: 'place', def: 'alchemist', x: p[0], y: p[1], rot: 0, z: 0 }).id;
  const feed = (n, until) => { let k = 0; for (; k < n && !until(); k++) { for (const q of s.col) q.need.fill(9000); step(s, 1); } return until(); };
  assert.ok(feed(12000, () => s.bld[id] && s.bld[id].st === 'done'), 'the builders finish it: wood and stone blocks, no glass');
  send(s, { t: 'bill', op: 'add', bId: id, bill });
  assert.ok(feed(12000, goal), 'and it is worked');
  return s.bld[id];
}
/** Both on, tick for tick; the script `each` works on either. */
function both(a, b, n, each, until = () => false) {
  let k = 0;
  for (; k < n && !until(a); k++) { each(a); each(b); step(a, 1); step(b, 1); if (k % 50 === 0) assert.equal(stateHash(b), stateHash(a), `tick ${a.tick}`); }
  assert.equal(stateHash(b), stateHash(a));
  return k;
}

test('(a) healing flasks: built, made, carried by a squad and thrown at its own wounded in a raid, who get up', async () => {
  const s = hold('SHIP-A');
  for (const [k, n, m] of [['wood', 60], ['block', 30, 'granite'], ['jar', 10], ['honey', 20], ['herbs', 20]]) near(s, k, n, m || null);
  const key = MIX.bestFor(s, 'heal', 'flask'), can = MIX.canMake(s, 'flask', key);
  assert.ok(key && can.ok && MIX.mixInfo(key).good, `the bench offers ${key}: ${can.why}`);
  benchBy(s, MIX.mixBill('flask', key, 3), () => count(s, 'flask', key) >= 6);
  const [medic, hurt, third] = s.col;
  for (const c of [medic, hurt, third]) send(s, { t: 'squad', id: 1, add: [c.id] });
  send(s, { t: 'squad', id: 1, uniform: { flask: key } });
  send(s, { t: 'alert', level: 'muster' });
  for (let k = 0; k < 2500 && ![medic, hurt].every((c) => c.gear && c.gear.flask); k++) { for (const q of s.col) q.need.fill(9000); step(s, 1); }
  assert.ok(medic.gear.flask && medic.gear.flask.m === key, 'they fetch what their kit says');
  // the raid
  const at = field(s), foes = raid(s, ['reaver_club', 'reaver_club'], 4000);
  free(s); s.col.forEach((c, k) => put(c, at[0] - 11, at[1] - 11 + 2 * k));
  for (const c of [medic, hurt]) if (!c.drafted) send(s, { t: 'draft', colIds: [c.id], on: true });
  put(medic, at[0] - 4, at[1]); put(hurt, at[0], at[1]); delete hurt.gear.flask;
  damage(s, hurt, 4, 'cut', 26, foes[0]); damage(s, hurt, 5, 'cut', 24, foes[0]); hurt.hp.blood = 45 * FIX;
  const stay = (q) => q.foes.forEach((f, k) => put(f, at[0] + 9, at[1] + 7 + k));
  const n0 = medic.gear.flask.n, who = hurt.id;
  let flown = false;
  for (let k = 0; k < 200 && !flown; k++) { stay(s); step(s, 1); flown = F.shots(s).length > 0; }
  assert.ok(flown && medic.gear.flask.n === n0 - 1, 'thrown without an order');
  const down0 = hurt.hp.down, b = await clone(s);   // saved with the flask in the air
  both(s, b, 300, stay);
  assert.equal(bleedRate(hurt), 0, 'the bleeding stops'); assert.ok(hurt.hp.blood > 45 * FIX && !hurt.hp.down, `on their feet (down before: ${down0})`);
  assert.ok(F.effectsOn(b.col.find((c) => c.id === who)).some((x) => x.aspect === 'heal'));
  assert.ok(!foes.some((f) => F.effectsOn(f).length), 'and no foe had any of it'); assert.deepEqual(checkState(s), []);
});

test('(b) polymorph arrows: a raider is a small animal for a while, harms nobody, and is itself again', async () => {
  const s = hold('SHIP-B'), at = field(s), key = 'oil+gem.amber', [c] = s.col;
  MIX.learnMix(s, key);
  assert.equal(MIX.mixInfo(key).effects[0].aspect, 'change'); assert.equal(MIX.whyNot('coated', key), null);
  near(s, 'coated', 20, key);
  send(s, { t: 'squad', id: 1, add: [c.id] }); send(s, { t: 'squad', id: 1, uniform: { coat: key } }); send(s, { t: 'alert', level: 'muster' });
  for (let k = 0; k < 2500 && !(c.gear && c.gear.coat); k++) { for (const q of s.col) q.need.fill(9000); step(s, 1); }
  assert.ok(c.gear.coat && c.gear.coat.m === key, 'fetched for the kit');
  const [foe] = raid(s, ['reaver_club'], 190);
  free(s); s.col.forEach((q, k) => put(q, at[0] - 11, at[1] - 11 + 2 * k));
  if (!c.drafted) send(s, { t: 'draft', colIds: [c.id], on: true });
  c.gear.slots.weapon = { k: 'longbow', q: 2, n: 1, hp: 100 }; c.sk[SKILL_IDS.indexOf('archery')][0] = 20;
  const cid = c.id, stand = (q) => { const f = q.foes[0], w = q.col.find((x) => x.id === cid); put(w, at[0] - 5, at[1]); if (!F.isChanged(f)) put(f, at[0], at[1]); };
  for (let k = 0; k < 1500 && !F.isChanged(foe); k++) { stand(s); step(s, 1); }
  assert.ok(F.isChanged(foe), 'an arrow turns it'); assert.ok(['hare', 'hen', 'frog', 'piglet'].includes(F.formOf(foe)));
  const hp = foe.hp.hp, max = foe.hp.max, left = F.effectsOn(foe)[0].until - s.tick;
  for (const q of s.col) if (q.drafted) send(s, { t: 'draft', colIds: [q.id], on: false });   // they let it be
  send(s, { t: 'alert', level: 'peace' }); free(s); s.col.forEach((q, k) => put(q, at[0] - 11, at[1] - 11 + 2 * k));
  const blood = s.col.map((q) => q.hp.blood), b = await clone(s);   // saved as a hare
  const away = (q) => { q.col.forEach((x, k) => { if (x.drafted) x.drafted = false; put(x, at[0] - 11, at[1] - 11 + 2 * k); }); };
  both(s, b, left - 2, away);
  assert.ok(F.isChanged(foe) && F.isChanged(b.foes[0]), `still a ${F.formOf(foe)}`); assert.ok(s.col.every((q, k) => q.hp.blood >= blood[k]), 'it hurt nobody');
  both(s, b, 10, away);
  assert.ok(!F.isChanged(foe) && F.formOf(foe) === null && s.foes.includes(foe), 'itself again');
  assert.ok(foe.hp.max === max && foe.hp.hp <= hp && foe.kind === 'reaver_club' && foe.hp.mx === undefined); assert.deepEqual(checkState(s), []);
});

test('(c) an exploding vessel: a stonethrower breaks a group of foes and a wall, and nothing burns', async () => {
  const s = hold('SHIP-C'), at = field(s), key = 'ember+saltpetre';
  MIX.learnMix(s, key); grantTech(s, 'siegecraft');
  assert.equal(MIX.mixInfo(key).lights, false);
  // boards, straw and a timber wall beside them: if a blast could light anything, it would light this
  const crew = s.col.slice(0, 3), b0 = addBuilding(s, 'stonethrower', at[0] - 8, at[1], 0, null, { st: 'done' });
  const wall = addBuilding(s, 'wall', at[0] + 3, at[1], 0, 'pine', { st: 'done' }), wall2 = addBuilding(s, 'wall', at[0] + 3, at[1] + 1, 0, 'granite', { st: 'done' }), h0 = wall2.hp;
  spawn(s, 'wood', 'pine', 0, 30, at[0] + 2, at[1] + 2, { z: 0 });
  spawn(s, 'vessel', key, 0, 4, b0.x + 1, b0.y + 3, { z: 0 });
  assert.match(applyCommand(s, { t: 'engineLoad', bId: b0.id, mix: 'water+herbs' }).reason, /flask/i, 'healing is refused in words');
  send(s, { t: 'engineLoad', bId: b0.id, mix: key });
  const foes = raid(s, ['reaver_club', 'reaver_club', 'reaver_club', 'reaver_club'], 600), ids = crew.map((c) => c.id);
  free(s); s.col.forEach((c, k) => put(c, at[0] - 11, at[1] - 11 + 2 * k));
  crew.forEach((c, k) => { if (!c.drafted) send(s, { t: 'draft', colIds: [c.id], on: true }); c.sk[SKILL_IDS.indexOf('archery')][0] = 20; });
  const stand = (q) => { ids.forEach((id, k) => put(q.col.find((c) => c.id === id), at[0] - 9, at[1] + k)); q.foes.forEach((f, k) => put(f, at[0] + 1 + (k & 1), at[1] + (k >> 1))); };
  let flying = false;
  for (let k = 0; k < 4000 && !flying; k++) { stand(s); step(s, 1); flying = F.shots(s).some((f) => f.how === 'siege'); }
  assert.ok(flying, 'the crew throws the vessel');
  const b = await clone(s);   // saved while it is in the air
  both(s, b, 1200, (q) => { stand(q); assert.equal(fireCount(q), 0, 'nothing burns'); }, (q) => !q.bld[wall.id] && q.foes.every((f) => f.hp.hp < 560));
  assert.ok(s.foes.length < 4 || s.foes.every((f) => f.hp.hp < 560), `all of them hurt: ${s.foes.map((f) => f.hp.hp)}`);
  assert.ok(!s.bld[wall.id], 'the timber wall is gone'); assert.ok(!s.bld[wall2.id] || s.bld[wall2.id].hp < h0, 'and the stone one cracked');
  assert.equal(fireCount(s), 0); assert.ok(crew.every((c) => !c.hp.wounds.length), 'nobody of ours'); assert.deepEqual(checkState(s), []);
});

test('(d) an untried mixture: a hint, one flask, one letter, and it is in the book for good', async () => {
  const s = hold('SHIP-D'), key = 'water+honey+dimroot';
  for (const [k, n, m] of [['wood', 60], ['block', 30, 'granite'], ['jar', 10], ['honey', 20], ['dimroot', 20]]) near(s, k, n, m || null);
  assert.equal(MIX.knows(s, key), false); assert.match(MIX.hintOf(s, 'water', ['honey', 'dimroot']), /something new/);
  assert.match(MIX.canMake(s, 'potion', key).why, /Try it once/); const first = MIX.canMake(s, 'flask', key); assert.ok(first.ok && first.first);
  const b = benchBy(s, MIX.mixBill('flask', key, 1), () => s.col.some((c) => c.job && c.job.toils[c.job.i] && c.job.toils[c.job.i].t === 'craft' && c.job.toils[c.job.i].mix === key));
  const two = await clone(s);   // saved while it simmers
  both(s, two, 4000, (q) => { for (const c of q.col) c.need.fill(9000); }, (q) => MIX.knows(q, key));
  assert.ok(MIX.knows(s, key)); assert.equal(MIX.bookOf(s)[0], key); assert.ok(count(s, 'flask', key) >= 2);
  const l = s.rt.events.filter((e) => e.name === 'letter' && /^New mixture/.test(e.data.title || '')); assert.equal(l.length, 1, 'one letter'); assert.match(l[0].data.title + l[0].data.text, /deep rest.*dimroot.*in water\..*recipe book/i);
  assert.ok(MIX.canMake(s, 'potion', key).why === null || /^Needs/.test(MIX.canMake(s, 'potion', key).why), 'now it may be a potion too'); assert.equal(billWanted(s, b.bills[0]), false);
});

test('(e) a harmful flask is kept while a friend stands there, and thrown when they are gone', async () => {
  const s = hold('SHIP-E'), at = field(s), key = 'spirit+dimroot', [c, friend] = s.col;
  MIX.learnMix(s, key); assert.ok(MIX.mixInfo(key).harms);
  const foes = raid(s, ['reaver_club', 'reaver_club'], 4000);
  free(s); s.col.forEach((q, k) => put(q, at[0] - 11, at[1] - 11 + 2 * k));
  for (const q of [c, friend]) if (!q.drafted) send(s, { t: 'draft', colIds: [q.id], on: true });
  c.gear.flask = { k: 'flask', m: key, q: 0, n: 2, hp: 100, age: 0, name: null, maker: null };
  const stand = (d) => (q) => { put(q.col.find((x) => x.id === c.id), at[0] - 4, at[1]); const w = q.col.find((x) => x.id === friend.id); put(w, at[0] + d, at[1] + 1); w.hp.blood = 100 * FIX; w.hp.down = false; w.hp.wounds.length = 0; q.foes.forEach((f, k) => put(f, at[0] + 1, at[1] + k)); };
  const b = await clone(s), mid = both(s, b, 400, stand(2));
  assert.equal(mid, 400); assert.equal(c.gear.flask.n, 2, 'both still in the hand'); assert.equal(F.shots(s).length + F.liveClouds(s).length, 0);
  const b2 = await clone(s);
  both(s, b2, 200, stand(-9), (q) => foes.every((f) => F.heldMix(f)));
  assert.ok(foes.every((f) => F.heldMix(f)), 'both asleep'); assert.equal(c.gear.flask.n, 1); assert.ok(!F.effectsOn(friend).length && !F.effectsOn(c).length);
});

test('every mixture in every delivery, from the bench to its use: it works, or says why in a sentence', () => {
  const s = hold('SHIP-W'), at = field(s), [foe] = raid(s, ['reaver_club'], 30000), c = s.col[0], HOW = { potion: 'drink', flask: 'throw', coated: 'shot', vessel: 'siege' };
  const p = findSite(s, tileOfW(c.x), tileOfW(c.y), 2, 1, 1), bench = addBuilding(s, 'alchemist', p[0], p[1], 0, null, { st: 'done' });
  put(foe, at[0], at[1]);
  let ok = 0, no = 0;
  for (const key of MIX.allMixes(1)) {   // the first age; every mixture of both, canisters and machines: chemistry.test.mjs
    MIX.learnMix(s, key);
    for (const d of Object.keys(HOW)) {
      const can = MIX.canMake(s, d, key), how = HOW[d], bill = MIX.mixBill(d, key, 1);
      assert.equal(validateCommand(s, { t: 'bill', op: 'add', bId: bench.id, bill }) || null, null, `${d} ${key}`);
      assert.equal(billWanted(s, { id: 1, ...bill }), !can.never, `${d} ${key}: the bench ${can.never ? 'will not start it' : 'would make it'}`);
      foe.hp = { hp: 30000, max: 30000 }; delete c.hp.mx; delete s.colony.alchw;
      const r = F.useMix(s, key, how === 'drink' ? { how, by: c } : how === 'shot' ? { how, by: c, target: foe } : { how, by: c, at: { x: at[0], y: at[1], z: 0 } });
      assert.equal(r.ok, !can.never, `${d} ${key}: bench and use agree`);
      if (!r.ok) { no++; assert.equal(r.why, can.why); assert.match(r.why, /^[A-Z][^{}_]{10,}[.!]$/, `${d} ${key}: ${r.why}`); continue; }
      ok++;
      if (how === 'throw' || how === 'siege') { F.shots(s)[0].t1 = s.tick; F.mixSystem(s); }
      assert.ok(F.effectsOn(how === 'drink' ? c : foe).length || F.liveClouds(s).length || foe.hp.hp < 30000, `${key} ${how} did something`);
      if (!MIX.mixInfo(key).lights) assert.equal(fireCount(s), 0, `${key} ${how} lit something`);
    }
  }
  console.log(`  ${ok} work, ${no} say why`); assert.equal(ok + no, MIX.allMixes(1).length * 4);
});

test('ALCH2 ships on, its switches are gone; an old hold that knows Alchemy knows Mixtures; the Guide\'s links hold', () => {
  assert.equal(FLAGS.ALCH2, true); assert.equal(FLAGS.setAlch2, undefined); assert.equal(FLAGS.alch2On, undefined);
  installSim({ stage: '2', reset: true }); const s = foundColony({ seed: 'SHIP-OLD', name: 'Old Hold' });
  grantTech(s, 'alchemy'); s.know && s.know.t; step(s, 601); assert.ok(hasTech(s, 'mixtures')); assert.ok(MIX.bookOf(s).length >= 4);
  assert.equal(all('tech')[59].id, 'mixtures', 'its bit is the last one');
  for (const id of ['rule.alchemy', 'rule.concoctions']) { const a = GUIDE.articles.find((x) => x.id === id); assert.ok(a, id); for (const k of a.see || []) assert.ok(k.startsWith('structure.') ? def('structure', k.slice(10)) : GUIDE.articles.some((x) => x.id === k), `${id} -> ${k}`); }
  for (const a of Object.keys(ASPECT).filter((x) => !ASPECT[x].age)) for (const d of Object.keys(DELIVERY).filter((x) => !DELIVERY[x].age)) assert.ok(MIX.allMixes(1).some((k) => { const m = MIX.mixInfo(k); return m.effects.length && m.effects[0].aspect === a && !MIX.whyNot(d, k); }) || ['potion', 'coated', 'vessel'].includes(d), `${a} by ${d}`);
});

test('What is new: four cards of v0.10.3', () => {
  const set = DECK.filter((c) => c.set === 'v0103').map((c) => c.id);
  assert.deepEqual(set, ['mix103', 'use103', 'try103', 'older103']);
  for (const id of set) { const x = WHATSNEW_TEXT.cards[id]; assert.ok(x && x.title && x.how.length > 60 && x.how.length <= 260, `${id}: ${x && x.how.length}`); }
});

const FX = new URL('../fixtures/v16-w14-alch.json', import.meta.url);
test('W14-SHIP fixture v16-w14-alch: a real v0.10.3 hold with a recipe book, flasks and a loaded engine loads and plays on', { skip: !existsSync(FX) && 'no fixture yet' }, async () => {
  const j = JSON.parse(readFileSync(FX, 'utf8'));
  installSim({ stage: '2' }); forgetPristine();
  const s = await loadBlob(new Uint8Array(readFileSync(new URL('../fixtures/v16-w14-alch.ecsave', import.meta.url))));
  assert.equal(stateHash(s), j.hashAtSave);
  assert.ok(MIX.bookOf(s).length > 4, 'a book'); assert.ok(s.items.some((it) => it && MIX.mixOf(it)), 'mixtures in stock');
  step(s, 600); assert.deepEqual(checkState(s), []);
  const b = await clone(s); step(s, 300); step(b, 300); assert.equal(stateHash(b), stateHash(s));
});
