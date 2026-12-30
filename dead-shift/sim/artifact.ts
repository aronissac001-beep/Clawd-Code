// Alien artifacts. Each is a chain of nodes: do the right things to it together and one more node
// opens, with an effect of its own and research points to extract. Shape, timing and points are SS14's.
import { toolsOf } from './handy.ts';
import { clearLine } from './actions.ts';
import { MILD, blink, chill, hurl, spawnAnomaly, zap } from './anomaly.ts';
import { explode, pulse as emp } from './blast.ts';
import { PROTOS } from './content.ts';
import { drop, hurtTile } from './combat.ts';
import { G, GASES, mix, pressureOf, total } from './gas.ts';
import { IS_DEAD, begin, heal, hurtBody, setAlight } from './life.ts';
import { TICK_RATE } from './move.ts';
import { openDoor, scatter } from './systems.ts';
import type { Ent, World } from './world.ts';
import data from '../content/ours/artifact.json' with { type: 'json' };

export interface Node { /** What it takes. */ t: string; /** What it does. */ e: string; /** The nodes it hangs from. */ up: number[]; open: boolean; left: number; most: number; taken: number; depth: number }
export interface Artifact { nodes: Node[]; until: number; got: number[]; rest: number; hurt: Record<string, number>; next: number; use: number; look: number }
const KINDS = Object.entries(data.effects) as [string, { w: number; name: string; once?: boolean }][], TRIGGERS = Object.entries(data.triggers) as [string, { w: number; name: string }][];
const STEP = 6, MORE = 10, REST = 5;

export function spawnArtifact(w: World, x: number, y: number): Ent {
  const e = w.create('ComplexXenoArtifact', x, y), r = w.rng, nodes: Node[] = []; let left = 10 + r.int(7);
  while (left > 0) { // separate segments, each a small tree
    const size = Math.min(left, 5 + r.int(4)), from = nodes.length; let layer: number[] = [], depth = 0;
    while (nodes.length - from < size) { const n = Math.min(size - (nodes.length - from), depth ? 1 + r.int(3) : 1), row: number[] = []; for (let i = 0; i < n; i++) { const most = 5 - r.int(3), up = depth ? [r.pick(layer)] : [], kind = r.weighted(KINDS, (q) => q[1].w); const life = kind[1].once ? 1 : most; row.push(nodes.push({ t: r.weighted(TRIGGERS.filter(([t]) => !nodes.slice(from).some((q) => q.t === t)), (q) => q[1].w)[0], e: kind[0], up, open: false, left: life, most: life, taken: 0, depth }) - 1); } layer = row; depth++; }
    left -= size;
  }
  e.art = { nodes, until: 0, got: [], rest: 0, hurt: {}, next: w.seconds + 80 + r.range(0, 40), use: 0, look: r.int(6) }; w.artifacts.add(e.id); return e;
}
/** Everything a node hangs from, all the way back. */
const above = (a: Artifact, i: number): number[] => { const out = new Set<number>(), q = [...a.nodes[i].up]; while (q.length) { const k = q.pop()!; if (!out.has(k)) { out.add(k); q.push(...a.nodes[k].up); } } return [...out]; };
const active = (a: Artifact, i: number) => a.nodes[i].open && !a.nodes.some((n) => n.open && n.up.includes(i));
const ready = (a: Artifact, i: number) => a.nodes[i].up.every((k) => a.nodes[k].open);
export const valueOf = (a: Artifact, i: number) => { const n = a.nodes[i]; if (!n.open) return 0; const d = (n.left / n.most) ** 2; return Math.max(0, Math.floor(1.25 ** (above(a, i).length ** 1.5) * 4000 * (active(a, i) ? 1 - d : 1 + d)) - n.taken); };
/** Somebody or something did this to it. Nodes that wanted it start, or add to, an attempt at opening. */
export function poke(w: World, e: Ent, what: string) {
  const a = e.art!; if (w.seconds < a.rest) return; const hits = a.nodes.map((n, i) => (n.t === what && ready(a, i) ? i : -1)).filter((i) => i >= 0 && !a.got.includes(i)); if (!hits.length) return;
  if (!a.until) { a.until = w.seconds + STEP; say(w, e, 'It begins to hum.'); w.sound('scanner', e.x, e.y, 0.7, 9); e.on = true; w.touch(e); } else say(w, e, 'The hum gets deeper.');
  a.got.push(...hits); a.until += MORE * hits.length;
}
const say = (w: World, e: Ent, text: string) => { for (const id of w.bodies) { const q = w.get(id)!; if (Math.hypot(q.x - e.x, q.y - e.y) < 7) w.tell(id, text); } };
function settle(w: World, e: Ent) {
  const a = e.art!, want = a.nodes.map((n, i) => i).filter((i) => !a.nodes[i].open && ready(a, i) && a.got.includes(i)).filter((i) => { const all = new Set([i, ...above(a, i)]); return a.got.length === all.size && a.got.every((k) => all.has(k)); });
  a.until = 0; a.got = []; a.rest = w.seconds + REST; e.on = false; w.touch(e); if (!want.length) { say(w, e, 'The hum dies away. Nothing has changed.'); return; }
  const i = w.rng.pick(want); a.nodes[i].open = true; say(w, e, 'Something inside it unlocks.'); w.sound('ding', e.x, e.y, 0.8, 10); w.log(0, `an artifact unlocked ${a.nodes[i].e}`); act(w, e, i);
}
function act(w: World, e: Ent, i: number) { const n = e.art!.nodes[i]; if (n.left <= 0) return; n.left -= 1; effect(w, e, n.e); }
/** Bare hands set off whatever is awake in it. */
export function useArtifact(w: World, a: Ent, t: Ent, held?: Ent): boolean {
  const q = t.art!; if (held) {
    const tool = toolsOf(held); for (const [k, v] of [['Anchoring', 'wrench'], ['Prying', 'pry'], ['Screwing', 'screw'], ['Pulsing', 'pulse']]) if (tool.includes(k)) return begin(w, a, 'Working on the artifact', 1.5, () => poke(w, t, v), t.id, k === 'Anchoring' ? 'ratchet' : k === 'Prying' ? 'crowbar' : 'screwdriver');
    const eat = held.p === 'SpaceCash' || /^SpaceCash/.test(held.p) ? 'money' : held.def.tags?.includes('Meat') ? 'meat' : /^Food(Bread|Donut|Cake|Pizza|Dough)|Bun/.test(held.p) ? 'carbs' : held.def.food && /^Food(?!Snack|Box)/.test(held.p) && PROTOS[held.p]?.tags?.some((x) => /Fruit|Vegetable/.test(x)) ? 'produce' : held.def.points ? 'knowledge' : '';
    if (eat) { w.tell(a.id, `It takes the ${held.def.name}. You did not see how.`); if ((held.count ?? 1) > 1) held.count!--; else w.remove(held); a.body!.invVer++; a.body!.lookVer++; poke(w, t, eat); return true; }
    if (/^RubberStamp/.test(held.p)) { w.sound('page', t.x, t.y, 0.5); poke(w, t, 'stamp'); return true; }
    if (held.soln && (held.def.tags?.includes('ChemDispensable') || /^Drink/.test(held.p))) { const n = Object.entries(held.soln) as [string, number][]; if (!n.length) return false; for (const [r, u] of n) if (u >= 5) poke(w, t, { Water: 'water', Blood: 'blood', Plasma: 'plasma' }[r] ?? ''); held.soln = {}; a.body!.invVer++; a.body!.lookVer++; w.touch(held); w.sound('splash', t.x, t.y, 0.7); return true; }
    if (held.def.probe === 'node') { a.body!.ui = t.id; a.body!.scan = t.id; w.sound('scanner', t.x, t.y, 0.6, 6); return true; } return false;
  }
  if (w.seconds < q.use) { w.tell(a.id, 'It does nothing. Not yet.'); return false; } q.use = w.seconds + 5; const on = q.nodes.map((n, i) => i).filter((i) => active(q, i) && q.nodes[i].left > 0); w.log(a.id, 'touched an artifact');
  if (!on.length) { w.tell(a.id, 'It is cold, and does nothing.'); return true; } w.sound('blade_on', t.x, t.y, 0.7, 10); for (const i of on) act(w, t, i); return true;
}
/** Damage counts towards the nodes that want it. */
export function bruise(w: World, e: Ent, d: Record<string, number>, by?: Ent, laser = false) {
  const h = e.art!.hurt, add = (k: string, n: number) => { h[k] = (h[k] ?? 0) + n; if (h[k] >= 20) { h[k] = 0; poke(w, e, k); } }; void by; if (laser) poke(w, e, 'laser');
  add('brute', (d.Blunt ?? 0) + (d.Slash ?? 0) + (d.Piercing ?? 0)); if (d.Heat) add('heat', d.Heat); if (d.Cold) add('cold', d.Cold); if (d.Radiation) add('radiation', d.Radiation); if (d.Shock) poke(w, e, 'shock');
}
/** The artifact standing on the analyser nearest this console. */
export function onPad(w: World, con: Ent): Ent | undefined { let best: Ent | undefined, bd = 12; for (const id of w.machines) { const p = w.get(id); if (!p || p.p !== 'MachineArtifactAnalyzer' || p.powered === false) continue; const d = Math.hypot(p.x - con.x, p.y - con.y); if (d >= bd) continue; const q = [...w.artifacts].map((i) => w.get(i)!).find((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1.2); if (q) { best = q; bd = d; } } return best; }
const sheet = (e: Ent, full: boolean) => { const a = e.art!; return { busy: a.until > 0, nodes: a.nodes.map((n, i) => ({ i, up: n.up, depth: n.depth, open: n.open, act: active(a, i), left: n.left, most: n.most, need: n.open || ready(a, i) ? data.triggers[n.t as keyof typeof data.triggers].name : '', does: n.open ? data.effects[n.e as keyof typeof data.effects].name : '', pts: full ? valueOf(a, i) : 0 })) }; };
export function artifactPanel(w: World, e: Ent, a?: Ent): object | null {
  if (e.art) return a?.body!.scan === e.id ? { kind: 'artifact', console: false, has: true, ...sheet(e, false) } : { kind: 'text', text: 'It is very old and slightly warm.' };
  if (e.p !== 'ComputerAnalysisConsole') return null; const q = onPad(w, e); return { kind: 'artifact', console: true, power: e.powered !== false, has: !!q, ...(q ? sheet(q, true) : { nodes: [] }), total: q ? q.art!.nodes.reduce((s, _, i) => s + valueOf(q.art!, i), 0) : 0 };
}
export function artifactRun(w: World, a: Ent, t: Ent, what: string): boolean | null {
  if (t.p !== 'ComputerAnalysisConsole') return null; if (t.powered === false || what !== 'extract') return false; if (!w.opens(a, t, [['Research']])) { w.sound('deny', t.x, t.y, 0.4); w.tell(a.id, 'Access denied.', 'warn'); return false; } const q = onPad(w, t); if (!q) return false; let n = 0; q.art!.nodes.forEach((k, i) => { const v = valueOf(q.art!, i); k.taken += v; n += v; }); if (!n) { w.tell(a.id, 'Nothing new to extract.'); return false; }
  w.sci.pts += n; w.sound('ding', t.x, t.y, 0.7, 8); w.log(a.id, `extracted ${n} research points from an artifact`); w.round?.count('extracted', a.id, n); w.tell(a.id, `${n} points extracted.`); return true;
}
export function artifactTick(w: World) {
  if (w.tick % TICK_RATE !== 9) return; for (const id of [...w.artifacts]) {
    const e = w.get(id), a = e?.art; if (!e || !a) { w.artifacts.delete(id); continue; } if (a.until && w.seconds >= a.until) settle(w, e); const k = w.at(Math.floor(e.x), Math.floor(e.y));
    if (w.seconds >= a.next) { a.next = w.seconds + 80 + w.rng.range(0, 40); poke(w, e, 'timer'); }
    if (w.gas.open[k]) { const air = w.gas.at(k), p = pressureOf(air), t = air.t, has = (g: string, n: number) => w.gas.moles[k * G + GASES.indexOf(g as never)] >= n; if (total(air.m) > 1) { if (t > 373) poke(w, e, 'heat'); if (t < 255) poke(w, e, 'cold'); } if (p < 50) poke(w, e, 'low'); if (p > 385) poke(w, e, 'high'); if (!has('Oxygen', 10)) poke(w, e, 'noair'); for (const [g, q] of [['CarbonDioxide', 'co2'], ['Plasma', 'plasma'], ['NitrousOxide', 'n2o'], ['WaterVapor', 'water']]) if (has(g, 5)) poke(w, e, q); }
    for (const n of a.nodes) if (n.open && n.e === 'radioactive') for (const id of w.near(e.x, e.y, 4)) if (id.body) hurtBody(w, id, { Radiation: 1 / (1 + Math.hypot(id.x - e.x, id.y - e.y)) });
  }
}
/** Deaths nearby are something it can notice. */
export const mourned = (w: World, x: number, y: number) => { for (const id of w.artifacts) { const e = w.get(id); if (e && Math.hypot(e.x - x, e.y - y) < 15) poke(w, e, 'death'); } };

function effect(w: World, e: Ent, kind: string) {
  const r = w.rng, near = (d: number) => [...w.near(e.x, e.y, d)].filter((q) => q !== e && !q.holder), people = (d: number) => near(d).filter((q) => q.body && q.body.life.state !== IS_DEAD && clearLine(w, e.x, e.y, q.x, q.y)), k = w.at(Math.floor(e.x), Math.floor(e.y)), put = (p: string, n: number) => { if (PROTOS[p]) { const [x, y] = scatter(w, e.x, e.y, 1); drop(w, p, n, x, y); } }, gas = (g: string, n: number, t = 293) => { if (w.gas.open[k]) w.gas.add(k, mix(2500, { [g]: n }, t), Infinity); };
  w.happenings.push({ k: 'boom', x: e.x, y: e.y, r: -2 });
  switch (kind) {
    case 'lamp': e.lit = true; w.touch(e); break;
    case 'dread': case 'comfort': for (const q of people(8)) w.tell(q.id, r.pick(kind === 'dread' ? data.dread : data.comfort)); break;
    case 'junk': for (let i = 0; i < 3; i++) put(r.pick(data.junk), 1); break;
    case 'flicker': for (const q of near(12)) if (q.def.light && w.machines.has(q.id) && r.chance(0.6)) { q.dead = w.ticks(r.range(1, 4)); q.powered = false; w.touch(q); } break;
    case 'throw': hurl(w, e, 6, 7); break;
    case 'cold': for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (w.inside(Math.floor(e.x) + x, Math.floor(e.y) + y)) chill(w, k + y * w.w + x, 180); break;
    case 'hot': for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const s = k + y * w.w + x; if (w.gas.open[s]) w.gas.temp[s] = Math.max(w.gas.temp[s], 420); } break;
    case 'radioactive': w.touch(e); break;
    case 'charge': for (const q of near(6)) for (const b of [q, ...(q.items ?? []).map((i) => w.get(i))]) if (b?.def.battery && b.charge != null) { b.charge = b.def.battery.max; w.touch(b); } break;
    case 'knock': for (const id of w.doors) { const d = w.get(id)!; if (Math.hypot(d.x - e.x, d.y - e.y) < 6 && !d.bolt && !d.welded) openDoor(w, d); } w.sound('lock_off', e.x, e.y, 0.8, 9); break;
    case 'silver': put('IngotSilver1', 1 + r.int(4)); break; case 'gold': put('IngotGold1', 1 + r.int(4)); break; case 'plasmasheet': put('SheetPlasma1', 1 + r.int(4)); break; case 'uranium': put('SheetUranium1', 1 + r.int(3)); break;
    case 'steel': put('SheetSteel1', 10 + r.int(21)); break; case 'glass': put('SheetGlass1', 10 + r.int(21)); break; case 'plastic': put('SheetPlastic1', 10 + r.int(21)); break;
    case 'cash': put('SpaceCash', 50 + r.int(450)); break;
    case 'shatter': for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) { const tx = Math.floor(e.x) + x, ty = Math.floor(e.y) + y; if (w.inside(tx, ty) && w.wallAt(tx, ty) === 2 && r.chance(0.5)) hurtTile(w, w.at(tx, ty), { Structural: 60 }); } break;
    case 'anomaly': { const [x, y] = scatter(w, e.x, e.y, 1.2); spawnAnomaly(w, Math.floor(x) + 0.5, Math.floor(y) + 0.5); break; }
    case 'ignite': for (const q of people(4)) setAlight(w, q, 2); break;
    case 'teleport': for (const q of people(4)) blink(w, q, 12); break;
    case 'emp': emp(w, e.x, e.y, 5, 50000, 10, 0); break;
    case 'heal': for (const q of people(6)) heal(w, q, { Blunt: -30, Slash: -30, Piercing: -30, Heat: -30, Cold: -30, Poison: -30, Asphyxiation: -30 }); break;
    case 'boom': explode(w, e.x, e.y, { type: 'Default', total: 100, slope: 3, max: 8, vacuum: false }); break;
    case 'shock': for (const q of people(4)) zap(w, q, 15, 2); break;
    case 'plasmagas': gas('Plasma', 100); break; case 'tritium': gas('Tritium', 60); break; case 'ammonia': gas('Ammonia', 80); break; case 'n2o': gas('NitrousOxide', 100); break; case 'co2': gas('CarbonDioxide', 120); break; case 'frezon': gas('Frezon', 40, 100); break;
    case 'wander': blink(w, e, 3); break;
  }
}

/** What the science wing has to work with on the first day: one anomaly in the lab and one artifact on the pad. */
export function stockScience(w: World) {
  const pads = [...w.machines].map((i) => w.get(i)!).filter((e) => e?.p === 'MachineArtifactAnalyzer'); if (pads[0]) spawnArtifact(w, pads[0].x, pads[0].y);
  const ape = [...w.machines].map((i) => w.get(i)!).filter((e) => e?.p === 'MachineAPE'); if (ape[0]) { const o = ape[1] ?? ape[0], x = Math.floor((ape[0].x + o.x) / 2), y = Math.floor((ape[0].y + o.y) / 2); for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) if (w.floorAt(x + dx, y + dy) && !w.blocked(x + dx, y + dy)) { spawnAnomaly(w, x + dx + 0.5, y + dy + 0.5, w.rng.pick(MILD)); break; } }
}
