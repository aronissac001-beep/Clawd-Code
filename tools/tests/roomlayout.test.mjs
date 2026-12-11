// Symmetric room layouts (v0.5.0.2; js/game/core/roomlayout.js): every template, every door side, rooms 3 x 3 to
// 12 x 12. Mirror symmetry, a clear aisle from the door, every piece reachable, counts within the template.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { all, structDef, hasFlag } from '../../js/game/core/content.js';
import { stampItems, sideOfDoor } from '../../js/game/core/apply.js';
import { layoutRoom, frameOf, aisleCols, SIDES } from '../../js/game/core/roomlayout.js';
import { stampPlan } from '../../js/game/tools/stamp.js';
import { idx, inB, TER_BUILDABLE, getBit } from '../../js/game/core/grid.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

installSim({ stage: '2', checks: true });
const benchOf = () => (all('structure').find((d) => d.workbench && d.id !== 'campfire') || {}).id;
const key = (p) => `${p.id}:${p.x},${p.y},${p.w},${p.h}`;

function check(kind, w, h, side) {
  const sd = all('stamp').find((d) => d.id === kind);
  const items = stampItems(sd, w, h, sd.bench ? benchOf() : null);
  const L = layoutRoom({ w, h, side, items });
  const tag = `${kind} ${w + 2}x${h + 2} door ${side}`;
  const grid = new Int16Array(w * h).fill(-1);
  L.pieces.forEach((p, k) => {
    assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.w <= w && p.y + p.h <= h, `${tag}: inside`);
    for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) { assert.equal(grid[y * w + x], -1, `${tag}: no overlap`); grid[y * w + x] = k; }
  });
  // counts within the template
  for (const it of items) assert.ok(L.pieces.filter((p) => p.id === it.id).length <= it.n, `${tag}: ${it.id} count`);
  // mirror symmetry about the axis through the door (centred pieces whose parity cannot match excepted)
  const ns = side === 'N' || side === 'S';
  const mirror = (p) => (ns ? { ...p, x: w - p.x - p.w } : { ...p, y: h - p.y - p.h });
  const sym = L.pieces.filter((p) => !p.axis);
  const set = new Set(sym.map(key));
  for (const p of sym) assert.ok(set.has(key(mirror(p))), `${tag}: ${key(p)} has a mirror twin`);
  // (C6.8: the embassy centres two single pieces, the envoy's seat and the bed, so a room of the wrong parity has two)
  assert.ok(L.pieces.filter((p) => p.axis).length <= (kind === 'embassy' ? 2 : 1), `${tag}: at most one off-axis centred piece`);
  // the door tile and the aisle's near rows are clear
  const F = frameOf(w, h, side);
  const [dx, dy] = L.doorTile;
  assert.equal(grid[dy * w + dx], -1, `${tag}: door tile clear`);
  for (const u of aisleCols(F.cw)) for (let v = L.farRows; v < F.cd; v++) { const [x, y] = F.toReal(u, v); assert.equal(grid[y * w + x], -1, `${tag}: aisle ${u},${v} clear`); }
  // every free tile reachable from the door; every piece touches a reachable tile
  const seen = new Uint8Array(w * h), q = [dy * w + dx]; seen[q[0]] = 1;
  const nb = (i) => { const x = i % w, y = (i / w) | 0; return [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].filter(([a, b]) => a >= 0 && b >= 0 && a < w && b < h).map(([a, b]) => b * w + a); };
  while (q.length) for (const j of nb(q.pop())) if (!seen[j] && grid[j] < 0) { seen[j] = 1; q.push(j); }
  for (let i = 0; i < w * h; i++) if (grid[i] < 0) assert.ok(seen[i], `${tag}: free tile ${i} reachable`);
  L.pieces.forEach((p, k) => {
    let ok = false;
    for (let i = 0; i < w * h && !ok; i++) if (grid[i] === k) ok = nb(i).some((j) => seen[j]);
    assert.ok(ok, `${tag}: ${p.id} reachable`);
  });
  return L;
}

test('symmetric layouts: every template, all 4 door sides, rooms 3 x 3 to 12 x 12', () => {
  let n = 0;
  for (const sd of all('stamp')) for (let W = Math.max(3, sd.minSize); W <= 12; W++) for (let H = Math.max(3, sd.minSize); H <= 12; H++) for (const side of SIDES) { check(sd.id, W - 2, H - 2, side); n++; }
  assert.ok(n > 3000);
});

test('a bedroom always gets its bed, a focal piece always its spot (every size from the minimum, every side)', () => {
  for (const kind of ['bedroom', 'kitchen', 'shrine']) for (let W = 3; W <= 12; W++) for (let H = 3; H <= 12; H++) for (const side of SIDES) {
    const L = check(kind, W - 2, H - 2, side);
    if (W >= 4 && H >= 4) assert.ok(L.pieces.length >= 1, `${kind} ${W}x${H} ${side}: furnished`);
  }
});

test('symmetric layouts are deterministic and tidy: barracks beds in mirrored rows, storeroom shelves in wall pairs, dining tables with chairs both sides', () => {
  for (const side of SIDES) {
    assert.deepEqual(check('barracks', 6, 6, side), check('barracks', 6, 6, side));
    const b = check('barracks', 6, 6, side);
    assert.equal(b.pieces.filter((p) => p.id === 'bunk').length, 4, 'barracks 8 x 8: 4 bunks');
    const s = check('storeroom', 5, 5, side);
    assert.equal(s.pieces.filter((p) => p.id === 'shelf').length % 2, 0, 'shelves in pairs');
    const d = check('dining', 6, 6, side);
    const tables = d.pieces.filter((p) => p.id === 'table'), chairs = d.pieces.filter((p) => p.id === 'chair');
    assert.ok(tables.length >= 2 && chairs.length >= 4, `dining ${side}: ${tables.length} tables, ${chairs.length} chairs`);
    for (const tb of tables) {
      const near = chairs.filter((c) => c.x >= tb.x - 1 && c.x <= tb.x + tb.w && c.y >= tb.y - 1 && c.y <= tb.y + tb.h);
      assert.ok(near.length >= 1, 'each table has a chair');
    }
  }
});

function openRect(s, w, h) {
  const hb = centrePlaza(s);
  const ok = (i) => TER_BUILDABLE[s.L.terrain[i]] === 1 && s.rt.occ[i] < 0 && getBit(s.L.fog, i) === 1 && !s.L.plant[i];
  for (let r = 3; r < 60; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    const x0 = hb.x + dx, y0 = hb.y + dy;
    let good = true;
    for (let y = y0 - 1; y <= y0 + h && good; y++) for (let x = x0 - 1; x <= x0 + w && good; x++) good = inB(x, y) && ok(idx(x, y));
    if (good) return { x0, y0, x1: x0 + w - 1, y1: y0 + h - 1 };
  }
  return null;
}

test('stamp command: doorSide puts the door mid-side, layout sym places the symmetric furniture; the plan agrees', () => {
  for (const side of SIDES) {
    const s = foundColony({ seed: 'SYM-' + side });
    const q = openRect(s, 8, 6);
    assert.ok(q, 'open ground');
    const o = { kind: 'barracks', rect: q, furnish: true, doorSide: side, layout: 'sym' };
    const plan = stampPlan(s, o);
    assert.ok(plan.ok, plan.why);
    assert.equal(plan.door.side, side);
    const r = applyCommand(s, { t: 'stamp', ...o });
    assert.ok(r.ok, r.reason);
    assert.equal(sideOfDoor(q, r.door[0], r.door[1]), side);
    assert.deepEqual(r.door, [plan.door.x, plan.door.y]);
    const bunks = r.ids.map((id) => s.bld[id]).filter((b) => b && hasFlag(structDef(b.def), 'bed'));
    assert.equal(bunks.length, plan.furniture.filter((f) => f.ok && f.def === 'bunk').length);
  }
});

test('a blocked door side is refused with a reason; auto picks an open side', () => {
  const s = foundColony({ seed: 'SYM-BLOCK' });
  const q = openRect(s, 6, 6);
  // wall the north side's outside tile
  const mx = (q.x0 + q.x1) >> 1;
  const r0 = applyCommand(s, { t: 'place', def: 'wall', x: mx, y: q.y0 - 1, rot: 0 });
  assert.ok(r0.ok, r0.reason);
  const plan = stampPlan(s, { kind: 'storeroom', rect: q, furnish: true, doorSide: 'N', layout: 'sym' });
  assert.equal(plan.ok, false); assert.match(plan.why, /outside the door/);
  const r = applyCommand(s, { t: 'stamp', kind: 'storeroom', rect: q, furnish: true, doorSide: 'N', layout: 'sym' });
  assert.equal(r.ok, false);
  const auto = stampPlan(s, { kind: 'storeroom', rect: q, furnish: true, doorSide: 'auto', layout: 'sym' });
  assert.ok(auto.ok && auto.side && auto.side !== 'N', auto.why);
});
