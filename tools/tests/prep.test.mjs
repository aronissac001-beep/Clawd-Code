// The band sheet's record, "Ready the band" (EMBERCROWN-WORLD.md 3.5, 3.8, G11; step W4.6; owners I and A).
// setup.js normPrep / prepParty / foundColony({ prep }): the liege, per card a reroll, a people and a name, and the
// supply counts. Oracle (12.6 W4.6): the same prep gives the same band (hash); the budget never goes negative; Reset
// restores the preset; in a world made before W4 (no civ of the new peoples) the new-people starts are listed as
// unavailable with "No Murrow live in this world: create a new world to found as Murrow", and the new peoples still
// arrive there as migrants. The file runs with the PEOPLES2 gate open through its debug URL (?peoples=1), set before
// the modules load, so the registry lists the five new presets and the six new peoples.
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.location = { search: '?peoples=1' };
const S = await import('../../js/game/core/setup.js');
const { buildRealm } = await import('../../js/game/realm/gen.js');
const { settleBlockOf } = await import('../../js/game/realm/finder.js');
const { holdSeed } = await import('../../js/game/realm/region.js');
const { stateHash, createColony } = await import('../../js/game/core/state.js');
const { all, def } = await import('../../js/game/core/content.js');
const { generateColonist } = await import('../../js/game/people/colonists.js');
const { mulberry } = await import('../../js/game/core/rand.js').then((m) => ({ mulberry: (seed) => { const st = { rng: { main: seed >>> 0 } }; return () => m.nextU32(st, 'main'); } }));
const { startRows } = await import('../../js/ui/embark.js').catch(() => ({ startRows: null }));

S.installSim({ stage: '2' });
const realm = buildRealm({ seed: 11 }, { history: true });
/** An open region with at least two civs in reach, nearest the middle (deterministic). */
function pickRegion() {
  const n = realm.n, out = [];
  for (let i = 0; i < n * n; i++) {
    const x = i % n, y = (i - x) / n;
    if (settleBlockOf(realm, x, y)) continue;
    if (S.liegeChoices(realm, x, y).length < 2) continue;
    out.push([Math.abs(x - n / 2) + Math.abs(y - n / 2), x, y]);
  }
  out.sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1]);
  return out[0].slice(1);
}
const [RX, RY] = pickRegion();
const found = (prep, start = prep ? prep.start : 'hearthwatch', extra = {}) => S.foundColony({ seed: 'ignored', name: 'Prep Hold', realm, rx: RX, ry: RY, start, d: 20, prep, ...extra });
const cardKey = (c) => JSON.stringify([c.name, c.anc, c.age, c.look, c.bs, c.at, c.sk, c.traits, c.role]);
/** The roll alone (the band's cover roles depend on the other cards). */
const rollKey = (c) => JSON.stringify([c.name, c.anc, c.age, c.look, c.bs, c.at, c.sk, c.traits, c.role[0]]);
/** Items the founding laid down: the hold's count less the same region's Found now hold (mapgen3 lays loot too). */
let BASE = null;
const laid = (s, k) => { if (!BASE) BASE = S.foundColony({ seed: 'ignored', name: 'Prep Hold', realm, rx: RX, ry: RY, start: 'lone_ember', d: 20 }); return itemCount(s, k) - itemCount(BASE, k) + (def('start', 'lone_ember').items[k] | 0); };
const itemCount = (s, k) => { let n = 0; for (const it of s.items || []) if (it && it.k === k) n += it.n; return n; };
const STARTS = () => all('start').map((x) => x.id);

test('a region with civs in reach; the presets and peoples of PEOPLES2 are listed', () => {
  assert.ok(S.liegeChoices(realm, RX, RY).length >= 2);
  assert.equal(STARTS().length, 8, STARTS().join(','));
  assert.ok(def('ancestry', 'murrow'));
});

test('the same prep gives the same band and the same hold (hash); the sheet shows the band foundColony makes', () => {
  const p0 = S.newPrep(realm, RX, RY, 'hearthwatch');
  const p = S.normPrep({ ...p0, rr: [2, 0, 5], nm: [null, 'Odile Varrow', null] }, { realm, rx: RX, ry: RY });
  const a = found(p), b = found(JSON.parse(JSON.stringify(p)));
  assert.equal(stateHash(a), stateHash(b));
  const view = S.prepParty(realm, RX, RY, p);
  assert.deepEqual(a.col.map(cardKey), view.band.map(cardKey), 'the cards are the founded colonists');
  assert.equal(a.col[1].name, 'Odile Varrow');
  assert.deepEqual(a.realm.prep, view.prep, 's.realm.prep is the clean record');
  assert.ok(JSON.stringify(a.realm.prep).length <= 200, `the record is small (${JSON.stringify(a.realm.prep).length} B)`);
  assert.equal(a.realm.civ, p.liege, 'the liege is s.realm.civ');
});

test('card n, reroll k rolls on hash32(holdSeed, party, n, k): other cards and the hold streams do not move', () => {
  const p = S.newPrep(realm, RX, RY, 'hearthwatch');
  const q = S.normPrep({ ...p, rr: [0, 3, 0] }, { realm, rx: RX, ry: RY });
  const A = S.prepParty(realm, RX, RY, p).band, B = S.prepParty(realm, RX, RY, q).band;
  assert.equal(rollKey(A[0]), rollKey(B[0]));
  assert.equal(rollKey(A[2]), rollKey(B[2]));
  assert.notEqual(rollKey(A[1]), rollKey(B[1]), 'the rerolled card changes');
  assert.equal(S.cardSeed(holdSeed(realm, RX, RY), 1, 3), S.cardSeed(holdSeed(realm, RX, RY) >>> 0, 1, 3));
  const a = found(p), b = found(q);
  assert.deepEqual(a.rng, b.rng, 'never s.rng: the hold streams are the same whatever the rerolls');
  // 20 rerolls of one card are 20 rolls, and going back to k = 0 gives the first card again
  const seen = new Set();
  for (let k = 0; k < 20; k++) seen.add(cardKey(S.prepParty(realm, RX, RY, { ...p, rr: [k, 0, 0] }).band[0]));
  assert.ok(seen.size >= 18, `${seen.size} distinct rolls`);
});

test('the people picker: only the liege and friendly peoples (and the slot\'s own); anything else is ignored', () => {
  for (const L of S.liegeChoices(realm, RX, RY)) {
    const p = S.normPrep({ start: 'lone_ember', liege: L.id }, { realm, rx: RX, ry: RY });
    const P = S.bandPeoples(realm, RX, RY, L.id);
    const view = S.prepParty(realm, RX, RY, p);
    for (const a of view.peoples[0]) assert.ok(P.list.includes(a), `${a} is the liege's or a friend's people`);
    for (const a of view.peoples[0]) assert.equal(def('ancestry', a).playable || 'start', 'start', 'never a semi-playable people (G11)');
    if (P.liegePeople) assert.ok(view.peoples[0].includes(P.liegePeople));
    const bad = all('ancestry').map((x) => x.id).find((x) => !view.peoples[0].includes(x));
    const q = S.normPrep({ ...p, anc: [bad] }, { realm, rx: RX, ry: RY });
    assert.equal(q.anc[0], null, `${bad} is not allowed here`);
    const pick = view.peoples[0][view.peoples[0].length - 1];
    const r = S.normPrep({ ...p, anc: [pick] }, { realm, rx: RX, ry: RY });
    assert.equal(S.prepParty(realm, RX, RY, r).band[0].anc, pick);
  }
  // an open slot rolls the liege's people at about 70 %
  const L = S.liegeChoices(realm, RX, RY).find((r) => S.bandPeoples(realm, RX, RY, r.id).friends.length && S.bandPeoples(realm, RX, RY, r.id).liegePeople);
  if (L) {
    const P = S.bandPeoples(realm, RX, RY, L.id);
    let own = 0;
    for (let k = 0; k < 400; k++) if (S.cardDefaultPeople({ any: true }, S.cardSeed(1, 0, k), P) === P.liegePeople) own++;
    assert.ok(own > 240 && own < 320, `${own} of 400 are the liege's people`);
  }
});

test('the budget never goes negative: over-budget lists are cut, and the leftover crowns are coins', () => {
  const next = mulberry(4646);
  for (const id of STARTS()) for (const diff of [null, 'hard']) {
    const { budget, rows } = S.supplyRows(id, diff);
    assert.equal(budget, (diff === 'hard' ? 800 : 1000) * (def('start', id).tithePct ? 2 : 1));
    assert.ok(S.suppliesCost(S.defaultSupplies(id, diff)) <= budget * 10, `${id} ${diff}: the defaults fit`);
    for (let t = 0; t < 25; t++) {
      const sup = {};
      for (const r of rows) if (next() % 3 === 0) sup[r.key] = next() % 400;
      if (t === 0) for (const r of rows) sup[r.key] = 99999;   // everything at once
      sup.bogus = 50; sup['@wolf'] = 3; sup.coins = 500;
      const p = S.normPrep({ start: id, sup }, { realm, rx: RX, ry: RY, difficulty: diff });
      assert.ok(S.suppliesCost(p.sup) <= budget * 10, `${id} ${diff} #${t}: ${S.suppliesCost(p.sup) / 10} > ${budget}`);
      for (const k of Object.keys(p.sup)) assert.ok(rows.some((r) => r.key === k) && Number.isInteger(p.sup[k]) && p.sup[k] > 0, k);
    }
  }
  // founding: the supply counts are the stock, the rest of the budget is coins
  const p = S.normPrep({ start: 'hearthwatch', sup: { wood: 100, meal: 10, '@goat': 2 } }, { realm, rx: RX, ry: RY });
  const s = found(p);
  const left = Math.floor((1000 * 10 - S.suppliesCost(p.sup)) / 10);
  assert.ok(left > 0);
  assert.equal(laid(s, 'coins'), left, 'leftover crowns become coin');
  assert.equal(laid(s, 'wood'), 100);
  assert.equal(laid(s, 'ingot'), 0, 'nothing of the preset that was not bought');
  assert.equal(s.anim.filter((a) => a.kind === 'goat' && a.tame).length, 2, 'two tame goats');
});

test('Reset restores the preset: the defaults are the preset\'s list (cut to a Hard budget only)', () => {
  for (const id of STARTS()) {
    const st = def('start', id), want = {};
    for (const k of Object.keys(st.items || {})) want[k] = st.items[k];
    for (const k of Object.keys(st.animals || {})) want['@' + k] = st.animals[k];
    const got = S.defaultSupplies(id);
    if (S.suppliesCost(want) <= S.supplyBudget(id) * 10) assert.deepEqual(got, Object.fromEntries(Object.keys(want).sort().map((k) => [k, want[k]])), id);
    assert.deepEqual(S.newPrep(realm, RX, RY, id).sup, got, `${id}: a fresh record is pre-filled with the preset`);
    const edited = S.normPrep({ ...S.newPrep(realm, RX, RY, id), sup: { wood: 25 } }, { realm, rx: RX, ry: RY });
    assert.deepEqual(S.normPrep({ ...edited, sup: S.defaultSupplies(id) }, { realm, rx: RX, ry: RY }).sup, got, `${id}: Reset`);
  }
  // Found the hold with the untouched record founds the preset's stock
  const s = found(S.newPrep(realm, RX, RY, 'hearthwatch'));
  assert.equal(laid(s, 'wood'), def('start', 'hearthwatch').items.wood);
});

test('a world made before W4: the new-people starts are unavailable with the reason; the new peoples still come as migrants', () => {
  assert.ok(!realm.tables.civs.some((c) => ['murrow', 'tarnfolk', 'wendrel'].includes(c.people)), 'this world has no civ of the new peoples');
  for (const [id, people] of [['murrow_warren', 'Murrow'], ['tarn_shore', 'Tarnfolk'], ['wendrel_drovers', 'Wendrel']]) {
    const b = S.startPeopleBlock(realm, RX, RY, id);
    assert.deepEqual(b && b.why, 'none', id);
    if (startRows) {
      const row = startRows(realm, RX, RY).find((r) => r.id === id);
      assert.equal(row.fits, false, `${id} is listed, off`);
      assert.equal(row.word, `No ${people} live in this world: create a new world to found as ${people}`);
    }
  }
  if (startRows) {
    const rows = startRows(realm, RX, RY);
    assert.equal(rows.length, 8, 'all eight presets are listed');
    assert.ok(rows.find((r) => r.id === 'hearthwatch').fits);
  }
  // a civ of that people somewhere in the world (a world made after W4): no longer "none"
  const civ = realm.tables.civs.find((c) => c.fell === null), keep = civ.people;
  civ.people = 'murrow';
  try { assert.notEqual((S.startPeopleBlock(realm, RX, RY, 'murrow_warren') || {}).why, 'none'); } finally { civ.people = keep; }
  // migrants: a wanderer rolled in this world's hold can be any people in play, the new ones included
  const s = found(null, 'hearthwatch'), seen = new Set();
  for (let k = 0; k < 300; k++) seen.add(generateColonist(s, {}).anc);
  for (const p of ['murrow', 'tarnfolk', 'wendrel', 'lamplost', 'kilnfolk', 'greyborn']) assert.ok(seen.has(p), `${p} arrives as a migrant`);
});

test('Found now (no record) is the legacy band and stock; a realm-less hold is untouched', () => {
  const a = found(null, 'hearthwatch'), b = S.foundColony({ seed: 'ignored', name: 'Prep Hold', realm, rx: RX, ry: RY, start: 'hearthwatch', d: 20 });
  assert.equal(stateHash(a), stateHash(b));
  assert.equal(a.realm.prep, null);
  assert.equal(itemCount(a, 'coins'), itemCount(b, 'coins'), 'no coins of a budget');
  const c = S.foundColony({ seed: 7, start: 'hearthwatch', d: 20, prep: { start: 'hearthwatch', rr: [4, 4, 4], sup: { wood: 5 } } });
  const d = S.foundColony({ seed: 7, start: 'hearthwatch', d: 20 });
  assert.equal(stateHash(c), stateHash(d), 'without a world the record is not read');
  void createColony;
});
