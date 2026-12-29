// The Undersigned in the open: operatives with a boat, the bomb, the disk it needs, and how that
// ends. Numbers from SS14's nuclear operative rule and its NukeComponent; words are ours.
import data from '../content/ours/raid.json' with { type: 'json' };
import looks from '../content/ours/looks.json' with { type: 'json' };
import { IS_DEAD, begin, hurtBody } from './life.ts';
import { LEVELS } from './office.ts';
import { Rng } from './rng.ts';
import type { Round } from './round.ts';
import { haul } from './round.ts';
import { letGo } from './systems.ts';
import { DOOR } from './world.ts';
import type { Eid, Ent, Look, World } from './world.ts';

const B = data.bomb, W = data.war;
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));
export interface Nuke { code: string; ok: boolean; armed: boolean; left: number; cool: number; fixed: boolean; wait: number }
/** A boat that ties up: where it is, when that changes, and until when it is held back. */
export interface Craft { boat: 'away' | 'going' | 'docked' | 'leaving'; due: number; hold: number }
/** `boat` is where theirs is. `end` is how it finished, once that is settled. */
export interface Raid extends Craft { lone: boolean; war: number; noShuttle: number; blast: { x: number; y: number; n: number; how: 'boom' | 'own' | 'space' } | null; end: '' | 'boom' | 'own' | 'space' | 'armed'; beaten: boolean }

const bombs = (w: World) => [...w.nukes].map((i) => w.get(i)!).filter(Boolean);
export const diskOf = (w: World): Ent | undefined => { const e = w.get(w.disk); if (e) return e; for (const q of w.ents.values()) if (q.p === 'NukeDisk') { w.disk = q.id; return q; } return undefined; };
/** Every bomb gets a code of its own, and the paper on the boat gets one of them. */
export function codes(w: World, seed: number) {
  const g = new Rng(seed ^ 0x51c3a7f); for (const e of w.ents.values()) if (e.p === 'NuclearBomb') { e.nuke = { code: Array.from({ length: B.digits }, () => g.int(10)).join(''), ok: false, armed: false, left: B.time, cool: 0, fixed: !onBoat(w, e), wait: 0 }; w.nukes.add(e.id); }
}
const cell = (w: World, e: Ent) => w.at(Math.floor(e.x), Math.floor(e.y));
export const onBoat = (w: World, e: Ent) => { const o = w.owner(e); return !!w.map.raid && w.map.area[cell(w, o)] === w.map.raid.area; };
const alive = (w: World, i: Eid) => { const e = w.get(i); return !!e?.body && e.body.life.state !== IS_DEAD && !e.body.life.zombie; };
export const operatives = (r: Round) => [...r.teams.values()].filter((t) => t.k === 'raider');

/** Where there is room to stand on their boat. Whatever has been growing in it is swept out first. */
export function berths(w: World): number[] {
  const m = w.map.raid!, own = m.cells.filter((k) => w.map.area[k] === m.area && !w.wall[k]), on = (k: number) => [...w.on(k % w.w, Math.floor(k / w.w))].map((i) => w.get(i)!);
  for (const k of own) for (const e of on(k)) if (w.vines.get(k) === e.id) { w.vines.delete(k); w.remove(e); } const free = own.filter((k) => !on(k).some((e) => e.body || (!e.def.item && !e.def.seat))); return free.length >= 8 ? free : own.filter((k) => !w.blocked(k % w.w, Math.floor(k / w.w)));
}

// ---- who they are ------------------------------------------------------------------------------
/** Brings the team, or one person on their own. False when the station has nowhere for their boat to go. */
export function muster(r: Round, lone = false): boolean {
  const w = r.w, m = w.map.raid; if (!m || r.raid || r.hive || r.loot) return false; const g = r.rng, n = w.crew().filter((e) => e.body!.life.state !== IS_DEAD).length;
  const jobs = lone ? ['Operative'] : ['OperativeLeader', 'OperativeMedic', ...Array(Math.max(1, Math.min(data.most, Math.floor(n / data.each)))).fill('Operative')], picks = lone ? [] : r.choose(jobs.length, 'nukeops');
  r.raid = { lone, boat: 'away', due: 0, war: 0, hold: 0, noShuttle: 0, blast: null, end: '', beaten: false };
  const own = bombs(w).find((e) => onBoat(w, e)), theirs = bombs(w).find((e) => !onBoat(w, e)), use = lone && theirs ? theirs : own; if (use === theirs && own) w.remove(own);
  const paper = [...w.ents.values()].find((e) => e.p === 'NukeCodePaper' && onBoat(w, e)); if (paper && use) paper.text = fill(data.say.paper, { code: use.nuke!.code, which: use === own ? 'bomb aboard' : 'bomb in the station vault' });
  const deck = berths(w), names = g.shuffle([...data.names]);
  jobs.forEach((job, i) => {
    const k = deck.splice(g.int(deck.length), 1)[0], body = g.chance(0.5) ? 'm' as const : 'f' as const, look: Look = { body, skin: g.pick(looks.skin), hair: g.pick(body === 'm' ? looks.hair_m : looks.hair_f), hairColor: g.pick(looks.hairColor), beard: '', eyes: g.pick(looks.eyes) };
    const e = w.spawnBody(`${data.titles[job as keyof typeof data.titles]} ${names[i]}`, job, look, (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5); e.body!.guest = true;
    r.roles.set(e.id, { id: e.id, name: e.body!.name, job, tc: lone ? data.loneCrystals : data.crystals, goals: [], words: [], bought: [], stock: {}, tally: {}, at: r.now, k: 'ops' }); r.join(e, 'raider', true); w.happenings.push({ k: 'draft', from: picks[i]?.id ?? 0, to: e.id });
  });
  bolt(w, 'shut'); r.moment(lone ? 'A lone operative was sent to the station.' : 'The Undersigned sent a team.', true); return true;
}
/** What they are told, which depends on whose bomb they are to use. */
export const orders = (r: Round) => { const s = data.say; if (!r.raid?.lone) return s.raider; return bombs(r.w).some((e) => e.nuke!.fixed && !onBoat(r.w, e)) && !bombs(r.w).some((e) => onBoat(r.w, e)) ? s.lone : s.loneBomb; };

// ---- the boat ----------------------------------------------------------------------------------
const doors = (w: World) => { const m = w.map.raid!, at = (k: number) => w.doorAt(k % w.w, Math.floor(k / w.w)); return [at(m.gate), at(m.ship + (w.raidIn ? m.off : 0))]; };
export function bolt(w: World, how: 'open' | 'shut') { for (const d of doors(w)) if (d) { if (how === 'shut') for (const e of w.doorway(d)) if (e.body || e.def.item) { const m = w.map.raid!, inn = d === doors(w)[0] ? m.in : m.ship + (w.raidIn ? m.off : 0) + [w.w, -w.w, 1, -1][m.d]; w.moveTo(e, (inn % w.w) + 0.5, Math.floor(inn / w.w) + 0.5); } d.bolt = how; d.welded = false; d.door!.state = how === 'open' ? DOOR.open : DOOR.closed; d.door!.until = 0; w.refreshSolid(d); w.touch(d); } }
export function sail(r: Round, q: Craft, say = ['Their boat tied up at the ', 'The Undersigned cast off.']) {
  const w = r.w, m = w.map.raid!; if (!q.due || r.now < q.due) return; q.due = 0; const x = (m.ship + m.off) % w.w, y = Math.floor((m.ship + m.off) / w.w);
  if (q.boat === 'going') { haul(w, true, m); q.boat = 'docked'; bolt(w, 'open'); w.sound('ftl_end', x, y, 0.8, 14); r.moment(say[0] + m.at + '.', true); }
  else if (q.boat === 'leaving') { bolt(w, 'shut'); haul(w, false, m); q.boat = 'away'; w.sound('ftl_start', x, y, 0.8, 14); r.moment(say[1]); }
}
export function helmPanel(w: World, e: Ent): object | null {
  if (e.p !== 'ComputerShuttleSyndie') return null; const r = w.round, q = r?.raid ?? r?.hive ?? r?.loot; if (!r || !q) return { kind: 'helm', at: 'away', left: 0, hold: 0 };
  return { kind: 'helm', at: q.boat, left: q.due ? Math.max(0, Math.ceil(q.due - r.now)) : 0, hold: Math.max(0, Math.ceil(q.hold - r.now)), to: w.map.raid?.at ?? '', ...(r.hive && { hive: 1 }), ...(!r.raid && !r.hive && r.loot && { n: 'Helm', loot: r.loot.got, goal: r.loot.goal }) };
}
export function helmRun(w: World, a: Ent, t: Ent, what: string): boolean | null {
  if (t.p !== 'ComputerShuttleSyndie' || what !== 'go') return null; const r = w.round, q = r?.raid ?? r?.hive ?? r?.loot, no = (s: string) => { w.tell(a.id, s, 'warn'); w.sound('deny', t.x, t.y, 0.4); return false; }; if (!r || !q) return false;
  if (r.teams.get(a.id)?.k !== (r.raid ? 'raider' : r.hive ? 'xeno' : 'pirate')) return no('It asks for a password.'); if (q.due) return no('Already under way.'); if (q.hold > r.now) return no(`You gave them your word. ${Math.ceil((q.hold - r.now) / 60)} more minutes.`);
  if (q.boat === 'docked' || q.boat === 'away') { q.boat = q.boat === 'away' ? 'going' : 'leaving'; q.due = r.now + (q.boat === 'going' ? data.travel : 10); w.sound('ftl_start', t.x, t.y, 0.8, 10); w.log(a.id, q.boat === 'going' ? 'launched the boat' : 'cast off'); w.touch(t); return true; } return false;
}

// ---- war ---------------------------------------------------------------------------------------
export function warPanel(w: World, e: Ent): object | null { if (e.p !== 'NukeOpsDeclarationOfWar') return null; const r = w.round; return { kind: 'war', why: r ? warProblem(r) : 'Nobody answers.', extra: W.crystals, min: Math.round((W.wait * (r?.scale ?? 1)) / 60), text: data.say.warText }; }
export const warProblem = (r: Round) => { const q = r.raid; return !q ? 'Nobody answers.' : q.war ? 'War has been declared.' : q.lone || operatives(r).length < W.least ? 'There are too few of you for a war.' : q.boat !== 'away' || q.due ? 'Too late. They will find out soon enough.' : ''; };
export function warRun(w: World, a: Ent, t: Ent, what: string, s: string): boolean | null {
  if (t.p !== 'NukeOpsDeclarationOfWar' || what !== 'war') return null; const r = w.round; if (!r) return false; const no = r.teams.get(a.id)?.k !== 'raider' ? 'Nobody answers.' : warProblem(r); if (no) { w.tell(a.id, no, 'warn'); return false; }
  const q = r.raid!; q.war = r.now; q.hold = r.now + W.wait * r.scale; q.noShuttle = r.now + W.noShuttle * r.scale; for (const o of operatives(r)) { const l = r.roles.get(o.id); if (l) l.tc += W.crystals; }
  w.announce('Declaration of war', fill(data.say.war, { text: s || data.say.warText, min: Math.round((W.wait * r.scale) / 60) }), 'bad', 'war'); r.moment('The Undersigned declared war.', true); w.log(a.id, 'declared war'); return true;
}

// ---- the bomb ------------------------------------------------------------------------------------
/** Solid floor within five tiles on every side. */
const footing = (w: World, e: Ent) => { const cx = Math.floor(e.x), cy = Math.floor(e.y); for (let y = -B.clear; y <= B.clear; y++) for (let x = -B.clear; x <= B.clear; x++) if (Math.hypot(x, y) <= B.clear && (!w.inside(cx + x, cy + y) || (!w.floor[w.at(cx + x, cy + y)] && !w.wall[w.at(cx + x, cy + y)]))) return false; return true; };
/** Tapping it with the disk in hand puts the disk in; anything else opens its keypad. */
export function useBomb(w: World, a: Ent, t: Ent, held?: Ent): boolean | null {
  if (!t.nuke) return null; if (held?.p === 'NukeDisk' && !t.items?.length) { t.items ??= []; w.put(held, t, 'store'); w.disk = held.id; a.body!.invVer++; a.body!.lookVer++; w.sound('id_insert', t.x, t.y, 0.7, 8); w.log(a.id, 'put the disk in the bomb'); }
  a.body!.ui = t.id; w.sound('click', t.x, t.y, 0.4, 4); w.touch(t); return true;
}
export function bombPanel(w: World, e: Ent): object | null {
  const n = e.nuke; if (!n) return null; return { kind: 'bomb', disk: e.items?.length ? 1 : 0, ok: n.ok ? 1 : 0, armed: n.armed ? 1 : 0, left: Math.ceil(n.left), fixed: n.fixed ? 1 : 0, cool: Math.max(0, Math.ceil(n.cool - w.seconds)), sec: B.disarm };
}
export function bombRun(w: World, a: Ent, t: Ent, what: string, v: number, s: string): boolean | null {
  const n = t.nuke; if (!n) return null; const no = (x: string) => { w.tell(a.id, x, 'warn'); w.sound('deny', t.x, t.y, 0.5, 6); return false; }, ok = (x: string, l: string) => { w.sound(x, t.x, t.y, 0.6, 8); w.log(a.id, l); w.touch(t); return true; }, disk = w.get(t.items?.[0] ?? 0);
  if (what === 'disarm') { if (!n.armed) return false; w.tell(a.id, 'You start pulling at its insides.'); return begin(w, a, 'Disarming the bomb', B.disarm, () => { if (n.armed) disarm(w, t, a); }, t.id, 'screwdriver', true); }
  if (n.armed) return no('It is locked. All it will take now is disarming.');
  if (what === 'eject') { if (!disk) return false; n.ok = false; const h = a.body!.hands.findIndex((q) => !q); if (h < 0) w.toFloor(disk, a.x, a.y); else w.put(disk, a, `hand${h}`); a.body!.invVer++; a.body!.lookVer++; return ok('id_insert', 'took the disk out of the bomb'); }
  if (!disk) return no('It wants the disk.');
  if (what === 'code') { if (n.wait > w.seconds) return no('One moment.'); n.wait = w.seconds + 2; if (s !== n.code) { n.ok = false; w.touch(t); return no('Wrong code.'); } n.ok = true; return ok('beep', 'entered the code'); }
  if (!n.ok) return no('It wants the code.');
  if (what === 'fix') { if (!n.fixed && !footing(w, t)) return no(`It needs solid floor for ${B.clear} metres on every side.`); n.fixed = !n.fixed; if (n.fixed) { if (t.pulledBy) { const p = w.get(t.pulledBy); if (p) letGo(w, p); } w.moveTo(t, Math.floor(t.x) + 0.5, Math.floor(t.y) + 0.5); } return ok('ratchet', n.fixed ? 'bolted the bomb down' : 'unbolted the bomb'); }
  if (what === 'time' && Number.isFinite(v)) { n.left = Math.max(B.least, Math.min(B.most, Math.round(v))); return ok('click', 'set the timer'); }
  if (what === 'arm') {
    if (!n.fixed) return no('Bolt it to the floor first.'); if (n.cool > w.seconds) return no('It is still resetting.'); n.armed = true; t.on = true; const r = w.round, where = w.areaAt(t.x, t.y), min = Math.floor(n.left / 60), sec = Math.round(n.left % 60);
    w.alert = 'delta'; w.announce('Self-destruct', fill(data.say.armed, { where: where?.name ?? 'dark outside', time: `${min} minute${min === 1 ? '' : 's'}${sec ? ` ${sec} seconds` : ''}` }), 'bad', 'bomb', where?.id); r?.moment(`${a.body!.name} armed the bomb in the ${where?.name ?? 'dark'}.`, true); w.sound('alarm', t.x, t.y, 1, 30); return ok('beep', 'armed the bomb');
  }
  return false;
}
function disarm(w: World, t: Ent, a: Ent) {
  const n = t.nuke!; n.armed = false; t.on = false; n.left = Math.max(B.least, n.left); n.cool = w.seconds + B.cool; w.touch(t); if (w.alert === 'delta') { w.alert = 'green'; w.announce(`Alert level ${LEVELS.green.name}`, data.say.disarmed, 'info', 'bombOff'); } w.round?.moment(`${a.body!.name} disarmed the bomb.`, true); w.round?.count('defused', a.id); w.sound('beep', t.x, t.y, 0.8, 12); w.log(a.id, 'disarmed the bomb');
}

/** Once a second. */
export function raidTick(r: Round) {
  const w = r.w, q = r.raid;
  for (const e of bombs(w)) { const n = e.nuke!; if (!n.armed) continue; n.left--; w.touch(e); if (n.left <= B.alarm) w.sound('nuke_alarm', e.x, e.y, 1, 40); else w.sound('beep', e.x, e.y, 0.5, 10); if (n.left <= 0) { n.armed = false; go(r, e); } }
  if (q?.blast) return wave(r); if (!q) return; if (q.due) sail(r, q);
  if (!q.beaten && !operatives(r).some((t) => alive(w, t.id)) && !bombs(w).some((e) => e.nuke!.armed)) {
    q.beaten = true; r.moment('The last of the operatives fell.', true);
    if (!q.lone) { q.noShuttle = 0; r.call('', '', { trip: data.trip, say: data.say.over, note: 'With the operatives dead, Head Office sent a shuttle.' }); }
  }
}
function go(r: Round, e: Ent) {
  const w = r.w, m = w.map, k = cell(w, e), a = m.areas[m.area[k] - 1]?.id; r.raid ??= { lone: true, boat: 'away', due: 0, war: 0, hold: 0, noShuttle: 0, blast: null, end: '', beaten: false };
  r.raid.blast = { x: e.x, y: e.y, n: 0, how: a === 'raider' ? 'own' : a ? 'boom' : 'space' }; r.moment('The bomb went off.', true); w.remove(e);
}
const RING = 9;
/** It goes outwards a ring at a time, and when it has gone far enough there is nobody left to play on. */
function wave(r: Round) {
  const w = r.w, b = r.raid!.blast!, from = b.n * RING, to = from + RING; b.n++; w.sound('explosion', b.x, b.y, 1, 200); w.happenings.push({ k: 'boom', x: b.x, y: b.y, r: to }); for (const i of w.bodies) { const e = w.get(i)!; if (Math.hypot(e.x - b.x, e.y - b.y) < to + 14) w.happenings.push({ k: 'glare', x: e.x, y: e.y }); }
  const cx = Math.floor(b.x), cy = Math.floor(b.y); if (b.n <= 3) for (let y = cy - to; y <= cy + to; y++) for (let x = cx - to; x <= cx + to; x++) {
    const d = Math.hypot(x - cx, y - cy); if (d < from || d >= to || !w.inside(x, y)) continue; const k = w.at(x, y); if ((!w.floor[k] && !w.wall[k]) || w.wallId(k) === 'Void') continue;
    for (const i of [...w.on(x, y)]) { const e = w.get(i); if (e && !e.body && !e.def.item && e.p !== 'NukeDisk') w.remove(e); } w.setTile(k, { wall: null, grille: 0, under: 0, floor: w.rng.chance(0.25) ? 'Lattice' : null });
  }
  const safe = (e: Ent) => (b.how === 'boom' ? (onBoat(w, e) && !w.raidIn) || (r.ship === 'flight' && r.aboard(e)) : Math.hypot(e.x - b.x, e.y - b.y) > 27 || (onBoat(w, e) ? b.how !== 'own' && !w.raidIn : false));
  for (const set of [w.bodies, w.beasts]) for (const i of [...set]) { const e = w.get(i); if (e && e.body!.life.state !== IS_DEAD && !safe(e) && (b.n > 3 || Math.hypot(e.x - b.x, e.y - b.y) < to)) hurtBody(w, e, { Blunt: 400, Heat: 400 }); }
  if (b.n > 4) { r.raid!.end = b.how; r.raid!.blast = null; r.finish(); }
}

// ---- how it ended --------------------------------------------------------------------------------
export function raidOutcome(r: Round): { head: string; text: string } {
  const w = r.w, q = r.raid!, E = data.end, ops = operatives(r), left = ops.filter((t) => alive(w, t.id)).length, d = diskOf(w), gone = !!d && r.aboard(w.owner(d));
  const how = q.end || (bombs(w).some((e) => e.nuke!.armed) ? 'armed' : !left ? 'dead' : gone ? 'disk' : 'fled'); const [head, text] = E[how as keyof typeof E]; return { head, text: q.lone ? text : `${text} ${left} of ${ops.length} operatives lived.` };
}
/** Which way, and roughly how far, the disk is: what the needle says. Null when it points at nothing. */
export function needle(w: World, a: Ent): { a: number; d: 0 | 1 | 2 | 3 } | null {
  const it = a.body!.hands.concat(Object.values(a.body!.slots)).map((i) => w.get(i)).find((q) => q?.on && /^Pinpointer.*Nuclear/.test(q.p)); if (!it) return null; const d = diskOf(w); if (!d) return null;
  const o = w.owner(d), x = o.x - a.x, y = o.y - a.y, n = Math.hypot(x, y); return { a: Math.round(Math.atan2(y, x) / (Math.PI / 8)) * (Math.PI / 8), d: n <= 1.5 ? 0 : n <= 8 ? 1 : n <= 16 ? 2 : 3 };
}
