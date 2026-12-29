// Circles on the floor: the cult that wakes what is under the station, and the one person who reads
// what should have stayed shut. Both use the same buttons as every other gift. Built from how such
// roles behave; the numbers are ours and live in content/ours/rites.json.
import data from '../content/ours/rites.json' with { type: 'json' };
import gifts from '../content/ours/visitors.json' with { type: 'json' };
import { JOB } from './content.ts';
import type { GiftDef } from './gifts.ts';
import { endow, teach } from './gifts.ts';
import { clearLine } from './actions.ts';
import { spawnBeast } from './beasts.ts';
import { morph } from './morph.ts';
import { BLOOD, IS_DEAD, begin, heal, hurtBody, wounds } from './life.ts';
import { letGo } from './systems.ts';
import { hurtThing } from './combat.ts';
import { loose } from './crime.ts';
import { LEVELS } from './office.ts';
import { onBoat } from './ops.ts';
import { shielded } from './revolt.ts';
import type { Goal, Round } from './round.ts';
import { cast } from './visitors.ts';
import type { Eid, Ent, World } from './world.ts';

const C = data.cult, R = data.reader, S = data.say;
const CULT = ['stupor', 'offerrune', 'doorrune', 'greatrune'], READ = ['grasp', 'reach', 'ashring', 'ashstep', 'knit', 'embers', 'lastpage', 'call', 'husk', 'feast', 'coldstep', 'snuff'];
/** Where they meet, who has been given, the great circle while it holds, and how far what came has reached. */
export interface Cult { den: number; where: string; given: Set<Eid>; rite: { id: Eid; left: number } | null; again: number; woke: { x: number; y: number; r: number } | null; shown: boolean; won: boolean; lost: boolean }
export interface Reader { holes: [number, number][]; next: number; marks: Eid[]; risen: boolean; /** Ash, flesh or void, once the first page is chosen; what was called up, and who was. */ path?: Path; pet?: Eid; husk?: Eid }
type Path = keyof typeof R.calls;
const alive = (e: Ent | undefined): e is Ent => !!e?.body && e.body.life.state !== IS_DEAD && !e.body.life.zombie;
const up = (w: World, e: Ent) => e.body!.life.state === 0 && e.body!.downUntil <= w.tick;
export const inCult = (w: World, e: Ent | undefined) => !!e && w.round?.teams.get(e.id)?.k === 'cult';
export const members = (r: Round) => [...r.teams.values()].filter((t) => t.k === 'cult').map((t) => r.w.get(t.id)).filter(alive);
const at = (w: World, e: { x: number; y: number }) => w.areaAt(e.x, e.y);
const living = (r: Round) => r.w.crew().filter((e) => alive(e) && !e.body!.chassis && !e.body!.guest);

// ---- the cult ------------------------------------------------------------------------------------
export function found(r: Round): boolean {
  const w = r.w, g = r.rng, n = living(r).length, l = r.choose(Math.max(C.least, Math.min(C.max, Math.floor(n / C.each))), 'cult'); if (!l.length || r.cult) return false;
  const quiet = w.map.areas.filter((a) => a.maint && !/^(rock|solar|yard|pod|raider)/.test(a.id)), place = g.pick(quiet.length ? quiet : w.map.areas), i = w.map.areas.indexOf(place) + 1, tiles: number[] = [];
  for (let k = 0; k < w.map.area.length; k++) if (w.map.area[k] === i && w.floorAt(k % w.w, Math.floor(k / w.w)) && !w.blocked(k % w.w, Math.floor(k / w.w)) && !w.doorAt(k % w.w, Math.floor(k / w.w))) tiles.push(k);
  r.cult = { den: tiles.length ? g.pick(tiles) : 0, where: place.name, given: new Set(), rite: null, again: 0, woke: null, shown: false, won: false, lost: false };
  for (const e of l) { const bag = w.get(e.body!.slots.back); for (const p of C.kit) { const it = w.create(p, e.x, e.y); if (!(bag && w.store(it, bag))) w.toFloor(it, e.x, e.y); } e.body!.invVer++; admit(r, e, true); w.log(e.id, 'began the cult'); }
  return true;
}
function admit(r: Round, e: Ent, first = false) { if (!e.body!.gifts) endow(r.w, e, 'cult'); for (const k of CULT) if (!e.body!.gifts!.has.includes(k)) teach(e, k); r.join(e, 'cult', first); if (r.cult!.shown) mark(e, 'cultist'); e.body!.invVer++; }
/** A mindshield, or a chaplain with time on their hands. Nothing helps the ones it began with. */
export function release(w: World, t: Ent): boolean {
  const r = w.round, m = r?.teams.get(t.id); if (!r || m?.k !== 'cult' || m.first) return false; const b = t.body!; r.leave(t.id); if (b.gifts) { b.gifts.has = b.gifts.has.filter((k) => !CULT.includes(k)); if (b.gifts.kind === 'cult') { b.gifts = undefined; w.gifted.delete(t.id); } } mark(t, ''); b.invVer++; w.fall(t, 4); w.tell(t.id, S.freed, 'warn'); w.happenings.push({ k: 'emote', who: t.id, name: w.nameOf(t), text: 'blinks, and looks at their hands.', x: t.x, y: t.y }); w.log(t.id, 'was freed from the cult'); return true;
}
/** The chaplain reads over somebody who cannot get away. */
export function exorcise(w: World, a: Ent, t: Ent): boolean {
  if (a.body!.job !== 'Chaplain' || !t.body || t.body.chassis || t.body.beast || (!t.body.cuffs && up(w, t))) return false;
  return begin(w, a, `Reading over ${w.nameOf(t)}`, C.bible, () => { if (!t.body!.cuffs && up(w, t)) return void w.tell(a.id, 'They would not lie still.', 'warn'); if (release(w, t)) w.tell(a.id, 'Something lets go of them.'); else w.tell(a.id, 'Nothing happens. Perhaps nothing was wrong.'); }, t.id);
}
const mark = (e: Ent, what: string) => { if ((e.body!.mark ?? '') === what) return; e.body!.mark = what || undefined; e.body!.lookVer++; };
export const allowed = (r: Round) => { const q = r.cult; if (!q || q.rite || q.woke || r.now < q.again) return ''; const n = members(r).length; return q.given.size < C.need ? `It wants ${C.need} of the dead. It has had ${q.given.size}.` : n < quorum(r) ? `There are ${n} of you. It takes ${quorum(r)}.` : 'ok'; };
const quorum = (r: Round) => Math.max(C.few, Math.ceil(living(r).length * C.part));
/** What the cult know about how it is going. */
export const progress = (r: Round) => { const q = r.cult!; return { given: q.given.size, names: [...q.given].map((i) => r.w.get(i)?.body?.name ?? ''), need: C.need, n: members(r).length, few: quorum(r), shown: q.shown }; };
export const creed = (r: Round) => S.cult.replace('{need}', String(C.need)).replace('{den}', r.cult?.where ?? '');

// ---- the reader ------------------------------------------------------------------------------------
export function awaken(r: Round): boolean {
  const l = r.choose(1, 'reader'); if (!l.length) return false; const e = l[0], w = r.w, g = r.rng, pool = g.shuffle(living(r).filter((q) => q !== e)), head = pool.find((q) => JOB[q.body!.job]?.head), marks = [...(head ? [head] : []), ...pool.filter((q) => q !== head)].slice(0, R.marks), names = marks.map((q) => q.body!.name);
  const goals: Goal[] = [{ k: 'tally', what: 'gave', n: R.want, hard: 2, text: `Offer ${R.want} of these in your ring: ${names.join(', ')}.` }, { k: 'tally', what: 'risen', n: 1, hard: 2, text: 'Read the last page.' }, { k: 'live', hard: 1, text: 'Be alive when the shift ends, in whatever form.' }];
  endow(w, e, 'reader', ['grasp', 'reach', 'ashring']); const q: Reader = { holes: [], next: r.now + R.every, marks: marks.map((m) => m.id), risen: false }; for (let i = 0; i < R.holes; i++) tear(r, q); r.readers.set(e.id, q); cast(r, e, 'reader', goals, 0); return true;
}
function tear(r: Round, q: Reader) { const w = r.w, l = w.map.areas.filter((a) => !/^(rock|tank|solar|yard|pod|raider|arrivalsShuttle|evacShuttle|supply|ai$|engine)/.test(a.id)); for (let i = 0; i < 30; i++) { const a = w.map.areas.indexOf(r.rng.pick(l)) + 1, k = r.rng.int(w.map.area.length), x = k % w.w, y = Math.floor(k / w.w); let n = k; for (let j = 0; j < w.map.area.length; j++) { n = (k + j) % w.map.area.length; if (w.map.area[n] === a && w.floorAt(n % w.w, Math.floor(n / w.w)) && !w.blocked(n % w.w, Math.floor(n / w.w))) break; } void x; void y; if (w.map.area[n] !== a) continue; const p: [number, number] = [(n % w.w) + 0.5, Math.floor(n / w.w) + 0.5]; if (q.holes.some((h) => Math.hypot(h[0] - p[0], h[1] - p[1]) < 8)) continue; q.holes.push(p); return; } }
export const nearestHole = (w: World, a: Ent): [number, number] | undefined => w.round?.readers.get(a.id)?.holes.slice().sort((p, q) => Math.hypot(p[0] - a.x, p[1] - a.y) - Math.hypot(q[0] - a.x, q[1] - a.y))[0];
/** Which way the thin place is, for the one person who can feel it. */
export function pull(w: World, a: Ent): { a: number; d: 0 | 1 | 2 | 3 } | null { const h = nearestHole(w, a); if (!h || a.body!.life.state) return null; const x = h[0] - a.x, y = h[1] - a.y, n = Math.hypot(x, y); return { a: Math.round(Math.atan2(y, x) / (Math.PI / 8)) * (Math.PI / 8), d: n <= R.near ? 0 : n <= 8 ? 1 : n <= 16 ? 2 : 3 }; }

// ---- what either of them can do ------------------------------------------------------------------
export const isRite = (key: string) => CULT.includes(key) || READ.includes(key);
function draw(w: World, a: Ent, p: string, sec: number, then?: (e: Ent) => void): boolean {
  const x = Math.floor(a.x), y = Math.floor(a.y), no = (s: string) => { w.tell(a.id, s, 'warn'); return false; }; if (!w.floorAt(x, y) || w.doorAt(x, y)) return no('Not here.'); if ([...w.on(x, y)].some((i) => /^Rune/.test(w.get(i)!.p))) return no('There is one here already.');
  return begin(w, a, 'Drawing on the floor', sec, () => { if ([...w.on(x, y)].some((i) => /^Rune/.test(w.get(i)!.p))) return; const e = w.create(p, x + 0.5, y + 0.5); e.still = true; e.touchedBy = a.id; w.touch(e); w.sound('chant', e.x, e.y, 0.5, 7); w.log(a.id, `drew a ${e.def.name}`); then?.(e); });
}
/** One of these gifts used by hand. False if nothing came of it. */
export function rite(w: World, a: Ent, key: string, d: GiftDef, x: number, y: number, no: (s: string) => boolean): boolean {
  const r = w.round!, b = a.body!, l = b.life; if (b.cuffs && key !== 'ashstep') return no('Your hands are cuffed.'); if (b.doing) return false;
  if (d.at === 'spot') { const f = [a.x, a.y] as const, n = Math.hypot(x - f[0], y - f[1]); if (!Number.isFinite(n)) return false; if (n > d.range! + 0.3) return no('Too far.'); if (w.blocked(Math.floor(x), Math.floor(y)) || !w.floorAt(Math.floor(x), Math.floor(y)) || !clearLine(w, f[0], f[1], x, y)) return no('Not there.'); if (b.pulling) letGo(w, a); b.trail = []; w.moveTo(a, x, y); for (const [px, py] of [f, [x, y]]) { w.sound('ethereal', px, py, 0.6, 9); for (const t of [...w.near(px, py, 1.6)]) if (t.body && t !== a && !t.body.inside && !t.body.wits?.pal) { hurtBody(w, t, d.harm!, { by: a }); t.body.slowUntil = w.ticks(4); } } return true; }
  if (d.at === 'touch') {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false; let t: Ent | undefined, bd = 0.9; for (const q of w.near(x, y, 1)) { if (q === a || !q.body || q.body.inside || q.body.phase || q.body.cloak) continue; const n = Math.hypot(q.x - x, q.y - y); if (n < bd) { bd = n; t = q; } } if (!t) return no('There is nobody there.'); if (Math.hypot(t.x - a.x, t.y - a.y) > 1.7) return no('Too far away.');
    if (key === 'husk') return husk(w, a, t, no); const p = t.body!; if (p.chassis || p.beast) return no('There is nobody in there to reach.'); if (p.life.state) return no('They are past noticing.');
    if (key === 'stupor') { if (inCult(w, t)) return no('They already understand.'); if (shielded(t)) { w.tell(t.id, `${w.nameOf(a)} puts a hand on you, and something in your head pushes back.`, 'warn'); w.log(a.id, `could not reach ${p.name}`); w.tell(a.id, 'Something in them pushes back.', 'warn'); return true; } w.fall(t, C.stun); p.life.mute = Math.max(p.life.mute, w.ticks(C.hush)); if (!p.cuffs) { p.cuffs = C.bind; p.lookVer++; p.invVer++; } hurtBody(w, t, { Blunt: 1 }, { by: a }); w.tell(t.id, 'Your legs stop being yours, and so does your voice.', 'warn'); w.sound('chant', t.x, t.y, 0.4, 5); w.log(a.id, `laid hands on ${p.name}`); return true; }
    w.fall(t, d.sec!); hurtBody(w, t, d.harm!, { by: a, stamina: d.stamina }); w.sound('sear', t.x, t.y, 0.6, 7); return true;
  }
  switch (key) {
    case 'call': { const q = r.readers.get(a.id), k = q?.path; if (!q || !k) return false; if (alive(w.get(q.pet ?? 0))) return no('It is already here.'); if (!inRing(w, a)) return no('Stand in your ring of ash.'); return begin(w, a, 'Calling it by name', R.call, () => { const e = spawnBeast(w, R.calls[k], a.x, a.y, { boss: a.id }); e.body!.wits!.pal = true; e.body!.wits!.smart = true; q.pet = e.id; w.sound('woke', a.x, a.y, 0.5, 14); w.log(a.id, `called up a ${R.calls[k]}`); r.moment('Something was called up out of a ring of ash.', true); w.happenings.push({ k: 'offer', kind: R.calls[k] }); }); }
    case 'feast': { let n = 0; for (const t of [...w.near(a.x, a.y, d.range!)]) { const p = t.body; if (!p || t === a || p.beast || p.chassis || p.inside || p.life.state === IS_DEAD || !(p.life.bleed || p.life.state || p.downUntil > w.tick) || Math.hypot(t.x - a.x, t.y - a.y) > d.range!) continue; n++; hurtBody(w, t, d.harm!, { by: a }); w.tell(t.id, 'Something pulls at the edges of the wound.', 'warn'); } if (!n) return no('Nobody here is open.'); heal(w, a, Object.fromEntries(Object.entries(d.heal!).map(([k, z]) => [k, z * n]))); l.bleed = 0; w.sound('devour', a.x, a.y, 0.6, 9); return true; }
    case 'snuff': { for (const t of [...w.near(a.x, a.y, d.range!)]) { if (/light/i.test(t.p) && !t.def.item && !t.broken && Math.hypot(t.x - a.x, t.y - a.y) < d.range!) hurtThing(w, t, { Blunt: 100 }); else if (t.body && t !== a && !t.body.beast && Math.hypot(t.x - a.x, t.y - a.y) < d.range!) { t.body.life.mute = Math.max(t.body.life.mute, w.ticks(d.sec!)); w.tell(t.id, 'The sound goes out of the room, and takes yours with it.', 'warn'); } } w.sound('ethereal', a.x, a.y, 0.7, 10); return true; }
    case 'offerrune': case 'doorrune': case 'greatrune': {
      if (!inCult(w, a)) return false; if (key === 'greatrune') { const ok = allowed(r); if (ok !== 'ok') return no(ok || 'Not now.'); if (!at(w, a)) return no('Not out here.'); } if (l.blood < BLOOD * 0.6) return no('You have no blood to spare for it.');
      const go = draw(w, a, key === 'offerrune' ? 'RuneOffer' : key === 'doorrune' ? 'RuneDoor' : 'RuneGreat', C.draw * (key === 'greatrune' ? 2 : 1), (e) => { l.blood -= C.blood; if (key === 'greatrune') call(r, e); }); return go;
    }
    case 'reach': { const q = r.readers.get(a.id), h = nearestHole(w, a); if (!q || !h) return no('There is nothing here to reach into.'); if (Math.hypot(h[0] - a.x, h[1] - a.y) > R.near) return no('It is not here. Follow the needle.'); return begin(w, a, 'Reaching in', R.look, () => { const i = q.holes.indexOf(h); if (i < 0) return; q.holes.splice(i, 1); const o = r.roles.get(a.id); if (o) { o.tc += R.worth; o.tally.read = (o.tally.read ?? 0) + 1; } const e = w.create('Pierced', h[0], h[1]); e.still = true; w.fleeting.set(e.id, w.ticks(R.fade)); w.touch(e); w.sound('chant', h[0], h[1], 0.5, 6); w.tell(a.id, 'You understand one page more.'); w.log(a.id, 'reached into a thin place'); }); }
    case 'ashring': return draw(w, a, 'RuneAsh', R.draw, (e) => { for (const q of [...w.ents.values()]) if (q !== e && q.p === 'RuneAsh' && q.touchedBy === a.id) w.remove(q); });
    case 'ashstep': if (b.pulling) letGo(w, a); b.phase = w.ticks((d.last as number[])[0]); b.lookVer++; w.sound('ethereal', a.x, a.y, 0.7, 9); return true;
    case 'knit': heal(w, a, d.heal!); l.bleed = 0; w.tell(a.id, 'The edges find each other.'); return true;
    case 'embers': return embers(w, a, d.range!, d.harm!) > 0 || no('There is nobody near enough.');
    case 'lastpage': { const o = r.roles.get(a.id), q = r.readers.get(a.id); if (!o || !q || q.risen) return false; if ((o.tally.gave ?? 0) < R.want) return no(`You have given ${o.tally.gave ?? 0} of ${R.want}.`); if (!inRing(w, a)) return no('Stand in your ring of ash.'); w.sound('woke', a.x, a.y, 0.7, 30); return begin(w, a, 'Reading aloud', R.rise, () => { q.risen = true; o.tally.risen = 1; b.shell = R.shell; mark(a, 'heretic'); heal(w, a, Object.fromEntries(Object.keys(l.dmg).map((k) => [k, -500]))); const area = at(w, a); w.announce('Head Office', S.rise.replace('{where}', area?.name ?? 'station'), 'bad', 'rise', area?.id); r.moment(`${b.name} read the last page.`, true); w.log(a.id, 'read the last page'); }); }
  } return false;
}
const inRing = (w: World, a: Ent) => [...w.on(Math.floor(a.x), Math.floor(a.y))].some((i) => w.get(i)!.p === 'RuneAsh' && w.get(i)!.touchedBy === a.id);
/** One of the dead gets up, and it is whoever lay there who gets up. */
function husk(w: World, a: Ent, t: Ent, no: (s: string) => boolean): boolean {
  const q = w.round!.readers.get(a.id), p = t.body!; if (!q) return false; if (alive(w.get(q.husk ?? 0))) return no('You can only hold on to one.'); if (p.life.state !== IS_DEAD) return no('They have not finished being alive.'); if (p.chassis || p.beast || p.bones || p.ash || p.life.zombie) return no('There is nothing in there to raise.');
  return begin(w, a, 'Talking to them', R.raise, () => { if (p.life.state !== IS_DEAD || p.inside || Math.hypot(t.x - a.x, t.y - a.y) > 1.8) return; const e = morph(w, t, 'husk', { dead: true }); if (!e) return; const s = e.body!.wits!; s.boss = a.id; s.pal = true; q.husk = e.id; w.sound('chant', e.x, e.y, 0.6, 9); w.log(a.id, `raised ${p.name}`); w.happenings.push({ k: 'emote', who: e.id, name: p.name, text: 'gets up. It is not the way people get up.', x: e.x, y: e.y }); }, t.id);
}
function embers(w: World, a: Ent, range: number, harm: Record<string, number>, path: Path = 'ash'): number { let n = 0; for (const t of [...w.near(a.x, a.y, range)]) { if (t === a || !t.body || t.body.inside || t.body.phase || t.body.chassis || t.body.life.state === IS_DEAD || Math.hypot(t.x - a.x, t.y - a.y) > range || t.body.wits?.boss === a.id) continue; n++; hurtBody(w, t, harm, { by: a }); if (path === 'void') { t.body.slowUntil = w.ticks(3); continue; } if (path === 'flesh') continue; t.body.life.fire = Math.min(6, t.body.life.fire + 1.5); t.body.life.burning = true; } if (n) w.sound('sear', a.x, a.y, 0.8, 9); return n; }

// ---- circles ---------------------------------------------------------------------------------------
/** What a circle offers whoever is beside it. Whose it is shows only to those who could use it. */
export const runeVerbs = (w: World, a: Ent, t: Ent): { v: string; name: string }[] => [...((/^Rune(Offer|Door)$/.test(t.p) && inCult(w, a)) || (t.p === 'RuneAsh' && t.touchedBy === a.id && w.round?.readers.has(a.id)) ? [{ v: 'invoke', name: t.p === 'RuneDoor' ? 'Step through' : 'Offer them up' }] : []), { v: 'scrub', name: 'Scrub it out' }];
export function scrub(w: World, a: Ent, t: Ent): boolean { return /^Rune/.test(t.p) && begin(w, a, 'Scrubbing', C.wipe * (t.p === 'RuneGreat' ? 3 : 1), () => { if (!w.get(t.id)) return; w.remove(t); w.log(a.id, `scrubbed out a ${t.def.name}`); w.tell(a.id, 'It comes off. It did not want to.'); }, t.id); }
const lying = (w: World, t: Ent, not: Ent, first: Eid[] = []) => [...w.near(t.x, t.y, 0.9)].filter((e) => e !== not && e.body && !e.body.inside && !e.body.beast && !e.body.chassis && Math.hypot(e.x - t.x, e.y - t.y) < 0.85 && !inCult(w, e)).sort((p, q) => +first.includes(q.id) - +first.includes(p.id) || Math.hypot(p.x - t.x, p.y - t.y) - Math.hypot(q.x - t.x, q.y - t.y))[0] as Ent | undefined;
export function invoke(w: World, a: Ent, t: Ent): boolean {
  const r = w.round!, no = (s: string) => { w.tell(a.id, s, 'warn'); return false; }; if (!runeVerbs(w, a, t).some((v) => v.v === 'invoke')) return false; if (a.body!.cuffs) return no('Your hands are cuffed.');
  if (t.p === 'RuneDoor') { const l = [...w.ents.values()].filter((e) => e.p === 'RuneDoor'), to = l[(l.indexOf(t) + 1) % l.length]; if (!to || to === t) return no('It leads nowhere yet. It needs another.'); return begin(w, a, 'Stepping through', 2, () => { if (!w.get(to.id) || !w.get(t.id)) return; const pulled = w.get(a.body!.pulling), with_ = [a, ...(pulled?.body ? [pulled] : []), ...[...w.near(t.x, t.y, 0.9)].filter((e) => e.body && !e.body.inside && !e.body.eye && e !== a && e !== pulled)]; for (const e of with_) { if (e.body!.pulling) letGo(w, e); e.body!.doing = null; e.body!.trail = []; w.moveTo(e, to.x, to.y); } w.sound('ethereal', t.x, t.y, 0.6, 8); w.sound('ethereal', to.x, to.y, 0.6, 8); }, t.id); }
  const v = lying(w, t, a, t.p === 'RuneAsh' ? r.readers.get(a.id)?.marks : undefined); if (!v) return no('There is nobody lying in it.'); const b = v.body!, name = b.name;
  if (t.p === 'RuneAsh') {
    const q = r.readers.get(a.id)!, o = r.roles.get(a.id)!; if (!q.marks.includes(v.id)) return no('It is not interested in them.'); if (!b.life.state && b.downUntil <= w.tick && !b.cuffs) return no('They would only get up.');
    return begin(w, a, 'Offering them up', R.offer, () => { if (!q.marks.includes(v.id) || Math.hypot(v.x - t.x, v.y - t.y) > 0.95) return void w.tell(a.id, 'They are not in it any more.', 'warn'); q.marks = q.marks.filter((i) => i !== v.id); o.tally.gave = (o.tally.gave ?? 0) + 1; o.tc += R.gave; w.sound('woke', t.x, t.y, 0.35, 12); w.log(a.id, `offered up ${name}`); r.moment(`${name} was read, and put back.`, true); giveBack(r, v); w.happenings.push({ k: 'role', to: a.id }); }, t.id);
  }
  const q = r.cult; if (!q) return false; if (b.life.zombie || b.bones) return no('It does not want that.'); if (b.life.state === IS_DEAD) { if (q.given.has(v.id)) return no('It has had them already.'); }
  else { if (shielded(v)) return no('Something in them pushes back. They would have to be dead.'); if (r.teams.has(v.id) && r.teams.get(v.id)!.k !== 'rev') return no('They belong to somebody else already.'); if (!b.life.state && b.downUntil <= w.tick && !b.cuffs) return no('They would only get up.'); }
  w.sound('chant', t.x, t.y, 0.6, 8); return begin(w, a, 'Speaking to what is below', C.offer, () => {
    if (!w.get(v.id) || inCult(w, v) || Math.hypot(v.x - t.x, v.y - t.y) > 0.95) return void w.tell(a.id, 'They are not in it any more.', 'warn');
    if (b.life.state === IS_DEAD) { if (q.given.has(v.id)) return; q.given.add(v.id); for (const m of members(r)) { w.tell(m.id, `It has been given ${name}. ${q.given.size} of ${C.need}.`); w.happenings.push({ k: 'role', to: m.id }); } w.sound('woke', t.x, t.y, 0.35, 12); w.log(a.id, `gave ${name} to it`); r.moment(`${name} was given to whatever is under the floor.`, true); return; }
    if (shielded(v)) return; const n = wounds(v); if (n > 40) heal(w, v, Object.fromEntries(Object.entries(b.life.dmg).map(([k, z]) => [k, -z * (1 - 40 / n)]))); b.life.bleed = 0; b.life.mute = 0; if (b.cuffs) { b.cuffs = C.bind; loose(w, v); } admit(r, v); r.teams.get(a.id)!.n++; w.tell(v.id, S.joined, 'warn'); w.tell(a.id, `${name} understands.`); w.log(a.id, `brought ${name} into the cult`); r.moment(`${a.body!.name} brought ${name} to the cult.`);
  }, t.id);
}
/** Back among the living, somewhere quiet, with a headache. They remember the ring, and nobody's face. */
function giveBack(r: Round, v: Ent) {
  const w = r.w, b = v.body!, l = b.life, dead = l.state === IS_DEAD, out = w.map.areas.filter((a) => a.maint && !/^(rock|solar|yard|pod)/.test(a.id)), ks: number[] = []; const a = out.length ? w.map.areas.indexOf(r.rng.pick(out)) + 1 : 0; for (let k = 0; k < w.map.area.length; k++) if (w.map.area[k] === a && w.floorAt(k % w.w, Math.floor(k / w.w)) && !w.blocked(k % w.w, Math.floor(k / w.w))) ks.push(k);
  if (v.pulledBy) { const p = w.get(v.pulledBy); if (p) letGo(w, p); } b.trail = []; if (ks.length) { const k = r.rng.pick(ks); w.moveTo(v, (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5); }
  const n = wounds(v); if (n > R.hurt) heal(w, v, Object.fromEntries(Object.entries(l.dmg).map(([k, z]) => [k, -z * (1 - R.hurt / n)]))); l.blood = Math.max(l.blood, BLOOD * 0.8); l.bleed = 0; if (b.cuffs) loose(w, v); if (dead) { l.state = 0; w.happenings.push({ k: 'rose', who: v.id }); } l.asleep = w.ticks(R.rest); w.tell(v.id, S.back, 'warn'); w.happenings.push({ k: 'vision', to: v.id }); b.lookVer++; w.log(v.id, 'woke up somewhere else');
}

// ---- once a second -----------------------------------------------------------------------------------
function call(r: Round, e: Ent) {
  const w = r.w, q = r.cult!, area = at(w, e); q.rite = { id: e.id, left: C.rite * r.scale }; show(r); w.alert = 'delta'; w.announce('Station sensors', S.rite.replace('{where}', area?.name ?? 'station'), 'bad', 'rite', area?.id); r.moment(`The cult drew the great circle in the ${area?.name ?? 'station'}.`, true); w.sound('woke', e.x, e.y, 0.6, 40);
}
function show(r: Round) { const q = r.cult!; if (q.shown) return; q.shown = true; for (const e of members(r)) { mark(e, 'cultist'); r.w.tell(e.id, 'Your eyes have changed. There is no hiding it now.', 'warn'); r.w.happenings.push({ k: 'emote', who: e.id, name: r.w.nameOf(e), text: 'blinks, and their eyes are red.', x: e.x, y: e.y }); } r.moment('The cult could no longer hide.', true); }
export function riteTick(r: Round) {
  const w = r.w; for (const [id, q] of r.readers) { if (r.now >= q.next) { q.next = r.now + R.every; if (q.holes.length < R.holes + 2) tear(r, q); } const e = w.get(id); if (q.risen && alive(e) && e.body!.life.state === 0 && Math.floor(r.now) % 2 === 0) embers(w, e, gifts.gifts.embers.range * 0.75, R.aura[q.path ?? 'ash'] as Record<string, number>, q.path); }
  const q = r.cult; if (!q) return; const l = members(r); if (!q.lost && !q.woke && !l.length) { q.lost = true; r.moment('The last of the cult fell.', true); }
  if (q.woke) return spread(r, q); if (!q.shown && l.length >= C.few && l.length / Math.max(1, living(r).length) >= C.show) show(r);
  const c = q.rite; if (!c) return; const e = w.get(c.id);
  if (!e) { q.rite = null; q.again = r.now + 60 * r.scale; w.alert = 'red'; w.announce(`Alert level ${LEVELS.red.name}`, S.riteOff, 'info', 'riteOff'); r.moment('The great circle was broken.', true); return; }
  if (l.filter((m) => up(w, m) && !m.body!.cuffs && Math.hypot(m.x - e.x, m.y - e.y) < C.near).length >= C.hold) c.left--; if (Math.floor(r.now) % 5 === 0) w.sound('chant', e.x, e.y, 0.9, 14);
  if (c.left > 0) return; q.rite = null; q.won = true; q.woke = { x: e.x, y: e.y, r: 0 }; const t = w.create('Tenant', e.x, e.y); t.still = true; w.touch(t); w.announce('Station sensors', S.woke, 'bad', 'woke'); w.sound('woke', e.x, e.y, 1, 300); r.moment('It woke up.', true);
}
/** It takes the station a few steps at a time. */
function spread(r: Round, q: Cult) {
  const w = r.w, o = q.woke!; o.r += C.spread; for (const set of [w.bodies, w.beasts]) for (const i of [...set]) { const e = w.get(i); if (!e?.body || e.body.life.state === IS_DEAD || inCult(w, e) || Math.hypot(e.x - o.x, e.y - o.y) > o.r || (r.ship === 'flight' && r.aboard(e)) || (onBoat(w, e) && !w.raidIn)) continue; hurtBody(w, e, { Blunt: 600 }, { armour: false }); }
  for (const t of [...w.near(o.x, o.y, Math.min(14, o.r))]) if (/light/i.test(t.p) && !t.def.item && !t.broken && r.rng.chance(0.3)) hurtThing(w, t, { Blunt: 100 });
  if (o.r > Math.max(w.w, w.h) || !living(r).some((e) => !inCult(w, e))) r.finish();
}
export function cultOutcome(r: Round): { head: string; text: string } { const q = r.cult!, n = r.past.filter((t) => t.k === 'cult').length, l = data.end.cult[q.won ? 0 : q.lost ? 2 : 1]; return { head: l[0], text: `${l[1]} ${n} ${n === 1 ? 'person' : 'people'} understood, and ${q.given.size} of the dead ${q.given.size === 1 ? 'was' : 'were'} given.` }; }
