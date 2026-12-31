// The parts of a shift that are not the job: news over the speakers, things that look wrong,
// secret orders, the law, and going home. Suspicion comes only from what somebody saw or was told.
import { hijacking } from './heist.ts';
import { heardBoard } from './craft.ts';
import { confiscate, covetIn } from './tide.ts';
import { cast, choices, errands, feast, gift } from './visitors.ts';
import { mate, menace, moot, spent } from './sides.ts';
import { level } from './duties.ts';
import { PROTOS, banned } from '../content.ts';
import type { Goal, Mind } from './mind.ts';
import type { Fact } from './memory.ts';
import type { Event, SeenPerson } from './types.ts';
import { active, monitor, busy, deptOf, dist, dressed, fetch, find, free, go, goTo, has, hold, part, pause, pick, lying, makeRoom, reach, seeing, sit, stow, stowAll } from './tasks.ts';
import type { Task } from './tasks.ts';
import { postOf } from './jobs.ts';

type Add = (g: Omit<Goal, 'kind' | 'cites'> & { cites: (Fact | undefined)[]; kind?: string }) => void;
const jobOf = (m: Mind, who: string) => m.crew.find((c) => c.n === who)?.j ?? m.mem.of_(who).job;
const cop = (job: string) => /Security|Warden|Detective/.test(job);
const real = (n: string) => !!n && n !== 'Unknown' && n !== 'Someone';
const near = (m: Mind, p: { x: number; y: number }) => Math.hypot(p.x - m.f.x, p.y - m.f.y);
export const sly = (m: Mind) => !m.caretaker && !!m.orders?.goals.length;

const no = (m: Mind, why: string) => { m.fell ||= why; return false; };

// ---- taking it in --------------------------------------------------------------------------
export function aware(m: Mind, e: Event) {
  if (e.k === 'news' && /^crystal/.test(e.about)) { m.mem.note('machine', { what: 'crystal', s: e.about === 'crystalgo' ? 'going' : 'cracking', v: Number(/\d+/.exec(e.text)?.[0] ?? 0), src: 'heard', by: 'the speakers', sure: 100 }); if (e.about === 'crystalgo') m.mem.note('event', { what: 'the crystal coming apart', src: 'heard', by: 'the speakers' }); }
  else if (e.k === 'news' && e.about.startsWith('alert:')) { const s = e.about.slice(6); m.mem.note('machine', { what: 'alert', s, src: 'heard', by: 'the speakers', sure: 100 }); if (s === 'red') m.shock(14); else if (s === 'green') m.stress = Math.max(5, m.stress - 10); }
  else if (e.k === 'news' && e.about.startsWith('maint:')) { const s = e.about.slice(6); m.way.free(s === 'open'); m.mem.note('machine', { what: 'maint', s, src: 'heard', by: 'the speakers', sure: 100 }); }
  else if (e.k === 'news' && e.about.startsWith('hq:gift:')) { const s = { party: 'party', games: 'chess', food: 'potluck' }[e.about.slice(8)]; if (s && e.area) { const [x, y] = m.plan.middle(e.area); m.mem.note('invite', { who: 'Head Office', area: e.area, x, y, s, src: 'heard', by: 'the speakers' }); } }
  else if (e.k === 'news') { if (/^(called|docked|left|recalled)$/.test(e.about)) { const f = m.mem.note('shuttle', { what: 'shuttle', src: 'heard', by: 'the speakers', sure: 100 }); f.s = e.about; f.area = e.area || f.area; } else m.mem.note('event', { what: e.about, area: e.area, src: 'heard', by: 'the speakers' }); }
  else if (e.k === 'board') heardBoard(m, e);
  else if (e.k === 'cell') { if (e.open) { m.way.broken.add(e.at); m.way.forget(e.at); } else m.way.broken.delete(e.at); }
  else if (e.k === 'orders') { m.searched = false; m.orders = m.body.orders(); m.plotAt = m.now + m.r.range(20, 200); }
  else if (e.k === 'record') { const f = m.mem.note('wanted', { who: e.name, src: 'read', by: e.by }); f.s = e.status; f.what = e.why; if (/none|discharged|paroled|detained/.test(e.status)) m.cleared.set(e.name, m.now); }
  else if (e.k === 'took' && e.id !== m.body.id && real(e.by) && !cop(jobOf(m, e.by))) { const mine = e.who === m.body.name; m.mem.note('theft', { who: e.by, what: PROTOS[e.item]?.name ?? 'something', x: m.f.x, y: m.f.y, area: m.area, src: mine ? 'felt' : 'saw' }); m.mem.feel(e.by, { suspect: 18, trust: -14, ...(mine && { grudge: 24, like: -16 }) }); m.shock(10); }
}
/** Somebody who does not look right: forbidden things, blood, or a room that is none of their business. */
export function eye(m: Mind, q: SeenPerson, area: string) {
  if (!real(q.name) || q.dead || m.caretaker) return; const job = jobOf(m, q.name), law = cop(m.body.job) || /Captain|Personnel/.test(m.body.job), o = m.mem.of_(q.name);
  if (sly(m) && m.orders!.goals.some((g) => /keep|help/.test(g.k) && g.who === q.name)) return; // one of theirs
  for (const p of [...q.holds, ...q.wears]) { const l = banned(p, job); if (l !== 'Syndicate' && !(law && l)) continue; if (l === 'GrandTheft' || l === 'Syndicate' || law) { const f = m.mem.note('contraband', { who: q.name, what: PROTOS[p].name, x: q.x, y: q.y, area, src: 'saw', s: l }); if (f.n === 1) { m.mem.feel(q.name, { suspect: l === 'Syndicate' ? 30 : 12 }); if (l === 'Syndicate') m.shock(8); } } }
  if (q.bloody && !/Medical|Paramedic|Chemist|Chef/.test(job) && !q.bleeding) { const f = m.mem.note('bloody', { who: q.name, x: q.x, y: q.y, src: 'saw' }); f.area = area; if (f.n === 1) m.mem.feel(q.name, { suspect: 9 }); }
  if (law && area && !m.plan.maint(area) && m.now > 90) { const d = m.plan.dept(area), lobby = /Lobby|Hall$|^(hall|foyer|meeting)/.test(area); if (!lobby && /^(Security|Command)$/.test(d) && deptOf(job) !== d && !/Head|Chief|Director|Quartermaster|Captain|Janitor/.test(job) && !q.cuffed) { const f = m.mem.note('trespass', { who: q.name, x: q.x, y: q.y, src: 'saw' }); f.area = area; if (f.n === 1) m.mem.feel(q.name, { suspect: 7 }); } }
  void o;
}
/** Finding a body with one person standing over it says something, right or wrong. */
export function overBody(m: Mind, dead: SeenPerson) { const by = m.here.filter((q) => !q.dead && !q.down && q.id !== dead.id && Math.hypot(q.x - dead.x, q.y - dead.y) < 2.5 && !/Medical|Paramedic/.test(jobOf(m, q.name)) && !cop(jobOf(m, q.name))); if (by.length === 1 && real(by[0].name)) { const n = by[0].name; m.mem.note('near', { who: n, what: dead.name, x: dead.x, y: dead.y, area: m.area, src: 'saw' }); m.mem.feel(n, { suspect: 14 }); } }

/** How strong the case against somebody is, from everything believed about them. */
const WEIGHT: Record<string, number> = { attack: 62, theft: 42, near: 24, accuse: 20, bloody: 12, trespass: 16 };
export function heat(m: Mind, who: string): { n: number; top?: Fact } {
  if (mate(m, who) || m.mem.has('undead', who, '', 5)) return { n: 0 }; let n = 0, top: Fact | undefined, best = 0; const since = m.cleared.get(who) ?? -1e9;
  for (const f of m.mem.facts.values()) { if (f.who !== who || f.t < since) continue; const w = f.k === 'contraband' ? (f.s === 'Syndicate' ? 72 : f.s === 'GrandTheft' ? 48 : 34) : f.k === 'wanted' ? (f.s === 'wanted' ? 80 : f.s === 'suspected' ? 26 : 0) : WEIGHT[f.k] ?? 0; const v = (w * m.mem.sure(f) * (f.src === 'saw' || f.src === 'felt' || f.src === 'read' ? 1 : 0.6)) / 100; n += v; if (v > best) { best = v; top = f; } }
  if (top) n += (m.mem.of_(who).suspect - 20) / 8; return { n, top };
}
const CRIME: Record<string, string> = { attack: 'assault', theft: 'theft', contraband: 'carrying contraband', near: 'being found with a body', trespass: 'trespassing', accuse: 'what people are saying', bloody: 'the blood on them', wanted: 'the warrant' };

// ---- what to do about it ----------------------------------------------------------------------
export function shift(m: Mind, add: Add) { home(m, add); if (m.f.cuffed) return captive(m, add);
  if (/^cell/.test(m.area) && !cop(m.body.job)) add({ id: 'dotime', name: 'Do the time', about: 'nobody', score: 16, why: 'locked up', cites: [m.mem.note('need', { what: 'locked up', src: 'felt' })], kind: 'rest', run: dotime, cool: 1 });
  if (m.halted && m.now - m.halted.t < 22) {
    const h = m.halted, cites = [m.mem.note('need', { what: 'stopped', src: 'felt' })];
    if (!h.run) add({ id: 'comply', name: `Do as ${h.by} says`, about: 'nobody', score: 104, why: 'told to stop', cites, kind: 'safety', urgent: true, run: (m) => (function* () { while (m.halted && m.now - m.halted.t < 22 && seeing(m, h.by)) yield 20; m.halted = null; return true; })(), cool: 1 });
    else if (seeing(m, h.by)) add({ id: 'bolt', name: 'Run', score: 109, why: 'they know', cites, kind: 'safety', urgent: true, run: (m) => (function* () { const far = ['cargoLobby', 'library', 'maintC', 'evac', 'hallN', 'hallS'].filter((a) => m.plan.tiles.has(a) && a !== m.area); for (let i = 0; i < 2; i++) yield* goTo(m, m.r.pick(far), true); return true; })(), cool: 5 });
  }
  if (sly(m)) plot(m, add); else if (cop(m.body.job)) law(m, add); if (!m.caretaker) { tattle(m); boss(m, add); } }

/** The shuttle: some go early, most go when it is there, a few leave it very late. */
function home(m: Mind, add: Add) {
  const f = m.mem.has('shuttle', '', '', 1); if (!f || f.s === 'recalled' || f.s === 'left') return; const wild = sly(m) && m.orders!.goals.some((g) => g.k === 'die' && !g.done), left = sly(m) && m.orders!.goals.some((g) => /kill|head|steal/.test(g.k) && !g.done && !moot(m, g));
  if (f.s === 'docked') { if (m.area === 'evacShuttle' || isPod(m, m.area)) add({ id: 'aboard', name: 'Wait for the shuttle to leave', score: 112, why: 'safely aboard', cites: [f], kind: 'safety', urgent: true, run: (m) => part(m, 'Take a seat', aboard(m)), cool: 0 }); else if (!wild && !(m.shutIn && m.now - m.shutIn > 15 && !m.can('evac')) /* the door first */) add({ id: 'evac', name: 'Get on the shuttle', score: left && m.now - f.t < 60 ? 70 : 111, why: 'it is leaving soon', cites: [f], kind: 'safety', urgent: !left || m.now - f.t > 60, run: (m) => part(m, 'Board', board(m)), cool: 2 }); return; }
  const wait = m.now - f.t, ready = (spent(m) || m.trait('bravery') < 32 ? 200 : 390) /* the timid are there first, and whoever has nothing left to do */ + m.trait('bravery') + m.trait('diligence') * 0.6 - m.stress; if (wait > ready && !wild && !left && !m.f.cuffed) add({ id: 'muster', name: 'Go and wait for the shuttle', score: 72, why: 'it is nearly here', cites: [f], kind: 'safety', run: (m) => (function* () { if (!(yield* goTo(m, 'evac'))) return false; yield* sit(m, /^evac$/); yield* pause(m, 40); return true; })(), cool: 2 });
}
const isPod = (m: Mind, a: string) => !!m.plan.map.pods?.some((p) => m.plan.map.areas[p.area - 1].id === a);
/** The nearest escape pod that did not look full, and how far it is. They leave when the shuttle does. */
function podNear(m: Mind): { a: string; d: number } | null {
  let best: { a: string; d: number } | null = null; for (const p of m.plan.map.pods ?? []) { const a = m.plan.map.areas[p.area - 1].id; if (!m.plan.tiles.has(a) || (m.fails.get('pod:' + a) ?? 0) > 1 || m.here.filter((q) => !q.dead && m.placeOf(q.x, q.y) === a).length > 4) continue; const [x, y] = m.plan.middle(a), d = dist(m, x, y); if (!best || d < best.d) best = { a, d }; } return best;
}
function* pod(m: Mind, a: string): Task { if (yield* goTo(m, a, true)) return true; m.fails.set('pod:' + a, (m.fails.get('pod:' + a) ?? 0) + 1); return false; }
/** By the halls if they can; masked and through the bad air only when there is no other way and time is short. */
function* board(m: Mind): Task {
  m.brave = false; const near = podNear(m), [sx, sy] = m.plan.middle('evacShuttle'); if (near && near.d + 25 < dist(m, sx, sy) && (yield* pod(m, near.a))) return true; if (yield* goTo(m, 'evacShuttle', true)) return true; { const p = podNear(m); if (p && (yield* pod(m, p.a))) return true; } if (sly(m) && (yield* slipOut(m)) && (yield* goTo(m, 'evacShuttle', true))) return true; const f = m.mem.has('shuttle', '', '', 1); if (!f || m.now - f.t < 20) { yield* pause(m, 3); return false; }
  // No way through that is safe, so go through what is not, with air on and something to force the doors.
  const bar = () => has(m, /^(Crowbar|JawsOfLife)/); if (!bar() && m.now - f.t < 50 && !m.fails.get('bar')) { m.fails.set('bar', 1); yield* fetch(m, /^Crowbar/, 'a crowbar'); } m.dress(); yield 20; m.f = m.body.feel(); const [ex, ey] = m.plan.middle('evacShuttle'), need = Math.hypot(ex - m.f.x, ey - m.f.y) / 2.5 + (bar() ? 38 : 54); /* late enough not to sit in it, early enough to get there */ if (m.now - f.t < (dressed(m) ? 45 : 180 - need)) { yield* pause(m, 3); return false; } m.brave = m.way.last = true; /* hold your breath and run */ try { return yield* goTo(m, 'evacShuttle', true); } finally { m.brave = m.way.last = false; }
}
/** Something with teeth is right behind them: a head puts their card to the console, and three of those send it off. */
const chased = (m: Mind) => ['beast', 'undead', 'attack'].some((k) => m.mem.of(k, 45).some((q) => /saw|felt/.test(q.src) && m.now - q.t < 25 && /^(evac|hall)/.test(q.area) && q.s !== 'dead'));
function* hurry(m: Mind): Task { m.rest('hurry', 45); const id = yield* reach(m, /^ComputerComms/); if (!id || m.area !== 'evacShuttle') return false; yield* free(m); m.body.act({ t: 'tap', id }); yield 10; const p = m.body.panel(); if (p?.kind === 'comms' && p.ok && p.signs?.[3] && !p.signs[2]) m.body.act({ t: 'set', id, do: 'sign' }); m.body.act({ t: 'close' }); return true; }
function* aboard(m: Mind): Task { if (/^(Captain|Head|Chief|Research(Director)|Quartermaster)/.test(m.body.job) && !sly(m) && m.can('hurry') && chased(m)) yield* hurry(m); if (m.f.alerts.some((a) => /breath|lowpress/.test(a)) && !m.f.alerts.includes('internals')) { m.dress(); yield 20; } if (!m.f.seat) yield* sit(m, isPod(m, m.area) ? /^pod/ : /^evacShuttle$/); yield* pause(m, 25); return true; }

/** Everyone with a conscience, or a dislike, tells security what they saw. */
function tattle(m: Mind) {
  if (sly(m) || !m.can('tattle') || m.saying) return; for (const k of ['contraband', 'theft', 'near']) for (const f of m.mem.of(k, 50)) {
    if (mate(m, f.who)) continue; if (f.told || (f.src !== 'saw' && f.src !== 'felt') || m.now - f.first < 3 || m.now - f.t > 90 || (f.k === 'contraband' && f.s === 'Restricted')) continue; f.told = 1; const o = m.mem.of_(f.who); if (o.like > 74 && m.trait('honesty') < 65) continue; if (o.fear > 60 && m.trait('bravery') < 45) continue;
    m.rest('tattle', 20); m.tell([`report.${k}`], { who: f.who, what: f.what, where: m.where(f.area), whom: f.what }, { ch: m.radio('Security', 'Common'), quick: true, facts: [k] }); return;
  }
}

/** Command send for the shuttle when the station is past saving, or the shift has gone on long enough. */
function boss(m: Mind, add: Add) {
  const top = /^(Captain|HeadOfPersonnel|HeadOfSecurity)$/.test(m.body.job); if (!top && !/^(Chief(Engineer|MedicalOfficer)|ResearchDirector|Quartermaster)$/.test(m.body.job) || m.mem.has('shuttle', '', '', 1)?.s === 'called' || m.mem.has('shuttle', '', '', 1)?.s === 'docked' || m.now < 900 && !m.mem.of('beast', 45).some((f) => /dragon|operative|cyborg|pirate|cultist|heretic/.test(f.who)) && !m.mem.has('event', '', 'bomb', 0) && !m.mem.has('event', '', 'loose', 0)) return;
  const dead = m.mem.of('dead', 20).length, holes = m.mem.of('breach', 30).length, up = m.mem.of('undead', 30).length, teeth = m.mem.of('beast', 40).filter((f) => f.s !== 'dead' && m.now - f.t < 300).length, bad = (m.now - (m.swarm?.t ?? -999) < 240 ? 9 : 0) + Math.min(15, teeth * 5) + up * 14 + dead * 9 + holes * 6 + m.mem.of('fire', 30).length * 5 + (m.mem.of('beast', 45).some((f) => /dragon|operative|cyborg|pirate|cultist|heretic/.test(f.who) && f.s !== 'dead') ? 24 : 0) + (m.mem.has('event', '', 'bomb', 0) && m.now - m.mem.has('event', '', 'bomb', 0)!.t < 400 ? 60 : 0) + (m.now - (m.mem.has('event', '', 'loose', 0)?.t ?? -999) < 200 ? 60 : 0), late = Math.max(0, m.now / 60 - (m.body.short ? 32 : 62)), order = m.mem.has('asked', '', 'shuttle'); const n = bad + late * 3 + (order ? 45 : 0) - m.trait('bravery') / 10; if (n < (top ? 30 : 42)) return; // the other heads leave it to those three until it is plain that nobody has
  add({ id: 'callshuttle', name: 'Call the shuttle', score: 60 + Math.min(40, n / 2), why: m.now - (m.mem.has('event', '', 'loose', 0)?.t ?? -999) < 200 ? 'the engine is loose' : up > 1 ? 'the dead are walking' : dead > 2 ? 'too many are dead' : holes > 2 ? 'the hull is coming apart' : order ? `${order.by} asked` : 'it has been a long shift', cites: [m.mem.of('dead', 20)[0] ?? order ?? m.mem.note('job', { what: m.body.job, src: 'read', by: 'the clock' })], run: (m) => part(m, 'Call the shuttle', (function* (): Task {
    const id = (yield* reach(m, /^ComputerComms/)) || (yield* reach(m, /^ComputerEmergencyShuttle/)); if (!id) return false; m.body.act({ t: 'tap', id }); yield 10; const s = m.body.panel(); if (s?.kind !== 'comms' || !s.ok || s.why) return false; yield* pause(m, 3); return m.body.act({ t: 'set', id, do: 'call', s: m.now - (m.mem.has('event', '', 'loose', 0)?.t ?? -999) < 200 ? 'the engine is loose' : up > 1 ? 'the dead are walking' : dead > 2 ? 'too many of us are dead' : holes > 2 ? 'the hull is coming apart' : 'end of shift' });
  })()), cool: 90 });
}

// ---- the law ----------------------------------------------------------------------------------
const bully = (m: Mind) => m.trait('temper') > 68 && m.trait('honesty') < 45;
function law(m: Mind, add: Add) {
  let worst = '', w: ReturnType<typeof heat> = { n: 0 }; const names = new Set([...m.mem.facts.values()].filter((f) => f.who && (WEIGHT[f.k] || f.k === 'contraband' || f.k === 'wanted')).map((f) => f.who));
  for (const n of names) { if (n === m.body.name || !real(n) || m.mem.has('dead', n) || m.now - (m.cleared.get(n) ?? -1e9) < 240 || cop(jobOf(m, n)) && !m.mem.has('attack', n)) continue; const mine = m.mem.of('claim', 40).some((c) => c.what === `case ${n}` && c.who !== m.body.name); const h = heat(m, n); if (mine && h.n < 90) h.n *= 0.5; if (h.n > w.n) { w = h; worst = n; } }
  if (!worst || w.n < (bully(m) ? 14 : 22) * (/red|blue/.test(level(m)) ? 0.75 : 1) || !w.top) return; const who = worst, top = w.top, n = w.n;
  if (menace(m)) return; // questions keep; something eating people does not
  add({ id: `case:${who}`, name: `Question ${who}`, about: 'nobody', score: Math.min(92, 54 + n / 2.6), why: CRIME[top.k] ?? 'something is off', cites: [top], run: (m) => part(m, 'Look into it', investigate(m, who, top, n)), cool: 60 });
}
function* investigate(m: Mind, who: string, top: Fact, n: number): Task {
  const first = who.split(' ')[0], rough = bully(m), why = CRIME[top.k] ?? 'a few questions'; m.mem.note('claim', { who: m.body.name, what: `case ${who}`, src: 'felt' }); if (n > 55 && m.dice(0.6)) m.tell(['law.going'], { who, why }, { ch: m.dept });
  let found = false; const last = m.mem.has('person', who, '', 5) ?? m.mem.has('attack', who, '', 5), places = [...new Set([...(last ? [last.area] : []), ...postOf(jobOf(m, who)), top.area, 'bar', 'hallS', 'hallN', 'dorms'])].filter((a) => a && m.plan.tiles.has(a) && m.way.enters(a)).slice(0, 5);
  if ((!last || m.now - last.t > 60) && (yield* monitor(m))) { const f = m.mem.has('person', who, '', 4); if (f && m.now - f.t < 10) found = yield* find(m, who, 2.2, n > 55); }
  if (!found && last && m.now - last.t < 30) found = yield* find(m, who, 2.2, n > 55); for (const a of places) { if (found) break; if (!(yield* goTo(m, a, n > 55))) continue; m.look(); if (!seeing(m, who)) { yield* pause(m, 2); m.look(); } if (seeing(m, who)) found = yield* find(m, who, 2.2, n > 55); }
  if (!found && m.can('law.where')) { m.rest('law.where', 90); const t0 = m.now; m.tell(['law.where'], { who }, { ch: m.radio('Common') }); while (m.now - t0 < 14 && !found) { yield 20; const f = m.mem.has('person', who, '', 5); if (f && f.t > t0 && m.way.enters(f.area)) found = yield* find(m, who, 2.2, n > 55); } }
  if (!found) { m.cleared.set(who, m.now - 150); return no(m, 'cannot find them'); } let p = seeing(m, who); if (!p) return no(m, 'lost them'); if (p.cuffed) { if (m.plan.dept(m.area) !== 'Security') return yield* lockUp(m, who, why, n); m.cleared.set(who, m.now); return true; }
  m.tell(rough ? ['law.halt.rough'] : ['law.halt'], { who: first, why }, { to: who, quick: true }); yield* pause(m, 2.5);
  const small = top.k === 'theft' && n < 100 && !m.tide.warned.has(who) ? covetIn(top.what) : undefined; if (small) { const r = yield* confiscate(m, who, small); if (r === 'took') return true; if (r === 'clean') { m.tell(['law.clean'], { who: first }, { to: who }); m.cleared.set(who, m.now); m.mem.feel(who, { suspect: -16 }); return true; } }
  let sure = n + (rough ? 14 : 0);
  if (sure < 66) { // ask first
    const was = m.mem.of_(who).suspect; m.asked = { who, t: m.now, area: top.area }; m.tell(['law.ask'], { who: first, where: m.where(top.area || m.area), why }, { to: who }); const t0 = m.now; while (m.now - t0 < 11) { m.look(); if (!seeing(m, who)) { sure += 14; m.mem.feel(who, { suspect: 12 }); break; } yield 20; }
    const said = m.mem.has('alibi', who, '', 20); sure += (m.mem.of_(who).suspect - was) * 0.8 + (!said ? 8 : said.s === 'false' ? 26 : -14);
    if (m.bought.has(who)) { m.cleared.set(who, m.now); m.tell(['law.bought'], { who: first }, { to: who }); return true; }
    if (sure < 36) { m.tell(['law.go'], { who: first }, { to: who }); m.cleared.set(who, m.now); m.mem.feel(who, { suspect: -12 }); return true; }
  }
  if (sure < 72) { // then look through their things
    m.tell(['law.search'], { who: first }, { to: who, quick: true }); yield* pause(m, 2); const got = yield* frisk(m, who); if (got === null) { sure += 24; m.mem.feel(who, { suspect: 14 }); } else if (got) { m.tell(['law.found'], { what: PROTOS[got].name, who: first }, { to: who }); sure += 60; m.mem.note('contraband', { who, what: PROTOS[got].name, area: m.area, src: 'saw', s: 'Syndicate' }); }
    else { m.tell(['law.clean'], { who: first }, { to: who }); m.cleared.set(who, m.now); m.mem.feel(who, { suspect: -16 }); if (!rough) return true; if (m.dice(0.6)) return true; sure = 80; }
  }
  return yield* arrest(m, who, why, sure);
}
/** Going through a bag by hand. The forbidden thing found, '' for nothing, null if they would not have it. */
function* frisk(m: Mind, who: string): Task<string | null> {
  const job = jobOf(m, who); for (let tries = 0; tries < 2; tries++) {
    if (!(yield* find(m, who, 1.2, true))) return null; yield* stowAll(m); const p = seeing(m, who); if (!p) return null; m.body.act({ t: 'verb', id: p.id, v: 'search' }); yield 8; const s = m.body.panel(); if (s?.kind !== 'strip') continue;
    for (const l of s.l as { slot: string; p?: string }[]) if (l.p && /Syndicate|GrandTheft/.test(banned(l.p, job))) return l.p;
    for (const slot of ['back', 'belt']) { const l = (s.l as { slot: string; p?: string }[]).find((q) => q.slot === slot); if (!l?.p || !PROTOS[l.p]?.storage) continue; m.body.act({ t: 'verb', id: p.id, v: 'search' }); m.body.act({ t: 'strip', id: p.id, slot }); yield* busy(m); m.f = m.body.feel(); const bag = m.f.hands.find((h) => h && h.p === l.p); if (!bag) return null; let bad = ''; const dig = (id: number, d: number) => { for (const i of m.body.open(id) ?? []) { if (/Syndicate|GrandTheft/.test(banned(i.p, job))) bad ||= i.p; if (d < 2 && PROTOS[i.p]?.storage) dig(i.id, d + 1); } }; dig(bag.id, 0); yield 30; if (bad) return bad;
      yield* hold(m, bag.id); yield* find(m, who, 1.2, true); m.body.act({ t: 'verb', id: p.id, v: 'search' }); m.body.act({ t: 'strip', id: p.id, slot }); yield* busy(m); }
    m.body.act({ t: 'close' }); return '';
  } return null;
}
function* arrest(m: Mind, who: string, why: string, n: number): Task {
  const first = who.split(' ')[0]; if (!has(m, /^(Handcuffs|Zipties)/) && !m.searched) m.rummage(); if (!has(m, /^(Handcuffs|Zipties)/)) { m.tell(['law.nocuffs'], { who }, { ch: m.dept }); return no(m, 'no cuffs'); }
  m.tell(['law.arrest'], { who: first, why }, { to: who, quick: true }); yield* pause(m, 1.5);
  for (let i = 0; i < 16; i++) {
    m.look(); let p = seeing(m, who); if (!p) { if (!(yield* find(m, who, 1.3, true))) return no(m, 'they got away'); p = seeing(m, who); if (!p) return false; } if (p.cuffed) break; if (p.dead) return true; const flees = near(m, p) > 2.4 || m.mem.has('attack', who, m.body.name, 60) || (i > 3 && !p.down);
    if (flees && !p.down) { const b = yield* hold(m, /^Stunbaton/); if (b && !b.on) { m.body.act({ t: 'use' }); yield 8; } if (!(yield* go(m, p.x, p.y, 1.1, true))) continue; m.look(); p = seeing(m, who); if (p && b) { for (let k = 0; k < 5; k++) { m.look(); p = seeing(m, who); if (!p || p.down || near(m, p) > 1.6) break; m.strike({ t: 'hit', id: p.id, x: p.x, y: p.y }); yield 18; } } continue; }
    if (!(yield* go(m, p.x, p.y, 1.0, true))) continue; const c = yield* hold(m, /^(Handcuffs|Zipties)/); if (!c) return no(m, 'cannot get the cuffs out'); m.body.act({ t: 'verb', id: p.id, v: 'cuff' }); yield* busy(m); yield 4;
  }
  m.look(); if (!seeing(m, who)?.cuffed) return no(m, 'never got them on'); return yield* lockUp(m, who, why, n);
}
/** Walks them to a cell, takes what they should not have, sets the clock and writes it up. */
function* lockUp(m: Mind, who: string, why: string, n: number): Task {
  const cells = ['cellA', 'cellB', 'cellC'].filter((c) => m.plan.tiles.has(c)), first = who.split(' ')[0], min = n > 110 ? 12 : n > 85 ? 8 : 5; let p = seeing(m, who); if (!p || !(yield* go(m, p.x, p.y, 1.1))) return no(m, 'cannot reach them'); yield* stowAll(m);
  const cell = cells.find((c) => !m.mem.of('claim', 20).some((f) => f.what === c)) ?? cells[0]; if (cell) m.mem.note('claim', { who: m.body.name, what: cell, src: 'felt' });
  if (m.f.pulling !== p.id) m.body.act({ t: 'verb', id: p.id, v: 'pull' }); yield 4; m.tell(['law.walk'], { who: first }, { to: who });
  const to = cell || m.plan.real('secHall'); for (let i = 0; i < 4 && m.area !== to; i++) { if (!(yield* goTo(m, to))) { if (i > 1) return no(m, 'no way to the cells'); } m.f = m.body.feel(); if (m.f.pulling !== p.id) { if (!(yield* find(m, who, 1.1, true))) return no(m, 'let go of them'); m.body.act({ t: 'verb', id: p.id, v: 'pull' }); yield 4; } }
  m.look(); p = seeing(m, who); if (!p) return no(m, 'lost on the way'); if (m.f.pulling) m.body.act({ t: 'verb', id: p.id, v: 'pull' }); yield 3;
  const job = jobOf(m, who); yield* free(m); m.body.act({ t: 'verb', id: p.id, v: 'search' }); yield 5; const s = m.body.panel(); if (s?.kind === 'strip') for (const l of s.l as { slot: string; p?: string; n?: string }[]) if (l.slot === 'back' || (l.p && banned(l.p, job)) || (/pocket/.test(l.slot) && l.n)) { m.body.act({ t: 'verb', id: p.id, v: 'search' }); m.body.act({ t: 'strip', id: p.id, slot: l.slot }); yield* busy(m); m.f = m.body.feel(); if (m.f.hands.every(Boolean)) break; }
  m.body.act({ t: 'verb', id: p.id, v: 'uncuff' }); yield* busy(m); m.tell(['law.time'], { who: first, min: String(min), why }, { to: who });
  // Out, shut the door, set the clock.
  const d = m.plan.find(/./) && nearestDoor(m, to); yield* goTo(m, m.plan.real('secHall'), true); if (d) { yield* go(m, (d % m.plan.w) + 0.5, Math.floor(d / m.plan.w) + 0.5, 1.4); m.look(); const id = m.body.door((d % m.plan.w) + 0.5, Math.floor(d / m.plan.w) + 0.5); if (id) { m.body.act({ t: 'verb', id, v: 'cell' }); yield 6; m.body.act({ t: 'set', id, do: 'start', v: min, s: who }); yield 4; } }
  m.cleared.set(who, m.now); m.mem.feel(who, { suspect: -30 }); const c = yield* reach(m, /^ComputerCriminalRecords/); if (c) { m.body.act({ t: 'tap', id: c }); yield 14; m.body.act({ t: 'set', id: c, do: 'detained', s: `${who}\n${why}` }); m.body.act({ t: 'close' }); }
  m.tell(['law.done'], { who, min: String(min), why }, { ch: m.dept }); m.f = m.body.feel(); const box = yield* reach(m, /^Locker(Evidence|Security)/); void box; yield* stowAll(m); for (const h of m.body.feel().hands) if (h) m.body.act({ t: 'drop' }); m.count('arrests'); return true;
}
export function nearestDoor(m: Mind, area: string) { const W = m.plan.w; for (const t of m.plan.tiles.get(area) ?? []) for (const k of [t + W, t - W, t + 1, t - 1]) if (m.plan.base[k] === 3 && !m.plan.shutters.has(k)) return k; return 0; }

/** Behind a locked cell door, with time to fill. */
function* dotime(m: Mind): Task {
  const here = [...(m.plan.tiles.get(m.area) ?? [])]; if (!here.length) return false; if (m.quiet(20) && m.dice(0.4)) m.tell(['cell.time'], {});
  for (let i = 0; i < 3; i++) { const k = m.r.pick(here); yield* go(m, (k % m.plan.w) + 0.5, Math.floor(k / m.plan.w) + 0.5, 0.6); m.look(); yield* pause(m, m.r.range(4, 16)); } return true;
}
/** In cuffs: work at them when nobody is looking, otherwise sulk. */
function captive(m: Mind, add: Add) {
  const watched = m.here.some((p) => cop(jobOf(m, p.name)) && !p.down && near(m, p) < 6), f = m.mem.note('need', { what: 'cuffed', src: 'felt' }), guilty = sly(m), ride = guilty && m.area === 'evacShuttle'; // nothing left to lose by being seen at it
  if (m.f.gifts.some((g) => g.id === 'scram' && g.ready) && !(m.area === 'evacShuttle' && m.mem.has('shuttle', '', '', 0)?.s === 'left') /* it would put them back on the station */) add({ id: 'scram', name: 'Be somewhere else', score: 130, why: 'it is that or a cell', cites: [f], kind: 'safety', urgent: true, run: (m) => part(m, 'Be elsewhere', (function* (): Task { m.body.act({ t: 'power', s: 'scram' }); yield 10; return true; })()), cool: 30 });
  if (m.f.free && (guilty || !watched) && m.f.hp < 4) add({ id: 'slip', name: 'Get out of these cuffs', score: watched ? 90 : 120, why: 'cuffed', cites: [f], kind: 'safety', urgent: true, run: (m) => (function* () { m.body.act({ t: 'free' }); yield 4; const far = m.r.pick(['maintC', 'hallS', 'bar', 'hallN'].filter((a) => m.plan.tiles.has(a))); return yield* goTo(m, far, true); })(), cool: 4 });
  else if ((!watched || ride) && (guilty || m.trait('loyalty') < 45)) add({ id: 'slip', name: 'Work the cuffs loose', score: 100, why: 'cuffed', cites: [f], kind: 'safety', urgent: true, run: (m) => (function* () { m.body.act({ t: 'resist' }); return yield* busy(m); })(), cool: 6 });
  else add({ id: 'sulk', name: 'Wait it out', score: 80, why: 'cuffed', cites: [f], kind: 'rest', urgent: true, run: (m) => (function* () { if (m.quiet(25)) m.tell([guilty ? 'law.deny' : 'law.innocent'], {}); yield* pause(m, 8); return true; })(), cool: 1 });
}

// ---- secret orders -------------------------------------------------------------------------------
const WEAPON = /^(Armblade|EnergyKatana|Mjollnir|SingularityHammer|EnergyDagger|EnergySword|WeaponPistol(Viper|Cobra)|KitchenKnife|CombatKnife|ClothingHandsKnuckleDustersS|EldritchBlade|RitualDagger|Crowbar|FireAxe|BaseBallBat)/, KEYS = /^(AccessBreaker|SyndicateJawsOfLife)/;
function plot(m: Mind, add: Add) {
  const o = m.orders!; if (m.now < m.plotAt || !o.goals.length) return; const cite = m.mem.note('orders', { what: 'orders', src: 'read', by: 'the uplink', sure: 100 }), todo = o.goals.filter((g) => !g.done); if (m.now - m.checked > 6) { m.checked = m.now; m.orders = m.body.orders(); }
  if (m.f.alerts.length > 3 || m.f.hp >= 3) return; const late = !!m.mem.has('shuttle', '', '', 1) && m.mem.has('shuttle', '', '', 1)!.s !== 'recalled', nerve = m.trait('bravery') * 0.1 + (late ? 22 : 0) + Math.min(18, (m.now - m.plotAt) / 90);
  const wish = list(m); if (wish.length && !m.f.cuffed) add({ id: 'plot:shop', name: 'See to a private matter', about: 'nobody', score: 60 + nerve, why: 'orders', cites: [cite], kind: 'plot', run: (m) => part(m, 'Collect a delivery', shopping(m)), cool: 20 });
  if (o.k) errands(m, add, nerve, late); hijacking(m, add, nerve, late, cite);
  for (const g of todo) {
    if (g.k === 'steal' && m.stash?.item === g.item) { if (late && (m.fails.get('dig') ?? 0) < 4) add({ id: 'plot:dig', name: 'See to a private matter', about: 'nobody', score: 84 + nerve, why: 'orders', cites: [cite], kind: 'plot', urgent: true, run: (m) => part(m, 'Fetch something', unearth(m)), cool: 6 }); continue; }
    if (g.k === 'steal' && !m.has(g.item)) add({ id: `plot:steal:${g.item}`, name: 'See to a private matter', about: 'nobody', score: 58 + nerve - Math.min(4, m.fails.get(g.item) ?? 0) * 5, why: 'orders', cites: [cite], kind: 'plot', run: (m) => part(m, 'Fetch something', (m.fails.get(g.item) ?? 0) >= 3 && keeperOf(m, g.item) ? mug(m, keeperOf(m, g.item)!, g.item, late) : steal(m, g.item)), cool: 40 });
    if ((g.k === 'kill' || g.k === 'head') && g.who && !(late && moot(m, g))) add({ id: `plot:kill:${g.who}`, name: 'See to a private matter', about: 'nobody', score: 57 + nerve - Math.min(3, m.fails.get(g.who) ?? 0) * 5, why: 'orders', cites: [cite, m.mem.has('person', g.who)], kind: 'plot', run: (m) => part(m, 'Find somebody', murder(m, g.who, late)), cool: 30 });
    if (g.k === 'die' && (todo.length === 1 ? late || m.now - m.plotAt > 1500 : /docked|left/.test(m.mem.has('shuttle', '', '', 1)?.s ?? ''))) add({ id: 'plot:die', name: 'Go out in style', about: 'nobody', score: 96, why: 'orders', cites: [cite], kind: 'plot', run: (m) => part(m, 'Go out in style', rampage(m)), cool: 5 });
  }
  if (m.bloodyAt && m.now - m.bloodyAt < 400) add({ id: 'plot:clean', name: 'Clean up', about: 'nobody', score: 84, why: 'made a mess', cites: [cite], kind: 'plot', run: (m) => part(m, 'Clean up', tidy(m)), cool: 60 });
}
/** What is worth buying for these orders and this temperament. Nobody buys the same way twice. */
function list(m: Mind): string[] {
  const own = choices(m); if (own) return own;
  const o = m.orders!, out: string[] = [], want = (re: RegExp, n = 1) => { if (out.length < 6 && [...m.got].filter((p) => re.test(p)).length < n) { const s = o.shop.find((i) => re.test(i.item) && i.left !== 0 && i.cost <= left && !out.includes(i.id)); if (s) { out.push(s.id); left -= s.cost; } } }; let left = o.tc; const kill = o.goals.some((g) => /kill|head|die/.test(g.k)), take = o.goals.some((g) => g.k === 'steal'), bold = m.trait('bravery') > 58; if (o.goals.some((g) => g.k === 'hijack' && !g.done)) { want(/^HijackBeacon$/); if (!m.way.enters('cargo')) want(/^AccessBreaker$/); if (!kill) want(bold ? /^EnergySword$/ : /^EnergyDaggerBox$/); } if (m.trait('sociability') > 72 && m.body.id % 4 === 0) want(/^SyndicatePersonalAI$/); if (/^(Chef|Mime)$/.test(m.body.job) && kill && m.body.id % 2) want(/^CombatBakeryKit$/); if (take && m.body.id % 7 === 2) want(/^UplinkImplanter$/);
  if (kill && m.body.id % 5 === 3) want(/^BoxHoloparasite$/); if (kill) { want(bold && m.body.id % 2 ? /^EnergySword$/ : m.trait('bravery') > 40 ? /^WeaponPistolViper$/ : /^EnergyDaggerBox$/); if (left > 14) want(/^EnergyDaggerBox$/); want(/^AccessBreaker$/); /* half the station is behind somebody else's door */ } if (take) want(/^AccessBreaker$/);
  if (o.goals.some((g) => g.k === 'die')) want(/^SyndieMiniBomb$/); /* before the pockets fill up: it is how these orders end */ if (take || kill) want(/^FreedomImplanter$/); if (take && !kill && o.goals.some((g) => g.k === 'steal' && !g.done && m.stash?.item !== g.item)) return out; /* keep some back: a breaker can be taken off them */ if (kill && m.body.id % 5 === 2) want(m.trait('sociability') > 60 ? /^ReinforcementRadioSyndicate$/ : /^ReinforcementRadioSyndicateAncestor$/); want(/^SoapSyndie$/); if (kill) want(/^MagazinePistolHighCapacity$/, 1); if (m.trait('paranoia') > 55) want(/^Stimpack$/); if (m.trait('paranoia') > 45 || m.body.id % 3 === 0) want(/^ScramImplanter$/); if (kill && bold && m.body.id % 5 === 1) want(/^ThrowingKnivesKit$/); return out;
}
/** Somewhere nobody is looking. */
export function* alone(m: Mind): Task { for (let i = 0; i < 5; i++) { m.look(); if (!m.here.some((p) => !p.dead && !p.out)) return true; const a = m.r.pick([...m.plan.tiles.keys()].filter((q) => (m.plan.maint(q) || /dorms|chapel|library|lockers/.test(q)) && m.way.enters(q))); if (a) yield* goTo(m, a); yield* pause(m, 1); } return false; }
function* shopping(m: Mind): Task {
  if (!(yield* alone(m))) return false; yield* makeRoom(m); for (const id of list(m)) { if (eyes(m, '').length && !(yield* alone(m))) break; const i = m.orders!.shop.find((q) => q.id === id)!; yield* free(m); if (!m.body.act({ t: 'buy', id })) continue; m.got.push(i.item); m.got.push(id); yield 7; m.f = m.body.feel(); const it = active(m) ?? m.f.hands.find(Boolean); if (!it) continue;
    if (it.p === 'BoxHoloparasite') { const inj = m.body.open(it.id)?.find((q) => /Injector$/.test(q.p)); yield* hold(m, it.id); m.body.act({ t: 'drop' }); yield 4; if (inj) { m.body.act({ t: 'move', id: inj.id, to: { k: 'hand', i: m.f.active } }); yield 6; m.body.act({ t: 'use' }); yield 4; yield* busy(m); } continue; }
    if (/^ReinforcementRadio/.test(it.p)) { yield* hold(m, it.id); m.body.act({ t: 'use' }); yield 4; const p = m.body.panel(), b = (p?.btns as unknown[][] | undefined) ?? []; if (b.length) m.body.act({ t: 'set', id: it.id, do: 'ask', v: 0, s: String(m.r.pick(b)[2]) }); yield 6; continue; }
    if (it.p === 'SyndicatePersonalAI') { yield* hold(m, it.id); m.body.act({ t: 'use' }); yield 6; m.f = m.body.feel(); }
    if (PROTOS[it.p]?.unwrap || PROTOS[it.p]?.implant) { yield* hold(m, it.id); m.body.act({ t: 'use' }); yield 4; yield* busy(m); m.f = m.body.feel(); if (/Implanter$/.test(active(m)?.p ?? '')) { m.body.act({ t: 'drop' }); yield 3; m.f = m.body.feel(); } } if (active(m) && !(yield* stow(m, false)) && active(m)) { yield* makeRoom(m); if (!(yield* hold(m, it.id)) || !(yield* stow(m, false))) yield 1; } yield 6; }
  m.orders = m.body.orders(); m.searched = false; return true;
}
const eyes = (m: Mind, but: string) => /^(raider|pirate)$/.test(m.orders?.side?.k ?? '') ? [] : m.here.filter((p) => p.name !== but && !mate(m, p.name) && !p.dead && !p.out);
/** Goes in where they should not be able to. The door remembers nothing useful; a witness might. */
function* sneak(m: Mind, area: string, x: number, y: number): Task { m.way.burgle = has(m, KEYS); try { for (let i = 0; i < 4; i++) { if (yield* go(m, x, y, 1.3)) return true; if (!m.way.burgle) return false; yield* pause(m, 3); } } finally { m.way.burgle = false; } void area; return false; }
function* steal(m: Mind, item: string): Task { const ok = yield* theft(m, item); if (ok && !m.mem.has('shuttle', '', '', 1)) { yield* slipOut(m); yield* bury(m, item); return ok; } if (!m.mem.has('shuttle', '', '', 1) || !/^(hall|evac)/.test(m.area)) yield* slipOut(m); return ok; }
/** It is not where it is kept, so somebody has it on them, and that is most likely whoever it belongs to. */
const OWNS: [RegExp, string][] = [[/EnergyMagnum/, 'HeadOfSecurity'], [/^(CaptainIDCard|WeaponAntiqueLaser)/, 'Captain'], [/Qm|QM/, 'Quartermaster'], [/^(Hypospray|HandheldCrewMonitor)/, 'ChiefMedicalOfficer'], [/HandTeleporter/, 'ResearchDirector']];
const keeperOf = (m: Mind, item: string) => { const j = OWNS.find(([re]) => re.test(item))?.[1]; return j ? m.crew.find((c) => c.j.replace(/ /g, '') === j && c.n !== m.body.name)?.n : undefined; };
function* mug(m: Mind, who: string, item: string, late: boolean): Task {
  const re = new RegExp(/[\^$|(]/.test(item) ? item : `^${item}$`); m.fails.set(item, m.r.int(3)); if (!m.mem.has('dead', who) && !(yield* murder(m, who, late, true))) return false; if (!(yield* find(m, who, 1.2, true))) return false; yield* stowAll(m); m.look(); const p = seeing(m, who); if (!p) return false;
  const got = function* (): Task { m.f = m.body.feel(); if (!re.test(active(m)?.p ?? '')) return false; yield* stow(m, false); m.orders = m.body.orders(); m.count('thefts'); return true; };
  m.body.act({ t: 'verb', id: p.id, v: 'search' }); yield 8; const s = m.body.panel(); if (s?.kind !== 'strip') return false; const l = s.l as { slot: string; p?: string }[], on = l.find((q) => q.p && re.test(q.p)); if (on) { yield* free(m); m.body.act({ t: 'strip', id: p.id, slot: on.slot }); yield* busy(m); return yield* got(); }
  for (const slot of ['back', 'belt']) { const b = l.find((q) => q.slot === slot); if (!b?.p || !PROTOS[b.p]?.storage) continue; yield* free(m); m.body.act({ t: 'verb', id: p.id, v: 'search' }); m.body.act({ t: 'strip', id: p.id, slot }); yield* busy(m); m.f = m.body.feel(); const bag = m.f.hands.find((h) => h && h.p === b.p); if (!bag) continue; const i = m.body.open(bag.id)?.find((q) => re.test(q.p)); yield* hold(m, bag.id); m.body.act({ t: 'drop' }); yield 4; if (!i) continue; yield* free(m); m.body.act({ t: 'move', id: i.id, to: { k: 'hand', i: m.f.active } }); yield 6; return yield* got(); }
  return no(m, 'they have not got it');
}
/** Carrying it about for half an hour is how people get caught: into a cupboard in the passages until the shuttle is on its way. */
function* bury(m: Mind, item: string): Task {
  const re = new RegExp(/[\^$|(]/.test(item) ? item : `^${item}$`), spots = m.plan.find(/^ClosetMaintenance/).filter((f) => m.way.enters(f.area)).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y)).slice(0, 5); if (!spots.length) return false;
  for (let n = 0; n < 2; n++) { const f = spots.splice(m.r.int(spots.length), 1)[0]; if (!f || !(yield* go(m, f.x, f.y, 1.2)) || (eyes(m, '').length && !(yield* pause(m, 6)))) continue; m.look(); if (eyes(m, '').length) continue; const box = m.mem.all(new RegExp(`^${f.p}$`)).find((t) => Math.hypot(t.x - f.x, t.y - f.y) < 0.9); if (!box) continue;
    if (!(box.s & 1)) { m.body.act({ t: 'verb', id: box.id, v: 'locker' }); yield 8; } if (!(yield* hold(m, re))) return false; m.body.act({ t: 'tap', id: box.id }); yield 8; m.body.act({ t: 'verb', id: box.id, v: 'locker' }); yield 8; m.rummage(); if (m.has(item)) return false; m.stash = { item, x: box.x, y: box.y, area: f.area }; return true; } return false;
}
function* unearth(m: Mind): Task {
  const s = m.stash!, re = new RegExp(/[\^$|(]/.test(s.item) ? s.item : `^${s.item}$`); if (!(yield* go(m, s.x, s.y, 1.2, true))) { m.fails.set('dig', (m.fails.get('dig') ?? 0) + 1); return false; } m.look(); const box = m.mem.all(/^Closet/).find((t) => Math.hypot(t.x - s.x, t.y - s.y) < 1.2);
  if (box && !(box.s & 1)) { m.body.act({ t: 'verb', id: box.id, v: 'locker' }); yield 8; m.look(); } m.stash = null; const hit = lying(m, re)[0]; if (!hit || !(yield* pick(m, hit))) return no(m, 'somebody has had it'); yield* stow(m, false); m.orders = m.body.orders(); return true;
}
/** The door may have shut behind them: whoever broke in can break out. */
function* slipOut(m: Mind): Task { m.rummage(); m.way.burgle = has(m, KEYS); try { return (yield* goTo(m, 'hallN')) || (yield* goTo(m, 'hallS')); } finally { m.way.burgle = false; } }
export function* theft(m: Mind, item: string): Task {
  const re = new RegExp(/[\^$|(]/.test(item) ? item : `^${item}$`), done = function* (): Task { yield* stow(m, false); m.orders = m.body.orders(); m.tellLater('alibi'); m.count('thefts'); return true; }, fail = (why: string) => { no(m, why); m.fails.set(item, (m.fails.get(item) ?? 0) + 1); return false; };
  const loose = lying(m, re)[0]; if (loose) { if (yield* pick(m, loose)) return yield* done(); }
  for (const f of m.plan.sources(re).filter((f) => !m.missed.has(-f.k))) {
    // Scout first: wait nearby for the room to empty, and give up for now if it does not.
    const [dx, dy] = [f.x, f.y]; if (!m.way.enters(f.area) && !has(m, KEYS)) { m.rummage(); if (!has(m, KEYS)) { if (m.got.includes('AccessBreaker')) m.got = m.got.filter((q) => !/AccessBreaker/.test(q)); no(m, 'no way in'); continue; } }
    if (!(yield* sneak(m, f.area, dx, dy))) { fail('could not reach it'); continue; } let wait = 0; for (; wait < 14; wait++) { m.look(); if (!eyes(m, '').length) break; yield 40; } if (wait >= 14 && m.trait('bravery') < 70) return fail('somebody was always there');
    m.look(); const box = m.mem.all(new RegExp(`^${f.p}$`)).find((t) => Math.hypot(t.x - f.x, t.y - f.y) < 0.6); if (!box) { no(m, 'it is not where it was'); continue; }
    if (!(box.s & 1)) { m.body.act({ t: 'verb', id: box.id, v: 'locker' }); yield 8; m.look(); let b = m.mem.things.get(box.id); if (b && !(b.s & 1)) { const k = yield* hold(m, /^AccessBreaker/); if (!k) { fail('no way into the locker'); continue; } m.body.act({ t: 'tap', id: box.id }); yield 8; yield* stow(m, false); m.body.act({ t: 'verb', id: box.id, v: 'locker' }); yield 8; m.look(); b = m.mem.things.get(box.id); } }
    let hit = lying(m, re)[0]; if (!hit) for (const bag of lying(m, /./, (t) => Math.hypot(t.x - f.x, t.y - f.y) < 0.8 && !!PROTOS[t.p]?.storage)) { yield* free(m); const i = m.body.open(bag.id)?.find((q) => re.test(q.p)); if (i) { m.body.act({ t: 'move', id: i.id, to: { k: 'hand', i: m.f.active } }); yield 4; m.f = m.body.feel(); if (re.test(active(m)?.p ?? '')) { m.body.act({ t: 'verb', id: box.id, v: 'locker' }); return yield* done(); } } }
    if (hit && (yield* pick(m, hit))) { m.body.act({ t: 'verb', id: box.id, v: 'locker' }); yield 4; return yield* done(); } m.missed.set(-f.k, m.now + 600);
  }
  return fail('it was not there');
}
/** Finds them, and keeps them company until there is nobody else about. True once there is not. */
export function* stalk(m: Mind, who: string, late: boolean): Task { const was = m.way.burgle; if (m.orders && !m.body.kind) m.way.burgle ||= has(m, KEYS); try { return yield* trail(m, who, late); } finally { m.way.burgle = was; } }
function* trail(m: Mind, who: string, late: boolean): Task {
  const fail = (why = '') => { no(m, why); return false; }, desperate = late || (m.fails.get(who) ?? 0) > 5;
  const fresh = () => { const f = m.mem.has('person', who, '', 4); return !!f && m.now - f.t < 60; }; if (!fresh() && (has(m, /^HandheldCrewMonitor/) || (m.fails.get(who) ?? 0) > 0)) yield* monitor(m);
  if (!fresh()) { const last = m.mem.has('person', who, '', 1)?.area, work = postOf(jobOf(m, who)), n = m.fails.get(who) ?? 0;
    // Where they work, the rooms outside it, and where everybody eats. A different place to wait each time.
    const posts = [...new Set([...(late ? ['evac', 'evacShuttle'] : []), ...(last ? [last] : []), ...work, ...work.flatMap((a) => (m.plan.tiles.has(a) ? m.plan.next(a) : [])).filter((a) => !m.plan.maint(a)), 'bar', 'hallS', 'hallN', 'medLobby', 'dorms', 'arrivals'])].filter((a) => m.plan.tiles.has(a) && (m.way.enters(a) || (n > 0 && m.way.burgle && work.includes(a)))), watch = posts[n % Math.max(1, posts.length)]; let ok = false;
    for (const a of posts.slice(0, 9)) { if (!(yield* goTo(m, a))) continue; for (let i = 0; i < (a === watch ? 18 : work.includes(a) ? 7 : 2) && !ok; i++) { m.look(); ok = !!seeing(m, who); if (!ok) yield* pause(m, 2); } if (ok) break; } if (!ok) return fail('cannot find them'); }
  // Keep them company until there is nobody else about.
  const end = m.now + (desperate ? 25 : 130), brave = m.trait('bravery'); let clear = 0, gone = 0; while (m.now < end) {
    m.look(); const p = seeing(m, who); if (!p) { if (yield* find(m, who, 3.5)) { gone = 0; continue; } if (++gone > 3) return fail('lost them'); const near = m.plan.next(m.area).filter((a) => m.way.enters(a) && !m.plan.maint(a)); if (near.length) yield* goTo(m, m.r.pick(near)); continue; } if (p.dead) { m.orders = m.body.orders(); return true; } const seen = eyes(m, who); if (seen.some((q) => !mate(m, q.name) && cop(jobOf(m, q.name))) && !desperate) clear = -4; else if (seen.length <= (desperate ? 4 : brave > 75 ? 1 : 0)) clear++; else clear = 0;
    if (clear > 1 && near(m, p) < 4.5) break; if (near(m, p) > 3.5) yield* go(m, p.x, p.y, 2.6); yield 20; }
  if (clear < 2 && !desperate) return fail('never alone');
  return true;
}
export function* murder(m: Mind, who: string, late: boolean, keep = false): Task {
  const fail = (why = '') => { no(m, why); m.fails.set(who, (m.fails.get(who) ?? 0) + 1); return false; }, desperate = late || (m.fails.get(who) ?? 0) > 5; if (!has(m, WEAPON) && !m.searched) m.rummage();
  if (!has(m, WEAPON) && !gift(m, 'armblade')) { const l = lying(m, /^(KitchenKnife|Crowbar|FireAxe)/)[0]; if (!l || !(yield* pick(m, l))) { if (!has(m, /^Crowbar/) && !desperate) return fail('nothing to do it with'); } else yield* stow(m, false); }
  if (!(yield* stalk(m, who, late))) { m.fails.set(who, (m.fails.get(who) ?? 0) + 1); return false; } m.look(); if (seeing(m, who)?.dead) { m.orders = m.body.orders(); return true; }
  if (gift(m, 'armblade') && !gift(m, 'armblade')!.on) { cast(m, 'armblade'); yield 6; } const w = yield* hold(m, WEAPON); if (!w) yield* free(m); if (w && !w.on && PROTOS[w.p]?.lit) { m.body.act({ t: 'use' }); yield 5; } const gun = !!w && !!PROTOS[w.p]?.gun; if (gun) m.body.act({ t: 'combat', on: true }); let lost = 0, struck = 0;
  for (let i = 0; i < 60; i++) {
    m.look(); const p = seeing(m, who); if (!p) { if (++lost > 5) break; if (!(yield* find(m, who, 1.2, true))) yield 10; continue; } if (p.dead) break; if (m.f.hp >= 3 && !desperate) break; const d = near(m, p); if (d < 5 && i % 8 === 0 && !gift(m, 'guardian')?.on && !m.here.some((q) => /^Holo/.test(q.name))) cast(m, 'guardian'); if (d < 1.5 && !p.down) cast(m, 'grasp', p.x, p.y); if (gun && struck > 13 && !p.down) { yield* stow(m, false); } if (d > (gun ? 4 : 1.35)) { yield* go(m, p.x, p.y, gun ? 3 : 1.1, true); continue; }
    m.strike({ t: 'hit', id: p.id, x: p.x + m.r.range(-0.15, 0.15), y: p.y + m.r.range(-0.15, 0.15) }); struck++; yield 10 + m.r.int(6); }
  m.body.act({ t: 'combat', on: false }); m.f = m.body.feel(); const h = active(m); if (h?.on && PROTOS[h.p]?.lit) { m.body.act({ t: 'use' }); yield 3; } if (gift(m, 'armblade')?.on) { m.body.act({ t: 'power', s: 'armblade' }); yield 3; } else yield* stow(m, false); m.bloodyAt = m.now; m.look(); if (keep) { const p = seeing(m, who); return !!p && (p.dead || p.out) || fail(); } { const p = seeing(m, who); if (p?.dead) yield* feast(m, p); } m.orders = m.body.orders(); const ok = !!m.orders?.goals.find((g) => g.who === who)?.done;
  if (ok) m.count('murders'); if (ok && !late) yield* hide(m, who); m.tellLater('alibi'); const away = m.r.pick(['bar', 'library', 'dorms', 'hallS', 'cargoLobby'].filter((a) => a !== m.area && m.plan.tiles.has(a))); if (away) yield* goTo(m, away, true); return ok || fail();
}
/** What is found gets mended: a body goes somewhere nobody walks, unless somebody is watching. */
function* hide(m: Mind, who: string): Task {
  m.look(); const p = seeing(m, who); if (!p?.dead || eyes(m, who).length || m.plan.maint(m.area) || m.f.hp >= 2) return false; const [x, y] = [m.f.x, m.f.y], far = (a: string) => { const [q, r] = m.plan.middle(a); return Math.hypot(q - x, r - y); };
  const spots = [...m.plan.tiles.keys()].filter((a) => m.plan.maint(a) && m.way.enters(a) && !/^(rock|solar|yard|pod)/.test(a) && far(a) < 32).sort((a, b) => far(a) - far(b)); if (!spots.length) return false;
  yield* free(m); if (dist(m, p.x, p.y) > 1.4 && !(yield* go(m, p.x, p.y, 1.1, true))) return false; if (!m.body.act({ t: 'verb', id: p.id, v: 'pull' })) return false; yield 4;
  for (const a of spots.slice(0, 2)) if (yield* goTo(m, a)) break; m.f = m.body.feel(); if (m.f.pulling) m.body.act({ t: 'verb', id: m.f.pulling, v: 'pull' }); yield 4; return true;
}
function* tidy(m: Mind): Task { m.bloodyAt = 0; const s = yield* hold(m, /^Soap/); if (s) { m.body.act({ t: 'tap', id: m.body.id }); yield* busy(m); yield* stow(m, false); } yield* goTo(m, m.r.pick(postOf(m.body.job))); return true; }
function* rampage(m: Mind): Task { const b = yield* hold(m, /^SyndieMiniBomb/); if (b) { const crowd = m.mem.of('person', 30)[0]; if (crowd) yield* go(m, crowd.x, crowd.y, 5, true); m.tell(['die'], {}, { quick: true }); m.body.act({ t: 'use' }); for (let i = 0; i < 14; i++) { yield 10; m.f = m.body.feel(); if (!m.f.hands.some((h) => h?.id === b.id)) break; } return true; } const all = m.here.filter((p) => !p.dead && !p.down), t = all.find((p) => cop(jobOf(m, p.name))) ?? all[0]; if (!t) { yield* goTo(m, m.r.pick((m.mem.has('shuttle', '', '', 1)?.s === 'docked' ? ['evac', 'evacShuttle'] : ['secHall', 'secOffice', 'evac', 'hallN']).filter((a) => a !== m.area && m.plan.tiles.has(a))), true); return true; } return yield* murder(m, t.name, true); }

// ---- the last word ------------------------------------------------------------------------------------
const DEEDS: [string, RegExp, number][] = [['treat', /^Treat/, 3], ['fix', /^(Repair|Mend|Restore|Check the power|Find the hole)/, 3], ['mop', /^(Mop|Walk the halls|Collect rubbish)/, 2], ['cook', /^(Cook|Take food)/, 3], ['pour', /^(Pour|Collect glasses)/, 2], ['grow', /^(Water|Plant|Harvest)/, 2], ['patrol', /^(Patrol|Question|Keep an eye)/, 2], ['haul', /^(Pick up|Put things)/, 1], ['post', /^Work at/, 0.4], ['rest', /^(Take a|Sit|Spend|Look|Talk)/, 0.3]];
/** What somebody mostly did all shift; work that mattered counts for more than standing about. */
function busiest(tally: Map<string, number>): [string, number] | null { let best: [string, number] | null = null, top = 0; for (const [k, re, worth] of DEEDS) { let n = 0; for (const [g, c] of tally) if (re.test(g)) n += c; if (n > 1 && n * worth > top) { top = n * worth; best = [k, n]; } } return best; }
/** What they would say about this shift, afterwards. */
export function account(m: Mind): string {
  const o = m.orders, dead = m.f?.state === 2, foe = m.mem.of('attack', 1).find((f) => f.what === m.body.name && f.who), body = m.mem.of('dead', 1).find((f) => f.src === 'saw'), did = busiest(m.tally); const L = m.voice, s = (act: string, v: Record<string, string> = {}) => L.line([act], v);
  if (o?.goals.length) { const n = o.goals.filter((g) => g.done).length; return s(n === o.goals.length ? 'end.sly.won' : n ? 'end.sly.half' : 'end.sly.lost') || 'I have nothing to say.'; }
  if (dead) return (foe ? s('end.killed', { who: foe.who }) : '') || s('end.dead') || 'I died. It was not in the brochure.'; const jail = m.tally.get('arrests'); if (jail) return s('end.arrests', { n: jail === 1 ? 'one person' : `${jail} people` }) || 'I kept the peace.';
  if (foe) return s('end.attacked', { who: foe.who, where: m.where(foe.area) }) || 'Somebody hit me.'; if (body && m.dice(0.35)) return s('end.body', { who: body.who, where: m.where(body.area) }) || 'I found a body.';
  const own = m.nature.character.say.end; if (own && !m.body.kind && !m.caretaker && m.dice(0.45)) return m.r.pick(own);
  if (did && m.dice(0.85)) return s(`end.did.${did[0]}`, { n: String(did[1]) }) || 'I did my job.'; return s('end.quiet') || 'Quiet shift.';
}
