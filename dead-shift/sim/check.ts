// Proves a station is playable: every room has power, air, light and a camera,
// exits work, and each job can walk to where it works with the access it is given.
import { JOB, PROTOS, isSolid } from './content.ts';
import { DIRS } from './map.ts';
import type { StationMap } from './map.ts';
import type { Problem } from './blueprint.ts';

export function checkMap(m: StationMap): { errors: string[]; warnings: string[]; problems: Problem[] } {
  const errors: string[] = [], warnings: string[] = [], problems: Problem[] = [];
  const bad = (text: string, k?: number) => { errors.push(text); problems.push({ text, k }); }, odd = (text: string, k?: number) => { warnings.push(text); problems.push({ text, k }); };
  const at = (x: number, y: number) => y * m.w + x;
  const doors = new Map<number, string[][]>(), solid = new Set<number>();
  for (const e of m.entities) {
    const p = PROTOS[e.p];
    if (!p) { bad(`unknown prototype ${e.p}`); continue; }
    if (p.door?.firelock) continue; // stands open until there is trouble
    if (p.door) doors.set(at(e.x, e.y), p.reader ?? []);
    else if (isSolid(p)) solid.add(at(e.x, e.y));
    if (m.wall[at(e.x, e.y)] && p.item) bad(`${p.name} is inside a wall`, at(e.x, e.y));
  }
  const tilesOf = m.areas.map(() => [] as number[]);
  m.area.forEach((a, k) => { if (a) tilesOf[a - 1].push(k); });
  const open = (k: number) => m.floor[k] > 0 && !m.wall[k] && !solid.has(k);

  const has = (i: number, re: RegExp) => m.entities.some((e) => e.area === i + 1 && re.test(e.p));
  const shuttle = (id: string) => /^(arrivalsShuttle|pod[EW])/.test(id);
  m.areas.forEach((a, i) => {
    const pod = shuttle(a.id), k = tilesOf[i][0]; if (k == null || a.open || a.tank) return;
    if (!has(i, /^APC/)) bad(`${a.name}: no room power controller`, k);
    if (!has(i, /GasVentPump/) || !has(i, /GasVentScrubber/)) bad(`${a.name}: no vent or scrubber`, k);
    if (!has(i, /light/i)) bad(`${a.name}: no light`, k);
    if (!pod && !has(i, /SurveillanceCamera/)) bad(`${a.name}: no camera`, k);
    // Exits: doors touching the room, or open floor shared with a neighbour.
    const exits = new Set<number>();
    for (const q of tilesOf[i]) for (const [dx, dy] of DIRS) {
      const n = q + dy * m.w + dx;
      if (doors.has(n)) exits.add(n); else if (m.area[n] && m.area[n] !== i + 1) exits.add(-m.area[n]);
    }
    if (!exits.size) bad(`${a.name}: no door`, k);
    else if (exits.size < 2 && !/^(cell|vault|ai|pod)/.test(a.id)) odd(`${a.name}: only one exit`, k);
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
  if (!m.lateSpawns.length) return { errors, warnings, problems };
  const start = at(...m.lateSpawns[0]);
  const all = reach(start, null);
  m.areas.forEach((a, i) => {
    if (a.tank || (a.open && m.entities.some((e) => e.p === 'GasPassiveVent' && m.area[at(e.x, e.y)] === i + 1))) return; /* a chimney is nobody's way in */ const free = tilesOf[i].filter(open), cut = free.filter((k) => !all.has(k));
    if (cut.length) bad(cut.length === free.length ? `${a.name} cannot be reached from where people arrive` : `${a.name}: ${cut.length} ${cut.length === 1 ? 'tile is' : 'tiles are'} cut off`, cut[0]);
  });
  for (const job of Object.keys(m.slots)) {
    if (JOB[job] && (job === 'StationAi' || job === 'Borg')) { if (!m.spawns[job]?.length) bad(`${JOB[job].name}: nowhere to start`); continue; } // machines open what they like
    if (!JOB[job]) { bad(`unknown job ${job}`); continue; }
    const spots = m.spawns[job];
    if (!spots?.length) { bad(`${JOB[job].name}: nowhere to start`); continue; }
    const seen = reach(start, new Set(JOB[job].access));
    for (const [x, y] of spots) if (all.has(at(x, y)) && !seen.has(at(x, y))) bad(`${JOB[job].name} cannot open the way to ${m.areas[m.area[at(x, y)] - 1].name}`, at(x, y));
  }
  // Passengers must not be able to stroll into the armoury.
  const pub = reach(start, new Set(JOB.Passenger.access));
  for (const id of ['armoury', 'vault', 'ai', 'bridge', 'captain', 'engine', 'crystal', 'crystalCtl', 'hos']) {
    const i = m.areas.findIndex((a) => a.id === id); if (i < 0) continue;
    const k = tilesOf[i].find((q) => pub.has(q)); if (k != null) bad(`${m.areas[i].name}: anybody can walk in`, k);
  }
  // Every loose tile next to space needs a wall.
  m.floor.forEach((f, k) => { if (f && !m.wall[k] && !m.areas[m.area[k] - 1]?.open) for (const [dx, dy] of DIRS) if (!m.floor[k + dy * m.w + dx] && !doors.has(k)) bad('Open to space', k); });
  return { errors, warnings, problems };
}
