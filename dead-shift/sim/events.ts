// Things that happen to the station. Each one only pushes on systems that already exist
// (breakers, air, vending machines, radio), and the consequences follow from there.
import { DOOR } from './world.ts';
import type { Ent, World } from './world.ts';
import type { Round } from './round.ts';
import type { Rng } from './rng.ts';
import { explode } from './blast.ts';
import { spill } from './food.ts';
import { T20, mix, pour } from './gas.ts';
import { openDoor, scatter } from './systems.ts';
import { IS_DEAD } from './life.ts';
import rules from '../content/ours/round.json' with { type: 'json' };
import data from '../content/ours/events.json' with { type: 'json' };

type Def = (typeof data.list)[number] & { title?: string; start?: string; end?: string };
interface Running { def: Def; until: number; at?: number; gas?: string; rate?: number; left?: Ent[]; off?: Ent[]; n?: number; dir?: number; who?: Map<number, number> }
export interface Events { next: number; running: Running[]; last: Map<string, number>; scale: number; happened: string[] }
const L = rules.large;
export const newEvents = (r: Rng, scale: number): Events => ({ next: (L.eventFirst + r.range(0, L.eventFirstMore)) * scale, running: [], last: new Map(), scale, happened: [] });
export const EVENT_IDS = data.list.map((e) => e.id);
export const VISIONS = data.visions;

export function eventTick(w: World, r: Round) {
  const ev = r.events, now = w.seconds;
  if (now >= ev.next) {
    ev.next = now + r.rng.range(L.eventMin, L.eventMax) * ev.scale; const crew = [...w.bodies].filter((id) => w.get(id)!.body!.life.state !== IS_DEAD).length;
    // Events stop once the shuttle is at the door: that is trouble enough.
    const may = (data.list as Def[]).filter((e) => crew >= e.crew && now >= e.from * 60 * ev.scale && !ev.running.some((q) => q.def.id === e.id) && now - (ev.last.get(e.id) ?? -Infinity) >= e.again * 60); if (may.length && r.ship !== 'docked' && r.ship !== 'flight') startEvent(w, r, r.rng.weighted(may, (e) => e.weight).id);
  }
  for (const q of [...ev.running]) { if (now >= q.until) { stop(w, r, q); ev.running = ev.running.filter((o) => o !== q); } else run(w, r, q); }
}
export function startEvent(w: World, r: Round, id: string): boolean {
  const def = (data.list as Def[]).find((e) => e.id === id); if (!def) return false; const g = r.rng, q: Running = { def, until: w.seconds + def.sec }; r.events.last.set(id, w.seconds); r.events.happened.push(id);
  const vents = [...w.machines].map((i) => w.get(i)!).filter((e) => /^GasVentPump/.test(e.p)), scrub = [...w.machines].map((i) => w.get(i)!).filter((e) => /^GasVentScrubber/.test(e.p)), apcs = [...w.machines].map((i) => w.get(i)!).filter((e) => /^APC/.test(e.p) && !e.broken);
  switch (id) {
    case 'breaker': for (const a of g.shuffle(apcs).slice(0, 3 + g.int(3))) { a.on = a.on === false; w.touch(a); w.sound(a.on ? 'power_on' : 'power_off', a.x, a.y, 0.8, 12); } break;
    case 'grid': q.left = g.shuffle(apcs.filter((a) => a.on !== false)); q.off = []; q.n = Math.max(1, Math.floor(q.left.length / 30)); break;
    case 'leak': { const v = scrub.length ? g.pick(scrub) : vents.length ? g.pick(vents) : null; if (!v) break; q.at = w.at(Math.floor(v.x), Math.floor(v.y)); q.gas = g.pick(['Ammonia', 'Plasma', 'Tritium', 'Frezon', 'WaterVapor'].filter((x) => mix(1, { [x]: 1 }, T20).m.some((n) => n > 0))); q.rate = 80 + g.int(120); q.until = w.seconds + (1000 + g.int(3000)) / q.rate; break; }
    case 'flare': { const all = ['Command', 'Engineering', 'Medical', 'Science', 'Security', 'Service', 'Supply']; w.jammed = new Set(['Common', ...g.shuffle(all).slice(0, 2)]); break; }
    case 'clog': for (const v of vents) if (g.chance(0.33)) { const what = g.pick(['Water', 'Blood', 'Milk', 'Cola', 'JuiceTomato', 'SpaceCleaner', 'Coffee', 'Ethanol', 'Water'].filter((x) => x !== 'x')); w.sound('hiss', v.x, v.y, 1, 12); for (let i = 0; i < 4; i++) spill(w, ...scatter(w, v.x, v.y, 1.6), { [what]: 25 }); } break;
    case 'vendor': { const list = g.shuffle([...w.ents.values()].filter((e) => e.stock && e.powered !== false && !e.broken)); for (const e of list.slice(0, Math.max(1, Math.floor(list.length * g.range(0.25, 0.65))))) for (let i = 2 + g.int(4); i > 0; i--) { const have = Object.keys(e.stock!).filter((k) => e.stock![k] > 0); if (!have.length) break; const p = g.pick(have); e.stock![p]--; const t = w.create(p, e.x, e.y + 0.6), a = g.range(0.3, Math.PI - 0.3); t.fly = { vx: Math.cos(a) * 9, vy: Math.sin(a) * 9, left: 4 + g.int(9) }; w.moving.add(t.id); w.sound('throw', e.x, e.y, 0.7); w.touch(e); } break; }
    case 'clerical': { const names = g.shuffle([...w.bodies].map((i) => w.get(i)!.body!.name)); for (const n of names.slice(0, Math.max(1, Math.round(names.length * g.range(0.0025, 0.1))))) { r.lost.add(n); r.records.delete(n); } break; }
    case 'visions': q.who = new Map([...w.bodies].map((i) => [i, w.seconds + g.range(0.1, 60)])); break;
    case 'dust': q.n = 6 + g.int(9); q.dir = -1; break;
    case 'meteors': q.n = 6 + g.int(8); q.dir = g.int(4); break;
  }
  if (def.start) w.announce(def.title!, def.start.replace('{source}', g.pick(data.source)), id === 'meteors' || id === 'leak' ? 'bad' : 'warn', id, ''); if (def.start) r.moment(def.title === 'Power desk' ? 'Head Office meddled with the power.' : NOTE[id] ?? def.start, id === 'meteors'); if (def.sec > 1 || q.at != null) r.events.running.push(q); return true;
}
const NOTE: Record<string, string> = { leak: 'Gas leaked into the station.', flare: 'A solar flare cut the radio.', clog: 'The vents spat out something wet.', vendor: 'The vending machines opened fire.', clerical: 'Head Office lost some of the staff records.', dust: 'Debris peppered the hull.', meteors: 'Meteors hit the station.' };

function run(w: World, r: Round, q: Running) {
  const g = r.rng;
  switch (q.def.id) {
    case 'grid': for (let i = 0; i < q.n! && q.left!.length; i++) { const a = q.left!.pop()!; if (a.on !== false && w.get(a.id)) { a.on = false; q.off!.push(a); w.touch(a); w.sound('power_off', a.x, a.y, 0.6, 10); } } break;
    case 'leak': if (w.gas.open[q.at!]) { const m = mix(2500, { [q.gas!]: q.rate! }, T20); w.gas.add(q.at!, m, Infinity); } break;
    case 'flare': for (const id of w.doors) if (g.chance(0.001)) { const d = w.get(id)!; if (!d.def.door!.firelock && d.powered !== false && !d.bolt && !d.welded && d.door!.state === DOOR.closed) openDoor(w, d); } for (const id of w.machines) { const e = w.get(id)!; if (/light/i.test(e.p) && !e.broken && g.chance(0.0003)) { e.broken = true; e.on = false; w.sound('glass_break', e.x, e.y, 0.7, 10); } } break;
    case 'visions': for (const [id, at] of q.who!) if (w.seconds >= at && w.get(id)) { q.who!.set(id, w.seconds + g.range(20, 90)); w.tell(id, g.pick(data.visions)); w.happenings.push({ k: 'vision', to: id }); } break;
    case 'dust': case 'meteors': if (q.n! > 0 && g.chance(0.45)) { q.n!--; meteor(w, r, q.dir! < 0 ? g.int(4) : q.dir!, q.def.id === 'dust' ? 25 : g.weighted([50, 100, 150], (n) => (n === 50 ? 8 : n === 100 ? 4 : 1))); } break;
  }
}
function stop(w: World, r: Round, q: Running) {
  if (q.def.id === 'grid') for (const a of q.off!) if (w.get(a.id)) { a.on = true; w.touch(a); }
  if (q.def.id === 'flare') w.jammed.clear();
  if (q.def.id === 'leak' && r.rng.chance(0.05)) { w.gas.ignite(q.at!, 700, 50, false); w.sound('sparks', q.at! % w.w, Math.floor(q.at! / w.w), 1, 12); }
  if (q.def.end) w.announce(q.def.title!, q.def.end, 'info', `${q.def.id}End`, '');
}
/** Comes in from one side and goes off against the first thing it meets. */
function meteor(w: World, r: Round, dir: number, total: number) {
  const g = r.rng, m = w.map, rows = m.dock ? m.dock.rows : w.h, vert = dir < 2; let x = vert ? 2 + g.int(w.w - 4) : dir === 2 ? w.w - 2 : 1, y = vert ? (dir === 0 ? rows - 2 : 1) : 2 + g.int(rows - 4); const dx = dir === 2 ? -1 : dir === 3 ? 1 : 0, dy = dir === 0 ? -1 : dir === 1 ? 1 : 0;
  while (w.inside(x, y) && y < rows && !w.wallAt(x, y) && !w.floorAt(x, y)) { x += dx; y += dy; if (x < 1 || y < 1 || x >= w.w - 1 || y >= rows - 1) return; }
  explode(w, x + 0.5, y + 0.5, { type: 'Default', total, slope: 2, max: 100, vacuum: true });
}
void pour;
