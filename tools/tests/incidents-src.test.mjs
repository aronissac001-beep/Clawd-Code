// Step C1.5 (EMBERCROWN-CITY.md 12.2; section 1.5, H4): disasters and boons from the sim. Owner H (G rows).
// Oracle: every incident row has a `src`; in unit scenes each sim disaster fires only when its sim condition holds and
// never otherwise over 300 days; under the arrivals rules (st.v >= 2) migrants come only as waves (no tier-up group);
// below st.v 2 nothing of this runs (the legacy-hash rule).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable } from '../../js/game/realm/query.js';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY, DAYS_PER_YEAR, dayOf, yearOf, seasonOf } from '../../js/game/core/time.js';
import { PLANE, N, W, zS } from '../../js/game/core/grid.js';
import { FIX, newBuilding } from '../../js/game/core/schema.js';
import { hash32 } from '../../js/game/core/rand.js';
import { storyteller } from '../../js/game/threat/index.js';
import { incidentList, incidentDef, checkIncident, INCIDENT_SRCS, SIM_SRCS } from '../../js/game/threat/incidents.js';
import { SIM, SIM_RULES, SIM_ORDER, simDay, simHour, simLive, sparkDay } from '../../js/game/threat/events2.js';
import { all, def } from '../../js/game/threat/defs.js';
import { setWeather, weatherToV2 } from '../../js/game/world/weather.js';
import { ensureWorld } from '../../js/game/world/worldrec.js';
import { burning } from '../../js/game/world/fire.js';
import { setPlant } from '../../js/game/world/terrain.js';
import { spawn as spawnItem, destroy } from '../../js/game/work/items.js';
import { addLegend } from '../../js/game/colony/legends.js';
import { addOpinion } from '../../js/game/people/social.js';
import { DATA as DINC } from '../../js/data/incidents.js';
import { DATA as DSTARTS } from '../../js/data/starts.js';

const H1 = TICKS_PER_HOUR, D1 = TICKS_PER_DAY;
installSim({ stage: '2', reset: true, checks: true });
const R = buildRealm({ seed: 11 }, { history: true });
let RX = 0, RY = 0;
for (let i = 0; i < R.n * R.n; i++) if (isEmbarkable(R, i)) { RX = i % R.n; RY = (i / R.n) | 0; break; }
const S = foundColony({ seed: 'C15', name: 'Test Hold', realm: R, rx: RX, ry: RY, start: null, d: 20 });
S.rt.realm = R;
const EMB = structuredClone(S.realm.embark), LEG = S.legend, BLD = S.bld.length;
const CROP = all('plant').findIndex((p) => p.kind === 'crop') + 1;
const BESPOKE = ['fire', 'brawl', 'hollow_whisper', 'blight_surge', 'crop_blight', 'grey_cough', 'deep_tremor', 'cold_snap', 'drought', 'flood',
  'vermin', 'lost_cache'];
const isFood = (it) => { const d = it && def('item', it.k); return !!d && (d.cat === 'rawfood' || d.cat === 'meals'); };

/** A quiet hold under the arrivals rules: no flame by fuel, no break, content people, untainted, clear and dry, no air, no
 *  loose food, a full Hearth, no crops, the founding legends, the sim record fresh. */
function quiet(s, day = 3) {
  s.tick = day * D1 + SIM.hour * H1;
  s.st.v = 2;
  s.realm.embark = structuredClone(EMB);
  s.realm.embark.taint = 0;
  s.realm.embark.climate = { ...EMB.climate, mean: 10, fronts: [] };
  s.realm.embark.biome = 'greenvale'; s.realm.embark.river = null; s.realm.embark.wild = 0; s.realm.embark.massifPct = 0;
  s.realm.ev = []; s.realm.wars = []; s.realm.sites = []; s.realm.civ = null; s.realm.bind = {};
  ensureWorld(s).weather = weatherToV2({ kind: 'clear', since: s.tick, until: s.tick + 400 * D1 });
  s.rt.air = null;
  s.legend = LEG;
  s.bld.length = BLD;
  for (let i = 0; i < N; i++) if (s.L.plant[i] === CROP) setPlant(s, i, 0, 0);
  for (const it of s.items.slice()) if (isFood(it)) destroy(s, it.id);
  for (const c of s.col) { c.mood = 60 * FIX; c.breakState = null; c.hp.illness = null; c.thoughts = []; }
  s.st.letters = []; s.st.cooldowns = {}; s.st.dis = []; delete s.st.sim;
  return s;
}
const letters = (s, fn) => { const n0 = s.rt.events.length; fn(); return s.rt.events.slice(n0).filter((e) => e.name === 'letter').map((e) => e.data); };
/** The rule `id` holds now; it fires (once), and with its cause gone does not fire again. */
function onOff(s, id, on, off = null, check = null) {
  quiet(s);
  assert.equal(SIM_RULES[id].when(s), null, `${id}: no condition in a quiet hold`);
  assert.ok(!simDay(s).includes(id), `${id}: does not fire in a quiet hold`);
  on(s);
  assert.notEqual(SIM_RULES[id].when(s), null, `${id}: the condition holds once set`);
  let fired;
  const out = letters(s, () => { fired = simDay(s); });
  assert.ok(fired.includes(id), `${id}: fires on its condition`);
  if (check) check(s, out);
  assert.ok(!simDay(s).includes(id), `${id}: not again inside its cooldown`);
  if (off) { off(s); s.st.cooldowns = {}; assert.ok(!simDay(s).includes(id), `${id}: not once the condition lapsed`); }
}
const surf = (x, y) => zS * PLANE + y * W + x;
function openTile(s, x0 = 60, y0 = 60) {
  for (let y = y0; y < y0 + 30; y++) for (let x = x0; x < x0 + 30; x++) {
    let ok = true;
    for (let dy = -1; dy <= 3 && ok; dy++) for (let dx = -1; dx <= 3 && ok; dx++) { const i = surf(x + dx, y + dy); ok = s.rt.walkCost[i] !== 0 && !s.L.plant[i] && s.rt.occ[i] < 0 && !(s.rt.itemAt && s.rt.itemAt[i] >= 0); }
    if (ok) return [x, y];
  }
  throw new Error('no open ground');
}

test('C1.5 data: every incident row has a src; the night hordes are retired; the start text names no storyteller', () => {
  for (const d of DINC.incident) {
    assert.ok(INCIDENT_SRCS.includes(d.src), `${d.id}: src ${d.src}`);
    assert.deepEqual(checkIncident(d), [], d.id);
  }
  assert.deepEqual(DINC.incident.filter((d) => d.src === 'retired').map((d) => d.id).sort(), ['ember_gutter', 'hollow_horde', 'hollow_rift', 'lone_husks']);
  for (const id of BESPOKE.concat(['starfall'])) assert.ok(SIM_SRCS.includes(incidentDef(id).src), `${id}: a sim source`);
  for (const id of SIM_ORDER) assert.ok(SIM_SRCS.includes(incidentDef(id).src), `${id}: every sim rule is a sim-sourced row`);
  for (const d of DINC.incident) if (SIM_SRCS.includes(d.src)) assert.ok(SIM_ORDER.includes(d.id), `${d.id}: a sim-sourced row has a rule`);
  assert.ok(checkIncident({ ...DINC.incident[0], src: undefined }).some((e) => e.endsWith('.src')), 'a row without src is an error');
  assert.ok(!DSTARTS.start.some((r) => /storyteller/i.test(r.text || '')), 'no start text names the storyteller');
});

test('C1.5 legacy: below st.v 2 the sim rules never run (no record, no cooldown, no letter)', () => {
  const s = quiet(S);
  s.st.v = 1;
  assert.equal(simLive(s), false);
  { const [fx, fy] = openTile(s, 70, 40); spawnItem(s, 'berries', null, 0, 75, fx, fy, { z: zS }); }   // a condition that would fire (vermin)
  const out = letters(s, () => { for (let h = 0; h < 48; h++) { s.tick = 3 * D1 + h * H1; simHour(s); } });
  assert.equal(s.st.sim, undefined);
  assert.deepEqual(s.st.cooldowns, {});
  assert.equal(out.length, 0);
});

test('C1.5 scenes: each sim disaster fires on its condition, and only then', () => {
  const s = S;
  onOff(s, 'fire', (x) => {
    const [fx, fy] = openTile(x), b = newBuilding(9000, 'forge', fx, fy, 0, null, { st: 'done', z: zS });
    x.bld.push(b);
    x.__wood = spawnItem(x, 'wood', null, 0, 20, fx - 1, fy, { z: zS });
    x.__at = surf(fx - 1, fy);
    // v0.9.8: a spark catches only on some days (events2.js sparkDay): move to the next such day
    while (!sparkDay(x, Math.floor(x.tick / D1))) x.tick += D1;
  }, (x) => { destroy(x, x.__wood.id); }, (x, out) => {
    assert.ok(burning(x, x.__at), 'the wood by the forge burns');
    assert.match(out.find((l) => l.inc === 'fire').text, /^Fire! Flames have caught the wood beside the forge and anvil\. Keep .* flames\.$/, 'the letter says what and why');
  });
  onOff(s, 'brawl', (x) => {
    const [a, b] = x.col.filter((c) => !c.hp.dead).sort((p, q) => p.id - q.id);
    addOpinion(x, a.id, b.id, -60);
    a.breakState = { id: 'tantrum', sev: 'minor', until: x.tick + 6 * H1 };
  }, (x) => { for (const c of x.col) c.breakState = null; }, (x, out) => assert.ok(out.some((l) => l.inc === 'brawl')));
  onOff(s, 'hollow_whisper', (x) => { x.realm.embark.taint = 40; x.col.find((c) => !c.hp.dead).mood = 5 * FIX; },
    (x) => { x.realm.embark.taint = 0; }, (x, out) => assert.ok(out.some((l) => l.inc === 'hollow_whisper')));
  onOff(s, 'blight_surge', (x) => { x.realm.embark.taint = 160; ensureWorld(x).weather.wet = 220; },
    (x) => { ensureWorld(x).weather.wet = 0; }, (x, out) => assert.ok(out.some((l) => l.inc === 'blight_surge')));
  onOff(s, 'crop_blight', (x) => {
    const [cx, cy] = openTile(x, 30, 30);
    for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) setPlant(x, surf(cx + dx, cy + dy), CROP, 200);
    ensureWorld(x).weather.wet = 220;
  }, (x) => { ensureWorld(x).weather.wet = 0; }, (x, out) => assert.ok(out.some((l) => l.inc === 'crop_blight')));
  onOff(s, 'grey_cough', (x) => { x.st.sim = { foul: { [x.col.find((c) => !c.hp.dead).id]: SIM.foulH }, deep: zS }; },
    null, (x) => assert.ok(x.col.some((c) => c.hp.illness && c.hp.illness.id === 'grey_cough')));
  onOff(s, 'deep_tremor', (x) => { addLegend(x, 'l', 1); }, (x) => { x.legend = LEG; },
    (x, out) => assert.ok(out.some((l) => l.inc === 'deep_tremor')));
  onOff(s, 'cold_snap', (x) => { setWeather(x, 'coldsnap', 48); }, (x) => { setWeather(x, 'clear', 400 * 24); },
    (x, out) => assert.ok(out.some((l) => l.inc === 'cold_snap')));
  onOff(s, 'drought', (x) => { setWeather(x, 'drought', 96); }, (x) => { setWeather(x, 'clear', 400 * 24); },
    (x, out) => assert.ok(out.some((l) => l.inc === 'drought')));
  onOff(s, 'vermin', (x) => { const [fx, fy] = openTile(x, 70, 40); x.__food = spawnItem(x, 'berries', null, 0, 75, fx, fy, { z: zS }); },
    (x) => { for (const it of x.items.slice()) if (isFood(it)) destroy(x, it.id); }, (x, out) => assert.ok(out.some((l) => l.inc === 'vermin')));
  // ember_gutter is retired (v0.6.2: no Hearth): its row never fires
  assert.equal(incidentDef('ember_gutter').src, 'retired');
  // lost cache: a new deepest level, once per level
  quiet(s); simDay(s);
  assert.equal(s.st.sim.deep, zS);
  addLegend(s, 'l', zS - SIM.cacheLevels);
  const n0 = s.items.filter(Boolean).length;
  assert.ok(simDay(s).includes('lost_cache'));
  assert.ok(s.items.filter(Boolean).length > n0, 'goods turned up');
  s.st.cooldowns = {};
  assert.ok(!simDay(s).includes('lost_cache'), 'the same level gives no second cache');
  // flood: the river must rise over open deep water; with none on this map the condition never holds
  quiet(s);
  ensureWorld(s).weather.surge = s.tick + 10 * H1;
  const river = SIM_RULES.flood.when(s) !== null;
  assert.equal(simDay(s).includes('flood'), river);
  quiet(s);
  assert.equal(SIM_RULES.flood.when(s), null, 'no surge, no flood');
});

// v0.12.3: the rule asked only for a river, so every hold by one flooded on day 3 and again every 15 days, by the clock,
// under a letter that blamed the rain.
test('the river rises for rain, in Thaw or Ashfall, never by the clock', () => {
  const wet = (x) => { x.realm.embark.river = { in: 'w', out: 'e', cls: 2 }; ensureWorld(x).weather.wet = 200; };
  onOff(S, 'mere_surge', wet, (x) => { const w = ensureWorld(x).weather; w.wet = 0; w.surge = 0; }, (x, out) => assert.ok(out.some((l) => l.inc === 'mere_surge')));
  // a river and dry weather: nothing, on any day of the year
  quiet(S); S.realm.embark.river = { in: 'w', out: 'e', cls: 2 };
  for (let day = 0; day < DAYS_PER_YEAR; day++) { S.tick = day * D1 + SIM.hour * H1; assert.equal(SIM_RULES.mere_surge.when(S), null, `dry day ${day}`); }
  // rain in Highsun or Deepdark: the row says Thaw and Ashfall
  wet(S);
  for (let day = 0; day < DAYS_PER_YEAR; day++) { S.tick = day * D1 + SIM.hour * H1; assert.equal(SIM_RULES.mere_surge.when(S) !== null, [0, 2].includes(seasonOf(S.tick)), `wet day ${day}`); }
});

test('C1.5 property: over 300 days a sim incident fires exactly when its condition holds (cooldown permitting)', () => {
  const s = quiet(S, 0);
  const count = Object.fromEntries(SIM_ORDER.map((id) => [id, 0]));
  for (let day = 0; day < 300; day++) {
    s.tick = day * D1 + SIM.hour * H1;
    const due = SIM_ORDER.filter((id) => { const u = s.st.cooldowns[`inc:${id}`]; return (u === undefined || day >= u) && !(incidentDef(id).cat === 'disaster' && day < SIM.quietDays) && SIM_RULES[id].when(s) !== null; });
    const fired = simDay(s), bad = due.filter((id) => incidentDef(id).cat === 'disaster');
    assert.deepEqual(fired, due.filter((id) => !bad.slice(1).includes(id)), `day ${day}: what is due, one disaster at most`);
    for (const id of fired) count[id]++;
  }
  for (const id of BESPOKE) assert.equal(count[id], 0, `${id}: never in a quiet hold over 300 days`);
  // starfall: only on the star day of a star year
  for (let day = 0; day < 300; day++) {
    s.tick = day * D1;
    const h = hash32('starfall', s.seed >>> 0, yearOf(s.tick)), star = h % SIM.starYears === 0 && dayOf(s.tick) % DAYS_PER_YEAR === (h >>> 8) % DAYS_PER_YEAR;
    assert.equal(SIM_RULES.starfall.when(s) !== null, star, `starfall day ${day}`);
  }
});

test('C1.5 migrants come only as waves: no tier-up group under the arrivals rules', () => {
  for (const v of [1, 2]) {
    const s = quiet(S);
    s.st.v = v;
    s.st.queue = s.st.queue.filter((e) => e.inc !== 'migrants');
    s.colony.tier = 2; s.st.cooldowns['tier:migrants'] = 0;
    s.tick = 3 * D1 + 10 * H1;
    storyteller.storytellerSystem(s);
    assert.equal(s.st.queue.some((e) => e.inc === 'migrants'), v === 1, `st.v ${v}`);
  }
});
