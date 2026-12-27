// How the crew work the departments' machines: the chemist's bench, and what medics do with what it makes.
// They press the same buttons as anyone, and read the same screens.
import { KITCHEN } from '../content.ts';
import { duty } from './jobs.ts';
import type { Offer } from './jobs.ts';
import { lately } from './freight.ts';
import type { Mind } from './mind.ts';
import { fetch, find, free, has, hold, part, pick, lying, reach, stow, stowAll, goTo, place } from './tasks.ts';
import type { Fact } from './memory.ts';
import type { Item } from './types.ts';
import type { Task } from './tasks.ts';

// ---- chemistry -------------------------------------------------------------------------
/** What medbay runs on, and how many pills of each the chemist likes to see in the fridge. */
const WANTED: [string, number][] = [['Bicaridine', 6], ['Dermaline', 6], ['Dylovene', 6], ['Tricordrazine', 4], ['Kelotane', 4], ['Hyronalin', 3]];
const MAKES = new Map(KITCHEN.reactions.filter((r) => !r.min && !r.mix && !r.boom && !r.cloud).flatMap((r) => Object.keys(r.to).map((k) => [k, r] as const)));
/** Which taps to press, in order, for this much of something. Null when the dispenser cannot do it. */
export function steps(id: string, n: number, taps: Set<string>, depth = 0): [string, number][] | null {
  if (taps.has(id)) return [[id, n]]; const r = MAKES.get(id); if (!r || depth > 4) return null; const f = n / r.to[id], out: [string, number][] = [];
  for (const k of Object.keys(r.from).sort((a, b) => Number(taps.has(a)) - Number(taps.has(b)))) { const s = steps(k, r.from[k] * f, taps, depth + 1); if (!s) return null; out.push(...s); } return out;
}
const PUSH = [30, 15, 10, 5, 1], nameOf = (id: string) => KITCHEN.reagents[id].name;
export function chemist(m: Mind, add: Offer) {
  const stock = m.mem.has('machine', '', 'pills', 0), low = WANTED.map(([id, n]) => ({ id, n, have: m.mem.has('stock', '', id, 0)?.v ?? 0 })).filter((q) => q.have < q.n).sort((a, b) => a.have / a.n - b.have / b.n), asked = m.mem.of('want', 10).find((f) => f.what === 'medicine');
  if (has(m, /^Pill$/) && m.can('store')) add({ id: 'store', name: 'Put the medicine in the fridge', score: 64, why: 'nobody is cured by pills in my pocket', cites: [duty(m)], run: (m) => part(m, 'Stock the fridge', shelve(m)), cool: 10 });
  if (low.length) add({ id: `brew:${low[0].id}`, name: `Make ${nameOf(low[0].id)}`, score: 58 + (asked ? 12 : 0) + (low[0].have ? 0 : 4), why: low[0].have ? `only ${low[0].have} left in the fridge` : 'medbay has none', cites: [duty(m), stock, asked], run: (m) => part(m, `Make ${nameOf(low[0].id)}`, brew(m, low[0].id)), cool: 25 });
  const plants = m.mem.of('want', 25).find((f) => f.what === 'mutagen'); if (plants) add({ id: 'mutagen', name: 'Make mutagen for hydroponics', score: 63 - Math.min(6, low.length), why: `${plants.who.split(' ')[0]} asked for it`, cites: [plants, duty(m)], run: (m) => part(m, 'Make mutagen', mutagen(m, plants)), cool: 120 });
  if (!stock || m.now - stock.t > 240) add({ id: 'count', name: 'Count the medicine', score: 46, why: 'the fridge empties by itself', cites: [duty(m), stock], run: (m) => part(m, 'Count the medicine', count(m)), cool: 200 });
}
/** Mixes a beaker at the dispenser. */
function* mixUp(m: Mind, id: string, most = 60): Task<Item | null> {
  const cup = yield* fetch(m, /^(LargeBeaker|Beaker)$/, 'an empty beaker', { ok: (i) => i.v === 0 }); if (!cup) return null; const d = yield* reach(m, /^ChemDispenser/); if (!d || !(yield* hold(m, cup.id))) return null;
  m.body.act({ t: 'tap', id: d }); yield 6; const p = m.body.panel(); if (p?.kind !== 'taps' || !p.power) return null; const plan = steps(id, Math.min(most, /Large/.test(cup.p) ? 60 : 30), new Set<string>(p.taps.filter((q: [string, string, string, number]) => q[3] >= 10).map((q: [string]) => q[0]))); if (!plan) return null;
  for (const [k, n] of plan) { let left = Math.round(n); while (left > 0) { const q = PUSH.find((v) => v <= left)!; if (!m.body.act({ t: 'set', id: d, do: k, v: q })) break; left -= q; yield m.r.int(5) + 7; } } m.body.act({ t: 'close' }); return cup;
}
function* mutagen(m: Mind, f: Fact): Task {
  const cup = yield* mixUp(m, 'UnstableMutagen', 30); if (!cup) return false; yield* stow(m); const near = m.way.enters('hydro') ? 'hydro' : 'bar'; if (!(yield* goTo(m, near)) || !(yield* hold(m, cup.id))) return false; yield* place(m, [near]);
  m.mem.drop(f); m.tell(['chem.mutagen'], { where: m.where(near) }, { ch: m.radio('Common') }); m.done.push({ act: 'mutagen', t: m.now }); m.pride += 4; return true;
}
function* brew(m: Mind, id: string): Task {
  const cup = yield* fetch(m, /^(LargeBeaker|Beaker)$/, 'an empty beaker', { ok: (i) => i.v === 0 }); if (!cup) return false; const d = yield* reach(m, /^ChemDispenser/); if (!d) return false; if (!(yield* hold(m, cup.id))) return false;
  m.body.act({ t: 'tap', id: d }); yield 6; const p = m.body.panel(); if (p?.kind !== 'taps' || !p.power) return false; const taps = new Set<string>(p.taps.filter((q: [string, string, string, number]) => q[3] >= 30).map((q: [string]) => q[0])), size = /Large/.test(cup.p) ? 60 : 30, plan = steps(id, size, taps); if (!plan) { m.rest(`brew:${id}`, 400); return false; }
  // Unsure hands now and then lose count of the taps.
  const slip = m.trait('competence') < 35 && m.dice(0.18) ? m.r.int(plan.length) : -1;
  for (let i = 0; i < plan.length; i++) { let left = Math.round(plan[i][1]) + (i === slip ? 10 : 0); while (left > 0) { const n = PUSH.find((q) => q <= left)!; if (!m.body.act({ t: 'set', id: d, do: plan[i][0], v: n })) { left = 0; break; } left -= n; yield m.r.int(5) + 7; } }
  m.body.act({ t: 'close' }); const c = yield* reach(m, /^ChemMaster/); if (!c) return false; yield* hold(m, cup.id); if (!m.body.act({ t: 'tap', id: c })) return false; yield 8; const q = m.body.panel(); if (q?.kind !== 'chemmaster' || !q.power) return false;
  const got = (q.in as [string, string, string, number][]).find((r) => r[0] === id); if (!got) { m.body.act({ t: 'set', id: c, do: 'eject' }); yield 4; m.body.act({ t: 'verb', id: cup.id, v: 'tip' }); yield 4; return false; }
  m.body.act({ t: 'set', id: c, do: 'dump' }); m.body.act({ t: 'set', id: c, do: `take:${id}` }); yield 8; const dose = m.trait('competence') < 22 && m.dice(0.3) ? 20 : 10; m.body.act({ t: 'set', id: c, do: 'eject' }); yield 4; yield* stow(m); if (m.body.panel()?.kind !== 'chemmaster') { m.body.act({ t: 'tap', id: c }); yield 5; }
  if (!m.body.act({ t: 'set', id: c, do: 'pills', v: dose })) return false; yield 10; m.body.act({ t: 'close' }); yield* stowAll(m);
  for (let i = 0; i < 6; i++) { m.look(); const t = lying(m, /^Pill$/, (t) => Math.hypot(t.x - m.f.x, t.y - m.f.y) < 3)[0]; if (!t || !(yield* pick(m, t))) break; yield* stow(m); }
  m.done.push({ act: 'brew', t: m.now }); m.pride = Math.min(100, m.pride + 5); return yield* shelve(m);
}
function* shelve(m: Mind): Task {
  const f = yield* fridge(m); if (!f) return false; let n = 0; for (let i = 0; i < 12; i++) { const it = yield* hold(m, /^Pill$/); if (!it) break; if (!m.body.act({ t: 'tap', id: f })) break; n++; yield 5; }
  yield* read(m, f); if (n && m.quiet(60)) m.tell(['pills'], { n: String(n) }, { ch: m.dept }); return n > 0;
}
function* count(m: Mind): Task { const f = yield* fridge(m); return !!f && (yield* read(m, f)); }
function* fridge(m: Mind): Task<number> { const at = m.plan.find(/^SmartFridge/).find((q) => /^(med|chem)/.test(m.placeOf(q.x, q.y))); return at ? yield* reach(m, /^SmartFridge/, at) : 0; }
/** Opens the fridge and remembers what is in it, and what is not. */
function* read(m: Mind, f: number): Task { yield* free(m); m.body.act({ t: 'tap', id: f }); yield 6; const p = m.body.panel(); if (p?.kind !== 'fridge') return false; for (const [id] of WANTED) m.mem.note('stock', { what: id, src: 'saw', v: (p.stock as [string, number][]).filter(([k]) => k.startsWith(`Pill|${nameOf(id)}`)).reduce((n, q) => n + q[1], 0) }); m.mem.note('machine', { what: 'pills', src: 'saw' }); return true; }

// ---- medicine -------------------------------------------------------------------------------
const CURES: [string, string[]][] = [['Bicaridine', ['Blunt', 'Slash', 'Piercing']], ['Dermaline', ['Heat', 'Shock', 'Cold', 'Caustic']], ['Kelotane', ['Heat', 'Shock', 'Cold']], ['Dylovene', ['Poison']], ['Hyronalin', ['Radiation']], ['Tricordrazine', ['Blunt', 'Slash', 'Piercing', 'Heat', 'Poison']]];
const pillOf = (id: string) => (i: { name?: string }) => !!i.name && i.name.includes(nameOf(id));
/** Medics carry a couple of each when the chemist has been busy. */
export function pillGoal(m: Mind, add: Offer) { if (m.can('pills') && [...m.own.values()].filter((i) => i.p === 'Pill').length < 2) add({ id: 'pills', name: 'See what chemistry has made', score: 47, why: 'pills reach what bandages cannot', cites: [duty(m)], run: (m) => part(m, 'Take some medicine', takePills(m)), cool: 260 }); }
function* takePills(m: Mind): Task { const f = yield* fridge(m); if (!f || !(yield* read(m, f))) return false; let n = 0; const p = m.body.panel(); if (p?.kind !== 'fridge') return false; for (const [k, c] of (p.stock as [string, number][]).filter(([k]) => /^Pill\|/.test(k)).slice(0, 4)) for (let i = 0; i < Math.min(2, c); i++) { yield* free(m); if (!m.body.act({ t: 'set', id: f, do: k })) break; n++; yield 4; yield* stow(m); } m.body.act({ t: 'close' }); return true; }
/** Gives somebody the right pill for what ails them, once. A careful medic checks what they have already had. */
export function* pillFor(m: Mind, who: string, dmg: Record<string, number>, id: number): Task {
  // Nothing in a first aid kit touches radiation, so that pill is worth the walk to the fridge.
  if ((dmg.Radiation ?? 0) > 14 && !has(m, /^Pill$/, pillOf('Hyronalin')) && !lately(m, 'gave', who, 'Hyronalin', 30) && m.can('radpill')) {
    m.rest('radpill', 60); const f = yield* fridge(m); if (f && (yield* read(m, f))) { const p = m.body.panel(), k = p?.kind === 'fridge' && (p.stock as [string, number][]).find(([k]) => k.startsWith(`Pill|${nameOf('Hyronalin')}`)); if (k) for (let i = 0; i < Math.min(2, k[1]); i++) { yield* free(m); if (!m.body.act({ t: 'set', id: f, do: k[0] })) break; yield 4; yield* stow(m); } m.body.act({ t: 'close' }); }
  }
  let best = '', worst = 11; for (const [k, ts] of CURES) { const n = ts.reduce((s, t) => s + (dmg[t] ?? 0), 0); if (n > worst && has(m, /^Pill$/, pillOf(k))) { worst = n; best = k; } } if (!best || lately(m, 'gave', who, best, m.trait('competence') < 25 ? 6 : 30)) return false;
  if (!(yield* hold(m, /^Pill$/, pillOf(best))) || !(yield* find(m, who, 1.25))) return false; if (!m.body.act({ t: 'verb', id, v: 'feed' })) return false; yield 65; m.mem.note('gave', { who, what: best, src: 'felt' }); return true;
}
