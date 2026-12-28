// The rest of a shift: things that go missing, people who complain and find they are not alone,
// strikes, and grudges settled behind the bar. None of it is anybody's secret orders. Everything
// passes between people as words they really heard, so a player can start, join or stop any of it.
// What they want, what they grumble about and how often: content/ours/tide.json.
import data from '../../content/ours/tide.json' with { type: 'json' };
import { PROTOS } from '../content.ts';
import type { Offer } from './jobs.ts';
import { postOf } from './jobs.ts';
import type { Fact, Known } from './memory.ts';
import type { Mind } from './mind.ts';
import { doorsOf } from './silicon.ts';
import type { Meant } from './speech.ts';
import { active, deptOf, dist, find, free, go, goTo, has, hold, lying, part, pause, pick, place, seeing, sit, stow, stowAll } from './tasks.ts';
import type { Task } from './tasks.ts';
import type { Heard, SeenPerson } from './types.ts';
import { hand } from './goals.ts';

export interface Covet { id: string; name: string; p: RegExp; find: RegExp; at: string[]; dept: string; wear?: string; n: number }
export const COVET: Covet[] = data.covet.map((c) => ({ ...c, p: new RegExp(c.p), find: new RegExp(`\\b(${c.re})\\b`) }));
const T = data.times, FINDS = new RegExp(data.finds), GRIPES = data.gripes as Record<string, { wait: number; weight: number; want: string }>;
export const covetIn = (text: string) => COVET.find((c) => c.find.test(text.toLowerCase()));
export const covetOf = (p: string) => COVET.find((c) => c.p.test(p));

interface Cause { k: string; area: string; t: number; backers: Set<string>; stage: 0 | 1 | 2 | 3 }
export interface Tide { /** Something they asked and are waiting to hear about. */ query: { who: string; k: 'borrow' | 'confront' | 'demand'; t: number; said: '' | 'yes' | 'no' } | null; /** What they have that is not theirs. */ lifted: { id: number; c: Covet; lent: boolean }[]; /** Who has been through their workplace that does not work there. */ callers: { who: string; area: string; t: number }[]; cause: Cause | null; /** Not working before this. */ strike: number; /** Whose side they are standing on. */ beside: string; /** People security have already let off once. */ warned: Set<string>; /** The question on the table, for whoever is asking it. */ quiz: { re: RegExp; by: string } | null; /** One they have just heard: an answer to it is not news. */ asked: { re: RegExp; t: number } | null; /** An answer they are about to give. */ guess: { at: number; what: string } | null; nabbed: number; /** When a quiz last finished in front of them. */ over: number; set: boolean }
export const freshTide = (): Tide => ({ query: null, lifted: [], callers: [], cause: null, strike: -1, beside: '', warned: new Set(), quiz: null, asked: null, guess: null, nabbed: -999, over: -999, set: false });

const real = (n: string) => !!n && n !== 'Unknown' && n !== 'Someone', first = (n: string) => n.split(' ')[0];
const jobOf = (m: Mind, who: string) => (m.crew.find((c) => c.n === who)?.j ?? m.mem.of_(who).job).replace(/ /g, '');
const HEADS = /^(Captain|HeadOfPersonnel|HeadOfSecurity|ChiefEngineer|ChiefMedicalOfficer|ResearchDirector|Quartermaster)$/, cop = (j: string) => /Security|Warden|Detective/.test(j), /** People who cannot very well walk out. */ STAYS = /Medical|Paramedic|Security|Warden|Detective/, robot = (m: Mind, n: string) => /Ai$|Borg|Cyborg/i.test(jobOf(m, n)) || !!m.here.find((p) => p.name === n)?.metal;
const PUBLIC = /^(bar|hall[NSEW]|dorms|library|arrivals|lockers|cargoLobby|theatre)$/;
const near = (m: Mind, p: { x: number; y: number }) => Math.hypot(p.x - m.f.x, p.y - m.f.y);
const calm = (m: Mind) => m.stress < 45 && m.f.hp < 2 && !m.f.cuffed && !m.goal?.urgent && !m.beasts.some((b) => b.wild && !b.dead);
const person = (m: Mind) => !m.body.kind && !m.caretaker && !m.f.zombie && !/^(raider|pirate)$/.test(m.orders?.side?.k ?? '');

// ---- what goes missing ---------------------------------------------------------------------------
/** A face that does not belong in their workplace is remembered, for later. */
export function notice(m: Mind, q: SeenPerson, area: string) {
  if (!area || !real(q.name) || q.dead || q.metal || !person(m) || deptOf(jobOf(m, q.name)) === deptOf(m.body.job) || !COVET.some((c) => c.at.includes(area) && c.dept === deptOf(m.body.job))) return;
  const l = m.tide.callers, o = l.find((c) => c.who === q.name && c.area === area); if (o) o.t = m.now; else { l.push({ who: q.name, area, t: m.now }); if (l.length > 12) l.shift(); }
}
/** Something that was there is not there. Who could it have been? They only know who they saw. */
export function vanished(m: Mind, t: Known) {
  const c = covetOf(t.p); if (!c || !person(m) || deptOf(m.body.job) !== c.dept || m.now < 60) return; const area = m.placeOf(t.x, t.y); if (!c.at.includes(area) || m.mem.has('missing', '', c.id, 5)) return;
  const holder = m.here.find((p) => p.holds.some((h) => c.p.test(h)) && Math.hypot(p.x - t.x, p.y - t.y) < 4);
  if (holder) { if (holder.metal || deptOf(jobOf(m, holder.name)) === c.dept || cop(jobOf(m, holder.name)) || m.mem.has('lent', holder.name, c.id, 5) || !real(holder.name)) return; m.mem.note('theft', { who: holder.name, what: c.name, x: t.x, y: t.y, area, src: 'saw' }).told = 1; m.mem.feel(holder.name, { suspect: 14, trust: -10, like: -6 }); m.mem.note('missing', { who: holder.name, what: c.id, area, src: 'saw' }); return; }
  if (m.mem.of('lent', 5).some((f) => f.what === c.id)) return; const l = m.tide.callers.filter((q) => q.area === area && m.now - q.t < T.callers && q.t > t.t - 8 && !cop(jobOf(m, q.who)) && !robot(m, q.who)).sort((a, b) => b.t - a.t);
  if (!l.length && !m.dice(0.3)) return; /* somebody from here will have it */ m.mem.note('missing', { who: l[0]?.who ?? '', what: c.id, area, src: 'saw', sure: l.length === 1 ? 90 : 60 }); if (l[0]) m.mem.feel(l[0].who, { suspect: 16 / l.length });
}
/** It turned up. */
export function recovered(m: Mind, from: string, p: string): boolean {
  const c = covetOf(p), f = c && m.mem.of('missing', 1).find((q) => q.what === c.id); if (!f) return false; m.mem.drop(f); for (const k of ['theft', 'accuse']) { const x = m.mem.has(k, from, '', 0); if (x && (k === 'accuse' || covetIn(x.what) === c)) m.mem.drop(x); }
  m.mem.feel(from, { suspect: -22, trust: 3, like: 2 }); m.cool.delete('putback'); return true;
}

// ---- hearing about it ----------------------------------------------------------------------------
const YES = /\b(yes|yeah|yep|sure|ok|okay|fine|alright|all right|take it|have it back|here you go|go on|deal|agreed|sorry|it was me|you will have it|you are right|youre right|done)\b/, NO = /\b(no|nope|nah|never|not me|wasnt me|didnt|did not|not a chance|refuse|get lost|get back to work|denied)\b/;
/** Whether somebody they put a question to has answered it, however they put it. */
export function answered(m: Mind, h: Heard, who: string) {
  const q = m.tide.query; if (!q || !who || q.who !== who || m.now - q.t > 45 || q.said) return; const t = h.text.toLowerCase().replace(/['’]/g, ''); const no = t.search(NO), yes = t.search(YES); if (no < 0 && yes < 0) return; q.said = no >= 0 && (yes < 0 || no <= yes) ? 'no' : 'yes';
}
/** Taken in, whoever it was meant for. */
export function learnTide(m: Mind, u: Meant, who: string, radio: boolean) {
  if (!who || !person(m)) return; const src = radio ? 'heard' as const : 'told' as const, d = m.tide;
  switch (u.act) {
    case 'missing': m.mem.note('lost', { who, what: u.what, area: u.area, src, by: who }); break;
    case 'gripe': m.rest('gripe', T.gripe / 2); m.mem.note('gripe', { who, what: u.what, area: u.area, src, by: who }); break;
    case 'backed': if (d.cause && (u.named || u.who.includes(m.body.name))) { d.cause.backers.add(who); m.mem.feel(who, { like: 4, trust: 2 }); m.pride = Math.min(100, m.pride + 3); } break;
    case 'invite': if (u.area === m.plan.real('bar')) m.rest('quiz', T.quiz / 2); break;
    case 'protest': m.rest('gripe', T.gripe); if (u.area) m.mem.note('invite', { who, what: 'protest', area: u.area, src, by: who }); break;
    case 'strike': m.mem.note('strike', { who, src, by: who }); if (who !== m.body.name && joins(m, who)) d.strike = m.now + T.strike * m.r.range(0.7, 1.1); break;
    case 'strikeend': { const f = m.mem.has('strike', who, '', 0); if (f) m.mem.drop(f); d.strike = -1; break; }
  }
}
/** Would they down tools for this person? */
const joins = (m: Mind, who: string) => !HEADS.test(m.body.job) && !STAYS.test(m.body.job) && (m.tide.beside === who ? -30 : 0) + m.trait('loyalty') * 0.7 + m.trait('diligence') * 0.25 - (m.nature.attitude === 'hates the job' ? 22 : 0) - (m.mem.of_(who).like - 50) * 0.5 - (m.mem.has('gripe', who, '', 5) && shares(m, m.mem.has('gripe', who, '', 5)!) ? 26 : 0) < 38;
/** Spoken to, about any of this. True if there is nothing more to say. */
export function replyTide(m: Mind, u: Meant, who: string, say: (acts: string[], slots?: Record<string, string>) => boolean, boss: boolean, willing: (cost: number) => boolean): boolean {
  const c = COVET.find((q) => q.id === u.what), t = m.nature.trait, o = who ? m.mem.of_(who) : null;
  switch (u.act) {
    case 'missing': if (c && deptOf(m.body.job) === c.dept && has(m, c.p) && who) say(['item.have']); return true;
    case 'confront': {
      if (!c || !who) return false; const it = m.tide.lifted.find((l) => l.c === c && !!where(m, l.id)); if (!it) { if (deptOf(m.body.job) === c.dept && carries(m, c)) { say(['item.have']); return true; } m.mem.feel(who, { like: -4, grudge: 5 + t.temper / 12 }); say(t.temper > 48 ? ['denied.hurt'] : ['denied']); return true; }
      if (t.honesty * 0.7 + (boss ? 18 : 0) + (cop(jobOf(m, who)) ? 14 : 0) + o!.fear * 0.3 + o!.like * 0.15 - t.greed * 0.35 - (m.nature.has('liar') ? 30 : 0) < 26) { say(['denied']); return true; }
      say(['ownup']); m.start({ id: 'giveback', name: 'Give something back', kind: 'help', score: 84, why: `${first(who)} asked for it`, cites: [m.mem.note('need', { what: 'found out', src: 'felt' })], run: (m) => part(m, 'Hand it over', giveBack(m, who, it.id)), cool: 5 }); return true;
    }
    case 'borrow': { if (!c || !who) return false; if (deptOf(m.body.job) !== c.dept) { say(['unsure']); return true; } if (willing(10)) { m.mem.note('lent', { who, what: c.id, src: 'told', sure: 100 }); const f = m.mem.of('missing', 1).find((q) => q.what === c.id); if (f) m.mem.drop(f); say(['borrow.yes']); } else say(['borrow.no']); return true; }
    case 'demand': {
      if (!who || !HEADS.test(m.body.job)) return true; const n = Number(/\bare (\d+) of us\b/.exec(u.text)?.[1] ?? 2), k = GRIPES[u.what] ? u.what : 'dark', yes = 34 + t.sociability * 0.2 - t.temper * 0.3 + (o!.like - 50) * 0.4 + n * 6 + (m.mem.of('strike', 5).length ? 30 : 0) - (k === 'law' && cop(m.body.job) ? 18 : 0) + m.r.range(-12, 12) > 42;
      say(yes ? ['demand.yes'] : ['demand.no']); if (yes) concede(m, k); else { m.mem.feel(who, { like: -8, grudge: 10 }); m.anger = Math.min(100, m.anger + t.temper / 5); } return true;
    }
    case 'gripe': case 'backed': case 'protest': case 'strike': case 'strikeend': return true;
    default: return false;
  }
}
/** Said yes, so it has to be done: whatever was handed out before is handed out again. */
function concede(m: Mind, k: string) { m.led = -99; for (const f of [...m.mem.facts.values()]) if (f.k === 'asked' && (k !== 'dark' && k !== 'breach' ? true : f.what.startsWith(k))) m.mem.drop(f); if (k === 'law') for (const o of m.mem.people.values()) o.suspect = Math.max(0, o.suspect - 15); }

/** Where something they took is now: worn, in hand or in a bag. */
const where = (m: Mind, id: number) => Object.entries(m.f.worn).find(([, i]) => i.id === id)?.[0] ?? (m.f.hands.some((h) => h?.id === id) ? 'hand' : m.own.has(id) ? 'bag' : '');
const carries = (m: Mind, c: Covet) => has(m, c.p) || Object.values(m.f.worn).some((i) => c.p.test(i.p));
function* giveBack(m: Mind, who: string, id: number): Task {
  const s = where(m, id); if (!s) return false; if (s !== 'hand' && s !== 'bag') { yield* free(m); m.body.act({ t: 'move', id, to: { k: 'hand', i: m.f.active } }); yield 6; m.f = m.body.feel(); }
  const ok = yield* hand(m, who, id); if (ok) { m.tide.lifted = m.tide.lifted.filter((l) => l.id !== id); m.own.delete(id); } return ok;
}
/** Puts a question and waits for the answer. */
function* put(m: Mind, k: 'borrow' | 'confront' | 'demand', who: string, act: string, slots: Record<string, string>, ch = 'local'): Task<'' | 'yes' | 'no'> {
  for (let i = 0; i < 8 && m.saying; i++) yield 10; const q = (m.tide.query = { who, k, t: m.now + 1, said: '' as '' | 'yes' | 'no' }); if (!m.tell([act], slots, { to: who, ch, quick: true })) return ''; const end = m.now + T.reply;
  while (m.now < end && !q.said) { m.look(); if (ch === 'local') { const p = seeing(m, who); if (!p) break; if (near(m, p) > 2.6) yield* go(m, p.x, p.y, 1.9); } yield 14; } return q.said;
}

// ---- helping themselves ---------------------------------------------------------------------------
const light = (m: Mind) => { const t = m.nature.trait; return m.body.job === 'Passenger' ? t.honesty < 72 : t.honesty < 40 || (t.greed > 62 && t.honesty < 58) || (m.body.job === 'Clown' && t.humour > 80); };
function* lift(m: Mind, c: Covet): Task {
  const a = c.at.map((q) => m.plan.real(q)).find((q) => m.plan.tiles.has(q)); if (!a) return false;
  if (m.way.enters(a) ? !(yield* goTo(m, a)) : !(yield* getIn(m, a))) return false; yield* pause(m, 2); m.look();
  const t = lying(m, c.p, (q) => m.placeOf(q.x, q.y) === a)[0]; if (!t) { m.rest(`covet:${c.id}`, 1500); return false; }
  const own = m.here.filter((p) => !p.down && !p.dead && deptOf(p.job) === c.dept).sort((p, q) => near(m, p) - near(m, q))[0]; let lent = false;
  if (own && (m.trait('honesty') > 38 || m.dice(0.4)) && (yield* find(m, own.name, 1.9))) { lent = (yield* put(m, 'borrow', own.name, 'borrow', { what: c.name })) === 'yes'; if (!lent && m.trait('honesty') + m.trait('loyalty') * 0.4 > 52) return true; }
  // Not while anybody is looking.
  if (!lent) for (let i = 0; i < 14; i++) { m.look(); if (!m.here.some((p) => !p.down && near(m, p) < 8)) break; if (i > 10 && m.trait('bravery') < 72) return false; yield 40; }
  const now = m.mem.things.get(t.id); if (!now) return false; const i = yield* pick(m, now); if (!i) return false; m.tide.lifted.push({ id: i.id, c, lent }); m.count('helped themselves');
  if (!c.wear || m.f.worn[c.wear] || !m.body.act({ t: 'move', id: i.id, to: { k: 'slot', s: c.wear } })) yield* stow(m, false); yield 4; m.bored = Math.max(0, m.bored - 35); m.pride = Math.min(100, m.pride + 6);
  yield* goTo(m, m.r.pick(['bar', 'dorms', 'hallS', 'hallN', 'library'].filter((q) => m.plan.tiles.has(q)))); m.cool.set('brag', m.now + m.r.range(20, 90)); return true;
}
/** Through a door that is not theirs: ask the AI nicely, or be there when somebody else comes through. */
function* getIn(m: Mind, a: string): Task {
  const W = m.plan.w, at = (k: number): [number, number] => [(k % W) + 0.5, Math.floor(k / W) + 0.5], doors = doorsOf(m, a).filter((k) => m.plan.areaAt(...at(k)) !== a).sort((p, q) => dist(m, ...at(p)) - dist(m, ...at(q))); let by = -1;
  for (const k of doors.slice(0, 4)) if (yield* go(m, ...at(k), 1.6)) { by = k; break; } if (by < 0) return false;
  if (m.crew.some((c) => c.j === 'StationAi') && m.can('askai')) { m.rest('askai', 400); m.tell(['tide.ai'], { where: m.where(a) }, { ch: m.radio('Common') }); } else if (m.dice(0.5)) m.emote(m.r.pick(['leans by the door as if they had been told to.', 'pats their pockets for a card.', 'whistles at the door.']));
  for (let i = 0; i < T.queue * 2; i++) { yield 10; for (const k of doors) { if (dist(m, ...at(k)) > 3.5) continue; const id = m.body.door(...at(k)); if (!id || /It is closed/.test(m.body.examine(id))) continue; m.way.learn(k, 1, m.now + 6); if (yield* goTo(m, a, true)) return true; } }
  return false;
}
/** Maintenance provides. */
function* rummage(m: Mind): Task {
  const l = m.plan.find(/^ClosetMaintenance/).filter((f) => !m.missed.has(-f.k) && m.way.enters(f.area) && !m.nature.shuns(f.area)).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y)); let got = 0;
  for (const f of l.slice(0, 2)) {
    m.missed.set(-f.k, m.now + 900); if (!(yield* go(m, f.x, f.y, 1.3))) continue; m.look(); const box = m.mem.all(/^ClosetMaintenance/).find((q) => Math.abs(q.x - f.x) < 0.6 && Math.abs(q.y - f.y) < 0.6); if (!box) continue;
    if (!(box.s & 1)) { m.body.act({ t: 'verb', id: box.id, v: 'locker' }); yield 10; m.look(); } if (m.dice(0.4)) m.emote(m.r.pick(['rummages.', 'holds something up to the light.', 'sniffs a hat, and thinks about it.']));
    for (const t of lying(m, FINDS, (q) => Math.abs(q.x - f.x) < 0.6 && Math.abs(q.y - f.y) < 0.8).slice(0, 1)) { const i = yield* pick(m, t); if (!i) continue; got++; const s = PROTOS[i.p].clothing?.slots.find((q) => !m.f.worn[q]); if (!s || !m.body.act({ t: 'move', id: i.id, to: { k: 'slot', s } })) yield* stow(m); m.mem.note('mine', { what: m.voice.line(['tide.found'], {}) || 'maintenance provides', src: 'felt' }); }
    yield* pause(m, 2);
  }
  if (got) { m.bored = Math.max(0, m.bored - 30); m.count('found something'); } return l.length > 0;
}

// ---- a word with somebody ---------------------------------------------------------------------------
function* confront(m: Mind, f: Fact, c: Covet): Task {
  const who = f.who, there = m.mem.has('person', who, '', 5);
  if (!there || !m.way.enters(there.area) || !(yield* find(m, who, 1.9))) { // not to be found, so everybody gets to hear it
    f.s = 'asked'; const said = yield* put(m, 'confront', who, 'confront.air', { who, what: c.name, where: m.where(f.area) }, m.radio('Common')); if (said !== 'yes') m.mem.feel(who, { suspect: said === 'no' ? 4 : 8, trust: -2 }); return true;
  }
  const p = seeing(m, who); if (p) m.body.examine(p.id); const worn = !!p && [...p.wears, ...p.holds].some((q) => c.p.test(q)), said = yield* put(m, 'confront', who, 'confront', { what: c.name, where: m.where(f.area) });
  for (let i = 0; i < (said === 'yes' ? 24 : 8) && m.mem.facts.has(f.id); i++) yield 14; // time to hand it over
  if (!m.mem.facts.has(f.id)) { m.tell(['gotback'], {}, { to: who }); yield* pause(m, 2); return yield* putBack(m, c); }
  // Not a word, or not a true one as far as they can tell.
  m.mem.feel(who, { suspect: worn ? 24 : said === 'no' ? 5 : 12, trust: worn ? -18 : -3 }); f.s = 'asked'; if (worn || m.mem.of_(who).suspect > 24 - m.trait('paranoia') / 10) { m.tell(['tip.missing'], { who, what: c.name, where: m.where(f.area) }, { ch: m.radio('Security', 'Common') }); m.mem.note('theft', { who, what: c.name, area: f.area, src: 'saw', sure: worn ? 90 : 45 }).told = 1; } else m.mem.drop(f); return true;
}
/** Security, and something small. It goes back, and the first time that is all. */
export function* confiscate(m: Mind, who: string, c: Covet): Task<'clean' | 'took' | 'fled'> {
  if (!(yield* find(m, who, 1.2, true))) return 'fled'; yield* stowAll(m); const p = seeing(m, who); if (!p) return 'fled'; type Row = { slot: string; p?: string };
  const strip = function* (slot: string): Task<number> { m.body.act({ t: 'verb', id: p.id, v: 'search' }); yield 5; m.body.act({ t: 'strip', id: p.id, slot }); yield 6; for (let i = 0; i < 24 && m.body.feel().busy; i++) yield 5; m.f = m.body.feel(); return m.f.hands.find(Boolean)?.id ?? 0; };
  m.body.act({ t: 'verb', id: p.id, v: 'search' }); yield 8; const s = m.body.panel(); if (s?.kind !== 'strip') return 'fled'; const rows = s.l as Row[], on = rows.find((l) => l.p && c.p.test(l.p)); let got = false;
  if (on) got = !!(yield* strip(on.slot));
  else for (const l of rows) { if (!/^(back|belt)$/.test(l.slot) || !l.p || !PROTOS[l.p]?.storage) continue; const bag = yield* strip(l.slot); if (!bag) return 'fled'; const it = m.body.open(bag)?.find((i) => c.p.test(i.p)); if (it) { m.body.act({ t: 'move', id: it.id, to: { k: 'hand', i: (m.f.hands[0] ? 1 : 0) } }); yield 6; got = true; } yield* hold(m, bag); yield* find(m, who, 1.2, true); yield* strip(l.slot); if (got) break; }
  m.body.act({ t: 'close' }); if (!got) return 'clean'; m.tide.warned.add(who); m.tell(['law.warn'], { who: first(who), what: c.name }, { to: who, quick: true }); m.count('warned'); const f = m.mem.has('theft', who, '', 0); if (f) m.mem.drop(f); m.mem.feel(who, { suspect: -10 }); m.cleared.set(who, m.now);
  yield* stowAll(m); if (yield* hold(m, c.p)) { const a = c.at.map((q) => m.plan.real(q)).find((q) => m.plan.tiles.has(q)); if (a && (m.way.enters(a) || (yield* getIn(m, a)))) yield* place(m, [a]); } return 'took';
}

// ---- something to do ----------------------------------------------------------------------------------
/** A quiz at the bar. Anybody who says the answer first has the point, whoever they are. */
function* quiz(m: Mind): Task {
  const a = m.plan.real('bar'); if (!a || !(yield* goTo(m, a)) || m.mem.of('invite', 1).some((f) => f.s === 'quiz' && m.now - f.t < 240)) return false; m.tell(['invite.quiz'], { where: m.where(a) }, { ch: m.radio('Common') }); m.count('quiz'); yield* pause(m, 38); m.look(); if (m.here.filter((p) => !p.down).length < 2) return true;
  const l = m.r.shuffle([...data.quiz]).slice(0, 4), score = new Map<string, number>(); let n = 0;
  for (const q of l) {
    for (let i = 0; i < 10 && m.saying; i++) yield 8; m.tide.quiz = { re: new RegExp(`\\b(${q.re})\\b`), by: '' }; m.tell(['quiz.q'], { n: String(++n), what: q.q }, { quick: true, extra: [] }); const end = m.now + 14; while (m.now < end && !m.tide.quiz.by) yield 8; const by = m.tide.quiz.by; m.tide.quiz = null; yield 16;
    if (by) { score.set(by, (score.get(by) ?? 0) + 1); m.tell(['quiz.right'], {}, { to: by, quick: true }); m.mem.feel(by, { like: 2 }); } else m.tell(['quiz.none'], { what: q.a }, { quick: true }); yield* pause(m, 4); m.look(); if (!m.here.some((p) => !p.down)) return true;
  }
  const best = [...score].sort((x, y) => y[1] - x[1])[0]; if (best) m.tell(['quiz.win'], { n: String(best[1]) }, { to: best[0], quick: true }); else m.tell(['quiz.flat'], {}); m.bored = 0; m.pride = Math.min(100, m.pride + 15); return true;
}
/** Somebody answering a quiz is not reporting a disaster. */
export const justAnAnswer = (m: Mind, h: Heard) => { const t = h.text.toLowerCase(), q = m.tide.quiz?.re ?? (m.tide.asked && m.now - m.tide.asked.t < 18 ? m.tide.asked.re : null); return h.ch === 'local' && !!q && t.split(' ').length < 9 && q.test(t); };
const words = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, '').split(' ').filter((w) => w.length > 3);
/** Hears a question, or somebody answering theirs. */
export function quizzed(m: Mind, h: Heard, who: string) {
  if (h.ch !== 'local' || !who || !person(m)) return; const t = h.text.toLowerCase(), d = m.tide; if (d.quiz) { if (!d.quiz.by && d.quiz.re.test(t)) d.quiz.by = who; return; }
  if (/^question \d/.test(t)) { const w = new Set(words(t)), q = data.quiz.find((x) => { const l = words(x.q); return l.filter((y) => w.has(y)).length >= l.length * 0.7; }); if (q) d.asked = { re: new RegExp(`\\b(${q.re})\\b`), t: m.now }; if (q && m.goal && !m.goal.urgent && m.dice(0.15 + m.trait('competence') / 170 + m.trait('sociability') / 400)) d.guess = { at: m.now + m.r.range(3, 12) - m.trait('competence') / 40, what: m.dice(0.25 + m.trait('competence') / 140) ? q.a : m.r.pick(data.quiz).a }; }
  else if (d.guess && d.guess.at > m.now && /has it. one point|correct,|yes. finally/.test(t)) { d.guess = null; if (m.trait('temper') + m.trait('humour') > 100 && m.dice(0.35)) m.tell(['quiz.sore'], {}); } else if (/quiz with \d|winner is|wins the quiz|that is the quiz/.test(t)) { d.asked = null; d.over = m.now; m.bored = Math.max(0, m.bored - 30); if (t.includes(first(m.body.name).toLowerCase())) { m.pride = Math.min(100, m.pride + 25); m.emote('takes a bow.'); } else m.emote('claps.'); }
}

function* putBack(m: Mind, c: Covet): Task { const a = c.at.map((q) => m.plan.real(q)).find((q) => m.plan.tiles.has(q) && m.way.enters(q)); if (!a || !(yield* hold(m, c.p))) return true; return (yield* place(m, [a])) || true; }
/** Fists, for a minute, and then it is over. */
function* brawl(m: Mind, who: string): Task {
  yield* stowAll(m); if (!(yield* find(m, who, 1.9))) return false; m.tell(['brawl.start'], {}, { to: who, quick: true }); yield* pause(m, 2.2); m.order = null; let n = 0, lost = 0;
  for (let i = 0; i < 40 && n < data.brawl.blows; i++) {
    m.look(); m.f = m.body.feel(); const p = seeing(m, who); if (!p) { if (++lost > 3 || (n ? false : !(yield* find(m, who, 1.3)))) break; yield 4; continue; } if (p.down || p.out || p.dead || p.bleeding || m.f.hp >= data.brawl.stop || (m.order as { what: string } | null)?.what === 'stop' || m.halted || active(m)) break;
    if (near(m, p) > 1.25) { if (near(m, p) > 6 || (!(yield* go(m, p.x, p.y, 1.1)) && ++lost > 6)) break; continue; } m.body.act({ t: 'hit', id: p.id, x: p.x, y: p.y }); if (!n++) m.count('brawls'); yield 16 + m.r.int(8);
  }
  if (!n) { m.mem.feel(who, { grudge: -6 }); return false; } /* they got away with it, this time */
  m.anger = Math.max(0, m.anger - 50); m.stress = Math.max(5, m.stress - 10); m.mem.feel(who, { grudge: -60, like: 5 }); { yield* pause(m, 1.5); m.tell(['brawl.end'], {}, { to: who }); } return true;
}
/** Two people at it, bare hands. Some enjoy it and some put a stop to it. */
export function ringside(m: Mind, by: string, to: string) {
  if (!person(m) || !m.can('ringside') || m.saying || !real(by) || cop(m.body.job)) return; const p = m.here.find((q) => q.name === by); if (!p || p.holds.length || cop(jobOf(m, by)) || p.zombie || p.mark) return; m.rest('ringside', 40); const t = m.nature.trait;
  if (t.humour + t.temper * 0.5 - t.loyalty * 0.6 > 55 && m.dice(0.7)) m.tell(['brawl.watch'], { who: first(m.mem.of_(by).like > m.mem.of_(to).like ? by : to) }); else if (t.loyalty + t.bravery * 0.5 > 70 && m.dice(0.6)) m.tell(['brawl.part'], {}, { to: by, quick: true });
}

// ---- not good enough ----------------------------------------------------------------------------------
/** What they have to complain about, if anything. Only what has really gone on too long. */
export function sore(m: Mind): Fact | undefined {
  const old = (f: Fact, k: string) => m.now - f.first > GRIPES[k].wait && f.area && !m.plan.maint(f.area), mine = postOf(m.body.job);
  const dark = m.mem.of('dark', 25).find((f) => old(f, 'dark') && f.src === 'saw' && (mine.includes(f.area) || PUBLIC.test(f.area))); if (dark) return dark;
  const hole = m.mem.of('breach', 25).find((f) => old(f, 'breach') && (f.src === 'saw' || mine.includes(f.area))); if (hole) return hole;
  const body = m.mem.of('dead', 30).find((f) => old(f, 'body') && f.src === 'saw' && !/^(med|morgue|surgery|cryo)/.test(f.area) && m.crew.some((c) => c.n === f.who)); if (body) return body;
  if (m.now - m.tide.nabbed < 240 && !m.f.cuffed) return m.mem.note('need', { what: 'manhandled', src: 'felt' }); if (m.f.alerts.some((a) => /^(peckish|starving)$/.test(a))) { const f = m.mem.note('need', { what: 'nothing to eat', src: 'felt' }); if (old2(m, f)) return f; } else { const f = m.mem.has('need', '', 'nothing to eat', 0); if (f) m.mem.drop(f); } return undefined;
}
const old2 = (m: Mind, f: Fact) => m.now - f.first > GRIPES.hungry.wait;
const kindOf = (f: Fact) => (f.k === 'dead' ? 'body' : f.k === 'need' ? (f.what === 'manhandled' ? 'law' : 'hungry') : f.k);
const shares = (m: Mind, g: Fact) => { const s = sore(m); return !!s && kindOf(s) === g.what; };
const target = (m: Mind, k: string) => { const l = [{ dark: 'ChiefEngineer', breach: 'ChiefEngineer', hungry: 'HeadOfPersonnel', body: 'ChiefMedicalOfficer', law: 'HeadOfSecurity' }[k] ?? '', 'HeadOfPersonnel', 'Captain', 'ChiefEngineer', 'HeadOfSecurity', 'ChiefMedicalOfficer', 'ResearchDirector', 'Quartermaster']; for (const j of l) { const c = m.crew.find((q) => q.j === j && q.n !== m.body.name && !m.mem.has('dead', q.n, '', 5)); if (c) return c.n; } return ''; };
/** Calls everybody together, puts it to whoever is in charge, and downs tools if the answer is no. */
function* protest(m: Mind, c: Cause): Task {
  c.stage = 1; const a = ['foyer', 'hallN', 'bar'].map((q) => m.plan.real(q)).find((q) => m.plan.tiles.has(q) && m.way.enters(q)); if (!a) return false; m.tell(['protest'], { where: m.where(a) }, { ch: m.radio('Common'), quick: true }); if (!(yield* goTo(m, a, true))) return false;
  const start = m.now; let n = 0; while (m.now - start < T.gather) { m.look(); n = m.here.filter((p) => !p.down && !HEADS.test(jobOf(m, p.name)) && near(m, p) < 9).length; if (n > 4 && m.now - start > 20) break; yield 20; }
  const boss = target(m, c.k), want = GRIPES[c.k].want; if (!boss || !n) return false; c.stage = 2; m.count('demands');
  const said = yield* put(m, 'demand', boss, 'demand', { want, n: String(n + 1) }, m.radio('Common')); if (said === 'yes') { won(m); return true; }
  c.stage = 3; m.tide.strike = m.now + T.strike; m.count('strikes'); m.tell(['strike'], {}, { ch: m.radio('Common'), quick: true }); m.tide.query = { who: boss, k: 'demand', t: m.now, said: '' }; return true;
}
function won(m: Mind) { m.tell(['demand.won'], {}, { ch: m.radio('Common'), quick: true }); m.tide.cause = null; m.pride = Math.min(100, m.pride + 25); m.anger = 0; m.count('won'); }
function* picket(m: Mind): Task {
  const l = m.mem.of('strike', 1)[0], at = ['foyer', 'hallN', 'bar'].map((q) => m.plan.real(q)).filter((q) => m.plan.tiles.has(q) && m.way.enters(q)), a = l && l.area && m.way.enters(l.area) ? l.area : m.dice(0.6) ? at[0] : at.at(-1)!; if (!(yield* goTo(m, a))) return false; if (m.dice(0.5)) yield* sit(m, /./);
  const k = m.tide.cause?.k ?? m.mem.of('gripe', 1)[0]?.what; if (m.here.length && m.quiet(18)) { if (m.dice(0.5) && k && GRIPES[k]) m.tell(['strike.chant'], { want: GRIPES[k].want }); else m.emote(m.r.pick(['folds their arms.', 'holds up a sign. It says LUNCH.', 'sits down in the middle of the floor, on principle.', 'does nothing, very deliberately.'])); } yield* pause(m, m.r.range(14, 26)); return true;
}

// ---- choosing --------------------------------------------------------------------------------------------
/** Off work, and what still gets done by people who are. */
export const striking = (m: Mind, id: string) => m.now < m.tide.strike && !/^(treat|breach|fire|dead|carry|case|free|air|giveback|peel|stash)/.test(id);
export function tide(m: Mind, add: Offer) {
  const d = m.tide; if (!person(m) || !m.crew.length) return; const t = m.nature.trait, need = (what: string) => m.mem.note('need', { what, src: 'felt' });
  if (!d.set) { d.set = true; m.rest('covet', T.first + m.r.range(0, T.covet[0])); m.rest('rummage', T.first * 0.5 + m.r.range(0, T.rummage[0])); m.rest('gripe', T.first); m.rest('brawl', T.first); m.rest('quiz', 420 + m.r.range(0, T.quiz)); } if (m.f.cuffed) d.nabbed = m.now; if (!calm(m)) return;
  const late = m.mem.has('shuttle', '', '', 1)?.s; if (late && late !== 'recalled') return;
  if (m.now < d.strike) add({ id: 'picket', name: 'Be on strike', about: 'nobody', score: 63, why: 'enough is enough', cites: [m.mem.of('strike', 1)[0] ?? need('on strike')], kind: 'rest', run: (m) => part(m, 'Down tools', picket(m)), cool: 3 });
  const ask = m.mem.of('missing', 20).find((f) => f.who && !f.s && m.mem.of_(f.who).suspect < 90), c = ask && COVET.find((q) => q.id === ask.what); if (ask && c && t.bravery + t.temper > 60) add({ id: `confront:${ask.who}`, name: `Ask ${ask.who} about the ${c.name}`, about: 'nobody', score: 50 + t.temper * 0.12 + t.diligence * 0.1, why: 'was the last stranger in the room', cites: [ask], kind: 'duty', run: (m) => part(m, 'Ask for it back', confront(m, ask, c)), cool: 120 });
  if (d.cause && d.cause.stage === 0 && d.cause.backers.size >= 2 && m.now - d.cause.t > 14) { const q = d.cause; add({ id: 'protest', name: 'Do something about it', about: 'nobody', score: 72, why: `${q.backers.size} people agree with them`, cites: [m.mem.of('gripe', 1)[0] ?? need('fed up')], kind: 'social', run: (m) => part(m, 'Get people together', protest(m, q)), cool: 600 }); }
  const inv = m.mem.of('invite', 20).find((f) => f.what === 'protest' && m.now - f.t < 60 && f.who !== m.body.name && m.way.enters(f.area)); if (inv && m.now - inv.t > 1 && !HEADS.test(m.body.job) && !cop(m.body.job)) { const g = m.mem.has('gripe', inv.who, '', 5); add({ id: 'join', name: `Go and stand with ${inv.who}`, about: 'nobody', score: 40 + (g && shares(m, g) ? 22 : 0) + (m.mem.of_(inv.who).like - 50) * 0.3 - t.loyalty * 0.22 + t.sociability * 0.12 + t.temper * 0.1 + m.bored * 0.1, why: 'enough is enough', cites: [inv], kind: 'social', run: (m) => part(m, 'Stand with them', (function* (): Task { m.tide.beside = inv.who; if (!(yield* goTo(m, inv.area, true))) return false; yield* find(m, inv.who, 3); const end = m.now + 75; while (m.now < end && m.now > m.tide.strike) yield 20; return true; })()), cool: 300 }); }
  if (m.now < d.strike) return;
  if (light(m) && m.can('covet') && !cop(m.body.job) && !HEADS.test(m.body.job) && d.lifted.length < 2) { const l = COVET.filter((q) => q.dept !== deptOf(m.body.job) && m.can(`covet:${q.id}`) && !d.lifted.some((x) => x.c === q)), sum = l.reduce((a, q) => a + q.n, 0); if (l.length) { let r = (m.body.id * 7 + Math.floor(m.now / 240) * 13) % sum, w = l[0]; for (const q of l) { if (r < q.n) { w = q; break; } r -= q.n; } add({ id: 'covet', name: `See about the ${w.name}`, about: 'nobody', score: 38 + t.greed * 0.12 + m.bored * 0.12 - t.honesty * 0.08 + (m.body.job === 'Passenger' ? 8 : 0), why: `could do with the ${w.name}`, cites: [need(`the ${w.name}`)], kind: 'rest', run: (m) => part(m, 'Borrow something', lift(m, w)), cool: m.r.range(T.covet[0], T.covet[1]) }); } }
  if ((m.body.job === 'Passenger' || t.curiosity > 66) && t.bravery > 32 && m.can('rummage') && !cop(m.body.job)) add({ id: 'rummage', name: 'See what maintenance has', about: 'maintC', score: 30 + t.curiosity * 0.12 + m.bored * 0.12 + (m.body.job === 'Passenger' ? 10 : 0), why: 'you never know', cites: [need('something interesting')], kind: 'look', run: (m) => part(m, 'Look through the closets', rummage(m)), cool: T.rummage[1] });
  if (t.sociability > 64 && !HEADS.test(m.body.job) && !STAYS.test(m.body.job) && m.now > 420 && m.can('quiz') && !m.mem.of('invite', 1).length) add({ id: 'quiz', name: 'Run a quiz', about: 'nobody', score: 24 + t.sociability * 0.2 + m.bored * 0.15 + (m.goal?.id === 'quiz' ? 30 : 0), why: 'this place needs cheering up', cites: [need('company')], kind: 'social', run: (m) => part(m, 'Run a quiz', quiz(m)), cool: T.quiz * m.r.range(0.8, 1.6) });
  // It has to be somebody they cannot stand, on a bad day, somewhere there is an audience.
  if (m.can('brawl') && PUBLIC.test(m.area) && !cop(m.body.job) && !HEADS.test(m.body.job) && !m.nature.has('gentle') && m.f.hp < 1 && t.bravery > 34) for (const p of m.here) { const o = m.mem.of_(p.name); if (p.down || p.metal || p.zombie || p.mark || p.alien || p.cuffed || p.bleeding || !real(p.name) || near(m, p) > 6 || o.grudge < 24 || cop(jobOf(m, p.name))) continue; const rage = o.grudge * 0.8 + t.temper * 0.45 + m.anger * 0.35 + (m.f.alerts.includes('drunk') ? 22 : 0) - t.loyalty * 0.2 - o.fear * 0.3; if (rage < 44) continue; add({ id: 'brawl', name: `Settle it with ${p.name}`, about: 'nobody', score: 64 + rage * 0.35, why: 'cannot stand the sight of them', cites: [m.mem.has('person', p.name)], kind: 'social', run: (m) => part(m, 'Have it out', brawl(m, p.name)), cool: T.brawl }); break; }
}

// ---- saying so --------------------------------------------------------------------------------------------
/** What they bring up about any of it. Called about once a second. */
export function tideTalk(m: Mind): boolean {
  if (m.tide.guess && m.now >= m.tide.guess.at) { const g = m.tide.guess; m.tide.guess = null; if (!m.saying && m.now - g.at < 5) return m.tell(['quiz.a'], { what: g.what }, { quick: true }); }
  if (!person(m) || !calm(m) || m.saying) return false; const d = m.tide, t = m.nature.trait, all = m.radio('Common');
  if (m.now < d.strike && d.cause?.stage === 3 && d.query?.k === 'demand' && d.query.said === 'yes') { d.strike = -1; d.query = null; won(m); m.rest('strikeover', 3); m.mem.note('strike', { who: m.body.name, s: 'over', src: 'felt' }); return true; }
  const mine = m.mem.has('strike', m.body.name, '', 0); if (mine?.s === 'over' || (d.cause?.stage === 3 && m.now >= d.strike && d.strike > 0)) { if (mine) m.mem.drop(mine); d.cause = null; d.strike = -1; return m.tell(['strike.end'], {}, { ch: all }); }
  // The one in charge holds out for a while.
  const s = HEADS.test(m.body.job) ? m.mem.of('strike', 1).find((f) => f.who !== m.body.name && !f.s && m.now - f.first > 80 && m.now - f.first < T.strike) : undefined; if (s && m.can('givein')) { m.rest('givein', 30); if (m.trait('temper') < 80 && m.dice(0.35) && (m.body.job === 'Captain' || deptOf(m.body.job) === 'Command' || m.mem.of('gripe', 1).some((g) => g.who === s.who && target(m, g.what) === m.body.name) || m.dice(0.3))) { s.s = 'settled'; concede(m, 'dark'); return m.tell(['demand.yes'], {}, { to: s.who, ch: all }); } }
  const f = m.mem.of('missing', 20).find((q) => !q.told); if (f && m.now - f.first > 2) { f.told = 1; const c = COVET.find((q) => q.id === f.what); if (c && !(f.who && t.bravery + t.temper > 60)) return m.tell(['missing'], { what: c.name, where: m.where(f.area) }, { ch: all }); }
  if (d.cause && d.cause.stage === 0 && m.now - d.cause.t > 100) d.cause = null;
  if (!d.cause && m.can('gripe') && !HEADS.test(m.body.job) && !STAYS.test(m.body.job) && t.temper * 0.5 + t.sociability * 0.3 + (m.nature.attitude === 'hates the job' ? 18 : 0) > 38 && m.dice(0.05)) { const w = sore(m); if (w) { const k = kindOf(w); m.rest('gripe', T.gripe); if (m.tell([`gripe.${k}`], { where: m.where(w.area || m.area), who: first(w.who), mins: String(Math.max(2, Math.round((m.now - w.first) / 60))) }, { ch: all })) { d.cause = { k, area: w.area, t: m.now, backers: new Set(), stage: 0 }; m.mem.note('gripe', { who: m.body.name, what: k, area: w.area, src: 'felt' }).told = 1; return true; } } }
  for (const g of m.mem.of('gripe', 30)) { if (g.told || m.now - g.t < 2 || m.now - g.t > 25) continue; g.told = 1; const o = m.mem.of_(g.who); if (!HEADS.test(m.body.job) && !cop(m.body.job) && m.dice(shares(m, g) ? 0.75 : Math.max(0, 0.08 + (o.like - 50) / 160 + (60 - t.loyalty) / 260))) return m.tell(['backed'], {}, { to: g.who, ch: all }); if (t.humour > 58 && m.can('quip') && m.dice(0.16)) { m.rest('quip', 240); return m.tell(['quip.gripe'], {}, { ch: all }); } }
  for (const k of ['lost', 'strike'] as const) for (const g of m.mem.of(k, 30)) { if (g.told || m.now - g.t < 2 || m.now - g.t > 20 || g.who === m.body.name) continue; g.told = 1; if (t.humour > 52 && m.can('quip') && m.dice(0.14)) { m.rest('quip', 240); return m.tell([k === 'lost' ? 'quip.missing' : 'quip.strike'], {}, { ch: all }); } }
  // Some people cannot keep a good thing to themselves.
  const l = d.lifted.at(-1); if (l && m.can('brag') && m.here.some((p) => !p.down && near(m, p) < 4 && !cop(jobOf(m, p.name)) && deptOf(jobOf(m, p.name)) !== l.c.dept) && m.quiet(15)) { m.rest('brag', 600); if (t.sociability + t.humour - t.paranoia > 60) return m.tell(['tide.brag'], { what: l.c.name }); }
  return false;
}
