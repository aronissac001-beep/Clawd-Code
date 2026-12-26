// C8.2 (EMBERCROWN-CITY.md 8.4, 12.9): the power drive. Oracle: networks equal a brute-force flood on 200 random layouts;
// overload slows consumers pro rata; a bench (or pump) outside a network keeps the old water-wheel rule, so old saves hash
// as before (no network can form without an axle or gearbox, which old saves never have).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createColony, initRuntime } from '../../js/game/core/state.js';
import { resetBus } from '../../js/game/core/bus.js';
import { idx, TER, N, PLANE } from '../../js/game/core/grid.js';
import { newBuilding } from '../../js/game/core/schema.js';
import { step } from '../../js/game/core/sim.js';
import { installWorld, mineTile, refreshBuilding } from '../../js/game/world/terrain.js';
import { setWorldStage } from '../../js/game/world/worldrec.js';
import { hash32 } from '../../js/game/core/rand.js';
import { CONTENT } from '../../js/data/index.js';
import { grantTech } from '../../js/game/colony/research.js';
import { TECH_BYTES } from '../../js/game/core/schema.js';
import { ensureWorld } from '../../js/game/world/worldrec.js';
import { POWER, buildTopology, powerNets, powerShare, benchPower, markPowerDirty, sourceMake, POWER_MAX } from '../../js/game/world/power.js';
import { pumpPeriod, pumpDriven, wheelDriven, PUMP } from '../../js/game/world/pumps.js';
const ZS = 4, ZT = ZS - 1, ZB = ZS - 2;
function world(seed = 'PWR') {
  resetBus(); setWorldStage('3'); installWorld();
  const s = createColony(seed, { w: 32, d: 6, zS: ZS });
  s.L.fluid = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const z = (i / PLANE) | 0; s.L.terrain[i] = z < ZS ? TER.ROCK : z === ZS ? TER.GRASS : TER.AIR; }
  initRuntime(s);
  return s;
}
function place(s, def, x, y, z, rot = 0, extra = {}) {
  const b = newBuilding(s.bld.length, def, x, y, rot, null, { z, st: 'done', ...extra });
  s.bld.push(b); refreshBuilding(s, b); return b;
}
/** The shafts are iron-shod (no 12 power cap) and the treadwheel is the geared one. */
const learned = (s) => { for (const id of ['axles', 'treadwheel']) grantTech(s, id); return s; };
/** Mark treadwheel b walked or not, as sensors.js does every few ticks (world.mech [id, 1]). */
const walk = (s, b, on) => { const w = ensureWorld(s); w.mech = w.mech.filter((e) => e[0] !== b.id).concat(on ? [[b.id, 1]] : []); };
/** A bare state for the topology: only s.bld and s.tick are read. */
function bare(parts) {
  const s = { tick: 0, bld: [], colony: { techs: new Uint8Array(TECH_BYTES) } };
  for (const [def, x, y, z, rot] of parts) s.bld.push({ id: s.bld.length, def, x, y, z, rot, st: 'done' });
  return s;
}

test('the POWER rows resolve to structures', () => {
  for (const id of Object.keys(POWER)) assert.ok(CONTENT.get('structure', id), id);
});

// ---- the brute-force flood: voxel geometry, written independently of power.js -------------------------------------
const SIZE = (def, rot) => { const sz = CONTENT.get('structure', def).size || [1, 1]; return rot & 1 ? [sz[1], sz[0]] : [sz[0], sz[1]]; };
const vox = (b) => { const [w, h] = SIZE(b.def, b.rot), out = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out.push([b.x + x, b.y + y, b.z]); return out; };
const carry = (b) => POWER[b.def].carry || null;
const side = (b, dir) => (carry(b) === 'line' ? dir === 'h' + ((b.rot & 1) ? 'x' : 'y') : true);   // an axle runs along its axis only
function bruteLinked(a, b) {
  if (!carry(a) && !carry(b)) return false;
  for (const [ax, ay, az] of vox(a)) for (const [bx, by, bz] of vox(b)) {
    if (az === bz && Math.abs(ax - bx) + Math.abs(ay - by) === 1) {
      const dir = ax !== bx ? 'hx' : 'hy';
      if (side(a, dir) && side(b, dir)) return true;
    }
    if (ax === bx && ay === by && Math.abs(az - bz) === 1) {
      const box = carry(a) === 'box' ? [a, b] : carry(b) === 'box' ? [b, a] : null;
      // the gearbox's own voxel straight above/below lies in the other part; an axle never links vertically
      if (box && carry(box[1]) !== 'line') return true;
    }
  }
  return false;
}
function bruteNets(s) {
  const P = s.bld, n = P.length, seen = new Array(n).fill(false), nets = [];
  for (let k = 0; k < n; k++) {
    if (seen[k]) continue;
    const comp = [k], q = [k]; seen[k] = true;
    while (q.length) { const a = q.pop(); for (let j = 0; j < n; j++) if (!seen[j] && bruteLinked(P[a], P[j])) { seen[j] = true; comp.push(j); q.push(j); } }
    if (comp.length >= 2 && comp.some((j) => carry(P[j]))) nets.push(comp.map((j) => P[j].id).sort((x, y) => x - y));
  }
  return nets.map((x) => x.join(',')).sort();
}
const KINDS = ['axle', 'axle', 'axle', 'axle', 'gearbox', 'gearbox', 'waterwheel', 'windmill', 'treadwheel', 'triphammer', 'poweredbellows', 'powersaw', 'millstonedrive', 'pump'];
function layout(seed) {
  const occ = new Set(), parts = [];
  const r = (k, m) => hash32(seed, k) % m;
  for (let k = 0, tries = 0; parts.length < 6 + r(999, 40) && tries < 400; tries++, k++) {
    const def = KINDS[r(k * 7 + 1, KINDS.length)], rot = r(k * 7 + 2, 4), x = r(k * 7 + 3, 12), y = r(k * 7 + 4, 12), z = r(k * 7 + 5, 3);
    const b = { def, x, y, z, rot }, v = vox(b);
    if (v.some(([a, c, d]) => occ.has(`${a},${c},${d}`))) continue;
    for (const [a, c, d] of v) occ.add(`${a},${c},${d}`);
    parts.push([def, x, y, z, rot]);
  }
  return bare(parts);
}

test('networks equal a brute-force flood on 200 random layouts', () => {
  let nets = 0, multi = 0, vertical = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const s = layout(seed);
    const got = buildTopology(s).map((n) => [...n.parts].sort((a, b) => a - b).join(',')).sort();
    assert.deepEqual(got, bruteNets(s), `layout ${seed}`);
    nets += got.length; multi += got.filter((x) => x.split(',').length > 3).length;
    for (const n of buildTopology(s)) { const zs = new Set(n.parts.map((id) => s.bld[id].z)); if (zs.size > 1) vertical++; }
  }
  assert.ok(nets > 200 && multi > 10 && vertical > 20, `the layouts exercise the drive (nets ${nets}, larger ${multi}, multi-level ${vertical})`);
});

test('axles link along their axis only; gearboxes turn and climb; machines need a shaft between them', () => {
  // wheel (2x1 at 0,0) - axle EW (2,0) - axle EW (3,0) - gearbox (4,0) - axle NS (4,1) - hammer (4,2)
  let s = bare([['waterwheel', 0, 0, 0, 0], ['axle', 2, 0, 0, 1], ['axle', 3, 0, 0, 1], ['gearbox', 4, 0, 0, 0], ['axle', 4, 1, 0, 0], ['triphammer', 4, 2, 0, 0]]);
  assert.deepEqual(buildTopology(s).map((n) => n.parts), [[0, 1, 2, 3, 4, 5]]);
  s = bare([['waterwheel', 0, 0, 0, 0], ['axle', 2, 0, 0, 0], ['triphammer', 3, 0, 0, 0]]);   // a north-south axle beside them
  assert.equal(buildTopology(s).length, 0);
  s = bare([['waterwheel', 0, 0, 0, 0], ['pump', 2, 0, 0, 0]]);   // side by side, no shaft
  assert.equal(buildTopology(s).length, 0);
  s = bare([['gearbox', 5, 5, 0, 0], ['gearbox', 5, 5, 1, 0], ['triphammer', 5, 5, 2, 0], ['axle', 5, 5, 3, 0]]);
  assert.deepEqual(buildTopology(s).map((n) => n.parts), [[0, 1, 2]], 'two gearboxes climb, an axle never does');
});

test('overload slows every consumer pro rata; a source change is read at the next game hour', () => {
  resetBus(); installWorld();   // the technology check is bound here
  // wheel 10 + treadwheel 4 (over the gearbox, a level up) = 14 against two trip hammers 16: share floor(1400 / 16) = 87
  const s = bare([['waterwheel', 0, 2, 0, 0], ['axle', 2, 2, 0, 1], ['gearbox', 3, 2, 0, 0], ['triphammer', 3, 3, 0, 0], ['triphammer', 4, 2, 0, 0],
    ['treadwheel', 3, 2, 1, 0], ['forge', 1, 3, 0, 0]]);
  learned(s); walk(s, s.bld[5], true);
  let net = powerNets(s).nets[0];
  assert.equal(powerNets(s).nets.length, 1);
  assert.equal(net.make, 14); assert.equal(net.use, 16); assert.equal(net.share, 87);
  assert.equal(powerShare(s, s.bld[3]), 87); assert.equal(powerShare(s, s.bld[4]), 87);
  assert.equal(powerShare(s, s.bld[6]), -1, 'a forge is no part');
  assert.deepEqual(benchPower(s, s.bld[6]), { net: true, pct: Math.floor((30 * 87) / 100) }, 'the hammer beside the forge at 87 %');
  walk(s, s.bld[5], false); s.tick = 300;                          // the walker leaves, mid-hour: no change until the hour turns
  assert.equal(powerNets(s).nets[0].make, 14);
  s.tick = 600 * 17;
  net = powerNets(s).nets[0];
  assert.equal(net.make, 10); assert.equal(net.share, 62);
  assert.deepEqual(benchPower(s, s.bld[6]), { net: true, pct: 18 });
  // a saw beside a hammer is not joined (machines need a shaft); an axle between them joins it (s.bld grew: rebuilt)
  s.bld.push({ id: 7, def: 'powersaw', x: 6, y: 2, z: 0, rot: 0, st: 'done' });
  assert.equal(powerNets(s).nets[0].use, 16);
  s.bld.push({ id: 8, def: 'axle', x: 5, y: 2, z: 0, rot: 1, st: 'done' });
  assert.equal(powerNets(s).nets[0].use, 22);
  assert.equal(powerNets(s).nets[0].share, Math.floor(1000 / 22));
  s.bld[7].y = 9; markPowerDirty(s);                         // moved in place (no length change): only the dirty mark rebuilds
  assert.equal(powerNets(s).nets[0].use, 16);
});

test('a bench outside every network keeps the old 25 % rule; a network caps parts at POWER_MAX', () => {
  const s = bare([['waterwheel', 0, 0, 0, 0], ['forge', 5, 0, 0, 0], ['forge', 9, 0, 0, 0], ['forge', 5, 0, 1, 0]]);
  assert.deepEqual(benchPower(s, s.bld[1]), { net: false, pct: 25 });
  assert.deepEqual(benchPower(s, s.bld[2]), { net: false, pct: 0 }, 'beyond 6 tiles');
  assert.deepEqual(benchPower(s, s.bld[3]), { net: false, pct: 0 }, 'another level');
  const big = bare(Array.from({ length: POWER_MAX + 50 }, (_, k) => ['axle', k % 100, (k / 100) | 0, 0, 1]));
  const t0 = performance.now(); const nets = buildTopology(big); const ms = performance.now() - t0;
  assert.equal(nets.reduce((a, n) => a + n.parts.length, 0), POWER_MAX);
  assert.ok(ms < 50, `topology of ${POWER_MAX} parts in ${ms.toFixed(2)} ms`);
});

// ---- the hash: old layouts form no network and pumps keep the wheel rule -------------------------------------------------
function pumpScene() {
  const s = world();
  for (const [x, z] of [[10, ZB], [10, ZT], [11, ZT]]) mineTile(s, idx(x, 10, z));
  s.L.fluid[idx(10, 10, ZB)] = 7 | 16;
  const pump = place(s, 'pump', 10, 10, ZT, 1);
  return { s, pump };
}
test('old layouts: a wheel and a windmill beside pumps form no network; pumps keep the wheel rule (hash)', () => {
  const run = (extra) => {
    const { s, pump } = pumpScene();
    place(s, 'waterwheel', 8, 10, ZT); place(s, 'windmill', 10, 11, ZT);
    if (extra) extra(s);
    assert.equal(powerNets(s).nets.length, extra ? 1 : 0);
    const per = pumpPeriod(s, pump);
    step(s, 200);
    return { per, driven: pumpDriven(s, pump), wheel: wheelDriven(s, pump), out: s.L.fluid[idx(11, 10, ZT)] & 7, fl: Buffer.from(s.L.fluid).toString('base64') };
  };
  const a = run(null), b = run(null);
  assert.equal(a.per, PUMP.stroke); assert.ok(a.driven && a.wheel && a.out >= 5, `outlet ${a.out}`);
  assert.deepEqual(a, b, 'deterministic');
  // the same pump on a shaft from a treadwheel nobody walks: its network gives no power, so the wheel rule no longer drives it
  const c = run((s) => { place(s, 'axle', 10, 9, ZT, 0); place(s, 'treadwheel', 9, 7, ZT, 0); });
  assert.equal(c.per, 0); assert.equal(c.driven, false); assert.ok(c.out < a.out, 'an unpowered network pump stands still');
});

test('a networked pump strokes pro rata to its share', () => {
  const { s, pump } = pumpScene();
  place(s, 'axle', 10, 9, ZT, 0); const tw = place(s, 'treadwheel', 9, 7, ZT, 0);   // 4 against 5: share 80
  learned(s); walk(s, tw, true); markPowerDirty(s);
  s.anim.push({ id: 0, kind: 'ox', job: { i: 0, toils: [{ t: 'tread', b: tw.id }] } });   // stands in for the walker
  assert.equal(powerShare(s, pump), 80);
  assert.equal(pumpPeriod(s, pump), Math.ceil((PUMP.stroke * 100) / 80));
  step(s, 200);
  assert.ok((s.L.fluid[idx(11, 10, ZT)] & 7) >= 4);
});
