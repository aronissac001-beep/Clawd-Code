// What somebody from elsewhere does with an evening: the thief's shopping list, the wizard's
// practical exam, the ninja's errands, a changeling's appetite. They know what their own screen
// shows them and what they see, and they act through the same buttons a player has.
import { pages } from './rites.ts';
import type { Mind } from './mind.ts';
import type { Offer } from './jobs.ts';
import type { SeenPerson } from './types.ts';
import { active, busy, free, go, goTo, has, hold, lying, part, pause, pick, seeing, stow } from './tasks.ts';
import type { Task } from './tasks.ts';
import { murder, theft } from './shift.ts';

const near = (m: Mind, p: { x: number; y: number }) => Math.hypot(p.x - m.f.x, p.y - m.f.y);
export const gift = (m: Mind, id: string) => m.f.gifts.find((g) => g.id === id);
export function cast(m: Mind, id: string, x?: number, y?: number): boolean { const g = gift(m, id); return !!g?.ready && m.body.act({ t: 'power', s: id, x, y }); }
/** What each kind picks from its list: one of a few that make sense together. */
const BUILDS: Record<string, string[][]> = {
  thief: [['setSyndie', 'setTools'], ['setSyndie', 'setSleep'], ['setSyndie', 'setSmoke'], ['setTools', 'setChem']],
  wizard: [['fireball', 'jaunt', 'knock', 'slip', 'repulse', 'blink'], ['smite', 'jaunt', 'knock', 'slip', 'repulse'], ['mjollnir', 'fireball', 'jaunt', 'wall', 'knock'], ['swap', 'blink', 'slip', 'repulse', 'knock', 'smoke', 'jaunt'], ['wandCarp', 'cluwne', 'jaunt', 'knock', 'slip'], ['spiderform', 'rodform', 'guardian', 'jaunt', 'knock'], ['animation', 'guns', 'blink', 'jaunt', 'knock', 'repulse'], ['wandLocker', 'magics', 'slip', 'jaunt', 'knock']],
  reader: [['knit', 'emberRing', 'lastPage'], ['readBlade', 'knit', 'lastPage'], ['ashStep', 'knit', 'lastPage'], ['emberRing', 'ashStep', 'lastPage'], ['raise', 'fleshCall', 'lastPage'], ['raise', 'feast', 'lastPage'], ['coldStep', 'voidCall', 'lastPage'], ['snuff', 'knit', 'lastPage'], ['ashCall', 'ashStep', 'lastPage']],
  ling: [['armblade', 'mend', 'sting', 'acid'], ['armblade', 'mend', 'hush', 'sting'], ['armblade', 'blind', 'mend', 'sting'], ['horror', 'mend', 'tomb', 'sting'], ['armblade', 'mend', 'lastresort', 'flesh'], ['armblade', 'mend', 'bladesting', 'tomb', 'sense']],
};
export const choices = (m: Mind): string[] | null => { const o = m.orders, l = BUILDS[o?.k ?? '']; if (!l) return null; let left = o!.tc; return l[m.body.id % l.length].filter((id) => { const s = o!.shop.find((q) => q.id === id); if (!s || s.left === 0 || s.cost > left || m.got.includes(id)) return false; left -= s.cost; return true; }); };

/** Once a second, before anything is decided: what a hand reaches for by itself. */
export function instinct(m: Mind) {
  const f = m.f; if (!f.gifts.length || f.down) return; if (gift(m, 'gloves') || gift(m, 'knock')) m.way.burgle = true; if (f.cuffed && cast(m, 'acid')) return;
  if (f.hp >= 2 && (cast(m, 'mend') || (!!f.foe && cast(m, 'feast')))) return; const foe = f.foe ? seeing(m, f.foe) : undefined;
  if (gift(m, 'cloak')) { const on = gift(m, 'cloak')!.on, folk = m.here.some((p) => !p.dead && near(m, p) < 9); if (!on && folk && f.juice > 80) cast(m, 'cloak'); else if (on && (!folk || f.juice < 25)) m.body.act({ t: 'power', s: 'cloak' }); if (foe && near(m, foe) < 1.8 && !foe.down) cast(m, 'gloves', foe.x, foe.y); else if (foe && !foe.down && near(m, foe) < 6 && f.juice > 60) cast(m, 'star', foe.x, foe.y); return; }
  if (!foe) return; if (f.hp >= 3 && (cast(m, 'horror') || cast(m, 'spiderform'))) return; if (f.hp >= 4 && cast(m, 'lastresort')) return; const d = near(m, foe); if (d < 1.8 && !foe.down && cast(m, 'smite', foe.x, foe.y)) return; if (f.hp >= 2 && (cast(m, 'jaunt') || cast(m, 'smoke'))) return;
  if (d < 4 && m.here.filter((p) => !p.dead && near(m, p) < 4).length > 1 && cast(m, 'repulse')) return; if (d < 9 && !foe.down && cast(m, 'slip', foe.x, foe.y)) return; if (d > 3 && cast(m, 'fireball', foe.x, foe.y)) return; if (d < 1.7 && (cast(m, 'hush', foe.x, foe.y) || cast(m, 'blind', foe.x, foe.y))) return; if (f.hp >= 2) cast(m, 'wall');
}

/** Everything on the list that is not theft or killing as usual. */
export function errands(m: Mind, add: Offer, nerve: number, late: boolean) {
  const o = m.orders!, cite = m.mem.note('orders', { what: 'orders', src: 'read', by: 'nobody else', sure: 100 }), go_ = (id: string, score: number, run: () => Task, cool = 20) => add({ id: `plot:${id}`, name: 'See to a private matter', about: 'nobody', score: score + nerve - Math.min(4, m.fails.get(id) ?? 0) * 5, why: 'orders', cites: [cite], kind: 'plot', run: (q) => part(q, 'See to something', tried(q, id, run())), cool });
  if (o.k === 'ninja' && m.f.juice < 130) go_('charge up', 66, () => feed(m), 5); if (o.k === 'reader') { pages(m, go_, late); return; }
  for (const g of o.goals) {
    if (g.done && g.k !== 'chaos') continue;
    if (g.k === 'take') go_(`take:${g.item}`, 58, () => lift(m, g.item), 20);
    else if (g.k === 'pet' && late) go_('pet', 70, () => pet(m, g.who), 30);
    else if (g.k === 'chaos') go_('chaos', 60, () => mischief(m), 12);
    else if (g.k === 'face') { if (m.f.guise !== g.who) go_(`face:${g.who}`, late ? 72 : 55, () => eat(m, g.who, late), 40); }
    else if (g.k === 'tally') {
      if (g.item === 'eat') { const b = corpse(m); if (b) go_('feast', 68, () => feast(m, b), 10); const v = prey(m); if (v) go_(`eat:${v}`, 57, () => eat(m, v, late), 45); }
      else if (g.item === 'dna') { if (gift(m, 'sting')?.ready) { const v = m.here.find((p) => !p.dead && !p.metal && !m.f.forms.includes(p.name)); if (v) go_('sting', 63, () => prick(m, v), 15); } }
      else if (g.item === 'doors') go_('doors', 58, () => doors(m), 4);
      else if (g.item === 'science') go_('science', 60, () => console_(m, /^ResearchAndDevelopmentServer/), 60);
      else if (g.item === 'call') go_('call', 57, () => console_(m, /^ComputerComms/), 60); else if (g.item === 'wanted') go_('wanted', 58, () => console_(m, /^ComputerCriminalRecords/), 60);
      else if (g.item === 'charge') go_('spider', 59, () => plant(m, g.at), 60);
    }
  }
}
function* tried(m: Mind, id: string, t: Task): Task { const ok = yield* t; m.orders = m.body.orders(); if (!ok) m.fails.set(id, (m.fails.get(id) ?? 0) + 1); return ok; }

// ---- the thief ------------------------------------------------------------------------------
/** Off a table, out of a locker or out of a pocket, in the order that gets them noticed least. */
function* lift(m: Mind, item: string): Task {
  const re = new RegExp(item), left = () => m.orders?.goals.some((g) => g.item === item && !g.done), n = m.fails.get(`take:${item}`) ?? 0, mark = m.here.find((p) => !p.dead && !p.down && !p.metal && !m.missed.has(-p.id) && m.here.length < 3); let got = 0;
  if (mark && m.dice(0.5) && (yield* pocket(m, mark, re))) return true;
  for (const a of m.plan.usual(re)) { if (!m.way.enters(a) || !(yield* goTo(m, a))) continue; m.look(); for (const t of lying(m, re).slice(0, 4)) if (yield* pick(m, t)) { got++; yield* stow(m, false); } }
  m.orders = m.body.orders(); if (!left()) return true; if (n % 3 < 2 && (yield* theft(m, item))) return true; if (got) return true;
  const mug = m.here.filter((p) => !p.dead && !p.metal && !m.missed.has(-p.id)); for (const p of mug.slice(0, 2)) if (yield* pocket(m, p, re)) return true; if (n % 3 === 2) yield* goTo(m, m.r.pick(['bar', 'hallN', 'hallS', 'dorms', 'bridge'].filter((a) => m.plan.tiles.has(a) && m.way.enters(a)))); return false;
}
function* pocket(m: Mind, p: SeenPerson, re: RegExp): Task {
  if (!(yield* go(m, p.x, p.y, 1.2)) || !(yield* free(m))) return false; m.body.act({ t: 'verb', id: p.id, v: 'search' }); yield 6; const s = m.body.panel(), l = s?.kind === 'strip' ? (s.l as { slot: string; p?: string }[]).find((q) => q.p && re.test(q.p)) : undefined; m.missed.set(-p.id, m.now + 240); if (!l) { m.body.act({ t: 'close' }); return false; }
  m.body.act({ t: 'strip', id: p.id, slot: l.slot }); yield* busy(m); m.f = m.body.feel(); const ok = m.f.hands.some((h) => h && re.test(h.p)); yield* stow(m, false); m.body.act({ t: 'close' }); m.orders = m.body.orders(); return ok;
}
/** The beacon goes down beside the animal, not the other way about. */
function* pet(m: Mind, who: string): Task {
  m.look(); let b = m.beasts.find((q) => q.name === who); if (!b) { const seen = m.mem.has('pet', who, '', 1), at = seen?.area; for (const a of [at, 'bar', 'bridge', 'hop', 'captain', 'cargo', 'kitchen', 'hallN'].filter((q): q is string => !!q && m.plan.tiles.has(q) && m.way.enters(q))) { if (!(yield* goTo(m, a))) continue; m.look(); b = m.beasts.find((q) => q.name === who); if (b) break; } } if (!b) return false;
  if (!(yield* go(m, b.x, b.y, 0.9)) || !(yield* hold(m, /^ThiefBeacon$/))) return false; m.body.act({ t: 'drop' }); yield 6; return true;
}

// ---- the wizard --------------------------------------------------------------------------------
function* mischief(m: Mind): Task {
  const spots = ['bar', 'hallN', 'hallS', 'medLobby', 'cargoLobby', 'bridge', 'sciHall', 'secLobby', 'dorms'].filter((a) => m.plan.tiles.has(a)); if (!(yield* goTo(m, m.r.pick(spots)))) { cast(m, 'knock'); yield 10; return false; } let did = 0;
  if (m.here.length > 2 && (cast(m, 'guns') || cast(m, 'magics'))) { did++; yield 30; } { const deck = yield* hold(m, /^GuardianDeck$/); if (deck) { m.body.act({ t: 'tap', id: deck.id }); yield* busy(m); } }
  for (let i = 0; i < 14; i++) {
    m.look(); if (m.f.hp >= 3) { cast(m, 'jaunt'); yield* pause(m, 1); for (const a of ['maintN', 'maintS', 'dorms']) if (m.plan.tiles.has(a)) { yield* goTo(m, a, true); break; } return did > 0; }
    const l = m.here.filter((p) => !p.dead && !p.out && !p.down), t = l.sort((a, b) => near(m, a) - near(m, b))[0]; if (!t) { yield* pause(m, 2); if (i > 5) break; continue; } const d = near(m, t);
    if (d < 7 && d >= 1.8 && !cast(m, 'slip', t.x, t.y) && gift(m, 'smite')?.ready) { yield* go(m, t.x, t.y, 1.2, true); yield 1; continue; }
    if (d < 1.8 && (cast(m, 'smite', t.x, t.y) || cast(m, 'cluwne', t.x, t.y))) did++; else if (d > 2 && d < 7 && cast(m, 'rodform', t.x, t.y)) did++; else if (d < 7 && (yield* wave(m, t))) did++; else if (l.length > 2 && d < 4 && cast(m, 'repulse')) did++; else if (d > 3 && cast(m, 'fireball', t.x, t.y)) did++; else if (cast(m, 'slip', t.x, t.y)) did++; else if (cast(m, 'swap', t.x, t.y)) did++;
    else { const h = yield* hold(m, /^(Mjollnir|SingularityHammer)$/); if (h && d < 6) { yield* go(m, t.x, t.y, 1.2, true); m.body.act({ t: 'hit', id: t.id, x: t.x, y: t.y }); did++; } else if (gift(m, 'smite')?.ready && d < 7) yield* go(m, t.x, t.y, 1.2, true); }
    yield 24 + m.r.int(20);
  } return did > 0;
}

/** A wand, for as long as there is anything in it. The staff wants furniture instead. */
function* wave(m: Mind, t: SeenPerson): Task {
  const g = yield* hold(m, /^WeaponWand(Polymorph(Carp|Monkey)|Locker|Cluwne|Fireball)$|^AnimationStaff$/, (q) => q.v > 0); if (!g) return false; const at = g.p === 'AnimationStaff' ? [...m.mem.all(/^(Closet|Locker|Crate|Vending|Chair|Stool|Toolbox)/)].filter((q) => near(m, q) < 6).sort((a, b) => near(m, a) - near(m, b))[0] : t; if (!at) return false;
  m.body.act({ t: 'hit', id: at.id, x: at.x, y: at.y }); return true;
}

// ---- the ninja -----------------------------------------------------------------------------------
const nearest = (m: Mind, re: RegExp, ok: (f: { k: number }) => boolean = () => true) => m.plan.fixtures.filter((f) => re.test(f.p) && ok(f)).sort((a, b) => near(m, a) - near(m, b))[0];
function* touch(m: Mind, f: { x: number; y: number }): Task { if (!(yield* go(m, f.x, f.y, 1.4))) return false; while (!gift(m, 'gloves')?.ready) { yield 5; m.f = m.body.feel(); } if (!m.body.act({ t: 'power', s: 'gloves', x: f.x, y: f.y })) return false; yield* busy(m); m.f = m.body.feel(); return true; }
function* console_(m: Mind, re: RegExp): Task { for (const f of m.plan.fixtures.filter((q) => re.test(q.p)).sort((a, b) => near(m, a) - near(m, b)).slice(0, 3)) if (yield* touch(m, f)) return true; return false; }
function* feed(m: Mind): Task { const f = nearest(m, /^APC/, (q) => !m.missed.has(-q.k)); if (!f) return false; let n = 0; for (let i = 0; i < 6 && m.f.juice < 320; i++) if (yield* touch(m, f)) n++; else break; m.missed.set(-f.k, m.now + 200); return n > 0; }
function* doors(m: Mind): Task {
  let n = 0; for (let i = 0; i < 5; i++) { const f = nearest(m, /^Airlock/, (q) => !m.missed.has(-q.k)); if (!f || m.f.juice < 20) break; m.missed.set(-f.k, m.now + 5000); const w = m.plan.w; if (!(yield* go(m, f.x, f.y, 1.4))) continue; if (yield* touch(m, f)) { n++; m.way.broken.add(Math.floor(f.y) * w + Math.floor(f.x)); } yield 8; } return n > 0;
}
function* plant(m: Mind, area: string): Task {
  if (!(yield* goTo(m, area))) return false; m.look(); const t = [...m.mem.all(/^(Table|Computer|Machine|Rack|Closet|Locker|Vending)/)].filter((q) => near(m, q) < 9).sort((a, b) => near(m, a) - near(m, b))[0]; if (!t || !(yield* go(m, t.x, t.y, 1.3)) || !(yield* hold(m, /^SpiderCharge$/))) return false;
  m.body.act({ t: 'tap', id: t.id }); yield* busy(m); yield 6; if (has(m, /^SpiderCharge$/)) return false; for (const a of m.plan.next(area)) if (yield* goTo(m, a, true)) break; yield* pause(m, 8); return true;
}

// ---- the changeling ---------------------------------------------------------------------------------
const corpse = (m: Mind) => { if (m.here.some((p) => !p.dead && !p.out)) return undefined; return m.here.find((p) => p.dead && !p.metal && !p.zombie && !m.f.forms.includes(p.name)); };
/** Whoever they fancy next: the same one until it works or keeps failing. */
function prey(m: Mind): string { const l = m.crew.filter((c) => c.n !== m.body.name && !/^(StationAi|Borg)$/.test(c.j) && !m.f.forms.includes(c.n) && (m.fails.get(`eat:${c.n}`) ?? 0) < 2 && !m.mem.has('dead', c.n, '', 3)); return l.length ? l[(m.body.id * 7 + m.f.forms.length * 13 + [...m.fails.values()].reduce((a, b) => a + b, 0)) % l.length].n : ''; }
function* eat(m: Mind, who: string, late: boolean): Task { if (!m.f.forms.includes(who)) { yield* murder(m, who, late); if (!m.f.forms.includes(who)) return false; } return !m.orders?.goals.some((g) => g.k === 'face' && g.who === who) || (yield* wear(m, who)); }
export function* feast(m: Mind, p: SeenPerson): Task {
  if (!gift(m, 'devour') || !(yield* go(m, p.x, p.y, 1.1))) return false; m.look(); const t = m.here.find((q) => q.id === p.id); if (!t?.dead || !m.body.act({ t: 'power', s: 'devour', x: t.x, y: t.y })) return false; yield* busy(m); yield 2; yield* busy(m); m.f = m.body.feel(); if (!m.f.forms.includes(p.name)) return false;
  if (m.orders?.goals.some((g) => g.k === 'face' && g.who === p.name)) { yield* free(m); m.body.act({ t: 'verb', id: p.id, v: 'search' }); m.body.act({ t: 'strip', id: p.id, slot: 'id' }); yield* busy(m); yield* stow(m, false); } m.bloodyAt = m.now; m.orders = m.body.orders(); return true;
}
/** Their face, and their card if it came away with them. */
function* wear(m: Mind, who: string): Task {
  if (m.here.some((p) => !p.dead)) return false; if (!m.body.act({ t: 'power', s: `become:${who}` })) return false; yield* busy(m); m.f = m.body.feel(); const c = [...m.own.values()].find((i) => /IDCard|PDA/.test(i.p) && i.name.includes(who)); if (c && (yield* hold(m, c.id)) && active(m)) { if (m.f.worn.id) { m.body.act({ t: 'move', id: m.f.worn.id.id, to: { k: 'floor', x: m.f.x, y: m.f.y } }); yield 4; } m.body.act({ t: 'move', id: c.id, to: { k: 'slot', s: 'id' } }); yield 6; } return m.f.guise === who;
}
function* prick(m: Mind, p: SeenPerson): Task { if (!(yield* go(m, p.x, p.y, 1.2))) return false; m.look(); const t = m.here.find((q) => q.id === p.id); const ok = !!t && cast(m, 'sting', t.x, t.y); yield 6; m.f = m.body.feel(); return ok; }

// ---- those with no post to go to -----------------------------------------------------------------------
/** A stranger's time between errands: somewhere out of the way, or somewhere to see people. */
export function lodger(m: Mind, add: Offer) {
  const c = m.mem.note('need', { what: 'time to kill', src: 'felt' }), shy = m.orders?.k === 'ninja', l = (shy ? ['maintN', 'maintS', 'maintE', 'maintW'] : ['bar', 'hallN', 'hallS', 'library', 'dorms', 'chapel', 'arrivals']).filter((a) => m.plan.tiles.has(a)); const spots = l.length ? l : [...m.plan.tiles.keys()].filter((a) => m.plan.maint(a));
  add({ id: 'lodge', name: 'Look around', about: 'nobody', score: 30, why: 'they have nowhere to be', cites: [c], kind: 'look', run: (q) => part(q, 'Look around', wander(q, spots)), cool: 3 });
}
function* wander(m: Mind, l: string[]): Task { if (!l.length || !(yield* goTo(m, m.r.pick(l)))) return false; m.look(); if (m.orders?.k === 'skeleton' && m.here.length && m.dice(0.5)) m.emote(m.r.pick(['rattles.', 'clacks their jaw.', 'waves with too few fingers.', 'plays a rib like a xylophone.'])); yield* pause(m, m.r.range(8, 25)); return true; }
