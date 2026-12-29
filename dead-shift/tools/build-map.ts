// Turns the room drawings in tools/maps into content/maps/*.json, and the room catalogue the editor offers.
import { mkdirSync, writeFileSync } from 'node:fs';
import { PROTOS, TILES, isSolid } from '../sim/content.ts';
import { build } from '../sim/blueprint.ts';
import type { Blueprint, BlueRoom } from '../sim/blueprint.ts';
import { Rng } from '../sim/rng.ts';
import * as overdue from './maps/overdue.ts';
import * as starter from './maps/starter.ts';
import type { Room } from './maps/overdue.ts';

export interface Drawing { ID: string; NAME: string; OFFSET: [number, number]; SIZE: [number, number]; ROOMS: Room[]; DOORS: [string, number, number][]; WINDOWS: [number, number, number, number][]; LOCKS: [number, number, number, number][]; PIPES?: [number, number, number, number, number, number?][] }
const PLANTS = ['PottedPlant1', 'PottedPlant2', 'PottedPlant3', 'PottedPlant5', 'PottedPlant8', 'PottedPlant10', 'PottedPlant14', 'PottedPlant19'];

export function read(d: Drawing, rng: Rng, problems: string[]): Blueprint {
  const [W, H] = d.SIZE, [OX, OY] = d.OFFSET, area = new Array<number>(W * H).fill(0), things: Blueprint['things'] = [];
  d.ROOMS.forEach((r, i) => {
    if (!TILES[r.floor]) problems.push(`unknown tile ${r.floor}`);
    const set = (x: number, y: number) => {
      const k = (y + OY) * W + x + OX;
      if (x + OX < 0 || y + OY < 0 || x + OX >= W || y + OY >= H) return problems.push(`${r.id}: outside the map`);
      if (area[k]) problems.push(`${r.id}: overlaps ${d.ROOMS[area[k] - 1].id} at ${x},${y}`);
      area[k] = i + 1;
    };
    const place = (what: string | string[], x: number, y: number) => {
      for (let id of Array.isArray(what) ? what : [what]) {
        if (id === 'plant') id = rng.pick(PLANTS); if (id === 'toilet') id = 'ToiletEmpty';
        if (!PROTOS[id]) { problems.push(`${r.id}: unknown thing ${id}`); continue; }
        const k = (y + OY) * W + x + OX; things.push(area[k] ? [id, x + OX, y + OY] : [id, x + OX, y + OY, i + 1]);
      }
    };
    for (const [x0, y0, x1, y1] of r.rects ?? []) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y);
    r.rows?.forEach((row, dy) => {
      if (row.length !== r.rows![0].length) problems.push(`${r.id}: row ${dy} is ${row.length} wide, expected ${r.rows![0].length}`);
      [...row].forEach((ch, dx) => { set(r.x + dx, r.y + dy); if (ch === '.') return; const what = r.key?.[ch] ?? overdue.KEY[ch]; if (!what) return problems.push(`${r.id}: no meaning for '${ch}'`); place(what, r.x + dx, r.y + dy); });
    });
    for (const [what, x, y] of r.put ?? []) place(what, x, y);
  });
  const each = <T>(l: [number, number, number, number][], f: (x: number, y: number, r: [number, number, number, number]) => T) => l.flatMap((r) => { const o: T[] = []; for (let y = r[1]; y <= r[3]; y++) for (let x = r[0]; x <= r[2]; x++) o.push(f(x + OX, y + OY, r)); return o; });
  const b: Blueprint = {
    v: 1, id: d.ID, name: d.NAME, w: W, h: H, area, things, rooms: d.ROOMS.map(bare), hullWindows: true,
    doors: d.DOORS.map(([id, x, y]) => [id, x + OX, y + OY]), windows: each(d.WINDOWS, (x, y) => [x, y] as [number, number]), locks: each(d.LOCKS, (x, y, r) => [x, y, r[0] === r[2] ? 2 : 0] as [number, number, number]),
  };
  if (d.PIPES) { const l = new Map<string, [number, number, number, number]>(); for (const [x0, y0, x1, y1, bits, turn] of d.PIPES) for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) { const q = l.get(`${x},${y}`) ?? [x + OX, y + OY, 0, -1]; q[2] |= bits; if (turn != null) { q[2] = 0; q[3] = turn; } l.set(`${x},${y}`, q); } b.pipes = [...l.values()]; }
  b.locks.push(...sills(b)); return b;
}
/** A firelock on the step of every doorway off a hall or a maintenance passage, as SS14's stations have: with a door stuck open, a hole on one side of it does not empty the other. */
function sills(b: Blueprint): Blueprint['locks'] {
  const solid = new Set(b.things.filter(([p]) => isSolid(PROTOS[p])).map(([, x, y]) => y * b.w + x)), taken = new Set(b.locks.map(([x, y]) => y * b.w + x)), out: Blueprint['locks'] = [];
  const kind = (r: BlueRoom) => (/^hall/.test(r.id) ? 0 : r.maint ? 1 : 2);
  for (const [id, x, y] of b.doors) {
    if (/External|Shuttle/.test(id)) continue;
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const ends = [[x + dx, y + dy], [x - dx, y - dy]].map(([ex, ey]) => ({ x: ex, y: ey, k: ey * b.w + ex, r: b.rooms[b.area[ey * b.w + ex] - 1] })); if (!ends[0].r || !ends[1].r || ends.some((e) => e.r.open || e.r.shuttle)) continue;
      const [a, c] = ends.map((e) => kind(e.r)); if (a === 2 && c === 2 || a === 0 && c === 0) continue;
      // Off a hall it sits inside the room, out of the way of people walking past; otherwise on the maintenance side.
      const at = ends[a === 0 ? 1 : c === 0 ? 0 : a === 1 ? 0 : 1]; if (solid.has(at.k) || taken.has(at.k)) continue; taken.add(at.k); out.push([at.x, at.y, dx ? 2 : 0]);
    }
  }
  return out;
}
const bare = (r: Room): BlueRoom => ({ id: r.id, name: r.name, dept: r.dept, floor: r.floor, ...(r.sign && { sign: r.sign }), ...(r.jobs && { jobs: r.jobs }), ...(r.light && { light: r.light }), ...(r.rwall && { rwall: true }), ...(r.shuttle && { shuttle: true }), ...(r.maint && { maint: true }), ...(r.open && { open: true }), ...(r.tank && { tank: r.tank, kpa: r.kpa ?? 0 }) });

const plans: [string, Blueprint][] = [];
const out = new URL('../content/maps/', import.meta.url); mkdirSync(out, { recursive: true });
for (const d of [overdue, starter] as unknown as Drawing[]) {
  const problems: string[] = [], rng = new Rng(20260101), b = read(d, rng, problems), blank = JSON.stringify(b), r = build(b, rng);
  for (const p of r.problems) problems.push(`${p.text}${p.k != null ? ` at ${p.k % b.w},${Math.floor(p.k / b.w)}` : ''}`);
  if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1; }
  if (d.ID === 'overdue') writeFileSync(new URL('overdue.json', out), JSON.stringify(r.map));
  plans.push([d.ID, JSON.parse(blank)]);
  console.log(`${d.NAME}: ${b.rooms.length} rooms, ${r.map.entities.length} things, ${r.hull} windows onto space, ${problems.length} problems`);
}

// The catalogue: every kind of room, with its usual door and a furnished example to stamp down.
const PICK: Record<string, string> = { hydro: 'AirlockHydroGlassLocked', bridge: 'AirlockCommandLocked', telecoms: 'AirlockEngineeringLocked' };
const doorOf = (r: Room) => { if (PICK[r.id]) return PICK[r.id]; // the door most used on its own walls; a plain one if it only opens onto halls
  const inside = new Set<string>(); for (const [x0, y0, x1, y1] of r.rects ?? []) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) inside.add(`${x},${y}`); r.rows?.forEach((row, dy) => [...row].forEach((_, dx) => inside.add(`${r.x + dx},${r.y + dy}`)));
  const n = new Map<string, number>(); for (const [id, x, y] of overdue.DOORS) if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => inside.has(`${x + a},${y + b}`))) n.set(id, (n.get(id) ?? 0) + (/Maint/.test(id) && !r.maint ? 0.1 : 1));
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Airlock';
};
// Rooms that are the same kind of thing are offered once; a second one drawn takes the next name.
const GROUPS: Record<string, [string, string[]]> = { hallN: ['Hallway', ['hallS', 'hallW', 'hallE']], cellA: ['Cell', ['cellB', 'cellC']], podE: ['Escape Pod', ['podW']], tankN2: ['Gas Chamber', ['tankO2', 'tankMix', 'tankCO2', 'tankN2O', 'tankTrit', 'tankPlasma']], maintC: ['Maintenance', ['maintW', 'maintNW', 'maintMed', 'maintSci', 'maintE', 'maintEvac', 'maintSW', 'maintS']] };
const PLAIN: Record<string, string> = { bar: 'Bar', maintStore: 'Storage', podE: 'Escape Pod' };
const kinds = overdue.ROOMS.map((r) => {
  const cells: [string, number, number][] = [], put = (what: string | string[], x: number, y: number) => { for (const p of Array.isArray(what) ? what : [what]) cells.push([p === 'plant' ? 'PottedPlant8' : p === 'toilet' ? 'ToiletEmpty' : p, x, y]); };
  r.rows?.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') put(r.key?.[ch] ?? overdue.KEY[ch], x, y); }));
  if (r.rows) for (const [what, x, y] of [...(r.rects ? [] : r.put ?? []), ...(r.stamp ?? [])]) put(what, x - r.x, y - r.y);
  const g = GROUPS[r.id], of = Object.entries(GROUPS).find(([, l]) => l[1].includes(r.id))?.[0];
  return { ...bare(r), ...(PLAIN[r.id] && { name: PLAIN[r.id] }), ...(g && { name: g[0], also: g[1] }), ...(of && { of }), door: doorOf(r), ...(r.rows && { w: r.rows[0].length, h: r.rows.length, cells }) };
});
writeFileSync(new URL('../content/ours/rooms.json', import.meta.url), `[\n${kinds.map((k) => ` ${JSON.stringify(k)}`).join(',\n')}\n]\n`);

// The stations as files the editor can open.
const { draftOf, writeDraft } = await import('../sim/station.ts');
for (const [id, b] of plans) writeFileSync(new URL(`${id}.station.json`, out), writeDraft(draftOf(b)));
