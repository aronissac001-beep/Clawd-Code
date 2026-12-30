// Turns a blueprint (rooms, furniture, doors, windows) into a working station: walls, lights, alarms,
// cameras, vents, cables, pipes and starting places are all worked out here. Used by the map tools,
// the station editor and the tests. The same blueprint always gives the same station.
import { JOB, PROTOS, TILES, isSolid } from './content.ts';
import { DIRS, ENDING, FITTING, HV, LV, MV, SUPPLY, WASTE } from './map.ts';
import type { MapEntity, StationMap } from './map.ts';
import { Rng } from './rng.ts';

export interface BlueRoom { id: string; name: string; dept: string; floor: string; sign?: string; jobs?: string[]; light?: string; rwall?: boolean; shuttle?: boolean; maint?: boolean; /** Bare framework outside: no walls, air or fixtures. */ open?: boolean; /** A sealed gas chamber: see Area. */ tank?: string; kpa?: number }
export interface Blueprint {
  v: 1; id: string; name: string; w: number; h: number; rooms: BlueRoom[];
  /** Which room each tile belongs to, counting from 1; 0 is outside. Walls are not drawn: they grow round the rooms. */
  area: number[];
  /** Furniture and items: what, x, y, and the room it faces if it hangs on a wall. Several may share a tile. */
  things: [string, number, number, number?][]; doors: [string, number, number][]; windows: [number, number][]; locks: [number, number, number][];
  /** Pipe drawn by hand: x, y, which kinds run under it, and which way whatever stands there faces (-1 when it does not matter). */ pipes?: [number, number, number, number][];
  hullWindows: boolean;
}
export interface Problem { text: string; k?: number; /** Nobody could play this. */ bad?: boolean }
export const WALLS = ['WallSolid', 'WallReinforced', 'WallShuttle', 'ReinforcedWindow', 'ShuttleWindow', 'Window', 'Girder', 'ReinforcedGirder', 'Grille', 'GrilleBroken'];
const SEATS = /^(Chair|ComfyChair|Stool|WoodenBench|SteelBench)/;
const named = (id: string) => `a ${PROTOS[id]?.name ?? id}`;
export const SLOTS: Record<string, number> = {
  Captain: 1, HeadOfPersonnel: 1, HeadOfSecurity: 1, Warden: 1, SecurityOfficer: 3, Detective: 1, SecurityCadet: 2, ChiefEngineer: 1, StationEngineer: 3, AtmosphericTechnician: 2, TechnicalAssistant: 2,
  ChiefMedicalOfficer: 1, MedicalDoctor: 3, Chemist: 2, Paramedic: 1, Psychologist: 1, MedicalIntern: 2, ResearchDirector: 1, Scientist: 3, ResearchAssistant: 2, Quartermaster: 1, CargoTechnician: 2, SalvageSpecialist: 2,
  Bartender: 1, Botanist: 2, Chef: 1, Janitor: 1, Chaplain: 1, Librarian: 1, Lawyer: 1, Clown: 1, Mime: 1, Musician: 1, Reporter: 1, ServiceWorker: 2, StationAi: 1, Borg: 2, Passenger: 99,
};

/** Walls, doors, windows and furniture: quick enough to redo after every stroke in the editor. */
export function shape(b: Blueprint) {
  const W = b.w, H = b.h, rooms = b.rooms, problems: Problem[] = [], say = (text: string, k?: number, bad?: boolean) => { problems.push({ text, k, bad }); };
  const floors: string[] = [], floorId = (id: string) => { let i = floors.indexOf(TILES[id] ? id : 'FloorSteel'); if (i < 0) i = floors.push(TILES[id] ? id : 'FloorSteel') - 1; return i + 1; };
  const area = b.area.slice(), wall = new Array<number>(W * H).fill(0), entities: MapEntity[] = [];
  const at = (x: number, y: number) => y * W + x, inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;
  const room = (k: number) => (area[k] ? rooms[area[k] - 1] : null);
  const own = rooms.map((r) => floorId(r.floor)), floor = area.map((a) => (a ? own[a - 1] : 0));
  const solidAt = new Set<number>(), used = new Set<number>(), doorAt = new Set<number>();
  for (const [p, x, y, of] of b.things) { const k = at(x, y), a = area[k] || of || 0; if (!a) { say(`${PROTOS[p]?.name ?? p} is not in a room`, k); continue; } entities.push({ p, x, y, area: a }); if (isSolid(PROTOS[p])) solidAt.add(k); used.add(k); }

  for (const [x, y, , d] of b.pipes ?? []) if (d >= 0) for (const e of entities) if (e.x === x && e.y === y && (FITTING.test(e.p) || ENDING.test(e.p))) e.d = d;
  const deck = (k: number) => !!floor[k] && !room(k)?.open;
  // Walls grow around every floor. Outer skin and secure rooms are reinforced.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = at(x, y);
    if (floor[k]) continue;
    let near = false, space = false, secure = false, shuttle = 0, station = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (!inside(nx, ny)) { space = true; continue; }
      const r = room(at(nx, ny));
      if (r?.open) { space = true; continue; }
      if (r) { near = true; if (r.rwall) secure = true; if (r.shuttle) shuttle++; else station++; }
    }
    if (!near) continue;
    for (const [dx, dy] of DIRS) { const nx = x + dx * 1, ny = y + dy * 1; if (!inside(nx, ny) || (!deck(at(nx, ny)) && !hasFloorNear(nx, ny))) space = true; }
    wall[k] = shuttle && !station ? 3 : secure || space ? 2 : 1;
  }
  function hasFloorNear(x: number, y: number) {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (inside(x + dx, y + dy) && deck(at(x + dx, y + dy))) return true;
    return false;
  }
  const plating = floorId('Plating'); floorId('Lattice'); floorId('FloorSteel');
  for (let k = 0; k < W * H; k++) if (wall[k]) floor[k] = plating;
  for (const [x, y, bits, d] of b.pipes ?? []) { const k = at(x, y); if (floor[k] && (bits || d >= 0)) floor[k] = plating; } // laid pipe is there to be seen, and got at

  const fitted = b.doors.filter(([id, x, y]) => { const ok = PROTOS[id]?.door && wall[at(x, y)]; if (!ok) say('This door is not in a wall', at(x, y)); return ok; });
  for (const [, x, y] of fitted) {
    const k = at(x, y);
    wall[k] = 0; doorAt.add(k);
  }
  for (const [id, x, y] of fitted) {
    const ns = !wall[at(x, y - 1)] && !wall[at(x, y + 1)], ew = !wall[at(x - 1, y)] && !wall[at(x + 1, y)];
    if (ns === ew) say('This door does not lead anywhere', at(x, y));
    for (const [dx, dy] of DIRS) if (solidAt.has(at(x + dx, y + dy))) say('Furniture blocks this door', at(x, y));
    entities.push({ p: id, x, y, d: ns ? 0 : 2 });
  }
  for (const [x, y] of b.windows) {
    const k = at(x, y);
    if (!wall[k] || wall[k] > 3) { if (!wall[k]) say('This window is not in a wall', k); continue; }
    wall[k] = wall[k] === 3 ? 5 : 4;
    // Shops and halls make do with ordinary glass.
    const sides = DIRS.map(([dx, dy]) => room(at(x + dx, y + dy))).filter((r) => r);
    const hull = DIRS.some(([dx, dy]) => !floor[at(x + dx, y + dy)] || room(at(x + dx, y + dy))?.open);
    if (wall[k] === 4 && !hull && sides.every((r) => /Civilian|Service/.test(r!.dept) && !r!.shuttle)) wall[k] = 6;
  }
  // Firelocks cut long halls into sections, so one hole does not empty all of them.
  for (const [x, y, d] of b.locks) {
    const k = at(x, y); if (!floor[k] || wall[k] || doorAt.has(k)) { say('A firelock belongs in an open hallway', k); continue; }
    if (solidAt.has(k)) say('This firelock is on furniture', k);
    entities.push({ p: 'FirelockGlass', x, y, d }); used.add(k);
  }
  // Windows onto space, wherever a room people use has a straight stretch of hull.
  let hull = 0;
  if (b.hullWindows) for (const [ax, ay, dx, dy] of [[1, 0, 0, 1], [1, 0, 0, -1], [0, 1, 1, 0], [0, 1, -1, 0]]) {
    const fits = (x: number, y: number) => {
      const k = at(x, y), r = room(at(x + dx, y + dy));
      return inside(x - dx * 2, y - dy * 2) && wall[k] === 2 && !entities.some((e) => e.x === x && e.y === y) && r && !r.shuttle && !r.rwall && !solidAt.has(at(x + dx, y + dy)) && !wall[at(x - dx, y - dy)] && !floor[at(x - dx, y - dy)] && !floor[at(x - dx * 2, y - dy * 2)];
    };
    for (let c = 0; c < (ax ? H : W); c++) for (let a = 1, last = -9; a < (ax ? W : H) - 3; a++) {
      if (a - last < 11) continue;
      const cells = [-1, 0, 1, 2].map((i) => (ax ? [a + i, c] : [c, a + i]) as [number, number]);
      if (!cells.slice(1, 3).every(([x, y]) => fits(x, y)) || !wall[at(...cells[0])] || !wall[at(...cells[3])]) continue;
      for (const [x, y] of cells.slice(1, 3)) wall[at(x, y)] = 4;
      last = a; hull++;
    }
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
    } else if (wall[at(e.x, e.y)] && /WallMounted/.test(PROTOS[e.p].depth ?? '')) { const open = DIRS.map(([dx, dy]) => (inside(e.x + dx, e.y + dy) && floor[at(e.x + dx, e.y + dy)] && !wall[at(e.x + dx, e.y + dy)] ? at(e.x + dx, e.y + dy) : -1)), own = open.findIndex((k) => k >= 0 && area[k] === e.area); e.d = own >= 0 ? own : Math.max(0, open.findIndex((k) => k >= 0)); } // it faces the room it was drawn in
    else e.d = 0;
  }


  return { W, H, rooms, problems, say, floors, floor, wall, area, entities, solidAt, used, doorAt, hull, at, inside, room };
}

/** The finished station, and everything that will not work as drawn. */
export function build(b: Blueprint, rng = new Rng(20260101), slots: Record<string, number> = SLOTS): { map: StationMap; problems: Problem[]; hull: number } {
  const { W, H, rooms, problems, say, floors, floor, wall, area, entities, solidAt, used, doorAt, hull, at, room } = shape(b);
  // Fixtures every room needs. Things on walls sit on the wall tile and face the room.
  const wallUsed = new Set<number>();
  for (const e of entities) if (wall[at(e.x, e.y)]) wallUsed.add(at(e.x, e.y));
  interface Spot { wx: number; wy: number; fx: number; fy: number; d: number }
  // Pipe laid by hand has the run of its end of the room: nothing else goes under the floor there.
  const laid = (b.pipes ?? []).filter(([x, y]) => floor[at(x, y)]); { const top = new Map<number, number>(); for (const [x, y] of laid) { const a = area[at(x, y)]; if (a && !rooms[a - 1].tank) top.set(a, Math.min(top.get(a) ?? H, y)); } for (let k = 0; k < W * H; k++) if (top.has(area[k]) && Math.floor(k / W) >= top.get(area[k])! - 1) used.add(k); }
  rooms.forEach((r, i) => {
    if (r.open) return; const tiles: [number, number][] = [];
    for (let k = 0; k < W * H; k++) if (area[k] === i + 1) tiles.push([k % W, Math.floor(k / W)]);
    const spots: Spot[] = [];
    for (const [fx, fy] of tiles) DIRS.forEach(([dx, dy], d) => {
      const k = at(fx - dx, fy - dy);
      if (wall[k] && wall[k] <= 3) spots.push({ wx: fx - dx, wy: fy - dy, fx, fy, d });
    });
    const take = (id: string, score: (s: Spot) => number) => {
      const free = spots.filter((s) => !wallUsed.has(at(s.wx, s.wy)));
      if (!free.length) { say(`${r.name}: no wall left for ${named(id)}`, tiles[0] && at(...tiles[0])); return null; }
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
      entities.push({ p: r.maint || r.tank ? 'PoweredSmallLight' : 'Poweredlight', x: best.fx, y: best.fy, d: best.d, area: i + 1, ...(r.light ? { color: r.light } : {}) });
    }
    if (r.tank) return; // nobody works in there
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
    if (!r.maint && !r.shuttle && !/^hall|Lock$/.test(r.id) && spots.some((s) => !wallUsed.has(at(s.wx, s.wy)))) take('RoomSwitch', (s) => upright(s) * 0.5 - toDoor(s));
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
  function tree(bit: number, seed: number | Set<number>, goals: number[], what: string, avoid?: Set<number>): Set<number> {
    const net = typeof seed === 'number' ? new Set([seed]) : seed; for (const k of net) under[k] |= bit;
    const far = (k: number) => Math.min(...[...net].map((n) => Math.abs((n % W) - (k % W)) + Math.abs(Math.floor(n / W) - Math.floor(k / W))));
    const left = [...goals];
    while (left.length) { left.sort((a, b) => far(a) - far(b)); const g = left.shift()!; if (!route(bit, net, g, avoid)) say(`${what} cannot reach this spot`, g); }
    return net;
  }
  const smes = spotsOf(/^SMES/), subs = spotsOf(/^Substation/), ame = spotsOf(/^AmeController/);
  // The engine feeds each SMES from the front; the station is fed from the wall behind it.
  const apcs = entities.filter((e) => e.p === 'APCBasic');
  const inNet = ame.length && smes.length ? tree(HV, ame[0], [...smes.map((k) => k + W), ...spotsOf(/^(SolarPanel|RadiationCollector|TeslaCoil|GasTurbine)/)], 'The engine cable', new Set(smes)) : undefined;
  if (!ame.length) say('There is no engine. Batteries will run flat within the shift.');
  if (!smes.length) say('There is no SMES to store and pass on power, so the lights will go out.');
  if (!subs.length) say('There is no substation, so no room will get power.');
  if (smes.length) tree(HV, smes[0] - W, [...smes.slice(1).map((k) => k - W), ...subs, ...spotsOf(/^PortableGenerator/)], 'The high voltage cable', inNet);
  if (subs.length) tree(MV, subs[0], [...subs.slice(1), ...apcs.map((e) => at(e.x, e.y))], 'The medium voltage cable');
  const lv: Set<number>[] = [];
  for (const apc of apcs) {
    const start = at(apc.x, apc.y), own = new Set<number>([start]); for (let k = 0; k < W * H; k++) if (area[k] === apc.area) own.add(k);
    const others = new Set([...lv.flatMap((s) => [...s]), ...apcs.filter((q) => q !== apc).map((q) => at(q.x, q.y))]), net = new Set([start]); under[start] |= LV; lv.push(net);
    const ends = entities.filter((e) => PROTOS[e.p].power && e.p !== 'APCBasic' && e.area === apc.area).map((e) => at(e.x, e.y));
    const near = (k: number) => [...net].some((n) => Math.max(Math.abs((n % W) - (k % W)), Math.abs(Math.floor(n / W) - Math.floor(k / W))) <= 2);
    for (const g of ends) {
      if (near(g)) continue;
      const clear = (k: number) => own.has(k) && ![0, 1, -1, W, -W].some((o) => others.has(k + o)), beside = [1, -1, W, -W].map((o) => g + o), round = [...beside, g + W + 1, g + W - 1, g - W + 1, g - W - 1, g + 2, g - 2, g + 2 * W, g - 2 * W];
      const goal = [g, ...round].find(clear) ?? (own.has(g) ? g : beside.find((k) => own.has(k))); if (goal == null) continue; // a cable feeds what is two steps away, so it need not touch the next room's
      if (!route(LV, net, goal, others, own)) say('The low voltage cable cannot reach this spot', g);
    }
  }
  // A shutter belongs to no room, and what stands outside on open framework is fed by whichever room's box is nearest.
  for (const e of entities) { const lock = e.p === 'FirelockGlass'; if (!(lock || rooms[e.area! - 1]?.open || rooms[e.area! - 1]?.tank) || !PROTOS[e.p].power || !apcs.length) continue; const k = at(e.x, e.y); let n = 0, best = 1e9; lv.forEach((net, i) => { for (const q of net) { const dx = (q % W) - e.x, dy = Math.floor(q / W) - e.y, d = lock ? Math.max(Math.abs(dx), Math.abs(dy)) : Math.hypot(dx, dy); if (d < best) { best = d; n = i; } } }); if (best > 2 && !route(LV, lv[n], k, new Set(lv.flatMap((s, i) => (i === n ? [] : [...s]))))) say('The low voltage cable cannot reach this spot', k); }
  // Pipe drawn by hand comes first. Where a mixer feeds the supply, or a row of filters drinks the waste, the station's own runs start from those.
  const pipe = new Map<number, number>(); for (const [x, y, bits] of laid) { pipe.set(at(x, y), bits); under[at(x, y)] |= bits; }
  const inline = entities.filter((e) => FITTING.test(e.p)), reach = (from: number, bit: number) => { const out = new Set<number>(), q = [from]; while (q.length) { const k = q.pop()!; if (out.has(k) || !((pipe.get(k) ?? 0) & bit)) continue; out.add(k); q.push(k + 1, k - 1, k + W, k - W); } return out; };
  const mouth = (e: MapEntity, way: 'behind' | 'ahead' | 'side') => { const [dx, dy] = DIRS[(e.d ?? 0) & 3], f = /Flipped$/.test(e.p) ? -1 : 1; return way === 'side' ? at(e.x - dy, e.y + dx) : at(e.x + dx * f * (way === 'ahead' ? 1 : -1), e.y + dy * f * (way === 'ahead' ? 1 : -1)); };
  const apart = (bit: number, net: Set<number>) => new Set([...inline.map((e) => at(e.x, e.y)), ...[...pipe].filter(([k, bits]) => bits & bit && !net.has(k)).map(([k]) => k)]);
  const blender = inline.filter((e) => /^GasMixer/.test(e.p)).map((e) => reach(mouth(e, 'ahead'), SUPPLY)).find((n) => n.size), sieves = inline.filter((e) => /^GasFilter/.test(e.p)), fed = new Set(sieves.flatMap((e) => [mouth(e, 'ahead'), mouth(e, 'side')])), sorter = sieves.map((e) => reach(mouth(e, 'behind'), WASTE)).find((n) => n.size && ![...n].some((k) => fed.has(k)));
  const loose = (re: RegExp) => entities.filter((e) => re.test(e.p) && !rooms[area[at(e.x, e.y)] - 1]?.tank).map((e) => at(e.x, e.y)), miners = loose(/^GasMiner/), outlet = loose(/^GasOutlet/);
  const ducts = (p: string) => entities.filter((e) => e.p === p && !rooms[e.area! - 1].shuttle).map((e) => at(e.x, e.y));
  if (blender) tree(SUPPLY, blender, [...miners, ...ducts('GasVentPump')], 'The air pipe', apart(SUPPLY, blender)); else if (miners.length) tree(SUPPLY, miners[0], [...miners.slice(1), ...ducts('GasVentPump')], 'The air pipe', apart(SUPPLY, new Set())); else say('There are no gas miners, so lost air is never replaced.');
  if (sorter) tree(WASTE, sorter, ducts('GasVentScrubber'), 'The waste pipe', apart(WASTE, sorter)); else if (outlet.length) tree(WASTE, outlet[0], ducts('GasVentScrubber'), 'The waste pipe', apart(WASTE, new Set())); else say('There is no gas outlet, so bad air is never removed.');

  // Where each job starts: free floor in its rooms, spread out.
  const spawns: Record<string, [number, number][]> = {};
  const taken = new Set<number>();
  rooms.forEach((r, i) => {
    for (const job of r.jobs ?? []) {
      const free: [number, number][] = [];
      for (let k = 0; k < W * H; k++) if (area[k] === i + 1 && !used.has(k) && !taken.has(k)) free.push([k % W, Math.floor(k / W)]);
      const n = Math.min(4, slots[job] ?? 1);
      for (let j = 0; j < n && free.length; j++) { if (job === 'StationAi') { const mx = free.reduce((q, f) => q + f[0], 0) / free.length, my = free.reduce((q, f) => q + f[1], 0) / free.length, mid = (q: [number, number]) => Math.hypot(q[0] - mx, q[1] - my); free.sort((a, b) => mid(a) - mid(b)); } const [p] = free.splice(job === 'StationAi' ? 0 : rng.int(free.length), 1); taken.add(at(...p)); (spawns[job] ??= []).push(p); }
    }
  });

  const lateSpawns: [number, number][] = [], landing = ['arrivalsShuttle', 'arrivals'].map((id) => rooms.findIndex((r) => r.id === id) + 1).find((i) => i > 0 && area.includes(i));
  const fits = (k: number) => floor[k] && !wall[k] && !doorAt.has(k) && !solidAt.has(k) && !used.has(k);
  for (let k = 0; k < W * H; k++) if (area[k] === landing && fits(k)) lateSpawns.push([k % W, Math.floor(k / W)]);
  if (!lateSpawns.length) for (let k = 0; k < W * H; k++) if (area[k] && !room(k)!.shuttle && fits(k)) lateSpawns.push([k % W, Math.floor(k / W)]);
  if (!lateSpawns.length) say('There is no free floor for anybody to stand on.', undefined, true);
  const open = b.id === 'overdue' ? slots : Object.fromEntries(Object.entries(slots).filter(([j]) => JOB[j] && (j === 'Passenger' || spawns[j]?.length)));
  const map: StationMap = {
    id: b.id, name: b.name, w: W, h: H, floors, walls: WALLS, areas: rooms.map((r) => ({ id: r.id, name: r.name, dept: r.dept, maint: !!r.maint, ...(r.open && { open: true }), ...(r.tank && { tank: r.tank, kpa: r.kpa ?? 0 }) })),
    floor, wall, area, under, entities, spawns, lateSpawns, slots: open,
  };
  return { map, problems, hull };
}
