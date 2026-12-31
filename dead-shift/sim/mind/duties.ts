// Work for the people whose job is other people: heads of staff, and the crew who preach, listen, lend, argue, print and
// perform. All of it goes through the same machines, words and handovers a player would use.
import { claim, duty, postOf, taken } from './jobs.ts';
import type { Offer } from './jobs.ts';
import { hand } from './goals.ts';
import { HEAD, jobOf, tale } from './talk.ts';
import type { Fact } from './memory.ts';
import { nearestDoor } from './shift.ts';
import type { Mind } from './mind.ts';
import { active, deptOf, dist, fetch, find, free, go, goTo, has, hold, lying, nice, part, pause, pick, reach, seat, seeing, sit, stowAll } from './tasks.ts';
import type { Task } from './tasks.ts';
import type { SeenPerson } from './types.ts';
import { undertake } from './ward.ts';

const since = (m: Mind, what: string) => { const f = m.mem.has('did', m.body.name, what, 0); return f ? m.now - f.t : 1e9; };
const did = (m: Mind, what: string) => { m.mem.note('did', { who: m.body.name, what, src: 'felt', sure: 100 }); return true; };
const alive = (m: Mind, n: string) => !m.mem.has('dead', n, '', 5);
const fresh = (m: Mind, k: string, sec: number) => m.mem.of(k, 15).filter((f) => m.now - f.t < sec);
const HANGOUT = ['bar', 'hallS', 'hallN', 'dorms', 'library'];
export const level = (m: Mind) => m.mem.has('machine', '', 'alert', 0)?.s ?? 'green';

export function callings(m: Mind, add: Offer) {
  const j = m.body.job, say = (id: string, name: string, score: number, why: string, run: (m: Mind) => Task, cool: number, cites: (Fact | undefined)[] = []) => add({ id, name, score, why, cites: [duty(m), ...cites], run: (m) => part(m, name, run(m)), cool });
  going(m, add); if (m.body.kind) return;
  if (parted(m, add)) return; if (j === 'Passenger') { applicant(m, add); return; } if (m.f.worn.id === undefined) dressCard(m, add);
  if (deptOf(j) === 'Security') { const f = m.mem.of('plea', 25).find((q) => m.now - q.t < 200 && !m.mem.has('did', m.body.name, `weighed ${q.who}`, 0)); if (f) say(`free:${f.who}`, `Think again about ${f.who}`, 63, 'somebody spoke up for them', (m) => release(m, f), 120, [f]);
    const ship = m.mem.has('shuttle', '', '', 1); if (ship && m.f.hp < 2 && m.trait('temper') < 80 && (ship.s === 'docked' ? m.now - ship.t < 60 : ship.s === 'called' && m.now - ship.t > 420) && !m.mem.has('did', m.body.name, 'cells', 0) && !taken(m, 'cells')) say('cells', 'Let everybody out of the cells', ship.s === 'docked' ? 113 : 91, 'nobody gets left behind in there', emptied, 300, [ship]); }
  if (HEAD[j]) head(m, add, say);
  switch (j) {
    case 'Chaplain': {
      undertake(m, add, 48);
      if (since(m, 'sermon') > 420 && m.now > 200) say('sermon', 'Hold a service', 47, 'the crew could use a few words', sermon, 200);
      const f = fresh(m, 'hurt', 200).find((q) => q.s !== 'out' && q.who !== m.body.name && about(m, q.who, 90)), d = m.mem.of('dead', 40).find((q) => q.who !== m.body.name && !m.mem.has('did', m.body.name, `rites ${q.who}`, 0));
      if (f && has(m, /^Bible$/)) say(`bless:${f.who}`, `Read over ${f.who}`, 52, `${f.who} is hurt, and the Bible helps`, (m) => bless(m, f.who), 60, [f]); else if (!has(m, /^Bible$/) && lying(m, /^Bible$/).length + m.plan.sources(/^Bible$/).length) say('bible', 'Fetch the Bible', 58, 'no use without it', (m) => got(m, /^Bible$/, 'the Bible'), 200);
      if (d) say(`rites:${d.who}`, `Say a few words for ${d.who}`, 50, `${d.who} is dead`, (m) => rites(m, d), 120, [d]); listening(m, say); break;
    }
    case 'Psychologist': listening(m, say); if (since(m, 'invite') > 500 && m.now > 160) say('open', 'Open their door', 44, 'nobody comes unless they are asked', (m) => invite(m, 'psych', 'invite.psych'), 300); break;
    case 'Librarian': {
      const loose = lying(m, /^Book(?!shelf|sBag)/, (q) => m.plan.areaAt(q.x, q.y) !== 'library')[0]; if (loose) say('shelve', 'Bring a book back', 43, 'it is not where it lives', (m) => shelve(m, loose), 40); const r = reader(m); if (r) say(`lend:${r}`, `Lend ${r} a book`, 46, `${r.split(' ')[0]} looks as if they need one`, (m) => lend(m, r), 150); break;
    }
    case 'Reporter': { const l = scoops(m); if (l.length) say('story', 'Print a story', 54 + Math.min(16, l.length * 4), `${l.length} thing${l.length > 1 ? 's' : ''} nobody has written up`, story, 150, l.slice(0, 2)); const q = near(m); if (q && since(m, 'interview') > 60) say(`ask:${q}`, `Interview ${q}`, 47, 'everybody knows something', (m) => interview(m, q), 200); say('beat', 'Look for a story', 42, 'it will not come to the desk', beatWalk, 60); break; }
    case 'Lawyer': { const f = m.mem.of('wanted', 5).find((q) => q.s === 'detained' && m.now - q.t < 900 && alive(m, q.who)); if (f && !m.mem.has('did', m.body.name, `client ${f.who}`, 0)) say(`client:${f.who}`, `Speak for ${f.who}`, 62, `${f.who} is locked up`, (m) => client(m, f), 300, [f]); if (since(m, 'court') > 300 && m.now > 180) say('court', 'Look over the arrests', 45, 'somebody should check them', court, 200); break; }
    case 'Clown': case 'Mime': case 'Musician': if (since(m, 'show') > 260 && m.now > 90) say('show', j === 'Musician' ? 'Play for the crew' : 'Put on a show', 50, 'an audience will not find itself', show, 160); break;
    case 'ServiceWorker': { const w = m.mem.of('want', 20).find((q) => /food|drink/.test(q.what) && q.who !== m.body.name && alive(m, q.who)), who = w?.who ?? near(m); if (who && m.now > 150 && since(m, 'waited') > (w ? 40 : 150)) say(`wait:${who}`, `Take ${who} something`, w ? 58 : 45, w ? `${who.split(' ')[0]} asked` : 'the food is not going to walk', (m) => waiter(m, who, w), 90, [w]); break; }
  }
}
type Say = (id: string, name: string, score: number, why: string, run: (m: Mind) => Task, cool: number, cites?: (Fact | undefined)[]) => void;
/** Glass and locked doors do not stop a glance, but they stop a conversation. */
const open = (m: Mind, x: number, y: number) => { const a = m.plan.areaAt(x, y); return !!a && m.way.enters(a); };
const about = (m: Mind, n: string, sec = 60) => { const p = seeing(m, n); if (p) return !p.down && open(m, p.x, p.y); const f = m.mem.has('person', n, '', 5); return !!f && m.now - f.t < sec && !!f.area && m.way.enters(f.area); };
/** Somebody they know, in sight or lately seen, who is up and about. */
function near(m: Mind): string { const l = m.here.filter((p) => !p.down && open(m, p.x, p.y) && m.crew.some((c) => c.n === p.name)); const sat = l.filter((p) => p.seated); if (l.length) return m.r.pick(sat.length ? sat : l).name; return m.mem.of('person', 40).filter((f) => m.now - f.t < 240 && f.who !== m.body.name && HANGOUT.includes(f.area) && m.way.enters(f.area) && alive(m, f.who))[0]?.who ?? ''; }
/** The person they had in mind or, if they have gone, whoever is about in the places people go. */
function* someone(m: Mind, who: string, ok: (p: SeenPerson) => boolean): Task<string> {
  if (who && about(m, who) && (yield* find(m, who, 1.6))) return who;
  for (const a of ['', ...m.r.shuffle(HANGOUT.map((q) => m.plan.real(q)).filter((q) => q && m.way.enters(q)))].slice(0, 4)) { if (a && !(yield* goTo(m, a))) continue; m.look(); for (const p of m.here.filter((q) => !q.down && open(m, q.x, q.y) && m.crew.some((c) => c.n === q.name && !/Borg|StationAi/.test(c.j)) && ok(q))) if (yield* find(m, p.name, 1.6)) return p.name; }
  return '';
}
function* got(m: Mind, re: RegExp, name: string): Task { const i = yield* fetch(m, re, name); if (!i) return false; yield* stowAll(m); return true; }

// ---- heads of staff ------------------------------------------------------------------------------
function head(m: Mind, add: Offer, say: Say) {
  const j = m.body.job, d = HEAD[j];
  if (j === 'Captain' && m.now > 45 && m.now < 400 && !m.mem.has('did', m.body.name, 'address', 0)) say('address', 'Address the crew', 64, 'the shift has started', address, 900);
  const first = ['Captain', 'HeadOfPersonnel', 'HeadOfSecurity'].find((q) => m.crew.some((c) => c.j === q && (c.n === m.body.name || alive(m, c.n)))) === j, want = first ? wanted(m) : null;
  if (want && want.l !== level(m) && since(m, 'alert') > 150) add({ id: 'alert', name: `Set the alert to ${want.l}`, score: want.l === 'green' ? 50 : 82, why: want.why, cites: [want.f, duty(m)], run: (m) => part(m, 'Set the alert', alert(m, want.l)), cool: 60 });
  if (first && m.now > 120 && since(m, 'maint') > 120) {
    const open = m.way.freed, bad = [...fresh(m, 'breach', 240), ...fresh(m, 'fire', 200), ...fresh(m, 'noair', 240)].filter((f) => f.area && !m.plan.maint(f.area) && !/^(crystal|solar|yard)$/.test(f.area)), n = new Set(bad.map((f) => f.area)).size;
    if (!open && n >= 2) say('maint', 'Open maintenance to everybody', 79, 'people need a way round what is broken', access, 120, [bad[0], bad[bad.length - 1]]); else if (open && !n && since(m, 'maint') > 300) say('maint', 'Lock maintenance again', 49, 'the halls are safe again', access, 120);
  }
  const k = m.mem.of('keep', 0)[0]; if (k) { const id = Number(k.what), held = m.f.hands.some((h) => h?.id === id) || m.own.has(id); if (!held) m.mem.drop(k); else if (!m.goal?.id.startsWith('hire')) say(`return:${k.who}`, `Give ${k.who} their card back`, 84, 'they cannot open a door without it', (m) => (function* (): Task { yield* hold(m, id); if (!seeing(m, k.who) && k.x) yield* go(m, k.x, k.y, 2); return (yield* find(m, k.who, 1.4)) && (yield* hand(m, k.who, id)); })(), 6, [k]); }
  if (j === 'HeadOfPersonnel') { const f = m.mem.of('want', 20).find((q) => q.what === 'job' && m.now - q.t < 260 && alive(m, q.who)); if (f) say(`hire:${f.who}`, `Find work for ${f.who}`, 72, `${f.who.split(' ')[0]} asked for a job`, (m) => hire(m, f), 60, [f]); }
  if (!/Security|Warden/.test(j) && since(m, 'rounds') > (d === '*' ? 150 : 260) && m.now > 180) say('rounds', 'Look in on the crew', d === '*' ? 47 : 43, 'people work better when somebody asks', (m) => rounds(m, d), 90);
}
/** What the situation calls for, going by what they have seen and been told. */
function wanted(m: Mind): { l: string; why: string; f?: Fact } {
  const at = fresh(m, 'attack', 420), dead = fresh(m, 'dead', 700), hurt = fresh(m, 'hurt', 300), hole = [...fresh(m, 'breach', 300), ...fresh(m, 'fire', 240)], c = m.mem.has('machine', '', 'crystal', 0);
  const beast = m.mem.of('beast', 45).find((f) => f.s !== 'dead' && /dragon|operative|cyborg|pirate|cultist|heretic/.test(f.who) && m.now - f.t < 300) ?? m.mem.has('event', '', 'war', 0); if (beast?.k === 'event' ) return { l: 'red', why: 'they have declared war', f: beast }; if (beast) return { l: 'red', why: `there is a ${beast.what} aboard`, f: beast };
  if (at.length >= 2 && dead.length || dead.length >= 3 && at.length) return { l: 'red', why: 'people are being killed', f: at[0] };
  const wild = m.mem.has('event', '', 'loose', 0); if (wild && m.now - wild.t < 240) return { l: 'yellow', why: 'the engine is loose', f: wild };
  if (c && /cracking|going/.test(c.s) && m.now - c.t < 240) return { l: 'yellow', why: 'the crystal is coming apart', f: c }; if (new Set(hole.map((f) => f.area)).size >= 2) return { l: 'yellow', why: 'the station is coming apart', f: hole[0] };
  if (hurt.length + dead.length >= 5) return { l: 'violet', why: 'medical has more than it can carry', f: hurt[0] ?? dead[0] }; if (at.length >= 2 || dead.length && m.trait('paranoia') > 40) return { l: 'blue', why: 'something is going on', f: at[0] ?? dead[0] };
  return { l: 'green', why: 'things have settled' };
}
function* console(m: Mind, re: RegExp, kind: string): Task<{ id: number; p: any } | null> { const id = yield* reach(m, re); if (!id) return null; m.body.act({ t: 'tap', id }); yield 10; const p = m.body.panel(); return p?.kind === kind && p.ok && p.power !== false ? { id, p } : null; }
function* alert(m: Mind, l: string): Task { yield* stowAll(m); const at = yield* console(m, /^ComputerComms/, 'comms'); if (!at) return false; yield 12; const ok = at.p.alert === l || m.body.act({ t: 'set', id: at.id, do: 'alert', s: l }); m.body.act({ t: 'close' }); return ok && did(m, 'alert'); }
function* access(m: Mind): Task { const want = !m.way.freed; yield* stowAll(m); const at = yield* console(m, /^ComputerComms/, 'comms'); if (!at) return false; yield 12; const ok = !!at.p.mo === want || m.body.act({ t: 'set', id: at.id, do: 'maint' }); m.body.act({ t: 'close' }); if (ok) m.way.free(want); return ok && did(m, 'maint'); }
function* address(m: Mind): Task {
  yield* stowAll(m); const at = yield* console(m, /^ComputerComms/, 'comms'); if (!at) return false; yield* pause(m, 4); const n = m.crew.length, line = m.voice.line(['captain.hello'], { n: String(n), me: m.body.name }); if (!line) return false;
  const ok = m.body.act({ t: 'set', id: at.id, do: 'speak', s: line }); m.body.act({ t: 'close' }); return ok && did(m, 'address');
}
/** Goes to where somebody works, asks how it is going, and sends them back to it if they are not at it. */
function* rounds(m: Mind, d: string): Task {
  did(m, 'rounds'); const staff = m.crew.filter((c) => c.n !== m.body.name && alive(m, c.n) && !/StationAi|Borg|Passenger/.test(c.j) && (d === '*' || deptOf(c.j) === d) && !m.mem.has('did', m.body.name, `saw ${c.n}`, 60)); let met = 0;
  for (const c of m.r.shuffle(staff).slice(0, 4)) {
    const seen = m.mem.has('person', c.n, '', 30), a = m.plan.real(seen?.area && m.now - seen.t < 200 ? seen.area : postOf(c.j)[0]); if (!a || !m.way.enters(a) || !(yield* goTo(m, a))) continue; m.look(); if (!seeing(m, c.n)) { yield* pause(m, 2); m.look(); }
    const p = seeing(m, c.n) ?? m.here.find((q) => !q.down && staff.some((s) => s.n === q.name)); if (!p || !(yield* find(m, p.name, 2))) continue; did(m, `saw ${p.name}`); met++; m.tell(['boss.round'], {}, { to: p.name }); yield* pause(m, m.r.range(5, 9)); m.look();
    if (seeing(m, p.name)?.seated && m.trait('temper') + m.trait('diligence') > 90) m.tell(['boss.work'], {}, { to: p.name }); else if (m.dice(0.5)) m.tell(['praise.give'], {}, { to: p.name }); yield* pause(m, m.r.range(3, 7)); if (met >= 2) break;
  }
  if (met) m.pride = Math.min(100, m.pride + 5); return met > 0;
}
const OPENINGS = ['Janitor', 'CargoTechnician', 'ServiceWorker', 'Botanist', 'TechnicalAssistant'];
/** Meets them, takes their card, puts them on the crew list, and gives it back. */
function* hire(m: Mind, f: Fact): Task {
  const who = f.who, first = who.split(' ')[0]; m.mem.drop(f); yield* stowAll(m); if (f.area && !seeing(m, who)) yield* goTo(m, f.area); if (!(yield* find(m, who, 1.6))) return false; m.tell(['hire.card'], {}, { to: who, quick: true });
  let card: number | undefined; for (let i = 0; i < 36 && !card; i++) { yield 12; m.f = m.body.feel(); if (i === 16) m.tell(['hire.card'], {}, { to: who, quick: true }); card = m.f.hands.find((h) => h && /PDA$|IDCard/.test(h.p))?.id; }
  if (!card) return false; const kept = m.mem.note('keep', { who, what: String(card), area: m.area, x: m.f.x, y: m.f.y, src: 'felt', sure: 100 }); const at = yield* console(m, /^ComputerId$/, 'idcard'); let job = '';
  if (at) { yield* hold(m, card); m.body.act({ t: 'tap', id: at.id }); yield 10; const p = m.body.panel(), n = (j: string) => m.crew.filter((c) => c.j === j && alive(m, c.n)).length; job = [...OPENINGS].sort((a, b) => n(a) - n(b))[m.trait('competence') < 25 ? 2 : 0]; if (!p?.card || !m.body.act({ t: 'set', id: at.id, do: 'job', s: job })) job = ''; yield 20; m.body.act({ t: 'close' }); }
  if (!(yield* go(m, kept.x, kept.y, 2)) || !(yield* find(m, who, 1.3))) return false; yield* hold(m, card); const ok = yield* hand(m, who, card); if (ok) m.mem.drop(kept); if (ok && job) m.tell(['hire.done'], { what: job.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase() }, { to: who }); did(m, `hired ${first}`); return ok && !!job;
}
/** Their card is with the Head of Personnel, whatever it says on it by now. */
function parted(m: Mind, add: Offer): boolean {
  const ask = m.mem.has('ask', '', 'card', 0), here = !m.f.worn.id && !m.f.hands.some((h) => h && /PDA$/.test(h.p)) ? lying(m, /PDA$/, (t) => dist(m, t.x, t.y) < 3)[0] : undefined;
  if (here && ask) { add({ id: 'pickcard', name: 'Pick their card up', score: 92, why: 'it was dropped', cites: [ask], run: (m) => part(m, 'Pick their card up', (function* (): Task { return !!(yield* pick(m, here)); })()), cool: 4 }); return true; }
  if (!m.f.worn.id && !m.f.hands.some((h) => h && /PDA$/.test(h.p)) && ask && m.now - ask.t < 180) { add({ id: 'waitcard', name: 'Wait for their card', score: 82, why: 'it is being changed', cites: [ask], run: (m) => part(m, 'Wait', (function* (): Task { if (ask.x && dist(m, ask.x, ask.y) > 3) yield* go(m, ask.x, ask.y, 1.5); yield* free(m); yield* pause(m, 15); return true; })()), cool: 0.5 }); return true; } return false;
}
/** Somebody with no job who would rather have one. */
function applicant(m: Mind, add: Offer) {
  const boss = m.crew.find((c) => c.j === 'HeadOfPersonnel' && alive(m, c.n)), ask = m.mem.has('ask', '', 'card', 0); dressCard(m, add);
  if (ask && m.now - ask.t < 60) { const id = m.f.worn.id; if (id && /PDA$|IDCard/.test(id.p) && m.here.some((p) => p.name === ask.who)) add({ id: 'givecard', name: 'Hand over their card', score: 80, why: `${ask.who.split(' ')[0]} is finding them work`, cites: [ask], run: (m) => part(m, 'Hand over their card', giveCard(m, ask)), cool: 5 }); }
  if (boss && !m.caretaker && m.now > 90 + (m.body.id * 37) % 200 && since(m, 'applied') > 700 && m.trait('diligence') + m.trait('greed') * 0.3 > 55) add({ id: 'apply', name: 'Ask for a job', score: 56, why: 'sitting about all shift is no life', cites: [duty(m)], run: (m) => part(m, 'Ask for a job', apply(m, boss.n)), cool: 400 });
}
function dressCard(m: Mind, add: Offer) { const h = m.f.hands.find((q) => q && /PDA$|IDCard/.test(q.p)); if (h && !m.f.worn.id && !/HeadOfPersonnel/.test(m.body.job)) add({ id: 'wearcard', name: 'Put their card back on', score: 95, why: 'doors ask for it', cites: [duty(m)], run: function* (m) { yield 6; const ok = m.body.act({ t: 'move', id: h.id, to: { k: 'slot', s: 'id' } }); if (ok) { m.pride = Math.min(100, m.pride + 15); m.bored = 0; const a = m.mem.has('ask', '', 'card', 0); if (a) m.mem.drop(a); } return ok; }, cool: 4 }); }
function* apply(m: Mind, boss: string): Task {
  const a = m.plan.next('hop').find((q) => m.way.enters(q) && !m.plan.maint(q)) ?? m.plan.real('hallN'); if (!a || !(yield* goTo(m, a))) return false; did(m, 'applied'); yield* free(m); m.look(); const near = !!seeing(m, boss);
  m.tell(['apply'], { where: m.where(a) }, { ch: near ? 'local' : m.radio('Common'), to: boss, quick: true }); for (let i = 0; i < 16; i++) { yield* pause(m, 6); m.look(); if (m.mem.has('ask', '', 'card', 0) && seeing(m, boss)) return true; } return false;
}
function* giveCard(m: Mind, ask: Fact): Task {
  yield* stowAll(m); const id = m.f.worn.id; if (!id) return false; ask.area = m.area; ask.x = m.f.x; ask.y = m.f.y; if (!m.body.act({ t: 'move', id: id.id, to: { k: 'hand', i: m.f.active } })) return false; yield 8;
  if (yield* hand(m, ask.who, id.id)) return true; m.f = m.body.feel(); const back = m.f.hands.find((h) => h?.id === id.id); if (back) m.body.act({ t: 'move', id: id.id, to: { k: 'slot', s: 'id' } }); return false;
}

// ---- comfort -------------------------------------------------------------------------------------
/** Listening to people is the whole of one job and half of another. */
function listening(m: Mind, say: Say) {
  const l = [...m.mem.of('attack', 20), ...m.mem.of('dead', 20), ...m.mem.of('hurt', 20)].map((f) => (f.k === 'attack' ? f.what : f.k === 'dead' ? f.by : f.who)).concat(m.here.filter((p) => !p.down).map((p) => p.name)), who = l.find((n) => n && about(m, n) && n !== m.body.name && m.crew.some((c) => c.n === n && !/Borg|StationAi/.test(c.j)) && alive(m, n) && !m.mem.has('did', m.body.name, `heard ${n}`, 30));
  if (who && m.now > 120) say(`counsel:${who}`, `Talk things over with ${who}`, 45, `${who.split(' ')[0]} has had a day of it`, (m) => counsel(m, who), 60);
}
function* counsel(m: Mind, who: string): Task { who = yield* someone(m, who, (p) => !m.mem.has('did', m.body.name, `heard ${p.name}`, 0)); if (!who) return false; did(m, `heard ${who}`); m.tell(['ask.how'], {}, { to: who }); yield* pause(m, 6); for (let i = 0; i < 2; i++) { m.look(); const p = seeing(m, who); if (!p || (dist(m, p.x, p.y) > 3 && !(open(m, p.x, p.y) && (yield* find(m, who, 1.9))))) return i > 0; m.tell(['comfort'], {}, { to: who }); yield* pause(m, m.r.range(6, 9)); } m.mem.feel(who, { like: 3 }); return true; }
function* bless(m: Mind, who: string): Task { const b = yield* hold(m, /^Bible$/); if (!b || !(yield* find(m, who, 1.2))) return false; for (let i = 0; i < 3; i++) { m.look(); const p = seeing(m, who); if (!p) return i > 0; if (!(yield* go(m, p.x, p.y, 1.2)) || !(yield* hold(m, /^Bible$/))) return i > 0; m.body.act({ t: 'tap', id: p.id }); if (!i) m.tell(['bless'], {}, { to: who }); yield* pause(m, 10.5); } yield* stowAll(m); return true; }
function* rites(m: Mind, f: Fact): Task { if (f.x ? !(yield* go(m, f.x, f.y, 2)) : !(yield* goTo(m, f.area))) return false; did(m, `rites ${f.who}`); m.tell(['rites'], { who: f.who.split(' ')[0] }); yield* pause(m, 6); m.tell(['comfort'], {}); yield* pause(m, 4); return true; }
function* invite(m: Mind, area: string, act: string): Task { const a = m.plan.real(area); if (!a || !(yield* goTo(m, a))) return false; did(m, 'invite'); m.tell([act], { where: m.where(a) }, { ch: m.radio('Common') }); if (seat(m)) yield* sit(m, /./); yield* pause(m, 40); return true; }
function* sermon(m: Mind): Task {
  const a = m.plan.real('chapel'); if (!a || !(yield* goTo(m, a))) return false; did(m, 'sermon'); m.tell(['invite.sermon'], { where: m.where(a) }, { ch: m.radio('Common') }); const al = m.plan.find(/^Altar/)[0]; if (al) yield* go(m, al.x, al.y, 1.6); yield* pause(m, 28);
  for (let i = 0; i < 4; i++) { m.tell(['sermon'], {}); yield* pause(m, m.r.range(7, 10)); } m.tell(['comfort'], {}); yield* pause(m, 4); return true;
}

// ---- books, news, law ------------------------------------------------------------------------------
const reader = (m: Mind) => m.here.filter((p) => !p.down && open(m, p.x, p.y) && p.seated && !p.holds.some(Boolean)).map((p) => p.name).concat(m.mem.of('person', 40).filter((f) => m.now - f.t < 300 && /bar|dorms|arrivals|hall/.test(f.area)).map((f) => f.who)).find((n) => n !== m.body.name && m.crew.some((c) => c.n === n && !/Borg|StationAi/.test(c.j)) && alive(m, n) && !m.mem.has('did', m.body.name, `lent ${n}`, 0)) ?? '';
function* lend(m: Mind, who: string): Task { const b = yield* fetch(m, /^Book(Random|Space|HowTo|Ian|Cafe|World|Journey)/, 'a book'); if (!b) return false; who = yield* someone(m, who, (p) => p.holds.length < 2 && !m.mem.has('did', m.body.name, `lent ${p.name}`, 0)); if (!who) return false; did(m, `lent ${who}`); m.tell(['lend'], {}, { to: who }); return yield* hand(m, who, b.id); }
function* shelve(m: Mind, t: any): Task { if (!(yield* pick(m, t)) || !(yield* goTo(m, 'library'))) return false; const s = m.plan.find(/^(Table|Bookshelf)/).filter((f) => f.area === 'library'), f = m.r.pick(s); if (f && (yield* go(m, f.x, f.y, 1.3))) { const e = m.mem.all(new RegExp(`^${f.p}$`)).find((q) => Math.hypot(q.x - f.x, q.y - f.y) < 0.6); if (e && m.body.act({ t: 'tap', id: e.id })) { m.body.act({ t: 'close' }); return true; } } return m.body.act({ t: 'drop' }); }
const NEWS = ['dead', 'attack', 'breach', 'fire', 'hurt', 'dark'];
const scoops = (m: Mind) => NEWS.flatMap((k) => m.mem.of(k, 25)).filter((f) => m.now - f.first < 1200 && !m.mem.has('did', m.body.name, `wrote ${f.k} ${f.who} ${f.area}`, 0) && tale(m, f));
const HEADLINE: Record<string, string> = { dead: 'A death on the station', attack: 'Violence on board', breach: 'Hull breached', fire: 'Fire on the station', hurt: 'Crew member hurt', dark: 'Lights out' };
/** Everything they have picked up, in the order it matters. What they print is only as good as what they were told. */
function* story(m: Mind): Task {
  yield* stowAll(m); const at = yield* console(m, /^ComputerMassMedia/, 'news'); if (!at) return false; const l = scoops(m).slice(0, 4); if (!l.length) return false; yield* pause(m, 5 + l.length * 3);
  const up = (s: string) => s.replace(/^heard /, '').replace(/^\w/, (c) => c.toUpperCase()), text = l.map((f) => up(tale(m, f))).join('. ') + `. ${m.voice.line(['news.end'], {}) || 'More as it comes'}.`;
  const ok = m.body.act({ t: 'set', id: at.id, do: 'publish', s: `${HEADLINE[l[0].k]}\n${text}` }); m.body.act({ t: 'close' }); if (ok) for (const f of l) did(m, `wrote ${f.k} ${f.who} ${f.area}`); return ok;
}
function* interview(m: Mind, who: string): Task { who = yield* someone(m, who, () => true); if (!who) return false; did(m, 'interview'); m.tell(['press.ask'], {}, { to: who }); yield* pause(m, 9); m.tell(['thanks'], {}, { to: who }); yield* pause(m, 3); return true; }
function* beatWalk(m: Mind): Task { const f = [...m.mem.of('breach', 30), ...m.mem.of('attack', 30), ...m.mem.of('dead', 30)].find((q) => q.src !== 'saw' && q.area && m.way.enters(q.area) && !m.mem.of('noair', 20).concat(m.mem.of('fire', 20)).some((n) => n.area === q.area)), a = f?.area ?? m.plan.real(m.r.pick(HANGOUT)); if (!a || !(yield* goTo(m, a))) return false; m.look(); yield* pause(m, m.r.range(5, 12)); m.look(); return true; }
/** Reads what somebody is in for, tells them, and tries it on with security. */
function* client(m: Mind, f: Fact): Task {
  did(m, `client ${f.who}`); const id = yield* reach(m, /^ComputerCriminalRecords/); let why = f.what; if (id) { m.body.act({ t: 'tap', id }); yield* pause(m, 4); const p = m.body.panel(), c = p?.kind === 'records' ? p.l.find((q: any) => q.n === f.who) : null; m.body.act({ t: 'close' }); if (c) { if (c.s !== 'detained') return true; why = c.why || why; } }
  const a = m.plan.real('secHall'); if (a) yield* goTo(m, a); m.look(); if (seeing(m, f.who)) { m.tell(['comfort'], {}, { to: f.who }); yield* pause(m, 5); }
  m.tell(['plea'], { who: f.who.split(' ')[0], why: why || 'nothing on file' }, { ch: m.radio('Security', 'Common') }); yield* pause(m, 8); return true;
}
/** The station is being left: whatever is still on the clocks, the doors open. */
function* emptied(m: Mind): Task {
  claim(m, 'cells', 'secHall'); did(m, 'cells'); let n = 0; yield* stowAll(m); for (const c of ['cellA', 'cellB', 'cellC']) {
    const d = m.plan.tiles.has(c) ? nearestDoor(m, c) : 0; if (!d) continue; const x = (d % m.plan.w) + 0.5, y = Math.floor(d / m.plan.w) + 0.5; if (!(yield* go(m, x, y, 1.4, true))) continue; const id = m.body.door(x, y); if (!id) continue; m.body.act({ t: 'verb', id, v: 'cell' }); yield 6;
    const p = m.body.panel(); if (p?.kind === 'cell' && p.left > 0 && m.body.act({ t: 'set', id, do: 'stop' })) { if (!n++) m.tell(['cells.out'], {}, { quick: true }); yield 10; } m.body.act({ t: 'close' });
  } return true;
}
/** Security hears somebody out. Violence stays where it is; the rest depends on who is asked. */
function* release(m: Mind, f: Fact): Task {
  did(m, `weighed ${f.who}`); const grave = m.mem.has('attack', f.who, '', 20) || /attack|murder|kill|assault|weapon/i.test(f.what); if (grave || m.trait('temper') + m.trait('paranoia') > 125) { m.tell(['plea.no'], { who: f.who.split(' ')[0] }, { ch: m.dept }); return true; }
  yield* stowAll(m); for (const c of ['cellA', 'cellB', 'cellC']) { if (!m.plan.tiles.has(c)) continue; const d = nearestDoor(m, c); if (!d) continue; const x = (d % m.plan.w) + 0.5, y = Math.floor(d / m.plan.w) + 0.5; if (!(yield* goTo(m, m.plan.real('secHall'))) || !(yield* go(m, x, y, 1.4))) continue; const id = m.body.door(x, y); if (!id) continue; m.body.act({ t: 'verb', id, v: 'cell' }); yield 6; const p = m.body.panel(); if (p?.kind === 'cell' && p.left > 0 && p.who === f.who) { m.tell(['plea.yes'], { who: f.who.split(' ')[0] }, { ch: m.dept }); const ok = m.body.act({ t: 'set', id, do: 'stop' }); m.body.act({ t: 'close' }); return ok; } m.body.act({ t: 'close' }); }
  return false;
}
function* court(m: Mind): Task { const id = yield* reach(m, /^ComputerCriminalRecords/); if (!id) return false; m.body.act({ t: 'tap', id }); yield* pause(m, 6); const p = m.body.panel(); m.body.act({ t: 'close' }); if (p?.kind !== 'records') return false; did(m, 'court'); for (const c of p.l as { n: string; s: string; why?: string }[]) if (c.s === 'detained') m.mem.note('wanted', { who: c.n, s: 'detained', what: c.why ?? '', src: 'read', sure: 100 }); return true; }

// ---- shows ------------------------------------------------------------------------------------------
function* show(m: Mind): Task {
  const j = m.body.job, a = m.plan.real(j === 'Musician' || m.dice(0.5) ? 'bar' : 'theatre') || m.plan.real('hallN'); if (j === 'Musician' && !(yield* fetch(m, /Instrument$/, 'an instrument'))) return false; if (!(yield* goTo(m, a))) return false; did(m, 'show');
  if (j !== 'Mime') m.tell(['invite.show'], { where: m.where(a) }, { ch: m.radio('Common') }); yield* pause(m, 12);
  if (j === 'Musician') { const i = yield* hold(m, /Instrument$/); if (!i) return false; if (!i.on) m.body.act({ t: 'use' }); yield* pause(m, m.r.range(40, 70)); const now = yield* hold(m, /Instrument$/); if (now?.on) m.body.act({ t: 'use' }); yield* stowAll(m); return true; }
  for (let i = 0; i < 4; i++) { if (j === 'Mime') m.emote(m.r.pick(['pulls on a rope that is not there.', 'is trapped in a box, and shows it.', 'walks against a great wind.', 'juggles nothing, and drops one.', 'climbs a ladder nobody else can see.'])); else { m.tell(['joke'], {}); yield 30; if (m.dice(0.6) && (yield* hold(m, /^BikeHorn$/))) m.body.act({ t: 'use' }); } yield* pause(m, m.r.range(7, 11)); }
  if (active(m)) yield* stowAll(m); return true;
}
function* waiter(m: Mind, who: string, w?: Fact): Task { const drink = w?.what === 'drink'; const i = yield* fetch(m, drink ? /^Drink(?!.*(Empty|Trash|GlassShot))/ : /^Food(?!Meat(?!.*Cooked)|.*Trash)/, drink ? 'a drink' : 'something to eat', { ok: nice(m) }); if (!i) return false; did(m, 'waited'); if (w) m.mem.drop(w); who = yield* someone(m, who, (p) => p.holds.length < 2); return !!who && (yield* hand(m, who, i.id)); }
/** Somewhere they were asked to: a service, a tune, an open door. */
function going(m: Mind, add: Offer) {
  const f = m.mem.of('invite', 20).find((q) => m.now - q.t < (q.s === 'quiz' && m.goal?.id === 'attend' ? 190 : q.s === 'quiz' ? 60 : 90) && q.who !== m.body.name && q.what !== 'protest' && (!q.s || q.s === 'quiz') && m.way.enters(q.area)); if (!f || m.body.kind || m.now - f.t < 2 || !m.mem.sure(f)) return; const calm = /psych|chapel/.test(f.area), t = m.nature.trait;
  add({ id: 'attend', name: `Go along to ${m.where(f.area)}`, score: 12 + (f.s === 'quiz' ? 12 + t.competence * 0.08 + (m.goal?.id === 'attend' ? 16 : 0) : 0) + (calm ? m.stress * 0.5 + (100 - t.bravery) * 0.08 : t.sociability * 0.2 + t.humour * 0.1) + m.bored * 0.16 + m.lonely * 0.1 - dist(m, f.x, f.y) * 0.08, why: `${f.who.split(' ')[0] || 'somebody'} asked everyone`, cites: [f], kind: 'social', run: (m) => part(m, 'Go along', (function* (): Task { if (!(yield* goTo(m, f.area))) return false; yield* sit(m, /./); if (f.s === 'quiz') { const t0 = m.now; while (m.now - t0 < 105 && m.tide.over < t0 && !(m.now - t0 > 50 && !m.tide.asked)) yield 20; } else yield* pause(m, 45); m.bored = Math.max(0, m.bored - 30); m.lonely = Math.max(0, m.lonely - 25); return true; })()), cool: 240 });
}

