// Cargo's day, and what the other departments want from it. All of it goes through the same consoles,
// crates and shuttle a player uses.
import { loader } from './exosuit.ts';
import rules from '../../content/ours/cargo.json' with { type: 'json' };
import { PROTOS } from '../content.ts';
import { duty, postOf } from './jobs.ts';
import type { Offer } from './jobs.ts';
import type { Mind } from './mind.ts';
import { hand } from './goals.ts';
import { T } from './types.ts';
import { busy, deptOf, dist, fetch, free, go, goTo, has, hold, lying, part, pick, place, reach, seeing, stow, stowAll } from './tasks.ts';
import type { Task } from './tasks.ts';
import type { Known } from './memory.ts';

const WANTS = rules.wants as Record<string, string[]>, DROP = rules.drop as Record<string, string>;
const DECK = 'supplyShuttle', CRATE = /^Crate/, acct = (m: Mind) => { const d = deptOf(m.body.job); return d in WANTS ? d : d === 'Command' ? 'Cargo' : 'Service'; };
const crates = (m: Mind, area: RegExp) => m.mem.all(CRATE).filter((t) => !m.missed.has(t.id) && area.test(m.placeOf(t.x, t.y))).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y));
const forget = (m: Mind) => { for (const k of ['unloaded', 'loaded']) { const f = m.mem.has('machine', '', k, 0); if (f) m.mem.drop(f); } };
const state = (m: Mind) => m.mem.has('machine', '', 'supply', 0);

export function freight(m: Mind, add: Offer) {
  const s = state(m), old = s ? m.now - s.t : 999, docked = s?.s === 'docked', boss = m.body.job === 'Quartermaster';
  if (old > (docked ? 45 : 75)) add({ id: 'cargodesk', name: 'Run the cargo desk', score: (boss ? 56 : 50) + Math.min(6, old / 60), why: s ? 'orders do not approve themselves' : 'somebody has to know what is on order', cites: [duty(m), s], run: (m) => part(m, 'Run the cargo desk', desk(m)), cool: 40 });
  if (docked && (s!.v ?? 0) > 0 && !m.mem.has('machine', '', 'unloaded', 0)) add({ id: 'unload', name: 'Unload the supply shuttle', score: 60, why: 'people are waiting for these', cites: [duty(m), s], run: (m) => part(m, 'Unload the shuttle', unload(m)), cool: 6 });
  if (docked && (s!.v ?? 0) > 0 && !m.mem.has('machine', '', 'unloaded', 0)) loader(m, add, (m) => { const t = labelled(m); return !t ? null : { id: t.id, x: t.x, y: t.y, to: m.plan.real(DROP[/\(for [^,]+, (\w+)\)/.exec(m.body.examine(t.id))?.[1] ?? 'Cargo'] ?? 'cargo') }; }, () => m.mem.note('machine', { what: 'unloaded', src: 'saw' }));
  if (docked && m.mem.has('machine', '', 'unloaded', 0)) { const junk = spare(m)[0]; if (junk) add({ id: 'sell', name: 'Load something to sell', score: 45, why: 'Head Office pays for crates, even sad ones', cites: [duty(m), s], run: (m) => part(m, 'Load something to sell', sell(m)), cool: 20 }); }
  const post = lying(m, /^(Letter|Package)Delivery$/, (t) => /^cargo$/.test(m.placeOf(t.x, t.y)))[0]; if (post && m.can('mail')) add({ id: 'mail', name: 'Collect the mail', score: 52, why: 'it has names on it', cites: [duty(m)], run: (m) => part(m, 'Collect the mail', collect(m)), cool: 30 });
  if (has(m, /^(Letter|Package)Delivery$/, (i) => !mine(m)(i)) && m.can('deliver')) add({ id: 'deliver', name: 'Deliver the mail', score: 54, why: 'cargo is paid for every letter opened', cites: [duty(m)], run: (m) => part(m, 'Deliver the mail', round(m)), cool: 25 });
  if (docked && m.mem.has('machine', '', 'unloaded', 0)) add({ id: 'bounty', name: 'Fill a bounty', score: 48, why: 'bounties pay better than anything', cites: [duty(m), s], run: (m) => part(m, 'Fill a bounty', bounty(m)), cool: 240 });
}
/** What everybody else does about cargo: ask for things, open what comes, and read their mail. */
export function customer(m: Mind, add: Offer) {
  const d = deptOf(m.body.job), letter = m.mem.has('waiting', m.body.name, 'mail', 0); if (letter && m.can('getmail')) add({ id: 'getmail', name: 'Fetch my mail', score: 49, why: 'there is something for me at cargo', cites: [letter], run: (m) => part(m, 'Fetch my mail', pickup(m)), cool: 90 });
  if (has(m, /^(Letter|Package)Delivery$/, mine(m))) add({ id: 'mymail', name: 'Open my mail', score: 57, why: 'it has my name on it', cites: [duty(m)], run: (m) => part(m, 'Open my mail', (function* (): Task { const it = yield* hold(m, /^(Letter|Package)Delivery$/, mine(m)); if (!it) return false; yield 10; const ok = m.body.act({ t: 'use' }); yield 6; yield* stowAll(m); return ok; })()), cool: 5 });
  const box = d in DROP && d !== 'Cargo' ? crates(m, new RegExp(`^${DROP[d]}$`)).find((t) => !(t.s & T.open) && dist(m, t.x, t.y) < 9 && m.body.examine(t.id).includes(`, ${d})`)) : undefined; if (box) add({ id: `unpack:${box.id}`, name: 'Open the crate we ordered', score: 50, why: 'cargo finally came through', cites: [duty(m)], run: (m) => part(m, 'Open the crate', (function* (): Task { if (!(yield* go(m, box.x, box.y, 1.3)) || !(yield* free(m))) return false; return m.body.act({ t: 'tap', id: box.id }); })()), cool: 60 });
  if (d !== 'Cargo' && WANTS[d] && m.now > 120 && !m.mem.has('asked', '', 'cargo', 0) && m.body.id % 3 === 0) add({ id: 'askcargo', name: 'Order something from cargo', score: 40 + m.trait('diligence') / 12, why: `${d.toLowerCase()} is running low`, cites: [duty(m)], run: (m) => part(m, 'Order from cargo', ask(m)), cool: 300 });
}
/** Was this noted in the last so many seconds? */
export const lately = (m: Mind, k: string, who: string, what: string, sec: number) => { const f = m.mem.has(k, who, what, 0); return !!f && m.now - f.t < sec; };
export function* ask(m: Mind, item = ''): Task {
  const at = m.plan.find(/^ComputerCargoOrders/).find((f) => m.placeOf(f.x, f.y) === 'cargoLobby') ?? m.plan.find(/^ComputerCargoOrders/)[0]; yield* free(m); const id = yield* reach(m, /^ComputerCargoOrders/, at); if (!id) return false; m.body.act({ t: 'tap', id }); yield 14; const p = m.body.panel(); if (p?.kind !== 'orders') return false;
  const what = item || m.r.pick(WANTS[acct(m)]), ok = m.body.act({ t: 'set', id, do: `ask:${what}`, v: 1, s: acct(m) }); yield 6; m.body.act({ t: 'close' }); if (ok) { m.mem.note('asked', { what: 'cargo', src: 'felt' }); m.tell(['cargo.ask'], { dept: acct(m).toLowerCase() }, { ch: 'Common' }); } return ok;
}
const consoleIn = (m: Mind, re: RegExp) => m.plan.find(re).find((f) => /^(cargo|qm)$/.test(m.placeOf(f.x, f.y)));
/** Approves what can be paid for, then sees to the shuttle. */
function* desk(m: Mind): Task {
  yield* free(m); let id = yield* reach(m, /^ComputerCargoOrders/, consoleIn(m, /^ComputerCargoOrders/)); if (!id) return false; m.body.act({ t: 'tap', id }); yield 14; let p = m.body.panel(); if (p?.kind !== 'orders' || !p.can) return false;
  const bank = { ...(p.bank as Record<string, number>) }; for (const o of p.orders as { no: number; ok: boolean; cost: number; acct: string }[]) if (!o.ok && bank[o.acct] >= o.cost) { if (m.body.act({ t: 'set', id, do: 'ok', v: o.no })) bank[o.acct] -= o.cost; yield 12; }
  // Nothing coming and money in the bank: buy something people always run out of.
  if (!(p.orders as unknown[]).length && bank.Cargo > 3500 && !lately(m, 'asked', '', 'stock', 480)) { m.body.act({ t: 'set', id, do: `ask:${m.r.pick(WANTS.Cargo)}`, v: 1, s: 'Cargo' }); m.mem.note('asked', { what: 'stock', src: 'felt' }); yield 10; }
  m.body.act({ t: 'close' }); id = yield* reach(m, /^ComputerShuttleCargo/, consoleIn(m, /^ComputerShuttleCargo/)); if (!id) return false; m.body.act({ t: 'tap', id }); yield 12; p = m.body.panel(); if (p?.kind !== 'supply') return false; const before = state(m), since = before?.s === p.ship ? before!.first : m.now;
  const loaded = !!m.mem.has('machine', '', 'unloaded', 0), sold = m.mem.has('machine', '', 'loaded', 0); let ship = p.ship as string;
  if (ship === 'away' && (p.waiting > 0 || m.now > 600)) { if (m.body.act({ t: 'set', id, do: 'fly' })) { ship = 'coming'; m.tell(['cargo.call'], {}, { ch: m.dept }); } forget(m); }
  else if (ship === 'docked' && (p.aboard === 0 || loaded) && (sold || p.waiting > 0 || m.now - since > 150)) { if (m.body.act({ t: 'set', id, do: 'fly' })) { ship = 'going'; m.tell(['cargo.sent'], {}, { ch: m.dept }); forget(m); } }
  m.mem.note('machine', { what: 'supply', s: ship, v: ship === 'docked' ? (p.aboard as number) : 0, src: 'saw' }); if (ship === 'docked' && p.aboard === 0) m.mem.note('machine', { what: 'unloaded', src: 'saw' }); yield 4; m.body.act({ t: 'close' }); return true;
}
/** Takes hold of a crate and walks it somewhere. */
function* drag(m: Mind, t: Known, area: string): Task {
  if (!(yield* go(m, t.x, t.y, 1.3)) || !(yield* free(m))) { m.missed.set(t.id, m.now); return false; } m.body.act({ t: 'verb', id: t.id, v: 'pull' }); yield 3; m.f = m.body.feel(); if (m.f.pulling !== t.id) { m.missed.set(t.id, m.now); return false; }
  const ok = yield* goTo(m, area, true); m.f = m.body.feel(); const still = m.f.pulling === t.id; if (m.f.pulling) m.body.act({ t: 'verb', id: m.f.pulling, v: 'pull' }); yield 3; m.look(); return ok && still;
}
const labelled = (m: Mind) => crates(m, /^supplyShuttle$/).find((q) => / \(for /.test(m.body.examine(q.id)));
function* unload(m: Mind): Task {
  if (!(yield* goTo(m, DECK))) return false; m.look(); const t = labelled(m); if (!t) { m.mem.note('machine', { what: 'unloaded', src: 'saw' }); return true; }
  const tag = /\(for ([^,]+), (\w+)\)/.exec(m.body.examine(t.id)), dept = tag?.[2] ?? 'Cargo', to = m.plan.real(DROP[dept] ?? 'cargo'); if (!(yield* drag(m, t, to))) { if (m.area === DECK) return false; yield* goTo(m, 'cargo'); return false; }
  m.done.push({ act: 'cargo', t: m.now }); m.pride = Math.min(100, m.pride + 4); if (tag && dept !== 'Cargo') m.tell(['cargo.here'], { who: tag[1], where: m.where(to) }, { ch: 'Common' }); return true;
}
/** Crates nobody will miss: empties and forgotten ones around cargo. */
const spare = (m: Mind) => crates(m, /^(cargo|cargoLobby|salvage|maintSW|maintS)$/).filter((t) => dist(m, t.x, t.y) > 9 || !/\((for|bounty) /.test(m.body.examine(t.id)) || !!(t.s & T.open));
function* sell(m: Mind): Task { for (const t of spare(m).slice(0, 2)) { if (t.s & T.open) { if (yield* go(m, t.x, t.y, 1.3)) { yield* free(m); m.body.act({ t: 'tap', id: t.id }); yield 4; } } if (yield* drag(m, t, DECK)) { m.mem.note('machine', { what: 'loaded', src: 'felt' }); yield* goTo(m, 'cargo'); return true; } } return false; }

// ---- mail -----------------------------------------------------------------------------------
const nameOn = (n?: string) => /\bfor ([^,]+),/.exec(n ?? '')?.[1] ?? '', mine = (m: Mind) => (i: { name?: string }) => nameOn(i.name) === m.body.name;
function* collect(m: Mind): Task { let n = 0; for (let i = 0; i < 4; i++) { const t = lying(m, /^(Letter|Package)Delivery$/, (q) => /^cargo$/.test(m.placeOf(q.x, q.y)))[0]; if (!t || !(yield* pick(m, t))) break; n++; yield* stow(m); } return n > 0; }
const isMail = /^(Letter|Package)Delivery$/, tried = (m: Mind, who: string) => lately(m, 'asked', who, 'mail', 400);
function* round(m: Mind): Task {
  const l = [...m.own.values(), ...m.f.hands].filter((i) => i && isMail.test(i.p) && !mine(m)(i)).sort((a, b) => Number(tried(m, nameOn(a!.name))) - Number(tried(m, nameOn(b!.name))))[0]; if (!l) return false; const who = nameOn(l.name), job = m.crew.find((c) => c.n === who)?.j ?? '', at = postOf(job)[0];
  // Hand it over if they are about, or look for them where they work. Once.
  if (!tried(m, who)) { m.mem.note('asked', { who, what: 'mail', src: 'felt' }); if (seeing(m, who) || lately(m, 'person', who, '', 90) || (at && m.way.enters(at) && (yield* goTo(m, at)))) { m.look(); if (seeing(m, who) || lately(m, 'person', who, '', 90)) if (yield* hand(m, who, l.id)) return true; } }
  // Otherwise it waits on the counter, and they are told so.
  if (!(yield* goTo(m, 'cargoLobby'))) return false; let n = 0; for (let i = 0; i < 6; i++) { const it = yield* hold(m, isMail, (q) => !mine(m)(q) && tried(m, nameOn(q.name))); if (!it) break; if (!(yield* place(m, ['cargoLobby']))) { m.body.act({ t: 'drop' }); } n++; m.tell(['mail.for'], { who: nameOn(it.name) }, { ch: 'Common' }); yield 40; } return n > 0;
}
/** Goes to reception for something with their name on it. */
function* pickup(m: Mind): Task { const f = m.mem.has('waiting', m.body.name, 'mail', 0); if (!(yield* goTo(m, 'cargoLobby'))) return false; m.look(); if (f) m.mem.drop(f); const t = lying(m, isMail, (q) => dist(m, q.x, q.y) < 10 && mine(m)({ name: m.body.examine(q.id) }))[0]; return !!t && !!(yield* pick(m, t)); }

// ---- bounties -------------------------------------------------------------------------------
type Want = [string, number, string[], string[]];
function* bounty(m: Mind): Task {
  yield* free(m); const id = yield* reach(m, /^ComputerCargoBounty/, consoleIn(m, /^ComputerCargoBounty/)); if (!id) return false; m.body.act({ t: 'tap', id }); yield 14; const p = m.body.panel(); if (p?.kind !== 'bounties') return false;
  const fits = (q: Want) => (t: { p: string }) => { const d = PROTOS[t.p]; return !!d?.item && (q[2].some((k) => d.tags?.includes(k)) || q[3].some((k) => d.comps?.includes(k))); }, open = /^(cargo|cargoLobby|salvage|hall|maint|bar|dorms|tools|lockers|library|arrivals|evac)/;
  const found = (q: Want) => lying(m, /./, (t) => fits(q)(t) && open.test(m.placeOf(t.x, t.y))); const job = (p.jobs as { no: number; want: Want[] }[]).find((j) => j.want.reduce((n, q) => n + q[1], 0) <= 8 && j.want.every((q) => found(q).reduce((n, t) => n + Math.max(1, t.n), 0) >= q[1])); if (!job) { m.body.act({ t: 'close' }); return true; }
  m.body.act({ t: 'set', id, do: 'print', v: job.no }); yield 8; m.body.act({ t: 'close' }); yield* stowAll(m); const box = crates(m, /^cargo$/)[0]; if (!box) return false; let got = 0;
  for (const q of job.want) for (let i = 0; i < q[1]; i++) { const t = found(q)[0]; if (!t || !(yield* pick(m, t))) return false; if (t.n > 1) i += t.n - 1; if (!(yield* go(m, box.x, box.y, 1.3))) return false; m.look(); if (!((m.mem.things.get(box.id)?.s ?? 0) & T.open)) { const it = m.f.hands[m.f.active]; yield* free(m); m.body.act({ t: 'tap', id: box.id }); yield 5; if (it) yield* hold(m, it.id); } m.body.act({ t: 'tap', id: box.id }); got++; yield 5; }
  yield* free(m); m.body.act({ t: 'tap', id: box.id }); yield* busy(m); const label = yield* fetch(m, /^PaperCargoBountyManifest$/, 'the label'); if (!label || !(yield* go(m, box.x, box.y, 1.3)) || !(yield* hold(m, label.id))) return false; m.body.act({ t: 'tap', id: box.id }); yield 5;
  const now = m.mem.things.get(box.id); if (!got || !now || !(yield* drag(m, now, DECK))) return false; m.mem.note('machine', { what: 'loaded', src: 'felt' }); m.done.push({ act: 'bounty', t: m.now }); m.tell(['cargo.bounty'], {}, { ch: m.dept }); yield* goTo(m, 'cargo'); return true;
}
