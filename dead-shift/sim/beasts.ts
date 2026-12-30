// Animals and worse: vermin, pets, things out of the vents, the rat king and the space dragon.
// They have ordinary bodies, so they are hurt, burn, choke and bleed out of the same code as
// people, and one of the dead can step into them. They are kept in a list of their own, which
// is why no rule about the crew ever counts one. Numbers are SS14's (content/generated/beasts.json).
import { petIn } from './exosuit.ts';
import { hover, state, thought } from './growth.ts';
import { rolling } from './gifts.ts';
import { ESSENCE, drift, haunt, spirit } from './revenant.ts';
import table from '../content/generated/beasts.json' with { type: 'json' };
import data from '../content/ours/beasts.json' with { type: 'json' };
import { PROTOS } from './content.ts';
import type { Hurt } from './content.ts';
import { mates } from './allies.ts';
import { explode } from './blast.ts';
import { attack, drop } from './combat.ts';
import { clearLine } from './actions.ts';
import { eatAway } from './food.ts';
import { begin, heal, hurtBody, IS_DEAD, wounds } from './life.ts';
import { DT, RUN, TICK_RATE } from './move.ts';
import { T20, mix } from './gas.ts';
import { pry } from './zombie.ts';
import { scatter, tryDoor, walk } from './systems.ts';
import { DOOR } from './world.ts';
import { die } from './life.ts';
import { shapeBrief, shapePower, shapeTick, unmorph } from './morph.ts';
import type { Rod, Shape } from './morph.ts';
import { settleDown } from './spells.ts';
import { burrowIn, screech, slugWants } from './flesh.ts';
import type { Eid, Ent, World } from './world.ts';
import type { Rng } from './rng.ts';

interface Numbers { id: string; name: string; desc: string; crit: number; dead: number; walk: number; run: number; bite: Hurt; rate: number; slow: number[][]; mod?: string; mend?: Hurt; venom?: { what: string; dose: number; max: number; more: number }; vacuum?: boolean; flies?: boolean; /** Never loses its footing. */ sure?: boolean; pry?: number; doors?: boolean; drops: [string, number, number][]; pics: [string, number][]; moving?: string; deadPics: [string, number][] }
interface Nature { like?: string; side: string; way: string; ghost?: string; voice?: string; says?: string[]; small?: boolean; speaks?: boolean; big?: boolean; pet?: string[]; named?: boolean; /** Cannot be tired out; heals even in the middle of a fight; what gets through its hide. */ steady?: boolean; always?: boolean; coef?: Hurt; }
export type Kind = Numbers & Nature & { key: string };
const RAW = data.kinds as unknown as Record<string, Nature>;
/** Every sort of creature, by name. */
export const KINDS = Object.fromEntries(Object.entries({ ...table, ...data.own } as unknown as Record<string, Numbers>).map(([key, n]) => [key, { ...n, ...(RAW[key]?.like ? RAW[RAW[key].like!] : {}), ...RAW[key], key }])) as Record<string, Kind>;
export const POWERS = data.powers as unknown as Record<string, [string, string][]>;
export const SAY = data.say;
const D = data.dragon, K = data.king;

/** What goes on in the head of one nobody is playing, and the few things only it has. */
export interface Wits {
  /** Whose shape this is; a rod on its way; the thing it used to be. */ was?: Shape; rod?: Rod; as?: string;
  way: [number, number][]; think: number; prey: Eid; grudge: Eid; until: number; home: string[]; from: [number, number]; stuck: number; heard: string[]; quiet: number;
  /** Venom ready, whom it serves, what its rats were told, its rifts, when patience runs out, when it can breathe again, weak until. */
  sac: number; boss: Eid; order: string; rifts: Eid[]; opened: number; wait: number; hot: number; weak: number; smart?: boolean; calm?: number; /** Tame to whoever it follows; and whose body it lives in. */ pal?: boolean; host?: Eid;
}
export interface Rift { by: Eid; t: number; next: number; told: boolean; done: boolean }
export const kindOf = (e: Ent | undefined): Kind | undefined => (e?.body?.beast ? KINDS[e.body.beast] : undefined);
export const wild = (k: Kind) => k.side === 'wild' || k.side === 'fish' || k.side === 'rats';
/** At how much damage a body gives out, and gives up. */
export const speeds = (w: World, e: Ent, k: Kind): number => { const n = wounds(e); let f = k.run / RUN; for (const [at, by] of k.slow) if (n >= at) f = (k.run / RUN) * by; return f * ((e.body!.wits!.weak ?? 0) > w.tick ? D.weakBy : 1); };

export function spawnBeast(w: World, key: string, x: number, y: number, o: { name?: string; desc?: string; home?: string[]; boss?: Eid } = {}): Ent {
  const k = KINDS[key]; if (!k) throw new Error(`unknown creature ${key}`); const e = w.create('Human', x, y), g = w.rng;
  const name = o.name ?? (key === 'ratKing' ? `${g.pick(K.names[0])} ${g.pick(K.names[1])}` : key === 'dragon' ? g.pick(D.names) : k.name);
  e.body = w.newBody(name, '', { body: 'm', skin: '', hair: '', hairColor: '', beard: '', eyes: '' }); const b = e.body; b.beast = key; b.life.food = key === 'ratKing' ? K.start : 100; if (o.desc) e.text = o.desc;
  b.wits = { way: [], think: w.tick + g.int(20), prey: 0, grudge: 0, until: 0, home: o.home ?? [], from: [x, y], stuck: 0, heard: [], quiet: w.tick + g.int(600), sac: key === 'revenant' ? ESSENCE : k.venom?.max ?? 0, boss: o.boss ?? 0, order: 'follow', rifts: [], opened: 0, wait: 0, hot: 0, weak: 0 };
  e.dir = g.int(4); w.beasts.add(e.id); return e;
}
/** The animals that live here. */
export function stock(w: World, g: Rng) {
  for (const p of data.pets) { const homes = p.home.filter((a) => w.map.areas.some((q) => q.id === a)), at = homes.length ? floorIn(w, homes[0], g) : null; if (at) spawnBeast(w, p.kind, at[0], at[1], { name: p.name, desc: p.desc, home: homes }); }
}
/** Open space a few steps from the hull. */
export function outside(w: World, g: Rng): [number, number] {
  // The strips below the station, where the shuttles wait, are not space anybody can cross.
  let end = w.h; for (let y = 2; y < w.h; y++) { const id = w.wallId(w.at(0, y)); if (id && !PROTOS[id]) { end = y; break; } }
  const l: number[] = []; for (let y = 2; y < end - 2; y++) for (let x = 2; x < w.w - 2; x++) { if (w.floorAt(x, y) || w.wallAt(x, y)) continue; let near = false, close = false; for (let b = -4; b <= 4 && !close; b++) for (let a = -4; a <= 4; a++) if (w.floorAt(x + a, y + b) || w.wallAt(x + a, y + b)) { near = true; if (Math.abs(a) < 2 && Math.abs(b) < 2) { close = true; break; } } if (near && !close) l.push(w.at(x, y)); } const k = l.length ? g.pick(l) : w.at(2, 2); return [(k % w.w) + 0.5, Math.floor(k / w.w) + 0.5];
}
export function floorIn(w: World, area: string, g: Rng): [number, number] | null {
  const n = w.map.areas.findIndex((a) => a.id === area) + 1, l: number[] = []; if (!n) return null; for (let k = 0; k < w.map.area.length; k++) if (w.map.area[k] === n && w.floor[k] && !w.blocked(k % w.w, Math.floor(k / w.w)) && !w.doorAt(k % w.w, Math.floor(k / w.w))) l.push(k); if (!l.length) return null; const k = g.pick(l); return [(k % w.w) + 0.5, Math.floor(k / w.w) + 0.5];
}
const vents = (w: World) => [...w.machines].map((i) => w.get(i)!).filter((e) => /^GasVentPump/.test(e.p) && !e.welded);
export const PESTS = data.events as unknown as Record<string, { vents?: Record<string, number>; rolls?: number[]; of?: Record<string, number> }>;
/** Out of the vents: a few from each, or all of them from one. */
export function pests(w: World, id: string, g: Rng, from?: Ent): number {
  const d = PESTS[id], l = from ? [from] : vents(w); if (!d || !l.length) return 0; let n = 0; const out = (kind: string, v: Ent) => { spawnBeast(w, kind, ...scatter(w, v.x, v.y, 0.5)); n++; };
  if (d.vents) { for (const v of l) for (const [k, p] of Object.entries(d.vents)) if (g.chance(p)) out(k, v); if (!n) out(Object.keys(d.vents)[0], g.pick(l)); }
  else { const v = g.pick(l); w.sound('metal_hit', v.x, v.y, 1, 16); for (let i = d.rolls![0] + g.int(d.rolls![1] - d.rolls![0] + 1); i > 0; i--) out(g.weighted(Object.entries(d.of!), (q) => q[1])[0], v); }
  return n;
}
/** What has moved into a wreck. */
export function lodgers(w: World, tiles: number[], g: Rng) { if (!g.chance(0.6)) return; for (let i = 1 + g.int(2); i > 0 && tiles.length; i--) { const k = tiles.splice(g.int(tiles.length), 1)[0]; spawnBeast(w, g.weighted(Object.entries(data.wreck), (q) => q[1])[0], (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5); } }

// ---- being one -------------------------------------------------------------------------
/** Teeth have met somebody. */
export function stung(w: World, a: Ent, t: Ent) {
  const k = kindOf(a), s = a.body!.wits!; if (!k?.venom || !t.body || t.body.chassis || t.body.beast || t.body.life.state === IS_DEAD) return; const n = Math.min(k.venom.dose, s.sac); if (n < 0.3) return; s.sac -= n; const c = t.body.life.chem; c[k.venom.what] = (c[k.venom.what] ?? 0) + n;
}
/** What it does with something it touches. False if nothing. */
export function paw(w: World, a: Ent, t: Ent): boolean {
  const k = kindOf(a)!, b = a.body!; if (b.beast === 'revenant') return haunt(w, a, 'harvest'); if (b.slots._mech && !t.door && !t.body) return false;
  if (t.door) { if (t.door.state !== DOOR.closed) return false; if ((k.doors && t.powered !== false && !t.welded && t.bolt !== 'shut' && w.opens(a, t)) || t.def.door!.firelock && !k.pry) { tryDoor(w, t, a); return true; } return k.pry ? pry(w, a, t) : false; }
  if (t.body) return wild(k) || b.combat ? attack(w, a, { id: t.id, x: t.x, y: t.y, wide: false }) : false;
  if (petIn(w, a, t)) return true; if (t.def.food && !t.holder && !t.def.food.drink) return nibble(w, a, t);
  return k.big && t.def.hp && !t.def.item ? attack(w, a, { id: t.id, x: t.x, y: t.y, wide: false }) : false;
}
function nibble(w: World, a: Ent, t: Ent): boolean {
  const l = a.body!.life, king = a.body!.beast === 'ratKing'; return begin(w, a, 'Eating', king ? 1.5 : 2.5, () => { if (!w.get(t.id) || t.holder) return; const n = eatAway(w, t, king ? 10 : 2); if (n <= 0) return; l.food = Math.min(K.max, l.food + n * (king ? 3 : 5)); if (king) heal(w, a, { Blunt: -2, Slash: -2, Piercing: -2, Heat: -2 }); w.sound('eat', a.x, a.y, 0.4, 6); }, t.id);
}
/** A knife, and somebody who is not squeamish. */
export function butcher(w: World, a: Ent, t: Ent): boolean { const k = kindOf(t)!; return begin(w, a, 'Butchering', 3, () => { if (!w.get(t.id) || t.body!.life.state !== IS_DEAD) return; for (const [id, n, p] of k.drops) if (w.rng.chance(p)) drop(w, id, n, t.x, t.y); w.sound('slash', t.x, t.y, 0.7, 8); w.log(a.id, `cut up ${t.body!.name}`); if (t.body!.played) hide(t); else w.remove(t); }, t.id, 'slash'); }
/** Nothing is left of it, but somebody is still looking out of it. */
const hide = (t: Ent) => { t.body!.inside = -1; t.body!.lookVer++; };
/** One of the things only this creature does. Says why not. */
export function power(w: World, a: Ent, what: string, x = NaN, y = NaN): boolean {
  const b = a.body!, s = b.wits!, no = (t: string) => { w.tell(a.id, t, 'warn'); return false; };
  if (b.beast === 'ratKing') {
    if (what === 'army') { if (b.life.food < K.army) return no('You are too hungry to raise anybody.'); b.life.food -= K.army; const r = spawnBeast(w, 'rat', ...scatter(w, a.x, a.y, 0.6), { boss: a.id }); r.body!.wits!.order = s.order; w.sound('squeak', a.x, a.y, 1, 10); w.log(a.id, 'raised a rat'); return true; }
    if (what === 'domain') { if (b.life.food < K.domain) return no('You are too hungry for that.'); b.life.food -= K.domain; const k = w.at(Math.floor(a.x), Math.floor(a.y)); if (w.gas.open[k]) w.gas.add(k, mix(1000, { Ammonia: K.ammonia }, T20), Infinity); w.happenings.push({ k: 'emote', who: a.id, name: b.name, text: 'lets the air go bad.', x: a.x, y: a.y }); return true; }
    if (/^(follow|stay|kill|loose)$/.test(what)) { s.order = what; for (const id of w.beasts) { const r = w.get(id)!; if (r.body!.wits!.boss === a.id) { r.body!.wits!.order = what; r.body!.wits!.prey = 0; r.body!.wits!.think = w.tick; } } w.sound('squeak', a.x, a.y, 1, 12); b.lookVer++; return true; }
  }
  if (b.beast === 'blob') return thought(w, a, what); if (b.beast === 'revenant') return haunt(w, a, what);
  if (b.beast === 'headslug' && what === 'burrowin') return burrowIn(w, a, no); if (b.beast === 'horror' && what === 'screech') return screech(w, a, no); { const did = shapePower(w, a, what, no); if (did != null) return did; }
  if (b.beast === 'dragon') {
    if (what === 'breath') { if (w.tick < s.hot) return no('Your throat is still cooling.'); if (!Number.isFinite(x) || !Number.isFinite(y)) { x = a.x + [0, 0, 1, -1][a.dir]; y = a.y + [1, -1, 0, 0][a.dir]; } s.hot = w.ticks(D.breath); const d = Math.hypot(x - a.x, y - a.y) || 1; w.flames.push({ x: a.x, y: a.y, vx: ((x - a.x) / d) * 7, vy: ((y - a.y) / d) * 7, at: w.tick, left: w.ticks(1.6), by: a.id }); w.sound('dragon_fire', a.x, a.y, 1, 16); return true; }
    if (what === 'devour') { const t = [...w.near(a.x, a.y, 1.8)].filter((q) => q.body && q !== a && !q.body.inside && !q.body.beast && q.body.life.state && Math.hypot(q.x - a.x, q.y - a.y) < 1.7).sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y))[0]; if (t) return devour(w, a, t); const k = wallBy(w, a); return k ? gnaw(w, a, k) : no('There is nobody here who has stopped struggling, and no wall within reach.'); }
    if (what === 'rift') { const why = noRift(w, a); if (why) return no(why); const e = w.create('CarpRift', Math.floor(a.x) + 0.5, Math.floor(a.y) + 0.5); e.still = true; e.on = true; e.rift = { by: a.id, t: 0, next: D.every, told: false, done: false }; w.rifts.add(e.id); s.rifts.push(e.id); s.opened++; s.wait = 0; w.sound('explosion', e.x, e.y, 0.8, 18); w.log(a.id, `opened a rift in ${w.areaAt(e.x, e.y)?.name ?? 'the station'}`); return true; }
  }
  return false;
}
function noRift(w: World, a: Ent): string {
  const s = a.body!.wits!, x = Math.floor(a.x), y = Math.floor(a.y), last = w.get(s.rifts[s.rifts.length - 1]); if (s.weak > w.tick) return 'You are too weak to open another so soon.'; if (s.rifts.length >= D.rifts) return 'Three rifts is all you can hold open.'; if (last && !last.rift!.done) return 'Your last rift is not finished.'; if (!w.floorAt(x, y) || !w.areaAt(a.x, a.y)) return 'It needs a deck under it.';
  for (const id of w.rifts) { const r = w.get(id); if (r && Math.hypot(r.x - a.x, r.y - a.y) < D.apart) return 'Too close to another rift.'; } for (let dy = -D.clear; dy <= D.clear; dy++) for (let dx = -D.clear; dx <= D.clear; dx++) if (Math.hypot(dx, dy) <= D.clear && !w.floorAt(x + dx, y + dy) && !w.wallAt(x + dx, y + dy)) return 'Too close to open space.'; return '';
}
/** The wall in front of it, or failing that beside it. */
function wallBy(w: World, a: Ent): number {
  const x = Math.floor(a.x), y = Math.floor(a.y), face = [[0, 1], [0, -1], [1, 0], [-1, 0]]; for (const [dx, dy] of [face[a.dir], ...face]) { const X = x + dx, Y = y + dy; if (X > 0 && Y > 0 && X < w.w - 1 && Y < w.h - 1 && PROTOS[w.wallId(w.at(X, Y)) ?? '']) return w.at(X, Y); } return 0;
}
function gnaw(w: World, a: Ent, k: number): boolean {
  w.sound('metal_hit', a.x, a.y, 1, 16); return begin(w, a, 'Eating through', D.gnaw, () => { if (!w.wallId(k)) return; w.setTile(k, { wall: null, grille: 0 }); w.sound('eat', a.x, a.y, 1, 14); w.log(a.id, 'ate through a wall'); }, 0, 'metal_hit');
}
/** Shut outside: the nearest bit of hull with a room behind it, and a mouthful of that. */
function burrow(w: World, e: Ent, k: Kind): boolean {
  const W = w.w, s = w.at(Math.floor(e.x), Math.floor(e.y)), from = new Map<number, number>([[s, s]]), q = [s];
  for (let i = 0; i < q.length && i < 6000; i++) { const c = q[i]; for (const o of [1, -1, W, -W]) {
    const n = c + o; if (from.has(n)) continue; const x = n % W, y = Math.floor(n / W); if (!w.inside(x, y)) continue; if (cross(w, e, k, x, y)) { from.set(n, c); q.push(n); continue; }
    if (!w.wallId(n) || ![2, 3].some((j) => { const X = (c + o * j) % W, Y = Math.floor((c + o * j) / W); return w.inside(X, Y) && w.floorAt(X, Y) && w.areaAt(X, Y) && !w.wallId(w.at(X, Y)); })) continue;
    if (c !== s || Math.hypot(e.x - (c % W) - 0.5, e.y - Math.floor(c / W) - 0.5) > 0.4) { const out: [number, number][] = []; for (let t = c; t !== s; t = from.get(t)!) out.push([(t % W) + 0.5, Math.floor(t / W) + 0.5]); s === c && out.push([(c % W) + 0.5, Math.floor(c / W) + 0.5]); e.body!.wits!.way = out.reverse(); return true; }
    e.dir = o === W ? 0 : o === -W ? 1 : o === 1 ? 2 : 3; return gnaw(w, e, n);
  } } return false;
}
function devour(w: World, a: Ent, t: Ent): boolean {
  return begin(w, a, 'Swallowing', D.devour, () => { if (!t.body!.life.state || t.body!.inside || Math.hypot(t.x - a.x, t.y - a.y) > 2) return; if (t.pulledBy) { const p = w.get(t.pulledBy); if (p?.body) p.body.pulling = 0; t.pulledBy = 0; } t.body!.seat = 0; t.body!.inside = a.id; w.sound('eat', a.x, a.y, 1, 12); w.happenings.push({ k: 'emote', who: a.id, name: a.body!.name, text: `swallows ${w.nameOf(t)} whole.`, x: a.x, y: a.y }); w.log(a.id, `ate ${t.body!.name}`); w.round?.moment(`${t.body!.name} was eaten by the dragon.`, true);
    // Ichor: 3 brute, 3 burn and 2 toxin a second at half a unit a second.
    heal(w, a, Object.fromEntries(['Blunt', 'Slash', 'Piercing', 'Heat', 'Shock', 'Cold', 'Poison'].map((k) => [k, -D.heal * 2]))); }, t.id, 'slash');
}
/** It has died: whatever it swallowed comes out, and what it held open closes. */
export function felled(w: World, e: Ent) {
  const s = e.body!.wits!; if (e.body!.beast === 'animated') return settleDown(w, e); if (s.was) { const slug = e.body!.beast === 'headslug', p = unmorph(w, e); if (p && slug) { die(w, p); p.body!.ash = true; p.body!.inside = -1; p.body!.lookVer++; } return; } e.body!.diedBeast = w.tick; for (const id of w.bodies) { const q = w.get(id)!; if (q.body!.inside === e.id) { q.body!.inside = 0; w.moveTo(q, ...scatter(w, e.x, e.y, 0.6)); } }
  for (const id of s.rifts) { const r = w.get(id); if (r) { w.rifts.delete(id); w.remove(r); } } if (e.body!.beast === 'dragon') { w.sound('roar', e.x, e.y, 1, 40); w.round?.moment(`The dragon was killed${e.body!.life.by ? `, last hurt by ${e.body!.life.by}` : ''}.`, true); } if (e.body!.beast === 'ratKing') w.round?.moment(`${e.body!.name}, king of the rats, is dead.`, true); s.rifts = [];
}
/** How a record of what happened names somebody. */
export const called = (e: Ent) => { const k = kindOf(e); return k && e.body!.name === k.name ? `${/^[aeiou]/i.test(k.name) ? 'an' : 'a'} ${k.name}` : e.body!.name; };
export const noise = (w: World, e: Ent, vol = 0.7) => { const v = kindOf(e)?.voice; if (v) w.sound(v, e.x, e.y, vol, 10); };

// ---- finding a way -----------------------------------------------------------------------
/** What it costs one of these to cross a tile as it is right now; 0 for no way through. */
function cross(w: World, e: Ent, k: Kind, x: number, y: number): number {
  if (!w.floorAt(x, y) && !(k.flies && w.wallAt(x, y) === 0 && w.inside(x, y))) return 0; const d = w.doorAt(x, y);
  if (d && d.door!.state !== DOOR.open && d.door!.state !== DOOR.opening) { if (d.welded || d.bolt === 'shut') return 0; if (k.pry) return 5; return k.doors && d.powered !== false && !d.def.door!.firelock && w.opens(e, d) ? 2 : 0; }
  return w.blocked(x, y) ? 0 : w.gas.fire[w.at(x, y)] && !k.big ? 0 : 1;
}
type Heap = [number, number][];
function push(o: Heap, v: [number, number]) { let i = o.length; o.push(v); while (i) { const p = (i - 1) >> 1; if (o[p][0] <= v[0]) break; o[i] = o[p]; i = p; } o[i] = v; }
function pull(o: Heap): [number, number] { const top = o[0], v = o.pop()!; if (o.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= o.length) break; if (c + 1 < o.length && o[c + 1][0] < o[c][0]) c++; if (o[c][0] >= v[0]) break; o[i] = o[c]; i = c; } o[i] = v; } return top; }
/** A short search over the station as it stands. Nothing here goes far enough to need more. */
function route(w: World, e: Ent, k: Kind, gx: number, gy: number, near: number, budget = 700): [number, number][] | null {
  const W = w.w, s = w.at(Math.floor(e.x), Math.floor(e.y)), g = new Map<number, number>([[s, 0]]), from = new Map<number, number>(), open: [number, number][] = [[0, s]], h = (q: number) => Math.hypot((q % W) + 0.5 - gx, Math.floor(q / W) + 0.5 - gy);
  while (open.length && budget--) {
    const [f, c] = pull(open); if (f > g.get(c)! + h(c) + 1e-6) continue; if (h(c) <= near) { const out: [number, number][] = []; for (let q = c; q !== s; q = from.get(q)!) out.push([(q % W) + 0.5, Math.floor(q / W) + 0.5]); return out.reverse(); }
    const cx = c % W, cy = Math.floor(c / W); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const q = c + dy * W + dx, v = cross(w, e, k, cx + dx, cy + dy); if (!v || (dx && dy && (v > 1 || cross(w, e, k, cx + dx, cy) !== 1 || cross(w, e, k, cx, cy + dy) !== 1))) continue; const n = g.get(c)! + v * (dx && dy ? 1.414 : 1); if (n >= (g.get(q) ?? Infinity)) continue; g.set(q, n); from.set(q, c); push(open, [n + h(q), q]); }
  }
  return null;
}

// ---- when nobody is playing them -----------------------------------------------------------
const far = (a: Ent, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
/** Whether one would go for another without being asked. */
function prefers(w: World, e: Ent, k: Kind, t: Ent): boolean {
  const l = t.body!.life; if (l.state === IS_DEAD || t.body!.inside || t === e) return false; if (e.body!.wits!.pal) { if (mates(w, e, t) || t.body!.eye) return false; const boss = w.get(e.body!.wits!.boss)?.body, o = kindOf(t); if (boss?.foe === t.id && w.tick - (boss.foeAt ?? 0) < 160 && !l.state) return true; return (e.body!.wits!.order === 'kill' || e.body!.wits!.order === 'loose') && !l.state && !(o && !wild(o)); } if (e.body!.wits!.grudge === t.id) return true; const o = kindOf(t); if (o) return k.way === 'cat' ? o.side === 'vermin' : wild(k) ? o.side === 'pet' : false;
  return wild(k) && !t.body!.eye && !(l.state && k.way !== 'dragon');
}
function look(w: World, e: Ent, k: Kind): Ent | undefined {
  let best: Ent | undefined, bd = data.sight; const s = e.body!.wits!, nest = k.way === 'dragon' ? w.get(s.rifts[s.rifts.length - 1]) : undefined; if (k.side === 'vermin' || (!wild(k) && k.way !== 'cat' && !s.grudge && !s.pal)) return;
  for (const set of [w.bodies, w.beasts]) for (const id of set) { const t = w.get(id)!, d = far(e, t); if (d < bd && !(nest && !nest.rift!.done && far(nest, t) > D.leash) && prefers(w, e, k, t) && clearLine(w, e.x, e.y, t.x, t.y)) { bd = d; best = t; } } return best;
}
function follow(w: World, e: Ent, k: Kind, run: boolean): boolean {
  const s = e.body!.wits!, n = s.way[0]; if (!n) return false; const dx = n[0] - e.x, dy = n[1] - e.y, d = Math.hypot(dx, dy); if (d < 0.22) { s.way.shift(); s.stuck = 0; return s.way.length > 0; }
  const door = w.doorAt(Math.floor(n[0]), Math.floor(n[1])); if (door && door.door!.state === DOOR.closed && d < 1.6) { if (!e.body!.doing && w.tick % 5 === 0) paw(w, e, door); if (++s.stuck > 160) s.way = []; return true; } if (door && door.door!.state !== DOOR.open && d < 1.2) return true;
  const step = (run ? k.run : k.walk) * DT, f = Math.min(1, d / step), x = e.x, y = e.y; walk(w, e, { dx: (dx / d) * 127 * f, dy: (dy / d) * 127 * f, run }); if (Math.hypot(e.x - x, e.y - y) < step * 0.15) { if (++s.stuck > 25) { s.way = []; s.stuck = 0; } } else s.stuck = 0; return true;
}
function roam(w: World, e: Ent, k: Kind, r: number, at: { x: number; y: number } = e) {
  const s = e.body!.wits!, g = w.rng; for (let i = 0; i < 6; i++) { const x = Math.floor(at.x + g.range(-r, r)), y = Math.floor(at.y + g.range(-r, r)); if (!w.inside(x, y) || cross(w, e, k, x, y) !== 1 || !w.floorAt(x, y) || (s.home.length && !s.home.includes(w.areaAt(x, y)?.id ?? ''))) continue; const p = route(w, e, k, x + 0.5, y + 0.5, 0.3, 200); if (p) { s.way = p; return; } }
}
/** One turn of its own. */
function wits(w: World, e: Ent, k: Kind) {
  const b = e.body!, s = b.wits!, g = w.rng; if (b.life.state || b.downUntil > w.tick || b.inside || (b.seat && /^MedicalScanner/.test(w.get(b.seat)?.p ?? ''))) return; const boss = s.boss ? w.get(s.boss) : undefined, prey = s.prey ? w.get(s.prey) : undefined;
  if (prey) { if (prey.body!.life.state === IS_DEAD || prey.body!.inside || (s.until < w.tick) || (prey.body!.life.state && !(k.way === 'dragon'))) { s.prey = 0; s.way = []; } else {
    const nest = k.way === 'dragon' ? w.get(s.rifts[s.rifts.length - 1]) : undefined; if (nest && !nest.rift!.done && far(nest, prey) > D.leash + 2) { s.prey = 0; s.way = []; return; }
    const d = far(e, prey), seen = d < 12 && clearLine(w, e.x, e.y, prey.x, prey.y); if (seen) s.until = w.ticks(6);
    if (k.way === 'dragon') { if (prey.body!.life.state && d < 1.5) { if (!b.doing) devour(w, e, prey); return; } if (seen && d > 2.4 && d < 8 && w.tick >= s.hot && g.chance(0.05)) power(w, e, 'breath', prey.x, prey.y); }
    if (d < 1.15 && seen) { s.way = []; if (b.beast === 'penguinGrenade') { w.remove(e); explode(w, e.x, e.y, PROTOS.MobGrenadePenguin.bomb!, boss ?? e); return; } if (w.tick >= b.nextUse) attack(w, e, { id: prey.id, x: prey.x, y: prey.y, wide: false }); return; } if (seen && d < 1.7) { walk(w, e, { dx: ((prey.x - e.x) / d) * 127, dy: ((prey.y - e.y) / d) * 127, run: true }); return; }
    if (w.tick >= s.think) { s.think = w.tick + 12 + g.int(8); const p = route(w, e, k, prey.x, prey.y, 1.1); if (p) s.way = p; else if (!s.way.length) { s.prey = 0; s.calm = w.ticks(5); } } follow(w, e, k, true); return; } }
  if (w.tick >= s.think) {
    s.think = w.tick + 10 + g.int(10);
    if (k.way === 'slug' && s.was) { if (b.doing) return; const t = slugWants(w, e); if (t) { if (far(e, t) < 1.4) { power(w, e, 'burrowin'); return; } const p = route(w, e, k, t.x, t.y, 1.1, 500); if (p) { s.way = p; return; } } }
    if (k.key === 'horror' && s.prey && g.chance(0.2)) power(w, e, 'screech');
    if (!(s.calm && s.calm > w.tick) && ((k.way !== 'servant' && !s.pal) || s.order === 'kill' || s.order === 'loose' || (boss && (w.tick - boss.body!.hitAt < 100 || (s.pal && w.tick - (boss.body!.foeAt ?? -999) < 100))))) { const t = look(w, e, k); if (t && !(k.way === 'king' && b.life.food > K.army * 2 && !w.get(s.grudge) && far(e, t) > 6)) { s.prey = t.id; s.until = w.ticks(6); s.way = []; if (g.chance(0.4)) noise(w, e); return; } }
    if (k.way === 'dragon' && rove(w, e, k)) return; if (k.way === 'king' && reign(w, e, k)) return;
    if ((k.way === 'servant' || s.pal) && boss && s.order !== 'loose' && boss.body!.life.state !== IS_DEAD) { if (s.order === 'stay') return; if (far(e, boss) > 3 && !s.way.length) { const p = route(w, e, k, boss.x, boss.y, 1.8, 400); if (p) s.way = p; } if (s.way.length) return; }
    if (k.side === 'vermin') { // out of the way of feet
      let shy: Ent | undefined; for (const t of w.near(e.x, e.y, 2.5)) if (t.body && t !== e && t.body.beast !== b.beast && !t.body.life.state && (kindOf(t)?.side ?? '') !== 'vermin' && far(e, t) < 2.5) { shy = t; break; } if (shy && g.chance(0.6)) { const a = Math.atan2(e.y - shy.y, e.x - shy.x) + g.range(-0.7, 0.7); roam(w, e, k, 1.5, { x: e.x + Math.cos(a) * 3.5, y: e.y + Math.sin(a) * 3.5 }); b.fled = w.ticks(1.5); return; }
    }
    if ((k.side === 'vermin' || k.side === 'pet') && !s.way.length && b.life.food < 160 && !b.doing) { for (const t of w.near(e.x, e.y, 5)) if (t.def.food && !t.holder && !t.def.food.drink && t.soln) { if (far(e, t) < 1) { nibble(w, e, t); return; } const p = route(w, e, k, t.x, t.y, 0.6, 200); if (p) { s.way = p; return; } } }
    if (!s.way.length && g.chance(k.side === 'pet' ? 0.06 : 0.1)) { if (s.home.length && !s.home.includes(w.areaAt(e.x, e.y)?.id ?? '')) { const p = route(w, e, k, ...s.from, 1, 700); if (p) s.way = p; } else roam(w, e, k, 5); }
  }
  if (s.way.length) follow(w, e, k, (b.fled ?? 0) > w.tick || k.side === 'fish');
  if (w.tick > s.quiet) { s.quiet = w.ticks(25 + g.int(90)); if (k.way === 'parrot' && s.heard.length && g.chance(0.6)) w.happenings.push({ k: 'say', who: e.id, name: b.name, text: g.pick(s.heard), ch: 'local', x: e.x, y: e.y }); else if (k.says && (k.side === 'pet' || g.chance(0.3))) w.happenings.push({ k: 'say', who: e.id, name: b.name, text: g.pick(k.says), ch: 'local', x: e.x, y: e.y }); noise(w, e, 0.5); }
}
/** The dragon on its own: a roomy public place, a rift, and nobody near it. */
function rove(w: World, e: Ent, k: Kind): boolean {
  const s = e.body!.wits!, g = w.rng, last = w.get(s.rifts[s.rifts.length - 1]); if (s.way.length || e.body!.doing) return true;
  if (last && (!last.rift!.done || s.rifts.length >= D.rifts)) { if (far(e, last) > 5) { const p = route(w, e, k, last.x, last.y, 2.5, 2500); if (p) s.way = p; return !!p; } if (g.chance(0.12)) roam(w, e, k, 4, last); return true; }
  if (!noRift(w, e) && g.chance(0.5)) { power(w, e, 'rift'); return true; } if (s.weak > w.tick) { if (g.chance(0.1)) roam(w, e, k, 5); return true; }
  for (const a of g.shuffle(['bar', 'cargo', 'engBay', 'hallS', 'hallN', 'hallE', 'hallW', 'medLobby', 'sciHall', 'hydro', 'arrivals', 'lockers', 'evac']).slice(0, 3)) { const at = floorIn(w, a, g); if (!at || s.rifts.some((i) => { const r = w.get(i); return r && Math.hypot(r.x - at[0], r.y - at[1]) < D.apart; })) continue; const p = route(w, e, k, at[0], at[1], 1.2, w.areaAt(e.x, e.y) ? 4000 : 14000); if (p) { s.way = p; s.think = w.ticks(3); return true; } }
  s.think = w.ticks(2); return !w.areaAt(e.x, e.y) && burrow(w, e, k);
}
/** The rat king on its own: eats, and raises rats while it can afford to. */
function reign(w: World, e: Ent, k: Kind): boolean {
  const b = e.body!, s = b.wits!, g = w.rng; let mine = 0; for (const id of w.beasts) { const r = w.get(id)!; if (r.body!.wits!.boss === e.id && r.body!.life.state !== IS_DEAD) mine++; }
  if (mine < 6 && b.life.food > K.army + 45 && g.chance(0.08)) { power(w, e, 'army'); return true; } const mad = w.tick - b.hitAt < 200; if (mad !== (s.order === 'kill')) power(w, e, mad ? 'kill' : 'follow'); if (mad && b.life.food > K.domain + 20 && g.chance(0.1)) power(w, e, 'domain');
  if (!s.way.length && !b.doing && b.life.food < K.max - 20) for (const t of w.near(e.x, e.y, 7)) if (t.def.food && !t.holder && !t.def.food.drink && t.soln) { if (far(e, t) < 1) { nibble(w, e, t); return true; } const p = route(w, e, k, t.x, t.y, 0.6, 300); if (p) { s.way = p; return true; } }
  return false;
}

/** Every tick: the ones that think, the fires they breathe and the rifts they open. */
export function beastTick(w: World) {
  for (const id of w.beasts) {
    const e = w.get(id); if (!e) { w.beasts.delete(id); continue; } const b = e.body!, s = b.wits!, k = KINDS[b.beast!]; if ((s.was || s.rod || b.inside < 0) && shapeTick(w, e)) continue;
    if (b.life.state === IS_DEAD) { if (!b.played && w.tick - (b.diedBeast ?? w.tick) > w.ticks(data.rot) - w.tick) w.remove(e); continue; }
    if ((w.tick + id) % TICK_RATE === 0) {
      if (k.venom && k.venom.more) s.sac = Math.min(k.venom.max, s.sac + k.venom.more); if (k.mend && (k.always || w.tick - b.life.hurtAt > 100)) heal(w, e, k.mend); if (b.beast === 'ratKing') b.life.food = Math.max(0, b.life.food - K.drain);
      if (b.beast === 'dragon') { const last = w.get(s.rifts[s.rifts.length - 1]); for (const r of [...s.rifts]) if (!w.get(r)) { s.rifts = s.rifts.filter((q) => q !== r); s.weak = w.ticks(D.weak); w.tell(id, 'A rift has been broken, and it has taken something out of you.', 'warn'); w.round?.moment('A rift was broken.', true); } if (s.rifts.length >= D.rifts || (last && !last.rift!.done)) s.wait = 0; else if (++s.wait === D.patience - 60) w.tell(id, 'You are coming apart. Open a rift within a minute.', 'warn'); else if (s.wait >= D.patience) { hurtBody(w, e, { Bloodloss: 999 }, { armour: false }); continue; } }
    }
    if (k.way === 'parrot') for (const h of w.happenings) if (h.k === 'say' && h.ch === 'local' && h.who !== id && w.get(h.who)?.body && !w.get(h.who)!.body!.beast && Math.hypot(h.x - e.x, h.y - e.y) < 7 && h.text.length < 90) { s.heard.push(h.text); if (s.heard.length > 12) s.heard.shift(); }
    if (b.beast === 'revenant') { drift(w, e); continue; } if (b.beast === 'blob') { hover(w, e); continue; }
    if (!b.played) wits(w, e, k);
  }
  for (const f of [...w.flames]) { if (f.ball) { if (!rolling(w, f)) w.flames.splice(w.flames.indexOf(f), 1); continue; } if (w.tick >= f.left) { w.flames.splice(w.flames.indexOf(f), 1); continue; } f.x += f.vx * DT; f.y += f.vy * DT; if (w.wallAt(Math.floor(f.x), Math.floor(f.y)) || !w.inside(Math.floor(f.x), Math.floor(f.y)) || w.blocked(Math.floor(f.x), Math.floor(f.y)) && w.doorAt(Math.floor(f.x), Math.floor(f.y))) { f.left = 0; continue; } if ((w.tick - f.at) % 4 === 3) { const k = w.at(Math.floor(f.x), Math.floor(f.y)); if (w.gas.open[k]) w.gas.ignite(k, 1000); for (const t of w.near(f.x, f.y, 0.9)) if (t.body && t.id !== f.by && kindOf(t)?.side !== 'fish' && Math.hypot(t.x - f.x, t.y - f.y) < 0.9) { hurtBody(w, t, { Heat: 6 }, { by: w.get(f.by) }); t.body.life.fire = Math.min(6, t.body.life.fire + 1); t.body.life.burning = true; } } }
  if (w.tick % TICK_RATE === 11) for (const id of w.rifts) {
    const e = w.get(id), r = e?.rift; if (!e || !r) { w.rifts.delete(id); continue; } if (!r.done && ++r.t >= D.charge) { r.done = true; w.touch(e); w.round?.moment(`A rift stands open in ${w.areaAt(e.x, e.y)?.name ?? 'the station'}.`, true); }
    if (!r.told && r.t > D.charge / 2) { r.told = true; const a = w.areaAt(e.x, e.y); w.announce('Hazard desk', SAY.rift.replace('{where}', a?.name ?? 'the station'), 'bad', 'rift', a?.id ?? ''); }
    if (--r.next <= 0) { r.next = D.every; let n = 0; for (const q of w.beasts) if (w.get(q)!.body!.wits!.boss === r.by && w.get(q)!.body!.life.state !== IS_DEAD) n++; if (n < 14) { spawnBeast(w, w.rng.chance(D.shark / (1 + D.shark)) ? 'shark' : 'carp', ...scatter(w, e.x, e.y, 0.5), { boss: r.by }); w.sound('spark', e.x, e.y, 0.7, 10); } }
  }
}
/** Walls and lockers of flesh: struggling inside something alive does nothing at all. */
export const swallowed = (w: World, e: Ent) => !!w.get(e.body!.inside)?.body;
/** Struck by somebody: it remembers. */
export function riled(w: World, e: Ent, by: Ent) { const s = e.body!.wits!, k = kindOf(e)!; if (by === e || (s.pal && by.body && mates(w, e, by)) || (kindOf(by) && kindOf(by)!.side === k.side)) return; if (k.side !== 'vermin') { s.grudge = by.id; s.prey = by.id; s.until = w.ticks(8); s.way = []; s.calm = 0; } else s.think = w.tick; }
/** What somebody sees of what they have become: which creature, what it can do, and how that is going. */
export function selfOf(w: World, e: Ent): object {
  const b = e.body!, s = b.wits!, k = kindOf(e)!, tears = s.rifts.map((i) => { const r = w.get(i)?.rift; return r ? (r.done ? 100 : Math.floor((r.t / D.charge) * 100)) : 0; });
  return { k: k.key, ...(k.key === 'revenant' && { rv: spirit(w, e) }), ...(k.key === 'blob' && { bl: state(w, e) }), pw: POWERS[k.key] ?? [], ...(k.key === 'ratKing' && { food: Math.round(b.life.food / 5) * 5, cost: [K.army, K.domain], order: s.order }), ...(k.key === 'dragon' && { tears, ...(s.wait > 60 && { left: Math.max(0, D.patience - s.wait) }), ...(s.weak > w.tick && { weak: 1 }) }) };
}
/** What they are told on the way in. */
export const brief = (e: Ent) => { const k = kindOf(e)!; return k.key === 'headslug' ? SAY.slug : k.key === 'husk' ? SAY.husk : e.body!.wits!.was ? shapeBrief(e) : k.key === 'dragon' ? SAY.dragon : k.key === 'ratKing' ? SAY.ratKing : k.key === 'revenant' ? SAY.revenant : k.key === 'blob' ? SAY.blob : SAY.beast.replace('{a}', called(e)).replace('{what}', e.body!.wits!.smart ? 'You woke up able to think and talk. What you do with it is up to you.' : k.ghost ?? ''); };
/** Whom one of the dead could step into now. */
export const vacant = (w: World) => [...w.beasts].map((i) => w.get(i)!).filter((e) => { const k = kindOf(e)!; return !e.body!.played && !e.body!.life.state && !!(k.ghost || e.body!.wits!.smart); });
/** Something in the feed. Says how many woke up. */
export function enlighten(w: World, g: Rng): number { const l = g.shuffle([...w.beasts].map((i) => w.get(i)!).filter((e) => !wild(kindOf(e)!) && !e.body!.wits!.smart && !e.body!.life.state)).slice(0, 2 + g.int(4)); for (const e of l) { e.body!.wits!.smart = true; w.tell(e.id, 'You can think. You can talk. You have opinions.'); } return l.length; }
