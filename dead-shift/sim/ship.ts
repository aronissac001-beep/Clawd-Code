// The evacuation shuttle: a small hull with its own rooms, parked on a strip of the map nobody
// can see or reach until it docks. Docking really moves it: tiles, air, things and people.
import { ROCK, ROCKS, SAND, yard } from './salvage.ts';
import { PROTOS } from './content.ts';
import { DIRS, wallKindOf } from './map.ts';
import type { Dock, MapEntity, StationMap } from './map.ts';

// Drawn with the way in at the top. # hull, W window, D door, S seat, C console, F first aid, . floor, L light over floor.
const LARGE = ['  ##WW#D#WW##  ', '##.L...F...L.##', '#S.S.S...S.S.S#', 'W.............W', '#S.S.S.S.S.S.S#', '#S.S.S.S.S.S.S#', 'W..L..C.C..L..W', '##WW##WWW##WW##'];
const SMALL = ['##W#D#W##', '#S.L.L.S#', 'W.......W', '#S.S.S.S#', '#S..C..S#', '##WWWWW##'];
/** The supply shuttle: a plain box with room for a dozen crates. */
const FREIGHT = ['###D###', '#L...L#', '#.....#', '#.....#', '#L...L#', '#######'];
/** The Undersigned's own boat: seats, a bomb in the middle, the codes on the floor and the helm at the back. */
const RAIDER = [['##W#D#W##', '#L..F..L#', '#S.....S#', '#S..B..S#', '#S..P..T#', '#L..C..L#', '###WWW###'], ['##WDW##', '#L.F.L#', '#S...S#', '#S.B.S#', '#S.P.T#', '#L.C.L#', '##WWW##']];
const hullOf = (m: StationMap, s: Berth) => s.rows.flatMap((r, y) => [...r].flatMap((c, x) => (c === ' ' ? [] : [(s.sy + y) * m.w + s.sx + x])));
/** The same hull with its way in further along, nearest the middle first, for docks with something in the way. */
const variants = (plan: string[]) => { const mid = plan[0].indexOf('D'), blank = plan[0].replace('D', 'W'), out: string[][] = []; for (let i = 0; i < mid; i++) for (const c of i ? [mid - i, mid + i] : [mid]) if (/[#W]/.test(blank[c]) && blank[c - 1] !== ' ' && blank[c + 1] !== ' ' && /[.L]/.test(plan[1][c])) out.push([blank.slice(0, c) + 'D' + blank.slice(c + 1), ...plan.slice(1)]); return out; };
const RANK = [/^evac/, /^hall/, /^(arrivals|lockers|bar)/, /./];
const SEALED = 'Void';

/** Layout turned so that its door faces the station. `d` is the way out of the station: 0 south, 1 north, 2 east, 3 west. */
function turned(plan: string[], d: number): string[] {
  const w = plan[0].length, h = plan.length;
  if (d === 0) return plan;
  if (d === 1) return plan.slice().reverse();
  const col = (x: number) => Array.from({ length: h }, (_, y) => plan[y][x]).join('');
  const rows = Array.from({ length: w }, (_, x) => col(x)); // door on the left
  return d === 2 ? rows : rows.map((r) => [...r].reverse().join(''));
}
const done = new WeakMap<StationMap, StationMap>();

/** The same station with a shuttle to leave it by. Always gives the same answer for the same map. */
export function moored(m: StationMap): StationMap {
  if (m.dock) return m; const hit = done.get(m); if (hit) return hit;
  // The salvage yard is marked out first, so the shuttles know to keep clear of it.
  const spot = berth(m); let out = m; const field = yard(m, new Set(spot ? hullOf(m, spot) : [])); if (field) out = { ...field.map, yard: field.yard };
  if (spot) { const p = park(out, spot, { id: 'evacShuttle', name: 'Evacuation Shuttle', dept: '', maint: false }); out = { ...p.map, dock: p.dock }; }
  const bay = freight(out); if (bay) { const p = park(out, bay, { id: 'supplyShuttle', name: 'Supply Shuttle', dept: 'Cargo', maint: false }); out = { ...p.map, supply: p.dock }; if (out.dock) out.dock = { ...out.dock }; }
  const lair = raider(out); if (lair) { const p = park(out, lair, { id: 'raider', name: 'Unmarked Shuttle', dept: '', maint: false }); out = { ...p.map, raid: p.dock }; }
  out = racked(out);
  if (!out.floors.includes(SAND)) out = { ...out, floors: [...out.floors, ...[SAND, 'Plating', 'PlatingDamaged'].filter((f) => !out.floors.includes(f))], walls: [...out.walls, ROCK, ...Object.values(ROCKS)] };
  done.set(m, out); return out;
}
/** Escape pods hang on the hull by one wall, which stays behind when they go. Their own side of it waits on a strip of its own. */
function racked(m: StationMap): StationMap {
  const { w } = m, pods = m.areas.map((a, i) => ({ a, i: i + 1 })).filter(({ a }) => /^pod/.test(a.id)); if (!pods.length) return m; const list: { A: number; name: string; cells: number[]; shared: number[]; x0: number; y0: number; x1: number; y1: number; gate: number; d: number; in: number; at: string; atId: string }[] = [];
  for (const { a, i: A } of pods) {
    const floor: number[] = []; for (let k = 0; k < m.area.length; k++) if (m.area[k] === A && !m.wall[k]) floor.push(k); if (!floor.length) continue; const ring = new Set<number>(), own: number[] = [], shared: number[] = [], round = (k: number) => [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => k + dy * w + dx));
    for (const k of floor) for (const n of round(k)) if (m.area[n] !== A || m.wall[n]) ring.add(n); let gate = -1; for (const e of m.entities) { const k = e.y * w + e.x; if (ring.has(k) && PROTOS[e.p]?.door && !PROTOS[e.p].door!.firelock) gate = k; } if (gate < 0) continue;
    for (const k of ring) (k === gate || round(k).some((n) => (m.floor[n] || m.area[n]) && m.area[n] !== A && !ring.has(n)) ? shared : own).push(k); const d = DIRS.findIndex(([x, y]) => m.area[gate + y * w + x] === A), [ox, oy] = DIRS[Math.max(0, d)], into = gate - oy * w - ox, by = m.areas[m.area[into] - 1];
    const all = [...floor, ...ring], xs = all.map((k) => k % w), ys = all.map((k) => Math.floor(k / w)); list.push({ A, name: a.name, cells: [...floor, ...own], shared, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), gate, d: Math.max(0, d), in: into, at: by?.name ?? 'the hull', atId: by?.id ?? '' });
  }
  if (!list.length) return m; const bottom = m.h, top = bottom + 4, H = top + Math.max(...list.map((l) => l.y1 - l.y0 + 1)) + 3, grow = (a: number[]) => { const b = new Array<number>(w * H).fill(0); for (let i = 0; i < a.length; i++) b[i] = a[i]; return b; }, walls = m.walls.slice(), idx = (s: string) => { let i = walls.indexOf(s); if (i < 0) i = walls.push(s) - 1; return i + 1; };
  const floor = grow(m.floor), wall = grow(m.wall), area = grow(m.area), under = grow(m.under), out: Dock[] = []; for (let y = bottom; y < bottom + 2; y++) for (let x = 0; x < w; x++) wall[y * w + x] = idx(SEALED); let sx = 4;
  for (const l of list) { if (sx + l.x1 - l.x0 > w - 4) break; const dx = sx - l.x0, dy = top - l.y0, off = dy * w + dx; for (const k of l.shared) { wall[k + off] = idx('WallShuttle'); floor[k + off] = m.floor[l.cells[0]]; } out.push({ rows: bottom, cells: l.cells, off, dx, dy, area: l.A, gate: l.gate, ship: l.gate, d: l.d, at: l.at, atId: l.atId, in: l.in, small: true }); sx += l.x1 - l.x0 + 16; }
  return { ...m, h: H, walls, floor, wall, area, under, pods: out };
}
/** Draws a hull on a new strip of map below the station, with a gate where it will dock. */
function park(m: StationMap, spot: Berth, name: StationMap['areas'][number]): { map: StationMap; dock: Dock } {
  const { w, h } = m;
  const { rows, d, gx, gy, sx, sy } = spot, sw = rows[0].length, sh = rows.length, bottom = Math.max(h, sy + sh + 2), top = bottom + 4, H = top + sh + 3, n = w * H, hx = Math.floor((w - sw) / 2);
  const grow = (a: number[]) => { const b = new Array<number>(n).fill(0); for (let i = 0; i < a.length; i++) b[i] = a[i]; return b; };
  const floors = m.floors.slice(), walls = m.walls.slice(), areas = m.areas.slice(), idx = (l: string[], s: string) => { let i = l.indexOf(s); if (i < 0) i = l.push(s) - 1; return i + 1; };
  const floor = grow(m.floor), wall = grow(m.wall), area = grow(m.area), under = grow(m.under), entities = m.entities.slice(), cells: number[] = [];
  const A = areas.push(name), V = idx(walls, SEALED);
  for (let y = bottom; y < bottom + 2; y++) for (let x = 0; x < w; x++) wall[y * w + x] = V;
  let ship = 0; const fy = d === 1 ? -1 : 1, put = (p: string, x: number, y: number, dir = 0) => entities.push({ p, x, y, d: dir, area: A } as MapEntity);
  rows.forEach((r, ry) => [...r].forEach((c, rx) => {
    if (c === ' ') return; const x = hx + rx, y = top + ry, k = y * w + x; cells.push(k); floor[k] = idx(floors, { supplyShuttle: 'FloorSteelMini', raider: 'FloorDark' }[name.id] ?? 'FloorShuttleBlue');
    if (c === '#') wall[k] = idx(walls, name.id === 'raider' ? 'WallPlastitanium' : 'WallShuttle'); else if (c === 'W') wall[k] = idx(walls, name.id === 'raider' ? 'ReinforcedPlasmaWindow' : 'ShuttleWindow'); else if (c === 'D') { ship = k; put(name.id === 'raider' ? 'AirlockExternalShuttleSyndicateLocked' : 'AirlockGlassShuttle', x, y); } else {
      area[k] = A; if (c === 'S') put('ChairPilotSeat', x, y, fy > 0 ? 1 : 0); if (c === 'C') put(name.id === 'raider' ? 'ComputerShuttleSyndie' : 'ComputerComms', x, y); if (c === 'B') put('NuclearBomb', x, y); if (c === 'P') put('NukeCodePaper', x, y); if (c === 'T') put('SuitStorageSyndie', x, y); if (c === 'F') put('MedkitFilled', x, y);
      if (c === 'L') { const s = DIRS.findIndex(([a, b]) => { const q = rows[ry + b]?.[rx + a]; return q === '#' || q === 'W'; }); put('Poweredlight', x, y, [1, 0, 3, 2][Math.max(0, s)]); }
    }
  }));
  const gate = gy * w + gx, old = entities.findIndex((e) => e.x === gx && e.y === gy && PROTOS[e.p]?.door && !PROTOS[e.p].door!.firelock);
  if (old < 0) { wall[gate] = 0; floor[gate] ||= idx(floors, 'Plating'); entities.push({ p: 'AirlockExternalGlassLocked', x: gx, y: gy, d } as MapEntity); }
  const [ox, oy] = DIRS[d], in_ = (gy - oy) * w + gx - ox, at = m.areas[m.area[in_] - 1];
  const dock: Dock = { rows: bottom, cells, off: (sy - top) * w + (sx - hx), dx: sx - hx, dy: sy - top, area: A, gate, ship, d, at: at?.name ?? 'the hull', atId: at?.id ?? '', in: in_, small: sw * sh < 100 };
  return { map: { ...m, h: H, floors, walls, areas, floor, wall, area, under, entities }, dock };
}
/** An outside door near the cargo consoles with room beyond it. Stations without one have their goods beamed in. */
function freight(m: StationMap): Berth | null {
  const { w } = m, h = m.dock?.rows ?? m.h, desk = m.entities.find((e) => e.p === 'ComputerShuttleCargo'); if (!desk) return null; const taken = new Set(m.entities.map((e) => e.y * w + e.x)); for (const c of m.dock?.cells ?? []) taken.add(c + m.dock!.off); for (const c of m.yard?.cells ?? []) taken.add(c);
  const doors = m.entities.filter((e) => /^AirlockExternal/.test(e.p) && e.y * w + e.x !== m.dock?.gate && Math.hypot(e.x - desk.x, e.y - desk.y) < 22).sort((a, b) => Math.hypot(a.x - desk.x, a.y - desk.y) - Math.hypot(b.x - desk.x, b.y - desk.y));
  for (const e of doors) for (let d = 0; d < 4; d++) {
    const [ox, oy] = DIRS[d], i = (e.y - oy) * w + e.x - ox, o = (e.y + oy) * w + e.x + ox; if (!m.area[i] || m.wall[i] || m.floor[o] || m.wall[o]) continue;
    for (const plan of variants(FREIGHT)) { const rows = turned(plan, d); let sx = 0, sy = 0; rows.forEach((s, y) => { const x = s.indexOf('D'); if (x >= 0) { sx = e.x + ox - x; sy = e.y + oy - y; } }); if (sx < 1 || sy < 1 || sx + rows[0].length > w - 1 || sy + rows.length > h - 1) continue;
      let clear = true; for (let y = 0; y < rows.length && clear; y++) for (let x = 0; x < rows[0].length; x++) { const k = (sy + y) * w + sx + x; if (m.floor[k] || m.wall[k] || taken.has(k)) { clear = false; break; } } if (clear) return { rows, d, gx: e.x, gy: e.y, sx, sy }; }
  }
  return null;
}

/** Where uninvited guests tie up: an outside door nobody watches, as far from the evacuation lounge as it can be, or a stretch of quiet hull with a new door cut in it. */
function raider(m: StationMap): Berth | null {
  const { w } = m, h = m.dock?.rows ?? m.supply?.rows ?? m.h, taken = new Set(m.entities.map((e) => e.y * w + e.x)); for (const d of [m.dock, m.supply]) for (const c of d?.cells ?? []) taken.add(c + d!.off); for (const c of m.yard?.cells ?? []) taken.add(c);
  const used = [m.dock?.gate, m.supply?.gate, m.yard?.gate], far = (k: number) => (m.dock ? Math.hypot((k % w) - (m.dock.gate % w), Math.floor(k / w) - Math.floor(m.dock.gate / w)) : 0), doors = new Set(m.entities.filter((e) => /^AirlockExternal/.test(e.p)).map((e) => e.y * w + e.x)), list: { k: number; d: number; cost: number }[] = [];
  for (let k = 0; k < w * h; k++) { const x = k % w, y = Math.floor(k / w), door = doors.has(k); if (x < 2 || y < 2 || x > w - 3 || y > h - 3 || used.includes(k) || (door ? false : wallKindOf(m.walls[m.wall[k] - 1]) !== 1 || taken.has(k))) continue;
    for (let d = 0; d < 4; d++) { const [ox, oy] = DIRS[d], i = k - oy * w - ox, o = k + oy * w + ox, a = m.area[i]; if (!a || !m.floor[i] || m.wall[i] || m.floor[o] || m.wall[o] || (!door && (!m.areas[a - 1].maint || taken.has(i)))) continue; list.push({ k, d, cost: (door ? 0 : 500) + (m.areas[a - 1].maint ? 0 : 60) - far(k) }); } }
  list.sort((a, b) => a.cost - b.cost || a.k - b.k);
  for (const c of list) for (const plan of RAIDER) for (const v of variants(plan)) {
    const rows = turned(v, c.d), [ox, oy] = DIRS[c.d]; let sx = 0, sy = 0; rows.forEach((s, y) => { const x = s.indexOf('D'); if (x >= 0) { sx = (c.k % w) + ox - x; sy = Math.floor(c.k / w) + oy - y; } }); if (sx < 1 || sy < 1 || sx + rows[0].length > w - 1 || sy + rows.length > h - 1) continue;
    let clear = true; for (let y = 0; y < rows.length && clear; y++) for (let x = 0; x < rows[0].length; x++) { const k = (sy + y) * w + sx + x; if (m.floor[k] || m.wall[k] || taken.has(k)) { clear = false; break; } } if (clear) return { rows, d: c.d, gx: c.k % w, gy: Math.floor(c.k / w), sx, sy };
  }
  return null;
}

interface Berth { rows: string[]; d: number; gx: number; gy: number; sx: number; sy: number }
/** Somewhere along the hull with clear space outside: the evacuation lounge if it can be, then the halls. */
function berth(m: StationMap): Berth | null {
  const { w, h } = m, taken = new Set(m.entities.map((e) => e.y * w + e.x)), doors = new Map<number, string>(); for (const e of m.entities) if (PROTOS[e.p]?.door && !PROTOS[e.p].door!.firelock) doors.set(e.y * w + e.x, e.p);
  const list: { k: number; d: number; rank: number; has: number }[] = [];
  for (let k = 0; k < w * h; k++) {
    const x = k % w, y = Math.floor(k / w); if (x < 2 || y < 2 || x > w - 3 || y > h - 2) continue; const door = doors.get(k), kind = wallKindOf(m.walls[m.wall[k] - 1]); if (door ? !/External/.test(door) : (kind !== 1 && kind !== 2) || taken.has(k)) continue;
    for (let d = 0; d < 4; d++) {
      const [ox, oy] = DIRS[d], i = k - oy * w - ox, o = k + oy * w + ox, a = m.area[i]; if (!a || !m.floor[i] || m.wall[i] || m.areas[a - 1].maint || (o < w * h && (m.floor[o] || m.wall[o]))) continue;
      const thing = m.entities.some((e) => e.x === x - ox && e.y === y - oy && PROTOS[e.p]?.layers?.some((l) => /Machine|Table|Wall/.test(l)) && !PROTOS[e.p].item); if (thing) continue;
      list.push({ k, d, rank: RANK.findIndex((r) => r.test(m.areas[a - 1].id)), has: door ? 0 : 1 });
    }
  }
  const cost = (c: (typeof list)[number]) => c.rank * 100 + c.has * 10 + (c.d ? c.d : 0); list.sort((a, b) => cost(a) - cost(b) || a.k - b.k);
  for (let r = 0; r < RANK.length; r++) for (const kind of [LARGE, SMALL]) for (const c of list) { if (c.rank !== r) continue; for (const plan of variants(kind)) { const rows = turned(plan, c.d), gx = c.k % w, gy = Math.floor(c.k / w), [ox, oy] = DIRS[c.d]; let sx = 0, sy = 0; rows.forEach((s, y) => { const x = s.indexOf('D'); if (x >= 0) { sx = gx + ox - x; sy = gy + oy - y; } });
    if (sx < 1 || sy < 1 || sx + rows[0].length > w - 1) continue;
    let clear = true; for (let y = 0; y < rows.length && clear; y++) for (let x = 0; x < rows[0].length; x++) { if (rows[y][x] === ' ' || sy + y >= h) continue; const k = (sy + y) * w + sx + x; if (m.floor[k] || m.wall[k] || taken.has(k)) { clear = false; break; } }
    if (clear) return { rows, d: c.d, gx, gy, sx, sy };
  } }
  return null;
}

/** Moves the shuttle's part of a set of plans to the dock, or back. */
export function haulPlans(m: { floor: number[] | Uint8Array; wall: number[] | Uint8Array; area: number[] | Uint8Array; dock?: Dock }, out: boolean, d: Dock) {
  for (const c of d.cells) { const a = out ? c : c + d.off, b = out ? c + d.off : c; for (const l of [m.floor, m.wall, m.area]) { l[b] = l[a]; l[a] = 0; } }
}
