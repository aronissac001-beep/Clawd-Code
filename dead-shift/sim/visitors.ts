// People who are neither crew nor the Undersigned's: the thief, the changeling, and those who
// turn up later from a locker, from space, or from a slightly different version of today. How they
// arrive, what they are after, what they can buy, and when a goal of theirs is done.
import data from '../content/ours/visitors.json' with { type: 'json' };
import looks from '../content/ours/looks.json' with { type: 'json' };
import { JOB, PROTOS } from './content.ts';
import type { Listing } from './content.ts';
import { floorIn, kindOf } from './beasts.ts';
import { endow, teach, wares } from './gifts.ts';
import { formOf } from './flesh.ts';
import { IS_DEAD } from './life.ts';
import { TECHS } from './recipes.ts';
import type { Goal, Role, Round } from './round.ts';
import type { Eid, Ent, Look, World } from './world.ts';

export type Kind = keyof typeof data.kinds;
export const KIND = data.kinds as Record<string, { call: string; you: string; tag: string; title: string; ghost?: string; coin: string[]; text: string }>;
export const VISITORS = Object.keys(data.kinds);
const T = data.thief, L = data.ling, N = data.ninja;
const alive = (e: Ent | undefined) => !!e?.body && e.body.life.state !== IS_DEAD && !e.body.life.zombie;
const crewOf = (r: Round) => r.w.crew().filter(alive);

export function cast(r: Round, e: Ent, k: Kind, goals: Goal[], tc = 0): Role {
  const o: Role = { id: e.id, name: e.body!.name, job: e.body!.job, tc, goals, words: [], bought: [], stock: {}, tally: {}, at: r.now, k }; r.roles.set(e.id, o); r.w.log(e.id, `became the ${KIND[k].title.toLowerCase()}`); r.w.happenings.push({ k: 'role', to: e.id }); return o;
}
const escape = (hard = 1.3): Goal => ({ k: 'escape', hard, text: 'Leave on the evacuation shuttle, alive and not in cuffs.' });
const live: Goal = { k: 'live', hard: 0, text: 'Still be alive when the shift ends.' };
const pack = (w: World, e: Ent, ids: string[]) => { const bag = w.get(e.body!.slots.back); for (const p of ids) { if (!PROTOS[p]) continue; const it = w.create(p, e.x, e.y); if (!(bag && w.store(it, bag))) w.toFloor(it, e.x, e.y); } e.body!.invVer++; };

// ---- the thief -----------------------------------------------------------------------------------
export function thieves(r: Round): boolean {
  const n = Math.max(1, Math.min(T.max, Math.floor(crewOf(r).length / T.each))), l = r.choose(n, 'thief');
  for (const e of l) { const o = cast(r, e, 'thief', lootFor(r, e), T.picks); e.body!.mild = true; const bag = r.w.get(e.body!.slots.back), it = r.w.create('ThiefBeacon', e.x, e.y); if (!(bag && r.w.store(it, bag))) r.w.toFloor(it, e.x, e.y); o.beacon = it.id; e.body!.invVer++; } return l.length > 0;
}
/** SS14: usually one big thing first, then small ones until the difficulty is used up. Here the big things are the pets, which can walk. */
function lootFor(r: Round, e: Ent): Goal[] {
  const g = r.rng, w = r.w, out: Goal[] = []; let left = T.maxDifficulty;
  if (g.chance(T.big)) { const l = [...w.beasts].map((i) => w.get(i)!).filter((q) => alive(q) && (data.pets as Record<string, number>)[q.body!.beast!] <= left); if (l.length) { const p = g.pick(l), hard = (data.pets as Record<string, number>)[p.body!.beast!]; left -= hard; out.push({ k: 'pet', who: p.id, name: p.body!.name, hard, text: `Take ${p.body!.name}, alive, and have them beside your beacon when the shift ends.` }); } }
  const held = new Map<string, number>(), here = (re: string) => { let n = held.get(re); if (n == null) { const x = new RegExp(re); n = 0; for (const q of w.ents.values()) if (q.def.item && x.test(q.p)) n++; held.set(re, n); } return n; };
  for (let i = 0; i < T.tries; i++) {
    const s = g.weighted(data.take, (q) => ('w' in q ? (q as { w: number }).w : 1)); if (s.hard > left || (s.not as string[]).includes(e.body!.job) || out.some((o) => o.k === 'take' && o.item === s.what)) continue; const there = here(s.what); if (there < s.n[0]) continue;
    const n = s.n[0] + g.int(Math.min(s.n[1], there) - s.n[0] + 1); left -= s.hard; out.push({ k: 'take', item: s.what, n, hard: s.hard, text: n > 1 ? `Collect ${n} ${s.name}.` : `Take ${s.name}.` });
  }
  if (!out.length) out.push({ k: 'take', item: '^RubberStamp', n: 3, hard: 0.6, text: 'Collect 3 rubber stamps.' }); return [...out, escape()];
}
/** What counts as theirs: on them, or beside their beacon, bags and lockers included. */
function hoard(w: World, o: Role): Ent[] {
  const out: Ent[] = [], me = w.get(o.id), add = (i: Eid, n: number) => { const q = w.get(i); if (!q) return; out.push(q); if (n < 6) for (const c of q.items ?? []) add(c, n + 1); };
  if (me?.body) for (const i of [...me.body.hands, ...Object.values(me.body.slots)]) add(i, 0); const b = w.get(o.beacon ?? 0); if (b) { const at = w.where(b); for (const q of w.near(at.x, at.y, T.range)) if (!q.body && Math.hypot(q.x - at.x, q.y - at.y) <= T.range && !(b.holder && q === w.owner(b))) add(q.id, 0); } return [...new Set(out)];
}

// ---- the sworn pair --------------------------------------------------------------------------------
/** Two of the crew with one set of orders between them: what either does counts for both. */
export function swear(r: Round): boolean {
  const l = r.choose(2, 'sworn'); if (l.length < 2) return false; const g = r.rng, out: Goal[] = [], pool = crewOf(r).filter((e) => !l.includes(e) && !e.body!.chassis && !r.roles.has(e.id));
  const v = pool.length ? g.pick(pool) : null; if (v) { const n = v.body!.name; out.push({ k: 'head', who: v.id, name: n, hard: 2, text: `See to it that ${n}, the ${JOB[v.body!.job].name}, is dead when the shift ends.` }); }
  const s = r.prize(l.map((e) => e.body!.job)); if (s) out.push({ k: 'steal', item: s.item, hard: s.hard, text: `Steal ${s.name}. Either of you may be holding it when the shift ends.` });
  for (const e of l) { const o = cast(r, e, 'sworn', [...out.map((q) => ({ ...q })), { k: 'escape', hard: 1.5, text: 'Leave on the evacuation shuttle together, both alive and neither in cuffs.' }]); o.with = l.filter((q) => q !== e).map((q) => q.id); } return true;
}

// ---- those who come later ----------------------------------------------------------------------------
export const anyLook = (r: Round): Look => { const g = r.rng, body = g.chance(0.5) ? 'm' as const : 'f' as const; return { body, skin: g.pick(looks.skin), hair: g.pick(body === 'm' ? looks.hair_m : looks.hair_f), hairColor: g.pick(looks.hairColor), beard: '', eyes: g.pick(looks.eyes) }; };
const dark = (r: Round): [number, number] | null => { for (const a of r.rng.shuffle(r.w.map.areas.filter((q) => q.maint && !/^(rock|solar|yard)/.test(q.id)))) { const at = floorIn(r.w, a.id, r.rng); if (at && ![...r.w.bodies].some((i) => { const e = r.w.get(i)!; return Math.hypot(e.x - at[0], e.y - at[1]) < 7; })) return at; } return null; };
/** Early on, somebody from the crew list turns out to be them. Later it is whoever is dead and willing. */
function arrive(r: Round, pull: boolean, k: Kind, name: string, job: string, look: Look, at: [number, number]): Ent { const e = r.w.spawnBody(name, job, look, ...at); e.body!.guest = true; r.w.happenings.push({ k: 'draft', from: pull ? r.choose(1, k)[0]?.id ?? 0 : 0, to: e.id }); if (!pull && KIND[k].ghost) r.w.happenings.push({ k: 'offer', kind: k }); return e; }
const named = (r: Round, l: string[][]) => `${r.rng.pick(l[0])} ${r.rng.pick(l[1])}`;

export function clone(r: Round, pull = false): boolean {
  const g = r.rng, w = r.w, l = crewOf(r).filter((e) => !e.body!.chassis && !r.teams.has(e.id) && !e.body!.gifts && ![...r.roles.values()].some((q) => q.k === 'clone' && q.goals.some((o) => 'who' in o && o.who === e.id))), at = dark(r); if (!l.length || !at) return false; const t = g.pick(l), b = t.body!, was = r.roles.get(t.id);
  const e = arrive(r, pull, 'clone', b.name, b.job, { ...b.look }, at); pack(w, e, ['ToolboxMechanicalFilled', 'ClothingHandsGlovesColorYellow']);
  cast(r, e, 'clone', [{ k: 'head', who: t.id, name: b.name, hard: 1, text: `See to it that the other ${b.name} is dead when the shift ends.` }, ...(was ? was.goals.filter((q) => q.k !== 'escape' && q.k !== 'die').map((q) => ({ ...q })) : []), escape()]); r.moment(data.say.clone.replace('{name}', b.name), true); return true;
}
export function skeleton(r: Round, pull = false): boolean {
  const g = r.rng, w = r.w, l = [...w.ents.values()].filter((e) => e.locker && !e.locker.open && !e.holder && /^Closet/.test(e.p) && ![...w.bodies].some((i) => w.get(i)!.body!.inside === e.id)); if (!l.length) return false; const box = g.pick(l);
  const e = arrive(r, pull, 'skeleton', g.pick(data.names.skeleton), 'Skeleton', { body: 'm', skin: '#ffffff', hair: '', hairColor: '', beard: '', eyes: '' }, [box.x, box.y]); e.body!.bones = true; e.body!.inside = box.id; cast(r, e, 'skeleton', []); r.moment(data.say.skeleton, true); return true;
}
export function wizard(r: Round, first: boolean): boolean {
  const at = dark(r); if (!at) return false; const e = arrive(r, first, 'wizard', named(r, data.names.wizard), 'Wizard', { ...anyLook(r), beard: r.rng.chance(0.6) ? 'fullbeard' : '' }, at); endow(r.w, e, 'wizard'); const set = r.rng.pick(data.jobs.Wizard.sets); ['outer', 'head'].forEach((s, i) => r.w.put(r.w.create(set[i], ...at), e, s));
  cast(r, e, 'wizard', [{ k: 'chaos', hard: 0, text: 'Make sure nobody here forgets tonight.' }, live], data.wizard.points); r.moment(data.say.wizard, true); return true;
}
/** An outer door with space on the far side, and a place to stand before it. */
export function doorstep(r: Round): [number, number] | null {
  const w = r.w, l: [number, number][] = []; for (const id of w.doors) { const d = w.get(id)!; if (!/External/.test(d.p) || /Shuttle/.test(d.p) || d.bolt) continue; const x = Math.floor(d.x), y = Math.floor(d.y); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!w.floorAt(x + a, y + b) && !w.wallAt(x + a, y + b)) l.push([x + a + 0.5, y + b + 0.5]); } return l.length ? r.rng.pick(l) : null;
}
export function ninja(r: Round, pull = false): boolean {
  const w = r.w, g = r.rng, at = doorstep(r) ?? dark(r); if (!at) return false; const e = arrive(r, pull, 'ninja', named(r, data.names.ninja), 'Ninja', anyLook(r), at), G = endow(w, e, 'ninja', ['gloves', 'cloak', 'dash', 'blade', 'star', 'pulse'], N.cell), blade = w.create('EnergyKatana', ...at); w.put(blade, e, 'belt'); G.own = blade.id;
  const tank = w.create('OxygenTankFilled', ...at); w.put(tank, e, 'suitstorage'); e.body!.life.internals = true;
  const doors = N.doors[0] + g.int(N.doors[1] - N.doors[0] + 1), sci = Math.min(TECHS.size, 9 + g.int(5)), areas = w.map.areas.filter((a) => !a.maint && !/Shuttle$|^(hall|raider|tank|pod|solar|yard|rock|space|arrivals|evac|vault|ai)/.test(a.id)), where = areas.length ? g.pick(areas) : null;
  cast(r, e, 'ninja', [{ k: 'tally', what: 'doors', n: doors, hard: 1, text: `Force ${doors} doors with your gloves.` }, { k: 'tally', what: 'science', n: sci, hard: 1, text: `Copy ${sci} finished technologies from a research server.` }, ...(where ? [{ k: 'tally', what: 'charge', n: 1, at: where.id, hard: 1, text: `Set off your charge in ${where.name}.` } as Goal] : []), { k: 'tally', what: 'call', n: 1, hard: 1, text: 'Tell somebody dangerous where this station is, from a communications console.' }, { k: 'tally', what: 'wanted', n: 1, hard: 1, text: 'Have the whole crew declared wanted, at a criminal records computer.' }, { k: 'spare', n: N.kills, hard: 0, text: `Kill no more than ${N.kills}.` }, live]);
  if (where) pack(w, e, ['SpiderCharge']); r.moment(data.say.ninja, true); return true;
}

// ---- the changeling ---------------------------------------------------------------------------------------
function lingGoals(r: Round, e: Ent): Goal[] {
  const g = r.rng, out: Goal[] = [], team = [...r.roles.keys()], l = () => crewOf(r).filter((q) => q !== e && !q.body!.chassis && !team.includes(q.id) && !out.some((o) => 'who' in o && o.who === q.id));
  const eat = 3 + g.int(2); out.push({ k: 'tally', what: 'eat', n: eat, hard: 1, text: `Devour ${eat} of the crew.` }); if (g.chance(0.5)) { const n = 8 + g.int(3); out.push({ k: 'tally', what: 'dna', n, hard: 1, text: `Collect ${n} different people, eaten or stung.` }); } else if (l().length) { const v = g.pick(l()), n = v.body!.name; out.push({ k: 'kill', who: v.id, name: n, hard: 2, text: `Kill ${n}, the ${JOB[v.body!.job].name}, or make sure they miss the shuttle.` }); }
  const c = l(); if (c.length && g.chance(0.6)) { const v = g.pick(c), n = v.body!.name; out.push({ k: 'face', who: v.id, name: n, hard: 1.5, text: `Leave on the shuttle as ${n}, with their face and their card.` }); } else out.push(escape()); return out;
}
function curse(r: Round, e: Ent, late = false) { const g = endow(r.w, e, 'ling', ['devour', 'become', 'stasis'], L.chem, L.gain); g.forms.push(formOf(r.w, e)); e.body!.life.immune = true; const o = cast(r, e, 'ling', lingGoals(r, e), L.dna); if (late) o.at = r.now; }
export function lings(r: Round): boolean { const l = r.choose(Math.max(1, Math.min(L.max, Math.floor(crewOf(r).length / L.each))), 'ling'); for (const e of l) curse(r, e); return l.length > 0; }
export function spaceLing(r: Round, pull = false): boolean { const at = dark(r); if (!at) return false; const g = r.rng, look = anyLook(r), e = arrive(r, pull, 'ling', g.pick(data.names.stranger), 'Stranger', look, at); curse(r, e, true); r.moment(data.say.ling, true); return true; }

// ---- what counts -----------------------------------------------------------------------------------------------
/** Goals only these people have. Undefined for the rest. */
export function met(r: Round, o: Role, g: Goal, gone: boolean, away: (e: Ent) => boolean): boolean | undefined {
  const w = r.w, me = w.get(o.id); switch (g.k) {
    case 'take': { const x = new RegExp(g.item); return hoard(w, o).filter((q) => x.test(q.p)).length >= g.n; }
    case 'pet': { const t = w.get(g.who), b = w.get(o.beacon ?? 0); if (!t || !b || !alive(t) || !kindOf(t)) return false; const at = w.where(b); return !b.holder && Math.hypot(t.x - at.x, t.y - at.y) <= T.range + 0.6; }
    case 'tally': return (o.tally[g.what] ?? 0) >= g.n;
    case 'live': return !!me && me.body!.life.state !== IS_DEAD;
    case 'chaos': return true;
    case 'spare': return (r.stats.get('kills')?.get(o.name) ?? 0) <= g.n;
    case 'face': return !!me && alive(me) && !me.body!.cuffs && gone && away(me) && me.body!.guise?.name === g.name && !!me.body!.gifts?.forms.includes(me.body!.guise) && w.wornId(me)?.idName === g.name;
  } return undefined;
}
/** How far along: only for goals that are counted. */
export function along(r: Round, o: Role, g: Goal): [number, number] | null {
  if (g.k === 'tally' && g.n > 1) return [Math.min(g.n, o.tally[g.what] ?? 0), g.n]; if (g.k === 'take' && g.n > 1) { const x = new RegExp(g.item); return [Math.min(g.n, hoard(r.w, o).filter((q) => x.test(q.p)).length), g.n]; } return null;
}

// ---- what they can have ------------------------------------------------------------------------------------------
/** Pages from one path shut the others. */
const shut = (o: Role, path?: string) => !!path && wares(o.k!).some((q) => q.path && q.path !== path && (o.stock[q.id] ?? 0) > 0);
export const stockOf = (o: Role): (Listing & { left: number })[] => wares(o.k!).map((i) => ({ id: i.id, item: i.items?.[0] ?? '', name: i.name, desc: i.desc, cost: i.cost, cat: i.cat, ...(i.stock && { stock: i.stock }), left: shut(o, i.path) ? 0 : i.stock == null ? -1 : i.stock - (o.stock[i.id] ?? 0) }));
/** Hands over what was paid for. */
export function deliver(w: World, me: Ent, kind: string, id: string) { const i = wares(kind).find((q) => q.id === id); if (!i) return; if (i.gift) teach(me, i.gift); { const q = w.round?.readers.get(me.id); if (q && i.path) q.path = i.path as typeof q.path; } if (i.items) pack(w, me, i.items); w.sound('pickup', me.x, me.y, 0.25, 3); }
