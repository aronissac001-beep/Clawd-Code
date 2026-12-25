// v0.9.9 SRC: knowledge from settlers, beaten foes and documents (js/game/colony/knowsources.js, behind KNOW2).
// Oracles: a settler's letter names what they teach and accepting adds exactly that; children bring none; only a beaten
// raid teaches, by how badly it was beaten; beasts and the Hollow never teach a craft; a document teaches once, at a
// Study desk, by a colonist's own job; caravans, ruins, guests and pacts use the one item kind 'book'; nothing already
// known is taught while another fits; the same hold twice gives the same bytes; with the flag off nothing is written.
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, findSite } from '../../js/game/core/setup.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { idx } from '../../js/game/core/grid.js';
import { tick } from '../../js/game/core/sim.js';
import { toPlain, WORK_IDS } from '../../js/game/core/schema.js';
import { hash32 } from '../../js/game/core/rand.js';
import { TICKS_PER_DAY } from '../../js/game/core/time.js';
import { all, def } from '../../js/game/colony/defs.js';
import { hasTech, learn } from '../../js/game/colony/research.js';
import { know, setKnow2 } from '../../js/game/colony/knowledge.js';
import * as KS from '../../js/game/colony/knowsources.js';
import * as T from '../../js/game/colony/trade.js';
import { generateColonist } from '../../js/game/people/colonists.js';
import { sendLetter, answer } from '../../js/game/threat/letters.js';
import { rollAftermath } from '../../js/game/threat/aftermath.js';
import { waveArrive } from '../../js/game/threat/arrivals.js';
import { incidentDef } from '../../js/game/threat/incidents.js';
import { spawn, forEachItem } from '../../js/game/work/items.js';
import { holdCentre } from '../../js/game/colony/centre.js';
import { readTablet, unreadDocs, DOC_GIVER } from '../../js/game/work/givers/lore.js';
import { SKILL_TECHS, GEAR_TECHS, SIEGE_TECHS, BEAST_TECHS, KSRC } from '../../js/data/knowsources.js';

const hold = (seed = 'SRC1') => { installSim({ stage: '2', reset: true, checks: true }); return foundColony({ seed, name: 'Test Hold' }); };
const us = (s) => Object.fromEntries(all('tech').map((t) => [t.id, know(s, t.id).u | 0]));
const books = (s) => { const o = []; forEachItem(s, (it) => { if (it.k === 'book') o.push(it); }); return o; };
const LORE = WORK_IDS.indexOf('lore');
const holdTile = (s) => { const [x, y, z] = holdCentre(s); return idx(x + 2, y + 2, z | 0); };
function placeDesk(s, x, y) { const at = findSite(s, x + 5, y + 2, 2, 1, 1), b = addBuilding(s, 'study', at[0], at[1], 0, null); completeBuilding(s, b); return b; }
beforeEach(() => setKnow2(true));
after(() => setKnow2(null));

test('data: every technology named is a real one, and every people that raids has a profile', () => {
  for (const o of [SKILL_TECHS, GEAR_TECHS]) for (const k of Object.keys(o)) for (const id of o[k]) assert.ok(def('tech', id), `${k}: ${id}`);
  for (const id of [...SIEGE_TECHS, ...BEAST_TECHS]) assert.ok(def('tech', id), id);
  for (const p of KS.civPeoples()) { const a = KS.peopleProfile(p); assert.ok(a.length >= 2, p); assert.deepEqual(a, KS.peopleProfile(p)); for (const id of a) assert.ok(def('tech', id), id); }
});

test('settlers: 1-2 rows, sensible amounts, children none, never a known technology', () => {
  const s = hold();
  let n = 0, sum = 0, two = 0;
  for (let i = 0; i < 60; i++) {
    const c = generateColonist(s, {}), rows = KS.settlerRows(s, c);
    assert.ok(rows.length <= 2);
    for (const [id, a] of rows) { assert.ok(!hasTech(s, id), id); assert.ok(a >= 40 && a <= KSRC.settler.max && a % 10 === 0, String(a)); sum += a; }
    n += rows.length ? 1 : 0; two += rows.length > 1 ? 1 : 0;
    if (i < 3) console.log('  ' + KS.settlerLine(s, c, rows, 'Merwick'));
    if (rows.length) { const t = { ...c, age: 5 }; if (KS.settlerRows(s, t).length) assert.ok(def('ancestry', c.anc).lifespan[0] <= 5); }
  }
  assert.ok(n >= 50, `${n} of 60 bring something`);
  console.log(`  60 settlers: ${n} teach, ${two} teach two, ${Math.round(sum / n)} understanding each`);
  // when all they know is known, they bring nothing rather than something false
  const c = generateColonist(s, {}); for (let k = 0; k < 12; k++) for (const t of all('tech')) learn(s, t.id);
  assert.deepEqual(KS.settlerRows(s, c), []);
});

test('a wave: the letter says what each brings; accepting teaches exactly that; refusing nothing', () => {
  for (const take of [0, 1]) {
    const s = hold('SRC2'), u0 = us(s);
    waveArrive(s, { src: ['0', 0, 1, 1], n: 3, wave: 1 });
    const l = s.st.letters[s.st.letters.length - 1];
    assert.match(l.text, /: .+ \+\d+/); if (!take) console.log('  ' + l.text);
    const want = {}; for (const p of l.data.people) for (const [id, a] of p.know || []) want[id] = Math.min(1000, (want[id] ?? u0[id]) + a);
    assert.ok(Object.keys(want).length);
    answer(s, l, take);
    const u1 = us(s);
    for (const id of Object.keys(u0)) assert.equal(u1[id], take ? u0[id] : want[id] ?? u0[id], id);
    assert.equal(((s.colony.ksrc || {}).n | 0), take ? 0 : l.data.people.filter((p) => p.know).length);
  }
});

function raid(s, { inc = 'reaver_raid', kp = { p: 'emberkin', n: 'the Ashfang Clans', k: ['reaver_club', 'reaver_spear'] }, n0 = 10, lost = 10, ...more } = {}) {
  const r = { id: 900 + (s.next.raid | 0), inc, stage: 'active', members: [], edge: { side: 'n' } };
  const live = { deaths: 0, downed: 0, n0, lost, kp, ...more }, u0 = us(s), box = s.colony.battles2;
  delete s.colony.battles2;
  const k = KS.foeLesson(s, r, live, { gear: () => 'spear' });
  if (box) s.colony.battles2 = box;
  const u1 = us(s), got = Object.keys(u0).filter((id) => u1[id] !== u0[id]).map((id) => [id, u1[id] - u0[id]]);
  return { k, got, sum: got.reduce((a, x) => a + x[1], 0) };
}
test('foes: only a beaten raid teaches; more when beaten badly, led, or besieging', () => {
  assert.equal(raid(hold(), { lost: 0 }).k, null, 'it simply left');
  assert.equal(raid(hold(), { lost: 2 }).k, null, 'a scratch');
  const half = raid(hold(), { lost: 5 }), full = raid(hold(), { lost: 10 }), led = raid(hold(), { lost: 10, leadDown: true, fell: [] }), siege = raid(hold(), { inc: 'siege', lost: 10 });
  assert.equal(half.got.length, 1); assert.equal(full.got.length, 2);
  assert.ok(half.sum < full.sum && full.sum < led.sum && full.sum < siege.sum, [half, full, led, siege].map((x) => x.sum).join(' '));
  assert.match(full.k.line, /Ashfang/);
  assert.ok(siege.got.some(([id]) => SIEGE_TECHS.includes(id)), 'a siege teaches of its engines');
  console.log(`  raid beaten half ${half.sum}, wholly ${full.sum}, with its leader ${led.sum}, a siege ${siege.sum}; "${full.k.line}"`);
  const beast = raid(hold(), { kp: { p: null, n: null, k: ['wolf'] } });
  for (const [id] of beast.got) assert.ok(BEAST_TECHS.includes(id), id);
  assert.ok(beast.sum <= KSRC.foe.beastMax);
  assert.equal(raid(hold(), { kp: { p: null, n: null, k: ['husk'] } }).k, null, 'the Hollow teach nothing');
});
test('foes: the end of a raid goes through the aftermath: a letter with no battle report, else the report line, once', () => {
  const s = hold('SRC3'), r = { id: 77, inc: 'reaver_raid', stage: 'active', members: [], edge: { side: 'n' } };
  const live = { deaths: 0, downed: 0, n0: 6, lost: 6, kp: { p: 'human', n: 'the Vale Kingdom', k: ['crown_levy'] } };
  s.rt.events.length = 0;
  rollAftermath(s, r, incidentDef('reaver_raid'), live);
  assert.ok(s.rt.events.some((e) => e.name === 'letter' && /Vale Kingdom/.test(e.data.text)));
  assert.equal(KS.foeReportLine(s, 77), null);
  s.colony.battles2 = { v: 1, n: 0, open: [{ r: 78, fled: 0 }], list: [] };
  rollAftermath(s, { ...r, id: 78 }, incidentDef('reaver_raid'), { ...live });
  assert.match(KS.foeReportLine(s, 78), /Vale Kingdom/); assert.equal(KS.foeReportLine(s, 78), null);
});

test('documents: named for a technology, read once; a finer book and a Deep Reader give more; a tablet the most', () => {
  const s = hold('SRC4');
  for (const t of all('tech')) assert.equal(KS.docOf({ k: 'book', name: KS.docName(t.id) }), t.id);
  assert.equal(KS.docOf({ k: 'book', name: KS.docName('steel', 'Bekka, by the lake') }), 'steel');
  for (const name of [null, 'The Book of Bekka', 'Lost book', 'On nothing at all']) assert.equal(KS.docOf({ k: 'book', name }), null);
  const it = { k: 'book', q: 2, name: KS.docName('steel') }, u0 = know(s, 'steel').u | 0;
  assert.deepEqual(KS.readDoc(s, s.col[0], it), [['steel', 300]]);
  assert.equal(know(s, 'steel').u - u0, 300);
  assert.equal(it.name, 'On Steel (read)');
  assert.deepEqual(KS.readDoc(s, s.col[0], it), [], 'once per copy');
  assert.equal(know(s, 'steel').u - u0, 300);
  // a tablet: first the technologies whose own way it is (Mechanisms, Siegecraft), then the frontier
  const got = [];
  for (let k = 0; k < 3; k++) {
    const tab = { k: 'book', q: 0, name: 'Old Crown tablet' }, will = KS.docReadable(s, tab), b = us(s), techs = readTablet(s, s.col[0], tab);
    assert.equal(tab.name, 'Old Crown tablet (read)'); assert.equal(techs[0], will.tech); assert.equal(us(s)[will.tech] - b[will.tech], will.amount);
    got.push([will.tech, will.amount]);
  }
  assert.deepEqual(got.slice(0, 2).sort(), [['mechanisms', 1000], ['siegecraft', 1000]]); assert.equal(KS.stepsTo(s, got[2][0]), 0, 'then the frontier'); assert.equal(got[2][1], KSRC.doc.tablet);
});
test('a scholar carries a document to the Study desk, reads it once and leaves an ordinary book', () => {
  const s = hold('SRC5'), [cx, cy, cz] = holdCentre(s);
  // a study desk near the centre
  const desk = placeDesk(s, cx, cy);
  assert.ok(desk, 'a desk stands');
  const id = spawn(s, 'book', null, 2, 1, cx - 2, cy + 2, { z: cz, name: KS.docName('steel') });
  assert.ok(id >= 0); assert.ok(unreadDocs(s).includes(id)); const n0 = unreadDocs(s).length;   // (the Old Crown vault's tablet may lie sealed in the deep)
  const c = s.col[0]; let tg = null;
  for (const x of s.col) { const k = DOC_GIVER.candidates(s, x, 4); if (k.length) { tg = k[0]; break; } }
  assert.ok(tg, 'the document is work'); assert.equal(tg.desk, desk.id);
  const work = DOC_GIVER.make(s, c, tg); assert.equal(work.job.type, 'readdoc');
  for (const x of s.col) { x.prio = x.prio.map(() => 0); x.prio[LORE] = 1; }
  const u0 = know(s, 'steel').u | 0; let t = 0, seen = false;
  for (; t < TICKS_PER_DAY && know(s, 'steel').u === u0; t++) { tick(s); if (s.col.some((x) => x.job && x.job.type === 'readdoc')) seen = true; }
  assert.ok(seen, 'someone took the job'); assert.ok(know(s, 'steel').u >= u0 + 300, 'it was read');
  for (let k = 0; k < 40; k++) tick(s);
  const b = books(s).find((x) => x.name === 'On Steel (read)');
  assert.ok(b, 'the read book lies there'); assert.equal(unreadDocs(s).length, n0 - 1);
  console.log(`  read after ${t} ticks (${Math.round(t / 600)} game hours)`);
});

test('caravans: about half carry one book, kept by its title; a plain book sold to them is never a copy of it', () => {
  const s = hold('SRC6'); s.colony.tier = 1; T.tradeRec(s);
  let n = 0, v = null;
  for (let k = 0; k < 40; k++) { const x = T.arrive(s, 'pedlar'); const d = x.stock.filter((e) => e.nm); assert.ok(d.length <= 1); if (d.length) { n++; v = v || x; assert.equal(x.stock.filter((e) => e.k === 'book').length, 1); } }
  assert.ok(n >= 10 && n <= 30, `${n} of 40`);
  const e = v.stock.find((x) => x.nm), price = Math.ceil(T.buyPrice(s, v.trader, 'book', 1, T.visitFaction(s, v), v, e) / 10);
  assert.ok(price >= 80 && price <= 250, `price ${price}`);
  v.arr = undefined; v.depot = undefined;
  T.ensureTreasury(s); T.treasuryIn(s, 'test', 5000);
  const r = T.tradeCmd(s, { visitId: v.id, buy: [{ k: 'book', m: null, q: e.q, n: 1 }], sell: [] });
  assert.equal(r.ok, true, r.reason);
  assert.ok(books(s).some((b) => b.name === e.nm), 'the bought book has its title');
  console.log(`  ${n} of 40 caravans carry a book; "${e.nm}" for ${price} coins`);
});
test('ruin books, scholars\' books and officers\' books are the same kind and prefer what the hold lacks', () => {
  const s = hold('SRC7'), a = KS.ruinDoc(s, 5);
  assert.ok(KS.docOf({ k: 'book', name: a.name }));
  assert.equal(KS.stepsTo(s, KS.docOf({ k: 'book', name: a.name })) <= 1, true);
  const c = generateColonist(s, {}), g = KS.scholarDoc(s, { id: c.id, name: c.name, plain: toPlain('col', c) });
  assert.match(g, new RegExp(', by ' + c.name));
  let k = 0; for (let i = 0; i < 20; i++) { const live = { n0: 5, lost: 5, leadDown: true, fell: [holdTile(s)], kp: { p: 'emberkin', n: 'the Ashfang Clans', k: ['reaver_club'] } }; KS.foeLesson(s, { id: 300 + i, inc: 'reaver_raid' }, live); if (live.kb) k++; }
  assert.ok(k >= 5 && k <= 19, `${k} of 20 leaders carried a book`);
  for (const b of books(s)) assert.ok(KS.docOf(b) || KS.isDocTablet(b), b.name);
});

test('the same hold twice gives the same record', () => {
  const run = () => { const s = hold('SRC8'); waveArrive(s, { src: ['0', 0, 1, 1], n: 4, wave: 1 }); answer(s, s.st.letters[s.st.letters.length - 1], 0); raid(s); raid(s, { inc: 'siege' }); KS.readDoc(s, s.col[0], { k: 'book', q: 1, name: KS.docName('milling') }); return JSON.stringify([s.colony.know2, s.colony.ksrc, s.rng]); };
  assert.equal(run(), run());
});
test('with the flag off nothing is said, taught or written', () => {
  setKnow2(false);
  const s = hold('SRC2'), l0 = JSON.stringify(s.colony);
  assert.equal(KS.newcomersLine(s, [{ plain: toPlain('col', generateColonist(s, {})) }]), '');
  assert.deepEqual(KS.settlerJoins(s, s.col[0]), []);
  const live = { n0: 5, lost: 5 }; KS.noteRaidSrc(s, { id: 1 }, { plan: { members: ['reaver_club'] } }, live); assert.equal(live.kp, undefined);
  assert.equal(KS.foeLesson(s, { id: 1, inc: 'reaver_raid' }, live), null);
  assert.equal(KS.ruinDoc(s, 1), null); assert.equal(KS.scholarDoc(s, { id: 1, name: 'x' }), null); assert.equal(KS.stockDoc(s, { id: 1, stock: [] }), null);
  assert.deepEqual(unreadDocs(s), []);
  assert.equal(JSON.stringify(s.colony), l0);
});

test('a real raid with KNOW2 on: spawned, killed, reported; and a save in the middle continues the same', async () => {
  const RD = await import('../../js/game/threat/raiders.js'), BL = await import('../../js/game/threat/battlelog.js');
  const { saveBlobSync, loadBlobSync } = await import('../../js/game/save/colonysave.js');
  const { stateHash } = await import('../../js/game/core/state.js');
  const s = hold('SRC9'), inc = 'reaver_raid', id = 50;
  tick(s);   // (the battle log hooks BUS.kill on the first tick)
  const r = RD.spawnRaid(s, { id, inc, src: ['ashfang'], pts: 300, arriveTick: s.tick, why: null });
  RD.setStage(s, r, 'active');
  const live = RD.liveRecord(s, r.id);
  assert.equal(live.kp.n, 'the Ashfang Clans'); assert.ok(live.kp.k.length && live.n0 > 0);
  const s2 = loadBlobSync(saveBlobSync(s)).s || loadBlobSync(saveBlobSync(s));
  const play = (x) => {
    const q = RD.raidById(x, r.id), c = x.col[0];
    const f0 = x.foes.find((f) => f.raid === r.id); BL.noteBlow(x, c, f0, null, 5, 0);
    for (const f of x.foes.filter((y) => y.raid === r.id)) RD.killFoe(x, f, c);
    for (let k = 0; k < 5; k++) tick(x);
    assert.ok(!x.raids.includes(q));
    return x;
  };
  play(s); play(s2);
  const rep = BL.battleReports(s)[0];
  assert.ok(rep && rep.lines.some((l) => /arms of the Ashfang Clans the hold learned/.test(l)), JSON.stringify(rep));
  console.log('  ' + rep.lines[rep.lines.length - 1]);
  assert.ok(s.colony.know2.src.some((x) => x[1] === 'foe'));
  assert.equal(stateHash(s), stateHash(s2));
});

test('pacts: an ally\'s scholar teaches once a year; a trade people sells a book a scholar can read; no discounts', async () => {
  const G = await import('../../js/game/realm/gen.js'), Q = await import('../../js/game/realm/query.js'), SU = await import('../../js/game/core/setup.js');
  const F = await import('../../js/game/colony/factions.js'), P = await import('../../js/game/colony/pacts.js'), V = await import('../../js/game/colony/visitors.js');
  const s = hold('SRC10'), R = G.buildRealm({ seed: 2 }, { history: true }), cells = [];
  for (let i = 0; i < R.n * R.n; i++) if (Q.isEmbarkable(R, i)) cells.push(i);
  const i = cells[cells.length >> 1];
  s.realm = SU.realmField(R, i % R.n, (i / R.n) | 0); s.rt.realm = R; F.ensureBound(s); s.colony.tier = 1; T.tradeRec(s); P.setPactsGate(true);
  try {
    const [a, b] = R.tables.civs.filter((c) => c.fell === null && c.id !== F.liegeCiv(s) && /^c\d+$|^league$/.test(F.factionOfCiv(s, c.id)));
    const climb = (c, to) => { for (const id of ['trade', 'defence', 'alliance']) { assert.equal(P.setPact(s, c.id, id, { over: { goodwill: 90, coinAxis: 0, sharedEnemy: true, ethicDist: 0 } }).ok, true); if (id === to) break; } };
    climb(a, 'alliance'); climb(b, 'trade');
    const u0 = us(s), out = V.loreSeason(s, R), sch = out.find((x) => x[1] === 'scholar'), ms = out.find((x) => x[1] === 'ms');
    assert.ok(sch && ms, JSON.stringify(out));
    assert.equal(us(s)[sch[2]] - u0[sch[2]], KSRC.pact);
    assert.equal(V.loreSeason(s, R).filter((x) => x[1] === 'scholar').length, 0, 'once a year');
    const l = s.st.letters.find((x) => x.data.k === 'lorems');
    assert.match(l.text, /offers a book, On /); console.log('  ' + l.text);
    T.ensureTreasury(s); T.treasuryIn(s, 'test', 200); const c0 = T.colonyCoins(s);
    answer(s, l, 0);
    assert.equal(T.colonyCoins(s), c0 - 60); assert.ok(books(s).some((x) => x.name === l.data.book));
  } finally { P.setPactsGate(null); }
});
