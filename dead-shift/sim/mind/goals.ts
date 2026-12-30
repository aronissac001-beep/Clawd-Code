// What to do next. Everything somebody could do is given a score from their needs, duty, orders,
// friends, grudges and fears, weighed by who they are. Each points at the memories behind it.
import { T } from './types.ts';
import { LIMB, poorly } from './ward.ts';
import { clear, loose } from './yard.ts';
import { firewall } from './heist.ts';
import { nights } from './gather.ts';
import { prune, unplug } from './growth.ts';
import { foes, lair, mate, refuge, spent } from './sides.ts';
import { chant, scour } from './rites.ts';
import { barter, swag } from './pirates.ts';
import { locked } from './locked.ts';
import { scheming, smash } from './rogue.ts';
import { alien, swarm } from './xeno.ts';
import { instinct, lodger } from './visitors.ts';
import { defuse, raid } from './raid.ts';
import { horde, shy, sides } from './sides.ts';
import { level } from './duties.ts';
import { chassis, overhead } from './silicon.ts';
import type { Offer } from './jobs.ts';
import { PROTOS } from '../content.ts';
import { unsuit } from './exosuit.ts';
import type { Goal, Mind } from './mind.ts';
import type { Fact } from './memory.ts';
import { deptOf, active, blow, away, consumeAny, dist, drink, eat, fair, fetch, find, free, go, goTo, has, hold, lying, newTank, nice, part, pause, pick, seat, seeing, sit, stow, stowAll, stump, treatSelf } from './tasks.ts';
import type { Task } from './tasks.ts';
import { duties, postOf, pourFor } from './jobs.ts';
import { ITEMS } from './speech.ts';
import { shift } from './shift.ts';
import { striking, tide } from './tide.ts';
import { bet, musing, pursuitOf, theory } from './banter.ts';

const HOT = /^(noair|breach|fire|heat)$/, SOCIAL = ['bar', 'hallN', 'hallS', 'library', 'dorms', 'chapel', 'arrivals', 'lockers'];
/** Rooms believed to be dangerous right now. */
const bad = (m: Mind, a: string) => [...m.mem.facts.values()].some((f) => (HOT.test(f.k) || (f.k === 'beast' && f.s !== 'dead' && m.now - f.t < 180)) && f.area === a && m.mem.sure(f) > 30);

/** The shuttle is at the dock. The last minute and a half, or once aboard, is no time for chores: get on, stay on, and keep breathing. */
export function goals(m: Mind): Goal[] {
  if (m.f.zombie) return wants(m); const all = wants(m), ship = m.mem.has('shuttle', '', '', 5), on = m.area === 'evacShuttle' || /^pod/.test(m.area); if (ship?.s !== 'docked' || m.body.kind === 'ai' || !(on || m.now - ship.t > 85)) return all;
  return all.filter((g) => /^(aboard|evac|dead|raid|flee|tank|comply|escape|plot|avoid|fight)/.test(g.id) || (!on && /^(slip|bolt|run|carry|drag|locked)/.test(g.id)));
}
function wants(m: Mind): Goal[] {
  if (m.f.suit) return unsuit(m);
  const out: Goal[] = [], n = m.nature, t = n.trait, al = m.f.alerts, mem = m.mem;
  // Somebody with nothing left to do but get home lets others be brave, as the timid do anyway.
  const guarding = /Security|Warden|Detective/.test(m.body.job), careful = spent(m);
  const B = m.board(), help = B?.help ? new RegExp(B.help) : null, own = B?.ownHelp ? new RegExp(B.ownHelp) : null; // what the department and they themselves are after today
  const add = (g: Omit<Goal, 'kind' | 'cites'> & { cites: (Fact | undefined)[]; kind?: string }) => {
    if (!m.can(g.id)) return; const kind = g.kind ?? 'duty'; if (kind === 'duty' && striking(m, g.id)) return; const area = g.about ?? g.id.split(':')[1] ?? ''; let s = g.score; if (careful && /^(breach|leakhunt|air|dark|fire|solar|yard|rift|dead:hunt|growth$|case|carry|salvage|rock|mine|crystal|unplug|look:)/.test(g.id)) s -= 50; const den = kind !== 'safety' && area && lair(m)?.area; if (den && !/^dead:/.test(g.id) && !guarding && (area === den || m.plan.next(den).includes(area))) s -= 45; // not that way
    if (!g.urgent) {
      const lv = level(m); if (lv === 'red' && (kind === 'social' || kind === 'look')) s -= 14; else if (kind === 'duty' && deptOf(m.body.job) === (lv === 'yellow' ? 'Engineering' : lv === 'violet' ? 'Medical' : '-') && g.id !== 'post') s += 6;
      s *= n.weight(kind); if (kind === 'duty') s *= /^(breach|fire|treat|engine)/.test(g.id) ? 0.88 + t.diligence / 400 : 0.72 + t.diligence / 180;
      if (kind !== 'safety' && s < 62) s = Math.min(62, s + (help?.test(g.id) ? 7 : 0) + (own?.test(g.id) ? 5 : 0)); /* a tip between ordinary jobs, never a reason to stand and be eaten */ if (area && n.shuns(area)) s *= 0.55; if (m.order && m.order.what && g.id.startsWith(ORDERED[m.order.what] ?? '\u0000') && (!m.order.area || !area || area === m.order.area || !/fix|goto/.test(m.order.what))) s += 26 + t.loyalty / 8;
      if ((n.fear === 'fire' && g.id.startsWith('fire')) || (n.fear === 'the void' && g.id.startsWith('breach')) || (n.fear === 'the dark' && g.id.startsWith('dark')) || (n.fear === 'the engine' && g.id === 'engine') || (n.fear === 'blood' && g.id.startsWith('treat'))) s -= 14;
    }
    if (s > 4) out.push({ ...g, kind, score: s, cites: g.cites.filter((f): f is Fact => !!f) });
  };
  const need = (what: string) => mem.note('need', { what, src: 'felt' });
  if (m.f.zombie) { horde(m, add as Offer); return out; }
  if (alien(m)) { swarm(m, add as Offer); return out; }
  if (m.orders?.side?.k === 'raider') { raid(m, add as Offer); return out; } if (m.orders?.side?.k === 'pirate') { swag(m, add as Offer); return out; }
  instinct(m); if (/^(Wizard|Ninja|Skeleton|Stranger)$/.test(m.body.job)) { danger(m, add, need); if (m.f.hp >= 2 || al.includes('bleed')) heal(m, add, need); shift(m, add); lodger(m, add as Offer); return out; }
  if (m.body.kind === 'ai') { if (m.orders?.k === 'rogue') scheming(m, add as Offer); overhead(m, add as Offer); return out; }
  danger(m, add, need); if (m.body.kind) { shy(m, add as Offer); chassis(m, add as Offer); shift(m, add); if (m.caretaker) return out; orders(m, add); duties(m, add); return out; }
  { const p = m.f.led ? m.here.find((q) => q.name === m.f.led) : undefined; if (p && /Medical|Paramedic/.test(p.job) && m.mem.of_(p.name).suspect < 50) add({ id: 'led', name: `Go along with ${p.name}`, score: 96, urgent: true, why: 'they know what they are doing, probably', cites: [need('being helped')], kind: 'care', run: (m) => part(m, 'Go along', (function* (): Task { for (let i = 0; i < 20 && m.f.led; i++) { yield 20; m.f = m.body.feel(); } yield* pause(m, 12); return true; })()), cool: 1 }); }
  if (m.f.hp >= 2 || al.includes('bleed') || al.includes('bleeding')) heal(m, add, need); if (m.f.lost?.length && !m.caretaker) amiss(m, add as Offer, need('a limb short')); if (m.f.hp < 4 || al.includes('gasp')) poorly(m, add as Offer, need('unwell'));
  // Hunger and thirst come from the body; an appetite comes from the clock on the wall.
  const starving = al.includes('starving'), peckish = al.includes('peckish') || starving, parched = al.includes('parched'), thirsty = al.includes('thirsty') || parched;
  if (peckish || m.now > m.appetite) add({ id: 'eat', name: 'Get something to eat', score: starving ? 86 : peckish ? 64 : 47, why: starving ? 'starving' : 'hungry', cites: [need('hungry')], kind: 'eat', run: (m) => part(m, 'Eat', eat(m)), cool: 60 });
  if (thirsty || m.now > m.thirst) add({ id: 'drink', name: 'Get something to drink', score: parched ? 88 : thirsty ? 66 : 46, why: parched ? 'parched' : 'thirsty', cites: [need('thirsty')], kind: 'eat', run: (m) => part(m, 'Drink', drink(m)), cool: 60 });
  locked(m, add as Offer); sides(m, add as Offer); defuse(m, add as Offer); firewall(m, add as never); smash(m, add as Offer); chant(m, add as Offer); scour(m, add as Offer); prune(m, add as Offer); unplug(m, add as Offer); barter(m, add as Offer); shift(m, add); if (m.f.cuffed) return out; tank(m, add, need);
  if (m.caretaker) { caretake(m, add, need); return out; }
  orders(m, add); duties(m, add); people(m, add, need); habits(m, add, need); nights(m, add as Offer); tide(m, add as Offer); return out;
}
type Add = (g: Omit<Goal, 'kind' | 'cites'> & { cites: (Fact | undefined)[]; kind?: string }) => void; type Need = (what: string) => Fact;
const ORDERED: Record<string, string> = { start: 'engine', heal: 'treat', clean: 'mop', fix: '', work: 'post' };

// ---- staying alive -------------------------------------------------------------------------
function danger(m: Mind, add: Add, need: Need) {
  const t = m.nature.trait, al = m.f.alerts, sealed = al.includes('internals'); const here = m.mem.of('noair', 40).find((f) => f.area === m.area && m.now - f.t < 12), fire = [0, 1, -1, m.plan.w, -m.plan.w].some((o) => m.way.risky(Math.floor(m.f.y) * m.plan.w + Math.floor(m.f.x) + o, m.now));
  const bare = (al.includes('lowpressure') || al.includes('lowpressure2') || al.includes('bitter') /* the room, not a chill they brought with them */) && (!/Hardsuit|SuitEmergency|SuitSpaceNinja/.test(m.f.worn.outer?.p ?? '') || (al.includes('lowpressure2') && m.f.hp >= 2) /* the suit is not keeping it out */);
  // Heat that is felt, or a blaze across the room, is reason enough to leave; those fighting it stay while they can.
  const near = m.mem.of('fire', 60).find((f) => f.src === 'saw' && f.v >= 4 && m.now - f.t < 4 && Math.hypot(f.x - m.f.x, f.y - m.f.y) < 9), fighting = !!m.goal?.id.startsWith('fire') && m.f.hp < 2;
  if ((al.includes('swelter') || near) && !fighting && !(here && !sealed) && !fire) add({ id: 'flee', name: 'Get out of here', score: 124, why: 'the fire is close', cites: [near ?? m.mem.of('fire', 20)[0] ?? need('too hot')], kind: 'safety', urgent: true, run: (m) => part(m, 'Run for it', flee(m)), cool: 1 });
  // Thin air on the shuttle is no reason to get off it: a mask will do, unless there is no air at all.
  const ride = m.area === 'evacShuttle' || /^pod/.test(m.area) ? m.mem.has('shuttle', '', '', 1)?.s : '', stay = !fire && ((m.brave && m.goal?.id === 'evac' && (m.f.hp < 3 || m.now - (m.mem.has('shuttle', '', '', 1)?.t ?? 0) > 110)) || ride === 'left' || (ride === 'docked' && ((!al.includes('lowpressure2') && m.f.hp < 2) || m.now - (m.mem.has('shuttle', '', '', 1)?.t ?? 0) > 110)));
  if (((here && !sealed) || fire || bare) && !stay) add({ id: 'flee', name: 'Get out of here', score: fire && fighting ? 30 : bare && m.goal?.id.startsWith('breach') && m.f.hp < 2 ? 40 : 128, why: fire ? 'it is burning' : 'there is no air', cites: [here ?? m.mem.of('fire', 20)[0] ?? need('in danger')], kind: 'safety', urgent: true, run: (m) => part(m, 'Run for it', flee(m)), cool: 1 });
  // Nobody has to be told twice about the crystal, unless they are at the controls and think they can still stop it.
  const boom = m.mem.has('machine', '', 'crystal', 0); if (boom?.s === 'going' && m.now - boom.t < 45 && !m.goal?.id.startsWith('coolcrystal') && hazard(m)) add({ id: 'run', name: 'Get away from the crystal', score: 127, why: 'it is about to go', cites: [boom], kind: 'safety', urgent: true, run: (m) => part(m, 'Run for it', clearOut(m)), cool: 1 });
  const wild = loose(m); if (wild && wild.d < (wild.seen ? 13 : 9)) add({ id: 'run', name: 'Get away from it', score: 130, why: 'nobody fights one of those', cites: [m.mem.has('event', '', 'loose', 0)], kind: 'safety', urgent: true, run: (m) => part(m, 'Run for it', clear(m)), cool: 1 });
  const slip = !!m.f.foe && foes(m).some((q) => !!q.tough) && (m.crew.find((c) => c.n === m.f.foe)?.j ?? '') !== '' && /Security|Warden|Detective|Salvage/.test(m.crew.find((c) => c.n === m.f.foe)!.j); // a stray round, with that thing in the room
  if (m.f.foe && !slip && !mate(m, m.f.foe) && !m.mem.has('undead', m.f.foe, '', 5)) {
    const w = m.mem.has('attack', m.f.foe, '', 20), o = m.mem.of_(m.f.foe), armed = has(m, /^Stunbaton|^Weapon/), nerve = t.bravery * 0.6 + t.temper * 0.4 + (armed ? 22 : 0) + (/Security|Warden/.test(m.body.job) ? 30 : 0) - m.f.hp * 16 - o.fear * 0.25 - (m.caretaker ? 200 : 0);
    if (nerve > 52) add({ id: `fight:${m.f.foe}`, name: `Fight ${m.f.foe} off`, score: 105, why: `${m.f.foe} attacked them`, cites: [w], kind: 'safety', urgent: true, run: (m) => part(m, 'Fight back', fight(m, w?.who ?? '')), cool: 3 });
    else add({ id: 'escape', name: `Get away from ${m.f.foe}`, score: 106, why: `${m.f.foe} attacked them`, cites: [w], kind: 'safety', urgent: true, run: (m) => part(m, 'Get away', flee(m, true)), cool: 6 });
  }
}
const hazard = (m: Mind) => { const c = m.plan.find(/^Crystal$/)[0]; return !!c && Math.hypot(c.x - m.f.x, c.y - m.f.y) < 30; };
function* clearOut(m: Mind): Task { for (const a of ['hallE', 'sciHall', 'cargoLobby', 'hallS', 'hallW', 'arrivals']) if (m.plan.tiles.has(a) && m.way.enters(a) && (yield* goTo(m, a, true)) && !hazard(m)) return true; return false; }
function* flee(m: Mind, person = false): Task {
  if (m.dice(0.3) && !m.caretaker) m.tell(['flee'], {}, { quick: true }); m.brave = false; if (!person) return yield* away(m); const from = [m.f.x, m.f.y];
  const list = [...m.plan.tiles.keys()].filter((a) => a !== m.area && !bad(m, a) && !m.plan.maint(a) && !/^(engine|crystal|solar|yard)/.test(a)).map((a) => ({ a, p: m.plan.middle(a) })).sort((a, b) => Math.hypot(a.p[0] - from[0], a.p[1] - from[1]) - Math.hypot(b.p[0] - from[0], b.p[1] - from[1]));
  const want = [{ a: 'secLobby', p: [0, 0] }, ...list.slice(4)]; let n = 0;
  for (const { a } of want.slice(0, 7)) { if (yield* goTo(m, a, true)) break; if (++n > 5) return false; } yield* pause(m, 6); return true;
}
/** Hands, or a baton if they carry one. Stops when the other person is down or gone. */
function* fight(m: Mind, who: string): Task {
  if (!who) return false; const b = yield* hold(m, /^Stunbaton/); if (b && !b.on) { m.body.act({ t: 'use' }); yield 8; } let lost = 0;
  // Fists are met with fists, and nobody carries on once they are bleeding.
  const bare = !b && seeing(m, who)?.holds.length === 0 && !/Security|Warden|Detective/.test(m.body.job); if (bare) yield* stowAll(m);
  for (let i = 0; i < 26; i++) { m.look(); const p = seeing(m, who); if (!p) { if (++lost > 4) break; yield 8; continue; } if (p.down || p.dead || m.f.hp >= (bare ? 2 : 4) || (bare && p.bleeding)) break; if (Math.hypot(p.x - m.f.x, p.y - m.f.y) > 1.3) { if (!(yield* go(m, p.x, p.y, 1.15, true))) break; continue; } blow(m, p); yield 14 + m.r.int(8); }
  m.anger = Math.max(0, m.anger - 25); return true;
}
/** An empty tank is no use when the air goes. Those who mend the hull mind most. */
function tank(m: Mind, add: Add, need: Need) {
  if (m.caretaker || !m.searched || m.air() > 1 || !Object.values(m.f.worn).concat([...m.own.values()]).some((i) => /OxygenTank/.test(i.p)) || !m.can('tank')) return; const holes = m.mem.of('noair', 60).length + m.mem.of('breach', 60).length;
  add({ id: 'tank', name: 'Find a full air tank', score: (/Engineer|Atmos|Technical/.test(m.body.job) ? 74 : 40) + Math.min(24, holes * 8), why: 'theirs is nearly empty', cites: [need('no air left')], kind: 'safety', run: (m) => part(m, 'Find a full air tank', newTank(m)), cool: 60 });
}
function heal(m: Mind, add: Add, need: Need) {
  const f = need('hurt'), kit = has(m, /^(Brutepack|Ointment|Gauze)$/), doc = /Medical|Paramedic/.test(m.body.job); if (m.can('cry') && !doc && !m.caretaker) { m.rest('cry', 100); m.tell(['hurt.me'], { where: m.where() }, { ch: m.radio('Medical', 'Common'), facts: ['hurt'] }); }
  if (kit || doc) add({ id: 'selfheal', name: 'Patch themselves up', score: 72 + m.f.hp * 8, why: 'hurt, and has what it takes', cites: [f], kind: 'care', urgent: m.f.hp >= 3, run: (m) => part(m, 'Patch up', treatSelf(m)), cool: 30 });
  else add({ id: 'clinic', name: 'Go to medbay', score: (m.mem.has('shuttle', '', '', 1)?.s === 'docked' ? -30 : 0) + 42 + m.f.hp * 13 - (m.nature.fear === 'needles' ? 12 : 0), why: 'hurt', cites: [f], kind: 'care', urgent: m.f.hp >= 3, run: (m) => part(m, 'See a doctor', clinic(m)), cool: 90 });
}
/** Short of an arm or a leg and otherwise well: find it, take it to medbay, and wait there for somebody who can put it back. */
function amiss(m: Mind, add: Offer, f: Fact) {
  if (m.can('amiss.say')) { m.rest('amiss.say', 120); m.tell(['limb.mine'], { what: m.f.lost![0], where: m.where() }, { ch: m.radio('Medical', 'Common'), facts: ['hurt'] }); }
  add({ id: 'amiss', name: `Get their ${m.f.lost![0]} seen to`, score: 84, urgent: true, why: 'it is not where it was', cites: [f], kind: 'care', run: (m) => part(m, 'Get it seen to', (function* (): Task {
    const re = new RegExp(`^(${m.f.lost!.map((s) => LIMB[s]).filter(Boolean).join('|')})Human$`), it = has(m, re) ? null : lying(m, re, (t) => dist(m, t.x, t.y) < 14)[0]; if (it && (yield* pick(m, it))) yield* stow(m, false);
    if (!(yield* goTo(m, 'medbay')) && !(yield* goTo(m, 'medLobby'))) return false; const mine = yield* hold(m, re); if (mine) { m.body.act({ t: 'drop' }); yield 4; } for (let i = 0; i < 12 && m.f.lost?.length; i++) { yield* pause(m, 10); m.f = m.body.feel(); } return true;
  })()), cool: 60 });
}
function* clinic(m: Mind): Task { const hole = bad(m, 'medLobby') || bad(m, 'medbay') ? refuge(m) || m.area : refuge(m); /* the medics can come to them */ if (hole) { if (hole !== m.area && !(yield* goTo(m, hole, true))) return false; } else if (!m.here.some((p) => !p.down && !p.dead && /Medical|Paramedic/.test(p.job) && Math.hypot(p.x - m.f.x, p.y - m.f.y) < 4)) { /* nobody walks out on the doctor */ if (!(yield* goTo(m, 'medLobby', m.f.hp >= 3))) yield* goTo(m, 'medbay'); yield* sit(m, /^med/); } if (m.quiet(4)) m.tell(['hurt.me'], { where: m.where() }, { ch: m.radio('Medical', 'Common'), facts: ['hurt'] }); /* so whoever is looking for them stops looking elsewhere */ const s = m.now; let asked = s; while (m.now - s < 170) { m.f = m.body.feel(); if (m.f.hp < 2) { return true; } m.look(); /* sitting there quietly gets nobody seen to */ if (m.now - asked > 28 + m.trait('bravery') / 5) { asked = m.now; m.tell(['hurt.me'], { where: m.where() }, { ch: m.radio('Medical', 'Common'), facts: ['hurt'] }); } if (foes(m).length) return false; yield 40; } return (yield* treatSelf(m)) || true; }
/** Standing in for somebody who dropped out: stay safe, stay quiet, give nothing away. */
function caretake(m: Mind, add: Add, need: Need) { if (!SOCIAL.includes(m.area)) add({ id: 'safe', name: 'Wait somewhere safe', score: 30, why: 'standing in', cites: [need('unwell')], kind: 'rest', run: (m) => (function* () { for (const a of ['hallN', 'hallS', 'bar']) if (yield* goTo(m, a)) return true; return false; })(), cool: 60 }); else add({ id: 'wait', name: 'Sit this one out', score: 14, why: 'standing in', cites: [need('unwell')], kind: 'rest', run: (m) => (function* () { yield* sit(m, /./); return yield* pause(m, 30); })(), cool: 10 }); }

// ---- orders and favours ----------------------------------------------------------------------
function orders(m: Mind, add: Add) {
  const o = m.order; if (!o) return; if (m.now - o.t > 240 || m.mem.sure(o) < 25) { m.order = null; return; } const base = { cites: [o], kind: 'help', score: 74, cool: 5 }, who = o.who, end = (ok: boolean) => { m.order = null; if (!ok) m.tell(['order.fail'], {}, { to: who }); return ok; };
  const task = (id: string, name: string, run: (m: Mind) => Task, score = 74) => add({ ...base, id: `order:${id}`, name, score, why: `${who} asked`, run: (m) => (function* () { const ok = yield* part(m, name, run(m)); return end(ok); })() });
  if (o.what === 'follow') add({ ...base, id: 'order:follow', name: `Follow ${who}`, why: `${who} asked`, run: (m) => part(m, `Follow ${who}`, tail(m, who, o)) });
  else if (o.what === 'come') task('come', `Go to ${who}`, (m) => (o.area && !seeing(m, who) ? goTo(m, o.area) : find(m, who)));
  else if (o.what === 'goto') task('goto', `Go to ${m.where(o.area)}`, (m) => (function* () { const ok = yield* goTo(m, o.area); if (ok) yield* pause(m, 15); return ok; })());
  else if (o.what === 'wait' || o.what === 'stop') task('wait', 'Wait', (m) => pause(m, o.what === 'stop' ? 8 : 40), 82);
  else if (o.what === 'leave') task('leave', 'Leave them alone', (m) => goTo(m, m.r.pick(SOCIAL.filter((a) => a !== m.area))), 78);
  else if (o.what === 'bring') { const i = ITEMS.find((q) => q.name === o.s); if (i) task('bring', `Bring ${who} ${o.s}`, (m) => bring(m, who, i.p, o.s)); else m.order = null; }
  else if (o.what === 'fix' && o.s === 'light') { if (m.body.job !== 'Janitor') m.order = null; }
}
function* tail(m: Mind, who: string, o: Fact): Task { const end = m.now + 150; while (m.now < end && m.order === o) { m.look(); const p = seeing(m, who); if (!p) { if (!(yield* find(m, who, 2, true))) { m.order = null; return false; } continue; } if (Math.hypot(p.x - m.f.x, p.y - m.f.y) > 2.2) { if (!(yield* go(m, p.x, p.y, 1.7, Math.hypot(p.x - m.f.x, p.y - m.f.y) > 4))) yield 15; } else yield 8; } if (m.order === o) m.order = null; return true; }
function* bring(m: Mind, who: string, re: RegExp, name: string): Task {
  let it = /Bartender/.test(m.body.job) && /Beer|Whisk|Wine|Cola|Water|Coffee|Tea/.test(re.source) && (yield* pourFor(m, re)) ? active(m) : null; it ??= yield* fetch(m, re, name); if (!it) return false; return yield* hand(m, who, it.id);
}
/** Holds something out until they take it, or leaves it in front of them. */
export function* hand(m: Mind, who: string, id: number): Task { if (!(yield* find(m, who, 1.25)) || !(yield* hold(m, id))) return false; const p = seeing(m, who); if (!p) return false; m.tell(['give'], {}, { to: who, quick: true }); m.body.act({ t: 'verb', id: p.id, v: 'offer' }); for (let i = 0; i < 12; i++) { yield 10; m.f = m.body.feel(); if (!m.f.hands.some((h) => h?.id === id)) { m.mem.feel(who, { like: 3 }); return true; } } m.body.act({ t: 'drop' }); return true; }

/** After an animal, to stroke it or to stamp on it. */
function* beastly(m: Mind, id: number, kill: boolean): Task {
  for (let i = 0; i < 14; i++) { m.look(); const b = m.beasts.find((q) => q.id === id); if (!b || b.dead) return i > 0; if (Math.hypot(b.x - m.f.x, b.y - m.f.y) > 1.2) { if (!(yield* go(m, b.x, b.y, 1, kill))) return false; continue; } if (!kill) { yield* free(m); m.body.act({ t: 'verb', id, v: 'pat' }); m.stress = Math.max(5, m.stress - 10); m.lonely = Math.max(0, m.lonely - 14); yield* pause(m, 2); return true; } m.strike({ t: 'hit', id, x: b.x, y: b.y }); yield 20; } return false;
}
// ---- people -----------------------------------------------------------------------------------
function people(m: Mind, add: Add, need: Need) {
  const n = m.nature, t = n.trait, crowd = m.here.length > 4; if (crowd && (n.shuns('crowd') || n.fear === 'crowds')) add({ id: 'solitude', name: 'Find somewhere quieter', score: 44, why: 'too many people', cites: [need('crowded')], kind: 'rest', run: (m) => goTo(m, m.r.pick(postOf(m.body.job))), cool: 120 });
  // Company: friends first, and whoever happens to be there.
  const pal = [...m.mem.people.values()].filter((o) => o.like > 68 && o.grudge < 20).map((o) => ({ o, f: m.mem.has('person', o.name, '', 20) })).filter((q) => q.f).sort((a, b) => b.o.like - a.o.like)[0];
  const lonely = t.sociability * 0.32 + m.lonely * 0.22 + (n.fear === 'being alone' && !m.here.length ? 12 : 0) + m.bored * 0.08; if (pal) add({ id: `visit:${pal.o.name}`, name: `Talk to ${pal.o.name}`, about: 'nobody', score: lonely + 6 + (pal.o.like - 60) / 5, why: `likes ${pal.o.name}`, cites: [pal.f], kind: 'friend', run: (m) => part(m, 'Visit a friend', chat(m, pal.o.name)), cool: 260 });
  add({ id: 'social', name: 'Spend time in company', score: lonely + 3, why: 'wants company', cites: [need('company')], kind: 'social', run: (m) => part(m, 'Find company', hangout(m)), cool: 200 });
  add({ id: 'rest', name: 'Take a break', score: 9 + (100 - t.diligence) * 0.16 + m.stress * 0.1 + Math.max(0, m.now - m.rested) / 60 * (1.4 - t.diligence / 100), why: 'has been on their feet', cites: [need('tired')], kind: 'rest', run: (m) => part(m, 'Sit down', rest(m)), cool: 240 });
  // Somebody's dog. Nobody is too busy for a dog, and few people like a cockroach.
  const pet = m.beasts.find((b) => b.pet && !b.dead && !b.out), pest = m.beasts.find((b) => b.pest && !b.dead && b.kind !== 'mothroach'); if (pet) add({ id: `pet:${pet.name}`, name: `Say hello to ${pet.name}`, about: 'nobody', score: 12 + t.sociability * 0.12 + m.lonely * 0.2 + m.stress * 0.12 + (n.has('gentle') ? 12 : 0), why: 'a friendly face', cites: [need('company')], kind: 'social', run: (m) => part(m, 'Stroke it', beastly(m, pet.id, false)), cool: 300 });
  if (pest) add({ id: 'swat', name: `Get rid of the ${pest.name}`, about: 'nobody', score: (/Janitor|Chef/.test(m.body.job) ? 62 : 14) + t.diligence * 0.08 - (n.has('gentle') ? 40 : 0), why: 'vermin', cites: [need('vermin')], kind: 'duty', run: (m) => part(m, 'Swat it', beastly(m, pest.id, true)), cool: 40 });
  // Curiosity: a noise, a rumour, or simply a room they have not looked into.
  const odd = [...m.mem.of('noise', 40), ...m.mem.of('attack', 40), ...m.mem.of('dead', 60)].find((f) => f.area && f.area !== m.area && f.src !== 'saw' && m.now - f.t < 60); if (odd && !bad(m, odd.area)) add({ id: `look:${odd.area}`, name: `See what happened in ${m.where(odd.area)}`, score: t.curiosity * 0.5 + t.bravery * 0.15 - (n.fear === 'loud noises' ? 25 : 0), why: 'heard something', cites: [odd], kind: 'look', run: (m) => part(m, 'Have a look', look(m, odd.area)), cool: 120 });
  // With nothing better to do, nobody just stands there: off to where the others are, and a seat if there is one.
  if (!m.body.kind) add({ id: 'amble', name: 'Stretch their legs', score: 14.5, why: 'nothing better to do', cites: [need('bored')], kind: 'rest', run: (m) => part(m, 'Stretch their legs', (function* (): Task { const l = SOCIAL.filter((a) => a !== m.area && !bad(m, a) && m.way.enters(a)); if (!l.length || !(yield* goTo(m, m.r.pick(l)))) return false; yield* sit(m); yield* pause(m, 8 + m.r.int(14)); return true; })()), cool: 12 });
  add({ id: 'wander', name: 'Look around', score: t.curiosity * 0.26 + m.bored * 0.14, why: 'curious', cites: [need('bored')], kind: 'look', run: (m) => part(m, 'Look around', look(m, '')), cool: 150 });
  // Old scores. Words only, unless they are truly furious.
  const foe = m.here.find((p) => m.mem.of_(p.name).grudge > 45 && !p.down); if (foe) { const o = m.mem.of_(foe.name); add({ id: `grudge:${foe.name}`, name: `Have words with ${foe.name}`, about: 'nobody', score: o.grudge * 0.35 + t.temper * 0.35 + m.anger * 0.2 - t.loyalty * 0.1 - (o.fear > 40 ? 25 : 0), why: 'not forgotten', cites: [m.mem.has('person', foe.name)], kind: 'social', run: (m) => part(m, 'Settle a score', words(m, foe.name)), cool: 420 }); }
  const scary = m.here.find((p) => m.mem.of_(p.name).fear > 45); if (scary) add({ id: `avoid:${scary.name}`, name: `Keep away from ${scary.name}`, about: 'nobody', score: m.mem.of_(scary.name).fear * 0.7 - t.bravery * 0.2, why: `afraid of ${scary.name}`, cites: [m.mem.has('person', scary.name)], kind: 'safety', run: (m) => goTo(m, m.r.pick(['hallN', 'hallS', 'bar', 'secLobby', ...postOf(m.body.job)].filter((a) => a !== m.area)), true), cool: 40 });
  // Suspicion: watch somebody who does not add up.
  const sus = m.here.map((p) => m.mem.of_(p.name)).find((o) => o.suspect > 40); if (sus && t.paranoia > 45) add({ id: `watch:${sus.name}`, name: `Keep an eye on ${sus.name}`, about: 'nobody', score: sus.suspect * 0.3 + t.paranoia * 0.25, why: `does not trust ${sus.name}`, cites: [m.mem.has('accuse', sus.name) ?? m.mem.has('attack', sus.name) ?? m.mem.has('person', sus.name)], kind: 'look', run: (m) => part(m, `Watch ${sus.name}`, watch(m, sus.name)), cool: 200 });
  // A kindness to somebody liked, or a favour that is owed.
  const owed = m.here.find((p) => !p.down && (m.mem.of_(p.name).debt > 30 || (n.has('gives') && m.mem.of_(p.name).like > 45) || (n.has('crush') && m.mem.of_(p.name).like > 70)));
  if (owed && (m.now > 120)) add({ id: `gift:${owed.name}`, name: `Bring ${owed.name} something`, about: 'nobody', score: 24 + m.mem.of_(owed.name).debt * 0.2 - t.greed * 0.2 + (n.has('gives') ? 18 : 0), why: 'owes them, or likes them', cites: [m.mem.has('person', owed.name)], kind: 'friend', run: (m) => part(m, 'Give a present', gift(m, owed.name)), cool: 500 });
  // Nobody leaves the thing they just slipped on where it is, except the one who put it there.
  const fell = m.now - m.toastAt < 60 && /^You slip on/.test(m.toast), peel = m.body.job === 'Clown' ? undefined : lying(m, /./, (q) => !!PROTOS[q.p]?.slip && !m.missed.has(q.id) && dist(m, q.x, q.y) < 5)[0];
  if (peel) add({ id: 'peel', name: 'Pick up something slippery', score: fell ? 74 : 40, why: fell ? 'they slipped on it' : 'somebody will slip on it', cites: [need('safety')], run: (m) => (function* (): Task { if (yield* pick(m, peel)) { yield* stow(m, false); return true; } m.missed.set(peel.id, m.now); return false; })(), cool: 6 });
  if (m.f.hands.some((h) => h && !stump(h)) && !m.goal) add({ id: 'stash', name: 'Put things away', score: 30, why: 'their hands are full', cites: [need('hands full')], run: (m) => stowAll(m), cool: 15 });
}
function* chat(m: Mind, who: string): Task { if (!(yield* find(m, who, 1.9))) return false; m.lonely = Math.max(0, m.lonely - 25); m.openTalk(who); yield* pause(m, m.r.range(8, 22)); return true; }
function* hangout(m: Mind): Task { const open = SOCIAL.filter((a) => !m.nature.shuns(a) && !bad(m, a)); const known = m.mem.of('person', 30).filter((f) => open.includes(f.area)).map((f) => f.area); const a = known.length && m.dice(0.7) ? m.r.pick(known) : m.r.pick(open.length ? open : SOCIAL); if (!(yield* goTo(m, a))) return false; if (m.dice(0.6)) yield* sit(m); m.lonely = Math.max(0, m.lonely - 30); yield* pause(m, m.r.range(20, 50)); return true; }
function* rest(m: Mind): Task { m.rested = m.now; if (!seat(m) || m.dice(0.4)) yield* goTo(m, m.r.pick(SOCIAL.filter((a) => !bad(m, a)))); const ok = yield* sit(m, /./); yield* pause(m, m.r.range(20, 45) * (1.6 - m.trait('diligence') / 100)); m.rested = m.now; m.stress = Math.max(5, m.stress - 12); return ok; }
function* look(m: Mind, area: string): Task {
  if (area) { if (!(yield* goTo(m, area))) return false; } else { const list = [...m.plan.tiles.keys()].filter((q) => !bad(m, q) && !/^(engine|crystal|solar|yard|vault|ai|armoury|pod|arrivalsShuttle|raider)/.test(q) && (!m.plan.maint(q) || m.trait('bravery') + m.trait('curiosity') > 120) && !m.nature.shuns(q)); let ok = false; for (let i = 0; i < 4 && !ok; i++) ok = yield* goTo(m, m.r.pick(list)); if (!ok) return false; }
  m.look(); const p = m.here.find((q) => !q.dead); if (p && m.dice(0.5)) m.body.examine(p.id); yield* pause(m, m.r.range(3, 9)); return true; }
function* words(m: Mind, who: string): Task { if (!(yield* find(m, who, 2))) return false; m.tell(['insult'], { who }, { to: who }); m.mem.feel(who, { grudge: -18 }); yield* pause(m, 6); return true; }
function* watch(m: Mind, who: string): Task { const end = m.now + 25; while (m.now < end) { m.look(); const p = seeing(m, who); if (!p) break; if (Math.hypot(p.x - m.f.x, p.y - m.f.y) > 6) yield* go(m, p.x, p.y, 5); m.body.examine(p.id); yield 40; } return true; }
function* gift(m: Mind, who: string): Task { const i = yield* fetch(m, /^Food(Snack|Donut|Banana|Bread.*Slice)|^Drink(Cola|Coffee|Mug)/, 'a present', { ok: nice(m), shops: /Snack|Donut|Cola|Coffee/ }); if (!i) return false; const ok = yield* hand(m, who, i.id); if (ok) m.mem.feel(who, { debt: -40, like: 4 }); return ok; }

/** Going after what they came here for, whatever that is. */
function* pursue(m: Mind): Task {
  const w = pursuitOf(m.nature.want); if (!w) return false;
  if (w.use) { if (!(yield* w.use === 'eat' ? eat(m) : consumeAny(m, 'drink', /Coffee|Latte|Espresso/))) return false; }
  else { const l = (w.at ?? []).filter((a) => m.plan.tiles.has(a) && m.way.enters(a) && !bad(m, a) && !m.nature.shuns(a)); if (!l.length || !(yield* goTo(m, m.r.pick(l)))) return false; if (m.dice(0.4)) yield* sit(m, /./); if (w.emote && !m.saying) m.emote(m.r.pick(w.emote)); yield* pause(m, m.r.range(6, 16)); if (w.say && m.here.length && m.quiet(12)) m.tell([], {}, { extra: w.say }); yield* pause(m, m.r.range(8, 24)); }
  m.pride = Math.min(100, m.pride + 10); m.stress = Math.max(5, m.stress - 10); m.bored = Math.max(0, m.bored - 20); m.mem.note('mine', { what: m.r.pick(w.got), src: 'felt' }); return true;
}
// ---- habits --------------------------------------------------------------------------------------
function habits(m: Mind, add: Add, need: Need) {
  const w = pursuitOf(m.nature.want); if (w && m.stress < 55) { if (!m.cool.has('want')) m.rest('want', m.r.range(0.4, 1.3) * w.every); add({ id: 'want', about: 'nobody', name: 'Do something for themselves', score: 45 - m.trait('diligence') * 0.06, why: `wants ${m.nature.want}`, cites: [need('wants')], kind: 'rest', run: (m) => part(m, 'Do something for themselves', pursue(m)), cool: w.every * 1.7 }); }
  if (m.creeps && m.creeps.area === m.area && m.now - m.creeps.t < 20) add({ id: 'creeps', about: 'nobody', name: 'Get out of here for a bit', score: 58 - m.trait('bravery') * 0.2, why: `cannot stand ${m.nature.fear}`, cites: [need('uneasy')], kind: 'rest', run: (m) => goTo(m, m.r.pick(SOCIAL.filter((a) => a !== m.area && !bad(m, a)))), cool: 200 });
  for (const q of m.nature.quirks) {
    const h = q.habit; if (!h || m.stress > 60) continue; const id = `habit:${q.id}`; if (!m.cool.has(id)) m.rest(id, m.r.range(0.2, 1) * h.every); const re = h.what ? new RegExp(h.what) : /./;
    const go1 = (name: string, score: number, run: (m: Mind) => Task) => add({ id, about: 'nobody', name, score, why: `${q.name.toLowerCase()}, as ever`, cites: [need(q.id)], kind: 'rest', run: (m) => part(m, name, run(m)), cool: h.every });
    if (h.do === 'emote' && h.say && m.can(id)) { m.rest(id, h.every * m.r.range(0.8, 1.5)); if (!m.saying) m.emote(m.r.pick(h.say)); }
    else if (/^(say|theory|bet)$/.test(h.do)) { if (m.can(id) && m.quiet(12) && !m.goal?.urgent) { const ok = h.do === 'theory' ? theory(m) : h.do === 'bet' ? bet(m) : musing(m, h.say ?? []); m.rest(id, (ok ? h.every : 40) * m.r.range(0.8, 1.4)); } }
    else if (h.do === 'nap') go1('Nod off for a moment', 52, function* (m) { yield* sit(m, /./); m.emote('nods off.'); yield* pause(m, m.r.range(12, 30)); m.emote('wakes with a start.'); return true; });
    else if (h.do === 'visit') go1(h.what === 'maint' ? 'Slip out for a smoke' : 'Have a check-up', 48, function* (m) { if (!(yield* goTo(m, h.what === 'maint' ? m.r.pick(['maintC', 'maintS', 'maintE', 'maintW']) : h.what!))) return false; if (h.say) m.emote(m.r.pick(h.say)); yield* pause(m, 15); return true; });
    else if (h.do === 'wash') go1('Wash their hands', 46, function* (m) { const s = m.plan.find(/^Sink/).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y))[0]; if (!s || !(yield* go(m, s.x, s.y, 1.3))) return false; m.emote(h.say?.[0] ?? 'washes their hands.'); yield* pause(m, 3); return true; });
    else if (h.do === 'eat' || h.do === 'drink') go1(h.do === 'eat' ? 'Get something sweet' : 'Get their usual', 50, (m) => consumeAny(m, h.do as 'eat', re));
    else if (h.do === 'take') { const it = lying(m, re, (t) => dist(m, t.x, t.y) < 9 && (m.trait('honesty') < 40 || fair(m, t.x, t.y)))[0]; const watched = m.here.some((p) => !p.down && Math.hypot(p.x - m.f.x, p.y - m.f.y) < 6); if (it && !(watched && m.trait('honesty') < 50)) go1('Pocket something', 45, function* (m) { const i = yield* pick(m, it); return i ? yield* stow(m) : false; }); }
    else if (h.do === 'tidy') { const it = lying(m, /Trash|Packet|^Paper$|Drink(Glass|Mug)/, (t) => t.v === 0 && dist(m, t.x, t.y) < 9)[0]; if (it) go1('Tidy up', 44, function* (m) { const i = yield* pick(m, it); if (!i) return false; return q.id === 'cheap' ? yield* stow(m) : yield* tidy(m); }); }
    else if (h.do === 'drop') go1('Leave something lying about', 40, function* (m) { const i = yield* hold(m, h.what ? re : /Trash|Packet|^Paper$/); if (!i) return false; m.body.act({ t: 'drop' }); return true; });
    else if (h.do === 'peek') { const c = m.mem.all(/^(Locker|Closet)/).find((t) => dist(m, t.x, t.y) < 8 && fair(m, t.x, t.y)); if (c) go1('Look in somebody\'s locker', 44, function* (m) { if (!(yield* go(m, c.x, c.y, 1.3))) return false; m.body.act({ t: 'verb', id: c.id, v: 'locker' }); yield* pause(m, 3); m.look(); m.body.act({ t: 'verb', id: c.id, v: 'locker' }); return true; }); }
  }
  // Somebody has switched the lights off in the room they are in.
  { const s = /^(dorm|cell|brig)/i.test(m.area) ? undefined : m.mem.all(/^RoomSwitch$/).find((t) => !(t.s & T.on) && m.placeOf(t.x, t.y) === m.area && !m.missed.has(t.id)); if (s) add({ id: 'lights', name: 'Put the lights back on', score: 58, why: 'it is dark in here', cites: [need('dark')], kind: 'rest', run: (m) => (function* () { const l = m.plan.find(/^RoomSwitch$/).find((q) => q.k === Math.floor(s.y) * m.plan.w + Math.floor(s.x)); if (!(yield* go(m, l?.x ?? s.x, l?.y ?? s.y, 1.35))) { m.missed.set(s.id, m.now); return false; } yield 6; return m.body.act({ t: 'tap', id: s.id }); })(), cool: 20 }); }
  // Greed: something nice lying about in a room that is not theirs.
  if (m.trait('greed') > 65 && m.trait('honesty') < 45 && m.can('greed')) { const it = lying(m, /^(SpaceCash|Multitool|Flashlight|FoodDonut|CigPack|Lighter)/, (t) => dist(m, t.x, t.y) < 8)[0]; if (it && !m.here.length) add({ id: 'greed', name: 'Help themselves', score: m.trait('greed') * 0.6, why: 'nobody is looking', cites: [need('greed')], kind: 'rest', run: (m) => (function* () { const i = yield* pick(m, it); return i ? yield* stow(m) : false; })(), cool: 300 }); }
}
function* tidy(m: Mind): Task { const d = m.plan.find(/^DisposalUnit/).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y))[0]; if (d && dist(m, d.x, d.y) < 25 && (yield* go(m, d.x, d.y, 1.3))) { m.look(); const id = m.mem.all(/^DisposalUnit/).find((t) => Math.hypot(t.x - d.x, t.y - d.y) < 0.7)?.id; if (id) { m.body.act({ t: 'tap', id }); yield 4; return true; } } return yield* stow(m); }
