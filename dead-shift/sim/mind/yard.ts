// The engine yard, for the engineer who has always wanted to: order a generator, put it in the ring, light the fields and
// set the accelerator going at its lowest, where a singularity eats about as much as it is fed. And what anybody does when one gets out.
import { claim, duty, engineFact, taken } from './jobs.ts';
import type { Offer } from './jobs.ts';
import { ask, lately } from './freight.ts';
import type { Mind } from './mind.ts';
import { drag } from './raid.ts';
import { away, breathe, go, goTo, part, pause, stowAll, suitUp } from './tasks.ts';
import type { Task } from './tasks.ts';
import { T } from './types.ts';

const GEN = /^(Singularity|Tesla)Generator$/, WILD = /^(Singularity|TeslaEnergyBall|TeslaMiniEnergyBall)$/, CRATE = /^CrateEngineering(Singularity|Tesla)Generator$/, BOX = /^ParticleAcceleratorControlBox$/, PEN = /^ContainmentFieldGenerator$/;
const fact = (m: Mind) => m.mem.has('machine', '', 'yard', 0), note = (m: Mind, s: string) => m.mem.note('machine', { what: 'yard', s, src: 'saw' });
/** One in three has the nerve and the notion, going by who they are and not by who they work for. */
const keen = (m: Mind) => m.trait('competence') > 38 && m.trait('bravery') > 34 && (m.trait('bravery') * 7 + m.trait('competence') * 13 + m.trait('diligence') * 3) % 100 < 45;
const middle = (m: Mind): [number, number] | null => { const l = m.plan.find(PEN); return l.length < 4 ? null : [(Math.min(...l.map((q) => q.x)) + Math.max(...l.map((q) => q.x))) / 2, (Math.min(...l.map((q) => q.y)) + Math.max(...l.map((q) => q.y))) / 2]; };

export function yard(m: Mind, add: Offer) {
  if (!m.plan.find(BOX).length || m.body.kind) return; const f = fact(m), e = engineFact(m), calm = !/^(red|violet|yellow)$/.test(m.mem.has('machine', '', 'alert', 0)?.s ?? '') && m.f.hp < 2; if (!calm || f?.s === 'gone' || m.mem.has('shuttle', '', '', 1)?.s === 'called') return;
  const here = m.mem.all(GEN).filter((t) => !m.missed.has(t.id)), mate = taken(m, 'yard') > 0;
  const wait = f?.s === 'starting' ? 130 : 420;
  if (here.length && !/^(running|starting)$/.test(f?.s ?? '')) { if (!mate && m.trait('competence') > 30) add({ id: 'yard', name: 'Set up the big engine', score: 61, why: 'it is no use to anybody in a crate', cites: [duty(m), f], run: (m) => part(m, 'Set up the big engine', build(m, here[0].id)), cool: 60 }); }
  else if (!f && keen(m) && !mate && e?.s === 'running' && m.now > 260 && m.now < 1500 && !lately(m, 'asked', '', 'yard', 9999)) add({ id: 'yardorder', name: 'Order a big engine', score: 52, why: 'there is an empty ring out there', cites: [duty(m), e], run: (m) => part(m, 'Order a big engine', order(m)), cool: 200 });
  else if (/^(running|starting)$/.test(f?.s ?? '') && f!.by === m.body.name && m.now - f!.t > wait && !mate) add({ id: 'yardlook', name: 'Look in on the yard', score: 50, why: 'it should not be left to itself', cites: [f, duty(m)], run: (m) => part(m, 'Look in on the yard', visit(m)), cool: 200 });
}
function* order(m: Mind): Task { const what = m.r.pick(['EngineSingularityGenerator', 'EngineTeslaGenerator']); if (!(yield* ask(m, what))) return false; m.mem.note('asked', { what: 'yard', src: 'felt' }); m.tell(['yard.order'], {}, { ch: m.dept, quick: true }); return true; }
function* out(m: Mind): Task { claim(m, 'yard', 'yard'); if (!(yield* part(m, 'Suit up', suitUp(m, true)))) return false; if (!m.f.alerts.includes('internals')) yield* breathe(m, true); return m.air() >= 2; }
function* flick(m: Mind, re: RegExp, on: boolean, want: (x: number, y: number) => boolean = () => true): Task<number> {
  let n = 0; const W = m.plan.w, pens = m.plan.find(PEN), line = (q: { x: number; y: number }) => { const p = pens.filter((o) => Math.abs(o.x - q.x) < 0.5 || Math.abs(o.y - q.y) < 0.5).sort((a, b) => Math.hypot(a.x - q.x, a.y - q.y) - Math.hypot(b.x - q.x, b.y - q.y))[0]; if (p) m.way.learn(Math.floor((p.y + q.y) / 2) * W + Math.floor((p.x + q.x) / 2), 0, m.now + 400); }; // nobody walks in front of one twice
  for (const q of m.plan.find(/^Emitter$/)) if (Math.hypot(q.x - pens[0].x, q.y - pens[0].y) < 16) line(q);
  for (const s of m.plan.find(re).filter((q) => want(q.x, q.y)).sort((a, b, [x, y] = middle(m) ?? [0, 0]) => Math.atan2(a.y - y, a.x - x) - Math.atan2(b.y - y, b.x - x))) { if (!(yield* go(m, s.x, s.y, 1.5)) && !(yield* go(m, s.x, s.y, 1.9))) continue; m.look(); const t = m.mem.all(re).find((q) => Math.hypot(q.x - s.x, q.y - s.y) < 0.6); if (!t) continue; if (!!(t.s & T.on) !== on) { m.body.act({ t: 'tap', id: t.id }); yield 10; } n++; } return n;
}
function* build(m: Mind, id: number): Task {
  const c = middle(m), g = m.mem.things.get(id); if (!c || !g) return false; m.brave = true;
  try {
    if (!(yield* out(m))) { m.brave = false; return false; } yield* stowAll(m); const [x, y] = c;
    if (Math.hypot(g.x - x, g.y - y) > 1.2 && !(yield* part(m, 'Drag it out', drag(m, g, x, y, 1.1)))) { m.fails.set('yard', (m.fails.get('yard') ?? 0) + 1); if (m.fails.get('yard')! > 2) m.missed.set(id, m.now); return false; }
    const near = (px: number, py: number) => Math.hypot(px - x, py - y) < 11; if ((yield* flick(m, PEN, true)) < 4 || (yield* flick(m, /^Emitter$/, true, near)) < 4) return false;
    const at = yield* desk(m); if (!at) return false; yield* pause(m, 8); if (!at.p.btns) return false; m.body.act({ t: 'set', id: at.id, do: 'strength', v: 0 }); yield 6; if (!m.body.act({ t: 'set', id: at.id, do: 'on', v: 0 })) return false; yield* pause(m, 40); m.look();
    const made = m.mem.all(WILD).length > 0; m.body.act({ t: 'close' }); note(m, made ? 'running' : 'starting').by = m.body.name; if (made) { m.tell(['yard.on'], {}, { ch: m.dept, quick: true }); m.pride += 14; } return true;
  } finally { yield* home(m); }
}
function* desk(m: Mind): Task<{ id: number; p: any } | null> { for (const s of m.plan.find(BOX)) { if (!(yield* go(m, s.x, s.y, 1.5))) return null; m.look(); const t = m.mem.all(BOX)[0]; if (!t) return null; m.body.act({ t: 'tap', id: t.id }); yield 10; const p = m.body.panel(); return p?.kind === 'desk' ? { id: t.id, p } : null; } return null; }
/** A singularity on the lowest setting eats what it is given. Ball lightning only wants starting: fed any more, it has young. */
function* visit(m: Mind): Task {
  m.brave = true; try { if (!(yield* out(m))) return false; const at = yield* desk(m); if (!at) return false; const rows = at.p.rows as [string, string, number][], on = rows.some((r) => r[0] === 'State' && /^Firing/.test(r[1])), hole = rows.find((r) => r[0] === 'Singularity'), ball = rows.find((r) => r[0] === 'Ball lightning'), big = Number(/size (\d)/.exec(hole?.[1] ?? '')?.[1] ?? 0);
    m.look(); const left = m.mem.all(GEN).length > 0, want = hole ? big < 3 : !ball && left; if (on !== want) { m.body.act({ t: 'set', id: at.id, do: 'on', v: 0 }); yield 8; } m.body.act({ t: 'close' }); note(m, hole || ball ? 'running' : left ? 'starting' : 'gone').by = m.body.name; if (hole || ball) m.tell(['yard.ok'], {}, { ch: m.dept }); return true;
  } finally { yield* home(m); }
}
function* home(m: Mind): Task { m.brave = true; try { if (m.f.pulling) { m.body.act({ t: 'verb', id: m.f.pulling, v: 'pull' }); yield 2; } if (/^yard/.test(m.area)) yield* goTo(m, 'crystalCtl', true); } finally { m.brave = false; } return true; }

/** It is loose: they have been told so, or can see it with nothing round it. */
export function loose(m: Mind): { x: number; y: number; d: number; seen: boolean } | null {
  const n = m.mem.has('event', '', 'loose', 0); if (!n || m.now - n.t > 110) return null; const t = m.mem.all(WILD).filter((q) => m.now - q.t < 12).map((q) => ({ x: q.x, y: q.y, d: Math.hypot(q.x - m.f.x, q.y - m.f.y), seen: true })).sort((a, b) => a.d - b.d)[0]; if (t) return t;
  if (!n.area || !m.plan.tiles.has(n.area)) return null; const [x, y] = m.plan.middle(n.area); return { x, y, d: n.area === m.area ? 0 : Math.hypot(x - m.f.x, y - m.f.y), seen: false };
}
/** As far from it as they can get without going past it. */
export function* clear(m: Mind): Task {
  const q = loose(m); if (!q) return true; const from = [m.f.x, m.f.y], score = (a: string) => { const [x, y] = m.plan.middle(a), to = Math.hypot(x - from[0], y - from[1]), past = ((x - from[0]) * (q.x - from[0]) + (y - from[1]) * (q.y - from[1])) / (to * q.d || 1); return Math.min(40, Math.hypot(x - q.x, y - q.y)) - to * 0.4 - Math.max(0, past) * 25; };
  const list = [...m.plan.tiles.keys()].filter((a) => a !== m.area && m.way.enters(a) && !m.plan.maint(a) && !/^(engine|crystal|solar|yard|pod|rock)/.test(a)).sort((a, b) => score(b) - score(a)); for (const a of list.slice(0, 4)) if (yield* goTo(m, a, true)) return true; return yield* away(m);
}
