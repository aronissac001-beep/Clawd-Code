// How a pirate works a station: straight for whatever fetches a price, back to the boat with it, and
// away before anybody organised turns up. And what those in charge do when the message comes.
import { aside } from '../rng.ts';
import { PROTOS } from '../content.ts';
import type { Offer } from './jobs.ts';
import type { Mind } from './mind.ts';
import { BOAT, drag, helm, mill } from './raid.ts';
import { battle, foes } from './sides.ts';
import { dist, go, goTo, lying, part, pause, pick, reach, busy, stow, treatSelf } from './tasks.ts';
import type { Task } from './tasks.ts';

/** Cupboards worth the trouble, whatever is in them. */
const CHEST = /^Locker(Captain|HeadOf|Chief|Research|Quarter|Warden|Chem|Atmos|Engineer|Security|Medic|Paramedic|Salvage|Detective|Booze|Botanist|Science)/, FINE = /^(Weapon(Rifle|Shotgun|Laser|SubMachine|Sniper)|Medkit|AmeJar|SheetGold|SheetSilver|IngotGold|IngotSilver|MaterialDiamond|SheetPlasma)/;
interface Plan { from: number; drained: number; tried: Set<number>; gone: boolean; home: number }
const PLANS = aside<Mind, Plan>('pirates.PLANS');
const planned = (m: Mind): Plan => { let p = PLANS.get(m); if (!p) PLANS.set(m, (p = { from: m.now, drained: 0, tried: new Set(), gone: false, home: 0 })); return p; };
const berthed = (m: Mind) => { const g = m.plan.map.raid; return !!g && m.plan.gates.has(g.gate); };
const mates = (m: Mind) => (m.orders?.side?.mates ?? []).filter((n) => !m.mem.has('dead', n, '', 5));
/** The captain has the helm, or whoever is left does. */
const leads = (m: Mind) => { const l = [...mates(m), m.body.name].sort((a, b) => (/^Captain /.test(b) ? 1 : 0) - (/^Captain /.test(a) ? 1 : 0) || (a < b ? -1 : 1)); return l[0] === m.body.name; };

export function swag(m: Mind, add: Offer) {
  const p = planned(m), cite = m.mem.note('orders', { what: 'side', src: 'felt', sure: 100 }), go_ = (id: string, name: string, score: number, run: (m: Mind) => Task, cool = 1) => add({ id: `swag:${id}`, name, about: 'nobody', score, why: 'orders', cites: [cite], kind: 'plot', urgent: true, run: (m) => part(m, name, run(m)), cool });
  if (m.now - m.checked > 6) { m.checked = m.now; m.orders = m.body.orders(); } m.way.burgle = true;
  if (foes(m).length && m.f.hp < 3) go_('fight', 'See them off', 130, battle); if (m.f.hp >= 2 && !foes(m).length) go_('mend', 'Patch themselves up', 124, treatSelf, 25);
  if (!berthed(m)) { go_('wait', 'Wait', 90, function* (m) { if (p.gone || m.now - p.from < 25 || !leads(m)) { yield* mill(m); yield* pause(m, 4); return true; } return yield* helm(m, 'away'); }, 0); return; }
  if (m.now - p.from < 40 && m.area === BOAT) p.from = m.now - 40; const age = m.now - p.from, rich = m.orders?.goals.some((g) => g.item === 'loot' && g.done), ship = m.mem.has('shuttle', '', '', 1)?.s, thin = mates(m).length * 2 < (m.orders?.side?.mates.length ?? 0);
  if (rich || age > 780 || thin || ship === 'docked' || (m.f.hp >= 3 && age > 90)) { go_('leave', 'Get away with it', 112, leave, 0); return; }
  if (leads(m) && p.drained < 3) go_('drain', 'Empty the accounts', 101, drain, 15);
  go_('haul', 'Carry something off', 98, haul, 0);
}
function* leave(m: Mind): Task {
  const p = planned(m); if (m.f.pulling) { m.body.act({ t: 'verb', id: m.f.pulling, v: 'pull' }); yield 2; } if (m.area !== BOAT && !(yield* goTo(m, BOAT, true))) { yield* pause(m, 1); return false; } p.gone = true; p.home ||= m.now; m.look();
  if (!leads(m) && m.now - p.home < 60) { yield* pause(m, 3); return true; } for (let i = 0; i < 9; i++) { m.look(); const here = m.here.filter((q) => mates(m).includes(q.name) && m.placeOf(q.x, q.y) === BOAT).length; if (here >= mates(m).length) break; yield* pause(m, 5); } return yield* helm(m, 'docked');
}
function* drain(m: Mind): Task { const p = planned(m); p.drained++; const id = yield* reach(m, /^ComputerCargo/); if (!id) return false; if (!m.body.act({ t: 'verb', id, v: 'drain' })) return false; if (yield* busy(m)) p.drained = 9; return true; }
/** The nearest cupboard worth having, dragged home through whatever is in the way, and a few things off the shelves beside it. */
function* haul(m: Mind): Task {
  const p = planned(m), W = m.plan.w, l = m.plan.map.entities.map((e, i) => ({ e, i, x: e.x + 0.5, y: e.y + 0.5 })).filter((q) => CHEST.test(q.e.p) && !p.tried.has(q.i) && m.placeOf(q.x, q.y) !== BOAT).sort((a, b) => dist(m, a.x, a.y) + ((a.i * 7 + m.body.id * 5) % 23) - dist(m, b.x, b.y) - ((b.i * 7 + m.body.id * 5) % 23)), t = l[0]; if (!t) { yield* pause(m, 5); return false; } p.tried.add(t.i);
  if (!(yield* go(m, t.x, t.y, 1.5))) return false; m.look(); for (const f of lying(m, FINE).filter((q) => dist(m, q.x, q.y) < 6 && !!PROTOS[q.p]).slice(0, 2)) if (yield* pick(m, f)) yield* stow(m, false);
  const c = m.mem.all(CHEST).filter((q) => Math.hypot(q.x - t.x, q.y - t.y) < 3).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y))[0]; if (!c) return false;
  const deck = (m.plan.tiles.get(BOAT) ?? []).filter((k) => m.plan.base[k] === 1); if (!deck.length) return false; const k = m.r.pick(deck); return yield* drag(m, c, (k % W) + 0.5, Math.floor(k / W) + 0.5, 1.8);
}

// ---- those they asked -------------------------------------------------------------------------------
/** Pay, or tell everybody that nobody is paying. It depends on who is asked. */
export function barter(m: Mind, add: Offer) {
  if (!/^(Captain|HeadOfPersonnel|Quartermaster)$/.test(m.body.job)) return; const f = m.mem.has('event', '', 'ransom', 0); if (!f || m.now - f.t < 25 || m.now - f.t > 200 || m.mem.has('event', '', 'ransomPaid', 0) || !m.can('barter')) return;
  const soft = 100 - m.trait('bravery') * 0.6 - m.trait('temper') * 0.4 + (m.body.job === 'Quartermaster' ? -25 : 0); if (soft < 48) { if (m.body.job === 'Captain' && m.quiet(10)) { m.rest('barter', 999); m.tell(['pay.never'], {}, { ch: m.radio('Common') }); } return; }
  add({ id: 'barter', name: 'Pay the pirates', score: 88, why: 'it is only money', cites: [f], kind: 'duty', run: (m) => part(m, 'Pay the pirates', (function* (): Task { const id = yield* reach(m, /^ComputerComms/); if (!id) return false; m.body.act({ t: 'tap', id }); yield 14; const s = m.body.panel(); if (s?.kind !== 'comms' || !s.ok || !s.ransom || s.ransom.have < s.ransom.ask) { m.body.act({ t: 'close' }); m.rest('barter', 999); return false; } yield* pause(m, 3); const ok = m.body.act({ t: 'set', id, do: 'ransom' } as never); m.body.act({ t: 'close' }); if (ok) m.tell(['pay.pirates'], {}, { ch: m.radio('Common') }); return ok; })()), cool: 60 });
}
