// Embark provisions (BIOME step; owner G data js/data/realm/params.js EMBARK_KIT, B js/game/world/mapgen3.js). A region
// hold whose year opens out of the growing season, or lies under drought, carries hearthroot for the days it must wait for
// its first harvest; a region that opens in its growing season, and every realm-less hold, carries the preset's stock only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRealm } from '../../js/game/realm/gen.js';
import { idx, isEmbarkable } from '../../js/game/realm/query.js';
import { regionOpts } from '../../js/game/realm/region.js';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { provisionDays } from '../../js/game/world/mapgen3.js';
import { climateTable } from '../../js/game/world/weather.js';
import { EMBARK_KIT } from '../../js/data/realm/params.js';
import { WORLD } from '../../js/data/worldgen.js';
import { DATA as STARTS } from '../../js/data/starts.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

installSim({ stage: '2' });
const K = EMBARK_KIT, GM = WORLD.weather.climate.growMin;
const preset = STARTS.start.find((x) => x.default);
const hearthroot = (s) => s.items.reduce((a, it) => a + (it && it.k === 'hearthroot' ? it.n : 0), 0);

test('provisionDays: the cold opening, the drought days and the cap', () => {
  assert.equal(provisionDays(null), 0, 'a realm-less climate (greenvale) opens in its growing season');
  assert.equal(provisionDays({ climate: { mean: 16, amp: 9, rain: 128, season: 0 } }), 0);
  const cold = { mean: -8, amp: 20, rain: 129, season: 15 }, t = climateTable(cold);
  let wait = 0; while (t.day[wait] < GM) wait++;
  assert.ok(wait > 0);
  assert.equal(provisionDays({ climate: cold }), Math.min(K.maxDays, wait));
  assert.equal(provisionDays({ climate: { mean: 26, amp: 17, rain: 0, season: 0 } }), K.droughtDays, 'a drought adds its days');
  assert.equal(provisionDays({ climate: { mean: -20, amp: 5, rain: 10, season: 2 } }), K.maxDays, 'never past maxDays');
});

test('a cold region hold carries the provisions; a warm one and a realm-less hold do not', () => {
  const realm = buildRealm({ seed: 3 }, { history: false });
  let cold = null, warm = null;
  for (let ry = 0; ry < realm.n && !(cold && warm); ry++) for (let rx = 0; rx < realm.n && !(cold && warm); rx++) {
    if (!isEmbarkable(realm, idx(realm, rx, ry))) continue;
    const d = provisionDays(regionOpts(realm, rx, ry));
    if (!cold && d >= 6) cold = [rx, ry, d];
    if (!warm && d === 0) warm = [rx, ry, d];
  }
  assert.ok(cold && warm, 'world 3 has a cold and a warm embarkable region');
  const base = preset.items.hearthroot | 0, band = preset.band.length;
  const sc = foundColony({ realm, rx: cold[0], ry: cold[1] });
  assert.equal(hearthroot(sc), base + Math.ceil((cold[2] * band * K.nutrDay) / K.perUnit), `cold region ${cold} (${provisionDays(sc.realm.embark)} days)`);
  const sw = foundColony({ realm, rx: warm[0], ry: warm[1] });
  assert.equal(hearthroot(sw), base, `warm region ${warm}`);
  assert.equal(hearthroot(foundColony({ seed: 7, d: 20 })), base, 'a realm-less fortress');
  assert.equal(hearthroot(foundColony({ seed: 7 })), base, 'a realm-less legacy hold');
});

test('a region hold has iron within REGION_GUARANTEE.ironNear of the Hearth', async () => {
  const { REGION_GUARANTEE } = await import('../../js/data/realm/params.js');
  const { depositId } = await import('../../js/game/world/defs.js');
  const G = REGION_GUARANTEE.ironNear, iron = depositId('iron'), realm = buildRealm({ seed: 5 }, { history: false });
  let n = 0;
  for (let ry = 1; ry < realm.n && n < 6; ry += 7) for (let rx = 1; rx < realm.n && n < 6; rx += 7) {
    if (!isEmbarkable(realm, idx(realm, rx, ry))) continue;
    const s = foundColony({ realm, rx, ry }), h = centrePlaza(s), P = s.w * s.h;
    let ok = false;
    for (let z = s.zS + G.levels[0]; z <= s.zS + G.levels[1] && !ok; z++) for (let c = 0; c < P && !ok; c++) {
      if (s.L.ore[z * P + c] === iron && Math.max(Math.abs((c % s.w) - (h.x + 1)), Math.abs(((c / s.w) | 0) - (h.y + 1))) <= G.r + 1) ok = true;
    }
    assert.ok(ok, `region ${rx},${ry} (${s.realm.embark.biome})`);
    n++;
  }
  assert.ok(n >= 4);
});
