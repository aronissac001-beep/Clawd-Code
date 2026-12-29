// Circles on the floor, when stand-ins draw them: the cult and its one long errand, the reader and
// their list, and the crew who find a circle and fetch a mop. They know what their own page says.
import { aside } from '../rng.ts';
import type { Offer } from './jobs.ts';
import type { Mind } from './mind.ts';
import { GUARDED, foes, mate } from './sides.ts';
import { alone, murder, stalk } from './shift.ts';
import { doorsOf } from './silicon.ts';
import { busy, dist, free, go, goTo, has, hold, part, pause, seeing } from './tasks.ts';
import type { Task } from './tasks.ts';
import type { SeenPerson } from './types.ts';
import { cast, gift } from './visitors.ts';

const HEAD = /^(Captain|HeadOf|Chief|ResearchDirector|Quartermaster|Detective|Warden|Security|StationAi|Borg)/;
const jobOf = (m: Mind, who: string) => (m.crew.find((c) => c.n === who)?.j ?? m.mem.of_(who).job).replace(/ /g, '');
const xy = (m: Mind, k: number): [number, number] => [(k % m.plan.w) + 0.5, Math.floor(k / m.plan.w) + 0.5];
const given = aside<Mind, Set<string>>('rites.given');
const had = (m: Mind) => { let s = given.get(m); if (!s) given.set(m, (s = new Set())); return s; };

/** Ready, and in it together. Everybody on a side does the next thing the side needs. */
export function chant(m: Mind, add: Offer) {
  const s = m.orders?.side, r = s?.rite; if (s?.k !== 'cult' || !r || m.f.cuffed || m.caretaker) return; const cite = m.mem.note('orders', { what: 'side', src: 'felt', sure: 100 }), [x, y] = xy(m, r.den), den = m.plan.areaAt(x, y); m.brave = true; for (const n of r.names) had(m).add(n);
  const go_ = (id: string, score: number, run: (m: Mind) => Task, cool: number) => add({ id: `side:${id}`, name: 'See to a private matter', about: 'nobody', score, why: 'something under the floor', cites: [cite], kind: 'plot', run: (m) => part(m, 'See to something', run(m)), cool });
  if (r.on) { go_('stand', 121, (m) => stand(m, r.on, den, x, y), 1); return; }
  if (m.f.hp >= 2) return;
  if (r.may) { go_('gather', 112, (m) => gather(m, den, x, y), 3); return; }
  const body = m.mem.of('dead', 30).find((f) => f.area && f.who && !had(m).has(f.who) && !m.missed.has(-f.v - 1e6)); if (r.given < r.need && body) go_(`give:${body.who}`, 88, (m) => giveDead(m, body.who, body.area), 20);
  if (!gift(m, 'stupor')?.ready) return; const kill = r.given < r.need && r.n >= r.few, v = quarry(m); if (v) go_(`hunt:${v}`, (kill ? 82 : 76) + m.trait('bravery') * 0.1 - Math.min(4, m.fails.get(v) ?? 0) * 4, (m) => take(m, v, kill), 15);
}
/** Somebody who will not push back. Those with a shield are left for when the dead are wanted. */
function quarry(m: Mind): string {
  const by = m.here.find((p) => !p.dead && !p.metal && !p.down && !mate(m, p.name) && !HEAD.test(jobOf(m, p.name)) && !had(m).has(p.name) && m.here.length < 3 && (m.fails.get(p.name) ?? 0) < 4); if (by && by.name !== 'Someone' && by.name !== 'Unknown') return by.name;
  const l = m.crew.filter((c) => c.n !== m.body.name && !mate(m, c.n) && !had(m).has(c.n) && !HEAD.test(c.j) && !m.mem.has('dead', c.n, '', 5)).sort((a, b) => (m.fails.get(a.n) ?? 0) - (m.fails.get(b.n) ?? 0)); if (!l.length) return ''; const low = m.fails.get(l[0].n) ?? 0, t = l.filter((c) => (m.fails.get(c.n) ?? 0) === low); return t[(m.body.id * 13 + Math.floor(m.now / 200)) % t.length].n;
}
function* take(m: Mind, who: string, kill: boolean): Task {
  const no = () => { m.fails.set(who, (m.fails.get(who) ?? 0) + 1); return false; }; if (!(yield* stalk(m, who, false))) return no(); let p: SeenPerson | undefined, hit = false;
  for (let i = 0; i < 14 && !hit; i++) { m.look(); p = seeing(m, who); if (!p || p.dead) return no(); if (dist(m, p.x, p.y) > 1.35) { yield* go(m, p.x, p.y, 1, true); continue; } hit = cast(m, 'stupor', p.x, p.y); if (!hit) { m.f = m.body.feel(); if (!gift(m, 'stupor')?.ready) return no(); } yield 4; }
  m.look(); p = seeing(m, who); if (!p || !p.down) return no(); if (kill) { for (let i = 0; i < 40; i++) { m.look(); p = seeing(m, who); if (!p) return no(); if (p.dead) break; if (dist(m, p.x, p.y) > 1.35) { if (!(yield* go(m, p.x, p.y, 1.1, true))) return no(); continue; } if (!(yield* blade(m))) yield* free(m); m.body.act({ t: 'hit', id: p.id, x: p.x, y: p.y }); yield 12; } m.bloodyAt = m.now; }
  const ok = yield* offer(m, who, 'offerrune', /^RuneOffer$/); if (!ok) return no(); if (kill) had(m).add(who); return true;
}
function* blade(m: Mind): Task { m.f = m.body.feel(); if (m.f.hands[m.f.active]?.p === 'RitualDagger') return true; const l = m.f.hands.findIndex((h) => h?.p === 'RitualDagger'); if (l >= 0) { m.body.act({ t: 'hand', i: l as 0 | 1 }); yield 2; return true; } return !!(yield* hold(m, /^RitualDagger$/)); }
/** Hold on to them, draw it where they lie, say the words, and leave no more than has to be left. */
function* offer(m: Mind, who: string, draw: string, re: RegExp): Task {
  m.look(); let p = seeing(m, who); if (!p || !(yield* go(m, p.x, p.y, 0.45, true))) return false; m.f = m.body.feel(); if (m.f.pulling !== p.id) { yield* free(m); m.body.act({ t: 'verb', id: p.id, v: 'pull' }); yield 3; }
  const ring = () => m.mem.all(re).find((t) => dist(m, t.x, t.y) < 1.3); m.look(); if (!ring()) { if (!m.body.act({ t: 'power', s: draw })) return false; yield 2; yield* busy(m); yield 2; m.look(); } const t = ring(); if (!t) return false; p = seeing(m, who); if (!p) return false;
  if (Math.hypot(p.x - t.x, p.y - t.y) > 0.8) { yield* go(m, t.x, t.y, 0.4); yield 6; m.look(); p = seeing(m, who); if (!p || Math.hypot(p.x - t.x, p.y - t.y) > 0.84) return false; }
  m.toast = ''; if (!m.body.act({ t: 'verb', id: t.id, v: 'invoke' })) return false; yield* busy(m); yield 3; m.f = m.body.feel(); if (m.f.pulling) m.body.act({ t: 'verb', id: m.f.pulling, v: 'pull' }); m.orders = m.body.orders(); if (/not in it|pushes back/.test(m.toast)) return false; if (m.trait('competence') > 35) { m.look(); if (!m.here.some((q) => !mate(m, q.name) && !q.dead && q.name !== who)) { m.body.act({ t: 'verb', id: t.id, v: 'scrub' }); yield* busy(m); } } return true;
}
function* giveDead(m: Mind, who: string, area: string): Task {
  const s = had(m); if (!(yield* goTo(m, area))) { s.add(who); return false; } m.look(); const p = seeing(m, who); if (!p?.dead) { s.add(who); return false; } for (let i = 0; i < 20; i++) { m.look(); if (!m.here.some((q) => !q.dead && !q.out && !mate(m, q.name))) break; yield* pause(m, 2); if (i === 19) return false; } s.add(who); return yield* offer(m, who, 'offerrune', /^RuneOffer$/);
}
function* gather(m: Mind, den: string, x: number, y: number): Task {
  if (m.area !== den && !(yield* goTo(m, den, true))) return false; yield* go(m, x, y, 1.6); const end = m.now + 45; while (m.now < end) { m.orders = m.body.orders(); if (m.orders?.side?.rite?.on || !m.orders?.side?.rite?.may) return true; m.look(); if (foes(m).length) return false; if (m.here.filter((p) => !p.dead && !p.out && mate(m, p.name)).length >= 2 && dist(m, x, y) < 2.4 && m.body.act({ t: 'power', s: 'greatrune' })) { yield 2; yield* busy(m); yield 3; m.orders = m.body.orders(); return true; } yield* pause(m, 2); } return true;
}
function* stand(m: Mind, id: number, den: string, x: number, y: number): Task {
  const t = m.mem.things.get(id), f = m.mem.has('event', '', 'rite', 0), area = f?.area || den; if (t) { x = t.x; y = t.y; } else if (m.area !== area && !(yield* goTo(m, area, true))) return false; m.look(); const u = m.mem.things.get(id); if (u) { x = u.x; y = u.y; }
  if (dist(m, x, y) > 2.3 && !(yield* go(m, x, y, 1.9, true))) return false; for (let i = 0; i < 8; i++) { m.look(); if (foes(m).some((p) => Math.hypot(p.x - x, p.y - y) < 6)) return true; yield* pause(m, 1); } return true;
}

// ---- the reader --------------------------------------------------------------------------------------
const holes = aside<Mind, Map<string, number>>('rites.holes');
export function pages(m: Mind, add: (id: string, score: number, run: () => Task, cool?: number) => void, late: boolean) {
  const o = m.orders!, gave = !o.goals.find((g) => g.item === 'gave')?.done, risen = !!o.goals.find((g) => g.item === 'risen')?.done; let bad = holes.get(m); if (!bad) holes.set(m, (bad = new Map())); if (risen) return;
  const h = o.hole, key = h ? `${h[0]},${h[1]}` : ''; if (h && (bad.get(key) ?? 0) < 2) add('read', 60, function* (): Task { bad!.set(key, (bad!.get(key) ?? 0) + 1); if (!(yield* go(m, h[0], h[1], 0.8)) && !((yield* goTo(m, m.plan.areaAt(h[0], h[1]))) && (yield* go(m, h[0], h[1], 0.8)))) return false; for (let i = 0; i < 12; i++) { m.look(); if (m.here.filter((p) => !p.dead).length < (late ? 9 : 2)) break; yield* pause(m, 4); } yield* free(m); if (!m.body.act({ t: 'power', s: 'reach' })) return false; yield 2; yield* busy(m); bad!.delete(key); return true; }, 12);
  { const c = gift(m, 'call'); if (c?.ready && !(bad.get('call') ?? 0)) add('call', 58, function* (): Task { bad!.set('call', 1); yield* alone(m); if (!m.body.act({ t: 'power', s: 'ashring' })) return false; yield 2; yield* busy(m); yield 3; if (!m.body.act({ t: 'power', s: 'call' })) return false; yield 2; yield* busy(m); return true; }, 60); }
  { const c = gift(m, 'husk'), t = c?.ready ? m.here.find((p) => p.dead && Math.hypot(p.x - m.f.x, p.y - m.f.y) < 8 && !(o.marks ?? []).includes(p.name)) : undefined; if (t && !m.here.some((p) => !p.dead)) add('husk', 63, function* (): Task { if (!(yield* go(m, t.x, t.y, 1.1))) return false; if (!m.body.act({ t: 'power', s: 'husk', x: t.x, y: t.y })) return false; yield 2; yield* busy(m); return true; }, 60); }
  if (!gave && gift(m, 'lastpage')?.ready) add('rise', 90, function* (): Task { yield* alone(m); if (!m.body.act({ t: 'power', s: 'ashring' })) return false; yield 2; yield* busy(m); yield 3; if (!m.body.act({ t: 'power', s: 'lastpage' })) return false; yield 2; yield* busy(m); return true; }, 20);
  if (gave) { const l = (o.marks ?? []).filter(Boolean), v = l.sort((a, b) => (m.fails.get(a) ?? 0) - (m.fails.get(b) ?? 0) || +GUARDED.test(jobOf(m, a)) - +GUARDED.test(jobOf(m, b)))[0], down = m.here.find((p) => l.includes(p.name) && (p.dead || p.out)), t = down?.name ?? v; if (t) add('ring', down ? 84 : 61, function* (): Task { if (!down && !(yield* murder(m, t, late, true))) return false; m.look(); const ok = yield* offer(m, t, 'ashring', /^RuneAsh$/); m.orders = m.body.orders(); if (!ok) m.fails.set(t, (m.fails.get(t) ?? 0) + 1); return ok; }, 25); }
}

// ---- and everybody else --------------------------------------------------------------------------------
/** A circle on the floor is somebody's job to get rid of, and the great one is everybody's. */
export function scour(m: Mind, add: Offer) {
  if (m.body.kind || m.f.cuffed || m.caretaker || m.orders?.side?.k === 'cult' || m.orders?.k === 'reader') return; const t = m.nature.trait, guard = /Security|Warden|Detective|Captain|Chaplain/.test(m.body.job), f = m.mem.has('event', '', 'rite', 0), off = m.mem.has('event', '', 'riteOff', 0);
  if (f?.area && !(off && off.t >= f.t) && m.now - f.t < 300 && m.f.hp < 3 && (guard ? 34 : 0) + t.bravery * 0.7 + t.loyalty * 0.2 + (has(m, /^Weapon|Stunbaton|^FireAxe|^Crowbar/) ? 18 : 0) - m.f.hp * 18 >= 44) add({ id: 'breakrite', name: 'Break the great circle', about: 'nobody', score: 116, why: 'it will kill everybody', cites: [f], kind: 'safety', urgent: true, run: (m) => part(m, 'Break the circle', (function* (): Task {
    for (const k of doorsOf(m, f.area)) { m.way.broken.add(k); m.way.forget(k); } if (m.area !== f.area && !(yield* goTo(m, f.area, true)) && m.area !== f.area) return false; for (let i = 0; i < 20; i++) { m.look(); const r = m.mem.all(/^RuneGreat$/)[0]; if (!r) { if (!i) { yield* pause(m, 1); continue; } return true; } if (foes(m).some((p) => dist(m, p.x, p.y) < 7)) return true; if (!(yield* go(m, r.x, r.y, 1.3, true))) return false; yield* free(m); if (m.body.act({ t: 'verb', id: r.id, v: 'scrub' })) { yield 2; yield* busy(m); } yield 4; } return true;
  })()), cool: 2 });
  const r = m.mem.all(/^Rune(Offer|Door|Ash)$/).filter((q) => !m.missed.has(q.id)).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y))[0]; if (r && (guard || /Janitor/.test(m.body.job) || dist(m, r.x, r.y) < 6)) { const c = m.mem.note('mess', { what: 'a circle on the floor', x: r.x, y: r.y, area: m.plan.areaAt(r.x, r.y), src: 'saw' }); add({ id: 'scrub', name: 'Scrub out a circle', about: 'nobody', score: guard ? 74 : 58, why: 'somebody drew that, and it is not paint', cites: [c], run: (m) => part(m, 'Scrub it out', (function* (): Task { if (!(yield* go(m, r.x, r.y, 1.3)) || !m.body.act({ t: 'verb', id: r.id, v: 'scrub' })) { m.missed.set(r.id, m.now + 60); return false; } yield 2; yield* busy(m); m.look(); return true; })()), cool: 10 }); }
}
