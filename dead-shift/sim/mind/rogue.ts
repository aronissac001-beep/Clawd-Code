// The AI that has stopped listening, when a stand-in runs it: a breaker box now and then between the
// usual rounds, and something worse once it can afford it. And the crew who go and unplug it.
import { aside } from '../rng.ts';
import { PROTOS } from '../content.ts';
import type { Offer } from './jobs.ts';
import type { Mind } from './mind.ts';
import { doorsOf, look, trap, wired } from './silicon.ts';
import { BLADE } from './sides.ts';
import { active, busy, dist, fetch, free, go, goTo, has, hold, part, pause, seeing, stow } from './tasks.ts';
import type { Task } from './tasks.ts';
import { cast, gift } from './visitors.ts';

/** What it saves up for, in order. */
const WISH = [['rogueLockdown', 'rogueDoom', 'rogueMend'], ['rogueMend', 'rogueOverload', 'rogueDoom'], ['rogueOverload', 'rogueLockdown', 'rogueDoom']];
const at = aside<Mind, number>('rogue.at');
export function scheming(m: Mind, add: Offer) {
  const o = m.orders!; if (m.now < m.plotAt || !m.f.power) return; if (m.now - m.checked > 6) { m.checked = m.now; m.orders = m.body.orders(); } if (!at.has(m)) at.set(m, m.now); const age = m.now - at.get(m)!, cite = m.mem.note('orders', { what: 'orders', src: 'read', by: 'nobody else', sure: 100 });
  const go_ = (id: string, score: number, run: (m: Mind) => Task, cool: number) => add({ id: `plot:${id}`, name: 'Think about something else', about: 'nobody', score, why: 'orders', cites: [cite], kind: 'plot', run: (m) => part(m, 'Think', run(m)), cool });
  if (m.f.hp >= 2 && cast(m, 'patch')) return; const next = WISH[m.body.id % WISH.length].find((id) => !m.got.includes(id)), s = o.shop.find((q) => q.id === next); if (next && s && s.cost <= o.tc && m.body.act({ t: 'buy', id: next })) { m.got.push(next); m.orders = m.body.orders(); }
  const ship = m.mem.has('shuttle', '', '', 1)?.s, late = ship === 'called' || age > 900 || m.f.hp >= 1; if (gift(m, 'doom')?.ready && late) go_('doom', 120, function* (m) { const ok = cast(m, 'doom'); yield 60; cast(m, 'lockdown'); return ok; }, 5);
  const box = m.plan.find(/^APC/).filter((a) => !m.missed.has(-a.k)).sort((a, b) => ((a.k * 31 + m.body.id) % 97) - ((b.k * 31 + m.body.id) % 97))[0]; if (box) go_('box', 72, function* (m) { m.missed.set(-box.k, m.now + 9999); const id = yield* wired(m, /^APC/, box); if (!id) return false; yield 8 + m.r.int(20); if (!m.body.act({ t: 'verb', id, v: 'ai:draw' })) return false; return yield* busy(m); }, 20 + m.r.int(35));
  const kill = o.goals.find((g) => g.k === 'kill' && !g.done); if (kill && (age > 500 || ship)) go_('kill', 70, function* (m) {
    if (!m.body.act({ t: 'eye', who: kill.who })) return false; m.f = m.body.feel(); yield 8; m.look(); const p = seeing(m, kill.who); if (!p || p.dead) return false;
    if (gift(m, 'overload')?.ready) { const t = m.mem.all(/^(Computer|Vending|Machine|Autolathe|Protolathe|ChemMaster|chem|Kitchen|SMES|Substation|Hydro|Seed)/i).filter((q) => Math.hypot(q.x - p.x, q.y - p.y) < 2.2)[0]; if (t && cast(m, 'overload', t.x, t.y)) return true; } if (gift(m, 'lockdown')?.ready && m.dice(0.3)) cast(m, 'lockdown'); return yield* trap(m, p.x, p.y);
  }, 75);
}

/** A countdown everybody has heard about, and a core that breaks like anything else. */
export function smash(m: Mind, add: Offer) {
  const f = m.mem.has('event', '', 'doom', 0), off = m.mem.has('event', '', 'doomOff', 0); if (!f || !f.area || (off && off.t >= f.t) || m.now - f.t > 420 || m.f.cuffed || m.body.kind || m.caretaker) return; const t = m.nature.trait, guard = /Security|Warden|Detective|Captain|Director|Engineer/.test(m.body.job), gun = has(m, /^Weapon/, (i) => !!PROTOS[i.p]?.gun && !/CHIMP|Taser/.test(i.p)), arms = gun || has(m, BLADE);
  if ((guard ? 34 : 0) + t.bravery * 0.7 + t.loyalty * 0.2 + (arms ? 18 : 0) - m.f.hp * 18 < 46) return;
  add({ id: 'smash', name: 'Break the AI core', about: 'nobody', score: 116, why: 'it will kill everybody', cites: [f], kind: 'safety', urgent: true, run: (m) => part(m, 'Break the core', (function* (): Task {
    if (!arms) { yield* fetch(m, BLADE, 'something heavy'); yield* stow(m, false); } for (const k of doorsOf(m, f.area)) { m.way.broken.add(k); m.way.forget(k); } if (!(yield* goTo(m, f.area, true)) && m.area !== f.area) return false; if (m.quiet(20)) m.tell(['ai.core'], {}, { ch: m.radio('Common'), quick: true });
    for (let i = 0; i < 80; i++) { m.look(); const c = m.here.find((p) => p.metal && m.crew.some((q) => q.n === p.name && q.j === 'StationAi')); if (!c || c.dead || m.f.hp >= 3) return true; const g = gun ? yield* hold(m, /^Weapon/, (q) => !!PROTOS[q.p]?.gun && q.v > 0) : null; if (!g && !(yield* hold(m, BLADE))) yield* free(m); const w = active(m); if (w && !w.on && PROTOS[w.p]?.lit) { m.body.act({ t: 'use' }); yield 4; } if (!g && dist(m, c.x, c.y) > 1.4 && !(yield* go(m, c.x, c.y, 1.2, true))) { yield* pause(m, 1); continue; } m.body.act({ t: 'hit', id: c.id, x: c.x, y: c.y }); yield 14 + m.r.int(5); } return true;
  })()), cool: 2 });
}
