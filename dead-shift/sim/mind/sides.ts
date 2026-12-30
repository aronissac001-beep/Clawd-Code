// Being on a side: the dead who walk and those who carry it, the revolution, and what
// everybody else does when they find out. Private until it shows, for bots as for players.
import { doorsOf } from './silicon.ts';
import type { Offer } from './jobs.ts';
import { PROTOS } from '../content.ts';
import type { Mind } from './mind.ts';
import type { Item, SeenPerson } from './types.ts';
import { active, breathe, fetch, find, free, go, goTo, has, hold, part, pause, pick, seeing, stow, stowAll } from './tasks.ts';
import type { Task } from './tasks.ts';
import { hand } from './goals.ts';
import { alone, murder } from './shift.ts';

const jobOf = (m: Mind, who: string) => m.crew.find((c) => c.n === who)?.j ?? m.mem.of_(who).job;
const BOSS = /^(Captain|HeadOfPersonnel|HeadOfSecurity|ChiefEngineer|ChiefMedicalOfficer|ResearchDirector|Quartermaster)$/;
export const GUARDED = /Security|Warden|Detective/;
const near = (m: Mind, p: { x: number; y: number }) => Math.hypot(p.x - m.f.x, p.y - m.f.y);
/** One of theirs, on whichever side that is. */
export const mate = (m: Mind, who: string) => !!m.orders?.side?.mates.includes(who) || !!m.orders?.with?.includes(who);
export const BLADE = /^(EnergySword|EnergyDagger|FireAxe|CombatKnife|Kukri|Machete|KitchenKnife|Butch|Spear|BaseBallBat|Crowbar|Toolbox|Welder|Wrench|FireExtinguisher|Stunbaton)/;
const SHIELD = /^RiotShield$/;
const GUN = (i: { p: string }) => !!PROTOS[i.p]?.gun && !/CHIMP|Taser/.test(i.p);
/** What it takes to stop something the size of a shuttle, and the things that take it. */
const LETHAL = /^Weapon(Rifle|Shotgun|LaserCarbine|LaserGun|Pistol|Revolver|SubMachine|Sniper|AdvancedLaser)/;
/** What is worth unlocking the armoury for, and what a sidearm will not stop. */
const LONG = /^Weapon(Rifle|Shotgun|LaserCarbine|SubMachine|Sniper|AdvancedLaser)/, VAST = /^(dragon|bear|operative|cyborg)$/;
export const BIG = /^(dragon|ratKing|bear|operative|cyborg|pirate|cultist|heretic)$/;
/** The blood-red suits everybody has heard about. */
export const redSuit = (p: { wears: string[] }) => p.wears.some((q) => /Hardsuit(Syndie|Juggernaut|Cybersun)|HardsuitSyndieElite/.test(q));
/** Whether somebody plainly came to do the crew harm, going by how they look: an operative's suit, or a make of machine nobody aboard uses. */
export const hostile = (m: { body: { kind: string }; orders: Mind['orders'] }, p: { wears: string[]; alien?: string; mark?: string }): '' | 'operative' | 'cyborg' | 'pirate' | 'cultist' | 'heretic' => (/^(xenoborg_|synd_sec)/.test(m.body.kind) || /^(raider|pirate|cult)$/.test(m.orders?.side?.k ?? '') ? '' : p.mark ? (p.mark as 'cultist') : p.alien ? 'cyborg' : redSuit(p) ? 'operative' : p.wears.some((q) => /HardsuitPirate/.test(q)) ? 'pirate' : '');
/** Everybody who is not one of them is the job. */
const alien = (m: Mind) => /^(xenoborg_|synd_sec)/.test(m.body.kind);
const raider = (m: Mind) => /^(raider|pirate)$/.test(m.orders?.side?.k ?? '') || !!m.orders?.side?.rite?.shown;
const heavy = (m: Mind) => has(m, LETHAL, LOADED) || (has(m, LETHAL, GUN) && !!spare(m));
/** Whether they have what the job needs: anything loaded for most things, a long gun for the worst of them. */
const fit = (m: Mind, who: string) => (VAST.test(who) || (PACK.test(who) && infested(m) && m.can('longgun')) ? has(m, LONG, LOADED) : heavy(m));
const LOADED = (i: { p: string; v: number }) => GUN(i) && i.v > 0;
/** A magazine that fits something they carry. */
const spare = (m: Mind) => { const fits = kit(m).filter(GUN).flatMap((i) => PROTOS[i.p]?.gun?.mags ?? []); return fits.length ? kit(m).find((i) => PROTOS[i.p]?.ammo && i.v > 0 && fits.some((t) => PROTOS[i.p].tags?.includes(t))) : undefined; };
const kit = (m: Mind) => [...(m.f.hands.filter(Boolean) as Item[]), ...Object.values(m.f.worn), ...m.own.values()];
/** Bullets back in the gun, or the gun back on the charger, before it is needed again. */
function* rearm(m: Mind): Task {
  const g = kit(m).find((i) => LETHAL.test(i.p) && GUN(i)); if (!g) return false; const mags = PROTOS[g.p]!.gun!.mags;
  if (mags) { const re = /^Magazine(?!Box)(?!.*(Empty|Practice))/, ok = (i: { p: string; v?: number }) => mags.some((t) => PROTOS[i.p]?.tags?.includes(t)) && i.v !== 0; const i = spare(m) ?? (yield* fetch(m, re, 'a magazine', { ok })); if (!i) return false; if (g.v > 0) { yield* stow(m, false); return true; } if (active(m)?.id === i.id) yield* stow(m, false); m.rummage(); const h = yield* hold(m, g.id); return !!h && (yield* reload(m, h)) && (yield* stow(m, false)); }
  if (!PROTOS[g.p]!.battery || g.v > 4) return false; const c = m.plan.find(/^WeaponCapacitorRecharger/).filter((f) => m.way.enters(f.area)).sort((a, b) => near(m, a) - near(m, b))[0]; if (!c || !(yield* go(m, c.x, c.y, 1.3)) || !(yield* hold(m, g.id))) return false; m.look(); const t = m.mem.all(/^WeaponCapacitorRecharger/).find((q) => near(m, q) < 2.2); if (!t) return false;
  m.body.act({ t: 'tap', id: t.id }); yield 6; if (active(m)) return false; for (let i = 0; i < 20; i++) { m.look(); if (foes(m).length) break; yield* pause(m, 3); } m.body.act({ t: 'tap', id: t.id }); yield 6; m.f = m.body.feel(); yield* stow(m, false); return true;
}
/** About how much harm somebody does in a second with what is in their hands. */
const force = (p: string | undefined) => { const d = p ? PROTOS[p] : undefined; if (d?.gun) return 22; const q = d?.melee; return q ? Object.values(q.damage).reduce((a, b) => a + (b ?? 0), 0) * (q.rate ?? 1) * 0.75 : 3.5; };
/** How a fight with what is in front of them is likely to go: how many times over they could take what it would cost to finish it, sharing it with whoever is beside them. */
function odds(m: Mind, close: Foe[]): number {
  const lot = close.filter((b) => !b.out && near(m, b) < 7), sum = lot.reduce((n, b) => n + Math.min(200, b.tough ?? 100), 0) || 1, best = kit(m).filter((i) => !PROTOS[i.p]?.gun || i.v > 0).reduce((n, i) => Math.max(n, force(i.p)), force(undefined)), pals = m.here.filter((q) => !q.zombie && !q.down && !q.dead && !q.cuffed && near(m, q) < 7);
  const all = best + pals.reduce((n, q) => n + Math.max(...q.holds.map(force), 3.5) * 0.7, 0), time = sum / all, cost = time * 8 * Math.max(1, lot.length * 0.55) * (best > 20 && near(m, lot[0] ?? { x: 99, y: 99 }) > 2.5 ? 0.45 : 1) / (pals.length * 0.8 + 1); return [100, 85, 60, 35, 12][Math.min(4, m.f.hp)] / cost;
}
export const armed = (m: Mind) => has(m, /^Weapon/, GUN) || has(m, BLADE);

/** Those whose job it is to go towards the noise. */
const keeper = (m: Mind) => GUARDED.test(m.body.job) || m.body.job === 'SalvageSpecialist';
/** With nobody left to do it, whoever has the keys to the armoury does. So does anybody holding something out of it. */
const deputy = (m: Mind) => !m.body.kind && !m.caretaker && ((infested(m) || m.mem.of('beast', 30).some((f) => f.who === 'dragon' && f.s !== 'dead' && m.now - f.t < 240)) && has(m, LONG, LOADED) || infested(m) && (m.body.job === 'Captain' && !m.mem.of('person', 20).some((f) => m.now - f.t < 300 && f.who !== m.body.name && GUARDED.test(jobOf(m, f.who)) && !m.mem.has('dead', f.who, '', 20) && !m.mem.has('hurt', f.who, '', 20))));
/** Ready to walk into the room with something large in it. */
export const ready = (m: Mind) => keeper(m) && heavy(m);
/** The newest word of anything that has to be hunted, however sure the one who said it was. */
export const trail = (m: Mind, big = false) => m.mem.of('beast', 20).filter((f) => f.s !== 'dead' && f.area && (BIG.test(f.who) || (!big && PACK.test(f.who))) && m.now - f.t < 420).sort((a, b) => b.t - a.t)[0];
/** Something enormous is loose, as far as they have heard. */
export const menace = (m: Mind) => { const f = trail(m, true); return !!f && m.now - f.t < 240; };
/** Where something enormous was last heard of, while the word is fresh. */
export const lair = (m: Mind) => { const f = trail(m, true); return f && m.now - f.t < 150 ? f : undefined; };
/** Somebody with a gun was on their feet by the security desk not long ago, and nothing has got in since. */
const guarded = (m: Mind) => m.mem.of('person', 25).some((f) => f.area.startsWith('sec') && m.now - f.t < 150 && GUARDED.test(jobOf(m, f.who)) && !m.mem.has('dead', f.who, '', 20)) && !m.mem.of('beast', 30).some((f) => f.area.startsWith('sec') && f.s !== 'dead' && m.now - f.t < 150);
const OPEN = /^(hall|bar$|evac|arrivals|maint|pod|sol|crystal|engine|rock|secLobby|foyer|sciHall|secHall|salvage)/;
/** The nearest room with a door on it that is well clear of the thing. Halls are where people get caught, so a short walk counts for more than a long way off, and a crowd draws it. */
function hideaway(m: Mind, bx: number, by: number, bad: string): string {
  let best = '', top = -1e9; for (const a of m.plan.tiles.keys()) {
    if (OPEN.test(a) || a === bad || !m.way.enters(a)) continue; const [x, y] = m.plan.middle(a), off = Math.hypot(x - bx, y - by), walk = Math.hypot(x - m.f.x, y - m.f.y), here = m.here.length && a === m.area ? m.here.length : new Set(m.mem.of('person', 30).filter((q) => q.area === a && m.now - q.t < 90).map((q) => q.who)).size;
    const past = walk > 6 && Math.hypot((x + m.f.x) / 2 - bx, (y + m.f.y) / 2 - by) < 9 ? 25 : 0, v = Math.min(24, off) * 1.6 - walk - past - Math.max(0, here - 3) * 8 + (a === m.area ? 6 : 0); if (v > top) { top = v; best = a; }
  } return best;
}
/** Where to lie up when the way to medbay, or medbay itself, has something in it. Nothing if it is clear as far as they know. */
export function refuge(m: Mind): string {
  const den = trail(m); if (!den || m.now - den.t > 200) return ''; const [bx, by] = m.plan.middle(den.area), [x, y] = m.plan.middle('medLobby'), off = Math.hypot(x - bx, y - by), dx = x - m.f.x, dy = y - m.f.y, l = dx * dx + dy * dy || 1, a = Math.max(0, Math.min(1, ((bx - m.f.x) * dx + (by - m.f.y) * dy) / l)), past = Math.hypot(m.f.x + dx * a - bx, m.f.y + dy * a - by);
  return off < 14 || (a > 0.1 && past < 8) ? hideaway(m, bx, by, den.area) : '';
}
/** Something with teeth was seen in there a moment ago, and nobody has dealt with it as far as they know. */
export const prowled = (m: Mind, area: string) => !keeper(m) && m.mem.of('beast', 30).some((f) => f.area === area && f.s !== 'dead' && PACK.test(f.who) && m.now - f.t < 45);
/** Everything they came to do is done, except getting home. */
/** An order that sees to itself: the AI never boards anything, so once the shuttle is on its way there is nothing left to do about it. */
export const moot = (m: Mind, g: { k: string; who?: string }) => g.k === 'kill' && m.crew.find((c) => c.n === g.who)?.j.replace(/ /g, '') === 'StationAi';
export const spent = (m: Mind) => { const o = m.orders?.goals ?? []; return o.length > 1 && o.some((g) => g.k === 'escape') && o.every((g) => g.done || g.k === 'escape' || moot(m, g)); };
/** Out of the halls, behind a door, and quiet until there is better news. */
function* shelter(m: Mind, any = false): Task {
  const word = () => (any ? trail(m) : lair(m)) ?? nest(m), f = word(); if (!f) return false; const [bx, by] = m.plan.middle(f.area), to = hideaway(m, bx, by, f.area); if (!to) return false;
  if (m.area !== to) { if (m.quiet(60) && m.dice(0.3)) m.tell(['shelter'], { where: m.where(to) }, { ch: m.radio('Common') }); if (!(yield* goTo(m, to, true))) return false; }
  if (!armed(m) && !m.nature.has('gentle')) { const t = m.mem.all(BLADE).filter((q) => near(m, q) < 8 && m.plan.areaAt(q.x, q.y) === m.area).sort((a, b) => near(m, a) - near(m, b))[0]; if (t && (yield* pick(m, t))) yield* stow(m, false); } // something heavy to hand, just in case
  for (let i = 0; i < 50; i++) { m.look(); if (foes(m).length || m.f.hp >= 2 || !word() || word()!.area === m.area) break; yield* pause(m, 2); } return true;
}
/** The worst of them are not to be hunted alone, or with a sidearm, unless that is all there is. */
/** How many more of them there are than this lot can handle: a rifle is worth several people with crowbars. */
const outnumbered = (m: Mind, close: Foe[]) => { const pack = close.filter((b) => (b.tough ?? 0) >= 40 && (b.tough ?? 0) <= 200 && !BIG.test(b.kind ?? '') && !b.out).length; if (pack < 3) return 0; const friends = m.here.filter((q) => !q.zombie && !q.down && !q.dead && !q.cuffed).length; return pack - (friends + 1) * (heavy(m) ? 3.5 : has(m, /^Weapon/, GUN) ? 2.2 : 1.3); };
const swarmed = (m: Mind) => m.swarm.n >= 4 && m.now - m.swarm.t < 240;
/** Its fish come from where it lives: going after them there is going after it. */
const worst = (m: Mind, who: string, area: string) => (who !== 'dragon' && m.mem.of('beast', 30).some((f) => f.who === 'dragon' && f.s !== 'dead' && m.now - f.t < 200 && (f.area === area || m.plan.next(f.area).includes(area) || m.mem.has('event', '', 'rift', 0)?.area === area)) ? 'dragon' : who);
/** How many of the others who carry guns ought to be beside them first: two for a dragon, if there are two left. */
const wants = (m: Mind, who: string) => (who !== 'dragon' ? 1 : Math.min(2, Math.max(1, new Set(m.mem.of('person', 30).filter((f) => m.now - f.t < 240 && f.who !== m.body.name && GUARDED.test(jobOf(m, f.who)) && !m.mem.has('dead', f.who, '', 20) && !m.mem.has('hurt', f.who, '', 20)).map((f) => f.who)).size)));
/** Nobody hunts a dragon in the first minutes: they arm, stay together and go in with everybody when the rift is announced. */
const holds = (m: Mind) => { if (m.can('dragon:met')) { m.rest('dragon:met', 900); m.rest('dragon:hold', 240); } return !m.can('dragon:hold') || m.now - (m.mem.has('event', '', 'rift', 0)?.t ?? -999) < 150; };
const dares = (m: Mind, who: string) => who === 'dragon' && holds(m) ? false : (!VAST.test(who) && !infested(m)) || ((fit(m, who) || !m.can('beast:gun')) && (m.here.filter((p) => !p.down && !p.dead && GUARDED.test(p.job)).length >= wants(m, who) || (who !== 'dragon' && !m.can('dead:wait') && !m.mem.of('person', 30).some((f) => m.now - f.t < 240 && GUARDED.test(jobOf(m, f.who)) && !m.mem.has('dead', f.who, '', 20)))));
/** Follows the reports from room to room, and looks around where they run out. */
function* track(m: Mind): Task {
  const been = new Map<string, number>(); for (let i = 0, blank = 0; i < 9 && blank < 4; i++) {
    const f = trail(m), fresh = f && f.t > (been.get(f.area) ?? -1), next = fresh ? f.area : m.plan.next(m.area).filter((a) => !been.has(a) && m.way.enters(a) && !/^(engine|crystal|solar|yard|pod|rock)/.test(a)).sort((a, b) => +m.plan.maint(b) - +m.plan.maint(a))[0]; if (!next) break; if (!fresh) blank++;
    const eyes = fresh && f.src === 'saw' && !m.plan.maint(next); if (!(yield* eyes ? go(m, f.x, f.y, 3, true) : goTo(m, next, true)) && !f) break; been.set(next, m.now); m.look(); if (foes(m).length) return true; if (f && f.area === next && m.now - f.t > 6) m.mem.drop(f);
  } return true;
}

/** A cyborg is no more fond of being bitten than anybody else, and has nothing to bite back with. */
export function shy(m: Mind, add: Offer) {
  const p = foes(m)[0]; if (!p?.tough || near(m, p) > 5 || m.f.cuffed) return;
  add({ id: 'dead:run', name: `Get away from the ${p.what}`, about: 'nobody', score: 119, why: 'it bites', cites: [m.mem.has('beast', p.kind, '', 1)], kind: 'safety', urgent: true, run: (m) => part(m, 'Run for it', escape(m)), cool: 0 });
}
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
  for (let i = 0; i < 10; i++) { m.look(); const p = seeing(m, name); if (!p) { if (yield* find(m, name, 1.2, true)) continue; break; } if (near(m, p) > 1.3) { yield* go(m, p.x, p.y, 1.1, true); continue; } m.strike({ t: 'hit', id: p.id, x: p.x, y: p.y }); m.missed.set(-who.id, m.now); yield 14; m.orders = m.body.orders(); if (mate(m, name) || ++shots > 1) break; yield 75; }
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
    m.strike({ t: 'hit', id: p.id, x: p.x, y: p.y }); yield 10;
  }
  // Nobody here: go where people were, or where people usually are.
  const last = m.mem.of('person', 10).filter((f) => f.area && f.area !== m.area && !m.mem.has('undead', f.who, '', 5))[0]; if (last) m.mem.drop(last);
  const list = ['bar', 'hallN', 'hallS', 'medbay', 'medLobby', 'dorms', 'cargoLobby', 'sciHall', 'engLobby', 'secLobby', 'library', 'arrivals', 'evac', 'kitchen', 'hydro', 'rnd', 'cargo', 'engBay', 'bridge'].filter((a) => m.plan.tiles.has(a) && a !== m.area);
  if (m.dice(0.3)) m.body.act({ t: 'say', ch: 'local', text: 'x' }); yield* goTo(m, last && m.dice(0.7) ? last.area : m.r.pick(list), true); yield 10; return true;
}

// ---- everybody else -------------------------------------------------------------------------
interface Foe { id: number; name: string; what?: string; x: number; y: number; out: boolean; down?: boolean; dead: boolean; tough?: number; kind?: string }
/** A whole nest of them came up at once, as the hazard desk said over the speakers or as they saw for themselves, and it is not known to be over. */
const infested = (m: Mind) => swarmed(m) || !!nest(m);
const nest = (m: Mind) => { const f = m.mem.has('event', '', 'horde', 0); return f && m.now - f.t < (m.mem.of('beast', 20).some((b) => PACK.test(b.who) && b.s !== 'dead' && b.t > f.t && m.now - b.t < 240) ? 900 : 200) ? f : undefined; };
/** Not large, but they come in numbers and a stick is slow work. */
const PACK = /slime|spider|tarantula|hunter|guard|nurse|midwife|adder|cobra|snake|carp|shark|^rat$/i;
/** Whatever is here and means them harm: the walking dead, and beasts, nearest first. */
export const foes = (m: Mind): Foe[] => [...m.here.filter((p) => !p.dead && (p.zombie || (alien(m) ? !p.alien && !redSuit(p) && (!p.metal || p.name === m.f.foe) && !mate(m, p.name) : raider(m) ? !p.out && !p.cuffed && !mate(m, p.name) && !redSuit(p) && (near(m, p) < 4.5 || p.name === m.f.foe || GUARDED.test(p.job) || p.holds.some((h) => !!PROTOS[h]?.gun)) : !p.out && !p.cuffed && !mate(m, p.name) && !!hostile(m, p)))).map((p) => { const h = hostile(m, p); return p.zombie || !h ? p : { ...p, tough: 200, what: h === 'cyborg' ? 'hostile cyborg' : h, kind: h }; }) as Foe[], ...m.beasts.filter((b) => b.wild && !b.dead)].sort((a, b) => near(m, a) - near(m, b));
/** Next door to the tear, on the way in: worked out the same way by everybody, so nobody has to be told where. */
/** Where on that doorstep: about fourteen steps from the middle of the bad room, the same spot for everybody. */
const mark = (m: Mind, by: string, area: string): [number, number] => { const [x, y] = m.plan.middle(area); let best: [number, number] = m.plan.middle(by), bd = 1e9; for (const k of m.plan.tiles.get(m.plan.real(by)) ?? []) { const tx = (k % m.plan.w) + 0.5, ty = Math.floor(k / m.plan.w) + 0.5, d = Math.abs(Math.hypot(tx - x, ty - y) - 14); if (m.plan.base[k] === 1 && d < bd - 0.01) { bd = d; best = [tx, ty]; } } return best; };
const doorstep = (m: Mind, area: string) => m.plan.next(area).filter((a) => m.way.enters(a) && !m.plan.maint(a) && !/^(pod|solar|yard|rock|engine|crystal|ai|vault)/.test(a)).sort((a, b) => +/^hall/.test(b) - +/^hall/.test(a) || (a < b ? -1 : 1))[0];
const able = (m: Mind) => m.here.filter((p) => !p.down && !p.dead && !p.out && !p.cuffed && !p.zombie && Math.hypot(p.x - m.f.x, p.y - m.f.y) < 9).length;
/** Something that bites into metal, for those with no gun. */
const SHARP = (m: Mind) => has(m, /^(FireAxe|EnergySword|Claymore|EnergyKatana|Truncheon|Chainsaw|Sledge)/);
/** A gun somebody dropped, close enough to snatch up. */
const fallen = (m: Mind, b: Foe | undefined) => [...m.mem.things.values()].filter((q) => LONG.test(q.p) && !m.missed.has(q.id) && near(m, q) < 9 && (!b || Math.hypot(b.x - q.x, b.y - q.y) > 1.6 || near(m, b) > 5)).sort((p, q) => near(m, p) - near(m, q))[0];
/** Somewhere to shoot from: in plain view of it, and further off than its owner will chase while it is unfinished. */
function perch(m: Mind, r: { x: number; y: number }): [number, number] | null {
  let best: [number, number] | null = null, top = 1e9; const bad = foes(m); for (let i = 0; i < 40; i++) for (const d of [9.6, 10.4]) {
    const a = (i * Math.PI) / 20, x = r.x + Math.cos(a) * d, y = r.y + Math.sin(a) * d, k = Math.floor(y) * m.plan.w + Math.floor(x); if (x < 1 || y < 1 || m.plan.base[k] !== 1 || m.way.risky(k, m.now) || !m.way.clear(x, y, r.x, r.y)) continue;
    const v = Math.hypot(x - m.f.x, y - m.f.y) + bad.reduce((n, b) => n + Math.max(0, 5 - Math.hypot(b.x - x, b.y - y)) * 3, 0); if (v < top) { top = v; best = [Math.floor(x) + 0.5, Math.floor(y) + 0.5]; }
  } return best;
}
/** Shoots at a thing that cannot shoot back: so many rounds, from a few steps off, with nobody of their own in the way. */
function* riddle(m: Mind, r: { id: number; x: number; y: number }, n: number): Task {
  const g = (yield* hold(m, LONG, LOADED)) ?? (yield* hold(m, LETHAL, LOADED)); if (!g) return false; if (PROTOS[g.p]?.grip) yield* both(m); if ((near(m, r) < 9 && foes(m).some((b) => near(m, b) < 9)) || near(m, r) > 11.5 || !m.way.clear(m.f.x, m.f.y, r.x, r.y)) { const at = perch(m, r); if (!(at ? yield* go(m, at[0], at[1], 0.7, true) : yield* go(m, r.x, r.y, 6, true))) return false; yield* turn(m, r); if (foes(m).some((b) => near(m, b) < 3)) return false; } const k = PROTOS[g.p]!.gun!; let shot = 0;
  for (let i = 0; i < n; i++) { if (inWay(m, r as Foe)) { yield* go(m, m.f.x + m.r.range(-1.5, 1.5), m.f.y + m.r.range(-1.5, 1.5), 0.5, true); continue; } m.strike({ t: 'hit', id: r.id, x: r.x, y: r.y }); shot++; yield Math.max(5, Math.round(20 / k.rate)) + m.r.int(3); if (m.now - m.toastAt < 1 && /empty|flat/.test(m.toast)) { m.toastAt = -99; if (!(yield* reload(m, g))) return shot > 1; } }
  m.look(); return shot > 0;
}
/** Alone it is a meal. So: something heavy in hand, meet next door, and all go in at once. */
function rally(m: Mind, add: Offer, guard: boolean) {
  const f = m.mem.has('event', '', 'rift', 0), t = m.nature.trait, age = f ? m.now - f.t : 999; if (!f?.area || m.body.kind || m.caretaker || m.f.hp >= (heavy(m) ? 3 : 2) || m.f.cuffed || age > 150 || m.nature.has('gentle') || !m.can('barehanded')) return; guard ||= has(m, LONG, LOADED); if (!guard && (t.bravery < 34 || spent(m) || /Doctor|Paramedic|Medical|Psychologist|Chaplain/.test(m.body.job))) return;
  add({ id: 'rally', name: 'Go in together', about: 'nobody', score: guard ? (heavy(m) ? 105 : 98) : 93, why: 'one at a time they get eaten', cites: [f], urgent: true, kind: 'safety', run: (m) => part(m, 'Go in together', (function* (): Task {
    if (!armed(m)) { yield* fetch(m, BLADE, 'something heavy'); yield* stow(m, false); } if (!armed(m) && !guard && t.bravery < 60) { m.rest('barehanded', 150); return false; } const by = doorstep(m, f.area), start = f.t;
    // Everybody heard the same announcement, so everybody knows when a minute is up.
    if (by && m.now - start < 38) { if (m.quiet(20) && m.dice(0.5)) m.tell(['rally'], { where: m.where(by) }, { ch: m.radio('Common') }); const [cx, cy] = mark(m, by, f.area); if (!(yield* go(m, cx + m.r.range(-1.5, 1.5), cy + m.r.range(-1, 1), 2, true))) yield* goTo(m, by, true); /* cut off by the thing itself: go in from this side when the others do */ while (m.now - start < 44) { m.look(); if (foes(m).some((b) => near(m, b) < 5)) break; yield* pause(m, 1); } }
    m.look(); const ahead = new Set(m.mem.of('person', 20).filter((q) => q.area === f.area && m.now - q.t < 40).map((q) => q.who)).size; if (able(m) + ahead < (heavy(m) ? 1 : 2)) return false; if (m.dice(0.4)) m.tell(['rally.go'], {}, { quick: true });
    const shut = m.way.enters(f.area) ? [] : doorsOf(m, f.area).filter((k) => !m.way.broken.has(k)); for (const k of shut) m.way.broken.add(k); // the AI is holding them open, or it is not: try the handle
    m.brave = true; try {
      m.bold = m.now + 45; if (!(yield* goTo(m, f.area, true))) return false; const all = m.plan.tiles.get(m.plan.real(f.area)) ?? []; let lost = 0, hits = 0, done = false;
      for (let i = 0; i < 120; i++) {
        m.look(); m.bold = m.now + 10; if (m.f.hp >= 3) break; const r = [...m.mem.things.values()].find((q) => q.p === 'CarpRift'), b = foes(m)[0]; // Bullets break it and crowbars hardly scratch it. So whoever has a gun and a moment shoots the rift, and the others keep its owner busy.
        if (!heavy(m)) { const lay = fallen(m, b); if (lay) { m.f = m.body.feel(); if (active(m)) { m.body.act({ t: 'drop' }); yield 2; } if (yield* pick(m, lay)) continue; } }
        if (r && heavy(m) && (!b || near(m, b) > 3.2) && (yield* riddle(m, r, b ? 4 : 12))) { hits++; continue; }
        if (b && near(m, b) < (heavy(m) ? 9 : r && !SHARP(m) ? 9 : 2.4)) { yield* battle(m, 8); continue; }
        if (!r) { if (hits) { hits = 0; lost = 0; if (!done) { done = true; m.tell(['rift.gone'], {}, { ch: m.radio('Common'), quick: true }); } continue; } if (done && ++lost > 2) { m.mem.drop(f); return true; } if (++lost > 7 || !all.length) { m.mem.drop(f); return false; } const k = m.r.pick(all); yield* go(m, (k % m.plan.w) + 0.5, Math.floor(k / m.plan.w) + 0.5, 1.5, true); continue; }
        if (near(m, r) > 1.4 && !(yield* go(m, r.x, r.y, 1.2, true))) { if (b && near(m, b) < 7) yield* battle(m, 8); else if (++lost > 9) return false; continue; } if (!(yield* hold(m, BLADE))) yield* free(m); m.strike({ t: 'hit', id: r.id, x: r.x, y: r.y }); hits++; yield 12 + m.r.int(5);
      } return true;
    } finally { m.brave = false; for (const k of shut) m.way.broken.delete(k); }
  })()), cool: 5 });
}
/** A tear in space aboard: somebody has to go and break it while it can still be broken. */
function tear(m: Mind, add: Offer, guard: boolean) {
  const f = m.mem.has('event', '', 'rift', 0); if (!guard || !f || !f.area || m.body.kind || m.f.hp >= 2 || m.f.cuffed || m.now - f.t > 170) return; const t = m.nature.trait, keen = (guard ? 60 : 0) + t.bravery * 0.5 + (armed(m) ? 24 : 0); if (keen < 62) return;
  add({ id: 'rift', name: 'Break the rift', about: 'nobody', score: guard ? 96 : 88, why: 'it has to be broken before it is complete', cites: [f], urgent: true, run: (m) => part(m, 'Break the rift', (function* (): Task {
    if (!armed(m)) { yield* fetch(m, BLADE, 'something heavy'); yield* stow(m, false); } if (!(yield* goTo(m, f.area, true))) return false;
    for (let i = 0; i < 90; i++) { m.look(); if (foes(m).some((b) => near(m, b) < 5) || m.f.hp >= 2) return true; const r = [...m.mem.things.values()].find((q) => q.p === 'CarpRift'); if (!r) { m.mem.drop(f); return i > 0; } if (heavy(m) && (yield* riddle(m, r, 6))) continue; if (near(m, r) > 1.4) { if (!(yield* go(m, r.x, r.y, 1.2, true))) return false; } if (!i && !(yield* hold(m, BLADE))) yield* free(m); m.strike({ t: 'hit', id: r.id, x: r.x, y: r.y }); yield 18 + m.r.int(6); } return true;
  })()), cool: 6 });
}
/** What to do about somebody who should be lying down, or something that should not be here. */
function living(m: Mind, add: Offer) {
  const close = foes(m), t = m.nature.trait, guard = keeper(m) || deputy(m);
  if (m.bold > m.now && m.goal?.id === 'rally' && m.f.hp < 3 && m.here.some((q) => !q.down && !q.dead && !q.zombie)) return; // no second thoughts with the others beside them
  if (close.length && !m.body.kind) {
    const extra = m.caretaker ? 0 : outnumbered(m, close); if (extra > 0 || close.length > 3) m.swarm = { t: m.now, n: close.length };
    const p = close[0], small = (p.tough ?? 999) <= 200 && !BIG.test(p.kind ?? ''), f = m.mem.has(p.tough ? 'beast' : 'undead', p.tough ? p.kind : p.name, '', 1), friends = m.here.filter((q) => !q.zombie && !q.down && !q.dead).length, nerve = t.bravery * 0.5 + (armed(m) ? 24 : -10) + (guard ? 34 : 0) + Math.min(5, friends) * (p.tough ? 9 : 5) - (small ? Math.min(5, close.length) * 6 : close.length * 13) - (small && p.tough && m.f.hp >= 2 && near(m, p) < 1.8 && !m.caretaker ? 0 : m.f.hp * 17) /* too hurt to outrun it */ - (m.caretaker ? 200 : 0) + (p.out ? 30 : 0) + (p.tough ? 18 - Math.min(60, p.tough / 8) : 0) + (p.tough && near(m, p) < 1.6 ? (small ? (extra > 1 ? 0 : 26) : 8) : 0) - Math.max(0, extra) * 14 + ((p.tough ?? 0) >= 300 ? (heavy(m) ? 34 : guard ? -14 : -45) : 0) + ((p.tough ?? 0) > 200 || !p.tough || small ? 0 : (near(m, p) < 2 ? 16 : 0) + (friends > 1 ? 12 : 0) + 0) + (m.bold > m.now && friends > 1 && p.tough ? 45 : 0) + (guard && heavy(m) && (p.tough ?? 0) > 150 && !PACK.test(p.kind ?? '') && (p.kind !== 'dragon' || m.brave || (p.tough ?? 0) < 200 || m.here.filter((q) => !q.down && !q.dead && GUARDED.test(q.job)).length >= wants(m, 'dragon')) ? 20 + (near(m, p) > 3 ? 22 : 0) : 0);
    const pack = small && !!p.tough && PACK.test(p.kind ?? '') && !m.caretaker, meek = !guard && spent(m) /* like anybody timid, they would sooner be somewhere else */, fair = pack ? (!meek && odds(m, close) > 1.35 - t.bravery * 0.006 - (guard ? 0.35 : 0)) || near(m, p) < 1.4 /* turning their back on it now only gets them bitten in the back */ : nerve > (meek ? 74 : 34);
    if (fair && !m.f.cuffed) add({ id: 'dead:fight', name: p.tough ? `Fight the ${p.what}` : `Put ${p.name} down`, about: 'nobody', score: 118, why: p.kind === 'pirate' ? 'they are robbing the station' : /^(operative|cyborg)$/.test(p.kind ?? '') ? 'they came to kill everybody' : /^(cultist|heretic)$/.test(p.kind ?? '') ? 'they are not themselves any more' : p.tough ? 'it bites' : 'the dead are walking', cites: [f], kind: 'safety', urgent: true, run: (m) => part(m, 'Put them down', battle(m)), cool: near(m, p) < 3 ? 0 : 1 });
    else if (near(m, p) < 8) add({ id: 'dead:run', name: p.tough ? `Get away from the ${p.what}` : 'Get away from the dead', about: 'nobody', score: 119, why: p.kind === 'pirate' ? 'they are robbing the station' : /^(operative|cyborg)$/.test(p.kind ?? '') ? 'they came to kill everybody' : /^(cultist|heretic)$/.test(p.kind ?? '') ? 'they are not themselves any more' : p.tough ? 'it bites' : 'the dead are walking', cites: [f], kind: 'safety', urgent: true, run: (m) => part(m, 'Run for it', escape(m)), cool: near(m, p) < 3 ? 0 : 1 }); return;
  }
  rally(m, add, guard); tear(m, add, guard || heavy(m)); const war = m.mem.has('event', '', 'war', 0); if (war && guard && !fit(m, 'operative') && !m.body.kind && !m.f.cuffed) add({ id: 'beast:gun', name: 'Get a real gun', about: 'nobody', score: 99, why: 'they are coming', cites: [war], urgent: true, run: (m) => part(m, 'Get a real gun', issue(m)), cool: 25 });
  const known = [...m.mem.of('undead', 45), ...m.mem.of('beast', 45)].filter((f) => f.s !== 'dead' && m.now - f.t < (f.k === 'beast' ? (guard && PACK.test(f.who) ? 500 : 120) : 240))[0] ?? nest(m), dead = known?.k === 'undead', why = dead ? 'the dead are walking' : 'something is loose'; if (!known || m.caretaker || m.f.cuffed) return; if (m.body.kind) return;
  const mine = kit(m).find((i) => LONG.test(i.p) && LOADED(i)) ?? kit(m).find((i) => LETHAL.test(i.p) && GUN(i)); if (mine && guard && (mine.v < 4 || (PROTOS[mine.p]?.gun?.mags && !spare(m)))) add({ id: 'beast:ammo', name: mine.v < 4 ? 'Reload' : 'Find a spare magazine', about: 'nobody', score: mine.v < 1 ? 98 : 60, why: 'an empty gun is a club', cites: [known], urgent: mine.v < 1, run: (m) => part(m, 'Rearm', rearm(m)), cool: 25 });
  if (guard && known.k === 'beast' && PACK.test(known.who) && m.can('beast:shield') && m.f.hp < 3 && !has(m, LONG, LOADED) && !has(m, SHIELD) && has(m, LETHAL, LOADED)) add({ id: 'beast:shield', name: 'Get a riot shield', about: 'nobody', score: 96, why: 'they come in packs, and they bite', cites: [known], urgent: true, run: (m) => part(m, 'Get a riot shield', (function* (): Task { const i = yield* fetch(m, SHIELD, 'a riot shield'); if (!i) return false; m.body.act({ t: 'hand', i: (1 - m.f.active) as 0 | 1 }); yield 3; return true; })()), cool: 260 });
  const huge = m.mem.of('beast', 45).find((f) => BIG.test(f.who) && f.s !== 'dead' && m.now - f.t < 240) ?? m.mem.has('event', '', 'rift', 0) ?? (guard ? m.mem.of('beast', 45).find((f) => PACK.test(f.who) && f.s !== 'dead' && m.now - f.t < 500) : undefined) ?? (guard ? nest(m) : undefined); if (huge && !fit(m, huge.k === 'beast' ? huge.who : huge.what === 'horde' ? 'slime' : 'dragon') && (guard || /^Captain$/.test(m.body.job))) add({ id: 'beast:gun', name: 'Get a real gun', about: 'nobody', score: 99, why: 'nothing smaller will do', cites: [huge], urgent: true, run: (m) => part(m, 'Get a real gun', issue(m)), cool: 25 });
  const pit = guard ? undefined : nest(m); if (!armed(m) && !m.nature.has('gentle')) add({ id: 'dead:arm', name: 'Find something to fight with', about: 'nobody', score: (dead ? 71 : pit ? 50 : PACK.test(known.who) ? 90 : 58) + (guard ? 12 : 0), why, cites: [known], kind: 'safety', run: (m) => part(m, 'Find a weapon', (function* (): Task { const i = yield* fetch(m, BLADE, 'something heavy'); return !!i && (yield* stow(m, false)); })()), cool: 90 });
  const den = !guard && !dead ? lair(m) ?? pit : undefined; if (den && !m.caretaker && !m.f.pulling && m.f.hp < 2 && !/Doctor|Paramedic|Medical/.test(m.body.job)) add({ id: 'dead:hide', name: 'Take shelter', about: 'nobody', score: (den === pit ? 92 : 83) - t.bravery * 0.18, urgent: den === pit && m.now - den.t < 30, why: den === pit ? 'there are too many of them' : 'it is bigger than any of them', cites: [den], kind: 'safety', run: (m) => part(m, 'Take shelter', shelter(m)), cool: 1 });
  // Somebody with nothing left to stay for but the shuttle keeps out of the way. So does anybody timid, so hiding says nothing about who is who.
  const word = !guard && !dead ? trail(m) : undefined; if (word && m.f.hp < 2 && !m.f.pulling && (t.bravery < 32 || spent(m))) add({ id: 'dead:low', name: 'Keep out of the way', about: 'nobody', score: 89, why: 'nothing out there is worth dying for', cites: [word], kind: 'safety', run: (m) => part(m, 'Keep out of the way', shelter(m, true)), cool: 1 });
  if (!guard && !dead && !den && PACK.test(known.who) && m.f.hp < 2 && !/Doctor|Paramedic|Medical|Chemist|Psychologist/.test(m.body.job) && !m.f.pulling) add({ id: 'dead:stand', name: 'Stand together', about: 'nobody', score: 86, why: 'alone they get picked off', cites: [known], kind: 'safety', run: (m) => part(m, 'Stand with the others', together(m)), cool: 4 });
  const big = trail(m), well = m.f.hp < (infested(m) ? 3 : 2); const lead = big ? worst(m, big.who, big.area) : ''; if (big && guard && well && (!BIG.test(lead) || heavy(m))) { if (!dares(m, lead)) { if (fit(m, lead)) add({ id: 'dead:wait', name: 'Wait for somebody to go with', about: 'nobody', score: 94, why: 'nobody should go alone', urgent: true, cites: [big], run: (m) => part(m, 'Wait for company', (function* (): Task { if (!(yield* wade(m, 'secOffice'))) return false; yield* muster(m); return true; })()), cool: 12 }); return; } add({ id: 'dead:track', name: `Hunt the ${big.what}`, about: 'nobody', score: 95, why: 'somebody has to', urgent: true, cites: [big], run: (m) => part(m, 'Hunt it down', track(m)), cool: 5 }); return; }
  if (guard && known.area && well && (!BIG.test(worst(m, known.who, known.area)) || (heavy(m) && dares(m, worst(m, known.who, known.area))) || dead) && (dead || !swarmed(m) || dares(m, known.who))) add({ id: `dead:hunt:${known.area}`, name: dead ? 'Hunt the dead' : `Hunt the ${known.what}`, about: 'nobody', score: dead ? 90 : 84, why: 'somebody has to', urgent: PACK.test(known.who), cites: [known], run: (m) => part(m, 'Hunt it down', (function* (): Task { if (!(yield* wade(m, known.area))) return false; m.look(); if (!foes(m).length) { m.mem.drop(known); for (const a of m.plan.next(known.area).filter((q) => m.way.enters(q)).slice(0, 3)) { if (foes(m).length || !(yield* goTo(m, a, true))) break; m.look(); } } return true; })()), cool: 15 });
}
/** Whoever can open the armoury empties it for the others; whoever cannot waits where it is handed out. */
export function* issue(m: Mind): Task {
  const got = yield* arm(m); if (!got) m.rest('longgun', 260); return got;
}
/** There, and through bad air with a mask on if that is the only way left. Somebody has to. */
function* wade(m: Mind, area: string, run = true): Task {
  if (yield* goTo(m, area, run)) return true; if (m.body.kind || m.f.hp > 2 || foes(m).length || !m.way.hot.size || !(yield* breathe(m, true))) return false;
  m.brave = true; try { return yield* goTo(m, area, run); } finally { m.brave = false; }
}
function* arm(m: Mind): Task {
  const lay = 'secOffice', loose = () => [...m.mem.things.values()].filter((t) => (heavy(m) ? LONG : LETHAL).test(t.p) && !m.missed.has(t.id)).sort((a, b) => near(m, a) - near(m, b)); let mine = 0, kept = false;
  if (!m.body.access.includes('Armory')) { if (!(yield* wade(m, lay, true))) return false; for (let i = 0; i < 24 && !foes(m).length; i++) { m.look(); const t = loose().find((q) => near(m, q) < 9); if (t && (yield* pick(m, t))) { yield* stow(m, false); yield* muster(m); return true; } const [x, y] = m.plan.middle(lay), a = i * 2.4; if (i % 2 || !(yield* go(m, x + Math.cos(a) * 1.8, y + Math.sin(a) * 1.8, 0.8))) yield* pause(m, 1.5); } return false; }
  if (!(yield* wade(m, 'armoury', true))) return false; yield* stowAll(m); m.look(); for (const t of loose().slice(0, 5)) { if (near(m, t) > 8 || m.f.hands.filter(Boolean).length > 1) break; if (yield* pick(m, t)) mine++; m.f = m.body.feel(); if (mine === 1) kept = (yield* stow(m, false)) && !active(m); }
  m.f = m.body.feel(); if (mine > 1) { m.tell(['guns'], { where: m.where(lay) }, { ch: m.radio('Security'), quick: true }); if (yield* wade(m, lay, true)) for (const k of [0, 1] as const) { m.f = m.body.feel(); if (!m.f.hands[k] || !LETHAL.test(m.f.hands[k]!.p)) continue; if (mine-- < 2 && !kept) break; m.body.act({ t: 'hand', i: k }); yield 2; m.body.act({ t: 'drop' }); yield 3; } yield* muster(m); } return mine > 0;
}
/** Where people make a stand: by the guards, or at the gate once the shuttle is on its way. */
function* together(m: Mind): Task {
  const den = trail(m), at = den?.area ? m.plan.middle(den.area) : null, spot = m.mem.has('shuttle', '', '', 5) ? 'evac' : guarded(m) || !den || !at ? 'secLobby' : hideaway(m, at[0], at[1], den.area) || 'secLobby'; if (m.area !== spot && !(yield* goTo(m, spot, true))) return false; const [cx, cy] = m.plan.middle(spot), a = m.r.next() * 6.28;
  yield* go(m, cx + Math.cos(a) * 1.6, cy + Math.sin(a) * 1.6, 0.8); for (let i = 0; i < 10; i++) { m.look(); if (foes(m).length || m.f.hp >= 2) break; yield* pause(m, 2); } return true;
}
/** Nobody goes after something that size alone if they can help it. */
function* muster(m: Mind): Task { for (let i = 0; i < 12; i++) { m.look(); if (foes(m).length || m.here.filter((p) => !p.down && GUARDED.test(p.job)).length >= 2) break; yield* pause(m, 2); } return true; }
/** Where to back off to: open floor a few steps away, further from it than here, with a way there that does not go past it. */
function room(m: Mind, p: { x: number; y: number }): [number, number] | null {
  let best: [number, number] | null = null, top = near(m, p) + 0.8; for (let i = 0; i < 16; i++) for (const r of [2.5, 4.5]) {
    const a = (i * Math.PI) / 8, x = m.f.x + Math.cos(a) * r, y = m.f.y + Math.sin(a) * r, k = Math.floor(y) * m.plan.w + Math.floor(x); if (!m.way.clear(m.f.x, m.f.y, x, y) || !m.plan.base[k] || m.plan.base[k] === 3 || m.way.risky(k, m.now)) continue;
    const mid = Math.hypot(m.f.x + Math.cos(a) * 0.8 - p.x, m.f.y + Math.sin(a) * 0.8 - p.y), v = Math.hypot(x - p.x, y - p.y) + (mid < near(m, p) ? -3 : 0); if (v > top) { top = v; best = [Math.floor(x) + 0.5, Math.floor(y) + 0.5]; }
  } return best;
}
/** Round to face a spot, and look. */
function* turn(m: Mind, p: { x: number; y: number }): Task { m.f = m.body.feel(); m.body.act({ t: 'aim', a: Math.atan2(p.y - m.f.y, p.x - m.f.x), x: p.x, y: p.y, go: false }); yield 2; m.body.act({ t: 'aim', a: null }); m.look(); return true; }
/** Both hands on it: put away whatever the other one has. */
function* both(m: Mind): Task { m.f = m.body.feel(); if (m.f.pulling) { m.body.act({ t: 'verb', id: m.f.pulling, v: 'pull' }); yield 2; } const o = (1 - m.f.active) as 0 | 1, now = m.f.active; if (!m.f.hands[o]) return true; m.body.act({ t: 'hand', i: o }); yield 2; m.f = m.body.feel(); yield* stow(m); m.f = m.body.feel(); if (m.f.hands[o]) { m.body.act({ t: 'drop' }); yield 2; } m.body.act({ t: 'hand', i: now }); yield 2; return true; }
export function* battle(m: Mind, rounds = 60): Task {
  let g = (yield* hold(m, LONG, LOADED)) ?? (yield* hold(m, LETHAL, LOADED)) ?? (yield* hold(m, LETHAL, GUN)) ?? (yield* hold(m, /^Weapon/, GUN)); const w = g ?? (yield* hold(m, BLADE)); if (!w) yield* free(m); if (w && !w.on && PROTOS[w.p]?.lit) { m.body.act({ t: 'use' }); yield 5; } if (w && PROTOS[w.p]?.grip) yield* both(m); let raised = false; const wall = () => m.f.hands.some((h) => h && SHIELD.test(h.p)), lift = (on: boolean) => { if (raised !== on) { raised = on; if (wall()) m.body.act({ t: 'brace' }); } }; let dry = 0, blind = 0, shy = 0, at: { x: number; y: number } | null = null;
  for (let i = 0; i < rounds; i++) {
    m.look(); let p = foes(m)[0]; if (!p && at) { yield* turn(m, at); p = foes(m)[0]; at = null; } if (!p || (m.f.hp >= 3 && !(PACK.test(p.kind ?? '') && near(m, p) < 2 && m.f.hp < 5)) /* too hurt to go on, unless there is no getting away from it */ || (i % 4 === 3 && m.bold < m.now && !m.body.kind && !m.caretaker && (outnumbered(m, foes(m)) > 1 || (PACK.test(p.kind ?? '') && m.f.hp < 3 && near(m, p) > 1.8 && odds(m, foes(m)) < 0.6)))) break; at = { x: p.x, y: p.y }; const d = near(m, p);
    // Behind a raised shield nothing with teeth gets through, but nobody walks behind one either: up when it is close, down to move.
    if (wall() || raised) lift(d < (g ? 2.3 : 1.3) && (!p.tough || PACK.test(p.kind ?? '')) && !inWay(m, p) && m.way.clear(m.f.x, m.f.y, p.x, p.y)); if (raised) yield 2;
    if (g && p.kind === 'dragon' && d > 3.2) { const r = [...m.mem.things.values()].find((q) => q.p === 'CarpRift' && !(q as { done?: boolean }).done); if (r && has(m, LONG, LOADED) && (yield* riddle(m, r, 5))) continue; }
    if (g) { m.f = m.body.feel(); const said = m.toast; if (m.now - m.toastAt < 2 && /empty|flat/.test(said) && (yield* reload(m, g))) { m.toastAt = -99; dry = 0; continue; } if (m.now - m.toastAt < 2 && /empty|flat/.test(said) && ++dry > 1) { yield* stow(m, false); g = null; yield* hold(m, BLADE); continue; } if (d > 1.6 && blind < 6 && !m.way.clear(m.f.x, m.f.y, p.x, p.y)) { blind++; if (!(yield* go(m, p.x, p.y, Math.max(1.5, d - 1.7), true))) yield 6; continue; } blind = 0; if (d > 7) { yield* go(m, p.x, p.y, 5, true); continue; } const now = active(m); if (now?.id === g.id && now.v < 1 && spare(m) && d > 2) { if (yield* reload(m, g)) continue; } }
    if (g && (p.tough ?? 0) >= 100 && d < 3 && !p.out && shy < 5) { shy++; const to = room(m, p); if (to && (yield* go(m, to[0], to[1], 0.6, true))) { yield* turn(m, p); if (foes(m)[0] && near(m, foes(m)[0]) > 2.2) shy = 0; } } else if (d < 3) shy = d < 1.8 && !(i % 3) ? 0 : shy;
    if (!g && d > 1.3) { yield* go(m, p.x, p.y, 1.1, true); continue; }
    if (g && inWay(m, p)) { const s = (m.t >> 5) & 1 ? 1.2 : -1.2; if (!(yield* go(m, m.f.x - ((p.y - m.f.y) / d) * s, m.f.y + ((p.x - m.f.x) / d) * s, 0.5, true)) && !(yield* go(m, m.f.x + ((p.x - m.f.x) / d) * 1.3, m.f.y + ((p.y - m.f.y) / d) * 1.3, 0.5, true))) yield 8; continue; }
    m.strike({ t: 'hit', id: p.id, x: p.x + m.r.range(-0.15, 0.15), y: p.y + m.r.range(-0.15, 0.15) }); { const k = g && (p.tough ?? 0) >= 100 ? PROTOS[g.p]?.gun : undefined; yield k ? Math.max(5, Math.round(20 / k.rate)) + m.r.int(3) : 10 + m.r.int(5); } // something that size is hard to miss, so keep firing
  }
  lift(false); m.f = m.body.feel(); const h = active(m); if (h?.on && PROTOS[h.p]?.lit) { m.body.act({ t: 'use' }); yield 3; } return true;
}
/** A full magazine into the gun in hand, if they carry one that fits. */
/** Somebody of their own in the line of fire. */
const inWay = (m: Mind, p: Foe) => { const dx = p.x - m.f.x, dy = p.y - m.f.y, d = Math.hypot(dx, dy) || 1, bad = new Set(foes(m).map((q) => q.id)); return m.here.some((q) => { if (q.id === p.id || q.dead || q.down || bad.has(q.id)) return false; const a = ((q.x - m.f.x) * dx + (q.y - m.f.y) * dy) / d; return (a > 0.3 || (a > -0.7 && Math.hypot(q.x - m.f.x, q.y - m.f.y) < 0.7 && q.id > m.body.id)) && a < d + 1.5 && Math.abs(((q.x - m.f.x) * dy - (q.y - m.f.y) * dx) / d) < 0.6; }); };
function* reload(m: Mind, g: { id: number; p: string }): Task {
  const fits = PROTOS[g.p]?.gun?.mags; if (!fits) return false; m.f = m.body.feel(); const own = spare(m), hand = m.f.hands.findIndex((h) => h?.id === g.id); if (!own || hand < 0) return false; const other = (1 - hand) as 0 | 1;
  m.body.act({ t: 'hand', i: other }); yield 2; if (m.f.hands[other]) { m.body.act({ t: 'drop' }); yield 2; } m.own.delete(own.id); if (!m.body.act({ t: 'move', id: own.id, to: { k: 'hand', i: other } })) return false; yield 8; m.body.act({ t: 'tap', id: g.id }); yield 6; m.f = m.body.feel(); if (m.f.hands[other]) { m.body.act({ t: 'drop' }); yield 2; } m.body.act({ t: 'hand', i: hand as 0 | 1 }); yield 2; return true;
}
/** Away from them, by a way that does not go past them. */
function* escape(m: Mind): Task {
  const bad = foes(m), guns = guarded(m), from = [m.f.x, m.f.y], score = (a: string) => { const [x, y] = m.plan.middle(a), to = Math.hypot(x - from[0], y - from[1]); return Math.min(...bad.map((b) => Math.hypot(x - b.x, y - b.y))) - to * 0.6 - ([...m.mem.of('undead', 45), ...m.mem.of('beast', 45)].some((f) => f.area === a) ? 30 : 0) - (to < 8 ? 12 : 0) + (bad[0]?.tough && a === 'secLobby' && guns ? 26 : 0) - (bad[0]?.tough && OPEN.test(a) && !(a === 'secLobby' && guns) ? 12 : 0); }; // and best of all to where the guns are
  if (m.dice(0.25)) m.tell([bad[0]?.tough ? 'beast.run' : 'zombie.run'], {}, { quick: true }); const W = m.plan.w; for (const b of bad) for (const o of [0, 1, -1, W, -W]) m.way.hazard.set(Math.floor(b.y) * W + Math.floor(b.x) + o, m.now + 3);
  const list = [...m.plan.tiles.keys()].filter((a) => a !== m.area && m.way.enters(a) && !/^(engine|crystal|solar|yard|pod)/.test(a)).sort((a, b) => score(b) - score(a)); for (const a of list.slice(0, 4)) if (yield* goTo(m, a, true)) { yield* pause(m, 3); return true; } if (foes(m).some((b) => near(m, b) < 2)) return yield* battle(m); return false; // cornered
}
