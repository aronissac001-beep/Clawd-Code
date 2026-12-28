// Shut in somewhere their card does not open: ask for the door, then make another way out.
import type { Offer } from './jobs.ts';
import type { Mind } from './mind.ts';
import { BLADE } from './sides.ts';
import { doorsOf } from './silicon.ts';
import { active, dist, fetch, free, go, goTo, hold, part, pick, stow } from './tasks.ts';
import type { Task } from './tasks.ts';

const CELL = /^(cell|brig|perma|pod|evacShuttle|supplyShuttle|arrivalsShuttle|raider|ai)/i;
/** Whether any public hall, some way off, can be reached from here with the card they have. */
function open(m: Mind, off = 0): boolean { const [W, A, l] = [m.plan.w, m.plan.map.area, m.plan.map.areas]; return !!m.way.path(m.f.x, m.f.y, 0, 0, 0, m.now, true, (k) => /^(hall|bar$|evac$|arrivals$)/.test(l[A[k] - 1]?.id ?? '') && k !== Math.floor(m.f.y) * W + Math.floor(m.f.x) && dist(m, (k % W) + 0.5, Math.floor(k / W) + 0.5) >= off); }
export function locked(m: Mind, add: Offer) {
  if (!m.body.kind && !m.f.cuffed && m.area !== 'rock' && m.now > m.triedDoor + 6 && (rocks(m).length || (m.now > m.triedDoor + 20 && !!m.area && m.way.enters(m.area) && grown(m).length))) { m.triedDoor = m.now; m.walledIn = !open(m, 5); }
  if (m.walledIn) { const l = grown(m); if (!l.length) m.walledIn = false; else { const cite = m.mem.note('need', { what: 'walled in', area: m.area, src: 'felt' }); add({ id: 'dig', name: 'Dig their way out', about: 'nobody', score: 129, why: 'there is rock on every side', cites: [cite], kind: 'safety', urgent: true, run: (m) => part(m, 'Break the rock', dig(m)), cool: 1 }); return; } }
  if (m.body.kind || m.caretaker || m.f.cuffed || !m.area || CELL.test(m.area) || m.f.gifts.some((g) => g.id === 'gloves' || g.id === 'knock')) return;
  if (m.way.enters(m.area)) { m.shutIn = 0; return; }
  if (m.now > m.triedDoor + 20) { m.triedDoor = m.now; if (open(m)) m.shutIn = 0; else m.shutIn ||= m.now; }
  if (!m.shutIn || m.now - m.shutIn < 15) return;
  const cite = m.mem.note('need', { what: 'locked in', area: m.area, src: 'felt' });
  add({ id: 'locked', name: 'Find a way out of here', about: 'nobody', score: 93, why: 'the door does not open for them', cites: [cite], kind: 'safety', urgent: true, run: (m) => part(m, 'Get out of here', m.now - m.shutIn < 100 ? ask(m) : smash(m)), cool: 5 });
}
/** Rock that has grown where there was floor, somewhere they can walk up to. */
function grown(m: Mind): number[] { const W = m.plan.w; return [...m.mem.tiles.values()].filter((t) => m.plan.base[t.k] && /^AsteroidRock/.test(t.wall ?? '') && dist(m, (t.k % W) + 0.5, Math.floor(t.k / W) + 0.5) < 12).map((t) => t.k); }
/** Rock that has grown where there was floor, within arm's reach. */
function rocks(m: Mind): number[] { const W = m.plan.w, k = Math.floor(m.f.y) * W + Math.floor(m.f.x); return [1, -1, W, -W].map((o) => k + o).filter((n) => m.plan.base[n] && /^AsteroidRock/.test(m.mem.tiles.get(n)?.wall ?? '')); }
/** Towards the nearest door, with the best thing to hand. */
function* dig(m: Mind): Task {
  const W = m.plan.w, doors = doorsOf(m, m.area), far = (k: number) => Math.min(...doors.map((d) => Math.abs((d % W) - (k % W)) + Math.abs(Math.floor(d / W) - Math.floor(k / W)))), near = rocks(m).sort((a, b) => far(a) - far(b))[0]; let k = near ?? -1;
  if (k < 0) for (const c of grown(m).sort((a, b) => far(a) - far(b)).slice(0, 6)) if (yield* go(m, (c % W) + 0.5, Math.floor(c / W) + 0.5, 1.3)) { k = c; break; } if (k < 0) return false;
  if (!(yield* hold(m, /^(Pickaxe|MiningDrill)/))) yield* hold(m, BLADE); if (m.can('walledin')) { m.rest('walledin', 60); m.tell(['letout'], { where: m.where(m.area) }, { ch: m.radio('Common'), quick: true }); }
  for (let i = 0; i < 60; i++) { m.look(); if (!m.mem.tiles.get(k)?.wall) { m.triedDoor = m.now - 10; return yield* go(m, (k % W) + 0.5, Math.floor(k / W) + 0.5, 0.4); } m.body.act({ t: 'hit', id: 0, x: (k % W) + 0.5, y: Math.floor(k / W) + 0.5 }); yield 10; }
  return true;
}
/** Which doors lead somewhere they are allowed to be, rather than deeper in. */
function out(m: Mind): number[] { const W = m.plan.w, l = doorsOf(m, m.area), good = l.filter((k) => [1, -1, W, -W].some((o) => { const a = m.plan.areaAt(((k + o) % W) + 0.5, Math.floor((k + o) / W) + 0.5); return !!a && a !== m.area && m.way.enters(a); })); return good.length ? good : l; }
/** The AI can open it, if it hears and if it wants to. */
function* ask(m: Mind): Task {
  const W = m.plan.w, at = (k: number): [number, number] => [(k % W) + 0.5, Math.floor(k / W) + 0.5], list = out(m).sort((a, b) => dist(m, ...at(a)) - dist(m, ...at(b))); let k = -1; for (const d of list) if (yield* go(m, ...at(d), 1.4)) { k = d; break; } if (k < 0) return false;
  m.tell(['letout'], { where: m.where(m.area) }, { ch: m.radio('Common'), quick: true });
  for (let i = 0; i < 45; i++) { yield 10; for (const d of list) { if (dist(m, ...at(d)) > 6) continue; const id = m.body.door(...at(d)); if (!id || /It is closed/.test(m.body.examine(id))) continue; m.way.learn(d, 1, m.now + 5); if (yield* leave(m)) return true; } }
  return false;
}
function* leave(m: Mind): Task { const l = m.plan.next(m.area), ok = l.filter((a) => m.way.enters(a)); for (const a of ok.length ? ok : l) if (yield* goTo(m, a, true)) { m.shutIn = 0; return true; } return false; }
/** Through a window onto somewhere they can walk, with whatever is heavy enough. */
function* smash(m: Mind): Task {
  if (!(yield* hold(m, BLADE))) { const by = m.mem.all(BLADE).filter((t) => m.placeOf(t.x, t.y) === m.area).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y))[0]; /* whoever it belongs to */ if (!(by && (yield* pick(m, by))) && !(yield* fetch(m, BLADE, 'something heavy')) || !active(m)) { m.shutIn = m.now - 20; yield* free(m); return false; } }
  const W = m.plan.w, A = m.plan.map.area, ids = m.plan.map.areas, here = A[Math.floor(m.f.y) * W + Math.floor(m.f.x)], rank = (o: number) => { const id = ids[A[o] - 1]?.id; return !id || A[o] === here || m.plan.base[o] !== 1 ? 0 : m.way.enters(id) ? 2 : 1; };
  const ways: [number, number, number][] = []; for (const t of m.plan.tiles.get(m.area) ?? []) for (const o of [1, -1, W, -W]) if (m.plan.kind[t + o] === 2 && rank(t + 2 * o)) ways.push([t, t + o, rank(t + 2 * o)]);
  ways.sort((a, b) => b[2] - a[2] || Math.hypot((a[0] % W) - m.f.x, a[0] / W - m.f.y) - Math.hypot((b[0] % W) - m.f.x, b[0] / W - m.f.y));
  for (const [t, k] of ways.slice(0, 6)) {
    if (!(yield* go(m, (t % W) + 0.5, Math.floor(t / W) + 0.5, 0.5))) continue; const x = (k % W) + 0.5, y = Math.floor(k / W) + 0.5;
    for (let i = 0; i < 70; i++) { m.look(); if (!m.mem.tiles.get(k)?.wall) { yield* stow(m, false); return yield* leave(m); } m.body.act({ t: 'hit', id: 0, x, y }); yield 16; } return false;
  }
  m.shutIn = m.now - 20; return false;
}
