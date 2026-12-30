// How things are done, from "cook something" down to single taps. Each task is a generator: it
// yields while it waits, returns true or false, and tries another way when a step fails.
import { letOut } from './locked.ts';
import { PROTOS, isTable } from '../content.ts';
import { wallKindOf } from '../map.ts';
import type { Mind } from './mind.ts';
import { craft } from './craft.ts';
import type { Known } from './memory.ts';
import type { Item, SeenPerson } from './types.ts';
import { T } from './types.ts';

export type Task<R = boolean> = Generator<number | void, R, void>;
type Test = (i: {name?: string;  p: string; v: number; n: number }) => boolean;

/** Names a part of the plan, so it can be shown and so a failure says where it failed. */
export function* part<R>(m: Mind, name: string, t: Task<R>): Task<R> { m.steps.push(name); const n = m.steps.length; try { const r = yield* t; if (!r) m.fell = m.fell ? `${name} < ${m.fell}` : name; return r; } finally { m.steps.length = Math.min(m.steps.length, n - 1); } }
export const dist = (m: Mind, x: number, y: number) => Math.hypot(m.f.x - x, m.f.y - y);

/** Walks to within reach of a spot. Doors that will not open, crates and fires all mean finding another way. */
export function* go(m: Mind, x: number, y: number, r = 1.3, run = false): Task {
  m.why = ''; let moved = 0; try { for (let i = 0; i < 5; i++) {
    m.f = m.body.feel(); if (m.f.busy) { yield 5; continue; }
    if (dist(m, x, y) <= r && m.way.clear(m.f.x, m.f.y, x, y)) return true;
    if (m.routed === m.t) yield 1; m.routed = m.t; // one route search a tick each, so a hard one never holds up the station
    const p = m.way.path(m.f.x, m.f.y, x, y, r, m.now, m.brave); if (!p || (m.why === 'stuck' && !moved)) { if (!p && (yield* shoulder(m))) continue; const c = moved ? 0 : yield* shift(m); if (c) { moved = c; m.why = ''; continue; } if (!p) return false; }
    if (m.f.seat && p.length) { m.body.act({ t: 'verb', id: m.f.seat, v: 'sit' }); yield 4; }
    if (!p.length) return true;
    m.route = p; m.run = run; m.arrived = false; while (m.route.length) yield 3; if (m.arrived) continue;
    if (m.f.zombie && /locked|dead|danger/.test(m.why)) { const W = m.plan.w, k = m.blockedBy, id = yield* doorAt(m, (k % W) + 0.5, Math.floor(k / W) + 0.5); if (id) { m.body.act({ t: 'tap', id }); yield* busy(m); yield 10; m.way.forget(k); } continue; }
    if (m.why === 'locked' && m.way.burgle && m.f.gifts.some((g) => /^(gloves|knock)$/.test(g.id))) { const W = m.plan.w, k = m.blockedBy, id = m.f.gifts.some((g) => g.id === 'gloves') ? 'gloves' : 'knock'; for (let j = 0; j < 60; j++) { m.f = m.body.feel(); if (m.f.gifts.find((g) => g.id === id)?.ready) break; yield 5; } m.body.act({ t: 'power', s: id, x: (k % W) + 0.5, y: Math.floor(k / W) + 0.5 }); yield 12; m.way.forget(k); m.way.broken.add(k); continue; }
    if (m.why === 'locked' && m.way.burgle) { const W = m.plan.w, k = m.blockedBy, [dx, dy] = [(k % W) + 0.5, Math.floor(k / W) + 0.5], c = (yield* hold(m, /^SyndicateJawsOfLife/)) ?? (yield* hold(m, /^(Xenoborg)?AccessBreaker/)); if (c && !m.body.kind && /^(raider|pirate)$/.test(m.orders?.side?.k ?? '') === false) for (let j = 0; j < 10 && m.here.some((p) => !p.dead && !p.out); j++) { yield 30; m.look(); } if (c) { const id = yield* doorAt(m, dx, dy); if (id) { m.body.act({ t: 'tap', id }); yield* busy(m); yield 14; m.way.forget(k); m.way.broken.add(k); yield* stow(m, false); } } }
    // Forcing a shutter lets the air out for everybody: only to get out of bad air, or dressed for it.
    if (m.why === 'dead' || (m.why === 'danger' && (m.f.alerts.some((a) => /lowpressure2|breath|swelter|fire/.test(a)) /* thin air is better than whatever is behind a shut firelock */ || (m.brave && (m.way.mending || dressed(m) || m.mem.has('shuttle', '', '', 1)?.s === 'docked'))))) yield* force(m);
    yield 4;
  }
  m.f = m.body.feel(); return dist(m, x, y) <= r + 0.2; } finally { if (moved && m.body.feel().pulling === moved) m.body.act({ t: 'verb', id: moved, v: 'pull' }); }
}
/** Whatever door they were just stopped by, with a crowbar if they have one and by hand if not. */
function* force(m: Mind): Task<void> {
  const W = m.plan.w, k = m.blockedBy; if (m.plan.base[k] !== 3 && !m.plan.shutters.has(k)) return; const c = yield* hold(m, /^(Crowbar|JawsOfLife)/), id = yield* doorAt(m, (k % W) + 0.5, Math.floor(k / W) + 0.5); if (!id) return m.way.forget(k);
  // With power on it and nothing to lever it with it will never give, so remember that and look for another way while there is time.
  if (!c && !m.body.access.includes('Engineering')) { if (m.body.act({ t: 'verb', id, v: 'force' })) { m.way.forget(k); yield* busy(m, 420); yield 12; } else m.way.sealed.delete(k); return; }
  m.way.forget(k); m.body.act({ t: 'tap', id }); yield* busy(m, 420); yield 12;
}
/** Hemmed in by a crate: lean on it until it moves. */
function* shoulder(m: Mind): Task {
  m.look(); const W = m.plan.w, x = Math.floor(m.f.x), y = Math.floor(m.f.y), c = m.mem.all(/Crate|Canister|(Water|Fuel)Tank/).find((t) => Math.abs(Math.floor(t.x) - x) + Math.abs(Math.floor(t.y) - y) === 1 && !(t.s & T.open)); if (!c || m.f.pulling) return false;
  const ox = Math.floor(c.x) - x, oy = Math.floor(c.y) - y, k = (y + oy) * W + x + ox; if (m.way.cost(k + oy * W + ox, m.now) !== 1) return false; const lx = ox ? m.f.x : x + 0.5, ly = oy ? m.f.y : y + 0.5; m.route = [];
  for (let i = 0; i < 24; i++) { m.f = m.body.feel(); const sx = ox || Math.max(-1, Math.min(1, (lx - m.f.x) * 4)), sy = oy || Math.max(-1, Math.min(1, (ly - m.f.y) * 4)); m.body.walk(Math.round(sx * 127), Math.round(sy * 127), false); yield 1; if ((ox ? Math.floor(m.f.x) - x : Math.floor(m.f.y) - y) !== 0) break; }
  m.body.walk(0, 0, false); m.way.forget(k); m.look(); return !m.mem.all(/Crate|Canister|Tank/).some((t) => t.id === c.id && Math.floor(t.x) === x + ox && Math.floor(t.y) === y + oy);
}
/** A crate in the way: take hold of it, so there is room to get past, and let go on the other side. */
function* shift(m: Mind): Task<number> {
  if (m.body.feel().pulling) return 0; m.look(); const c = m.mem.all(/^Crate/).filter((t) => dist(m, t.x, t.y) < 1.75 && !(t.s & T.open)).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y))[0]; if (!c || !(yield* free(m))) return 0;
  m.body.act({ t: 'verb', id: c.id, v: 'pull' }); yield 3; m.f = m.body.feel(); if (m.f.pulling !== c.id) return 0; m.way.forget(Math.floor(c.y) * m.plan.w + Math.floor(c.x)); return c.id;
}
export const dressed = (m: Mind) => /Hardsuit|SuitEmergency|SuitSpaceNinja/.test(m.f.worn.outer?.p ?? '') && m.f.alerts.includes('internals');
/** Doors are not in what they track, so they look at the one in front of them. */
function* doorAt(m: Mind, x: number, y: number): Task<number> { yield 2; return m.body.door(x, y); }
export function* goTo(m: Mind, area: string, run = false): Task {
  if (area === 'raider' && !/^(raider|xeno|pirate)$/.test(m.orders?.side?.k ?? '')) return false; area = m.plan.real(area); const t = m.plan.tiles.get(area); if (!t || (!m.brave && m.area !== area && m.mem.of('fire', 30).some((f) => f.area === area && m.now - f.t < 120))) return false; if (m.area === area && !run) return true;
  for (let i = 0; i < 4; i++) { const k = m.r.pick(t); if (m.way.risky(k, m.now)) continue; if (yield* go(m, (k % m.plan.w) + 0.5, Math.floor(k / m.plan.w) + 0.5, 0.7, run)) return true; if (m.why === 'locked') return false; }
  return false;
}
/** Out of here, by the shortest way to somewhere the air is thought to be good. */
export function* away(m: Mind): Task {
  for (let i = 0; i < 7; i++) {
    m.f = m.body.feel(); if (m.routed === m.t) yield 1; m.routed = m.t; const A = m.plan.map.area, ids = m.plan.map.areas, good = (k: number) => { const a = A[k]; return !!a && !m.way.hot.has(a) && !m.way.thin.has(a) && !ids[a - 1].maint && !/^(engine|crystal|solar|yard|pod)/.test(ids[a - 1].id) && m.plan.base[k] === 1 && !m.way.risky(k, m.now); };
    const p = m.way.path(m.f.x, m.f.y, 0, 0, 0, m.now, false, good) ?? m.way.path(m.f.x, m.f.y, 0, 0, 0, m.now, true, good); /* through the flames, if there is no other way */ if (!p) { if (m.area && !m.way.enters(m.area) && !m.body.kind && (yield* letOut(m))) continue; yield* pause(m, 5); return false; }
    m.route = p.concat(); m.run = true; m.arrived = !p.length; while (m.route.length) yield 3; if (!m.arrived) { if (/dead|danger/.test(m.why)) yield* force(m); yield 3; continue; }
    yield 14; m.f = m.body.feel(); if (!m.f.alerts.some((a) => /breath|lowpress|toxin|swelter|bitter/.test(a))) return true; m.look();
  }
  return false;
}
export function* busy(m: Mind, most = 700): Task { yield 2; for (let i = 0; i < most; i += 4) { m.f = m.body.feel(); if (!m.f.busy) return true; yield 4; } return false; }
export function* pause(m: Mind, sec: number): Task { const end = m.now + sec; while (m.now < end) yield Math.max(1, Math.min(20, Math.round((end - m.now) * 20))); return true; }
/** People are not instant: they look, think and reach. Handier people are quicker. */
export function* beat(m: Mind): Task { yield Math.round(5 + (100 - m.trait('competence')) / 14 + m.r.int(6)); return true; }

// ---- hands and pockets ----------------------------------------------------------------
export const active = (m: Mind): Item | null => { const i = m.f.hands[m.f.active]; return i && !stump(i) ? i : null; };
/** What is there instead of an arm. */
export const stump = (i: Item | null | undefined) => i?.p === 'Stump';
/** Makes sure one hand is empty and is the one in use. */
export function* free(m: Mind): Task {
  m.f = m.body.feel(); if (m.f.pulling) { m.body.act({ t: 'verb', id: m.f.pulling, v: 'pull' }); yield 2; m.f = m.body.feel(); }
  if (!active(m)) return true; const other = (1 - m.f.active) as 0 | 1; if (!m.f.hands[other]) { m.body.act({ t: 'hand', i: other }); m.f = m.body.feel(); return !active(m); }
  yield* stow(m); m.f = m.body.feel(); if (active(m)) { m.body.act({ t: 'drop' }); yield 2; } m.f = m.body.feel(); return !active(m);
}
/** Puts what is in use away in the backpack, or on the belt, or down. */
export function* stow(m: Mind, dropIt = true): Task {
  m.f = m.body.feel(); const i = active(m); if (!i) return true; const mine = (p: string) => !!m.orders?.goals.some((g) => g.item === p) || m.got.includes(p) || (m.got.length > 0 && PROTOS[p]?.contraband?.level === 'Syndicate'), prize = mine(i.p); if (prize) dropIt = false; const bag = [m.f.worn.belt, m.f.worn.back].filter((b): b is Item => !!b && !!PROTOS[b.p]?.storage);
  if (PROTOS[i.p]?.gun && PROTOS[i.p].clothing?.slots.includes('suitstorage') && m.f.worn.outer && !m.f.worn.suitstorage && m.body.act({ t: 'move', id: i.id, to: { k: 'slot', s: 'suitstorage' } })) { yield 4; return true; }
  if (!/Trash$|^Eggshells|^TrashBanana/.test(i.p) || !dropIt) for (const b of bag) if (m.body.act({ t: 'move', id: i.id, to: { k: 'store', id: b.id } })) { m.own.set(i.id, { ...i, in: b.id }); yield 4; return true; }
  // What they were sent to steal, or bought for it, goes in a pocket if the bag is full, and nowhere else.
  if (prize) for (const s of ['pocket1', 'pocket2']) { const old = m.f.worn[s]; if (old && mine(old.p)) continue; if (old) { m.body.act({ t: 'move', id: old.id, to: { k: 'floor', x: m.f.x, y: m.f.y } }); yield 3; } if (m.body.act({ t: 'move', id: i.id, to: { k: 'slot', s } })) { yield 4; return true; } }
  if (!dropIt) return false; m.body.act({ t: 'drop' }); yield 3; return true;
}
/** Throws out food and rubbish until there is space for something that matters. */
export function* makeRoom(m: Mind, n = 5): Task { m.rummage(); for (const i of [...m.own.values()].filter((q) => /^(Food|Drink|Trash|Paper|Eggshells|Cig|Lighter|Book)|Seeds$/.test(q.p)).slice(0, n)) { yield* free(m); if (!(yield* hold(m, i.id))) continue; m.body.act({ t: 'drop' }); m.own.delete(i.id); yield 3; } return true; }
export function* stowAll(m: Mind): Task { for (let k = 0; k < 2; k++) { m.f = m.body.feel(); if (!m.f.hands[k] || stump(m.f.hands[k])) continue; m.body.act({ t: 'hand', i: k as 0 | 1 }); yield 2; yield* stow(m); } return true; }
/** Gets something they already have on them into the hand in use. */
export function* hold(m: Mind, want: RegExp | number, ok: Test = () => true): Task<Item | null> {
  const fits = (i: Item | null | undefined): i is Item => !!i && (typeof want === 'number' ? i.id === want : want.test(i.p) && ok(i)); m.f = m.body.feel();
  for (const i of [m.f.active, 1 - m.f.active]) if (fits(m.f.hands[i])) { if (i !== m.f.active) { m.body.act({ t: 'hand', i: i as 0 | 1 }); yield 3; } m.f = m.body.feel(); return active(m); }
  let hit: Item | undefined = Object.entries(m.f.worn).filter(([s]) => /pocket|belt|suitst|neck|back/.test(s)).map(([, i]) => i).find(fits);
  if (!hit) { if (!m.searched) { m.rummage(); yield 10; } hit = [...m.own.values()].find(fits); } if (!hit) return null;
  const id = hit.id, box = m.own.get(id)?.in; yield* free(m); if (box && ![m.f.worn.back?.id, m.f.worn.belt?.id].includes(box)) m.body.open(box);
  m.body.act({ t: 'move', id, to: { k: 'hand', i: m.f.active } }); yield 5; m.f = m.body.feel(); if (active(m)?.id === id) { m.own.delete(id); return active(m); }
  m.own.delete(id); m.searched = false; return null;
}
export const has = (m: Mind, re: RegExp, ok: Test = () => true) => m.f.hands.some((i) => i && re.test(i.p) && ok(i)) || [...m.own.values()].some((i) => re.test(i.p) && ok(i)) || Object.values(m.f.worn).some((i) => re.test(i.p) && ok(i));

/** Would they help themselves to something lying there? Depends whose room it is, and who they are. */
export function fair(m: Mind, x: number, y: number): boolean {
  const a = m.placeOf(x, y); if (!a) return true; const d = m.plan.dept(a), mine = m.nature && deptOf(m.body.job); if (m.plan.maint(a) || d === mine || /^(hall|bar|arrivals|lockers|evac|dorms|tools|meeting|medLobby|engLobby|cargoLobby|kitchen|library|chapel)/.test(a)) return true;
  return m.trait('honesty') < 25 || (m.stress > 60 && m.trait('honesty') < 80);
}
export const deptOf = (job: string) => (/Security|Warden|Detective/.test(job) ? 'Security' : /Engineer|Atmos|Technical/.test(job) ? 'Engineering' : /Medical|Chemist|Paramedic|Psych/.test(job) ? 'Medical' : /Scien|Research/.test(job) ? 'Science' : /Cargo|Quarter|Salvage/.test(job) ? 'Cargo' : /Captain|Personnel/.test(job) ? 'Command' : /Chef|Bartend|Botan|Janitor|Chaplain|Librar|Clown|Mime|Music|Report|Lawyer|Service/.test(job) ? 'Service' : 'Civilian');

/** Lying about somewhere they know of, nearest first. */
export const lying = (m: Mind, re: RegExp, ok: (t: Known) => boolean = () => true) => m.mem.all(re).filter((t) => !(t.s & T.taken) && !m.missed.has(t.id) && PROTOS[t.p]?.item && ok(t)).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y));
/** Picks up one thing they have seen. */
export function* pick(m: Mind, t: Known): Task<Item | null> {
  if (!(yield* go(m, t.x, t.y, 1.25)) && !(yield* go(m, t.x, t.y, 1.42))) { m.missed.set(t.id, m.now); return null; } if (!(yield* free(m))) return null; if (!m.mem.things.has(t.id)) return null;
  yield* beat(m); m.body.act({ t: 'tap', id: t.id }); yield 4; m.f = m.body.feel(); m.look(); const got = active(m); if (got?.id === t.id) return got; m.missed.set(t.id, m.now); return null;
}
/** Finds a thing: on them, lying about, or from the shop, locker or kit that should have it. */
export function* fetch(m: Mind, re: RegExp, name: string, o: { ok?: Test; near?: (t: Known) => boolean; shops?: RegExp } = {}): Task<Item | null> { return yield* part(m, `Fetch ${name}`, fetching(m, re, o)); }
function* fetching(m: Mind, re: RegExp, o: { ok?: Test; near?: (t: Known) => boolean; shops?: RegExp }): Task<Item | null> {
  const got = yield* hold(m, re, o.ok); if (got) return got;
  for (const t of lying(m, re, (t) => (o.ok?.(t) ?? true) && (o.near?.(t) ?? true) && fair(m, t.x, t.y)).slice(0, 3)) { if (dist(m, t.x, t.y) > 45) break; const i = yield* pick(m, t); if (i) return i; }
  // Rods and tiles are two bends in a sheet of steel: with some in the bag there is nothing to look for.
  if (!o.shops && ['PartRodMetal', 'FloorTileItemSteel'].some((p) => re.test(p)) && has(m, /^SheetSteel/)) { const i = yield* craft(m, re, o.ok); if (i) return i; }
  const open = (f: { p: string; k: number }) => { const r = PROTOS[f.p]?.reader; return !r?.length || r.some((s) => s.every((a) => m.body.access.includes(a))); };
  const src = m.plan.sources(re).filter((f) => open(f) && !m.missed.has(-f.k) && (!o.shops || o.shops.test(f.p)) && fair(m, f.x, f.y)).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y));
  for (const f of src.slice(0, 4)) { const i = yield* part(m, `Look in the ${PROTOS[f.p].name}`, search(m, f, re, o.ok)); if (i) return i; m.missed.set(-f.k, m.now); }
  return o.shops ? null : yield* craft(m, re, o.ok);
}
const at = (t: { x: number; y: number }, f: { x: number; y: number }) => Math.abs(t.x - f.x) < 0.6 && Math.abs(t.y - f.y) < 0.6;
function* search(m: Mind, f: { p: string; x: number; y: number }, re: RegExp, ok: Test = () => true): Task<Item | null> {
  if (!(yield* go(m, f.x, f.y, 1.3))) return null; m.look(); const it = [...m.mem.all(new RegExp(`^${f.p}$`))].find((t) => at(t, f)); if (!it) return null; const d = PROTOS[f.p]; yield* beat(m);
  if (d.vending) {
    if (it.s & T.dark) return null; yield* free(m); const list = m.body.open(it.id); const pickOne = list?.filter((i) => i.n > 0 && re.test(i.p)); if (!pickOne?.length) return null; const p = m.r.pick(pickOne).p;
    m.body.act({ t: 'vend', id: it.id, item: p }); yield 24; m.body.act({ t: 'close' }); m.f = m.body.feel(); return active(m)?.p === p ? active(m) : null;
  }
  if (d.locker) {
    if (!(it.s & T.open)) { m.body.act({ t: 'verb', id: it.id, v: 'locker' }); yield 8; m.look(); }
    const loose = lying(m, re, (t) => at(t, f) && ok(t))[0]; let got = loose ? yield* pick(m, loose) : null;
    if (!got) for (const box of lying(m, /./, (t) => at(t, f) && !!PROTOS[t.p]?.storage)) { got = yield* take(m, box.id, re, ok); if (got) break; }
    if (m.trait('diligence') > 35 && !(m.stress > 60)) { m.body.act({ t: 'verb', id: it.id, v: 'locker' }); yield 6; } return got;
  }
  return d.storage ? yield* take(m, it.id, re, ok) : null;
}
/** Takes something out of a box within reach. */
export function* take(m: Mind, box: number, re: RegExp, ok: Test = () => true): Task<Item | null> {
  yield* free(m); const i = m.body.open(box)?.find((q) => re.test(q.p) && ok(q)); if (!i) return null; yield 6; m.body.act({ t: 'move', id: i.id, to: { k: 'hand', i: m.f.active } }); yield 3; m.body.act({ t: 'close' }); m.f = m.body.feel(); return active(m)?.id === i.id ? active(m) : null;
}
/** Taps a fixture they know the place of, going to it first. Returns its id. */
export function* reach(m: Mind, re: RegExp, near?: { x: number; y: number }): Task<number> {
  const c = near ?? { x: m.f.x, y: m.f.y }; for (const f of m.plan.find(re).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y)).slice(0, 3)) {
    if (!(yield* go(m, f.x, f.y, 1.3)) && !(yield* go(m, f.x, f.y, 1.75))) continue; m.look(); const t = m.mem.all(re).find((q) => at(q, f)); if (t) { yield* beat(m); return t.id; }
  } return 0;
}
/** Reads a crew monitor: who is down and, for uniforms set to say so, where everybody is. */
export function* monitor(m: Mind): Task {
  const own = yield* hold(m, /^HandheldCrewMonitor/), id = own ? own.id : yield* reach(m, /^ComputerCrewMonitoring/); if (!id) return false; m.body.act(own ? { t: 'use' } : { t: 'tap', id }); yield* pause(m, 2); const p = m.body.panel(); if (p?.kind !== 'crew') return false;
  for (const q of p.l as { n: string; s: string; a: string; x?: number; y?: number }[]) { if (q.n === 'Unknown' || q.n === m.body.name) continue; const at = { area: q.a === 'space' ? '' : q.a, x: q.x ?? 0, y: q.y ?? 0 }; if (q.s === 'dead' || q.s === 'out') { if (q.a) m.mem.note(q.s === 'dead' ? 'dead' : 'hurt', { who: q.n, s: q.s, src: 'read', ...at }); } else if (at.area) m.mem.note('person', { who: q.n, src: 'read', ...at }); }
  m.body.act({ t: 'close' }); if (own) yield* stow(m, false); return true;
}
/** Puts the thing in hand on a table in one of these rooms. */
export function* place(m: Mind, areas: string[]): Task {
  const spots = m.plan.fixtures.filter((f) => areas.includes(f.area) && isTable(PROTOS[f.p])), full = (f: { x: number; y: number }) => m.mem.all(/./).filter((t) => PROTOS[t.p]?.item && at(t, f)).length;
  const f = spots.sort((a, b) => full(a) - full(b) + (dist(m, a.x, a.y) - dist(m, b.x, b.y)) / 12)[0]; if (!f || !(yield* go(m, f.x, f.y, 1.3))) return false; m.f = m.body.feel(); if (!active(m)) return false; m.look();
  const t = m.mem.all(new RegExp(`^${f.p}$`)).find((q) => at(q, f)); return !!t && m.body.act({ t: 'verb', id: t.id, v: 'place' });
}

// ---- people ----------------------------------------------------------------------------
export const seeing = (m: Mind, name: string): SeenPerson | undefined => m.here.find((p) => p.name === name);
/** Goes to somebody, wherever they were last known to be, and keeps up if they move. */
export function* find(m: Mind, name: string, r = 1.4, run = false): Task {
  for (let i = 0; i < 6; i++) {
    m.look(); const p = seeing(m, name); if (p) { if (Math.hypot(p.x - m.f.x, p.y - m.f.y) <= r && m.way.clear(m.f.x, m.f.y, p.x, p.y)) return true; if (!(yield* go(m, p.x, p.y, r, run))) { if (i > 3) return false; yield 15; } continue; }
    const f = m.mem.of('hurt', 5).concat(m.mem.of('person', 5), m.mem.of('dead', 5)).find((q) => q.who === name); if (!f) return false; if (f.x) { if (!(yield* go(m, f.x, f.y, 2, run))) return false; } else if (!(yield* goTo(m, f.area, run))) return false; m.look(); if (!seeing(m, name)) { m.mem.drop(f); if (i > 2) return false; }
  }
  return !!seeing(m, name);
}

// ---- needs -------------------------------------------------------------------------------
const MEAL = /^Food(?!.*(Trash|Dough|Batter|Condiment|Shaker|Plate|Box|Container|Bowl|Meat$|Kebab|Mold|Raw|Egg|Butter$|Packet.*Empty))/;
export const MEALS = MEAL;
export const nice = (m: Mind) => (t: { p: string; v: number }) => t.v > 0 && !/^FoodMeat(?!.*Cooked)/.test(t.p) && (!!PROTOS[t.p]?.food || t.v > 0) && !(m.nature.has('sweet') && m.dice(0.2) && /Bread/.test(t.p));
export function* eat(m: Mind): Task {
  const food = yield* fetch(m, MEAL, 'something to eat', { ok: nice(m), shops: /Snack|Donut/ }); if (!food) { m.tell(['wantfood'], {}, { ch: m.radio('Service', 'Common') }); m.appetite = m.now + 120; return false; }
  return yield* consume(m, food, 'eat');
}
export function* drink(m: Mind, re = /^Drink(?!.*(Empty|Trash|GlassShot))/): Task {
  const dry = m.nature.has('dry'), cup = yield* fetch(m, re, 'something to drink', { ok: (t) => t.v > 0 && !(dry && /Beer|Wine|Whisk|Vodka|Ale|Rum|Gin/.test(t.p)), shops: /Cola|Coffee/ });
  if (cup) return yield* consume(m, cup, 'drink');
  const glass = yield* hold(m, /^Drink(Glass|Mug)/); if (glass) { const s = yield* reach(m, /^(Sink|WaterCooler)/); if (s) { m.body.act({ t: 'tap', id: s }); yield 4; return yield* consume(m, glass, 'drink'); } }
  m.thirst = m.now + 120; return false;
}
/** One particular treat, if they know where to get it. */
export function* consumeAny(m: Mind, how: 'eat' | 'drink', re: RegExp): Task { const i = yield* fetch(m, re, how === 'eat' ? 'a treat' : 'the usual', { ok: (t) => t.v > 0, shops: /Snack|Donut|Cola|Coffee/ }); return i ? yield* consume(m, i, how) : false; }
/** Dressings on their own wounds, going by what they can feel. */
export function* treatSelf(m: Mind): Task {
  let n = 0; for (let i = 0; i < 6; i++) { m.f = m.body.feel(); if (m.f.hp < 1) break; const text = m.body.examine(m.body.id), want = /bleeding/.test(text) ? /^Gauze$/ : /burn/.test(text) ? /^Ointment$/ : /bruis|broken|cuts|wounds/.test(text) ? /^Brutepack$/ : null; if (!want) break; const it = (yield* hold(m, want)) ?? (/Medical|Paramedic/.test(m.body.job) ? yield* fetch(m, want, 'a dressing') : null); if (!it) break; if (!m.body.act({ t: 'tap', id: m.body.id })) break; yield* busy(m, 1200); n++; }
  yield* stowAll(m); return n > 0;
}
function* consume(m: Mind, i: Item, how: 'eat' | 'drink'): Task {
  if (m.f.worn.mask && !m.f.alerts.includes('internals') && /Mask(Breath|Gas|Sterile)/.test(m.f.worn.mask.p)) { const id = m.f.worn.mask.id, bag = m.f.worn.back; if (bag && m.body.act({ t: 'move', id, to: { k: 'store', id: bag.id } })) m.own.set(id, { ...m.f.worn.mask, in: bag.id }); yield 4; }
  if (m.dice(0.45)) { const s = seat(m); if (s) yield* go(m, s.x, s.y, 0.5); } if (!(yield* hold(m, i.id))) return false;
  m.body.act({ t: 'use' }); yield* busy(m, 900); m.f = m.body.feel(); if (how === 'eat') m.appetite = m.now + m.r.range(700, 1100) / Math.max(0.5, m.nature.weight('eat')); else m.thirst = m.now + m.r.range(420, 800); m.done.push({ act: how, t: m.now });
  const line = m.nature.lines(how); if (line.length && m.dice(0.3)) m.tell([], {}, { extra: line }); return yield* tidyHand(m);
}
/** What to do with a wrapper or an empty cup: a bin if they can be bothered. */
export function* tidyHand(m: Mind): Task {
  m.f = m.body.feel(); const i = active(m); if (!i) return true; if (/Glass|Mug/.test(i.p)) { if (/^(bar|kitchen|hall)/.test(m.area) && (yield* place(m, ['bar']))) return true; m.body.act({ t: 'drop' }); return true; }
  if (m.trait('diligence') + m.trait('honesty') > 110) { const b = m.plan.find(/^DisposalUnit/).sort((a, c) => dist(m, a.x, a.y) - dist(m, c.x, c.y)).find((f) => dist(m, f.x, f.y) < 16 && m.way.path(m.f.x, m.f.y, f.x, f.y, 1.3, m.now)); if (b) { const id = yield* reach(m, /^DisposalUnit/, b); if (id) { m.body.act({ t: 'tap', id }); yield 3; return true; } } }
  m.body.act({ t: 'drop' }); yield 2; return true;
}
const SOCIAL = /^(bar|hall|library|dorms|chapel|arrivals|lockers|meeting|secLobby|medLobby|engLobby|cargoLobby|evac)/;
/** A free seat nearby that they can see or know of. */
export function seat(m: Mind, area = /./) { const used = m.here.filter((p) => p.seated); return m.plan.fixtures.filter((f) => PROTOS[f.p]?.seat && !PROTOS[f.p].seat!.lying && area.test(f.area) && dist(m, f.x, f.y) < 14 && !used.some((p) => at(p, f))).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y) + m.r.range(-3, 3))[0]; }
export function* sit(m: Mind, area = SOCIAL): Task { const s = seat(m, area); if (!s || !(yield* go(m, s.x, s.y, 1.1))) return false; m.look(); const t = m.mem.all(new RegExp(`^${s.p}$`)).find((q) => Math.hypot(q.x - s.x, q.y - s.y) < 0.7); return !!t && m.body.act({ t: 'verb', id: t.id, v: 'sit' }); }

// ---- repairs --------------------------------------------------------------------------------
/** What they are about to cut in one hand, and the other hand empty to take the pieces. */
export function* spare(m: Mind, re: RegExp): Task { m.f = m.body.feel(); if (m.f.hands[1 - m.f.active] && !stump(m.f.hands[1 - m.f.active])) { m.body.act({ t: 'hand', i: (1 - m.f.active) as 0 | 1 }); yield 3; yield* stow(m); } return !!(yield* hold(m, re)); }
/** Why a job stopped, for whoever asks. */
const short = (m: Mind, why: string) => { m.fell ||= why; return false; };
/** Puts one tile back the way the plan has it. */
export function* mendTile(m: Mind, k: number): Task {
  const map = m.plan.map, W = m.plan.w, x = (k % W) + 0.5, y = Math.floor(k / W) + 0.5, want = map.walls[map.wall[k] - 1] ?? '', kind = wallKindOf(want || undefined);
  for (let i = 0; i < 9; i++) {
    const t = m.mem.tiles.get(k), floor = t ? t.floor : 'x', wall = t ? t.wall : want, now = wallKindOf(wall || undefined); let re: RegExp, name: string, build = '';
    if (map.floor[k] && !floor) { re = /^PartRodMetal/; name = 'metal rods'; build = 'lattice'; } else if (map.floor[k] && floor === 'Lattice') { re = /^FloorTileItemSteel/; name = 'floor tiles'; }
    else if (kind === 1 && wall === 'ReinforcedGirder') { re = /^Wirecutter/; name = 'wirecutters'; } // the heavy plate has to come off before steel will do
    else if (kind === 1 && now !== 1) { re = /^SheetSteel/; name = 'steel'; build = now === 3 && /Girder/.test(wall) ? '' : 'girder'; } else if (kind === 2 && now !== 2) { re = /^Sheet(R)?Glass/; name = 'glass'; build = 'window'; } else return true;
    if (build === 'girder' && wall) return short(m, `a ${wall} is in the way`);
    let mat: Item | null = null;
    if (name === 'floor tiles') { mat = yield* hold(m, re); if (!mat) { const s = yield* fetch(m, /^SheetSteel/, 'steel'); if (!s) return short(m, 'no steel'); if (!(yield* spare(m, /^SheetSteel/))) return short(m, 'hands full'); m.body.act({ t: 'build', id: 'tiles', x: 0, y: 0 }); yield 5; mat = yield* hold(m, re); } } else mat = yield* fetch(m, re, name, { ok: (q) => q.n >= (name === 'steel' ? 2 : 1) });
    if (!mat) return short(m, `no ${name}`); if (!((yield* go(m, x, y, 1.35)) || (yield* go(m, x, y, 1.6)))) return short(m, `no way to the hole (${m.why})`); yield* beat(m); const did = build ? m.body.act({ t: 'build', id: build === 'window' && /^SheetRGlass/.test(mat.p) ? 'rwindow' : build, x, y }) : m.body.act({ t: 'tile', x, y });
    yield* busy(m); yield 4; m.look(); if (!did && i > 3) return short(m, `it would not go on: ${m.toast}`);
  }
  return short(m, 'it never came right');
}
/** Hardsuit, mask and air: nobody sensible works in a vacuum without them. */
export function* suitUp(m: Mind, /** Long enough outside that a closet suit will not do. */ hard = false): Task {
  if (m.body.kind) return true; // nothing in there to burst
  const real = hard ? /Hardsuit/ : /Hardsuit|SuitEmergency/; if (real.test(m.f.worn.outer?.p ?? '')) return !(yield* helmet(m)) ? false : m.air() >= 2 || (yield* newTank(m));
  const suit = yield* fetch(m, hard ? /^ClothingOuterHardsuit(?!.*(Syndie|Wizard))/ : /^ClothingOuter(Hardsuit(?!.*(Syndie|Wizard))|SuitEmergency)/, hard ? 'a hardsuit' : 'a suit'); if (!suit) return false;
  m.f = m.body.feel(); if (m.f.worn.outer) { m.body.act({ t: 'move', id: m.f.worn.outer.id, to: { k: 'floor', x: m.f.x, y: m.f.y } }); yield 6; } m.body.act({ t: 'move', id: suit.id, to: { k: 'slot', s: 'outer' } }); yield 6; m.f = m.body.feel();
  if (!m.f.alerts.includes('internals') || m.air() < 2) yield* newTank(m);
  yield* helmet(m); return real.test(m.body.feel().worn.outer?.p ?? '');
}
/** A suit is no use with a hard hat where its helmet should be. */
function* helmet(m: Mind): Task {
  m.f = m.body.feel(); const s = m.f.worn.outer; if (!s || !PROTOS[s.p]?.hood || PROTOS[m.f.worn.head?.p ?? '']?.pressure) return true; if (m.f.worn.head) { if (!m.body.act({ t: 'move', id: m.f.worn.head.id, to: { k: 'floor', x: m.f.x, y: m.f.y } })) return false; yield 4; }
  m.body.act({ t: 'verb', id: s.id, v: 'hood' }); yield 6; m.f = m.body.feel(); return !!m.f.worn.head;
}
/** A full air tank, worn where the mask can reach it. */
export function* newTank(m: Mind): Task {
  m.rummage(); if (m.air() > 1) return true; for (const i of Object.values(m.f.worn)) if (PROTOS[i.p]?.tank && i.v < 2 && !m.f.alerts.includes('internals')) { m.body.act({ t: 'move', id: i.id, to: { k: 'floor', x: m.f.x, y: m.f.y } }); yield 3; } m.f = m.body.feel();
  { const tank = yield* fetch(m, /OxygenTank/, 'an air tank', { ok: (t) => t.v > 1 }); if (tank) { for (const s of ['suitstorage', 'belt', 'pocket1', 'pocket2']) if (!m.f.worn[s] && m.body.act({ t: 'move', id: tank.id, to: { k: 'slot', s } })) break; yield 4; } }
  m.f = m.body.feel(); m.rummage(); return m.air() > 1;
}
/** Something between them and the heat, if there is a fire closet on the way. */
export function* fireproof(m: Mind): Task {
  const on = () => /SuitFire|SuitAtmosFire|HardsuitAtmos|HardsuitEngineeringWhite/.test(m.body.feel().worn.outer?.p ?? ''); if (on()) return true; const suit = yield* fetch(m, /^ClothingOuterSuit(Atmos)?Fire/, 'a fire suit'); if (!suit) return false;
  m.f = m.body.feel(); if (m.f.worn.outer) { m.body.act({ t: 'move', id: m.f.worn.outer.id, to: { k: 'floor', x: m.f.x, y: m.f.y } }); yield 6; } m.body.act({ t: 'move', id: suit.id, to: { k: 'slot', s: 'outer' } }); yield 6; return on();
}
export function* breathe(m: Mind, on: boolean): Task { m.f = m.body.feel(); if (m.f.alerts.includes('internals') === on) return true; if (on) { m.dress(); } else m.body.act({ t: 'internals' }); yield 22; m.f = m.body.feel(); return m.f.alerts.includes('internals') === on; }
/** Bare hands against somebody: a punch, or an open hand when they hold something nobody wants to be hit with. */
export function blow(m: Mind, p: { id: number; x: number; y: number; name: string; holds?: string[] }) {
  const armed = !!p.holds?.some((q) => q && (PROTOS[q]?.gun || (PROTOS[q]?.melee && Object.values(PROTOS[q].melee!.damage).reduce((a, b) => a + b, 0) >= 8))), bare = !m.f.hands[m.f.active]; if (bare && !m.body.kind && m.dice(armed ? 0.5 : 0.15) && m.body.act({ t: 'shove', id: p.id, a: Math.atan2(p.y - m.f.y, p.x - m.f.x) })) return;
  m.strike({ t: 'hit', id: p.id, x: p.x, y: p.y });
}
