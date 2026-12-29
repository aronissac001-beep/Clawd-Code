// How an operative thinks: gear up, wait for the others, follow the needle to the disk, stand the bomb
// somewhere it will fit, and get clear. And what the crew do once the bomb is counting.
import { aside } from '../rng.ts';
import { PROTOS } from '../content.ts';
import { wallKindOf } from '../map.ts';
import type { Offer } from './jobs.ts';
import type { Mind } from './mind.ts';
import type { SeenPerson } from './types.ts';
import type { Known } from './memory.ts';
import { active, busy, dist, fetch, free, go, goTo, has, hold, lying, part, pause, pick, stow, stowAll, treatSelf } from './tasks.ts';
import type { Task } from './tasks.ts';
import { theft } from './shift.ts';
import { BLADE, battle, foes, issue } from './sides.ts';

export const BOAT = 'raider';
const CLEAR = 5, DISK = /^NukeDisk$/, LONG = /^Weapon(SubMachineGunC20r|ShotgunBulldog|RifleEstoc)$/;
/** What one of them has worked out so far. Nothing here came from anywhere but their own eyes. */
interface Plot { code: string; read: number; bought: boolean; clues: { x: number; y: number; a: number; d: number; t: number }[]; armed: number; spot: [number, number] | null; tried: Map<number, number>; declared: boolean; from: number; /** When the disk was last known to be in the bomb, or with one of them. */ slotted: number; carried: number }
const PLOTS = aside<Mind, Plot>('raid.PLOTS');
const plot = (m: Mind): Plot => { let p = PLOTS.get(m); if (!p) PLOTS.set(m, (p = { code: '', read: 0, bought: false, clues: [], armed: 0, spot: null, tried: new Map(), declared: false, from: m.now, slotted: -999, carried: -999 })); return p; };
const bomb = (m: Mind): Known | undefined => m.mem.all(/^NuclearBomb$/).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y)).find((t) => alone(m) || m.placeOf(t.x, t.y) !== 'vault');
const alone = (m: Mind) => !(m.orders?.side?.mates.length);
const aboard = (m: Mind) => m.area === BOAT;
const holds = (m: Mind) => has(m, DISK);
/** Whose turn it is to see to the bomb and the helm: the corpsman first, or whoever is left. */
const first = (m: Mind, re: RegExp) => { const l = [...(m.orders?.side?.mates ?? []), m.body.name].filter((n) => !m.mem.has('dead', n, '', 5)).sort((a, b) => (re.test(b) ? 1 : 0) - (re.test(a) ? 1 : 0) || (a < b ? -1 : 1)); return l[0] === m.body.name; };

export function raid(m: Mind, add: Offer) {
  const p = plot(m), cite = m.mem.note('orders', { what: 'side', src: 'felt', sure: 100 }), go_ = (id: string, name: string, score: number, run: (m: Mind) => Task, cool = 1) => add({ id: `raid:${id}`, name, about: 'nobody', score, why: 'orders', cites: [cite], kind: 'plot', urgent: true, run: (m) => part(m, name, run(m)), cool });
  if (m.now - m.checked > 6) { m.checked = m.now; m.orders = m.body.orders(); } m.way.burgle = true; clue(m, p);
  if (foes(m).length && m.f.hp < 4) go_('fight', 'Shoot them', 130, battle);
  if (m.f.hp >= 2 && !foes(m).length) go_('mend', 'Patch themselves up', 124, treatSelf, 25);
  if (!p.bought && m.orders?.shop.length) go_('shop', 'Pick out some gear', 118, gear, 5);
  if (!p.code && aboard(m)) go_('read', 'Read the code', 116, read, 4);
  const b = bomb(m), on = !!b && !!(b.s & 8); if (on && !p.armed) p.armed = m.now; if (!on && b && m.now - b.t < 5) p.armed = 0;
  if (p.armed) { if (m.now - p.armed > 215 || (m.mem.has('event', '', 'bomb', 0) && m.now - m.mem.has('event', '', 'bomb', 0)!.t > 215)) go_('leave', 'Get back to the boat', 112, leave, 0); else go_('guard', 'Guard the bomb', 108, guard, 0); return; }
  if (!berthed(m)) { go_('wait', 'Wait for the others', 90, aboardWait, 0); return; }
  if (holds(m) || (m.now - p.slotted < 60 && p.code.length === 6)) { go_('arm', 'Arm the bomb', 110, arm, 2); return; }
  if (b && !alone(m) && p.spot === null) p.spot = spot(m); const placed = b && p.spot && Math.hypot(b.x - p.spot[0], b.y - p.spot[1]) < 2.5;
  if (b && !alone(m) && !placed && first(m, /^Corpsman/)) go_('haul', 'Bring the bomb ashore', 106, haulIt, 2);
  else if (placed && first(m, /^Corpsman/) && !alone(m)) go_('watch', 'Stay with the bomb', 100, guard, 0);
  else if (m.now - p.carried < 25 && p.spot) go_('escort', 'See the disk to the bomb', 99, escort, 0);
  else go_('disk', 'Find the disk', 98, disk, 0);
}

// ---- before they leave -------------------------------------------------------------------------
/** Whether the boat is alongside: only then is there a way off it. */
const berthed = (m: Mind) => { const g = m.plan.map.raid; return !!g && m.plan.gates.has(g.gate); };
function* gear(m: Mind): Task {
  const p = plot(m), left = () => m.orders?.tc ?? 0, want = (re: RegExp) => m.orders?.shop.find((s) => re.test(s.item) && s.left !== 0 && s.cost <= left()); yield* pause(m, m.r.range(1, 6));
  const main = m.r.pick([/SyndicateFilledSMG$/, /SyndicateFilledSMG$/, /SyndicateFilledRifle$/, /SyndicateFilledShotgun$/]);
  for (const re of [/^SyndicateJawsOfLife$/, /^AccessBreaker$/, main, /^MedkitCombatFilled$/, /^Stimpack$/, m.trait('bravery') > 50 ? /^ExGrenade$/ : /^CombatMedipen$/, /^CombatMedipen$/]) {
    const i = want(re); if (!i || !(yield* free(m)) || !m.body.act({ t: 'buy', id: i.id })) continue; m.got.push(i.item); yield 12; m.f = m.body.feel(); m.orders = m.body.orders(); const bag = active(m) ?? m.f.hands.find(Boolean); if (!bag) continue;
    if (/Duffel/.test(bag.p)) { yield* unpack(m, bag.id); continue; } if (active(m)) yield* stow(m, false);
  }
  m.searched = false; m.rummage(); p.bought = true; return true;
}
/** Out of the bundle: the gun over the shoulder or in the bag, and the magazines with it. */
function* unpack(m: Mind, bag: number): Task {
  m.f = m.body.feel(); const back = m.f.worn.back?.id; for (const i of m.body.open(bag) ?? []) { if (PROTOS[i.p]?.gun && m.body.act({ t: 'move', id: i.id, to: { k: 'slot', s: 'suitstorage' } })) { yield 5; continue; } if (back) { m.body.act({ t: 'move', id: i.id, to: { k: 'store', id: back } }); m.own.set(i.id, { ...i, in: back }); } yield 5; }
  m.f = m.body.feel(); const h = m.f.hands.findIndex((q) => q?.id === bag); if (h >= 0) { m.body.act({ t: 'hand', i: h as 0 | 1 }); yield 2; m.body.act({ t: 'drop' }); yield 2; } return true;
}
/** A turn about the boat, to see what is behind them. */
export function* mill(m: Mind): Task {
  for (let i = 0; i < 12; i++) { const x = Math.floor(m.f.x) + m.r.int(9) - 3.5, y = Math.floor(m.f.y) + m.r.int(7) - 2.5; if (dist(m, x, y) > 1.5 && m.placeOf(x, y) === BOAT && (yield* go(m, x, y, 0.8))) break; } m.look(); return true;
}
/** The paper with the code on it: read it, remember it, and put it down for the next one. */
function* read(m: Mind): Task {
  const p = plot(m); m.look(); const t = lying(m, /^NukeCodePaper$/)[0]; if (!t) { p.read++; if (p.read > 20) p.code = '?'; yield* mill(m); yield* pause(m, 1); return true; } const i = yield* pick(m, t); if (!i) { m.missed.delete(t.id); yield* pause(m, 2); return true; }
  yield 9; m.body.act({ t: 'use' }); yield 20; const s = m.body.panel(); p.code = /\b\d{6}\b/.exec(String(s?.text ?? ''))?.[0] ?? ''; m.body.act({ t: 'close' }); if (!alone(m)) { m.body.act({ t: 'drop' }); yield 3; } else yield* stow(m, false); return !!p.code;
}
/** Sit tight until everybody is ready; the commander, or whoever is left, takes the helm. */
function* aboardWait(m: Mind): Task {
  const p = plot(m), age = m.now - p.from; if (!first(m, /^Commander/)) { yield* pause(m, 4); return true; }
  if (!p.declared) { p.declared = true; const d = yield* hold(m, /^NukeOpsDeclaration/); if (d && m.trait('bravery') > 62 && m.dice(0.4)) { yield 9; m.body.act({ t: 'use' }); yield 10; const s = m.body.panel(); if (s?.kind === 'war' && !s.why) m.body.act({ t: 'set', id: d.id, do: 'war', s: '' }); m.body.act({ t: 'close' }); m.orders = m.body.orders(); p.bought = false; } if (d) yield* stow(m, false); return true; }
  if (age < 45 || (age < 150 && m.here.filter((q) => friend(m, q)).length < (m.orders?.side?.mates.length ?? 0))) { yield* pause(m, 4); return true; }
  return yield* helm(m, 'away');
}
export function* helm(m: Mind, when: string): Task {
  m.look(); const c = m.mem.all(/^ComputerShuttleSyndie$/)[0]; if (!c) return yield* mill(m); if (!(yield* go(m, c.x, c.y, 1.4))) return false; m.body.act({ t: 'tap', id: c.id }); yield 14; const s = m.body.panel(); if (s?.kind !== 'helm') return false;
  if (s.at !== when || s.hold) { m.body.act({ t: 'close' }); yield* pause(m, s.hold ? 15 : 3); return true; } const ok = m.body.act({ t: 'set', id: c.id, do: 'go' }); m.body.act({ t: 'close' }); yield* pause(m, 5); return ok;
}
const friend = (m: Mind, q: SeenPerson) => !!m.orders?.side?.mates.includes(q.name);

// ---- the disk ----------------------------------------------------------------------------------
/** Notes which way the needle points, once every few steps. */
function clue(m: Mind, p: Plot) {
  const n = m.f.pin; if (!n) return; const l = p.clues[p.clues.length - 1]; if (l && Math.hypot(l.x - m.f.x, l.y - m.f.y) < 4 && l.a === n.a && l.d === n.d) { l.t = m.now; return; } p.clues.push({ x: m.f.x, y: m.f.y, a: n.a, d: n.d, t: m.now }); if (p.clues.length > 7) p.clues.shift();
}
/** Where the needle's last few readings cross: the tile that agrees with most of them. */
function hunch(m: Mind, p: Plot): number {
  const W = m.plan.w, l = p.clues.filter((c) => m.now - c.t < 45); if (!l.length) return 0; let best = 0, top = -1e9; const now = l[l.length - 1];
  for (const [a, ts] of m.plan.tiles) { if (a === BOAT) continue; for (let i = 0; i < ts.length; i++) { const k = ts[i], x = (k % W) + 0.5, y = Math.floor(k / W) + 0.5; if (now.d > 1 && i % 3) continue; let s = -Math.hypot(x - m.f.x, y - m.f.y) * 0.004;
    for (const c of l) { const dx = x - c.x, dy = y - c.y, d = Math.hypot(dx, dy), in_ = c.d === 0 ? d <= 2 : c.d === 1 ? d > 1 && d <= 9 : c.d === 2 ? d > 7.5 && d <= 17 : d > 15.5; let off = Math.abs(Math.atan2(dy, dx) - c.a); if (off > Math.PI) off = 2 * Math.PI - off; s += ((in_ ? 1 : -1.2) + (c.d === 0 || off < 0.24 ? 1 : -off)) * (c === now ? 2 : 1 - (m.now - c.t) / 90); }
    if (s > top && (m.missed.get(-k - 1e6) ?? -999) < m.now - 60) { top = s; best = k; } } } return best;
}
function* disk(m: Mind): Task {
  const p = plot(m), W = m.plan.w; if (!m.f.pin) { const n = yield* hold(m, /^Pinpointer.*Nuclear/); if (n && !n.on) { yield 9; m.body.act({ t: 'use' }); yield 4; } if (n) { m.f = m.body.feel(); yield* toPocket(m, n.id); } m.f = m.body.feel(); clue(m, p); }
  m.look(); const seen = lying(m, DISK)[0]; if (seen && (yield* pick(m, seen))) { yield* stow(m, false); return true; }
  // Somebody has it on them: the one the needle is on, or whoever is lying nearest to where it points.
  if (m.f.pin && m.f.pin.d <= 1) { const n = m.f.pin, q = m.here.filter((o) => !friend(m, o) && !p.tried.has(o.id)).map((o) => ({ o, off: turn(Math.atan2(o.y - m.f.y, o.x - m.f.x), n.a), d: dist(m, o.x, o.y) })).filter((o) => (n.d === 0 ? o.d < 2.4 : o.off < 0.35 || o.d < 1.6)).sort((a, b) => a.off - b.off || a.d - b.d)[0]?.o; if (q && (q.dead || q.out || q.down) && (yield* loot(m, q))) return true; if (q) p.tried.set(q.id, m.now); }
  if (m.f.pin && m.f.pin.d <= 1) { const n = m.f.pin, b = bomb(m); if (b && (n.d === 0 ? dist(m, b.x, b.y) < 2.4 : turn(Math.atan2(b.y - m.f.y, b.x - m.f.x), n.a) < 0.3 && dist(m, b.x, b.y) < 9)) { p.slotted = m.now; if (p.code.length !== 6) p.carried = m.now; return true; } if (m.here.some((o) => friend(m, o) && !o.dead && !o.out && (n.d === 0 ? dist(m, o.x, o.y) < 2.4 : turn(Math.atan2(o.y - m.f.y, o.x - m.f.x), n.a) < 0.3))) { p.carried = m.now; return true; } }
  for (const [i, t] of p.tried) if (m.now - t > 40) p.tried.delete(i);
  const k = hunch(m, p); if (!k) { yield* goTo(m, m.r.pick(['captain', 'bridge', 'hallN', 'hallS']), true); return true; } const area = m.placeOf((k % W) + 0.5, Math.floor(k / W) + 0.5), src = m.plan.sources(DISK).find((f) => f.area === area || Math.hypot(f.x - (k % W), f.y - Math.floor(k / W)) < 5);
  if (src && !m.missed.has(-src.k) && (yield* theft(m, 'NukeDisk'))) return true; if (m.f.pin && m.f.pin.d <= 1) for (const t of m.mem.all(/^(Locker|Crate|Closet)/).filter((t) => dist(m, t.x, t.y) < 9 && !p.tried.has(t.id))) { p.tried.set(t.id, m.now); if (yield* pry(m, t)) return true; }
  const [x, y] = [(k % W) + 0.5, Math.floor(k / W) + 0.5], far = dist(m, x, y); if (far > 14) { const r = m.way.path(m.f.x, m.f.y, x, y, 1.5, m.now, m.brave); const s = r?.[Math.min(r.length - 1, 13)]; if (s && (yield* go(m, s[0], s[1], 1, true))) return true; }
  if (!(yield* go(m, x, y, 1.6, true))) { m.missed.set(-k - 1e6, m.now); yield 10; } else if (m.f.pin && m.f.pin.d > 0) m.missed.set(-k - 1e6, m.now); return true;
}
const turn = (a: number, b: number) => { const d = Math.abs(a - b) % (2 * Math.PI); return d > Math.PI ? 2 * Math.PI - d : d; };
function* toPocket(m: Mind, id: number): Task { for (const s of ['pocket1', 'pocket2']) { if (m.f.worn[s]) { if (PROTOS[m.f.worn[s].p]?.gun || DISK.test(m.f.worn[s].p)) continue; m.body.act({ t: 'move', id: m.f.worn[s].id, to: { k: 'floor', x: m.f.x, y: m.f.y } }); yield 2; } if (m.body.act({ t: 'move', id, to: { k: 'slot', s } })) { yield 3; return true; } } return false; }
/** Goes through somebody who cannot object. */
function* loot(m: Mind, q: SeenPerson): Task {
  if (!(yield* go(m, q.x, q.y, 1.2, true))) return false; yield* stowAll(m); const list = () => (m.body.panel()?.l ?? []) as { slot: string; p?: string }[], open = function* (): Task { m.body.act({ t: 'verb', id: q.id, v: 'search' }); yield 8; return m.body.panel()?.kind === 'strip'; };
  if (!(yield* open())) return false; const plain = list().find((s) => s.p && DISK.test(s.p)); if (plain) { m.body.act({ t: 'strip', id: q.id, slot: plain.slot }); yield* busy(m); yield* stowAll(m); return holds(m); }
  for (const slot of ['back', 'belt']) { const l = list().find((s) => s.slot === slot); if (!l?.p || !PROTOS[l.p]?.storage) continue; m.body.act({ t: 'strip', id: q.id, slot }); yield* busy(m); m.f = m.body.feel(); const bag = m.f.hands.find((h) => h?.p === l.p); if (!bag) return false; const got = yield* dig(m, bag.id, 0); yield* hold(m, bag.id); m.body.act({ t: 'drop' }); yield 3; if (got) return true; if (!(yield* open())) return false; }
  m.body.act({ t: 'close' }); return false;
}
function* dig(m: Mind, box: number, deep: number): Task { for (const i of m.body.open(box) ?? []) { if (DISK.test(i.p)) { m.f = m.body.feel(); const h = m.f.hands.findIndex((q) => !q), back = m.f.worn.back?.id; if (h >= 0 ? m.body.act({ t: 'move', id: i.id, to: { k: 'hand', i: h as 0 | 1 } }) : back && m.body.act({ t: 'move', id: i.id, to: { k: 'store', id: back } })) { yield 4; m.searched = false; m.rummage(); return true; } } if (deep < 2 && PROTOS[i.p]?.storage && (yield* dig(m, i.id, deep + 1))) return true; } return false; }
function* pry(m: Mind, t: Known): Task {
  if (!(yield* go(m, t.x, t.y, 1.3, true))) return false; m.look(); if (!((m.mem.things.get(t.id)?.s ?? 1) & 1)) { m.body.act({ t: 'verb', id: t.id, v: 'locker' }); yield 8; m.look(); if (!((m.mem.things.get(t.id)?.s ?? 1) & 1)) { if (yield* hold(m, /^AccessBreaker/)) { m.body.act({ t: 'tap', id: t.id }); yield 8; yield* stow(m, false); m.body.act({ t: 'verb', id: t.id, v: 'locker' }); yield 8; m.look(); } } }
  const d = lying(m, DISK)[0]; if (d && (yield* pick(m, d))) { yield* stow(m, false); return true; } for (const b of lying(m, /./, (q) => Math.hypot(q.x - t.x, q.y - t.y) < 0.8 && !!PROTOS[q.p]?.storage)) if (yield* dig(m, b.id, 0)) { yield* stowAll(m); return true; } return false;
}

// ---- the bomb ----------------------------------------------------------------------------------
/** The nearest floor to their berth that a bomb would stand on, out of the way of doors. The same answer for all of them. */
export function spot(m: Mind): [number, number] | null {
  const P = m.plan, W = P.w, M = P.map, g = M.raid; if (!g) return null; const gx = g.in % W, gy = Math.floor(g.in / W), wall = (k: number) => !!wallKindOf(M.walls[M.wall[k] - 1]); let best: [number, number] | null = null, top = 1e9;
  for (const [a, ts] of P.tiles) { if (P.maint(a) || /Shuttle$|^(raider|pod|crystal|engine|solar|yard|hall)/.test(a)) continue; for (const k of ts) { const x = k % W, y = Math.floor(k / W), d = Math.hypot(x - gx, y - gy); if (P.base[k] !== 1 || d < 9 || d >= top) continue; let ok = true;
    for (let j = -CLEAR; j <= CLEAR && ok; j++) for (let i = -CLEAR; i <= CLEAR; i++) if (Math.hypot(i, j) <= CLEAR) { const q = (y + j) * W + x + i; if (x + i < 0 || x + i >= W || y + j < 0 || y + j >= P.h || (!M.floor[q] && !wall(q))) { ok = false; break; } }
    if (ok && [1, -1, W, -W].every((o) => P.base[k + o] === 1)) { best = [x + 0.5, y + 0.5]; top = d; } } } return best;
}
export function* drag(m: Mind, b: Known, x: number, y: number, r: number): Task {
  for (let i = 0; i < 14; i++) {
    m.look(); if (foes(m).length) return false; m.f = m.body.feel(); const t = m.mem.things.get(b.id); if (!t) return false; if (Math.hypot(t.x - x, t.y - y) < r) { if (m.f.pulling) { m.body.act({ t: 'verb', id: b.id, v: 'pull' }); yield 3; } return true; }
    if (m.f.pulling !== b.id) { if (!(yield* go(m, t.x, t.y, 1.3)) || !(yield* free(m))) return false; m.body.act({ t: 'verb', id: b.id, v: 'pull' }); yield 4; m.f = m.body.feel(); if (m.f.pulling !== b.id) return false; m.way.forget(Math.floor(t.y) * m.plan.w + Math.floor(t.x)); }
    if (!(yield* go(m, x, y, Math.min(r, 0.8))) && m.why === 'stuck') yield* pause(m, 1);
  } return false;
}
function* haulIt(m: Mind): Task { const p = plot(m), b = bomb(m); p.spot ??= spot(m); if (!b || !p.spot) { yield* pause(m, 3); return false; } return yield* drag(m, b, p.spot[0], p.spot[1], 1.8); }
function* arm(m: Mind): Task {
  const p = plot(m); let b = bomb(m); p.spot ??= spot(m); if (!b) { if (alone(m)) yield* goTo(m, 'vault', true); else if (p.spot) yield* go(m, p.spot[0], p.spot[1], 2, true); m.look(); b = bomb(m); if (!b) { yield* goTo(m, BOAT, true); m.look(); return false; } }
  if (!(yield* go(m, b.x, b.y, 1.4, true))) return false; m.body.act({ t: 'tap', id: b.id }); yield 10; let s = m.body.panel(); if (s?.kind !== 'bomb') return false; const set = (what: string, o: object = {}) => m.body.act({ t: 'set', id: b!.id, do: what, ...o } as never);
  if (!s.fixed) { const t = m.mem.things.get(b.id)!; if (!p.spot || Math.hypot(t.x - p.spot[0], t.y - p.spot[1]) > 2.5) { m.body.act({ t: 'close' }); if (!p.spot || !(yield* drag(m, b, p.spot[0], p.spot[1], 1.8))) return false; m.look(); b = m.mem.things.get(b.id)!; if (!(yield* go(m, b.x, b.y, 1.4))) return false; } }
  if (!s.disk) { if (!(yield* hold(m, DISK))) return false; m.body.act({ t: 'tap', id: b.id }); yield 16; } else { m.body.act({ t: 'tap', id: b.id }); yield 10; }
  s = m.body.panel(); if (s?.kind !== 'bomb' || !s.disk) { p.slotted = -999; return false; } p.slotted = m.now; if (!s.ok) { yield 30 + m.r.int(30); if (!set('code', { s: p.code })) { if (++p.read > 3) p.code = ''; return false; } yield 12; } s = m.body.panel(); if (s && !s.fixed) { if (!set('fix')) { p.spot = null; return false; } yield 12; }
  for (let i = 0; i < 40 && (m.body.panel()?.cool ?? 0) > 0; i++) yield 20; const ok = set('arm'); m.body.act({ t: 'close' }); if (ok) { p.armed = m.now; m.count('armed'); } return ok;
}
function* escort(m: Mind): Task { const p = plot(m), q = m.here.find((o) => friend(m, o) && dist(m, o.x, o.y) > 3); if (q && m.f.pin && m.f.pin.d <= 2 && dist(m, q.x, q.y) > 4) yield* go(m, q.x, q.y, 3, true); else yield* go(m, p.spot![0], p.spot![1], 4, true); yield* pause(m, 1.5); return true; }
function* guard(m: Mind): Task { const b = bomb(m); if (!b) { const s = plot(m).spot; if (s) yield* go(m, s[0], s[1], 4, true); yield* pause(m, 2); return true; } if (dist(m, b.x, b.y) > 5) yield* go(m, b.x, b.y, 3.5, true); yield* stowReady(m); yield* pause(m, 3); return true; }
/** A gun in hand while there is time to take one out. */
function* stowReady(m: Mind): Task { m.f = m.body.feel(); if (active(m) && LONG.test(active(m)!.p)) return true; return !!(yield* hold(m, LONG)); }
function* leave(m: Mind): Task { if (!aboard(m) && !(yield* goTo(m, BOAT, true))) return false; const p = plot(m); if (m.now - p.armed > 262 || m.here.filter((q) => friend(m, q) && !q.dead).length >= (m.orders?.side?.mates.filter((n) => !m.mem.has('dead', n, '', 5)).length ?? 0)) return yield* helm(m, 'docked'); yield* pause(m, 2); return true; }

// ---- the crew ------------------------------------------------------------------------------------
/** A bomb is counting down somewhere aboard: a few run to it, everybody else runs from it. */
export function defuse(m: Mind, add: Offer) {
  const f = m.mem.has('event', '', 'bomb', 0), off = m.mem.has('event', '', 'bombOff', 0); if (!f || !f.area || (off && off.t >= f.t) || m.now - f.t > 330 || m.f.cuffed || m.body.kind === 'ai') return; const left = 300 - (m.now - f.t), t = m.nature.trait, guard = /Security|Warden|Detective|Captain/.test(m.body.job);
  const keen = (guard ? 45 : 0) + t.bravery * 0.7 + t.loyalty * 0.2 + (has(m, /^Weapon/, (i) => !!PROTOS[i.p]?.gun) ? 22 : 0) - m.f.hp * 18; if (keen < (guard ? 60 : 50) || left < 34) return; const gun = has(m, /^Weapon/, (i) => !!PROTOS[i.p]?.gun);
  // Nobody walks in there with bare hands while there is time to find something better.
  if (!gun && left > 190 && m.can('defuse:arm')) { add({ id: 'defuse:arm', name: 'Get something to fight with', about: 'nobody', score: 116, why: 'they will be waiting', cites: [f], kind: 'safety', urgent: true, run: (m) => part(m, 'Get a weapon', guard ? issue(m) : (function* (): Task { const i = yield* fetch(m, BLADE, 'something heavy'); return !!i && (yield* stow(m, false)); })()), cool: 400 }); return; }
  add({ id: 'defuse', name: 'Go and disarm the bomb', about: 'nobody', score: 116, why: 'it will kill everybody', cites: [f], kind: 'safety', urgent: true, run: (m) => part(m, 'Disarm the bomb', (function* (): Task {
    // One at a time is how they lose: wait a little for company in the room next to it.
    const door = m.plan.next(f.area).find((a) => m.way.enters(a)); if (left > 120 && door && m.area !== f.area) { if (yield* goTo(m, door, true)) for (let i = 0; i < 10 && 300 - (m.now - f.t) > 100; i++) { m.look(); if (foes(m).length || m.here.filter((q) => !q.down && !q.dead).length >= 2) break; yield* pause(m, 2); } }
    if (!(yield* goTo(m, f.area, true)) && m.area !== f.area) return false; m.look(); const b = m.mem.all(/^NuclearBomb$/).filter((q) => q.s & 8)[0]; if (!b) { yield* pause(m, 1); return false; } if (!(yield* go(m, b.x, b.y, 1.3, true))) return false;
    m.body.act({ t: 'tap', id: b.id }); yield 6; const s = m.body.panel(); if (s?.kind !== 'bomb' || !s.armed) return true; m.tell(['bomb.on'], { where: m.where(f.area) }, { ch: m.radio('Common'), quick: true }); if (!m.body.act({ t: 'set', id: b.id, do: 'disarm' } as never)) return false; yield* busy(m); m.look(); if (!m.mem.things.get(b.id) || !(m.mem.things.get(b.id)!.s & 8)) { m.count('defused'); m.mem.note('event', { what: 'bombOff', area: f.area, src: 'saw' }); } return true;
  })()), cool: 2 });
}
