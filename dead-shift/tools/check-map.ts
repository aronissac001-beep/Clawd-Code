// Proves a station is playable: every room has power, air, light and a camera,
// exits work, and each job can walk to where it works with the access it is given.
import { readFileSync } from 'node:fs';
import { JOB, PROTOS, isSolid } from '../sim/content.ts';
import { DIRS } from '../sim/map.ts';
import type { StationMap } from '../sim/map.ts';

export function checkMap(m: StationMap): { errors: string[]; warnings: string[] } {
  const errors: string[] = [], warnings: string[] = [];
  const at = (x: number, y: number) => y * m.w + x;
  const doors = new Map<number, string[][]>(), solid = new Set<number>();
  for (const e of m.entities) {
    const p = PROTOS[e.p];
    if (!p) { errors.push(`unknown prototype ${e.p}`); continue; }
    if (p.door?.firelock) continue; // stands open until there is trouble
    if (p.door) doors.set(at(e.x, e.y), p.reader ?? []);
    else if (isSolid(p)) solid.add(at(e.x, e.y));
    if (m.wall[at(e.x, e.y)] && p.item) errors.push(`${e.p} is inside a wall at ${e.x},${e.y}`);
  }
  const tilesOf = m.areas.map(() => [] as number[]);
  m.area.forEach((a, k) => { if (a) tilesOf[a - 1].push(k); });
  const open = (k: number) => m.floor[k] > 0 && !m.wall[k] && !solid.has(k);

  const has = (i: number, re: RegExp) => m.entities.some((e) => e.area === i + 1 && re.test(e.p));
  m.areas.forEach((a, i) => {
    if (!has(i, /^APC/)) errors.push(`${a.name}: no room power controller`);
    if (!has(i, /GasVentPump/) || !has(i, /GasVentScrubber/)) errors.push(`${a.name}: no vent or scrubber`);
    if (!has(i, /light/i)) errors.push(`${a.name}: no light`);
    const pod = /Shuttle|Pod/.test(a.name);
    if (!pod && !has(i, /SurveillanceCamera/)) errors.push(`${a.name}: no camera`);
    // Exits: doors touching the room, or open floor shared with a neighbour.
    const exits = new Set<number>();
    for (const k of tilesOf[i]) for (const [dx, dy] of DIRS) {
      const n = k + dy * m.w + dx;
      if (doors.has(n)) exits.add(n); else if (m.area[n] && m.area[n] !== i + 1) exits.add(-m.area[n]);
    }
    if (!exits.size) errors.push(`${a.name}: no way in`);
    else if (exits.size < 2 && !/Cell|Vault|AI Core|Pod/.test(a.name)) warnings.push(`${a.name}: only one exit`);
  });

  const reach = (from: number, access: Set<string> | null) => {
    const seen = new Set([from]), q = [from];
    while (q.length) {
      const k = q.pop()!;
      for (const [dx, dy] of DIRS) {
        const n = k + dy * m.w + dx;
        if (seen.has(n) || !open(n)) continue;
        const d = doors.get(n);
        if (d && access && d.length && !d.some((set) => set.every((t) => access.has(t)))) continue;
        seen.add(n); q.push(n);
      }
    }
    return seen;
  };
  const start = at(...m.lateSpawns[0]);
  const all = reach(start, null);
  m.areas.forEach((a, i) => {
    const free = tilesOf[i].filter(open), cut = free.filter((k) => !all.has(k));
    if (cut.length) errors.push(`${a.name}: ${cut.length} floor tiles cannot be reached (${cut.slice(0, 3).map((k) => `${k % m.w},${Math.floor(k / m.w)}`)})`);
  });
  for (const job of Object.keys(m.slots)) {
    if (!JOB[job]) { errors.push(`unknown job ${job}`); continue; }
    const spots = m.spawns[job];
    if (!spots?.length) { errors.push(`${job}: nowhere to start`); continue; }
    const seen = reach(start, new Set(JOB[job].access));
    for (const [x, y] of spots) if (!seen.has(at(x, y))) errors.push(`${job}: cannot reach its post at ${x},${y} (${m.areas[m.area[at(x, y)] - 1].name}) with its own ID`);
  }
  // Passengers must not be able to stroll into the armoury.
  const pub = reach(start, new Set(JOB.Passenger.access));
  for (const id of ['armoury', 'vault', 'ai', 'bridge', 'captain', 'engine', 'hos']) {
    const i = m.areas.findIndex((a) => a.id === id);
    if (tilesOf[i].some((k) => pub.has(k))) errors.push(`${m.areas[i].name}: open to passengers`);
  }
  // Every loose tile next to space needs a wall.
  m.floor.forEach((f, k) => { if (f && !m.wall[k]) for (const [dx, dy] of DIRS) if (!m.floor[k + dy * m.w + dx] && !doors.has(k)) errors.push(`hull gap at ${k % m.w},${Math.floor(k / m.w)}`); });
  return { errors, warnings };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const m = JSON.parse(readFileSync(new URL('../content/maps/overdue.json', import.meta.url), 'utf8')) as StationMap;
  const { errors, warnings } = checkMap(m);
  for (const w of warnings) console.log('warning:', w);
  for (const e of errors) console.log('ERROR:', e);
  console.log(`${m.name}: ${m.areas.length} rooms, ${errors.length} errors, ${warnings.length} warnings`);
  process.exit(errors.length ? 1 : 0);
}
