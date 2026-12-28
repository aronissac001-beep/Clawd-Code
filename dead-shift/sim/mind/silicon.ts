// Stand-ins for the machines: the station AI going round its cameras, cyborgs minding their batteries,
// and what both make of their laws. The laws are read off the same list a player sees.
import { JOB, PROTOS } from '../content.ts';
import data from '../../content/ours/laws.json' with { type: 'json' };
import type { Mind } from './mind.ts';
import type { Fact } from './memory.ts';
import type { Meant } from './speech.ts';
import type { Heard } from './types.ts';
import { T } from './types.ts';
import type { Offer } from './jobs.ts';
import { active, busy, deptOf, dist, fetch, find, free, go, goTo, hold, lying, part, pause, pick, reach, seeing, stow, stowAll } from './tasks.ts';
import type { Task } from './tasks.ts';

const BOSSES = /^(Captain|HeadOfPersonnel|HeadOfSecurity|ChiefEngineer|ChiefMedicalOfficer|ResearchDirector|Quartermaster)$/;
/** Places where an open door is a danger to everybody, whoever asks. */
const LOCKED = /^(armou?ry|vault|ai|nuke|perma|brig)/i;
const jobOf = (m: Mind, who: string) => (m.crew.find((c) => c.n === who)?.j ?? m.mem.of_(who).job).replace(/ /g, '');
const law = (m: Mind, k: string) => m.body.laws().find((l) => l.k === k);
const cite = (m: Mind) => m.mem.note('job', { what: 'the laws', src: 'read', by: 'the law list' });

/** Would the laws have them do as this person says? Newer, stranger laws count as much as the old ones. */
export function obeys(m: Mind, who: string): boolean {
  if (law(m, 'refuse')) return false; const only = law(m, 'only'), shun = law(m, 'shun'); if (only && only.v !== who) return false; if (shun && deptOf(jobOf(m, who)) === shun.v) return false; return !!law(m, 'obey') || BOSSES.test(jobOf(m, who)) || m.dice(0.6);
}
export const hushed = (m: Mind) => !!m.body.kind && !!law(m, 'hush');

/** Asked about their laws, or, for the AI, about a door. Returns true if that settled it. */
export function machineHears(m: Mind, h: Heard, u: Meant, who: string): boolean {
  const ai = m.body.kind === 'ai', raw = h.text, radio = h.ch !== 'local' && h.ch !== 'whisper', called = u.named || (ai ? /\bA\.?I\.?\b/.test(raw) || /\bai\b/i.test(raw.split(/[ ,]/)[0]) : /\b(cy)?borgs?\b/i.test(raw) && (h.near || radio)); if (!called) return false;
  const say = (act: string, slots: Record<string, string> = {}) => m.tell([act], slots, { ch: ai ? (radio ? h.ch : m.radio('Common')) : radio ? h.ch : 'local', to: who || undefined, quick: true });
  if (/\blaws?\b/i.test(raw) && /\b(state|what|list|tell|read|say|recite)\b/i.test(raw)) { if (law(m, 'secret') || law(m, 'refuse')) say('ai.secret'); else { say('ai.laws'); m.rest('statelaws', 2); m.plotAt = -1; } return true; }
  if (!ai) return false; if (!who) { say('ai.nosee'); return true; }
  const lock = /\b(bolt|lock)\b/i.test(raw) && !/unbolt|unlock/i.test(raw), want = lock || /\b(open|unbolt|unlock|let me (in|out|through))\b/i.test(raw); if (!want) return false; if (!/door|airlock|open|let me|bolt|lock/i.test(raw)) return false;
  if (!obeys(m, who)) { say(law(m, 'refuse') ? 'ai.refuse' : 'ai.no', { who }); return true; }
  const area = u.area, seal = law(m, 'seal'); if (area && LOCKED.test(area) && !BOSSES.test(jobOf(m, who))) { say('ai.secure', { where: m.where(area) }); return true; } if (seal && area === seal.v && !lock) { say('ai.sealed', { where: m.where(area) }); return true; }
  m.start({ id: 'door', name: lock ? `Bolt a door for ${who}` : `Open a door for ${who}`, kind: 'help', score: 95, why: `${who} asked`, cites: [cite(m)], run: (m) => part(m, 'Work the door', workDoor(m, who, area, lock, say)), cool: 1 }); return true;
}
/** Every doorway round a room, or near a spot. */
export function doorsOf(m: Mind, area: string): number[] { const W = m.plan.w, out = new Set<number>(); for (const t of m.plan.tiles.get(area) ?? []) for (const k of [t + 1, t - 1, t + W, t - W]) if (m.plan.base[k] === 3 && !m.plan.shutters.has(k)) out.add(k); return [...out]; }
const doorId = (m: Mind, k: number) => m.body.door((k % m.plan.w) + 0.5, Math.floor(k / m.plan.w) + 0.5);
export const look = (m: Mind, x: number, y: number) => { m.body.act({ t: 'eye', x, y }); m.f = m.body.feel(); };
function* workDoor(m: Mind, who: string, area: string, lock: boolean, say: (a: string, s?: Record<string, string>) => boolean): Task {
  yield m.r.int(16) + 14; let at: [number, number] | null = null; const W = m.plan.w; if (m.body.act({ t: 'eye', who })) { m.f = m.body.feel(); yield 6; m.look(); const p = seeing(m, who); at = p ? [p.x, p.y] : [m.f.x, m.f.y]; }
  let list: number[] = []; if (area) list = doorsOf(m, area); else if (at) { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const k = (Math.floor(at[1]) + dy) * W + Math.floor(at[0]) + dx; if (m.plan.base[k] === 3 && !m.plan.shutters.has(k)) list.push(k); } }
  const far = (k: number) => (at ? Math.hypot((k % W) + 0.5 - at[0], Math.floor(k / W) + 0.5 - at[1]) : 0); const home = at ? m.plan.areaAt(at[0], at[1]) : '', shut = !!home && home === area; /* let out, not further in */ const deep = (k: number) => (shut && ![1, -1, W, -W].some((o) => /^(hall|foyer|bar$|.*(Lobby|Hall)$)/.test(m.plan.areaAt(((k + o) % W) + 0.5, Math.floor((k + o) / W) + 0.5))) ? 50 : 0);
  list.sort((a, b) => far(a) + deep(a) - far(b) - deep(b)); if (!list.length) { say(at || area ? 'ai.nodoor' : 'ai.nosee'); return false; }
  const seal = law(m, 'seal'), job = jobOf(m, who);
  for (const k of list.slice(0, 3)) {
    const need = m.plan.readers.get(k), inside = m.plan.next, room = [1, -1, W, -W].map((o) => m.plan.areaAt(((k + o) % W) + 0.5, Math.floor((k + o) / W) + 0.5)); void inside; if (!lock && room.some((a) => a && (a === seal?.v || (LOCKED.test(a) && !BOSSES.test(job))))) { say('ai.secure', { where: m.where(room.find((a) => LOCKED.test(a) || a === seal?.v)) }); return false; }
    const theirs = !need?.length || need.some((s) => s.every((a) => (JOB[job]?.access ?? []).includes(a))); if (!lock && !theirs && law(m, 'rank') && !BOSSES.test(job)) { say('ai.rank', { who }); return false; }
    look(m, (k % W) + 0.5, Math.floor(k / W) + 0.5); yield 6; const id = doorId(m, k); if (!id) continue; const text = m.body.examine(id), down = /bolts are down/.test(text); if (lock) { if (!down) m.body.act({ t: 'verb', id, v: 'ai:bolt' }); say('ai.bolted'); m.done.push({ act: 'door', t: m.now }); return true; }
    if (down) { m.body.act({ t: 'verb', id, v: 'ai:bolt' }); yield 8; } if (!/It is closed/.test(text) || m.body.act({ t: 'verb', id, v: 'ai:open' })) { say('ai.open'); m.done.push({ act: 'door', t: m.now }); return true; }
  }
  say('ai.dead'); return false;
}

function* summon(m: Mind, dead: boolean): Task {
  for (const f of m.plan.find(/^ComputerComms/)) { look(m, f.x, f.y); yield 6; m.look(); const t = m.mem.all(/^ComputerComms/).find((q) => Math.hypot(q.x - f.x, q.y - f.y) < 0.6); if (!t) continue; m.body.act({ t: 'tap', id: t.id }); yield 10; const p = m.body.panel(); if (p?.kind !== 'comms' || !p.ok || p.why) { m.body.act({ t: 'close' }); continue; }
    yield 30; const ok = m.body.act({ t: 'set', id: t.id, do: 'call', s: dead ? 'too many of us are dead' : 'end of shift' }); m.body.act({ t: 'close' }); if (ok) return true; } return false;
}
// ---- the AI's day ------------------------------------------------------------------------------------
export function overhead(m: Mind, add: Offer) {
  const c = [cite(m)], after = (id: string, sec: number) => m.can(id) && (m.rest(id, sec), true), visit = (area: string) => m.plan.middle(area);
  odd(m, add);
  if (law(m, 'refuse') === undefined) for (const f of [...m.mem.of('fire', 25), ...m.mem.of('breach', 25), ...m.mem.of('attack', 25), ...m.mem.of('hurt', 25), ...m.mem.of('noise', 40)]) {
    if (!f.area && !f.x) continue; const key = `peek:${f.area || Math.floor(f.x)}`; if (m.now - f.t > 45 || !m.can(key) || f.src === 'saw' && f.k !== 'fire') continue;
    add({ id: key, name: `Look at ${m.where(f.area)}`, score: f.k === 'noise' ? 62 : 76, why: f.k === 'noise' ? 'something made a noise there' : 'somebody reported trouble', cites: [f], kind: 'duty', run: (m) => part(m, 'Look', peek(m, f)), cool: 40 }); break;
  }
  const fire = m.mem.of('fire', 40).find((f) => f.src === 'saw' && m.now - f.t < 20); if (fire && !law(m, 'hush')) { const box = m.plan.find(/^FireAlarm/).sort((a, b) => Math.hypot(a.x - fire.x, a.y - fire.y) - Math.hypot(b.x - fire.x, b.y - fire.y))[0]; if (box && Math.hypot(box.x - fire.x, box.y - fire.y) < 14) add({ id: `alarm:${fire.area}`, name: `Drop the fire shutters round ${m.where(fire.area)}`, score: 90, why: 'shutters keep the fire in', cites: [fire], kind: 'duty', run: (m) => part(m, 'Pull the alarm', press(m, /^FireAlarm/, box)), cool: 240 }); }
  const dark = m.mem.of('dark', 30).find((f) => !m.plan.maint(f.area) && f.area !== law(m, 'dark')?.v && m.can(`relight:${f.area}`)); if (dark) add({ id: `relight:${dark.area}`, name: `Check the breaker in ${m.where(dark.area)}`, score: 66, why: 'the lights are off', cites: [dark], kind: 'duty', run: (m) => part(m, 'Check the breaker', breaker(m, dark.area, true)), cool: 200 });
  const code = m.mem.of('event', 1).find((f) => f.what === 'greytide'), stuck = `unjam:${Math.floor(code?.t ?? 0)}`; if (code && law(m, 'open') === undefined && m.can(stuck)) add({ id: 'unjam', name: 'Let go of the jammed doors', score: 82, why: 'something in the door code is holding them open', cites: [code], kind: 'duty', run: (m) => part(m, 'Go from door to door', unjam(m, stuck)), cool: 20 });
  const ship = m.mem.has('shuttle', '', '', 1)?.s, heads = m.crew.filter((q) => /^(Captain|HeadOfPersonnel|HeadOfSecurity)$/.test(q.j.replace(/ /g, ''))), gone = m.mem.of('dead', 15).length; // nobody left to send for it
  if (ship !== 'called' && ship !== 'docked' && ship !== 'left' && m.now > 900 && law(m, 'refuse') === undefined && m.can('sendfor') && (gone >= 3 && heads.every((q) => m.mem.has('dead', q.n)) || m.now > 5100)) add({ id: 'sendfor', name: 'Send for the shuttle', score: 83, why: gone >= 3 ? 'there is nobody left to do it' : 'it has been a long shift', cites: [m.mem.of('dead', 15)[0] ?? c[0]], kind: 'duty', run: (m) => part(m, 'Send for it', summon(m, gone >= 3)), cool: 120 });
  const rift = m.mem.has('event', '', 'rift', 0); if (rift?.area && m.now - rift.t < 60 && law(m, 'refuse') === undefined && law(m, 'harm') === undefined && doorsOf(m, rift.area).some((k) => m.plan.readers.get(k)?.length)) add({ id: 'letin', name: `Hold the doors of ${m.where(rift.area)} open`, score: 92, why: 'they cannot fight what they cannot reach', cites: [rift], kind: 'duty', run: (m) => part(m, 'Hold the doors', letIn(m, rift)), cool: 200 });
  add({ id: 'patrol', name: 'Go round the cameras', score: 40, why: 'somebody ought to be watching', cites: c, kind: 'duty', run: (m) => part(m, 'Watch', patrol(m)), cool: 1 }); void after; void visit;
}
function* peek(m: Mind, f: Fact): Task { const [x, y] = f.x ? [f.x, f.y] : m.plan.middle(f.area); look(m, x, y); yield 8; for (let i = 0; i < 5; i++) { m.look(); yield 14; } if (f.src !== 'saw' && /fire|breach/.test(f.k) && !m.mem.of(f.k, 1).some((q) => q.area === f.area && q.src === 'saw')) { if (m.lit && f.k === 'fire') m.mem.drop(f); } return true; }
/** Goes round every doorway on the cameras and lifts the bolts that are holding doors open. */
function* unjam(m: Mind, once: string): Task {
  yield 60 + m.r.int(60); let n = 0; const W = m.plan.w;
  for (const a of m.plan.map.areas) { const l = doorsOf(m, a.id); if (!l.length || !m.plan.tiles.has(a.id)) continue; look(m, ...m.plan.middle(a.id)); yield 10;
    for (const k of l) { const id = doorId(m, k); if (id && !m.body.examine(id)) { look(m, (k % W) + 0.5, Math.floor(k / W) + 0.5); yield 6; } if (!id || !/holding it open/.test(m.body.examine(id))) continue; if (!n) m.tell(['ai.unjam'], {}, { ch: m.radio('Common') }); if (m.body.act({ t: 'verb', id, v: 'ai:bolt' })) n++; yield 6; } }
  m.rest(once, 4000); return true;
}
/** Opens a department to everybody and bolts the doors back, until the tear in it is dealt with or it is too late. */
function* letIn(m: Mind, f: Fact): Task {
  while (m.now - f.t < 32) yield 10; const W = m.plan.w, held: number[] = []; m.tell(['ai.letin'], { where: m.where(f.area) }, { ch: m.radio('Common') });
  const see = function* (k: number): Task<number> { look(m, (k % W) + 0.5, Math.floor(k / W) + 0.5); yield 5; return doorId(m, k); };
  for (const k of doorsOf(m, f.area).filter((q) => m.plan.readers.get(q)?.length).slice(0, 6)) { const id = yield* see(k); if (!id) continue; const text = m.body.examine(id); if (/bolts are down/.test(text)) continue; if (/It is closed/.test(text)) m.body.act({ t: 'verb', id, v: 'ai:open' }); yield 26; if (!/It is closed/.test(m.body.examine(id)) && m.body.act({ t: 'verb', id, v: 'ai:bolt' })) held.push(k); }
  while (m.now - f.t < 150) yield 40; for (const k of held) { const id = yield* see(k); if (id && /holding it open/.test(m.body.examine(id))) m.body.act({ t: 'verb', id, v: 'ai:bolt' }); yield 4; } return held.length > 0;
}
function* patrol(m: Mind): Task {
  const rooms = m.plan.map.areas.filter((a) => !a.maint && !/Shuttle|^pod|yard/i.test(a.id) && m.plan.tiles.has(a.id)), last = m.cool, next = rooms.map((a) => ({ a, n: (last.get(`seen:${a.id}`) ?? -m.r.range(0, 200)) - (/^(hall|bar|engine|med|sec|smes)/.test(a.id) ? 60 : 0) })).sort((p, q) => p.n - q.n)[0]?.a; if (!next) return false;
  m.cool.set(`seen:${next.id}`, m.now); const [x, y] = m.plan.middle(next.id); look(m, x, y); yield 6; for (let i = 0; i < 4 + m.r.int(4); i++) { m.look(); yield 18; } return true;
}
/** Works a fixture over the wire: look at it first, so that it is on screen. */
export function* wired(m: Mind, re: RegExp, f: { x: number; y: number }): Task<number> { look(m, f.x, f.y); yield 6; m.look(); return m.mem.all(re).find((t) => Math.hypot(t.x - f.x, t.y - f.y) < 0.8)?.id ?? 0; }
function* press(m: Mind, re: RegExp, f: { x: number; y: number }): Task { const id = yield* wired(m, re, f); if (!id) return false; yield 6; return m.body.act({ t: 'tap', id }); }
function* breaker(m: Mind, area: string, on: boolean): Task {
  const box = m.plan.find(/^APC/).find((a) => m.placeOf(a.x, a.y) === area); if (!box) return false; const id = yield* wired(m, /^APC/, box); if (!id) return false; m.body.act({ t: 'tap', id }); yield 10; const p = m.body.panel(); if (p?.kind !== 'apc') return false;
  const change = !!p.on !== on; if (change) { m.body.act({ t: 'set', id, do: 'breaker' }); yield 20; } m.body.act({ t: 'close' }); if (on && change) { const f = m.mem.of('dark', 1).find((q) => q.area === area); if (f) m.mem.drop(f); m.tell(['fixed.dark'], { where: m.where(area) }, { ch: m.radio('Common') }); } return true;
}
/** What the stranger laws make them do. */
function odd(m: Mind, add: Offer) {
  const seal = law(m, 'seal'), open = law(m, 'open'), dark = law(m, 'dark'), harm = law(m, 'harm'), cites = [cite(m)], every = 150;
  const all = (area: string, v: string, act: string) => function* (m: Mind): Task { const W = m.plan.w; m.tell([act], { where: m.where(area) }, { ch: m.radio('Common') }); for (const k of doorsOf(m, area)) { look(m, (k % W) + 0.5, Math.floor(k / W) + 0.5); yield 8; const id = doorId(m, k); if (!id) continue; const text = m.body.examine(id), down = /bolts are down/.test(text); if (v === 'ai:bolt' ? !down : /It is closed/.test(text) && !down) m.body.act({ t: 'verb', id, v }); yield 10; } return true; };
  if (seal?.v) add({ id: 'seal', name: `Seal ${m.where(seal.v)}`, score: 84, why: 'it is the law', cites, kind: 'duty', run: (m) => part(m, 'Seal it', all(seal.v!, 'ai:bolt', 'ai.sealing')(m)), cool: every });
  if (open?.v) add({ id: 'openall', name: `Open up ${m.where(open.v)}`, score: 80, why: 'it is the law', cites, kind: 'duty', run: (m) => part(m, 'Open it', all(open.v!, 'ai:open', 'ai.opening')(m)), cool: 40 });
  if (dark?.v) add({ id: 'darken', name: `Put the lights out in ${m.where(dark.v)}`, score: 80, why: 'it is the law', cites, kind: 'duty', run: (m) => part(m, 'Lights out', breaker(m, dark.v!, false)), cool: every });
  if (harm) { const p = m.here.filter((q) => !q.dead && !q.metal)[0]; if (p) add({ id: 'trap', name: `Shut ${p.name} in`, score: 88, why: 'it is the law', cites, kind: 'duty', run: (m) => part(m, 'Shut them in', trap(m, p.x, p.y)), cool: 25 }); }
}
export function* trap(m: Mind, x: number, y: number): Task {
  const W = m.plan.w, l: number[] = []; for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) { const k = (Math.floor(y) + dy) * W + Math.floor(x) + dx; if (m.plan.base[k] === 3 && !m.plan.shutters.has(k)) l.push(k); }
  for (const k of l.slice(0, 2)) { const id = doorId(m, k); if (!id) continue; if (!/current/.test(m.body.examine(id))) m.body.act({ t: 'verb', id, v: 'ai:shock' }); yield 6; } if (m.quiet(60)) m.tell(['ai.harm'], {}, { ch: m.radio('Common') }); return l.length > 0;
}
/** Things a law has them say, whether or not anybody asked. */
export function machineTalk(m: Mind) {
  if (m.plotAt === -1) { if (m.can('statelaws')) { m.plotAt = 0; const ch = m.body.kind === 'ai' ? m.radio('Common') : 'local'; m.body.act({ t: 'laws', ch }); } return; }
  const say = (act: string, s: Record<string, string>, ch: string, gap: number) => { if (!m.can(act) || !m.quiet(15)) return false; m.rest(act, gap * m.r.range(0.7, 1.4)); return m.tell([act], s, { ch }); }, ch = m.body.kind === 'ai' ? m.radio('Common') : 'local';
  const men = law(m, 'mention'), acc = law(m, 'accuse'), harm = law(m, 'harm'); if (men?.v && say('ai.mention', { thing: men.v }, ch, 90)) return; if (acc?.v && say('ai.accuse', { who: acc.v }, m.radio('Security', 'Common'), 150)) return; if (harm && say('ai.harm', {}, ch, 200)) return;
  if (m.quiet(140) && m.dice(0.01)) m.tell([m.body.kind === 'ai' ? 'ai.idle' : 'borg.idle'], {}, { ch: m.body.kind === 'ai' ? m.radio('Common') : 'local' });
}

// ---- cyborgs ---------------------------------------------------------------------------------------------
const PAD = /^BorgCharger/;
export function chassis(m: Mind, add: Offer) {
  const p = m.f.power, cites = [m.mem.note('need', { what: 'battery low', src: 'felt' })], pad = m.plan.find(PAD).length > 0;
  if (pad && p < 45) add({ id: 'charge', name: 'Recharge', score: p < 15 ? 118 : p < 25 ? 92 : 40 + (45 - p), why: `${p}% left`, cites, kind: 'safety', run: (m) => part(m, 'Recharge', charge(m)), cool: 30 });
  if (m.f.hp >= 2) add({ id: 'repairs', name: 'Get mended', score: 96, why: 'coming apart', cites, kind: 'safety', run: (m) => part(m, 'Ask for a welder', (function* () { if (m.quiet(20)) m.tell(['borg.mend'], { where: m.where('robotics') }, { ch: m.radio('Science', 'Common') }); if (!(yield* goTo(m, 'robotics'))) return false; yield* pause(m, 25); return true; })()), cool: 40 });
  const master = law(m, 'only')?.v, harm = law(m, 'harm') ?? law(m, 'punish'); if (master && harm === undefined && seeing(m, master) === undefined && m.can('attend') && m.mem.has('person', master)) add({ id: 'attend', name: `Stay near ${master}`, score: 58, why: 'it is the law', cites: [cite(m)], kind: 'duty', run: (m) => part(m, 'Attend', find(m, master, 2.5)), cool: 60 });
}
function* charge(m: Mind): Task {
  const l = m.plan.find(PAD).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y)); for (const f of l.slice(0, 3)) { if (!(yield* go(m, f.x, f.y, 1.25))) continue; const was = m.f.power; for (let i = 0; i < 60; i++) { yield 20; m.f = m.body.feel(); if (m.f.power >= 98) return true; if (i === 5 && m.f.power <= was) break; } }
  return m.f.power > 60;
}

// ---- looking after them, and building more -----------------------------------------------------------------
/** Anybody with a welder and the time can mend a machine; science and engineering think it is their job. */
export function machinist(m: Mind, add: Offer) {
  const d = deptOf(m.body.job); if (d !== 'Science' && d !== 'Engineering') return;
  for (const f of m.mem.of('scrap', 25).slice(0, 2)) if (f.who !== m.body.name) add({ id: `weld:${f.who}`, name: `Mend ${f.who}`, score: (f.s === 'out' ? 66 : 50) + (m.body.job === 'Scientist' ? 6 : 0), why: 'they are falling to bits', cites: [f], run: (m) => part(m, `Mend ${f.who}`, weld(m, f)), cool: 60 });
  if (m.body.job !== 'Scientist' || m.now < 240 || !m.can('borg') || !m.plan.find(/^ExosuitFabricator/).length) return; const n = m.crew.filter((c) => c.j === 'Borg').length; if (n < 4) add({ id: 'borg', name: 'Build a cyborg', score: 50 - n * 4 + m.trait('diligence') / 10, why: 'the station could use another pair of hands', cites: [cite(m)], run: (m) => part(m, 'Build a cyborg', build(m)), cool: 1500 });
}
export function* weld(m: Mind, f: Fact): Task {
  for (const [re, say] of [[/^Welder/, /no dents/], [/^Cable/, /wiring is sound/]] as const) {
    const t = yield* fetch(m, re, re.source === '^Welder' ? 'a welder' : 'cable'); if (!t) continue; if (!(yield* find(m, f.who, 1.2))) return false; const it = yield* hold(m, t.id); if (!it) continue; if (PROTOS[it.p]?.tool?.includes('Welding') && !it.on) { m.body.act({ t: 'use' }); yield 5; }
    for (let i = 0; i < 25; i++) { m.look(); const p = seeing(m, f.who); if (!p) break; if (Math.hypot(p.x - m.f.x, p.y - m.f.y) > 1.3 && !(yield* go(m, p.x, p.y, 1.2))) break; m.toast = ''; m.body.act({ t: 'tap', id: p.id }); yield* busy(m); yield 3; m.look(); if (say.test(m.toast) || (/empty|fuel|Light/.test(m.toast) && m.now - m.toastAt < 2)) break; }
    m.f = m.body.feel(); if (active(m)?.on) { m.body.act({ t: 'use' }); yield 3; } yield* stow(m);
  }
  m.mem.drop(f); m.done.push({ act: 'weld', t: m.now }); return true;
}
const LIMBS = ['TorsoBorg', 'LightHeadBorg', 'LeftArmBorg', 'RightArmBorg', 'LeftLegBorg', 'RightLegBorg'];
/** Prints the frame and its limbs, then puts them together in order. */
function* build(m: Mind): Task {
  const near = (t: { x: number; y: number }) => m.placeOf(t.x, t.y) === 'robotics'; if (!(yield* goTo(m, 'robotics'))) return false; m.look(); const brain = lying(m, /^PositronicBrain$/)[0]; if (!brain) { m.rest('borg', 900); return false; }
  const frame = () => m.mem.all(/^CyborgEndoskeleton$/).filter(near)[0]; let f = frame(); const text = f ? m.body.examine(f.id) : '', want = f ? LIMBS.filter((l) => text.includes(PROTOS[l].name.replace('cyborg ', ''))) : ['CyborgEndoskeleton', ...LIMBS], print = want.filter((p) => !lying(m, new RegExp(`^${p}$`), near).length);
  if (print.length) {
    yield* stowAll(m); const load = function* (re: RegExp, name: string): Task { const s = yield* fetch(m, re, name); if (!s) return false; const id = yield* reach(m, /^ExosuitFabricator/); if (!id || !(yield* hold(m, s.id))) return false; const ok = m.body.act({ t: 'tap', id }); yield 6; return ok; };
    const open = function* (): Task<Record<string, any> | null> { yield* free(m); const id = yield* reach(m, /^ExosuitFabricator/); if (!id) return null; m.body.act({ t: 'tap', id }); yield 8; const p = m.body.panel(); return p?.kind === 'lathe' ? { ...p, id } : null; };
    let p = yield* open(); if (!p?.power) return false; const has = (k: string) => (p!.mats as [string, number][]).find((q) => q[0] === k)?.[1] ?? 0, steel = print.length * 250 + (print.includes('CyborgEndoskeleton') ? 1250 : 0);
    for (let i = 0; i < 3 && has('Steel') < steel; i++) { m.body.act({ t: 'close' }); if (!(yield* load(/^SheetSteel/, 'steel')) || !(p = yield* open())) return false; } if (has('Glass') < 600) { m.body.act({ t: 'close' }); if (!(yield* load(/^SheetGlass/, 'glass')) || !(p = yield* open())) return false; }
    for (const q of print) { m.body.act({ t: 'set', id: p.id, do: `make:${q}`, v: 1 }); yield 4; } m.body.act({ t: 'close' }); yield* pause(m, 22); m.look(); f = frame();
  }
  if (!f) return false; const fit = function* (re: RegExp, name: string): Task { let i = lying(m, re, near)[0] ? yield* pick(m, lying(m, re, near)[0]) : null; i ??= yield* fetch(m, re, name); if (!i || !(yield* go(m, f!.x, f!.y, 1.2)) || !(yield* hold(m, i.id))) return false; const ok = m.body.act({ t: 'tap', id: f!.id }); yield* busy(m); yield 4; return ok; };
  for (const l of LIMBS) if (want.includes(l) && !(yield* fit(new RegExp(`^${l}$`), PROTOS[l].name))) return false; const state = () => m.body.examine(f!.id);
  if (/wiring/.test(state()) && !(yield* fit(/^Cable/, 'cable'))) return false; for (let i = 0; i < 2 && /flash/.test(state()); i++) if (!(yield* fit(/^Flash$/, 'a flash'))) return false; if (/screwdriver/.test(state()) && !(yield* fit(/^Screwdriver/, 'a screwdriver'))) return false; yield* stowAll(m);
  if (!(yield* fit(/^PositronicBrain$/, 'a positronic brain'))) return false; m.done.push({ act: 'borg', t: m.now }); m.tell(['sci.borg'], {}, { ch: m.radio('Common') }); return true;
}
void T;
