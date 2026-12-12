// v0.8 NOB (docs/FEATURES-v08.md F7): nobles' demands and strange moods, with NOBLES2 on (people/seizures.js
// setNobles2; off it is the legacy game, checked last).
//   node --test tools/tests/nobles2.test.mjs
// Oracle (scripted here): a Thane raises an item demand with a due day and a reason; making the item meets it; a missed
// one fires the justice hook once. An Inspired crafter claims a workshop (its bills wait), fetches the materials, makes a
// Legendary named, described artifact that enters the realm record and the Annals. No Hollow in the moods' player text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, findSite, realmField } from '../../js/game/core/setup.js';
import { tick } from '../../js/game/core/sim.js';
import { SKILL_IDS, WORK_IDS } from '../../js/game/core/schema.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../../js/game/core/time.js';
import { stateHash } from '../../js/game/core/state.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { tickSystems } from '../../js/game/core/bus.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { spawn, recomputeStock } from '../../js/game/work/items.js';
import { rebuildFromJobs } from '../../js/game/work/reserve.js';
import { grantTech } from '../../js/game/colony/research.js';
import { CONTENT } from '../../js/data/index.js';
import * as SEIZ from '../../js/data/seizures.js';
import * as N2 from '../../js/data/nobles2.js';
import { DATA as ARTTEXT } from '../../js/data/text/artifacts.js';
import * as SZ from '../../js/game/people/seizures.js';
import * as O from '../../js/game/colony/offices.js';
import { artifactsOf, realmArts } from '../../js/game/colony/legends.js';
import { setPsy } from '../../js/game/people/personality.js';
import { peopleRec } from '../../js/game/people/peoplerec.js';
import { centrePlaza } from '../../js/game/colony/centre.js';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable } from '../../js/game/realm/query.js';

const sk = (id) => SKILL_IDS.indexOf(id);
let R = null;
const realm = () => R || (R = buildRealm({ seed: 7 }, { history: false }));
function colony(seed = 'NOB', { withRealm = false } = {}) {
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed, name: 'Nob Hold' });
  const e = tickSystems().find((x) => x.name === 'embertouch');
  if (e) e.fn = SZ.emberSystem;
  if (withRealm) {
    const W = realm();
    let i = 0;
    while (!isEmbarkable(W, i)) i++;
    s.realm = realmField(W, i % W.n, (i / W.n) | 0);
  }
  return s;
}
const hearth = (s) => centrePlaza(s);
function built(s, defId, dx = 4, dy = 4, mat = null) {
  const hb = hearth(s), d = CONTENT.get('structure', defId);
  const at = findSite(s, hb.x + dx, hb.y + dy, d.size[0], d.size[1], 1);
  const b = addBuilding(s, defId, at[0], at[1], 0, mat);
  completeBuilding(s, b);
  return b;
}
const stopAll = (s) => { for (const c of s.col) { c.custom = true; c.prio = new Uint8Array(WORK_IDS.length); c.job = null; } s.rt.res = rebuildFromJobs(s); };
function calm(s, n, until = () => false) {
  for (let k = 0; k < n; k++) { if (s.tick % 600 === 0) s.st.queue.length = 0; tick(s); if (until()) return true; }
  return false;
}
const atDay = (s, d = 1) => { s.tick = (Math.floor(s.tick / TICKS_PER_DAY) + d) * TICKS_PER_DAY; O.officesSystem(s); };
const has = (c, id) => c.thoughts.some((t) => t[0] === id);

test('NOB data: demand kinds are items, thoughts and text rows exist, no Hollow words in the moods\' player text', () => {
  for (const ks of Object.values(N2.DEMAND_KINDS)) for (const k of ks) assert.ok(CONTENT.get('item', k), k);
  for (const id of ['nob_demand_met', 'nob_demand_missed', 'nob_grim_work', 'nob_grim_made']) assert.ok(CONTENT.get('thought', id), id);
  assert.equal(CONTENT.get('thought', 'nob_demand_met').value, N2.NOB2.moodMet);
  assert.equal(CONTENT.get('thought', 'nob_demand_missed').value, N2.NOB2.moodMissed);
  for (const id of ['art2_first', 'art2_second', 'art2_desc', 'art2_image', 'art2_noimage', 'art2_grief']) assert.ok(CONTENT.get('text', id), id);
  assert.deepEqual(N2.MOOD_NAMES, { ember: 'Inspired', brooding: 'Grieving maker', whispered: 'Grim mood' });
  // every player string the moods show while NOBLES2 is on
  const strings = [...Object.values(N2.MOOD_NAMES), ...N2.GRIM_NAMES, ...SEIZ.MEMORIAL_NAMES, ...N2.REASONS.map((r) => r.text), ...Object.values(N2.DEMAND_TEXT),
    ...N2.DATA.thought.flatMap((t) => [t.label, t.text || '']), ...ARTTEXT.text.flatMap((t) => t.variants || [t.text])];
  for (const t of strings) assert.ok(!/hollow/i.test(t), t);
  for (const id of ['tantrum', 'dark_wander', 'catatonic']) assert.ok(!/hollow/i.test(CONTENT.get('break', id).name), id);
});

function nobleHold(seed) {
  const s = colony(seed);
  grantTech(s, 'carpentry');
  built(s, 'carpenter', 5, -5);
  O.ensureOffices(s);
  const thane = s.col[0];
  s.colony.offices.thane = thane.id;
  setPsy(s, thane, { p: [['item', 'chair'], ['material', 'granite']] });
  return { s, thane };
}
test('demands: a Thane raises an item demand with a reason and a due day; making the item meets it (+10, renown)', () => {
  SZ.setNobles2(true);
  try {
    const { s, thane } = nobleHold('NOB-DEM');
    const d = O.demandFor(s, thane, 'thane');
    assert.ok(d && (d.kind === 'item' || d.kind === 'room'), JSON.stringify(d));
    assert.ok(d.days >= N2.NOB2.dueMin && d.days <= N2.NOB2.dueMax, `due ${d.days}`);
    // an item demand (rooms all met would leave only items; force the item path through the record)
    let md = O.raiseDemandNow(s, 'thane');
    if (md.kind !== 'item') { s.colony.mandates.length = 0; md = null; }
    if (!md) {
      const it = { ...O.demandFor(s, thane, 'thane'), kind: 'item', k: 'chair', m: null, gem: 0 };
      md = { id: 50, by: thane.id, office: 'thane', kind: 'item', k: it.k, m: it.m, n: 1, gem: 0, base: O.demandHeld(s, { k: it.k, m: it.m }), open: s.tick, due: s.tick + 12 * TICKS_PER_DAY, why: 'why_guest', sold: false };
      s.colony.mandates.push(md);
    }
    assert.equal(md.kind, 'item');
    assert.ok(N2.REASONS.some((r) => r.id === md.why), md.why);
    assert.ok(md.due - md.open >= N2.NOB2.dueMin * TICKS_PER_DAY && md.due - md.open <= N2.NOB2.dueMax * TICKS_PER_DAY);
    const dv = O.demandsView(s)[0];
    assert.ok(dv.reason.length > 10 && dv.daysLeft > 0 && dv.timePct === 100, JSON.stringify(dv));
    assert.equal(O.raiseDemandNow(s, 'thane'), null, 'one open demand per noble');
    // made: an item of the kind (and the material) appears
    const h = hearth(s);
    spawn(s, md.k, md.m || 'wood', 0, 1, h.x + 2, h.y + 2, md.gem ? { set: [['garnet', 0]] } : {}); recomputeStock(s);
    atDay(s);
    assert.equal(O.mandatesOf(s).length, 0, 'met');
    assert.ok(has(thane, 'nob_demand_met'));
    assert.ok(O.mandateRenown(s).reduce((x, y) => x + y, 0) >= N2.NOB2.renownMet);
  } finally { SZ.setNobles2(null); }
});
test('demands: a missed demand fires the justice hook once and "My demand was ignored"; none in the first year', () => {
  SZ.setNobles2(true);
  try {
    const { s, thane } = nobleHold('NOB-MISS');
    s.colony.mandates.push({ id: 77, by: thane.id, office: 'thane', kind: 'item', k: 'goblet', m: null, n: 1, gem: 1, base: 0, open: s.tick, due: s.tick + TICKS_PER_HOUR, why: 'why_oath', sold: false });
    let calls = 0;
    O.setMandateBrokenHook(() => { calls++; return true; });
    atDay(s); atDay(s); atDay(s);
    O.setMandateBrokenHook(null);
    assert.equal(calls, 1);
    assert.ok(has(thane, 'nob_demand_missed'));
    // the daily opening: never before the first year is out
    const r = O.officeRec(s);
    // v0.8.2 (W3-SHIP): the first year is DAYS_PER_YEAR (40 days), so play every day up to its last
    for (let k = 0; k < 60 && Math.floor(s.tick / TICKS_PER_DAY) < N2.NOB2.firstYearDays - 1; k++) { r.lastMandate[thane.id] = -100; atDay(s); }
    assert.ok(Math.floor(s.tick / TICKS_PER_DAY) < N2.NOB2.firstYearDays);
    assert.equal(O.mandatesOf(s).length, 0, 'none in the first year');
  } finally { SZ.setNobles2(null); }
});

function moodScene(seed, withRealm = true) {
  const s = colony(seed, { withRealm });
  stopAll(s);
  const c = s.col[0];
  c.sk[sk('masonry')][0] = 8;
  c.custom = false; c.prio = new Uint8Array(WORK_IDS.length).fill(3);
  const near = built(s, 'mason', 5, 2), far = built(s, 'mason', -9, 6);
  near.bills.push({ recipe: 'stone_table', mode: 'count', n: 3, paused: false });
  return { s, c, near, far };
}
test('strange mood: Inspired claims the workshop, gathers, makes a Legendary named artifact in realm.arts and the Annals', () => {
  SZ.setNobles2(true);
  try {
    const { s, c, near } = moodScene('NOB-MOOD');
    const em = SZ.startEmber(s, c, 'masonry');
    assert.equal(em.claim, near.id, 'the nearest free workshop');
    assert.ok(near.bills.every((b) => b.paused), 'no other bills run there');
    assert.deepEqual(em.got, em.demand.map(() => 0));
    let v = SZ.moodView(s);
    assert.equal(v.name, 'Inspired'); assert.equal(v.phase, 'gather'); assert.equal(v.done, 0);
    assert.ok(v.rows.some((r) => r.wanted), 'nothing in stock: Wanted');
    const h = hearth(s);
    for (const [k, m, n] of em.demand) spawn(s, k, m || (k === 'block' ? 'granite' : k === 'ingot' ? 'iron' : null), 0, n, h.x - 4, h.y + 4);
    recomputeStock(s);
    v = SZ.moodView(s);
    assert.ok(v.rows.every((r) => !r.wanted));
    // they fetch it themselves (haul jobs), then make it
    let sawGather = false, art = null;
    calm(s, 8 * TICKS_PER_DAY, () => {
      if (c.job && c.job.toils && c.job.toils.some((t) => t.t === 'moodGot')) sawGather = true;
      art = s.items.find((it) => it && it.maker === c.id && it.name && it.q === 5) || null;
      return !!art;
    });
    assert.ok(sawGather, 'a gather (haul) job');
    assert.ok(art, `a Legendary artifact (ember ${JSON.stringify(s.colony.ember)})`);
    assert.equal(art.q, 5);
    assert.equal(s.colony.ember, null);
    assert.ok(near.bills.every((b) => !b.paused && !b.mp), 'the claim is freed');
    const desc = SZ.artDescOf(s, art.id);
    assert.ok(desc && desc.includes('Legendary') && desc.includes(c.name), desc);
    const row = realmArts(s).find((r) => r[1] === art.name);
    assert.ok(row && row[2] === c.name && row[3] === 'Nob Hold', JSON.stringify(realmArts(s)));
    const ann = artifactsOf(s).find((a) => a.name === art.name);
    assert.ok(ann, 'the Annals list it');
    // save and reload: same hash
    const h0 = stateHash(s);
    const t = loadBlobSync(saveBlobSync(s));
    assert.equal(stateHash(t), h0);
    assert.deepEqual(t.realm.arts, s.realm.arts);
  } finally { SZ.setNobles2(null); }
});
test('Grim mood (the old whispered seizure): gathers what it takes and makes a Legendary piece, no grey aura', () => {
  SZ.setNobles2(true);
  try {
    const { s, c } = moodScene('NOB-GRIM', false);
    const h = hearth(s);
    spawn(s, 'block', 'granite', 0, 30, h.x - 4, h.y + 4); recomputeStock(s);
    const em = SZ.startWhispered(s, c);
    assert.equal(SZ.moodView(s).name, 'Grim mood');
    assert.ok(has(c, 'nob_grim_work') && !has(c, 'whispered_work'));
    let art = null;
    calm(s, 6 * TICKS_PER_DAY, () => !!(art = s.items.find((it) => it && it.maker === c.id && it.q === 5 && it.name) || null));
    assert.ok(art, 'made');
    assert.ok(N2.GRIM_NAMES.includes(art.name), art.name);
    assert.deepEqual(peopleRec(s).grey || [], [], 'no grey artifact');
    assert.ok(em.got.every((g, r) => g >= em.demand[r][2]));
  } finally { SZ.setNobles2(null); }
});
test('mood save mid-gather and reload continue identically', () => {
  SZ.setNobles2(true);
  try {
    const { s, c } = moodScene('NOB-SAVE', false);
    const em = SZ.startEmber(s, c, 'masonry');
    const h = hearth(s);
    for (const [k, m, n] of em.demand) spawn(s, k, m || (k === 'block' ? 'granite' : k === 'ingot' ? 'iron' : null), 0, n, h.x - 4, h.y + 4);
    recomputeStock(s);
    calm(s, TICKS_PER_DAY / 4);
    const t = loadBlobSync(saveBlobSync(s));
    assert.equal(stateHash(t), stateHash(s));
    for (let k = 0; k < TICKS_PER_DAY / 2; k++) { tick(s); tick(t); }
    assert.equal(stateHash(t), stateHash(s));
  } finally { SZ.setNobles2(null); }
});
test('NOBLES2 off: legacy moods and mandates, no claim, no demand fields', () => {
  SZ.setNobles2(false);
  try {
    const { s, c, near } = moodScene('NOB-OFF', false);
    const em = SZ.startEmber(s, c, 'masonry');
    assert.equal(em.claim, undefined); assert.equal(em.got, undefined);
    assert.ok(near.bills.every((b) => !b.paused));
    const a = colony('NOB-OFF2'), b = colony('NOB-OFF2');
    SZ.setNobles2(null);
    for (let k = 0; k < TICKS_PER_DAY; k++) tick(a);
    SZ.setNobles2(true);
    for (let k = 0; k < TICKS_PER_DAY; k++) tick(b);
    assert.equal(stateHash(a), stateHash(b), 'a young hold with no mood and no noble plays the same either way');
  } finally { SZ.setNobles2(null); }
});
test('Grieving maker: fetches a token of the dead and makes a Legendary memorial', async () => {
  const { kill } = await import('../../js/game/people/health.js');
  const { addOpinion } = await import('../../js/game/people/social.js');
  SZ.setNobles2(true);
  try {
    const { s, c } = moodScene('NOB-GRIEF', false);
    const dead = s.col[1];
    addOpinion(s, c.id, dead.id, 60);
    const h = hearth(s);
    spawn(s, 'figurine', null, 3, 1, h.x - 3, h.y + 5, { maker: dead.id });
    dead.hp.turned = true;
    kill(s, dead, 'cut', null);
    const em = SZ.startBrooding(s, c);
    assert.equal(SZ.moodView(s).name, 'Grieving maker');
    for (const [k, m, n] of em.demand) if (k !== 'token') spawn(s, k, m || (k === 'block' ? 'granite' : k === 'ingot' ? 'iron' : null), 0, n, h.x - 4, h.y + 4);
    recomputeStock(s);
    let art = null;
    calm(s, 5 * TICKS_PER_DAY, () => !!(art = s.items.find((it) => it && it.maker === c.id && it.name && /in memory of/.test(it.name)) || null));
    assert.ok(art, 'a memorial');
    assert.equal(art.q, 5);
    assert.ok(SZ.memorialFor(s, dead.id));
    assert.ok(/in memory of/.test(SZ.artDescOf(s, art.id)), SZ.artDescOf(s, art.id));
  } finally { SZ.setNobles2(null); }
});
test('realm store: records and world rows without arts read as empty; merge keeps one row per artifact and hold', async () => {
  const RS = await import('../../js/game/save/realmstore.js');
  assert.deepEqual(RS.realmArtsOf(null), []);
  assert.deepEqual(RS.realmArtsOf({ wid: 1 }), []);
  const a = [['a1', 'Stonesong', 'Ama', 'Nob Hold', 12]];
  assert.deepEqual(RS.mergeArts(a, [['a1', 'Stonesong', 'Ama', 'Nob Hold', 12], ['a1', 'Ironvow', 'Bo', 'Other Hold', 14]]).length, 2);
});

// ---- v0.8 W3-SHIP: the v8-w3-mood fixture (a real bot v4 hold with a strange mood mid-gather) loads and plays on ----
test('W3-SHIP fixture v8-w3-mood: loads mid-gather with its claim, and the mood view reads it', async () => {
  const { readFileSync } = await import('node:fs');
  const side = JSON.parse(readFileSync(new URL('../fixtures/v8-w3-mood.json', import.meta.url), 'utf8'));
  installSim({ stage: '2' });
  const { loadBlob } = await import('../../js/game/save/colonysave.js');
  const s = await loadBlob(new Uint8Array(readFileSync(new URL('../fixtures/v8-w3-mood.ecsave', import.meta.url))));
  assert.equal(stateHash(s), side.hashAtSave);
  const em = s.colony.ember;
  assert.ok(em && Array.isArray(em.got) && em.claim !== undefined, 'a NOBLES2 mood record');
  const got = em.got.reduce((a, g) => a + g, 0);
  assert.equal(got, side.at.got);
  const v = SZ.moodView(s);
  assert.equal(v.phase, 'gather');
  assert.equal(v.colId, side.at.colId);
});
