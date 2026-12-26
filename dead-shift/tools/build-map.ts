// Turns the room drawings in tools/maps into content/maps/*.json.
import { mkdirSync, writeFileSync } from 'node:fs';
import { PROTOS, TILES, isSolid } from '../sim/content.ts';
import { DIRS, HV, LV, MV, SUPPLY, WASTE } from '../sim/map.ts';
import type { MapEntity, StationMap } from '../sim/map.ts';
import { DOORS, KEY, NAME, OFFSET, ROOMS, SIZE, SLOTS, WINDOWS } from './maps/overdue.ts';
import { Rng } from '../sim/rng.ts';

const [W, H] = SIZE, [OX, OY] = OFFSET;
const rng = new Rng(20260101);
const floors: string[] = [], walls: string[] = ['WallSolid', 'WallReinforced', 'WallShuttle', 'ReinforcedWindow', 'ShuttleWindow', 'Window', 'Girder', 'ReinforcedGirder', 'Grille', 'GrilleBroken'];
const floor = new Array<number>(W * H).fill(0), wall = new Array<number>(W * H).fill(0), area = new Array<number>(W * H).fill(0);
const entities: MapEntity[] = [];
const problems: string[] = [];
const at = (x: number, y: number) => y * W + x;
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;
const floorId = (id: string) => { if (!TILES[id]) problems.push(`unknown tile ${id}`); let i = floors.indexOf(id); if (i < 0) i = floors.push(id) - 1; return i + 1; };
const PLANTS = ['PottedPlant1', 'PottedPlant2', 'PottedPlant3', 'PottedPlant5', 'PottedPlant8', 'PottedPlant10', 'PottedPlant14', 'PottedPlant19'];
const solidAt = new Set<number>(), used = new Set<number>(), doorAt = new Set<number>();

const SEATS = /^(Chair|ComfyChair|Stool|WoodenBench|SteelBench)/;
const BLOCKS = (id: string) => isSolid(PROTOS[id]);

ROOMS.forEach((r, i) => {
  const set = (x: number, y: number) => {
    const k = at(x + OX, y + OY);
    if (!inside(x + OX, y + OY)) return problems.push(`${r.id}: outside the map`);
    if (floor[k]) problems.push(`${r.id}: overlaps ${ROOMS[area[k] - 1].id} at ${x},${y}`);
    floor[k] = floorId(r.floor); area[k] = i + 1;
  };
  const place = (what: string | string[], x: number, y: number) => {
    for (let id of Array.isArray(what) ? what : [what]) {
      if (id === 'plant') id = rng.pick(PLANTS);
      if (!PROTOS[id] && id !== 'toilet') { problems.push(`${r.id}: unknown thing ${id}`); continue; }
      entities.push({ p: id === 'toilet' ? 'ToiletEmpty' : id, x: x + OX, y: y + OY, area: i + 1 });
      if (BLOCKS(id)) solidAt.add(at(x + OX, y + OY));
      used.add(at(x + OX, y + OY));
    }
  };
  for (const [x0, y0, x1, y1] of r.rects ?? []) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y);
  r.rows?.forEach((row, dy) => {
    if (row.length !== r.rows![0].length) problems.push(`${r.id}: row ${dy} is ${row.length} wide, expected ${r.rows![0].length}`);
    [...row].forEach((ch, dx) => {
      set(r.x + dx, r.y + dy);
      if (ch === '.') return;
      const what = r.key?.[ch] ?? KEY[ch];
      if (!what) return problems.push(`${r.id}: no meaning for '${ch}'`);
      place(what, r.x + dx, r.y + dy);
    });
  });
  for (const [what, x, y] of r.put ?? []) place(what, x, y);
});

// Walls grow around every floor. Outer skin and secure rooms are reinforced.
const room = (k: number) => (area[k] ? ROOMS[area[k] - 1] : null);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const k = at(x, y);
  if (floor[k]) continue;
  let near = false, space = false, secure = false, shuttle = 0, station = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    const nx = x + dx, ny = y + dy;
    if (!inside(nx, ny)) { space = true; continue; }
    const r = room(at(nx, ny));
    if (r) { near = true; if (r.rwall) secure = true; if (r.shuttle) shuttle++; else station++; }
  }
  if (!near) continue;
  for (const [dx, dy] of DIRS) { const nx = x + dx * 1, ny = y + dy * 1; if (!inside(nx, ny) || (!floor[at(nx, ny)] && !hasFloorNear(nx, ny))) space = true; }
  wall[k] = shuttle && !station ? 3 : secure || space ? 2 : 1;
}
function hasFloorNear(x: number, y: number) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (inside(x + dx, y + dy) && floor[at(x + dx, y + dy)]) return true;
  return false;
}
const plating = floorId('Plating'); floorId('Lattice'); floorId('FloorSteel');
for (let k = 0; k < W * H; k++) if (wall[k]) floor[k] = plating;

for (const [id, x0, y0] of DOORS) {
  const x = x0 + OX, y = y0 + OY, k = at(x, y);
  if (!PROTOS[id]) { problems.push(`unknown door ${id}`); continue; }
  if (!wall[k]) problems.push(`door ${id} at ${x0},${y0} is not in a wall`);
  wall[k] = 0; doorAt.add(k);
}
for (const [id, x0, y0] of DOORS) {
  const x = x0 + OX, y = y0 + OY;
  const ns = !wall[at(x, y - 1)] && !wall[at(x, y + 1)], ew = !wall[at(x - 1, y)] && !wall[at(x + 1, y)];
  if (ns === ew) problems.push(`door ${id} at ${x0},${y0} does not join two sides`);
  for (const [dx, dy] of DIRS) if (solidAt.has(at(x + dx, y + dy))) problems.push(`door ${id} at ${x0},${y0} is blocked by furniture`);
  entities.push({ p: id, x, y, d: ns ? 0 : 2 });
}
for (const [x0, y0, x1, y1] of WINDOWS) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
  const k = at(x + OX, y + OY);
  if (!wall[k]) { problems.push(`window at ${x},${y} is not in a wall`); continue; }
  wall[k] = wall[k] === 3 ? 5 : 4;
  // Shops and halls make do with ordinary glass.
  const sides = DIRS.map(([dx, dy]) => room(at(x + OX + dx, y + OY + dy))).filter((r) => r);
  const hull = DIRS.some(([dx, dy]) => !floor[at(x + OX + dx, y + OY + dy)]);
  if (wall[k] === 4 && !hull && sides.every((r) => /Civilian|Service/.test(r!.dept) && !r!.shuttle)) wall[k] = 6;
}
// Windows onto space, wherever a room people use has a straight stretch of hull.
let hull = 0;
for (const [ax, ay, dx, dy] of [[1, 0, 0, 1], [1, 0, 0, -1], [0, 1, 1, 0], [0, 1, -1, 0]]) {
  const fits = (x: number, y: number) => {
    const k = at(x, y), r = room(at(x + dx, y + dy));
    return inside(x - dx * 2, y - dy * 2) && wall[k] === 2 && !entities.some((e) => e.x === x && e.y === y) && r && !r.shuttle && !r.rwall && !solidAt.has(at(x + dx, y + dy)) && !wall[at(x - dx, y - dy)] && !floor[at(x - dx, y - dy)] && !floor[at(x - dx * 2, y - dy * 2)];
  };
  for (let b = 0; b < (ax ? H : W); b++) for (let a = 1, last = -9; a < (ax ? W : H) - 3; a++) {
    if (a - last < 11) continue;
    const cells = [-1, 0, 1, 2].map((i) => (ax ? [a + i, b] : [b, a + i]) as [number, number]);
    if (!cells.slice(1, 3).every(([x, y]) => fits(x, y)) || !wall[at(...cells[0])] || !wall[at(...cells[3])]) continue;
    for (const [x, y] of cells.slice(1, 3)) wall[at(x, y)] = 4;
    last = a; hull++;
  }
}
// Firelocks cut the concourse into sections, so one hole does not empty all of it.
const cuts: [number, number, number, number][] = [[32, 22, 32, 24], [45, 22, 45, 24], [58, 22, 58, 24], [32, 42, 32, 44], [49, 42, 49, 44], [61, 42, 61, 44], [20, 25, 22, 25], [71, 25, 73, 25], [20, 41, 22, 41], [71, 41, 73, 41], [20, 33, 22, 33], [71, 36, 73, 36]];
for (const [x0, y0, x1, y1] of cuts) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
  const k = at(x + OX, y + OY);
  if (solidAt.has(k)) problems.push(`firelock at ${x},${y} is on furniture`);
  entities.push({ p: 'FirelockGlass', x: x + OX, y: y + OY, d: x0 === x1 ? 2 : 0 }); used.add(k);
}

// Point furniture somewhere sensible: seats at the table or console, machines away from the wall.
const things = new Map<number, string[]>();
for (const e of entities) things.set(at(e.x, e.y), [...(things.get(at(e.x, e.y)) ?? []), e.p]);
for (const e of entities) {
  if (e.d != null) continue;
  if (SEATS.test(e.p)) {
    const i = DIRS.findIndex(([dx, dy]) => (things.get(at(e.x + dx, e.y + dy)) ?? []).some((p) => /^(Table|Computer)/.test(p)));
    e.d = i >= 0 ? i : wall[at(e.x, e.y + 1)] ? 1 : 0;
  } else if (/^Computer|Shuttle/.test(e.p)) {
    const chair = DIRS.findIndex(([dx, dy]) => (things.get(at(e.x + dx, e.y + dy)) ?? []).some((p) => SEATS.test(p)));
    const back = DIRS.findIndex(([dx, dy]) => wall[at(e.x - dx, e.y - dy)] && !solidAt.has(at(e.x + dx, e.y + dy)));
    e.d = chair >= 0 ? chair : back >= 0 ? back : 0;
  } else e.d = 0;
}

// Fixtures every room needs. Things on walls sit on the wall tile and face the room.
const wallUsed = new Set<number>();
for (const e of entities) if (wall[at(e.x, e.y)]) wallUsed.add(at(e.x, e.y));
interface Spot { wx: number; wy: number; fx: number; fy: number; d: number }
ROOMS.forEach((r, i) => {
  const tiles: [number, number][] = [];
  for (let k = 0; k < W * H; k++) if (area[k] === i + 1) tiles.push([k % W, Math.floor(k / W)]);
  const spots: Spot[] = [];
  for (const [fx, fy] of tiles) DIRS.forEach(([dx, dy], d) => {
    const k = at(fx - dx, fy - dy);
    if (wall[k] && wall[k] <= 3) spots.push({ wx: fx - dx, wy: fy - dy, fx, fy, d });
  });
  const take = (id: string, score: (s: Spot) => number) => {
    const free = spots.filter((s) => !wallUsed.has(at(s.wx, s.wy)));
    if (!free.length) { problems.push(`${r.id}: no wall left for ${id}`); return null; }
    const best = free.map((s) => ({ s, v: score(s) })).sort((a, b) => b.v - a.v)[0].s;
    wallUsed.add(at(best.wx, best.wy));
    entities.push({ p: id, x: best.wx, y: best.wy, d: best.d, area: i + 1 });
    return best;
  };
  const upright = (s: Spot) => (s.d === 0 ? 3 : 0); // walls above the room show their face
  const doors = [...doorAt].map((k) => [k % W, Math.floor(k / W)]).filter(([x, y]) => DIRS.some(([dx, dy]) => area[at(x + dx, y + dy)] === i + 1));
  const toDoor = (s: Spot) => Math.min(...doors.map(([x, y]) => Math.hypot(x - s.wx, y - s.wy)), 99);

  // Lights: keep adding until no tile is far from one.
  const lit: Spot[] = [];
  const reach = r.maint ? 6.5 : 4.6;
  for (let guard = 0; guard < 40; guard++) {
    const far = tiles.map(([x, y]) => ({ x, y, d: Math.min(...lit.map((l) => Math.hypot(l.fx - x, l.fy - y)), 99) })).sort((a, b) => b.d - a.d)[0];
    if (lit.length && far.d <= reach) break;
    const options = spots.filter((s) => !wallUsed.has(at(s.wx, s.wy)) && !lit.some((l) => l.fx === s.fx && l.fy === s.fy));
    if (!options.length) break;
    const cover = (s: Spot) => tiles.filter(([x, y]) => Math.hypot(s.fx - x, s.fy - y) <= reach && !lit.some((l) => Math.hypot(l.fx - x, l.fy - y) <= reach)).length;
    const best = options.map((s) => ({ s, v: cover(s) + (s.d === 0 ? 0.5 : 0) })).sort((a, b) => b.v - a.v)[0].s;
    if (lit.length && cover(best) === 0) break;
    lit.push(best); wallUsed.add(at(best.wx, best.wy));
    entities.push({ p: r.maint ? 'PoweredSmallLight' : 'Poweredlight', x: best.fx, y: best.fy, d: best.d, area: i + 1, ...(r.light ? { color: r.light } : {}) });
  }
  if (r.sign) { // outside, beside the door people use
    const main = doors[0];
    if (main) {
      const k = [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]].map(([dx, dy]) => at(main[0] + dx, main[1] + dy)).find((q) => wall[q] && wall[q] <= 3 && !wallUsed.has(q));
      if (k != null) { wallUsed.add(k); entities.push({ p: r.sign, x: k % W, y: Math.floor(k / W), d: 0, area: i + 1 }); }
    }
  }
  take('APCBasic', (s) => upright(s) - toDoor(s) * 0.2);
  if (!r.shuttle) take('AirAlarm', (s) => upright(s) - toDoor(s) * 0.15);
  if (!r.maint && !r.shuttle && tiles.length > 20) { take('FireAlarm', (s) => upright(s) - toDoor(s) * 0.1); take('IntercomCommon', (s) => upright(s) - toDoor(s) * 0.05); }
  const cams: Record<string, string> = { Security: 'Security', Engineering: 'Engineering', Medical: 'Medical', Science: 'Science', Cargo: 'Supply', Service: 'Service', Command: 'Command', Civilian: 'General' };
  const camCount = r.shuttle ? 0 : Math.max(1, Math.round(tiles.length / 90));
  const cx = tiles.reduce((a, t) => a + t[0], 0) / tiles.length;
  for (let c = 0; c < camCount; c++) take(`SurveillanceCamera${cams[r.dept]}`, (s) => Math.abs(s.wx - cx) * (c % 2 ? 1 : 0.6) + upright(s) * 0.5);
  if (!r.maint && !r.shuttle && tiles.length > 45) {
    take('ExtinguisherCabinetFilled', (s) => upright(s) - toDoor(s) * 0.1);
    take(rng.pick(['PosterLegitSafetyReport', 'PosterLegitCleanliness', 'PosterLegitBuild', 'PosterLegitWalk', 'PosterLegitDoNotQuestion', 'PosterLegitSafetyInternals', 'PosterLegitReportCrimes', 'PosterLegitWorkForAFuture', 'PosterLegitFruitBowl']), (s) => upright(s) + rng.next());
  }
  // Air: one vent and one scrubber per 60 tiles or so, on open floor.
  const open = tiles.filter(([x, y]) => !used.has(at(x, y)));
  const n = Math.max(1, Math.round(tiles.length / 60));
  for (let v = 0; v < n * 2 && open.length; v++) {
    const [x, y] = open.splice(Math.floor(((v + 0.5) / (n * 2)) * open.length), 1)[0];
    entities.push({ p: v % 2 ? 'GasVentScrubber' : 'GasVentPump', x, y, d: 0, area: i + 1 });
  }
});

// ---- under the floor: power cables and air pipes, routed the cheapest way ---------
const under = new Array<number>(W * H).fill(0);
const tileCost = (k: number) => (!floor[k] ? 99 : wall[k] ? 1.6 : room(k)?.maint ? 0.7 : 1);
/** Joins `goal` to the nearest tile of `from`, staying a tile clear of anything in `avoid`. */
function route(bit: number, from: Set<number>, goal: number, avoid: Set<number> = new Set(), inside_?: Set<number>): boolean {
  const dist = new Map<number, number>([[goal, 0]]), prev = new Map<number, number>(), open = [goal];
  const bad = (k: number) => avoid.has(k) || [1, -1, W, -W].some((o) => avoid.has(k + o));
  while (open.length) {
    let bi = 0; for (let i = 1; i < open.length; i++) if (dist.get(open[i])! < dist.get(open[bi])!) bi = i;
    const k = open.splice(bi, 1)[0];
    if (from.has(k)) { for (let q: number | undefined = k; q != null; q = prev.get(q)) { under[q] |= bit; from.add(q); } return true; }
    for (const o of [1, -1, W, -W]) {
      const n = k + o; if (n < 0 || n >= W * H || !floor[n] || (bad(n) && !from.has(n)) || (inside_ && !inside_.has(n) && !from.has(n))) continue;
      const c = dist.get(k)! + tileCost(n) * (under[n] & bit ? 0.05 : 1);
      if (c < (dist.get(n) ?? Infinity)) { if (!dist.has(n)) open.push(n); dist.set(n, c); prev.set(n, k); }
    }
  }
  return false;
}
const spotsOf = (re: RegExp) => entities.filter((e) => re.test(e.p)).map((e) => at(e.x, e.y));
/** One tree reaching every goal, nearest first. */
function tree(bit: number, seed: number, goals: number[], what: string, avoid?: Set<number>): Set<number> {
  const net = new Set([seed]); under[seed] |= bit;
  const far = (k: number) => Math.min(...[...net].map((n) => Math.abs((n % W) - (k % W)) + Math.abs(Math.floor(n / W) - Math.floor(k / W))));
  const left = [...goals];
  while (left.length) { left.sort((a, b) => far(a) - far(b)); const g = left.shift()!; if (!route(bit, net, g, avoid)) problems.push(`${what}: no way to ${g % W},${Math.floor(g / W)}`); }
  return net;
}
const smes = spotsOf(/^SMES/), subs = spotsOf(/^Substation/), ame = spotsOf(/^AmeController/);
// The engine feeds each SMES from the front; the station is fed from the wall behind it.
const inNet = tree(HV, ame[0], smes.map((k) => k + W), 'engine cable', new Set(smes));
tree(HV, smes[0] - W, [...smes.slice(1).map((k) => k - W), ...subs], 'station high voltage', inNet);
const apcs = entities.filter((e) => e.p === 'APCBasic');
tree(MV, subs[0], [...subs.slice(1), ...apcs.map((e) => at(e.x, e.y))], 'medium voltage');
const lv: Set<number>[] = [];
for (const apc of apcs) {
  const start = at(apc.x, apc.y), own = new Set<number>([start]); for (let k = 0; k < W * H; k++) if (area[k] === apc.area) own.add(k);
  const others = new Set(lv.flatMap((s) => [...s])), net = new Set([start]); under[start] |= LV; lv.push(net);
  const ends = entities.filter((e) => PROTOS[e.p].power && e.p !== 'APCBasic' && e.area === apc.area).map((e) => at(e.x, e.y));
  const near = (k: number) => [...net].some((n) => Math.max(Math.abs((n % W) - (k % W)), Math.abs(Math.floor(n / W) - Math.floor(k / W))) <= 2);
  for (const g of ends) {
    if (near(g)) continue;
    const goal = own.has(g) ? g : [1, -1, W, -W].map((o) => g + o).find((k) => own.has(k)); if (goal == null) continue;
    if (!route(LV, net, goal, others, own)) problems.push(`no low voltage to ${g % W},${Math.floor(g / W)}`);
  }
}
const miners = spotsOf(/^GasMiner/), outlet = spotsOf(/^GasOutlet/);
tree(SUPPLY, miners[0], [...miners.slice(1), ...entities.filter((e) => e.p === 'GasVentPump' && !ROOMS[e.area! - 1].shuttle).map((e) => at(e.x, e.y))], 'air supply');
tree(WASTE, outlet[0], entities.filter((e) => e.p === 'GasVentScrubber' && !ROOMS[e.area! - 1].shuttle).map((e) => at(e.x, e.y)), 'waste pipe');

// Where each job starts: free floor in its rooms, spread out.
const spawns: Record<string, [number, number][]> = {};
const taken = new Set<number>();
ROOMS.forEach((r, i) => {
  for (const job of r.jobs ?? []) {
    const free: [number, number][] = [];
    for (let k = 0; k < W * H; k++) if (area[k] === i + 1 && !used.has(k) && !taken.has(k)) free.push([k % W, Math.floor(k / W)]);
    const n = Math.min(4, SLOTS[job] ?? 1);
    for (let j = 0; j < n && free.length; j++) { const [p] = free.splice(rng.int(free.length), 1); taken.add(at(...p)); (spawns[job] ??= []).push(p); }
  }
});
const shuttle = ROOMS.findIndex((r) => r.id === 'arrivalsShuttle') + 1;
const lateSpawns: [number, number][] = [];
for (let k = 0; k < W * H; k++) if (area[k] === shuttle && !solidAt.has(k) && !used.has(k)) lateSpawns.push([k % W, Math.floor(k / W)]);

if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1; }
const map: StationMap = {
  id: 'overdue', name: NAME, w: W, h: H, floors, walls, areas: ROOMS.map((r) => ({ id: r.id, name: r.name, dept: r.dept, maint: !!r.maint })),
  floor, wall, area, under, entities, spawns, lateSpawns, slots: SLOTS,
};
mkdirSync(new URL('../content/maps/', import.meta.url), { recursive: true });
writeFileSync(new URL('../content/maps/overdue.json', import.meta.url), JSON.stringify(map));
console.log(`${hull} windows onto space; ${[HV, MV, LV, SUPPLY, WASTE].map((b) => under.filter((u) => u & b).length).join('/')} tiles of HV/MV/LV/supply/waste`);
console.log(`${NAME}: ${ROOMS.length} rooms, ${entities.length} things, ${problems.length} problems`);
