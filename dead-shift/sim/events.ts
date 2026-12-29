// Things that happen to the station. Each one only pushes on systems that already exist
// (breakers, air, vending machines, radio), and the consequences follow from there.
import { brew, infect } from './virus.ts';
import { SAY, enlighten, pests } from './beasts.ts';
import { ionStorm } from './silicon.ts';
import { DOOR } from './world.ts';
import type { Ent, World } from './world.ts';
import type { Round } from './round.ts';
import type { Rng } from './rng.ts';
import { anywhere, spawnAnomaly } from './anomaly.ts';
import { spawnArtifact } from './artifact.ts';
import { explode } from './blast.ts';
import { hurtThing, hurtTile } from './combat.ts';
import { PROTOS, isSolid } from './content.ts';
import { spill } from './food.ts';
import { rodAt } from './morph.ts';
import { vine } from './plants.ts';
import { T20, mix } from './gas.ts';
import { openDoor, scatter } from './systems.ts';
import { IS_DEAD, hurtBody, wounds } from './life.ts';
import rules from '../content/ours/round.json' with { type: 'json' };
import data from '../content/ours/events.json' with { type: 'json' };

type Def = { id: string; weight: number; from: number; crew: number; sec: number; again: number; title?: string; start?: string; end?: string; odds?: number; waves?: number[]; each?: number[]; sizes?: Record<string, number> };
const ALL: Def[] = [...data.list, ...(data.rocks as unknown as Def[])];
interface Running { def: Def; until: number; at?: number; gas?: string; rate?: number; left?: Ent[]; off?: Ent[]; n?: number; next?: number; dir?: number; who?: Map<number, number> }
export interface Events { next: number; rocks: number; running: Running[]; last: Map<string, number>; scale: number; happened: string[] }
const L = rules.large;
export const newEvents = (r: Rng, scale: number): Events => ({ next: (L.eventFirst + r.range(0, L.eventFirstMore)) * scale, rocks: (L.rockFirst + r.range(0, L.eventFirstMore)) * scale, running: [], last: new Map(), scale, happened: [] });
export const EVENT_IDS = ALL.map((e) => e.id);
/** The minute before which it never happens, whoever asks for it. */
export const earliest = (id: string) => ALL.find((e) => e.id === id)?.from ?? 0;
export const VISIONS = data.visions;

export function eventTick(w: World, r: Round) {
  const ev = r.events, now = w.seconds;
  if (now >= ev.next) {
    ev.next = now + r.rng.range(L.eventMin, L.eventMax) * ev.scale; const crew = w.crew().filter((e) => e.body!.life.state !== IS_DEAD).length;
    // Events stop once the shuttle is at the door: that is trouble enough.
    pickOne(w, r, data.list, crew);
  }
  // Rocks keep a slower clock of their own, as in the original.
  if (now >= ev.rocks) { ev.rocks = now + r.rng.range(L.rockMin, L.rockMax) * ev.scale; pickOne(w, r, ALL.filter((e) => e.sizes && (e.odds == null || r.rng.chance(e.odds))), w.crew().length); }
  for (const q of [...ev.running]) { if (now >= q.until) { stop(w, r, q); ev.running = ev.running.filter((o) => o !== q); } else run(w, r, q); }
}
function pickOne(w: World, r: Round, list: Def[], crew: number) {
  const ev = r.events, now = w.seconds, may = list.filter((e) => crew >= e.crew && now >= e.from * 60 * ev.scale && !(e.id === 'leak' && r.ship !== 'idle' && !r.canRecall) && !ev.running.some((q) => q.def.id === e.id) && now - (ev.last.get(e.id) ?? -Infinity) >= e.again * 60);
  if (may.length && r.ship !== 'docked' && r.ship !== 'flight') startEvent(w, r, r.rng.weighted(may, (e) => e.weight).id);
}
export function startEvent(w: World, r: Round, id: string): boolean {
  const def = ALL.find((e) => e.id === id); if (!def) return false; const g = r.rng, q: Running = { def, until: w.seconds + def.sec }; r.events.last.set(id, w.seconds); r.events.happened.push(id);
  const vents = [...w.machines].map((i) => w.get(i)!).filter((e) => /^GasVentPump/.test(e.p)), scrub = [...w.machines].map((i) => w.get(i)!).filter((e) => /^GasVentScrubber/.test(e.p)), apcs = [...w.machines].map((i) => w.get(i)!).filter((e) => /^APC/.test(e.p) && !e.broken);
  switch (id) {
    case 'mice': case 'roaches': case 'snails': if (!pests(w, id, g)) return false; break;
    case 'sentience': { if (!enlighten(w, g)) return false; w.announce('Hazard desk', SAY.sentience.replace('{why}', g.pick(SAY.why)), 'info', id); r.moment('Some of the animals started having opinions.'); return true; }
    case 'critters': case 'slimes': case 'snakes': case 'spiders': case 'clowns': { if (!vents.length) return false; const v = g.pick(vents); q.at = v.id; q.until = w.seconds + 5 + g.int(16); q.next = 0; const a = w.areaAt(v.x, v.y); w.announce(def.title!, def.start!.replace('{where}', a?.name ?? 'the station'), 'bad', 'horde', a?.id ?? ''); r.moment(NOTE[id], id !== 'critters'); r.events.running.push(q); return true; }
    case 'kudzu': { const at = anywhere(w); if (!at) return false; vine(w, 'Kudzu', Math.floor(at[0]), Math.floor(at[1])); break; }
    case 'breaker': for (const a of g.shuffle(apcs).slice(0, 3 + g.int(3))) { a.on = a.on === false; w.touch(a); w.sound(a.on ? 'power_on' : 'power_off', a.x, a.y, 0.8, 12); } break;
    case 'grid': q.left = g.shuffle(apcs.filter((a) => a.on !== false)); q.off = []; q.n = Math.max(1, Math.floor(q.left.length / 30)); break;
    case 'leak': { const v = scrub.length ? g.pick(scrub) : vents.length ? g.pick(vents) : null; if (!v) break; q.at = w.at(Math.floor(v.x), Math.floor(v.y)); q.gas = g.pick(['Ammonia', 'Plasma', 'Tritium', 'Frezon', 'WaterVapor'].filter((x) => mix(1, { [x]: 1 }, T20).m.some((n) => n > 0))); q.rate = 80 + g.int(120); q.until = w.seconds + (1000 + g.int(3000)) / q.rate; break; }
    case 'flare': { const all = ['Command', 'Engineering', 'Medical', 'Science', 'Security', 'Service', 'Supply']; w.jammed = new Set(['Common', ...g.shuffle(all).slice(0, 2)]); break; }
    case 'clog': for (const v of vents) if (g.chance(0.33)) { const what = g.pick(['Water', 'Blood', 'Milk', 'Cola', 'JuiceTomato', 'SpaceCleaner', 'Coffee', 'Ethanol', 'Water'].filter((x) => x !== 'x')); w.sound('hiss', v.x, v.y, 1, 12); for (let i = 0; i < 4; i++) spill(w, ...scatter(w, v.x, v.y, 1.6), { [what]: 25 }); } break;
    case 'vendor': { const list = g.shuffle([...w.ents.values()].filter((e) => e.stock && e.powered !== false && !e.broken)); for (const e of list.slice(0, Math.max(1, Math.floor(list.length * g.range(0.25, 0.65))))) for (let i = 2 + g.int(4); i > 0; i--) { const have = Object.keys(e.stock!).filter((k) => e.stock![k] > 0); if (!have.length) break; const p = g.pick(have); e.stock![p]--; const t = w.create(p, ...w.clear(e.x, e.y + 0.6, e.x, e.y)), a = g.range(0.3, Math.PI - 0.3); t.fly = { vx: Math.cos(a) * 9, vy: Math.sin(a) * 9, left: 4 + g.int(9) }; w.moving.add(t.id); w.sound('throw', e.x, e.y, 0.7); w.touch(e); } break; }
    case 'clerical': { const names = g.shuffle(w.crew().map((e) => e.body!.name)); for (const n of names.slice(0, Math.max(1, Math.round(names.length * g.range(0.0025, 0.1))))) { r.lost.add(n); r.records.delete(n); } break; }
    case 'locker': { const l = [...w.ents.values()].filter((e) => e.locker && !e.holder && !e.locker.warp && !e.def.locker!.tray && !/Crate/.test(e.p)); if (l.length < 2) return false; const e = g.pick(l); e.locker!.warp = true; r.moment('A locker forgot where it was.'); break; }
    case 'bureau': { const s = (r.slots = { ...(r.slots ?? w.map.slots) }), jobs = Object.keys(s).filter((j) => s[j] > 0 && !/^(StationAi|ResearchAssistant|MedicalIntern|SecurityCadet|TechnicalAssistant)$/.test(j)); if (jobs.length < 2) return false; if (g.chance(0.25)) { const one = g.pick(jobs); for (const j of jobs) s[j] = j === one ? 99 : 0; } else for (const j of g.shuffle(jobs).slice(0, Math.ceil(jobs.length * g.range(0.2, 0.3)))) s[j] = Math.max(0, s[j] + g.pick([-2, -1, 1, 2, 4, 6])); s.Passenger = Math.max(1, s.Passenger ?? 1); break; }
    case 'greytide': { const names = g.shuffle(Object.keys(data.groups)).slice(0, 1 + g.int(3)), tags = new Set(names.flatMap((n) => (data.groups as Record<string, string[]>)[n])), hit = (e: Ent) => { const l = (e.reader ?? e.def.reader ?? []).flat(); return l.some((t) => tags.has(t)) && !l.includes('External'); };
      for (const e of w.ents.values()) { if (e.locker && !e.holder && e.locker.locked && hit(e)) { e.locker.locked = false; w.touch(e); } else if (e.door && !e.def.door!.firelock && e.powered !== false && !e.bolt && !e.welded && !/External/.test(e.p) && hit(e)) { if (e.door.state === DOOR.closed) openDoor(w, e); e.bolt = 'open'; e.jam = true; w.touch(e); } } r.moment(`A virus threw open the doors of ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]}.`, true); break; }
    case 'sickness': { const l = w.crew().filter((e) => !e.body!.chassis && e.body!.life.state === 0), s = brew(w); if (!l.length) return false; for (const e of g.shuffle(l).slice(0, 1 + g.int(2))) infect(w, e, s); r.moment(`${w.strains[s].name} came aboard.`); break; }
    case 'ion': if (!ionStorm(w, g)) r.moment('An ion storm passed by and did nothing.'); else r.moment('An ion storm rewrote the laws of the machines.'); break;
    case 'visions': q.who = new Map([...w.bodies].map((i) => [i, w.seconds + g.range(0.1, 60)])); break;
    case 'anomaly': case 'relic': { const at = anywhere(w); if (!at) return false; if (id === 'anomaly') spawnAnomaly(w, ...at); else spawnArtifact(w, ...at); w.announce(def.title!, def.start!.replace('{where}', w.areaAt(...at)?.name ?? 'the station'), 'warn', id, w.areaAt(...at)?.id ?? ''); r.moment(id === 'anomaly' ? 'An anomaly appeared.' : 'An alien artifact arrived.'); return true; }
    case 'rod': { const at = anywhere(w); if (!at) return false; rodAt(w, ...at, g.range(0, Math.PI * 2), g.range(10, 35)); r.moment('Something went straight through the station and did not stop.', true); return true; }
    case 'specks': case 'dust': case 'meteors': case 'meteors2': case 'meteors3': q.n = def.waves![0] + g.int(def.waves![1] - def.waves![0] + 1); q.next = w.seconds + 5; q.dir = /^meteors/.test(id) ? g.int(4) : -1; break;
  }
  if (def.start) w.announce(def.title!, def.start.replace('{source}', g.pick(data.source)), /^meteors/.test(id) || id === 'leak' ? 'bad' : 'warn', id, ''); if (def.start) r.moment(def.title === 'Power desk' ? 'Head Office meddled with the power.' : NOTE[id.replace(/\d$/, '')] ?? def.start, /^meteors/.test(id)); if (def.sec > 1 || q.at != null) r.events.running.push(q); return true;
}
const NOTE: Record<string, string> = { leak: 'Gas leaked into the station.', flare: 'A solar flare cut the radio.', clog: 'The vents spat out something wet.', kudzu: 'Kudzu took root aboard.', vendor: 'The vending machines opened fire.', clerical: 'Head Office lost some of the staff records.', dust: 'Debris peppered the hull.', meteors: 'Meteors hit the station.', critters: 'Something came out of the vents. It was mostly snails.', slimes: 'Slimes came out of the vents.', snakes: 'Snakes came out of the vents.', spiders: 'Spiders came out of the vents.', clowns: 'Spiders came out of the vents, honking.' };

function run(w: World, r: Round, q: Running) {
  const g = r.rng;
  switch (q.def.id) {
    case 'critters': case 'slimes': case 'snakes': case 'spiders': case 'clowns': { const v = w.get(q.at!); if (v && w.seconds >= q.next!) { q.next = w.seconds + 2.5; w.sound('metal_hit', v.x, v.y, 0.6, 14); } break; }
    case 'grid': for (let i = 0; i < q.n! && q.left!.length; i++) { const a = q.left!.pop()!; if (a.on !== false && w.get(a.id)) { a.on = false; q.off!.push(a); w.touch(a); w.sound('power_off', a.x, a.y, 0.6, 10); } } break;
    case 'leak': if (w.gas.open[q.at!]) { const m = mix(2500, { [q.gas!]: q.rate! }, T20); w.gas.add(q.at!, m, Infinity); } break;
    case 'flare': for (const id of w.doors) if (g.chance(0.001)) { const d = w.get(id)!; if (!d.def.door!.firelock && d.powered !== false && !d.bolt && !d.welded && d.door!.state === DOOR.closed) openDoor(w, d); } for (const id of w.machines) { const e = w.get(id)!; if (/light/i.test(e.p) && !e.broken && g.chance(0.0003)) { e.broken = true; e.on = false; w.sound('glass_break', e.x, e.y, 0.7, 10); } } break;
    case 'visions': for (const [id, at] of q.who!) if (w.seconds >= at && w.get(id)) { q.who!.set(id, w.seconds + g.range(20, 90)); w.tell(id, g.pick(data.visions)); w.happenings.push({ k: 'vision', to: id }); } break;
    case 'specks': case 'dust': case 'meteors': case 'meteors2': case 'meteors3': {
      if (w.seconds < q.next!) break; if (q.n!-- <= 0) { q.until = w.seconds; break; } q.next = w.seconds + g.range(10, 60); const d = q.def;
      for (let i = d.each![0] + g.int(d.each![1] - d.each![0] + 1); i > 0; i--) meteor(w, r, q.dir! < 0 ? g.int(4) : q.dir!, Number(g.weighted(Object.entries(d.sizes!), (s) => s[1])[0])); break;
    }
  }
}
function stop(w: World, r: Round, q: Running) {
  if (q.def.id === 'grid') for (const a of q.off!) if (w.get(a.id)) { a.on = true; w.touch(a); }
  if (q.def.id === 'flare') w.jammed.clear();
  if (/^(critters|slimes|snakes|spiders|clowns)$/.test(q.def.id)) { const v = w.get(q.at!); if (v) pests(w, q.def.id, r.rng, v); }
  if (q.def.id === 'leak' && r.rng.chance(0.05)) { w.gas.ignite(q.at!, 700, 50, false); w.sound('sparks', q.at! % w.w, Math.floor(q.at! / w.w), 1, 12); }
  if (q.def.end) w.announce(q.def.title!, q.def.end, 'info', `${q.def.id}End`, '');
}
/** What a rock of each size can plough through before it goes off. */
const TOUGH: Record<number, number> = { 25: 50, 50: 150, 100: 450, 150: 900 };
/** Comes in from one side, spends itself on whatever is in the way, and goes off where it stops. */
function meteor(w: World, r: Round, dir: number, total: number) {
  const g = r.rng, m = w.map, rows = m.dock ? m.dock.rows : w.h, vert = dir < 2; let x = vert ? 2 + g.int(w.w - 4) : dir === 2 ? w.w - 2 : 1, y = vert ? (dir === 0 ? rows - 2 : 1) : 2 + g.int(rows - 4), left = TOUGH[total] ?? 50; const dx = dir === 2 ? -1 : dir === 3 ? 1 : 0, dy = dir === 0 ? -1 : dir === 1 ? 1 : 0;
  for (;;) {
    const nx = x + dx, ny = y + dy; if (nx < 1 || ny < 1 || nx >= w.w - 1 || ny >= rows - 1) return; const k = w.at(nx, ny);
    for (const id of [...w.on(nx, ny)]) { const e = w.get(id); if (!e || left <= 0) continue; if (e.body && e.body.life.state !== IS_DEAD) { const n = Math.min(left, 200 - wounds(e)); if (n > 0) { hurtBody(w, e, { Blunt: n }); left -= n; } } else if (!e.def.item && e.def.hp && isSolid(e.def)) { const n = Math.min(left, e.def.hp.n - (e.hurt ?? 0)); if (n > 0) { hurtThing(w, e, { Blunt: n }); left -= n; } } }
    for (let i = 0; i < 4 && left > 0 && w.wall[k]; i++) { const id = w.wallId(k)!, n = Math.min(left, (PROTOS[id]?.hp?.n ?? 100) - (w.tileHurt.get(k) ?? 0)); if (n <= 0) break; hurtTile(w, k, { Structural: n }); left -= n; if (w.wallId(k) === id) break; }
    if (left <= 0 || (w.wall[k] && w.wallId(k) !== 'Grille')) break; x = nx; y = ny;
  }
  explode(w, x + 0.5, y + 0.5, { type: 'Default', total, slope: 2, max: 100, vacuum: true, layers: 1, tiles: 2 });
}
