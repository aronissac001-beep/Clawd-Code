// A player's own station: the file they save, share and host. Nothing in it is trusted. `readDraft`
// takes apart whatever arrives and keeps only what is known, so a bad file cannot upset a shift.
import { PROTOS, TILES } from './content.ts';
import type { Proto } from './content.ts';
import { build, shape } from './blueprint.ts';
import type { Blueprint, Problem } from './blueprint.ts';
import { checkMap } from './check.ts';
import type { StationMap } from './map.ts';
import { clean } from './actions.ts';
import { mask } from './filter.ts';
import kinds from '../content/ours/rooms.json' with { type: 'json' };

export interface Kind { id: string; name: string; dept: string; floor: string; sign?: string; jobs?: string[]; light?: string; rwall?: boolean; shuttle?: boolean; maint?: boolean; open?: boolean; tank?: string; kpa?: number; door: string; w?: number; h?: number; cells?: [string, number, number][]; also?: string[]; of?: string }
export const KINDS = kinds as unknown as Kind[];
export const KIND: Record<string, Kind> = Object.fromEntries(KINDS.map((k) => [k.id, k]));
export interface DraftRoom { kind: string; name: string; floor: string; light?: string }
export interface Draft {
  v: 1; name: string; w: number; h: number; rooms: DraftRoom[]; area: number[];
  things: [string, number, number, number?][]; doors: [string, number, number][]; windows: [number, number][]; locks: [number, number, number][]; pipes?: [number, number, number, number][];
}
export const LIMIT = { w: 134, h: 84, rooms: 96, things: 1500, tiles: 5000, doors: 260, windows: 700, perTile: 8, file: 200_000 };

/** Things the builder looks after by itself, so nobody has to. */
const AUTO = /^(APC|GasVent|SurveillanceCam|AirAlarm|RoomSwitch|FireAlarm|Intercom|Firelock|Poweredlight|PoweredSmallLight|Cable|GasPipe|Bullet|Pellet|Wall|Girder|Reinforced(Girder|Window)|ShuttleWindow|Window$|Grille|TableFrame|MachineFrame)/;
export const placeable = (id: string): Proto | null => { const p = Object.hasOwn(PROTOS, id) ? PROTOS[id] : null; return p && !p.door && (p.item || !AUTO.test(id) && !/^Clothing/.test(id)) && (p.sprite?.length || id === 'AmeShielding') ? p : null; };
export const isDoor = (id: string) => Object.hasOwn(PROTOS, id) && !!PROTOS[id].door && !PROTOS[id].door!.firelock;
export const floorName = (id: string) => (TILES[id] as any)?.name ?? id.replace(/^Floor/, '').replace(/([a-z])([A-Z])/g, '$1 $2');

export const blank = (name = 'New Station'): Draft => ({ v: 1, name, w: 104, h: 72, rooms: [], area: new Array(104 * 72).fill(0), things: [], doors: [], windows: [], locks: [] });

/** The file as text: the same draft, with the long list of tiles squeezed. */
export function writeDraft(d: Draft): string {
  const runs: number[] = []; for (const a of d.area) { if (runs.length && runs[runs.length - 2] === a) runs[runs.length - 1]++; else runs.push(a, 1); }
  const names = [...new Set([...d.things, ...d.doors].map((t) => t[0]))], n = new Map(names.map((x, i) => [x, i]));
  return JSON.stringify({ v: 1, name: d.name, w: d.w, h: d.h, rooms: d.rooms.map((r) => [r.kind, r.name, r.floor, r.light ?? '']), area: runs, names, things: d.things.flatMap((t) => [n.get(t[0]), t[1], t[2], t[3] ?? 0]), doors: d.doors.flatMap((t) => [n.get(t[0]), t[1], t[2]]), windows: d.windows.flat(), locks: d.locks.flat(), ...(d.pipes?.length && { pipes: d.pipes.flat() }) });
}

/** Reads a station file from anywhere. Throws in plain words if it is not one. */
export function readDraft(text: string): Draft {
  if (typeof text !== 'string' || text.length > LIMIT.file) throw new Error('That station file is too big.');
  let m: any; try { m = JSON.parse(text); } catch { throw new Error('That is not a station file.'); }
  if (!m || typeof m !== 'object' || m.v !== 1) throw new Error('That is not a station file.');
  const int = (v: unknown, lo: number, hi: number) => { if (!Number.isInteger(v) || (v as number) < lo || (v as number) > hi) throw new Error('That station file is damaged.'); return v as number; };
  const list = (v: unknown, max: number): any[] => { if (!Array.isArray(v)) throw new Error('That station file is damaged.'); if (v.length > max) throw new Error('That station is too big to run.'); return v; };
  const w = int(m.w, 12, LIMIT.w), h = int(m.h, 12, LIMIT.h), name = mask(clean(m.name, 36)) || 'Unnamed Station';
  const rooms = list(m.rooms, LIMIT.rooms).map((r): DraftRoom => {
    const l = list(r, 4), k = Object.hasOwn(KIND, l[0]) ? KIND[l[0]] : null; if (!k) throw new Error('That station has a kind of room this game does not know.');
    return { kind: k.id, name: mask(clean(l[1], 36)) || k.name, floor: typeof l[2] === 'string' && Object.hasOwn(TILES, l[2]) ? l[2] : k.floor, ...(typeof l[3] === 'string' && /^#[0-9a-f]{6}$/i.test(l[3]) && { light: l[3] }) };
  });
  const area: number[] = [], runs = list(m.area, w * h * 2);
  for (let i = 0; i + 1 < runs.length; i += 2) { const a = int(runs[i], 0, rooms.length), n = int(runs[i + 1], 1, w * h - area.length); for (let j = 0; j < n; j++) area.push(a); }
  if (area.length !== w * h) throw new Error('That station file is damaged.');
  let tiles = 0; for (let k = 0; k < area.length; k++) if (area[k]) { tiles++; const x = k % w, y = Math.floor(k / w); if (x < 2 || y < 2 || x > w - 3 || y > h - 3) area[k] = 0; } // room for a wall and a step of space
  if (tiles > LIMIT.tiles) throw new Error('That station is too big to run.');
  const names = list(m.names, 1200).map((x) => (typeof x === 'string' ? x : '')), stack = new Map<number, number>();
  const each = (v: unknown, size: number, max: number) => { const l = list(v, max * size), out: number[][] = []; for (let i = 0; i + size <= l.length; i += size) out.push(l.slice(i, i + size)); return out; };
  const spot = (x: number, y: number) => { int(x, 0, w - 1); int(y, 0, h - 1); return y * w + x; };
  const things: Draft['things'] = [], doors: Draft['doors'] = [], windows: Draft['windows'] = [], locks: Draft['locks'] = [], seen = new Set<number>();
  for (const [p, x, y, of] of each(m.things, 4, LIMIT.things)) {
    const id = names[int(p, 0, names.length - 1)], k = spot(x, y), n = stack.get(k) ?? 0, a = int(of, 0, rooms.length); if (!placeable(id) || n >= LIMIT.perTile || (!area[k] && !a)) continue;
    stack.set(k, n + 1); things.push(area[k] ? [id, x, y] : [id, x, y, a]);
  }
  for (const [p, x, y] of each(m.doors, 3, LIMIT.doors)) { const id = names[int(p, 0, names.length - 1)], k = spot(x, y); if (isDoor(id) && !area[k] && !seen.has(k)) { seen.add(k); doors.push([id, x, y]); } }
  for (const [x, y] of each(m.windows, 2, LIMIT.windows)) { const k = spot(x, y); if (!area[k] && !seen.has(k)) { seen.add(k); windows.push([x, y]); } }
  for (const [x, y, d] of each(m.locks, 3, LIMIT.doors)) { const k = spot(x, y); if (area[k] && !seen.has(k)) { seen.add(k); locks.push([x, y, d === 2 ? 2 : 0]); } }
  const pipes: NonNullable<Draft['pipes']> = [], ran = new Set<number>(); if (m.pipes) for (const [x, y, bits, d] of each(m.pipes, 4, LIMIT.things)) { const k = spot(x, y); int(bits, 0, 248); int(d, -1, 3); if (!ran.has(k) && !(bits & 7)) { ran.add(k); pipes.push([x, y, bits, d]); } }
  return { v: 1, name, w, h, rooms, area, things, doors, windows, locks, ...(pipes.length && { pipes }) };
}

/** Rooms get the names the crew know them by: the first medbay is "medbay", a second is a spare. */
export function blueprint(d: Draft): Blueprint {
  const used = new Set<string>(), present = new Set(d.area);
  const rooms = d.rooms.map((r, i) => {
    const k = KIND[r.kind]; let id = '';
    if (present.has(i + 1)) { id = [k.id, ...(k.also ?? [])].find((x) => !used.has(x)) ?? ''; for (let n = 2; !id; n++) if (!used.has(`${k.id}~${n}`)) id = `${k.id}~${n}`; used.add(id); }
    return { id: id || `gone~${i}`, name: r.name, dept: k.dept, floor: k.open ? k.floor : r.floor, ...(k.sign && { sign: k.sign }), ...(k.jobs && { jobs: k.jobs }), ...(r.light ?? k.light ? { light: r.light ?? k.light } : {}), ...(k.rwall && { rwall: true }), ...(k.shuttle && { shuttle: true }), ...(k.maint && { maint: true }), ...(k.open && { open: true }), ...(k.tank && { tank: k.tank, kpa: k.kpa ?? 0 }) };
  });
  return { v: 1, id: 'custom', name: d.name, w: d.w, h: d.h, rooms, area: d.area, things: d.things, doors: d.doors, windows: d.windows, locks: d.locks, ...(d.pipes && { pipes: d.pipes }), hullWindows: false };
}

/** Leaves out rooms with no floor, and the empty space round the edge. */
export function trim(d: Draft): Draft {
  let x0 = d.w, y0 = d.h, x1 = -1, y1 = -1;
  d.area.forEach((a, k) => { if (a) { const x = k % d.w, y = Math.floor(k / d.w); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } });
  if (x1 < 0) return d; const M = 6, w = Math.max(24, x1 - x0 + 1 + M * 2), h = Math.max(24, y1 - y0 + 1 + M * 2);
  return moved(d, w, h, M - x0, M - y0);
}
/** The same station on a sheet of another size, shifted. */
export function moved(d: Draft, w: number, h: number, dx: number, dy: number): Draft {
  const now = new Map<number, number>(); d.area.forEach((a) => { if (a && !now.has(a)) now.set(a, 0); }); const keep = [...now.keys()].sort((a, b) => a - b); keep.forEach((a, i) => now.set(a, i + 1));
  const area = new Array<number>(w * h).fill(0), on = (x: number, y: number) => x + dx >= 0 && y + dy >= 0 && x + dx < w && y + dy < h;
  d.area.forEach((a, k) => { const x = k % d.w, y = Math.floor(k / d.w); if (a && on(x, y)) area[(y + dy) * w + x + dx] = now.get(a)!; });
  return { v: 1, name: d.name, w, h, area, rooms: keep.map((a) => d.rooms[a - 1]), things: d.things.filter((t) => on(t[1], t[2]) && (!t[3] || now.get(t[3]))).map((t) => (t[3] ? [t[0], t[1] + dx, t[2] + dy, now.get(t[3])!] : [t[0], t[1] + dx, t[2] + dy])), doors: d.doors.filter((t) => on(t[1], t[2])).map((t) => [t[0], t[1] + dx, t[2] + dy]), windows: d.windows.filter((t) => on(...t)).map((t) => [t[0] + dx, t[1] + dy]), locks: d.locks.filter((t) => on(t[0], t[1])).map((t) => [t[0] + dx, t[1] + dy, t[2]]), ...(d.pipes && { pipes: d.pipes.filter((t) => on(t[0], t[1])).map((t) => [t[0] + dx, t[1] + dy, t[2], t[3]]) }) };
}

/** A blueprint as a draft somebody can go on drawing, with the windows that were put in for them written down. */
export function draftOf(b: Blueprint): Draft {
  const { wall } = shape(b), windows: Draft['windows'] = []; wall.forEach((v, k) => { if (v >= 4 && v <= 6) windows.push([k % b.w, Math.floor(k / b.w)]); });
  return { v: 1, name: b.name, w: b.w, h: b.h, rooms: b.rooms.map((r) => ({ kind: r.id, name: r.name, floor: r.floor })), area: b.area, things: b.things, doors: b.doors, windows, locks: b.locks, ...(b.pipes && { pipes: b.pipes }) };
}

/** Builds a draft into a station to play, with everything wrong with it. Places are given on the draft's own sheet. */
export function finish(d: Draft): { map: StationMap; problems: Problem[] } {
  const t = trim(d), b = blueprint(t), { map, problems } = build(b), dx = shift(d, t), all = [...problems, ...checkMap(map).problems];
  const seen = new Set<string>(), out: Problem[] = [];
  for (const p of all) { const k = p.k == null ? undefined : (Math.floor(p.k / t.w) - dx[1]) * d.w + (p.k % t.w) - dx[0], id = `${p.text}${k ?? ''}`; if (!seen.has(id)) { seen.add(id); out.push({ ...p, k }); } }
  return { map, problems: out.sort((a, b) => Number(!!b.bad) - Number(!!a.bad)) };
}
const shift = (d: Draft, t: Draft): [number, number] => { const a = d.area.findIndex((v) => v > 0), b = t.area.findIndex((v) => v > 0); return a < 0 || d === t ? [0, 0] : [(b % t.w) - (a % d.w), Math.floor(b / t.w) - Math.floor(a / d.w)]; };
/** How many people a station keeps busy. */
export const crewFor = (m: StationMap) => { let n = 0; for (const a of m.area) if (a && !m.areas[a - 1].maint) n++; const posts = Object.entries(m.slots).reduce((s, [j, k]) => s + (j === 'Passenger' ? 0 : k), 0); return Math.max(4, Math.min(24, Math.round(n / 55), posts + 3)); };
