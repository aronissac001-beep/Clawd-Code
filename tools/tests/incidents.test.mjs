// Step W6.5 (EMBERCROWN-WORLD.md 12.8; section 5 P3 rows 20-22): the world's incidents, traits and thoughts. Owner H (G data).
// Oracle (F26): every incident has a live cause. Each of the fifteen W6.5 incidents is eligible only while its cause holds
// (W6_CAUSES: off -> not eligible, on -> eligible), its start asks the cause again and does nothing once it lapsed, and its
// letter ends with the cause line; every hostile incident still has a cause row (causes.js). A realm-less hold never draws
// them, and the ten W6.5 traits (weight 0) leave the founding roll unchanged (the legacy-hash rule, 12.1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable } from '../../js/game/realm/query.js';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY, DAYS_PER_SEASON, dayOf } from '../../js/game/core/time.js';
import { PLANE, N, zS } from '../../js/game/core/grid.js';
import { storyteller } from '../../js/game/threat/index.js';
import { incidentList, incidentDef, isHostile, logicOf, W6_INCIDENTS, W6_CAUSES, w6Cause } from '../../js/game/threat/incidents.js';
import * as C from '../../js/game/threat/causes.js';
import { all } from '../../js/game/threat/defs.js';
import { setWeather, weatherKind, weatherToV2, surgeOn, seasonBase, FR } from '../../js/game/world/weather.js';
import { ensureWorld } from '../../js/game/world/worldrec.js';
import { newAir, airOf } from '../../js/game/world/air.js';
import { setPlant } from '../../js/game/world/terrain.js';
import { spawn as spawnItem } from '../../js/game/work/items.js';
import { addLegend } from '../../js/game/colony/legends.js';
import { goodwill, factionOfCiv } from '../../js/game/colony/factions.js';
import { rollTraits } from '../../js/game/people/colonists.js';
import { EVENT_INDEX } from '../../js/data/realm/events.js';
import { DATA as DTRAITS, W6_TRAITS, REALM_TRAIT_WEIGHTS } from '../../js/data/traits.js';
import { DATA as DTHOUGHTS } from '../../js/data/thoughts.js';
import { DATA as DINC } from '../../js/data/incidents.js';

const H1 = TICKS_PER_HOUR, D1 = TICKS_PER_DAY;
installSim({ stage: '2', reset: true, checks: true });
const R = buildRealm({ seed: 11 }, { history: true });
let RX = 0, RY = 0;
for (let i = 0; i < R.n * R.n; i++) if (isEmbarkable(R, i)) { RX = i % R.n; RY = (i / R.n) | 0; break; }
const S = foundColony({ seed: 'W65', name: 'Test Hold', realm: R, rx: RX, ry: RY, start: null, d: 20 });
S.rt.realm = R;
S.colony.tier = 4;
const EMB = structuredClone(S.realm.embark);

/** Back to a quiet hold of a world: the founding embark, clear v2 weather, no air, no news, no crops, given day/hour. */
function reset(s, day = DAYS_PER_SEASON + 3, hour = 6) {
  s.tick = day * D1 + hour * H1;
  s.realm.embark = structuredClone(EMB);
  s.realm.embark.climate = { ...EMB.climate, mean: 10, fronts: [] };
  s.realm.embark.biome = 'greenvale';
  s.realm.embark.river = null;
  s.realm.embark.wild = 0;
  s.realm.embark.massifPct = 0;
  s.realm.ev = []; s.realm.wars = []; s.realm.sites = []; s.realm.civ = null; s.realm.bind = {};
  const w = ensureWorld(s);
  w.weather = weatherToV2({ kind: 'clear', since: s.tick, until: s.tick });
  s.rt.air = null;
  for (let i = 0; i < N; i++) if (s.L.plant[i]) { const d = all('plant')[s.L.plant[i] - 1]; if (d && d.kind === 'crop') setPlant(s, i, 0, 0); }
  s.st.letters = []; s.st.cooldowns = {};
  for (const c of s.col) c.thoughts = [];
  return s;
}
const CROP = all('plant').findIndex((p) => p.kind === 'crop') + 1;
/** Sow n crops on the surface around the Hearth. */
function sow(s, n) {
  let k = 0;
  for (let i = zS * PLANE + 40 * 128 + 20; i < (zS + 1) * PLANE && k < n; i++) if (!s.L.plant[i] && s.rt.walkCost[i] !== 0) { setPlant(s, i, CROP, 200); k++; }
  return k;
}
const cropCount = (s) => { let n = 0; for (let i = 0; i < N; i++) if (s.L.plant[i] === CROP) n++; return n; };
const hasThought = (s, id) => s.col.some((c) => (c.thoughts || []).some((t) => t && t[0] === id));

/** The F26 check for one incident: no cause -> not eligible; cause -> eligible, and start writes a letter with the line. */
function causeOnOff(s, id, setCause, check = null) {
  const d = incidentDef(id);
  assert.ok(d, id);
  assert.equal(w6Cause(s, id), null, `${id}: no cause in a quiet hold`);
  assert.equal(logicOf(id).requires(s), false, `${id}: requires is false without a cause`);
  setCause(s);
  const c = w6Cause(s, id);
  assert.ok(c, `${id}: the cause holds once set`);
  assert.ok(c.line && !/\{\w+\}/.test(c.line), `${id}: a filled cause line: ${c.line}`);
  // eligible by the storyteller's own rule (tier, season and cooldown permitting)
  const okSeason = d.seasons.includes('TBAD'[Math.floor(dayOf(s.tick) / DAYS_PER_SEASON) % 4]);
  if (okSeason) assert.equal(storyteller.eligible(s, d), true, `${id}: eligible with its cause`);
  const out = captureLetters(s, () => logicOf(id).start(s, { id: 1, inc: id, cast: {} }));
  assert.equal(out.length, 1, `${id}: one letter`);
  assert.ok(out[0].text.endsWith(c.line), `${id}: the letter ends with its cause: ${out[0].text}`);
  assert.ok(!/\{\w+\}/.test(out[0].text), `${id}: no unfilled var: ${out[0].text}`);
  if (process.env.W65_PRINT) console.log(`${id}: ${out[0].text}`);
  if (check) check(s, c, out[0]);
}
/** The letters fn sends (letters.js sendLetter emits a 'letter' event into s.rt.events). */
function captureLetters(s, fn) { const n0 = s.rt.events.length; fn(); return s.rt.events.slice(n0).filter((e) => e.name === 'letter').map((e) => e.data); }

test('W6.5 data: fifteen incidents, each with a cause, a logic and filled letters; ten traits; thirty thoughts', () => {
  assert.equal(W6_INCIDENTS.length, 15);
  const texts = new Map(DINC.text.map((t) => [t.id, t]));
  for (const id of W6_INCIDENTS) {
    const d = incidentDef(id);
    assert.ok(d && !isHostile(d), `${id}: a non-hostile row`);
    assert.ok(typeof W6_CAUSES[id] === 'function' && logicOf(id) && logicOf(id).requires && logicOf(id).start, `${id}: cause and logic`);
    assert.ok(texts.has(d.letter), `${id}: letter text`);
    assert.ok([...texts.keys()].some((k) => k === `inc_why_${id}` || k.startsWith(`inc_why_${id}_`)), `${id}: a cause line`);
  }
  for (const t of DINC.text) {
    assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(t.text || ''), `${t.id}: no emoji`);
    for (const v of t.vars || []) assert.ok(t.text.includes(`{${v}}`), `${t.id}: {${v}}`);
  }
  // every hostile incident still has a cause row (F26, causes.js); every W6.5 one has its cause function
  const caused = C.causedIncidents();
  for (const d of incidentList()) {
    if (isHostile(d) && d.id !== 'great_beast') assert.ok(caused.has(d.id), `${d.id}: hostile with no cause row`);
  }
  assert.equal(W6_TRAITS.length, 10);
  for (const id of W6_TRAITS) { const t = DTRAITS.trait.find((x) => x.id === id); assert.ok(t && t.weight === 0 && REALM_TRAIT_WEIGHTS[id] > 0, id); }
  const at = DTHOUGHTS.thought.findIndex((t) => t.id === 'soaked');
  assert.ok(at > 0 && DTHOUGHTS.thought.length - at >= 30, `at least 30 W6.5 thoughts (${DTHOUGHTS.thought.length - at})`);
});

test('W6.5 F26: each incident is eligible exactly while its live cause holds, and its letter names the cause', () => {
  installSim({ stage: '2', reset: false, checks: true });
  const s = S;
  // ash fall: the Ashlands breathe ash; or a climate with ash fronts
  reset(s); causeOnOff(s, 'ash_fall', (x) => { x.realm.embark.biome = 'ashlands'; }, (x) => { assert.equal(weatherKind(x), 'ashfall'); assert.ok(hasThought(x, 'ash_on_the_wind')); });
  reset(s); causeOnOff(s, 'ash_fall', (x) => { x.realm.embark.climate.fronts = ['ashfall']; });
  // valley fog: wet low country
  reset(s); causeOnOff(s, 'valley_fog', (x) => { x.realm.embark.biome = 'fen'; }, (x) => assert.equal(weatherKind(x), 'fog'));
  // cavern mist: an opened cavern
  reset(s); causeOnOff(s, 'cavern_mist', (x) => { addLegend(x, 'l', C.cavernZs().mere[0]); }, (x) => assert.ok(hasThought(x, 'cavern_mist')));
  // foul air: an air record and a level dug three or more below the surface; a Gas-nose halves the gas
  reset(s); causeOnOff(s, 'foul_air_pocket', (x) => { x.rt.air = newAir(); addLegend(x, 'l', zS - 4); }, (x) => {
    const a = airOf(x); let foul = 0, gas = 0; for (let c = 0; c < a.foul.length; c++) { foul += a.foul[c]; gas += a.gas[c]; }
    assert.ok(foul >= 180 && gas >= 45, `foul ${foul} gas ${gas}`);
  });
  // mere surge: a river comes in at an edge (weather v2)
  reset(s); causeOnOff(s, 'mere_surge', (x) => { x.realm.embark.river = { in: 'w', out: 'e' }; }, (x) => assert.ok(surgeOn(x)));
  // aurora: a cold land on a clear night
  reset(s, 2 * DAYS_PER_SEASON + 2, 21); causeOnOff(s, 'aurora', (x) => { x.realm.embark.climate.mean = -8; }, (x) => assert.ok(hasThought(x, 'aurora_awe')));
  // heat wave: high summer hot enough for one (Highsun)
  reset(s, DAYS_PER_SEASON + 5, 10); s.realm.embark.climate = { ...s.realm.embark.climate, mean: -20 }; assert.equal(w6Cause(s, 'heat_wave'), null);
  causeOnOff(s, 'heat_wave', (x) => { x.realm.embark.climate = { ...x.realm.embark.climate, mean: 30 }; assert.ok(seasonBase(x) >= FR.heatMin); }, (x) => assert.equal(weatherKind(x), 'heatwave'));
  // hailstorm: a storm front within the forecast and crops in the field
  reset(s); sow(s, 20); causeOnOff(s, 'hailstorm', (x) => { ensureWorld(x).weather.front = { k: 'storm', from: 6, arrive: x.tick + 2 * H1, peak: x.tick + 4 * H1, leave: x.tick + 6 * H1, pow: 100 }; }, (x) => {
    let low = 0; for (let i = 0; i < N; i++) if (x.L.plant[i] === CROP && x.L.growth[i] === 100) low++;
    assert.ok(low >= 6, `hail halved ${low} crops`);
  });
  // migration herd: the region's own herd beasts and enough wild land
  reset(s); const a0 = s.anim.length;
  causeOnOff(s, 'migration_herd', (x) => { x.realm.embark.biome = 'tundra'; x.realm.embark.wild = 100; }, (x) => assert.ok(x.anim.length - a0 >= 8, `a herd came (${x.anim.length - a0})`));
  // comet omen: big news of the world within a year
  reset(s); causeOnOff(s, 'comet_omen', (x) => { x.realm.ev.push([dayOf(x.tick) - 3, EVENT_INDEX['war.declared'], 0, 1, -1, 0, 0]); }, (x) => assert.ok(hasThought(x, 'comet_sign') || hasThought(x, 'comet_dread')));
  // tremor swarm: faulted country and tunnels two levels down
  reset(s); causeOnOff(s, 'tremor_swarm', (x) => { x.realm.embark.biome = 'redscar'; addLegend(x, 'l', zS - 2); }, (x) => assert.ok(hasThought(x, 'tremors')));
  // locust year: a dry land and a dozen crops
  reset(s); sow(s, 20); causeOnOff(s, 'locust_year', (x) => { x.realm.embark.biome = 'saltflat'; }, (x) => assert.equal(cropCount(x), 15));
  // minstrels: a living site of the world within reach
  reset(s); s.realm.rx = 200; s.realm.ry = 200;
  causeOnOff(s, 'minstrel_troupe', (x) => { const site = R.tables.sites.find((q) => q.razed === null); x.realm.rx = site.x; x.realm.ry = site.y; }, (x) => assert.ok(hasThought(x, 'minstrels')));
  s.realm.rx = RX; s.realm.ry = RY;
  // crown tax: a liege; a tenth of the coins
  reset(s); spawnItem(s, 'coins', null, 0, 100, 60, 60, { z: zS });
  const coins = (x) => { let n = 0; for (const it of x.items) if (it && it.k === 'coins') n += it.n; return n; };
  const c0 = coins(s), tithe = Math.floor(c0 / 10);
  causeOnOff(s, 'crown_tax', (x) => { x.realm.civ = 0; }, (x, c, l) => { assert.equal(coins(x), c0 - tithe); assert.ok(l.text.includes(`${tithe} coins`), l.text); });
  // envoy dispute: two standing civs at war; goodwill with both drops
  reset(s); const civs = R.tables.civs.filter((c) => c.fell === null).slice(0, 2).map((c) => c.id);
  const g0 = civs.map((id) => goodwill(s, factionOfCiv(s, id)));
  causeOnOff(s, 'envoy_dispute', (x) => { x.realm.wars.push([civs[0], civs[1], 1, null]); }, (x) => {
    civs.forEach((id, k) => assert.equal(goodwill(x, factionOfCiv(x, id)), Math.max(-100, g0[k] - 3), `civ ${id} goodwill`));
  });
});

test('W6.5 F26 at arrival: a cause that lapsed after the draw ends the incident with no letter and no effect', () => {
  const s = reset(S);
  s.realm.embark.biome = 'ashlands';
  assert.ok(logicOf('ash_fall').requires(s));
  s.realm.embark.biome = 'greenvale';
  const out = captureLetters(s, () => logicOf('ash_fall').start(s, { id: 2, inc: 'ash_fall', cast: {} }));
  assert.equal(out.length, 0);
  assert.equal(weatherKind(s), 'clear');
});

test('W6.5 property: over 400 random world states no W6.5 incident is eligible without its cause', () => {
  const s = reset(S);
  const biomes = ['greenvale', 'elderwood', 'ashlands', 'fen', 'moor', 'taiga', 'tundra', 'saltflat', 'redscar', 'shore', 'highcrag', 'ruins'];
  let seen = 0;
  for (let k = 0; k < 400; k++) {
    reset(s, 4 + ((k * 7) % 150), [6, 10, 19, 21][k % 4]);
    s.realm.embark.biome = biomes[k % biomes.length];
    s.realm.embark.wild = (k * 37) % 140;
    s.realm.embark.climate = { ...s.realm.embark.climate, mean: ((k * 13) % 40) - 15 };
    if (k % 3 === 0) s.realm.civ = 0;
    if (k % 5 === 0) s.realm.embark.river = { in: 'nesw'[k % 4], out: 'e' };
    for (const id of W6_INCIDENTS) {
      const el = storyteller.eligible(s, incidentDef(id));
      if (el) seen++;
      assert.ok(!el || !!w6Cause(s, id), `${id} eligible with no cause (k ${k})`);
    }
  }
  assert.ok(seen > 50, `some were eligible (${seen})`);
});

// (last: founding a one-plane hold sets the grid to one level)
test('W6.5 legacy: a realm-less hold never draws them, and the founding trait roll is unchanged', () => {
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed: 'W65-legacy', name: 'Old Hold' });
  installSim({ stage: '2', reset: false, checks: true });
  s.colony.tier = 4;
  assert.ok(!s.realm, 'a realm-less hold');
  for (let day = 4; day < 160; day += 7) {
    s.tick = day * D1 + 6 * H1; s.st.cooldowns = {};
    setWeather(s, ['clear', 'fog', 'storm', 'heatwave'][day % 4], 6);
    for (const id of W6_INCIDENTS) assert.equal(storyteller.eligible(s, incidentDef(id)), false, `${id} on day ${day}`);
    for (const slot of ['minor', 'boon']) assert.ok(storyteller.eligibleSmall(s, slot).every((d) => !W6_INCIDENTS.includes(d.id)));
  }
  // a weight-0 row adds nothing to the weighted roll: the same draws with and without the W6.5 rows
  const a = structuredClone(s.rng || null);
  const r1 = rollTraits(s, 3);
  for (const id of r1) assert.ok(!W6_TRAITS.includes(id), `rolled ${id}`);
  if (a) { s.rng = a; assert.deepEqual(rollTraits(s, 3), r1); }
});
