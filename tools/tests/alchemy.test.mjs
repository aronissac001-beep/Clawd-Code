// Mixtures (v0.10.3 MIX; js/data/alchemy.js, js/game/colony/alchemy.js; docs/SYSTEMS-V10.md, Alchemy).
// Oracles: every base with one or two ingredients has a name, a plain sentence and sane numbers, and no two named pairs read
// the same; the owner's three examples exist and can be made; a use that makes no sense says why; a bill of a mixture is
// fetched, made, counted and kept like any other; trying one teaches it once, in one letter; opposites spoil and never come
// back; people, books and beaten foes bring recipes; a hold that knows Alchemy knows Mixtures; it all survives a save; the
// same hold twice gives the same bytes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, findSite } from '../../js/game/core/setup.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { applyCommand, validateCommand } from '../../js/game/core/commands.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { tick } from '../../js/game/core/sim.js';
import { idx } from '../../js/game/core/grid.js';
import { SKILL_IDS, WORK_IDS } from '../../js/game/core/schema.js';
import { stateHash } from '../../js/game/core/state.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { all, def } from '../../js/game/core/content.js';
import { spawn, forEachItem, totalsMat, inStockpile } from '../../js/game/work/items.js';
import { billWanted, untilStock, billInputs, untilProduct } from '../../js/game/work/bills.js';
import { reachableFrom } from '../../js/game/work/windex.js';
import { hasTech, learn, grantTech } from '../../js/game/colony/research.js';
import { buyPrice, sellPrice } from '../../js/game/colony/trade.js';
import * as T from '../../js/game/colony/trade.js';
import * as KS from '../../js/game/colony/knowsources.js';
import { generateColonist } from '../../js/game/people/colonists.js';
import { ASPECT, BASE, INGREDIENT, PAIR, OPPOSITES, DELIVERY, ALCH } from '../../js/data/alchemy.js';
import * as A from '../../js/game/colony/alchemy.js';

const G = (n) => 'gem.' + n;
const hold = (seed = 'MIX1') => { installSim({ stage: '2', reset: true, checks: true }); return foundColony({ seed, name: 'Test Hold' }); };
const letters = (s, from = 0) => s.rt.events.filter((e) => e.name === 'letter' && e.tick >= from && /mixture|recipe|nothing|can mix/i.test(e.data.title || ''));
/** A hold with Mixtures, its bench and a healer whose only work is care. */
function bench(seed) {
  const s = hold(seed);
  for (const t of ['herbalism', 'mixtures']) grantTech(s, t);
  const c0 = s.col[0], at = findSite(s, c0.x >> 5, c0.y >> 5, 2, 1, 1), b = addBuilding(s, 'alchemist', at[0], at[1], 0, null);
  completeBuilding(s, b);
  b.bills.length = 0;
  const care = WORK_IDS.indexOf('care');
  for (const c of s.col) { c.prio.fill(0); if (c === c0) c.prio[care] = 1; c.sched.fill(1); }
  c0.sk[SKILL_IDS.indexOf('medicine')][0] = 0;
  A.alchHour(s);
  const put = (k, n, m = null) => spawn(s, k, m, 0, n, at[0] + 1, at[1] + 2, { z: 0 });
  const run = (n, until = () => false) => { for (let i = 0; i < n; i++) { for (const c of s.col) c.need.fill(9000); tick(s); if (until()) return i; } return -1; };
  return { s, b, c: c0, put, run };
}
const send = (s, b, bill) => applyCommand(s, { t: 'bill', op: 'add', bId: b.id, bill });
/** A stack on a stockpile tile (what the stores count); a new zone when the hold has no free one. */
function spawnStored(s, k, n, m = null) {
  const c = s.col[0], x = c.x >> 5, y = c.y >> 5, z = c.z | 0;
  for (let r = 1; r < 12; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const i = idx(x + dx, y + dy, z);
    if (s.rt.itemAt[i] >= 0 || !reachableFrom(s, c, i)) continue;
    if (!inStockpile(s, i)) { if (!applyCommand(s, { t: 'zone', op: 'new', type: 'stockpile', rect: { x0: x + dx, y0: y + dy, x1: x + dx, y1: y + dy, z } }).ok) continue; tick(s); if (!inStockpile(s, i)) continue; }
    return spawn(s, k, m, 0, n, x + dx, y + dy, { z });
  }
  return null;
}
const count = (s, k, m) => { let n = 0; forEachItem(s, (it) => { if (it.k === k && it.m === m) n += it.n; }); return n; };

// ---- the rows ---------------------------------------------------------------------------------------------------------------
test('data: 5 bases, 16 to 22 ingredients, 35 to 50 named pairs, every aspect has a source, every row a real item', () => {
  const old = (r) => !r.age, I = Object.values(INGREDIENT), first = PAIR.filter((p) => p.ab.every((a) => old(ASPECT[a])));   // the second age has bounds of its own: chemistry.test.mjs
  assert.equal(Object.values(BASE).filter(old).length, 5);
  assert.ok(I.filter(old).length >= 16 && I.filter(old).length <= 22, `${I.filter(old).length} ingredients`);
  assert.ok(first.length >= 35 && first.length <= 50, `${first.length} named pairs`);
  for (const r of [...I, ...Object.values(BASE).filter((b) => b.k)]) { assert.ok(def('item', r.k), r.k); if (r.m) assert.ok(def('material', r.m), r.m); assert.ok(r.n > 0 && r.n <= def('item', r.k).stack, r.id); }
  for (const a of Object.keys(ASPECT)) assert.ok(I.some((r) => r.aspect === a), `${a} has a source`);
  // each aspect has one that needs no rare gem and no goods of the late eras
  for (const a of Object.keys(ASPECT)) assert.ok(I.some((r) => r.aspect === a && r.k !== 'gem' && !['acid', 'saltpetre'].includes(r.k)), `${a} has a common source`);
  assert.ok(Object.values(BASE).some((b) => !b.k), 'one base is free');
  const ab = PAIR.map((p) => p.ab.slice().sort().join('/')), no = OPPOSITES.map((o) => [o[0], o[1]].sort().join('/'));
  assert.equal(new Set([...ab, ...no]).size, ab.length + no.length, 'no pair twice, none both named and opposite');
  assert.equal(new Set(PAIR.map((p) => p.name)).size, PAIR.length); assert.equal(new Set(PAIR.map((p) => p.does || p.tool)).size, PAIR.length);
});

test('every base with one or two ingredients: a name, a plain sentence, sane numbers', () => {
  const L = A.allMixes(), byName = new Map(), pairs = new Map();
  const ings = Object.keys(INGREDIENT);
  let n = 0, spoils = 0;
  for (const b of Object.keys(BASE)) for (let i = 0; i < ings.length; i++) for (let j = i; j < ings.length; j++) {
    const key = A.mixKey(b, j === i ? [ings[i]] : [ings[j], ings[i]]), m = A.mixInfo(key);
    n++;
    assert.ok(L.includes(key)); assert.equal(m.key, key); assert.equal(A.mixInfo([b, ...m.ings.slice().reverse()].join('+')).key, key);
    assert.match(m.name, /^[A-Z][A-Za-z' -]{4,44}$/, key);
    assert.match(m.words, /^[A-Z][^{}]{12,180}\.$/, key); assert.ok(!/undefined|null/.test(m.words + m.name), key);
    assert.ok(A.hintOf(null, b, m.ings).length > 10, key);
    if (m.spoils) { spoils++; assert.equal(m.effects.length, 0); assert.ok(m.why); continue; }
    assert.equal(m.why, null); assert.ok(m.effects.length >= 1 && m.effects.length <= 2, key);
    for (const e of m.effects) {
      assert.ok(ASPECT[e.aspect]); assert.ok(e.strength >= 1 && e.strength <= 5 && Number.isInteger(e.strength), key);
      assert.ok(Number.isInteger(e.ticks) && e.ticks >= 0 && e.ticks <= (ASPECT[e.aspect].side === 'tool' ? 3 * 144000 : 14400), `${key} ${e.ticks}`); assert.ok(e.radius >= 1 && e.radius <= 3, key);
      assert.equal(e.ticks === 0, e.aspect === 'blast', key);
    }
    assert.ok(!(m.good && m.harms)); assert.equal(m.lights, m.effects.some((e) => e.aspect === 'fire'), 'only a mixture made to burn burns');
    if (m.lights) assert.ok(!['water', 'brine'].includes(b), key);
    for (const d of Object.keys(DELIVERY)) { const say = A.mixSay(key, d); assert.ok((m.does ? say.startsWith(DELIVERY[d].who) : say === m.words) && say.length < 200, say); const w = A.whyNot(d, key); assert.ok(w === null || /^[A-Z].*\.$/.test(w)); }
    assert.equal(A.whyNot('flask', key) === null, m.tools.length < m.effects.length, `${key}: a flask takes anything that does something to people`);
    // the same name is the same thing at the same strength of its first effect
    const what = m.effects.map((e) => e.aspect).join('/') + m.effects[0].strength + b;
    if (byName.has(m.name)) assert.equal(byName.get(m.name), what, m.name); else byName.set(m.name, what);
    if (m.pair) { const q = pairs.get(m.pair) || new Set(); q.add(m.words.split(',')[0]); pairs.set(m.pair, q); }
  }
  assert.equal(n, L.length); assert.ok(n - spoils > 1000, `${n - spoils} mixtures that do something`);
  assert.equal(pairs.size, PAIR.length, 'every named pair can be made');
  const said = [...pairs.values()].flatMap((q) => [...q]); assert.equal(new Set(said).size, said.length, 'no two named pairs read the same');
  console.log(`  ${n} mixtures: ${n - spoils} work, ${spoils} spoil; ${PAIR.length} named pairs; ${byName.size} names`);
});

test('the rules: the same aspect is stronger, a plain pair weaker, opposites spoil, water drowns fire, bad keys are nothing', () => {
  const st = (k, a) => A.mixInfo(k).effects.find((e) => e.aspect === a).strength;
  assert.ok(st('water+herbs+honey', 'heal') > st('water+honey', 'heal'));
  assert.ok(st('oil+acid+glowcap', 'acid') < st('oil+acid', 'acid'));
  assert.ok(st('spirit+honey', 'heal') > st('water+honey', 'heal')); assert.ok(A.mixInfo('water+honey').effects[0].ticks > A.mixInfo('spirit+honey').effects[0].ticks);
  for (const [a, b] of OPPOSITES) { const I = Object.values(INGREDIENT), k = A.mixKey('oil', [I.find((x) => x.aspect === a).id, I.find((x) => x.aspect === b).id]); assert.ok(A.mixInfo(k).spoils, k); }
  assert.ok(A.mixInfo('water+coal').spoils && A.mixInfo('water+charcoal').spoils && !A.mixInfo('oil+charcoal').spoils);
  assert.equal(A.mixInfo('water+honey+coal').effects.length, 1);
  for (const k of [null, 'water', 'water+', 'mud+herbs', 'water+herbs+herbs', 'water+herbs+honey+salt', 'granite']) assert.equal(A.mixInfo(k), null, String(k));
  assert.equal(A.mixKey('oil', [G('garnet'), 'glowcap']), 'oil+glowcap+gem.garnet');
});

test('the owner\'s three: an explosive siege vessel, a healing flask, polymorph arrows; and why a drink does not explode', () => {
  const boom = A.mixInfo('ember+coal'), mend = A.mixInfo('water+honey'), hare = A.mixInfo(A.mixKey('spirit', [G('amber')]));
  assert.equal(boom.effects[0].aspect, 'blast'); assert.equal(boom.lights, false, 'a blast lights nothing'); assert.equal(A.whyNot('vessel', boom.key), null);
  assert.ok(mend.good); assert.equal(A.whyNot('flask', mend.key), null);
  assert.equal(hare.effects[0].aspect, 'change'); assert.equal(A.whyNot('coated', hare.key), null);
  assert.match(A.whyNot('potion', boom.key), /explodes/); assert.match(A.whyNot('potion', 'oil+charcoal'), /burns/);
  assert.match(A.whyNot('coated', mend.key), /flask/); assert.match(A.whyNot('vessel', mend.key), /flask/);
  for (const [k, d] of [[boom.key, 'vessel'], [mend.key, 'flask'], [hare.key, 'coated']]) console.log(`  ${A.mixName(k)}, ${DELIVERY[d].name.toLowerCase()}: ${A.mixSay(k, d)}`);
  // a flask costs a few common goods; the great ones are worth planning for
  assert.ok(A.mixCost('water+honey') <= 60 && A.mixCost('water+herbs') <= 60); assert.ok(A.mixCost(hare.key) >= 150); assert.ok(A.mixCost(boom.key) >= 70);
});

// ---- the bench ------------------------------------------------------------------------------------------------------------------
test('the bench: Mixtures opens it with wood and blocks; what a hold can make, what is missing and what is best', () => {
  const s = hold('MIX2'), d = def('structure', 'alchemist');
  assert.equal(d.tech, 'mixtures'); assert.ok(!('glass' in d.cost)); assert.equal(def('recipe', 'brew_acid').tech, 'alchemy');
  assert.match(A.canMake(s, 'flask', 'water+herbs').why, /Mixtures/);
  grantTech(s, 'mixtures'); A.alchHour(s);
  assert.deepEqual(A.bookOf(s), ALCH.start.slice().reverse()); assert.equal(letters(s).length, 1, 'one letter'); A.alchHour(s); assert.equal(letters(s).length, 1);
  forEachItem(s, (it) => { if (['jar', 'vials', 'honey', 'herbs', 'gem'].includes(it.k)) it.f = 1; });
  const no = A.canMake(s, 'flask', 'water+herbs');
  assert.equal(no.ok, false); assert.ok(!no.never); assert.match(no.why, /^Needs 2 more jar and 2 more herbs/); assert.deepEqual(no.needs.map((n) => [n.k, n.want]), [['jar', 2], ['herbs', 2]]);
  const c = s.col[0], at = [c.x >> 5, c.y >> 5], put = (k, n, m = null) => spawn(s, k, m, 0, n, at[0], at[1], { z: c.z | 0 });
  put('vials', 4); put('herbs', 10);
  const yes = A.canMake(s, 'flask', 'water+herbs'); assert.equal(yes.ok, true, yes.why); assert.equal(yes.needs[0].k, 'vials', 'glass does as well as clay'); assert.equal(yes.makes, 2);
  assert.equal(A.bestFor(s, 'heal', 'flask'), 'water+herbs');
  const un = A.canMake(s, 'vessel', 'ember+coal'); assert.ok(un.never && un.first); assert.match(un.why, /Try it once in a flask/);
  assert.equal(A.bestFor(s, 'heal', 'coated'), null, 'no arrow heals');
  for (const a of Object.keys(ASPECT).filter((x) => ASPECT[x].side !== 'tool')) { const k = A.bestFor(s, a, 'flask'); assert.ok(k && A.mixInfo(k).effects.some((e) => e.aspect === a), a); }
  put('honey', 10); assert.equal(A.bestFor(s, 'heal', 'flask'), 'water+herbs', 'what is known comes first');
  A.learnMix(s, 'water+honey'); assert.equal(A.bestFor(s, 'heal', 'flask'), 'water+honey', 'then the stronger one');
  put('gem', 1, 'emerald'); A.learnMix(s, A.mixKey('water', [G('emerald')])); assert.notEqual(A.bestFor(s, 'heal', 'flask'), undefined);
});

test('a bill of a mixture: fetched, made, taught once, counted by mixture, kept at a number', () => {
  const { s, b, put, run } = bench('MIX3');
  put('jar', 20); put('honey', 30); put('herbs', 30);
  assert.equal(send(s, b, A.mixBill('potion', 'water+honey', 1)).ok, true, 'a bill may wait');
  assert.equal(billWanted(s, b.bills[0]), false, 'but an untried mixture is a flask first'); b.bills.length = 0;
  const t0 = s.tick;
  assert.equal(send(s, b, A.mixBill('flask', 'water+honey', 1)).ok, true);
  assert.deepEqual(billInputs(b.bills[0]).map((r) => [r.k, r.n]), [['jar', 2], ['honey', 3]]);
  assert.ok(run(9000, () => count(s, 'flask', 'water+honey') > 0) >= 0, 'a flask is made');
  assert.equal(count(s, 'flask', 'water+honey'), 2); assert.equal(count(s, 'honey', null), 27); assert.equal(count(s, 'jar', null), 18); assert.equal(b.bills[0].n, 0);
  assert.ok(A.knows(s, 'water+honey')); assert.equal(A.bookOf(s)[0], 'water+honey');
  const L = letters(s, t0 + 1); assert.equal(L.length, 1); assert.match(L[0].data.text, /tried honey in water\. .*It is in the recipe book\./); console.log('  ' + L[0].data.title + ' - ' + L[0].data.text);
  // now any use that suits it; and a number to keep, of this mixture alone
  b.bills.length = 0;
  assert.equal(send(s, b, A.mixBill('potion', 'water+honey', 2, true)).ok, true);
  assert.equal(b.bills[0].mode, 'until'); assert.equal(b.bills[0].n, 4, 'two batches of two');
  const h = findSite(s, s.col[0].x >> 5, s.col[0].y >> 5, 5, 4, 2);   // a store: 'keep' counts what is in the stores, for every recipe
  assert.equal(applyCommand(s, { t: 'zone', op: 'new', type: 'stockpile', rect: { x0: h[0], y0: h[1], x1: h[0] + 4, y1: h[1] + 3, z: 0 } }).ok, true);
  tick(s); s.col.forEach((c, i) => { if (i) c.prio[WORK_IDS.indexOf('haul')] = 1; });
  const other = spawn(s, 'potion', 'water+herbs', 0, 9, h[0] + 4, h[1] + 3, { z: 0 });
  assert.ok(run(20000, () => untilStock(s, b.bills[0]) >= 4) >= 0, 'made up to the number');
  assert.equal(totalsMat(s, 'potion', 'water+herbs'), 9); assert.ok(other, 'nine of another kind lie in the stores and do not count');
  run(3000);
  const made = count(s, 'potion', 'water+honey');   // a batch begun while the last was carried in is finished, as for any recipe
  assert.ok(made >= 4 && made <= 4 + 2 * DELIVERY.potion.makes, `${made} potions`); run(4000); assert.equal(count(s, 'potion', 'water+honey'), made, 'and it stops there'); assert.equal(billWanted(s, b.bills[0]), false);
  assert.equal(letters(s, t0 + 1).length, 1, 'no second letter');
  assert.equal(untilProduct(def('recipe', 'mix_flask')), null, 'nobody orders "a flask" of nothing in particular');
});

test('spoiled once, never again: the pots are kept, the bill goes, the book remembers', () => {
  const { s, b, put, run } = bench('MIX4');
  put('vials', 6); put('berries', 30); put('salt', 30);
  const key = A.mixKey('water', ['berries', 'salt']), t0 = s.tick;
  assert.match(A.hintOf(s, 'water', ['berries', 'salt']), /spoil/);
  assert.equal(A.canMake(s, 'flask', key).ok, true); send(s, b, A.mixBill('flask', key, 3));
  assert.ok(run(9000, () => A.knows(s, key)) >= 0);
  run(5); assert.equal(count(s, 'flask', key), 0); assert.equal(count(s, 'vials', null), 6); assert.equal(count(s, 'salt', null), 27); assert.equal(b.bills.length, 0);
  assert.ok(!A.bookOf(s).includes(key)); assert.ok(A.canMake(s, 'flask', key).never); assert.equal(letters(s, t0 + 1).length, 1);
});

test('skill gives a little more, and no batch ever fails; arrows from logs; a heavy pot takes double', () => {
  const { s, b, c, put, run } = bench('MIX5');
  for (const [lvl, lo, hi] of [[0, 2, 2], [10, 2, 3], [20, 3, 4]]) { c.sk[SKILL_IDS.indexOf('medicine')][0] = lvl; for (let i = 0; i < 40; i++) { const n = A.yieldOf(s, DELIVERY.flask, c, i); assert.ok(n >= lo && n <= hi, `${lvl}: ${n}`); } }
  c.sk[SKILL_IDS.indexOf('medicine')][0] = 5;
  assert.equal(A.yieldOf(s, DELIVERY.coated, c, 1), 12);
  const hare = A.mixKey('spirit', [G('amber')]);
  A.learnMix(s, hare); A.learnMix(s, 'ember+coal');
  forEachItem(s, (it) => { if (it.k === 'bolt') it.f = 1; });
  put('gem', 3, 'garnet'); put('gem', 1, 'amber'); put('grainspirit', 2); put('wood', 10); put('jar', 10); put('coal', 20); put('embersalts', 4);
  send(s, b, A.mixBill('coated', hare, 1)); send(s, b, A.mixBill('vessel', 'ember+coal', 1));
  assert.ok(run(20000, () => count(s, 'vessel', 'ember+coal') > 0) >= 0, 'both are made');
  assert.equal(count(s, 'coated', hare), 12); assert.ok(count(s, 'vessel', 'ember+coal') >= 2);
  assert.equal(count(s, 'gem', 'amber'), 0); assert.equal(count(s, 'gem', 'garnet'), 3, 'the right gem was taken');
  assert.equal(count(s, 'coal', null), 10); assert.equal(count(s, 'embersalts', null), 2);
  assert.equal(A.mixOf({ k: 'coated', m: hare }), hare); assert.equal(A.mixOf({ k: 'gem', m: 'amber' }), null); assert.equal(A.mixOf({ k: 'flask', m: null }), null);
});

test('commands: a bill names a real mixture', () => {
  const { s, b } = bench('MIX6'), bad = (bill) => validateCommand(s, { t: 'bill', op: 'add', bId: b.id, bill });
  assert.ok(!bad({ recipe: 'mix_flask', ingredients: { mix: 'water+herbs' } })); assert.ok(bad({ recipe: 'mix_flask' })); assert.ok(bad({ recipe: 'mix_flask', ingredients: { mix: 'water+mud' } }));
  assert.ok(bad({ recipe: 'mix_flask', ingredients: { mix: 'water+honey+herbs' } }), 'only the canonical key, so equal mixtures stack');
  for (const r of ['mix_mortar', 'mix_claymortar', 'brew_acid']) assert.ok(!bad({ recipe: r }), `${r} is no mixture and needs none`); assert.ok(bad({ recipe: 'mix_flask', ingredients: { mix: 'iron' } }));
});

test('what it is worth: in the hold and to a trader; nobody sells an empty flask', () => {
  const s = hold('MIX7'), hare = A.mixKey('oil', [G('heartstone')]), t = all('trader').find((x) => x.buys.includes('goods')).id;
  const p = (k, m) => sellPrice(s, t, k, 10, null, null, { k, m, n: 10 });
  assert.ok(p('flask', hare) > 10 * p('flask', 'water+herbs')); assert.ok(p('flask', 'water+herbs') > p('flask', null)); assert.ok(buyPrice(s, t, 'flask', 10, null, null, { k: 'flask', m: hare }) > p('flask', hare));
  assert.equal(p('cloth', 'wool'), p('cloth', null), 'other goods as before');
  assert.match(def('material', hare).name, /changeling oil/i); assert.equal(def('material', 'water+mud'), null); assert.ok(!all('material').some((m) => m.id.includes('+')));
  // a batch never sells for much more than went in, and never for less
  for (const k of A.allMixes()) for (const d of Object.values(DELIVERY)) {
    if (A.mixInfo(k).spoils) continue;
    const v = Math.floor((def('item', d.item).value * def('material', k).value) / 100) * d.makes, cost = A.mixCost(k) * d.dose + d.vessel[0][1] * def('item', d.vessel[0][0]).value;
    assert.ok(v >= cost * 0.95 && v <= cost * 1.6 + 60, `${k} ${d.id}: ${v} for ${cost}`);
  }
  for (const x of all('trader')) assert.ok(!x.sells.includes('goods'), x.id);
});

test('flasks are sold to a caravan and kept by the stores like anything else', () => {
  const s = hold('MIX11'), key = A.mixKey('water', [G('emerald')]), who = all('trader').find((x) => x.buys.includes('goods')).id;
  assert.ok(spawnStored(s, 'flask', 6, key), 'a place in the stores');
  const v = T.arrive(s, who); T.ensureTreasury(s);
  const deal = { t: 'trade', visitId: v.id, buy: [], sell: [{ k: 'flask', m: key, n: 4 }] };
  assert.ok(!validateCommand(s, deal), String(validateCommand(s, deal)));
  assert.ok(validateCommand(s, { ...deal, sell: [{ k: 'flask', m: 'water+mud', n: 4 }] })); assert.ok(validateCommand(s, { ...deal, sell: [{ k: 'flask', m: 'gem.emerald', n: 4 }] }));
  for (let i = v.arr ? v.arr - s.tick + 1 : 0; i > 0; i--) tick(s);
  const want = Math.floor(sellPrice(s, who, 'flask', 4, T.visitFaction(s, v), v, { k: 'flask', m: key }) / 10), r = applyCommand(s, deal);
  assert.equal(r.ok, true, r.reason); assert.equal(r.got, want); assert.equal(count(s, 'flask', key), 2); assert.ok(want >= 40, `${want} coins`);
  const bring = (m) => validateCommand(s, { t: 'depotBring', visitId: v.id, k: 'flask', m, n: 1 });
  assert.ok(!bring(key), String(bring(key))); assert.ok(bring('water+mud')); assert.ok(!bring('wool'));
  assert.ok(!validateCommand(s, { t: 'stockTarget', k: 'flask', m: key, n: 5 })); assert.ok(validateCommand(s, { t: 'stockTarget', k: 'flask', m: 'water+mud', n: 5 }));
  assert.ok(!validateCommand(s, { t: 'stockTarget', k: 'cloth', m: 'wool', n: 5 })); assert.ok(validateCommand(s, { t: 'stockTarget', k: 'cloth', m: 'nosuch', n: 5 }));
});

// ---- recipes from outside -----------------------------------------------------------------------------------------------------------
test('recipes come from settlers who know herbs or lore, from books and from beaten foes; only once Mixtures is known', () => {
  const s = hold('MIX8'), med = SKILL_IDS.indexOf('medicine'), lore = SKILL_IDS.indexOf('lore');
  assert.equal(A.bringRecipe(s, 7), null); assert.ok(!KS.newDoc(s, [], 5 << 11).includes(', from '));
  grantTech(s, 'mixtures'); A.alchHour(s);
  let n = 0, dull = 0;
  for (let i = 0; i < 60; i++) { const c = generateColonist(s, {}); c.id = 1000 + i; c.age = 30; c.sk[med][0] = i % 2 ? 9 : 1; c.sk[lore][0] = 1; const had = A.bookOf(s).length; KS.settlerJoins(s, c); const got = A.bookOf(s).length - had; if (i % 2) n += got; else dull += got; }
  assert.equal(dull, 0); assert.ok(n >= 5 && n <= 20, `${n} of 30 healers brought one`);
  // a book: read once at the desk, then an ordinary book
  let book = null; for (let h = 1; h < 400 && !book; h++) { const t = KS.newDoc(s, [], Math.imul(h, 0x9e3779b1) >>> 0); if (t && t.includes(', from ')) book = t; }
  const it = { k: 'book', q: 1, name: book }; assert.ok(KS.docTeaches(s, it)); assert.equal(KS.docOf(it), null);
  const key = A.recipeIn(s, it); assert.ok(A.mixInfo(key).pair); KS.readDoc(s, s.col[0], it); assert.ok(A.knows(s, key)); assert.ok(it.name.endsWith(' (read)')); assert.ok(!KS.docTeaches(s, it));
  console.log('  ' + book);
  // beaten foes: a line of the report, no letter
  let foe = 0; const was = letters(s).length;
  for (let i = 0; i < 40; i++) { const r = KS.foeLesson(s, { id: 500 + i, inc: 'raid' }, { kp: { p: 'emberkin', n: 'the Ashfang', k: ['reaver_club'] }, n0: 10, lost: 10, fell: [] }); if (r && /recipe for/.test(r.line)) foe++; }
  assert.ok(foe >= 4 && foe <= 20, `${foe} of 40 raids`); assert.equal(letters(s).length, was);
  assert.equal(new Set(A.bookOf(s)).size, A.bookOf(s).length);
});

test('a hold that knows Alchemy knows Mixtures; and it is learned by doing', () => {
  const s = hold('MIX9'); grantTech(s, 'alchemy'); A.alchHour(s); assert.ok(hasTech(s, 'mixtures')); assert.equal(A.bookOf(s).length, ALCH.start.length);
  const t = all('tech'); assert.equal(t.findIndex((x) => x.id === 'mixtures'), 59, 'its place is its saved bit'); assert.ok(t.find((x) => x.id === 'mixtures').learn.every((w) => w.by === 'do'));
  const s2 = hold('MIX9'); learn(s2, 'herbalism'); assert.ok(!hasTech(s2, 'mixtures'));
});

test('saved and loaded: the book, the bills and the stacks; the same hold twice gives the same bytes', () => {
  const go = () => {
    const { s, b, put, run } = bench('MIX10');
    put('jar', 10); put('honey', 10); put('ash', 20); put('tallow', 20);
    send(s, b, A.mixBill('flask', 'oil+honey', 2)); send(s, b, A.mixBill('flask', 'oil+honey+ash', 1));
    run(9000, () => A.knows(s, A.mixKey('oil', ['honey', 'ash'])));
    return s;
  };
  const s = go(), h = stateHash(s), u = loadBlobSync(saveBlobSync(s));
  assert.equal(stateHash(go()), h); assert.deepEqual(A.bookOf(u), A.bookOf(s)); assert.ok(A.bookOf(u).includes('oil+honey'));
  assert.equal(count(u, 'flask', 'oil+honey'), count(s, 'flask', 'oil+honey')); assert.ok(count(u, 'flask', 'oil+honey') >= 4);
  assert.equal(stateHash(u), h);
});
