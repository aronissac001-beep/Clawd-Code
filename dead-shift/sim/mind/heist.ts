// The trade desk's money: whoever has orders to take it plants a beacon in the cargo bay and keeps people
// off it, and whoever hears the speakers and cares about that goes and switches it off.
import type { Goal, Mind } from './mind.ts';
import type { Fact } from './memory.ts';
import { PROTOS } from '../content.ts';
import { active, busy, dist, go, goTo, has, hold, part, pause, pick, lying, stow } from './tasks.ts';
import type { Task } from './tasks.ts';
import { mate } from './sides.ts';

type Add = (g: Omit<Goal, 'kind' | 'cites'> & { cites: (Fact | undefined)[]; kind?: string }) => void;
const ARMS = /^(EnergySword|EnergyDagger|WeaponPistol|CombatKnife|KitchenKnife|FireAxe|Armblade|Throwing|WeaponBaguette)/, BEACON = /^HijackBeacon$/, KEYS = /^(AccessBreaker|SyndicateJawsOfLife)/, BAY = 'cargo', ON = 8;
const running = (m: Mind) => { const on = m.mem.has('event', '', 'hijack', 0), off = m.mem.has('event', '', 'hijacked', 0); return on && !(off && off.t >= on.t) && m.now - on.t < 215 ? on : undefined; };
const cop = /Security|Warden|Detective/, jobOf = (m: Mind, who: string) => m.crew.find((c) => c.n === who)?.j ?? '';
const mine = (m: Mind) => !!m.orders?.goals.some((g) => g.k === 'hijack' && !g.done);

/** Whoever planted it. Not with people about, and not at the very start, when everybody is at work in there. */
export function hijacking(m: Mind, add: Add, nerve: number, late: boolean, cite: Fact) {
  if (!mine(m) || m.f.cuffed) return; { const s = m.mem.has('shuttle', '', '', 0); if (s?.s === 'docked' && m.now - s.t > 105 && m.orders!.goals.some((g) => g.k === 'escape')) return; /* money is no use to anybody left behind */ } const on = running(m);
  if (on) { add({ id: 'plot:guard', name: 'Stay near the trade desk', about: 'nobody', score: 119, why: 'orders', cites: [cite], kind: 'plot', urgent: true, run: (m) => part(m, 'Keep people off it', keyed(m, () => guard(m, late))), cool: 0 }); return; }
  const loose = lying(m, BEACON)[0]; if (!has(m, BEACON) && !loose) return; const bad = m.fails.get('hijack') ?? 0; if (bad > 6 || !m.can('hijack')) return;
  // It takes longer than anybody takes to walk there. Best done when they are all looking at the shuttle; the bold ones bring a blade and do not wait.
  if (!late && m.now - m.plotAt < (m.trait('bravery') > 58 && has(m, ARMS) ? 420 : 720)) return;
  add({ id: 'plot:hijack', name: 'See to a private matter', about: 'nobody', score: 60 + nerve - Math.min(4, bad) * 3, why: 'orders', cites: [cite], kind: 'plot', urgent: late, run: (m) => part(m, 'Set something down', keyed(m, () => plant(m, late))), cool: 45 });
}
/** Through doors that are somebody else's, if they have the means. */
function* keyed(m: Mind, f: () => Task): Task { const was = m.way.burgle; m.way.burgle ||= has(m, KEYS); try { return yield* f(); } finally { m.way.burgle = was; } }
/** A door that said no once is tried again: it was shut behind somebody. */
function* into(m: Mind): Task { for (let i = 0; i < 4; i++) { if (m.area === BAY || (yield* goTo(m, BAY, true)) || (m.area as string) === BAY) return true; if (!m.way.burgle) return false; yield* pause(m, 3); } return false; }
function* plant(m: Mind, late: boolean): Task {
  const no = () => { m.fails.set('hijack', (m.fails.get('hijack') ?? 0) + 1); return false; };
  if (!has(m, BEACON)) { const t = lying(m, BEACON)[0]; if (!t || !(yield* pick(m, t))) return no(); }
  if (!(yield* into(m))) return no();
  for (let i = 0; i < 6; i++) { m.look(); if (!m.here.some((p) => !p.dead && !p.out && !mate(m, p.name)) || (m.fails.get('hijack') ?? 0) > 1 /* the bay is never empty for long */) break; if (i === 5) return no(); yield* pause(m, 6); }
  // Behind something, away from the door, where nobody trips over it.
  const spots = [...(m.plan.tiles.get(BAY) ?? [])].filter((k) => !m.mem.all(/./).some((t) => Math.floor(t.x) === k % m.plan.w && Math.floor(t.y) === Math.floor(k / m.plan.w))).sort((a, b) => dist(m, (a % m.plan.w) + 0.5, Math.floor(a / m.plan.w) + 0.5) - dist(m, (b % m.plan.w) + 0.5, Math.floor(b / m.plan.w) + 0.5)).slice(0, 12);
  for (let i = 0; i < 3 && spots.length; i++) {
    const k = spots.splice(m.r.int(spots.length), 1)[0]; if (!(yield* go(m, (k % m.plan.w) + 0.5, Math.floor(k / m.plan.w) + 0.5, 0.4)) || !(yield* hold(m, BEACON))) continue;
    m.body.act({ t: 'drop' }); yield 8; m.look(); const b = m.mem.all(BEACON).sort((p, q) => dist(m, p.x, p.y) - dist(m, q.x, q.y))[0]; if (!b || active(m)?.p === 'HijackBeacon') continue;
    if (m.body.act({ t: 'verb', id: b.id, v: 'hijack' })) { m.count('hijacks'); m.rest('hijack', 240); yield 10; return true; }
    if (!(yield* pick(m, b))) return no();
  }
  return no();
}
/** Beside it, blade out. Anybody who bends down to it is hit before the five seconds are up, or shoved if there is nothing to hit them with. */
function* guard(m: Mind, late: boolean): Task {
  if (!(yield* into(m))) return false; m.look(); const b = m.mem.all(BEACON)[0]; if (b && dist(m, b.x, b.y) > 2.2) yield* go(m, b.x, b.y, 1.4, true); const fierce = (m.trait('bravery') > 35 || late) && m.f.hp < 2.5;
  if (fierce && has(m, ARMS)) { const w = active(m); if (!w || !ARMS.test(w.p)) yield* hold(m, ARMS); const h = active(m); if (h && !h.on && PROTOS[h.p]?.lit) { m.body.act({ t: 'use' }); yield 4; } }
  let struck = false; const last = new Map<number, number>(); // whoever has been left alone longest is nearest to done
  for (let i = 0; i < 400 && running(m); i++) {
    m.look(); { const s = m.mem.has('shuttle', '', '', 0); if (s?.s === 'docked' && m.now - s.t > 105) break; } const p = b && m.here.filter((q) => !q.dead && !q.down && !q.out && !mate(m, q.name) && Math.hypot(q.x - b.x, q.y - b.y) < 2).sort((x, y) => (last.get(x.id) ?? 0) - (last.get(y.id) ?? 0) || dist(m, x.x, x.y) - dist(m, y.x, y.y))[0]; if (!p) { yield 8; continue; }
    if (dist(m, p.x, p.y) > 1.35) { yield* go(m, p.x, p.y, 1.1, true); m.look(); } if (fierce) m.strike({ t: 'hit', id: p.id, x: p.x, y: p.y }); else m.body.act({ t: 'verb', id: p.id, v: 'shove' }); struck ||= fierce; last.set(p.id, m.now + 1); yield 9 + m.r.int(5); m.f = m.body.feel(); if (m.f.hp >= 3) break;
  }
  if (struck) m.bloodyAt = m.now; m.orders = m.body.orders(); if (!running(m) || m.orders?.goals.every((g) => g.k !== 'hijack' || g.done)) { const h = active(m); if (h?.on && PROTOS[h.p]?.lit) { m.body.act({ t: 'use' }); yield 3; } yield* stow(m, false); } return true;
}
/** The speakers said somebody is at the trade desk's accounts. */
export function firewall(m: Mind, add: Add) {
  const f = running(m); if (!f || mine(m) || m.f.cuffed || m.f.hp >= 2.5 || m.body.kind === 'ai') return; const job = m.body.job, guards = /Security|Warden|Detective/.test(job), own = /Cargo|Quartermaster|Salvage/.test(job);
  const keen = (guards ? 55 : own ? 30 : /Captain|HeadOfPersonnel/.test(job) ? 10 : 0) + m.trait('bravery') * 0.4 + m.trait('loyalty') * 0.2; if (keen < 58) return;
  add({ id: 'firewall', name: 'Stop the break-in at the trade desk', score: guards ? 98 : 94, why: 'the speakers said so', cites: [f], kind: 'duty', urgent: true, run: (m) => part(m, 'Find what is doing it', (function* (): Task {
    if (m.area !== BAY && !(yield* goTo(m, BAY, true)) && (m.area as string) !== BAY) return false; m.look(); let b = m.mem.all(BEACON).find((q) => q.s & ON);
    if (!b) for (const k of m.plan.find(/./).filter((q) => q.area === BAY).slice(0, 3)) { yield* go(m, k.x, k.y, 1.6); m.look(); if ((b = m.mem.all(BEACON).find((q) => q.s & ON))) break; } if (!b || !(yield* go(m, b.x, b.y, 1.2, true))) return false;
    if (!m.body.act({ t: 'verb', id: b.id, v: 'unhijack' })) return false; m.tell(['heist.on'], {}, { ch: m.radio('Common'), quick: true }); for (const p of m.here) if (!p.dead && !cop.test(jobOf(m, p.name)) && !/Cargo|Quartermaster|Salvage/.test(jobOf(m, p.name)) && Math.hypot(p.x - b.x, p.y - b.y) < 6) m.mem.note('accuse', { who: p.name, what: 'the break-in at cargo', x: p.x, y: p.y, area: BAY, src: 'saw' }); yield* busy(m); m.look(); const now = m.mem.things.get(b.id); if (now && !(now.s & ON)) { m.count('firewalls'); if (yield* pick(m, now)) yield* stow(m, false); } return true;
  })()), cool: 4 });
}
