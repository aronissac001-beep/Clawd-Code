// v0.8 CAV: exploring the caverns (docs/FEATURES-v08.md F8). With CAVERNS2 forced on (world/ruins.js setCaverns2):
//   - the Reach's dens fill (gloom hounds, grey bats) and every cavern creature stays in its cavern;
//   - a sealed barrow (and an older world's 'husk_barrow' row) never spawns a creature: it is a ruin;
//   - a ruin is found when its voxel is explored, recorded once (a letter, a Chronicle line), its loot is deterministic
//     and a ruin emptied of its goods is looted;
//   - new-hold mapgen writes 1-3 ruin rows per cavern band, the same twice;
//   - save and reload keep the hash; puffballs burst underfoot;
// and with CAVERNS2 off the dormant rows, the records and the hash are those of the legacy run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { stateHash } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { PLANE, W, zS as ZS } from '../../js/game/core/grid.js';
import { TICKS_PER_DAY } from '../../js/game/core/time.js';
import { pristineOf } from '../../js/game/save/pristine.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { cavernOfZ, isCaveDweller, cavernDens, DEN, DEN2 } from '../../js/game/animals/caverns.js';
import * as RU from '../../js/game/world/ruins.js';
import { PLANT_CODE } from '../../js/data/plants.js';
import { RUIN_KINDS, CAV2_BANDS } from '../../js/data/caverns2.js';

const D = 20;
function fortress(seed, days, on = true) {
  RU.setCaverns2(on);
  installSim({ stage: '2', reset: true, checks: false });
  const s = foundColony({ seed, name: 'Deep Hold', d: D });
  tick(s);
  for (let t = 0; t < days * TICKS_PER_DAY; t++) tick(s);
  return s;
}
const rowsOf = (s) => pristineOf(s).meta.dormant;
const setFog = (s, i) => { s.L.fog[i >> 3] |= 1 << (i & 7); };

test('the Reach fills its dens and every cavern creature stays in its cavern; barrows raise nothing', () => {
  try {
    const s = fortress('CAV-REACH', 2);
    const dens = cavernDens(s), reach = dens.filter((d) => d.cav === 'reach');
    assert.ok(reach.some((d) => d.kind === 'gloom_hound') && reach.some((d) => d.kind === 'grey_bat'), JSON.stringify(reach));
    const kinds = {};
    for (const a of s.anim) if (isCaveDweller(a)) kinds[a.kind] = (kinds[a.kind] || 0) + 1;
    console.log(`# caverns2: dens ${dens.length} (reach ${reach.length}); creatures ${JSON.stringify(kinds)}; herd ${JSON.stringify(s.colony.herd.cav)}`);
    assert.ok(kinds.gloom_hound > 0 && kinds.grey_bat > 0, 'the Reach is alive');
    assert.equal(s.colony.herd.cav.reach, 1);
    for (const a of s.anim) {
      if (!['gloom_hound', 'grey_bat'].includes(a.kind)) continue;
      assert.equal(cavernOfZ(a.z | 0), 'reach', `${a.kind} ${a.id} at z ${a.z} stays in the Reach`);
    }
    // the barrows: rows exist under the new name, no den reads them, and nothing stands on one
    const barrows = rowsOf(s).filter((r) => r[0] === 'sealed_barrow' || r[0] === 'husk_barrow');
    assert.ok(barrows.length > 0 && barrows.every((r) => r[0] === 'sealed_barrow'), 'sealed barrows in a new world');
    assert.ok(!DEN.husk_barrow && !DEN2.husk_barrow && !DEN.sealed_barrow && !DEN2.sealed_barrow);
    assert.ok(dens.every((d) => !barrows.some((r) => r[1] === d.at)), 'no den at a barrow');
    assert.ok(s.anim.every((a) => a.kind !== 'husk' && a.kind !== 'swift_husk'), 'no husk anywhere');
    assert.ok(s.L.plant.includes(PLANT_CODE.puffball) && s.L.plant.includes(PLANT_CODE.mirebloom), 'puffballs and mirebloom planted');
  } finally { RU.setCaverns2(null); }
});

test('an older world\'s husk_barrow row is a ruin, never a den', () => {
  try {
    const s = fortress('CAV-OLD', 0);
    const rows = rowsOf(s), k = rows.findIndex((r) => r[0] === 'sealed_barrow');
    assert.ok(k >= 0);
    rows[k] = ['husk_barrow', rows[k][1], rows[k][2]];
    pristineOf(s).meta.dormant = rows.slice();   // a fresh array: the ruins cache rebuilds
    assert.ok(cavernDens(s).every((d) => d.at !== rows[k][1]));
    const r = RU.ruinsOf(s).find((x) => x.at === rows[k][1]);
    assert.ok(r && r.def.kind === 'Sealed barrow', 'read as a sealed barrow');
  } finally { RU.setCaverns2(null); }
});

test('new-hold mapgen writes 1-3 ruin rows per cavern band, the same twice; old kinds stay', () => {
  try {
    const a = fortress('CAV-GEN', 0), b = fortress('CAV-GEN', 0);
    assert.deepEqual(rowsOf(a), rowsOf(b), 'same dormant rows twice');
    const ruin = (r) => r[0].startsWith('ruin_');
    for (const B of CAV2_BANDS) {
      const n = rowsOf(a).filter((r) => ruin(r) && RU.cavBandOfZ((r[1] / PLANE) | 0) === B.band).length;
      assert.ok(n >= 1 && n <= 3, `${B.band}: ${n} ruins`);
    }
    // everything before the new rows is the legacy run's (with the barrow's old name)
    const off = fortress('CAV-GEN', 0, false);
    const legacy = rowsOf(off), fresh = rowsOf(a).filter((r) => !ruin(r)).map((r) => (r[0] === 'sealed_barrow' ? 'husk_barrow' : r[0]) + '@' + r[1]);
    assert.deepEqual(fresh, legacy.map((r) => r[0] + '@' + r[1]), 'the other rows sit where they did');
    assert.ok(legacy.every((r) => !ruin(r) && r[0] !== 'sealed_barrow'), 'flag off: no new rows, the old name');
  } finally { RU.setCaverns2(null); }
});

test('a ruin is found on sight and recorded once; loot is deterministic and a looted ruin is marked', () => {
  try {
    const s = fortress('CAV-FIND', 0), t = fortress('CAV-FIND', 0);
    const ruin = RU.ruinsOf(s).find((r) => r.kind.startsWith('ruin_'));
    assert.ok(ruin, 'a new ruin row');
    assert.ok(!RU.isFound(s, ruin.key));
    const items0 = s.items.filter(Boolean).length, chron0 = s.chron.length;
    setFog(s, ruin.at); setFog(t, ruin.at);
    assert.ok(RU.sightRuins(s) >= 1);
    assert.equal(RU.sightRuins(s), 0, 'only once');
    assert.equal(RU.ruinsRec(s).found.filter((f) => f[0] === ruin.key).length, 1);
    assert.ok(s.chron.length > chron0 && s.chron.some((e) => e[2] === 'chron_ruin_found'), 'a Chronicle line');
    assert.ok(s.items.filter(Boolean).length > items0, 'loot laid out');
    RU.sightRuins(t);
    assert.deepEqual(RU.lootOf(s, ruin), RU.lootOf(t, RU.ruinsOf(t).find((r) => r.key === ruin.key)));
    assert.equal(stateHash(s), stateHash(t), 'the same find, the same state');
    // carry everything off: looted on the next check
    const z = ruin.z, x0 = ruin.at % W, y0 = ((ruin.at % PLANE) / W) | 0;
    for (const it of s.items.slice()) if (it && (it.z | 0) === z && Math.abs(it.x - x0) <= 4 && Math.abs(it.y - y0) <= 4) RU_destroy(s, it.id);
    assert.equal(RU.lootCheck(s), 1);
    assert.ok(RU.isLooted(s, ruin.key));
    assert.equal(RU.lootCheck(s), 0);
    // the cavern card lists it
    const card = RU.cavernCard(s, ruin.band);
    assert.ok(card.ruins.some((r) => r.key === ruin.key && r.looted));
  } finally { RU.setCaverns2(null); }
});
import { destroy } from '../../js/game/work/items.js';
function RU_destroy(s, id) { destroy(s, id); }

test('a puffball bursts underfoot; cavern sights are recorded; save and reload keep the hash', () => {
  try {
    const s = fortress('CAV-PUFF', 1);
    const puff = PLANT_CODE.puffball, c = s.col[0];
    let i = -1;
    for (let k = 0; k < s.L.plant.length; k++) if (s.L.plant[k] === puff && s.L.growth[k] >= 128) { i = k; break; }
    assert.ok(i >= 0, 'a ripe puffball');
    c.z = (i / PLANE) | 0; c.x = (i % W) * 32 + 16; c.y = (((i % PLANE) / W) | 0) * 32 + 16;
    RU.sightCaverns(s);
    assert.ok(RU.seenIn(s, 'hollows').hazards.includes('puffball'), JSON.stringify(RU.ruinsRec(s)));
    assert.equal(RU.puffSteps(s), 1);
    assert.equal(s.L.plant[i], 0, 'burst');
    assert.ok(c.thoughts.some((t) => t[0] === 'cav_puffball'));
    for (let k = 0; k < 200; k++) tick(s);
    const h0 = stateHash(s), u = loadBlobSync(saveBlobSync(s));
    assert.equal(stateHash(u), h0);
    for (let k = 0; k < 300; k++) { tick(s); tick(u); }
    assert.equal(stateHash(u), stateHash(s), 'they run on alike');
  } finally { RU.setCaverns2(null); }
});

test('CAVERNS2 off: no Reach life, no record, no new rows, and the hash of the legacy run', () => {
  try {
    // v0.8 W4-SHIP: CAVERNS2 is on since v0.8.3, so the default run (null: follow the flag) now has the Reach's life and
    // differs from the forced-off one; the forced-off run is still the legacy rules, the same twice
    const a = fortress('CAV-OFF', 1, false), b = fortress('CAV-OFF', 1, false), c = fortress('CAV-OFF', 1, null);
    assert.equal(stateHash(a), stateHash(b));
    assert.ok(c.colony.herd.cav.reach && stateHash(c) !== stateHash(a), 'CAVERNS2 on by default since v0.8.3');
    assert.equal(a.colony.ruins, undefined);
    assert.equal(a.colony.herd.cav.reach, undefined);
    assert.ok(a.anim.every((x) => x.kind !== 'gloom_hound' && x.kind !== 'grey_bat'));
    assert.ok(!a.L.plant.includes(PLANT_CODE.puffball));
    assert.ok(rowsOf(a).some((r) => r[0] === 'husk_barrow') && rowsOf(a).every((r) => !RUIN_KINDS[r[0]] || !r[0].startsWith('ruin_')));
    void ZS;
  } finally { RU.setCaverns2(null); }
});

// ---- v0.8 W4-SHIP: the glue (each cavern band's music theme) and the v8-w4-cav fixture (a real bot v4 hold, a ruin found) ----
test('W4-SHIP glue: the Hollows and the Mere play the caverns theme, the Reach its lower one, the ember band its own', async () => {
  const { scoreTheme, ambienceBand, musicLayers, newScene } = await import('../../js/engine/audio/ambience.js');
  const { SCORE } = await import('../../js/engine/audio/themes.js');
  const { LEVELS } = await import('../../js/data/levels.js');
  const want = { hollows: 'caverns', mere: 'caverns', reach: 'reach', ember: 'ember' };
  for (const b of LEVELS) {
    if (!(b.id in want)) continue;
    const kind = ambienceBand(b.rel[0], b);
    assert.equal(scoreTheme(kind, 1, b.id), want[b.id], b.id);
    const sc = newScene(); sc.kind = kind; sc.band = b.id; sc.season = 1;
    assert.equal(musicLayers(sc).mode, want[b.id], b.id);
  }
  assert.equal(scoreTheme('surface', 2, 'reach'), 'ashfall', 'only a cavern kind takes a band theme');
  assert.ok(SCORE.reach.reg[1] < SCORE.caverns.reg[1] && SCORE.reach.roots[1] < SCORE.caverns.roots[1] && SCORE.reach.pad.power, 'the Reach: the caverns theme at a lower register');
});

test('W4-SHIP fixture v8-w4-cav: loads with its ruin found and plays on', async () => {
  const { readFileSync } = await import('node:fs');
  const side = JSON.parse(readFileSync(new URL('../fixtures/v8-w4-cav.json', import.meta.url), 'utf8'));
  installSim({ stage: '2' });
  const { loadBlob } = await import('../../js/game/save/colonysave.js');
  const s = await loadBlob(new Uint8Array(readFileSync(new URL('../fixtures/v8-w4-cav.ecsave', import.meta.url))));
  assert.equal(stateHash(s), side.hashAtSave);
  assert.ok(RU.isFound(s, side.at.key), side.at.key);
  assert.deepEqual(RU.ruinsRec(s).found, side.at.found);
  for (let t = 0; t < 600; t++) tick(s);
  assert.ok(RU.isFound(s, side.at.key));
});
