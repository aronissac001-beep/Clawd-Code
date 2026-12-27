// Being on a side: the dead who walk and those who carry it, the revolution, and what
// everybody else does when they find out. Private until it shows, for bots as for players.
import type { Offer } from './jobs.ts';
import { PROTOS } from '../content.ts';
import type { Mind } from './mind.ts';
import type { SeenPerson } from './types.ts';
import { active, fetch, find, free, go, goTo, has, hold, part, pause, seeing, stow } from './tasks.ts';
import type { Task } from './tasks.ts';
import { hand } from './goals.ts';
import { alone, murder } from './shift.ts';

const jobOf = (m: Mind, who: string) => m.crew.find((c) => c.n === who)?.j ?? m.mem.of_(who).job;
const BOSS = /^(Captain|HeadOfPersonnel|HeadOfSecurity|ChiefEngineer|ChiefMedicalOfficer|ResearchDirector|Quartermaster)$/, GUARDED = /Security|Warden|Detective/;
const near = (m: Mind, p: { x: number; y: number }) => Math.hypot(p.x - m.f.x, p.y - m.f.y);
/** One of theirs, on whichever side that is. */
export const mate = (m: Mind, who: string) => !!m.orders?.side?.mates.includes(who);
const BLADE = /^(EnergySword|EnergyDagger|FireAxe|CombatKnife|Machete|KitchenKnife|Butch|Spear|BaseBallBat|Crowbar|Toolbox|Welder|Wrench|FireExtinguisher|Stunbaton)/;
const GUN = (i: { p: string }) => !!PROTOS[i.p]?.gun && !/CHIMP|Taser/.test(i.p);
export const armed = (m: Mind) => has(m, /^Weapon/, GUN) || has(m, BLADE);

export function sides(m: Mind, add: Offer) {
  const s = m.orders?.side; if (m.caretaker) { living(m, add); return; }
  if (s && m.now - m.checked > 6) { m.checked = m.now; m.orders = m.body.orders(); }
  const cite = s ? m.mem.note('orders', { what: 'side', src: 'felt', sure: 100 }) : undefined;
  if (s?.k === 'infected' && s.ready) add({ id: 'side:turn', name: 'Find somewhere quiet', about: 'nobody', score: 97, why: 'something is wrong with them', cites: [cite], kind: 'plot', run: (m) => part(m, 'Be alone', (function* (): Task { yield* alone(m); yield* pause(m, 2); return m.body.act({ t: 'turn' }); })()), cool: 20 });
  if (s?.k === 'headrev' && !m.f.cuffed) {
    const over = rising(m); if (!over || m.trait('bravery') < 50) add({ id: 'side:win', name: 'Talk to people', about: 'nobody', score: 66 + m.trait('bravery') * 0.1, why: 'orders', cites: [cite], kind: 'plot', run: (m) => part(m, 'Find somebody', recruit(m)), cool: 14 });
  }
  if ((s?.k === 'rev' || s?.k === 'headrev') && !m.f.cuffed && rising(m) && m.f.hp < 3) {
    const l = m.crew.filter((c) => BOSS.test(c.j) && c.n !== m.body.name && !mate(m, c.n) && !m.mem.has('dead', c.n, '', 5)); if (l.length) { const t = l[Math.floor(m.now / 300) % l.length].n; // all of them after the same one, so nobody goes alone
      add({ id: `side:coup:${t}`, name: `Go after ${t}`, about: 'nobody', score: 78 + m.trait('bravery') * 0.1 - (m.fails.get(t) ?? 0) * 3, why: 'the revolution', cites: [cite], kind: 'plot', run: (m) => part(m, 'Bring down command', (function* (): Task { const ok = yield* murder(m, t, true); if (ok) yield* bury(m, t); return ok; })()), cool: 20 }); }
  }
  // A leader goes through bulbs quickly. Whoever can lay hands on another brings it.
  if (s?.k === 'rev' && !m.f.cuffed && !rising(m)) add({ id: 'side:bulb', name: 'Run an errand', about: 'nobody', score: 62, why: 'the revolution', cites: [cite], kind: 'plot', run: (m) => part(m, 'Fetch something', (function* (): Task {
    const f = yield* fetch(m, /^(Sci)?Flash$/, 'something bright', { ok: (i) => !/burnt/.test(i.name ?? '') }); if (!f) return false; for (const n of m.orders?.side?.lead ?? []) if (yield* hand(m, n, f.id)) return true; yield* stow(m, false); return false;
  })()), cool: 200 });
  living(m, add);
}
/** Takes them somewhere they will not be found in time. */
function* bury(m: Mind, who: string): Task {
  m.look(); const p = seeing(m, who); if (!p?.dead) return false; const dark = [...m.plan.tiles.keys()].filter((a) => m.plan.maint(a) && m.way.enters(a)).sort((a, b) => { const d = (q: string) => { const [x, y] = m.plan.middle(q); return Math.hypot(x - m.f.x, y - m.f.y); }; return d(a) - d(b); })[0]; if (!dark) return false;
  if (!(yield* go(m, p.x, p.y, 1.1, true)) || !(yield* free(m))) return false; m.body.act({ t: 'verb', id: p.id, v: 'pull' }); yield 3; m.f = m.body.feel(); if (m.f.pulling !== p.id) return false;
  const ok = yield* goTo(m, dark, true); m.f = m.body.feel(); if (m.f.pulling) m.body.act({ t: 'verb', id: m.f.pulling, v: 'pull' }); yield 3; return ok;
}
/** Enough of them to stop hiding, or they have waited too long. */
const rising = (m: Mind) => { const s = m.orders!.side!; return s.mates.length + 1 >= Math.max(3, Math.round(m.crew.length * 0.17)) || (m.fails.has('flash') && s.mates.length > 1) || s.age > (m.body.short ? 700 : 1300); };

function* recruit(m: Mind): Task {
  if (!m.searched) m.rummage(); const good = (i: { name?: string }) => !/burnt/.test(i.name ?? '');
  if (!has(m, /^(Sci)?Flash$/, good) && !(yield* fetch(m, /^(Sci)?Flash$/, 'something bright', { ok: good }))) { m.fails.set('flash', 1); m.rest('side:win', 500); return false; } m.fails.delete('flash'); yield* stow(m, false);
  const may = (p: SeenPerson) => !p.dead && !p.out && !p.metal && !p.zombie && !p.shades && p.name !== 'Unknown' && p.name !== 'Someone' && !mate(m, p.name) && !BOSS.test(jobOf(m, p.name)) && !GUARDED.test(jobOf(m, p.name)) && (m.missed.get(-p.id) ?? -999) < m.now - 90;
  const places = m.r.shuffle([...new Set([...m.mem.of('person', 20).filter((f) => !mate(m, f.who)).map((f) => f.area), 'bar', 'dorms', 'library', 'cargoLobby', 'medLobby', 'hallS', 'hallN', 'lockers', 'chapel'])].filter((a) => a && m.plan.tiles.has(a) && m.way.enters(a) && !/^(sec|brig|bridge|armoury)/.test(a))); let who: SeenPerson | undefined;
  for (const a of ['', ...places.slice(0, 5)]) { if (a && !(yield* goTo(m, a))) continue; m.look(); who = m.here.filter(may).sort((p, q) => near(m, p) - near(m, q))[0]; if (who) break; }
  if (!who) return false; const name = who.name, end = m.now + 80, tries = m.fails.get('recruit') ?? 0, dare = Math.min(2, Math.floor(tries / (m.trait('bravery') > 70 ? 2 : 4))); let quiet = 0; m.fails.set('recruit', tries + 1);
  while (m.now < end) { // stay close until nobody else is looking
    m.look(); const p = seeing(m, name); if (!p) { if (yield* find(m, name, 2.4)) continue; return false; } const eyes = m.here.filter((q) => q.name !== name && !q.dead && !q.out && !mate(m, q.name)).length; quiet = eyes <= dare ? quiet + 1 : 0;
    if (quiet > 1) break; if (near(m, p) > 3) yield* go(m, p.x, p.y, 2.2); yield 20;
  }
  if (quiet < 2) { m.missed.set(-who.id, m.now); return false; }
  if (!(yield* hold(m, /^(Sci)?Flash$/, good))) return false; let shots = 0;
  for (let i = 0; i < 10; i++) { m.look(); const p = seeing(m, name); if (!p) { if (yield* find(m, name, 1.2, true)) continue; break; } if (near(m, p) > 1.3) { yield* go(m, p.x, p.y, 1.1, true); continue; } m.body.act({ t: 'hit', id: p.id, x: p.x, y: p.y }); m.missed.set(-who.id, m.now); yield 14; m.orders = m.body.orders(); if (mate(m, name) || ++shots > 1) break; yield 75; }
  yield* stow(m, false); m.orders = m.body.orders(); if (mate(m, name)) { m.count('won over'); m.fails.set('recruit', 0); m.rest('side:win', 6); } return mate(m, name);
}

// ---- the dead -----------------------------------------------------------------------------
/** All a zombie ever wants. */
export function horde(m: Mind, add: Offer) {
  m.way.burgle = true; const f = m.mem.note('need', { what: 'hunger', src: 'felt' });
  add({ id: 'horde', name: 'Hunt', score: 120, why: 'hungry', cites: [f], kind: 'safety', urgent: true, run: (m) => hunt(m), cool: 0 });
}
const prey = (m: Mind) => m.here.filter((p) => !p.zombie && !p.metal && (m.missed.get(-p.id) ?? -99) < m.now - 12).sort((a, b) => near(m, a) + (a.dead ? 4 : 0) - near(m, b) - (b.dead ? 4 : 0))[0];
function* hunt(m: Mind): Task {
  for (let i = 0; i < 40; i++) {
    m.look(); const p = prey(m); if (!p) break; if (m.dice(0.12)) m.body.act({ t: 'say', ch: 'local', text: 'x' });
    if (near(m, p) > 1.05) { if (!(yield* go(m, p.x, p.y, 0.9, true))) m.missed.set(-p.id, m.now); yield 1; continue; }
    m.body.act({ t: 'hit', id: p.id, x: p.x, y: p.y }); yield 10;
  }
  // Nobody here: go where people were, or where people usually are.
  const last = m.mem.of('person', 10).filter((f) => f.area && f.area !== m.area && !m.mem.has('undead', f.who, '', 5))[0]; if (last) m.mem.drop(last);
  const list = ['bar', 'hallN', 'hallS', 'medbay', 'medLobby', 'dorms', 'cargoLobby', 'sciHall', 'engLobby', 'secLobby', 'library', 'arrivals', 'evac', 'kitchen', 'hydro', 'rnd', 'cargo', 'engBay', 'bridge'].filter((a) => m.plan.tiles.has(a) && a !== m.area);
  if (m.dice(0.3)) m.body.act({ t: 'say', ch: 'local', text: 'x' }); yield* goTo(m, last && m.dice(0.7) ? last.area : m.r.pick(list), true); yield 10; return true;
}

// ---- everybody else -------------------------------------------------------------------------
/** What to do about somebody who should be lying down. */
function living(m: Mind, add: Offer) {
  const close = m.here.filter((p) => p.zombie && !p.dead).sort((a, b) => near(m, a) - near(m, b)), t = m.nature.trait, guard = GUARDED.test(m.body.job);
  if (close.length && !m.body.kind) {
    const p = close[0], f = m.mem.has('undead', p.name, '', 1), friends = m.here.filter((q) => !q.zombie && !q.down && !q.dead).length, nerve = t.bravery * 0.5 + (armed(m) ? 24 : -10) + (guard ? 34 : 0) + friends * 5 - close.length * 13 - m.f.hp * 17 - (m.caretaker ? 200 : 0) + (p.out ? 30 : 0);
    if (nerve > 34 && !m.f.cuffed) add({ id: 'dead:fight', name: `Put ${p.name} down`, about: 'nobody', score: 118, why: 'the dead are walking', cites: [f], kind: 'safety', urgent: true, run: (m) => part(m, 'Put them down', battle(m)), cool: 1 });
    else if (near(m, p) < 8) add({ id: 'dead:run', name: 'Get away from the dead', about: 'nobody', score: 119, why: 'the dead are walking', cites: [f], kind: 'safety', urgent: true, run: (m) => part(m, 'Run for it', escape(m)), cool: 1 }); return;
  }
  const known = m.mem.of('undead', 45).filter((f) => f.s !== 'dead' && m.now - f.t < 240)[0]; if (!known || m.caretaker || m.f.cuffed) return; if (m.body.kind) return;
  if (!armed(m) && !m.nature.has('gentle')) add({ id: 'dead:arm', name: 'Find something to fight with', about: 'nobody', score: 71 + (guard ? 12 : 0), why: 'the dead are walking', cites: [known], kind: 'safety', run: (m) => part(m, 'Find a weapon', (function* (): Task { const i = yield* fetch(m, BLADE, 'something heavy'); return !!i && (yield* stow(m, false)); })()), cool: 90 });
  if (guard && known.area && m.f.hp < 2) add({ id: `dead:hunt:${known.area}`, name: 'Hunt the dead', about: 'nobody', score: 90, why: 'somebody has to', cites: [known], run: (m) => part(m, 'Hunt the dead', (function* (): Task { if (!(yield* goTo(m, known.area, true))) return false; m.look(); if (!m.here.some((p) => p.zombie)) m.mem.drop(known); return true; })()), cool: 15 });
}
function* battle(m: Mind): Task {
  let g = yield* hold(m, /^Weapon/, GUN); const w = g ?? (yield* hold(m, BLADE)); if (!w) yield* free(m); if (w && !w.on && PROTOS[w.p]?.lit) { m.body.act({ t: 'use' }); yield 5; } let dry = 0;
  for (let i = 0; i < 40; i++) {
    m.look(); const l = m.here.filter((p) => p.zombie && !p.dead).sort((a, b) => near(m, a) - near(m, b)), p = l[0]; if (!p || m.f.hp >= 3) break; const d = near(m, p);
    if (g) { m.f = m.body.feel(); const said = m.toast; if (m.now - m.toastAt < 2 && /empty|flat/.test(said) && ++dry > 1) { yield* stow(m, false); g = null; yield* hold(m, BLADE); continue; } if (d > 7) { yield* go(m, p.x, p.y, 5, true); continue; } }
    else if (d > 1.3) { yield* go(m, p.x, p.y, 1.1, true); continue; }
    m.body.act({ t: 'hit', id: p.id, x: p.x + m.r.range(-0.15, 0.15), y: p.y + m.r.range(-0.15, 0.15) }); yield 10 + m.r.int(5);
  }
  m.f = m.body.feel(); const h = active(m); if (h?.on && PROTOS[h.p]?.lit) { m.body.act({ t: 'use' }); yield 3; } return true;
}
/** Away from them, by a way that does not go past them. */
function* escape(m: Mind): Task {
  const bad = m.here.filter((p) => p.zombie && !p.dead), from = [m.f.x, m.f.y], score = (a: string) => { const [x, y] = m.plan.middle(a), to = Math.hypot(x - from[0], y - from[1]); return Math.min(...bad.map((b) => Math.hypot(x - b.x, y - b.y))) - to * 0.6 - (m.mem.of('undead', 45).some((f) => f.area === a) ? 30 : 0) - (to < 8 ? 12 : 0); };
  if (m.dice(0.25)) m.tell(['zombie.run'], {}, { quick: true }); const W = m.plan.w; for (const b of bad) for (const o of [0, 1, -1, W, -W]) m.way.hazard.set(Math.floor(b.y) * W + Math.floor(b.x) + o, m.now + 3);
  const list = [...m.plan.tiles.keys()].filter((a) => a !== m.area && m.way.enters(a) && !/^(engine|crystal|solar|pod)/.test(a)).sort((a, b) => score(b) - score(a)); for (const a of list.slice(0, 4)) if (yield* goTo(m, a, true)) { yield* pause(m, 3); return true; } return false;
}
