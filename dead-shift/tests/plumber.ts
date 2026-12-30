// A tireless plumber with a pipe dispenser: lays, builds, turns, flips, recolours and takes out at random, and counts
// laughing gas, which nobody else on the station has. Usage: node tests/plumber.ts <seed> <steps>
import { Phone, clearing, room, run } from './helpers.ts';
import { act as perform } from '../sim/actions.ts';
import { GASES, mix, pour } from '../sim/gas.ts';
import { gridOf, pipeTick } from '../sim/power.ts';
import { pipeAt } from '../sim/pipes.ts';
import { AMBER, GREEN, PLAIN } from '../sim/map.ts';

const seed = +(process.argv[2] ?? 1), steps = +(process.argv[3] ?? 2000), F = GASES.indexOf('NitrousOxide'); let s = seed * 7919 + 1; const rnd = (n: number) => ((s = (s * 48271) % 2147483647) % n), pick = <T>(l: T[]) => l[rnd(l.length)];
const r = room({ seed: 5, crew: 2, threat: 'calm', solo: true } as any), a = new Phone(r, 'a').join('Ada Quill', 'AtmosphericTechnician'), w = r.w; run(r, 5); for (const m of r.crewMinds) { (m as any).tick = () => {}; m.walk(0, 0, false); }
const [cx, cy] = clearing(r), x0 = Math.floor(cx), y0 = Math.floor(cy), b = a.me.body!; b.seat = 0; for (const h of [0, 1]) { const t = w.get(b.hands[h]); if (t) w.remove(t); }
for (const i of [...w.machines]) { const e = w.get(i)!; if (/^Gas(VentScrubber|Outlet|PassiveVent)/.test(e.p)) w.remove(e); } for (let j = -2; j <= 2; j++) for (let i = -3; i <= 3; i++) if (w.floorId(w.at(x0 + i, y0 + j))) w.setTile(w.at(x0 + i, y0 + j), { floor: 'Plating', under: 0 });
w.moveTo(a.me, cx, cy); const d = w.create('RPD', a.me.x, a.me.y); w.put(d, a.me, `hand${b.active}`); const g0 = gridOf(w); pipeTick(w, 0.5); void g0;
let loose = 0; // what is in the air of the station
const count = () => { const g = gridOf(w); let n = 0; loose = 0; for (const m of g.pipes.values()) n += m.m[F]; for (const m of g.joints.values()) n += m.m[F]; for (let i = 0; i < w.w * w.h; i++) if (w.gas.open[i]) loose += w.gas.at(i).m[F]; n += loose; for (const i of w.fittings) n += w.get(i)?.air?.m[F] ?? 0; return n; };
const KINDS = ['GasPressurePump', 'GasVolumePump', 'GasPassiveGate', 'GasValve', 'GasFilter', 'GasMixer', 'HeatExchanger', 'GasPort', 'GasPassiveVent', 'GasOutletInjector']; let put = 0, was = count(), bad = 0; const tally: Record<string, number> = {};
const set = (id: number, o: string, v = 0, q = '') => { b.ui = id; b.nextUse = 0; return perform(w, a.me, { t: 'set', id, do: o, v, s: q } as any); };
for (let n = 0; n < steps; n++) {
  const x = x0 - 2 + rnd(5), y = y0 - 1 + rnd(3), k = w.at(x, y), here = [...w.on(x, y)].map((i) => w.get(i)!).filter((e) => w.fittings.has(e.id)); let did = pick(['pipe', 'pipe', 'pipe', 'make', 'make', 'out', 'turn', 'flip', 'fill', 'run', 'run', 'toggle']);
  if (did === 'pipe') { set(d.id, 'pipe', pick([PLAIN, AMBER, GREEN])); b.nextUse = 0; perform(w, a.me, { t: 'tile', x: x + 0.5, y: y + 0.5 } as any); }
  else if (did === 'make') { set(d.id, 'make', 0, pick(KINDS)); set(d.id, 'dir', rnd(4)); if (rnd(2)) set(d.id, 'flip'); if (rnd(2)) set(d.id, 'lay', pick([0, PLAIN, AMBER, GREEN])); b.nextUse = 0; perform(w, a.me, { t: 'tile', x: x + 0.5, y: y + 0.5 } as any); }
  else if (did === 'out') { set(d.id, 'out'); b.nextUse = 0; perform(w, a.me, (here[0] ? { t: 'tap', id: here[0].id } : { t: 'tile', x: x + 0.5, y: y + 0.5 }) as any); set(d.id, 'pipe', PLAIN); }
  else if (did === 'fill') { gridOf(w); const p = pipeAt(w, gridOf(w), k, 0); if (p?.v) { pour(mix(500, { NitrousOxide: 20 }), p, Infinity); put++; was = count(); continue; } }
  else if (did === 'run') { for (const f of w.fittings) { const e = w.get(f); if (e) e.powered = true; } for (let i = 0; i < 4; i++) pipeTick(w, 0.5); }
  else if (here[0]) { if (did === 'toggle') here[0].on = !here[0].on; else set(here[0].id, did); }
  run(r, did === 'pipe' ? 8 : 22); const now = count(); b.downUntil = 0; b.life.state = 0; if (!Number.isFinite(now)) { console.log(`step ${n} ${did}: not a number`); process.exit(1); } if (Math.abs(now - was) > 0.01 + was * 1e-6) { bad++; tally[did] = (tally[did] ?? 0) + 1; if (bad <= 8) console.log(`step ${n} ${did} at ${x - x0},${y - y0} ${here.map((e) => `${e.p}/${e.dir}/${e.lay ?? 0}`)}: ${was.toFixed(2)} -> ${now.toFixed(2)}, ${loose.toFixed(1)} of it in the air`); } was = now;
}
console.log(`${steps} steps, ${put} fills, ${w.fittings.size} machines, ${gridOf(w).joints.size} joints, ${was.toFixed(1)} mol; ${bad} leaks`, tally);
