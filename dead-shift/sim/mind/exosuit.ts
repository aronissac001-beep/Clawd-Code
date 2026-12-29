// Exosuits, for the crew: a scientist who has the plans prints one, puts it together and walks it round to cargo, and
// cargo empties the supply shuttle with it. They read what it still wants off the thing itself, as anybody would.
import { PROTOS } from '../content.ts';
import { fabricate } from './craft.ts';
import { claim, duty, taken } from './jobs.ts';
import type { Offer } from './jobs.ts';
import type { Goal, Mind } from './mind.ts';
import { active, busy, fetch, free, go, goTo, hold, part, pause, stowAll } from './tasks.ts';
import type { Task } from './tasks.ts';
import { T } from './types.ts';

const SUIT = /^MechRipley$/, FRAME = /^RipleyHarness$/, DECK = 'supplyShuttle';
/** What it says it wants, and what that is. */
const WANT: [RegExp, RegExp, string][] = [[/wrench/, /^Wrench/, 'a wrench'], [/screwdriver/, /^Screwdriver/, 'a screwdriver'], [/wirecutters/, /^Wirecutter/, 'wirecutters'], [/welder/, /^Welder/, 'a welder'], [/central control/, /^RipleyCentralElectronics$/, 'a control module'], [/peripherals/, /^RipleyPeripheralsElectronics$/, 'a control module'], [/cable/, /^CableApc/, 'cable'], [/steel sheets/, /^SheetSteel/, 'steel'], [/metal rods/, /^PartRodMetal/, 'metal rods'], [/power cell/, /^PowerCell(Medium|High|Small)/, 'a power cell'], [/light bulb/, /^LightBulb/, 'a light bulb']];
const PART = Object.values(PROTOS).filter((p) => /^Ripley[LR]/.test(p.id));

export function mechanic(m: Mind, add: Offer) {
  if (m.body.job !== 'Scientist' || m.f.hp > 1) return; const n = m.mem.has('machine', '', 'mech', 0), up = m.mem.all(SUIT).find((t) => !(t.s & T.broken) && m.placeOf(t.x, t.y) === 'robotics');
  if (up && n?.s !== 'gone' && !taken(m, 'mech')) return add({ id: 'mechwalk', name: 'Take the exosuit to cargo', score: 55, why: 'it is no use to anybody standing here', cites: [duty(m), n], run: (m) => part(m, 'Take the exosuit to cargo', deliver(m)), cool: 200 });
  if (m.now < 300 || !m.can('mech') || !m.plan.find(/^ExosuitFabricator/).length || !(m.mem.has('machine', '', 'points', 0)?.s ?? '').includes('RipleyAPLU') || taken(m, 'mech') || n) return;
  add({ id: 'mech', name: 'Build an exosuit', score: 53 + m.trait('diligence') / 10, why: 'we have the plans, and cargo has a bad back', cites: [duty(m)], run: (m) => part(m, 'Build an exosuit', build(m)), cool: 240 });
}
function* build(m: Mind): Task {
  claim(m, 'mech', 'robotics'); if (!(yield* goTo(m, 'robotics'))) return false; m.look(); const near = (t: { x: number; y: number }) => m.placeOf(t.x, t.y) === 'robotics', frame = () => m.mem.all(FRAME).filter(near)[0], made = () => m.mem.all(SUIT).filter(near)[0];
  if (!frame() && !made()) { yield* fabricate(m, 'RipleyHarness'); m.look(); if (!frame()) { m.rest('mech', 300); return false; } }
  for (let i = 0; i < 30 && !made(); i++) {
    m.look(); const f = frame(); if (!f) break; const text = m.body.examine(f.id), limb = PART.find((p) => text.includes(p.name)), w = limb ? [/./, new RegExp(`^${limb.id}$`), limb.name] as const : WANT.find(([re]) => re.test(/Next: ([^.]+)\./.exec(text)?.[1] ?? '')); if (!w) return false;
    const n = Number(/Next: (\d+)/.exec(text)?.[1] ?? 1), it = (yield* hold(m, w[1], (q) => q.n >= n)) ?? (yield* fetch(m, w[1], w[2], { ok: (q) => q.n >= n })); if (!it || !(yield* go(m, f.x, f.y, 1.3)) || !(yield* hold(m, it.id))) { m.rest('mech', 200); return false; }
    if (/Welder/.test(it.p) && !active(m)?.on) { m.body.act({ t: 'use' }); yield 5; } if (!m.body.act({ t: 'tap', id: f.id })) { m.rest('mech', 200); return false; } yield* busy(m); yield 4; if (/Welder/.test(it.p) && active(m)?.on) { m.body.act({ t: 'use' }); yield 3; }
  }
  m.look(); if (!made()) return false; m.mem.note('machine', { what: 'mech', s: 'built', src: 'saw' }); m.pride = Math.min(100, m.pride + 20); m.done.push({ act: 'mech', t: m.now }); m.tell(['mech.built'], {}, { ch: m.dept });
  return true;
}
function* deliver(m: Mind): Task {
  claim(m, 'mech', 'robotics'); const there = () => m.mem.all(SUIT).find((t) => m.placeOf(t.x, t.y) === 'robotics'); if (!(yield* goTo(m, 'robotics'))) return false; m.look(); let s = there(); if (!s) return false;
  const c = /clamp/.test(m.body.examine(s.id)) ? null : yield* fetch(m, /^MechEquipmentGrabber$/, 'a clamp'); if (c && (yield* go(m, s.x, s.y, 1.3)) && (yield* hold(m, c.id))) { m.body.act({ t: 'tap', id: s.id }); yield* busy(m); yield 4; }
  m.look(); s = there(); if (!s || !(yield* board(m, s))) return false; try { if (yield* goTo(m, m.way.enters('cargo') ? 'cargo' : 'cargoLobby')) { m.mem.note('machine', { what: 'mech', s: 'gone', src: 'saw' }); m.tell(['mech.here'], {}, { ch: m.radio('Supply', 'Common') }); return true; } return false; } finally { m.body.walk(0, 0, false); }
}
function* board(m: Mind, s: { id: number; x: number; y: number }): Task { if (!(yield* go(m, s.x, s.y, 1.3))) return false; yield* stowAll(m); yield* free(m); m.f = m.body.feel(); if (m.f.hands.some(Boolean)) return false; if (!m.body.act({ t: 'verb', id: s.id, v: 'suitIn' })) return false; yield* busy(m); yield 3; m.f = m.body.feel(); return !!m.f.suit; }

/** Whatever they meant to do next, it cannot be done from in there. */
export const unsuit = (m: Mind): Goal[] => (/^(suitload|mechwalk)$/.test(m.goal?.id ?? '') ? [] : [{ id: 'suitout', name: 'Climb out', kind: 'safety', score: 90, why: 'nothing else can be done from in here', cites: [duty(m)], run: (m) => part(m, 'Climb out', out(m)), cool: 1 }]);
function* out(m: Mind): Task { m.body.walk(0, 0, false); yield 6; if (!m.body.act({ t: 'resist' })) return false; yield* busy(m); yield 3; m.f = m.body.feel(); return !m.f.suit; }

/** Cargo, with a shuttle to empty and something with arms to do it. `next` is which crate and where it belongs. */
export function loader(m: Mind, add: Offer, next: (m: Mind) => { id: number; x: number; y: number; to: string } | null, full: () => void) {
  const s = m.mem.all(SUIT).find((t) => !(t.s & T.broken) && !m.missed.has(t.id) && /^(cargo|cargoLobby|supplyShuttle|salvage|qm)$/.test(m.placeOf(t.x, t.y))); if (!s || !m.can('suitload') || m.f.hp > 1) return;
  add({ id: 'suitload', name: 'Unload with the exosuit', score: 64, why: 'why carry it when that can', cites: [duty(m)], run: (m) => part(m, 'Unload with the exosuit', haul(m, s, next, full)), cool: 20 });
}
function* haul(m: Mind, s: { id: number; x: number; y: number }, next: (m: Mind) => { id: number; x: number; y: number; to: string } | null, full: () => void): Task {
  if (!(yield* board(m, s))) { m.missed.set(s.id, m.now); return false; } if (m.quiet(60)) m.tell(['mech.ride'], {}); const drops: string[] = [];
  try {
    if (!(yield* goTo(m, DECK))) return false;
    for (let i = 0; i < 6; i++) { m.look(); const t = next(m); if (!t) { full(); break; } if (!(yield* go(m, t.x, t.y, 1.4)) || !m.body.act({ t: 'tap', id: t.id })) { m.missed.set(t.id, m.now); break; } yield* busy(m); yield 3; m.look(); if (m.mem.things.has(t.id)) { m.missed.set(t.id, m.now); break; } drops.push(t.to); }
    // Last in, first out: whatever is on top goes to where that one belongs.
    while (drops.length) { const to = drops.pop()!; if (!(yield* goTo(m, to))) yield* goTo(m, 'cargo'); if (!(yield* lower(m))) break; m.done.push({ act: 'cargo', t: m.now }); }
    yield* goTo(m, 'cargo'); return yield* out(m);
  } finally { m.body.act({ t: 'aim', a: null } as never); }
}
function* lower(m: Mind): Task { for (let i = 0; i < 8; i++) { m.body.act({ t: 'aim', a: (i * Math.PI) / 2, go: false } as never); yield 3; const ok = m.body.act({ t: 'drop' }); m.body.act({ t: 'aim', a: null } as never); if (ok) { yield 3; return true; } if (i === 3) { m.body.walk(m.r.range(-127, 127), m.r.range(-127, 127), false); yield 8; m.body.walk(0, 0, false); } } return false; }
