// Science and salvage: reading anomalies, coaxing artifacts, spending the points, and digging up what
// the fabricators eat. Everything is done on the same screens a player reads.
import { blocked, canMake, costOf, RECIPES, TECHS } from '../recipes.ts';
import { duty, taken } from './jobs.ts';
import type { Offer } from './jobs.ts';
import { lately } from './freight.ts';
import type { Mind } from './mind.ts';
import { breathe, busy, dist, fetch, free, go, has, hold, lying, part, pause, pick, place, reach, stow, stowAll, suitUp } from './tasks.ts';
import type { Task } from './tasks.ts';
import type { Known } from './memory.ts';

const ANOMALY = /^Anomaly(?!Core|Scanner|Locator)/, RELIC = /^ComplexXenoArtifact$/;
const note = (m: Mind, what: string, s = '', v = 0) => m.mem.note('machine', { what, s, v, src: 'saw' });
const known = (m: Mind, what: string) => m.mem.has('machine', '', what, 0), age = (m: Mind, what: string) => { const f = known(m, what); return f ? m.now - f.t : 9999; };

export function scientist(m: Mind, add: Offer) {
  const boss = m.body.job === 'ResearchDirector', pts = known(m, 'points'), news = m.mem.of('event', 15).find((f) => f.what === 'anomaly' && !!f.area);
  if (age(m, 'points') > (boss ? 110 : 200)) add({ id: 'research', name: 'Spend the research points', score: boss ? 57 : 48, why: 'points are no use in the server', cites: [duty(m), pts], run: (m) => part(m, 'Spend the points', research(m)), cool: 90 });
  // Every one they know of, the lab's and any that turned up where people live. Those come first: nothing out there is watching them.
  // Not while it has already hurt them: it goes on hurting whoever stands there.
  if (m.f.hp < 2) for (const an of m.mem.all(ANOMALY).slice(0, 4)) {
    const read = known(m, `anomaly:${an.id}`), loose = !m.plan.find(/^MachineAPE/).some((f) => Math.hypot(f.x - an.x, f.y - an.y) < 11), fresh = !!read && m.now - read.t < (loose ? 150 : 90), tame = loose ? read?.s !== 'decaying' : read?.s === 'growing' || (read?.v ?? 0) > 70, keep = !loose && read?.s === 'decaying' && read.v < 70;
    if (!read || m.now - read.t > 100) add({ id: `scan:${an.id}`, name: 'Read the anomaly', score: 60 + (read?.s === 'growing' ? 14 : 0) + (loose ? 16 : 0) - m.f.hp * 14 - (taken(m, 'anomaly', m.placeOf(an.x, an.y)) ? 14 : 0), why: loose ? 'it is loose where people live' : read?.s === 'growing' ? 'it was growing the last time' : 'nobody knows what it is doing', cites: [duty(m), read], run: (m) => part(m, 'Read the anomaly', scan(m, an, loose)), cool: 45 });
    if (read && fresh && (tame || keep) && m.can(`steer:${an.id}`)) add({ id: `steer:${an.id}`, name: keep ? 'Keep the anomaly going' : loose ? 'Put an end to the anomaly' : 'Calm the anomaly', score: 74 + (read.v > 70 ? 14 : 0) + (loose ? 10 : 0), why: keep ? 'it is fading, and so are our points' : loose ? 'it has no business out here' : `it is at ${read.v}% and rising`, cites: [read], run: (m) => part(m, 'Work the emitter', steer(m, an, keep ? 1 : 2)), cool: 20 });
  }
  if (news && !m.mem.all(ANOMALY).some((q) => m.placeOf(q.x, q.y) === news.area) && m.can('hunt')) add({ id: 'hunt', name: `Look for the anomaly in ${m.where(news.area)}`, score: 76 - (taken(m, 'anomaly', news.area) ? 22 : 0), why: 'it will not study itself', cites: [news], run: (m) => part(m, 'Look for the anomaly', (function* (): Task { m.mem.note('claim', { who: m.body.name, what: 'anomaly', area: news.area, src: 'felt' }); const [x, y] = m.plan.middle(news.area); yield* go(m, x, y, 2); m.look(); if (m.area === news.area) m.mem.drop(news); return m.mem.all(ANOMALY).length > 0; })()), cool: 60 });
  if (m.mem.all(RELIC).length || age(m, 'relic') > 400) add({ id: 'relic', name: 'Work on the artifact', score: 47 + m.trait('curiosity') / 14, why: 'it hums if you do the right thing to it', cites: [duty(m)], run: (m) => part(m, 'Work on the artifact', relic(m)), cool: 40 });
  if (age(m, 'printed') > 260) add({ id: 'print', name: 'Print something useful', score: 44, why: 'the fabricator is bored', cites: [duty(m)], run: (m) => part(m, 'Print something', print(m)), cool: 200 });
}
function* research(m: Mind): Task {
  yield* free(m); const id = yield* reach(m, /^ComputerResearchAndDevelopment/); if (!id) return false; m.body.act({ t: 'tap', id }); yield 16; const p = m.body.panel(); if (p?.kind !== 'research' || !p.power) return false;
  const sci = { pts: p.pts as number, done: [...(p.done as string[])] }; let n = 0;
  for (let i = 0; i < 3; i++) { const l = [...TECHS.values()].filter((t) => !blocked(sci, t)).sort((a, b) => a.tier - b.tier || a.cost - b.cost); if (!l.length) break; const t = m.r.pick(l.slice(0, 4)); if (!m.body.act({ t: 'set', id, do: `learn:${t.id}`, v: 1 })) break; sci.pts -= t.cost; sci.done.push(t.id); n++; yield 24; }
  note(m, 'points', sci.done.join(','), sci.pts); m.body.act({ t: 'close' }); if (n) { m.done.push({ act: 'research', t: m.now }); m.pride = Math.min(100, m.pride + 4); } return true;
}
/** Holds a scanner up to it, notes what it says, and hands the scan to an idle vessel. */
function* scan(m: Mind, an: Known, loose = false): Task {
  m.mem.note('claim', { who: m.body.name, what: 'anomaly', area: m.placeOf(an.x, an.y), src: 'felt' });
  const tool = yield* fetch(m, /^AnomalyScanner/, 'an anomaly scanner'); if (!tool) return false; let q = m.mem.things.get(an.id) ?? an; if (!(yield* go(m, q.x, q.y, 1.3))) return false; m.look(); q = m.mem.things.get(an.id) ?? q; if (dist(m, q.x, q.y) > 1.6) { m.mem.lose(an.id); return false; }
  if (!(yield* hold(m, tool.id))) return false; if (!m.body.act({ t: 'tap', id: an.id })) return false; yield* busy(m); yield 4; const p = m.body.panel(); if (p?.kind !== 'anomaly') return false;
  // What the scanner will not say has to be guessed from what it does.
  const mood = p.mood || (p.pts > 45 ? 'growing' : 'stable'); note(m, `anomaly:${an.id}`, mood, p.sev < 0 ? Math.min(90, p.pts) : p.sev); note(m, `parts:${an.id}`, (p.parts as string[]).join(',')); m.body.act({ t: 'close' });
  if (p.boom) { m.tell(['sci.boom'], { where: m.where(m.area) }, { ch: 'Common', quick: true }); return true; } if (mood === 'growing' && m.quiet(90)) m.tell(['sci.growing'], {}, { ch: m.dept });
  if (!p.linked && !loose) for (const f of m.plan.find(/^MachineAnomalyVessel/).slice(0, 3)) { const id = yield* reach(m, /^MachineAnomalyVessel/, f); if (!id || !(yield* hold(m, tool.id))) break; if (m.body.act({ t: 'tap', id })) { m.tell(['sci.vessel'], {}, { ch: m.dept }); m.done.push({ act: 'vessel', t: m.now }); break; } yield 6; }
  yield* stowAll(m); return true;
}
/** Points the emitter at it with the particle that does what is wanted, and stops before it does too much. */
function* steer(m: Mind, an: Known, which: number): Task {
  const parts = known(m, `parts:${an.id}`)?.s?.split(',') ?? []; if (parts.length < 4) return false; const slip = m.trait('competence') < 28 && m.dice(0.15), part = parts[slip ? 0 : which], q = m.mem.things.get(an.id) ?? an;
  const near = m.plan.find(/^MachineAPE/).filter((f) => Math.hypot(f.x - q.x, f.y - q.y) < 11)[0]; if (!near) { // out of the emitter's reach: the handheld one, if there is one
    const gun = yield* fetch(m, /^WeaponPistolCHIMP/, 'the handcannon'); if (!gun) { m.rest(`steer:${an.id}`, 120); return false; } if (!(yield* go(m, q.x, q.y, 4)) || !(yield* hold(m, gun.id))) return false;
    for (let i = 0; i < 4; i++) { if (m.body.examine(gun.id).includes(`Set to ${part}`)) break; m.body.act({ t: 'use' }); yield 10; } for (let i = 0; i < 5; i++) { m.look(); const c = m.mem.things.get(an.id) ?? q; m.body.act({ t: 'hit', id: an.id, x: c.x, y: c.y }); yield 16; } if (/battery is flat/.test(m.toast ?? '')) { m.missed.set(gun.id, m.now); m.f = m.body.feel(); m.body.act({ t: 'move', id: gun.id, to: { k: 'floor', x: m.f.x, y: m.f.y } }); yield 4; } yield* stowAll(m); m.done.push({ act: 'steer', t: m.now }); const f = known(m, `anomaly:${an.id}`); if (f) m.mem.drop(f); return true; }
  yield* free(m); const id = yield* reach(m, /^MachineAPE/, near); if (!id) return false; m.body.act({ t: 'tap', id }); yield 10; const p = m.body.panel(); if (p?.kind !== 'ape' || !p.power) return false; if (p.on) { m.body.act({ t: 'set', id, do: 'fire', v: 1 }); yield 6; }
  if (!p.target) { m.rest(`steer:${an.id}`, 120); m.body.act({ t: 'close' }); return false; } m.body.act({ t: 'set', id, do: part, v: 1 }); yield 8; m.body.act({ t: 'set', id, do: 'fire', v: 1 }); yield* pause(m, which === 2 ? 2 : 6); m.body.act({ t: 'set', id, do: 'fire', v: 1 }); yield 5; m.body.act({ t: 'close' });
  const f = known(m, `anomaly:${an.id}`); if (f) m.mem.drop(f); m.done.push({ act: 'steer', t: m.now }); return true;
}

/** What a scientist can do to an artifact with what is lying about. The words are the console's. */
const WAYS: Record<string, { get?: RegExp; name?: string; do: 'tap' | 'look' | 'hit' | 'wait' }> = { 'Close inspection': { do: 'look' }, 'Tightening with a wrench': { get: /^Wrench/, name: 'a wrench', do: 'tap' }, Prying: { get: /^Crowbar/, name: 'a crowbar', do: 'tap' }, 'A screwdriver': { get: /^Screwdriver/, name: 'a screwdriver', do: 'tap' }, 'A multitool': { get: /^Multitool/, name: 'a multitool', do: 'tap' }, 'Physical damage': { get: /^(Crowbar|Wrench|Pen)/, name: 'something heavy', do: 'hit' }, Money: { get: /^SpaceCash/, name: 'some money', do: 'tap' }, 'Bread or pastry': { get: /^Food(Bread|Donut|Cake)/, name: 'something baked', do: 'tap' }, 'High temperature': { get: /^Welder/, name: 'a welder', do: 'hit' }, Water: { get: /^DrinkWater(Bottle|Cup)/, name: 'some water', do: 'tap' }, Meat: { get: /^FoodMeat(?!.*Cooked)/, name: 'some meat', do: 'tap' }, 'Fruit or vegetables': { get: /^Food(Banana|Apple|Tomato|Carrot|Orange|Lemon|Lime)$/, name: 'some fruit', do: 'tap' }, 'A stamp': { get: /^RubberStamp/, name: 'a stamp', do: 'tap' }, 'Nothing. It does it by itself': { do: 'wait' } };
const NASTY = /Explodes|on fire|anomaly|Leaks|electronics|Breaks/;
function* relic(m: Mind): Task {
  yield* free(m); let id = yield* reach(m, /^ComputerAnalysisConsole/); if (!id) return false; m.body.act({ t: 'tap', id }); yield 14; let p = m.body.panel(); if (p?.kind !== 'artifact' || !p.power) return false; note(m, 'relic', p.has ? 'here' : 'none'); if (!p.has) { m.rest('relic', 400); return false; }
  if (p.total > 0) { m.body.act({ t: 'set', id, do: 'extract', v: 1 }); yield 8; } type N = { i: number; up: number[]; open: boolean; act: boolean; left: number; need: string; does: string }; const nodes = p.nodes as N[]; m.body.act({ t: 'close' });
  const chain = (n: N): N[] => [n, ...n.up.flatMap((k) => chain(nodes[k]))], can = nodes.filter((n) => !n.open && n.need && chain(n).every((q) => WAYS[q.need] && !lately(m, 'tried', '', q.need, 500))).sort((a, b) => chain(a).length - chain(b).length)[0], r = m.mem.all(RELIC).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y))[0]; if (!r) return false;
  if (!can) { // Nothing they know how to do. Use what is awake, if it looks harmless; that is worth points too.
    const awake = nodes.filter((n) => n.act && n.left > 0); if (!awake.length || awake.some((n) => NASTY.test(n.does)) && m.trait('bravery') < 65) { m.rest('relic', 240); return true; } if (!(yield* go(m, r.x, r.y, 1.3)) || !(yield* free(m))) return false; m.body.act({ t: 'tap', id: r.id }); yield 30; return true; }
  // Gather everything first: once it hums there are only seconds.
  const all = [...new Set(chain(can).map((n) => n.need))]; for (const n of all) { const way = WAYS[n]; if (way.get && !(yield* fetch(m, way.get, way.name!))) { m.mem.note('tried', { what: n, src: 'felt' }); return false; } yield* stow(m); }
  if (!(yield* go(m, r.x, r.y, 1.25))) return false; for (const n of all) { const way = WAYS[n]; if (way.get && !(yield* hold(m, way.get))) return false; if (way.do === 'look') m.body.examine(r.id); else if (way.do === 'tap') { m.body.act({ t: 'tap', id: r.id }); yield* busy(m); } else if (way.do === 'hit' && (/^High/.test(n) ? m.body.act({ t: 'use' }) || true : true)) for (let i = 0; i < 9; i++) { m.body.act({ t: 'hit', id: r.id, x: r.x, y: r.y }); yield 22; } else yield* pause(m, 20); yield 6; }
  yield* pause(m, 14 + all.length * 8); yield* stowAll(m); m.done.push({ act: 'relic', t: m.now }); id = yield* reach(m, /^ComputerAnalysisConsole/); if (!id) return true; m.body.act({ t: 'tap', id }); yield 10; p = m.body.panel(); if (p?.kind === 'artifact' && p.total > 0) { m.body.act({ t: 'set', id, do: 'extract', v: 1 }); m.tell(['sci.relic'], {}, { ch: m.dept }); } else for (const n of all) m.mem.note('tried', { what: n, src: 'felt' }); m.body.act({ t: 'close' }); return true;
}
/** Things worth having lying about, in the order a department would want them. */
const USEFUL = /Chimp|CHIMP|PowerCell(High|Medium)|JawsOfLife|PowerDrill|MiningDrill$|BluespaceBeaker|LargeBeaker|HandheldCrew|HealthAnalyzer|Multitool|AnomalyScanner|WelderIndustrial|AdvMop|Holo|Scalpel|Retractor|Hemostat|Jug/;
function* print(m: Mind): Task {
  yield* free(m); const id = yield* reach(m, /^Protolathe/); if (!id) return false; m.body.act({ t: 'tap', id }); yield 10; let p = m.body.panel(); if (p?.kind !== 'lathe' || !p.power) return false; note(m, 'printed'); let mats = Object.fromEntries(p.mats as [string, number][]);
  const low = ['Steel', 'Glass', 'Plastic'].filter((k) => (mats[k] ?? 0) < 600); if (low.length) { const re = new RegExp(`^(${low.map((k) => (k === 'Steel' ? 'SheetSteel' : k === 'Glass' ? 'SheetGlass' : 'SheetPlastic')).join('|')})`); m.body.act({ t: 'close' }); const s = yield* fetch(m, re, 'material'); if (!s || !(yield* reach(m, /^Protolathe/)) || !(yield* hold(m, s.id))) return false; m.body.act({ t: 'tap', id }); yield 10; yield* stowAll(m); yield* free(m); m.body.act({ t: 'tap', id }); yield 8; p = m.body.panel(); if (p?.kind !== 'lathe') return false; mats = Object.fromEntries(p.mats as [string, number][]); }
  const can = canMake('Protolathe', p.done as string[]).filter((r) => Object.entries(costOf('Protolathe', r)).every(([k, n]) => (mats[k] ?? 0) >= n)), good = can.filter((r) => USEFUL.test(r)); if (!can.length) return false; const what = m.r.pick(good.length ? good : can), ok = m.body.act({ t: 'set', id, do: `make:${what}`, v: 1 }); m.body.act({ t: 'close' }); if (!ok) return false; yield* pause(m, RECIPES[what].s + 2);
  m.look(); const got = lying(m, new RegExp(`^${RECIPES[what].p}$`), (t) => dist(m, t.x, t.y) < 3)[0]; if (got && (yield* pick(m, got)) && !(yield* place(m, ['sciHall', 'rnd']))) yield* stow(m); m.done.push({ act: 'print', t: m.now }); return true;
}

// ---- salvage -----------------------------------------------------------------------------------------
export function salvager(m: Mind, add: Offer) {
  const s = known(m, 'magnet'), ore = has(m, /^Ore(?!Bag|Processor)/) || (known(m, 'ore')?.v ?? 0) > 3;
  if (!s || m.now > s.v) add({ id: 'magnet', name: 'Pull something in with the magnet', score: 60, why: 'rocks do not come by themselves', cites: [duty(m), s], run: (m) => part(m, 'Work the magnet', magnet(m)), cool: 40 });
  if (s?.s === 'on' && s.v - m.now > 110) add({ id: 'mine', name: 'Go out and mine', score: 62 + m.trait('bravery') / 12, why: `it holds for another ${Math.round((s.v - m.now) / 60)} minutes`, cites: [duty(m), s], run: (m) => part(m, 'Mine the rock', mine(m, s.v)), cool: 25 });
  if (ore && m.can('smelt')) add({ id: 'smelt', name: 'Smelt the ore', score: 59, why: 'ore is heavy and sheets are useful', cites: [duty(m)], run: (m) => part(m, 'Smelt the ore', smelt(m)), cool: 20 });
}
function* magnet(m: Mind): Task {
  yield* free(m); const id = yield* reach(m, /^SalvageMagnet/); if (!id) return false; m.body.act({ t: 'tap', id }); yield 12; const p = m.body.panel(); if (p?.kind !== 'magnet' || !p.power || !p.room) { m.rest('magnet', 500); return false; }
  if (p.on) note(m, 'magnet', 'on', m.now + p.left); else if (p.left) note(m, 'magnet', 'cooling', m.now + p.left + 5); else { const l = (p.l as string[]).map((n, i) => ({ n, i })), rocks = l.filter((q) => /Asteroid/.test(q.n)), best = rocks.find((q) => /gold|silver|plasma|uranium/i.test(q.n)) ?? rocks[0] ?? l[0]; if (!best || !m.body.act({ t: 'set', id, do: 'take', v: best.i })) return false; note(m, 'magnet', 'on', m.now + 350); }
  yield 4; m.body.act({ t: 'close' }); return true;
}
function* mine(m: Mind, until: number): Task {
  const bag = yield* fetch(m, /^OreBag/, 'an ore bag'); if (bag) yield* stow(m); const drill = yield* fetch(m, /^(MiningDrill|Pickaxe)/, 'a drill'); if (!drill) { m.rest('mine', 120); return false; } yield* stow(m); if (!(yield* part(m, 'Suit up', suitUp(m)))) { m.rest('mine', 90); return false; }
  if (!m.f.alerts.includes('internals')) yield* breathe(m, true); if (m.air() < 3) return false; const yard = m.plan.map.yard; if (!yard) return false; const W = m.plan.w, spot = (k: number): [number, number] => [(k % W) + 0.5, Math.floor(k / W) + 0.5], set = new Set(yard.cells); m.brave = true; let dug = 0;
  try {
    if (!(yield* go(m, ...spot(yard.out), 0.7))) return false; const skip = new Set<number>();
    while (m.now < until - 65 && m.air() > 2 && dug < 40) {
      m.look(); m.f = m.body.feel(); if (m.f.hp >= 2) break;
      for (const t of lying(m, /^(Ore(?!Bag|Processor)|SpaceQuartz)/, (t) => dist(m, t.x, t.y) < 6).slice(0, 2)) { const i = yield* pick(m, t); if (i) { const b = [...m.own.values(), ...Object.values(m.f.worn), ...m.f.hands].find((q) => q && /^OreBag/.test(q.p)); if (!b || !m.body.act({ t: 'move', id: i.id, to: { k: 'store', id: b.id } })) yield* stow(m); else yield 3; } }
      const face = [...m.mem.tiles.entries()].filter(([k, t]) => set.has(k) && /^AsteroidRock/.test(t.wall) && !skip.has(k) && [1, -1, W, -W].some((s) => { const n = m.mem.tiles.get(k + s); return n && !n.wall && n.floor; })), cost = (k: number, w: string) => { const [x, y] = spot(k); return dist(m, x, y) - (w === 'AsteroidRock' ? 0 : 7); }; const next = face.sort((a, b) => cost(a[0], a[1].wall) - cost(b[0], b[1].wall))[0]; if (!next) break;
      const [x, y] = spot(next[0]); if (!(yield* go(m, x, y, 1.35))) { skip.add(next[0]); continue; } if (!(yield* hold(m, drill.id))) return dug > 0;
      for (let i = 0; i < 14; i++) { m.body.act({ t: 'hit', id: 0, x, y }); yield 6; m.look(); if (!m.mem.tiles.get(next[0])?.wall) { dug++; break; } } if (m.mem.tiles.get(next[0])?.wall) skip.add(next[0]);
    }
    yield* stowAll(m); yield* go(m, ...m.plan.middle('salvage'), 1.5, true);
  } finally { m.brave = false; } if (dug) { m.done.push({ act: 'mine', t: m.now }); m.mem.note('machine', { what: 'ore', v: dug, src: 'felt' }); } return dug > 0;
}
/** Ore in, sheets out, sheets to whoever makes things from them. */
function* smelt(m: Mind): Task {
  const f = known(m, 'ore'); if (f) m.mem.drop(f);
  const id = yield* reach(m, /^OreProcessor/); if (!id) return false; const bag = yield* hold(m, /^OreBag/); if (bag) { m.body.act({ t: 'tap', id }); yield 8; yield* stow(m); } for (let i = 0; i < 12; i++) { const o = yield* hold(m, /^(Ore(?!Bag|Processor)|SpaceQuartz)/); if (!o) break; if (!m.body.act({ t: 'tap', id })) break; yield 5; }
  yield* free(m); m.body.act({ t: 'tap', id }); yield 8; const p = m.body.panel(); if (p?.kind !== 'lathe') return false; const mats = Object.fromEntries(p.mats as [string, number][]); let n = 0;
  for (const r of ['SheetPlasma1', 'IngotGold1', 'IngotSilver1', 'SheetUranium1', 'SheetSteel', 'SheetGlass1']) { const c = Object.entries(costOf('OreProcessor', r)), q = Math.min(10, ...c.map(([k, v]) => Math.floor((mats[k] ?? 0) / v))); if (q > 0 && m.body.act({ t: 'set', id, do: `make:${r}`, v: q })) { for (const [k, v] of c) mats[k] -= v * q; n += q; yield 6; } } m.body.act({ t: 'close' }); if (!n) return true;
  yield* pause(m, 6); m.look(); for (const t of lying(m, /^(Sheet|Ingot)/, (t) => dist(m, t.x, t.y) < 3).slice(0, 5)) { if (yield* pick(m, t)) yield* stow(m); } m.tell(['cargo.ore'], {}, { ch: m.dept }); m.done.push({ act: 'smelt', t: m.now });
  const lathe = yield* reach(m, /^Autolathe/); if (lathe) for (let i = 0; i < 6; i++) { const s = yield* hold(m, /^Sheet(Steel|Glass)/); if (!s || !m.body.act({ t: 'tap', id: lathe })) break; yield 6; } return true;
}

