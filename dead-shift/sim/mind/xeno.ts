// How a xenoborg thinks: leave together, knock the crew down, drag the dead home, and put the
// station's own power to work. A stray that was built for war only does the second of those.
import { aside } from '../rng.ts';
import { wallKindOf } from '../map.ts';
import type { Offer } from './jobs.ts';
import type { Mind } from './mind.ts';
import type { SeenPerson } from './types.ts';
import { busy, dist, free, go, goTo, has, hold, lying, part, pause, pick, stow, stowAll } from './tasks.ts';
import type { Task } from './tasks.ts';
import { battle, foes } from './sides.ts';
import { BOAT, drag, helm, mill } from './raid.ts';
import { cast, gift } from './visitors.ts';
import { weld } from './silicon.ts';

interface Drive { from: number; rig: number; at: [number, number] | null; bare: number; fled: number; tried: number; crystals: number }
const DRIVES = aside<Mind, Drive>('xeno.DRIVES');
const drive = (m: Mind): Drive => { let d = DRIVES.get(m); if (!d) DRIVES.set(m, (d = { from: m.now, rig: 0, at: null, bare: -999, fled: -999, tried: 0, crystals: 1 })); return d; };
const CORE = /^MothershipCore$/, RIG = /^XenoborgExtractor$/, GEM = /^MaterialXenoborgCrystal/;
export const alien = (m: Mind) => /^(xenoborg_|synd_sec)/.test(m.body.kind);
const aboard = (m: Mind) => m.area === BOAT;
const ours = (m: Mind, q: SeenPerson) => q.alien === 'xeno';
const near = (m: Mind, p: { x: number; y: number }) => Math.hypot(p.x - m.f.x, p.y - m.f.y);
/** The dead who are still worth something to the core. */
const dead = (m: Mind) => m.here.filter((p) => p.dead && !p.metal && !m.missed.has(-p.id)).sort((a, b) => near(m, a) - near(m, b));
const berthed = (m: Mind) => { const g = m.plan.map.raid; return !!g && m.plan.gates.has(g.gate); };

export function swarm(m: Mind, add: Offer) {
  if (m.now - m.checked > 6) { m.checked = m.now; m.orders = m.body.orders(); } const d = drive(m), k = m.body.kind, cite = m.mem.note('orders', { what: 'laws', src: 'felt', sure: 100 }), stray = k === 'synd_sec', close = foes(m); m.way.burgle = true;
  const go_ = (id: string, name: string, score: number, run: (m: Mind) => Task, cool = 1) => add({ id: `xeno:${id}`, name, about: 'nobody', score, why: 'it is the law', cites: [cite], kind: 'plot', urgent: true, run: (m) => part(m, name, run(m)), cool });
  if (m.f.power <= 0) return; const hurt = m.f.hp >= 3 && !stray, cloak = gift(m, 'cloak'); if (cloak) { const folk = close.some((p) => near(m, p) < 10); if (!cloak.on && folk && m.f.juice > 120 && m.f.hp < 4) cast(m, 'cloak'); else if (cloak.on && (!folk || m.f.juice < 20)) m.body.act({ t: 'power', s: 'cloak' }); }
  // One of them against a crowd is a waste of a shell. Alone, they wait for somebody else who is alone.
  const crowd = close.filter((p) => !p.out && !p.down && near(m, p) < 9).length, pack = m.here.filter((p) => ours(m, p) && !p.dead && !p.out && near(m, p) < 9).length + 1; if (!stray && crowd > pack * 2 && !aboard(m) && m.now - d.fled > 45) { go_('back', 'Fall back', 131, (m) => { d.fled = m.now; return goTo(m, BOAT, true); }, 5); }
  if (close.length && !hurt) go_('fight', 'Take them down', 130, k === 'xenoborg_stealth' ? prick : battle);
  if (stray) { go_('roam', 'Look for the enemy', 60, roam, 0); return; }
  if (hurt || m.f.power < 20) go_('home', m.f.power < 20 ? 'Recharge' : 'Fall back', 120, rest, 2);
  const mended = m.here.find((p) => ours(m, p) && !p.dead && p.dented && near(m, p) < 7); if (mended && has(m, /^Welder/) && !close.length) { const f = m.mem.has('scrap', mended.name, '', 1); if (f) go_(`mend:${mended.name}`, `Mend ${mended.name}`, 104, (m) => weld(m, f), 20); }
  if (!berthed(m)) { go_('wait', 'Wait for the others', 80, aboardWait, 0); return; }
  const body = dead(m)[0]; if (m.f.pulling || (body && m.now - d.bare > 180)) go_('harvest', 'Bring a body to the core', 112, harvest, 0);
  const gem = lying(m, GEM, (t) => m.placeOf(t.x, t.y) !== BOAT)[0]; if (gem && near(m, gem) < 12) go_('gems', 'Collect crystals', 106, gather, 5); else if (has(m, GEM)) go_('gems', 'Take crystals home', d.crystals < 1 ? 105 : 88, feed, 5);
  if (k === 'xenoborg_engi') { if (d.rig < 2 && m.fails.get('rig') !== 3) go_('rig', 'Set up an extractor', 96, rig, 20); else if (d.at) go_('tend', 'Look after the extractor', 84, tend, 30); }
  go_('hunt', 'Look for people', 82, roam, 0);
}

// ---- before they leave -----------------------------------------------------------------------
function* aboardWait(m: Mind): Task {
  const d = drive(m), l = [...(m.orders?.side?.mates ?? []), m.body.name].sort((a, b) => Number(/^Engineer/.test(b)) - Number(/^Engineer/.test(a)) || (a < b ? -1 : 1)); if (l[0] !== m.body.name || m.now - d.from < 40) { yield* (m.dice(0.3) ? mill(m) : pause(m, 4)); return true; }
  return yield* helm(m, 'away');
}
function* rest(m: Mind): Task {
  if (!aboard(m) && !(yield* goTo(m, BOAT, true))) return false; m.look(); const pad = m.mem.all(/^BorgCharger/).filter((t) => m.placeOf(t.x, t.y) === BOAT).sort((a, b) => near(m, a) - near(m, b))[0]; if (!pad || !(yield* go(m, pad.x, pad.y, 1.25))) { yield* pause(m, 5); return true; }
  for (let i = 0; i < 25; i++) { yield* pause(m, 2); m.look(); if (foes(m).length || m.f.power > 85) break; } return true;
}

// ---- people ------------------------------------------------------------------------------------
/** Two quick shots of the hypo, and they are asleep. After that, whatever is in the other hand. */
function* prick(m: Mind): Task {
  for (let i = 0; i < 24; i++) { m.look(); const p = foes(m)[0]; if (!p || m.f.hp >= 4) return true; const h = p.out || p.down ? null : yield* hold(m, /^NocturineHypo$/, (q) => q.v > 1); if (!h) return yield* battle(m); if (near(m, p) > 1.3 && !(yield* go(m, p.x, p.y, 1.1, true))) return yield* battle(m); m.body.act({ t: 'tap', id: p.id }); yield 8; yield* busy(m); } return true;
}
/** Where people are, or were, or usually turn up. */
export function* roam(m: Mind): Task {
  const last = m.mem.of('person', 20).filter((f) => f.area && f.area !== m.area && f.area !== BOAT && m.now - f.t < 120)[0]; if (last) m.mem.drop(last); const g = m.plan.map.raid, W = m.plan.w, [gx, gy] = g ? [g.in % W, Math.floor(g.in / W)] : [m.f.x, m.f.y];
  const list = ['bar', 'hallN', 'hallS', 'medbay', 'medLobby', 'dorms', 'cargoLobby', 'sciHall', 'engLobby', 'library', 'arrivals', 'evac', 'kitchen', 'hydro', 'cargo', 'engBay'].filter((a) => m.plan.tiles.has(a) && a !== m.area), far = (a: string) => { const k = m.plan.tiles.get(a)![0]; return Math.hypot((k % W) - gx, Math.floor(k / W) - gy); };
  // The same place for all of them, for a minute and a half at a time: they go as a pack, and start with what is closest.
  const turn = Math.floor(m.now / 90), near_ = list.sort((a, b) => far(a) - far(b) || (a < b ? -1 : 1)).slice(0, 4 + Math.min(8, turn >> 1)), to = last && m.dice(m.body.kind === 'synd_sec' ? 0.7 : 0.3) ? last.area : near_[(turn * 7) % near_.length]; if (!(yield* goTo(m, to, true))) yield* batter(m); yield 10; return true;
}
/** A door that will not open for them, and nothing left to open it with: whatever they fight with will do. */
function* batter(m: Mind): Task {
  if (m.why !== 'locked' || !/heavy|scout|synd/.test(m.body.kind)) { yield 20; return false; } const W = m.plan.w, x = (m.blockedBy % W) + 0.5, y = Math.floor(m.blockedBy / W) + 0.5; if (dist(m, x, y) > 4) return false; yield* hold(m, /^(Weapon|Kukri|EnergySword)/);
  for (let i = 0; i < 60; i++) { m.look(); if (foes(m).length) return true; const id = m.body.door(Math.floor(x), Math.floor(y)) || [...m.mem.things.values()].find((t) => Math.floor(t.x) === Math.floor(x) && Math.floor(t.y) === Math.floor(y) && /lock/i.test(t.p))?.id; if (!id) break; m.body.act({ t: 'hit', id, x, y }); yield 14; } m.way.forget(m.blockedBy); return true;
}

/** Asks the core for whichever kind there are fewest of, so that somebody can always mend and somebody can always hide. */
function* choose(m: Mind, core: number): Task {
  m.body.act({ t: 'tap', id: core }); yield 6; const s = m.body.panel(); if (s?.kind !== 'core' || s.no) return false; const l = s.l as [string, string, number, number][], n = (name: string) => l.filter((q) => q[0].startsWith(name) && q[2] !== 2).length, want = [...(s.kinds as [string, string][])].sort((a, b) => n(a[1]) - n(b[1]))[0][0]; if (want !== s.next) { m.body.act({ t: 'set', id: core, do: 'kind', s: want } as never); yield 5; } m.body.act({ t: 'close' }); yield 2; return true;
}
// ---- the core ----------------------------------------------------------------------------------
function* harvest(m: Mind): Task {
  const d = drive(m); m.f = m.body.feel(); m.look(); let id = m.f.pulling; const p = id ? m.here.find((q) => q.id === id) : dead(m)[0]; if (!p) { if (id) m.body.act({ t: 'verb', id, v: 'pull' }); yield 5; return false; }
  if (!p.dead) { m.body.act({ t: 'verb', id: p.id, v: 'pull' }); yield 5; return false; } if (!id) { if (!(yield* go(m, p.x, p.y, 1.1, true)) || !(yield* free(m))) { m.missed.set(-p.id, m.now + 60); return false; } m.body.act({ t: 'verb', id: p.id, v: 'pull' }); yield 4; m.f = m.body.feel(); id = m.f.pulling; if (id !== p.id) { m.missed.set(-p.id, m.now + 60); return false; } }
  if (!(yield* goTo(m, BOAT, true))) return false; m.look(); const c = m.mem.all(CORE)[0]; if (!c || !(yield* go(m, c.x, c.y, 1.6))) return false; yield* choose(m, c.id); m.toast = ''; m.body.act({ t: 'verb', id: c.id, v: 'convert' }); yield 6; if (/no crystals/i.test(m.toast)) { d.bare = m.now; d.crystals = 0; m.f = m.body.feel(); if (m.f.pulling) m.body.act({ t: 'verb', id: m.f.pulling, v: 'pull' }); yield 5; return false; }
  yield* busy(m); m.count('converted'); return true;
}
function* gather(m: Mind): Task { yield* stowAll(m); m.look(); for (const t of lying(m, GEM).slice(0, 4)) if (yield* pick(m, t)) yield* stow(m, false); m.rummage(); if (!has(m, GEM)) return false; return drive(m).crystals < 1 || m.dice(0.4) ? yield* feed(m) : true; }
function* feed(m: Mind): Task {
  if (!(yield* goTo(m, BOAT, true))) return false; m.look(); const c = m.mem.all(CORE)[0]; if (!c || !(yield* go(m, c.x, c.y, 1.4))) return false; let n = 0; for (let i = 0; i < 6; i++) { const g = yield* hold(m, GEM); if (!g) break; m.body.act({ t: 'tap', id: c.id }); yield 6; n++; m.searched = false; m.rummage(); } if (n) { const d = drive(m); d.crystals = 1; d.bare = -999; } return n > 0;
}

// ---- the station's power -----------------------------------------------------------------------
/** The nearest floor to their ship with a high-voltage cable under it and room to stand. */
function tap(m: Mind): [number, number] | null {
  const P = m.plan, W = P.w, M = P.map, g = M.raid; if (!g) return null; const gx = g.in % W, gy = Math.floor(g.in / W); let best: [number, number] | null = null, top = 1e9;
  for (const [a, ts] of P.tiles) { if (/Shuttle$|^(raider|pod|crystal|engine|solar|yard)/.test(a)) continue; for (const k of ts) { if (!(M.under[k] & 1) || P.base[k] !== 1 || wallKindOf(M.walls[M.wall[k] - 1])) continue; const x = k % W, y = Math.floor(k / W), d = Math.hypot(x - gx, y - gy) + (P.maint(a) ? 0 : 14); if (d < top) { top = d; best = [x + 0.5, y + 0.5]; } } } return best;
}
function* rig(m: Mind): Task {
  const d = drive(m); d.at ??= tap(m); if (!d.at) { m.fails.set('rig', 3); return false; } m.look(); let e = m.mem.all(RIG).find((t) => Math.hypot(t.x - d.at![0], t.y - d.at![1]) > 1.2);
  if (!e) { if (!(yield* goTo(m, BOAT, true))) return false; const c = m.mem.all(CORE)[0]; if (!c || !(yield* go(m, c.x, c.y, 1.4))) return false; yield* free(m); m.body.act({ t: 'tap', id: c.id }); yield 10; const s = m.body.panel(); if (s?.kind !== 'core' || !m.body.act({ t: 'set', id: c.id, do: 'rig' } as never)) { m.fails.set('rig', (m.fails.get('rig') ?? 0) + 1); m.body.act({ t: 'close' }); return false; } yield* busy(m); m.body.act({ t: 'close' }); yield 5; m.look(); e = m.mem.all(RIG)[0]; if (!e) return false; }
  if (!(yield* drag(m, e, d.at[0], d.at[1], 0.75))) { if (++d.tried > 6) m.fails.set('rig', 3); return false; } d.rig = 2; m.count('rigged'); return true;
}
function* tend(m: Mind): Task { const [x, y] = drive(m).at!; if (!(yield* go(m, x, y, 2.5, true))) return false; yield* stowAll(m); m.look(); if (lying(m, GEM, (t) => near(m, t) < 5).length) return yield* gather(m); for (let i = 0; i < 6; i++) { yield* pause(m, 3); m.look(); if (foes(m).length) return true; } return true; }
