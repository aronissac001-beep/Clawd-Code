// Where a blow lands. SS14 hurts the whole body at once, and its numbers stay: a hit does what it always did. What is
// ours is what comes with it, by the part it struck: an arm may let go of what it held, a leg may give way, a bare head
// may ring, and a blade on a part already badly cut may take it off. What comes off can be put back, or replaced in metal.
import data from '../content/ours/medicine.json' with { type: 'json' };
import type { Hurt } from './content.ts';
import { clings } from './contraband.ts';
import { loose } from './crime.ts';
import { BRUTE, BURN, IS_DEAD, begin, die, hurtBody, sum, tire } from './life.ts';
import type { Life } from './life.ts';
import { scatter } from './systems.ts';
import { HANDS } from './world.ts';
import type { Ent, World } from './world.ts';

export type Part = 'head' | 'chest' | 'armR' | 'armL' | 'legR' | 'legL';
const D = data.limbs, NAMES = D.names as Record<Part, string>, ITEMS = D.items as Record<string, string>, METAL = D.metal as Record<string, string>;
export const PARTS = Object.keys(NAMES) as Part[];
export const isPart = (s: unknown): s is Part => typeof s === 'string' && Object.hasOwn(NAMES, s);
export const partName = (k: Part) => NAMES[k];
export const boneIn = (k: Part) => (D.bone as Record<Part, string>)[k];
/** People made of the usual pieces. */
const whole = (e: Ent) => { const b = e.body; return !!b && !b.chassis && !b.beast && !b.bones; };
export const lacks = (e: Ent | undefined, k: Part) => !!e?.body?.life.lost?.includes(k);
const ARM: Partial<Record<Part, 0 | 1>> = { armR: 0, armL: 1 };
export const isStump = (it: Ent | undefined) => it?.p === 'Stump';

/** Which part a blow aimed at `want` really lands on. Nobody dodges lying down. */
export function landing(w: World, t: Ent, want: Part, odds = D.aim): Part {
  const l = t.body!.life, still = l.state > 0 || l.asleep > w.tick, k = still || w.rng.chance(odds) ? want : w.rng.weighted(PARTS, (p) => (D.spread as Record<Part, number>)[p]); return l.lost?.includes(k) ? 'chest' : k;
}
export const meleeOdds = D.aim, shotOdds = D.shot;
/** What each part has taken, never more in all than the wounds that are still open. */
export function partsOf(l: Life, less = 0): Partial<Record<Part, number>> {
  const p = l.parts; if (!p) return {}; const have = Math.max(0, sum(l.dmg, BRUTE) + sum(l.dmg, BURN) - less), all = Object.values(p).reduce((n, v) => n + v, 0); return all > have ? Object.fromEntries(Object.entries(p).map(([k, v]) => [k, (v * have) / all])) : p;
}
/** What a blow does besides hurt, once it has landed on `k`. */
export function landed(w: World, e: Ent, k: Part, got: Hurt, by?: Ent, blast = false) {
  if (!whole(e)) return; const b = e.body!, l = b.life, n = sum(got, BRUTE) + sum(got, BURN); if (n <= 0) return; const p = (l.parts = { ...partsOf(l, n) }); p[k] = (p[k] ?? 0) + n; const up = !l.state && l.asleep <= w.tick;
  if (up) {
    const h = ARM[k]; if (h != null && w.rng.chance(Math.min(D.drop.most, n / D.drop.per))) { const it = w.get(b.hands[h]); if (it && !it.fixed && !clings(it)) { w.toFloor(it, ...scatter(w, e.x, e.y, 0.4)); w.sound('drop', e.x, e.y, 0.5); w.tell(e.id, `Your ${NAMES[k]} goes numb. The ${it.def.name} falls out of your hand.`, 'warn'); } }
    if (/^leg/.test(k) && b.downUntil <= w.tick && !b.seat && w.rng.chance(Math.min(D.trip.most, n / D.trip.per))) { w.fall(e, D.trip.sec); w.tell(e.id, `Your ${NAMES[k]} goes from under you.`, 'warn'); }
    if (k === 'head' && (got.Blunt ?? 0) >= D.daze.from && !w.get(b.slots.head)?.def.armor && w.rng.chance(Math.min(D.daze.most, got.Blunt / D.daze.per))) { l.dazed = Math.max(l.dazed, w.ticks(D.daze.sec)); tire(w, e, D.daze.tire); w.tell(e.id, 'Your head rings.', 'warn'); }
  }
  if (k === 'chest') return; const sore = p[k]!, C = D.cut, edge = got.Slash ?? 0;
  if (blast ? n >= D.blast.from && k !== 'head' && w.rng.chance(Math.min(D.blast.most, n / D.blast.per)) : edge >= C.slash && (k === 'head' ? l.state > 0 && sore >= C.head : sore >= C.sore) && w.rng.chance(Math.min(C.most, sore / C.per))) sever(w, e, k, by);
}
/** Off it comes. */
export function sever(w: World, e: Ent, k: Part, by?: Ent, clean = false): Ent | undefined {
  if (!whole(e) || k === 'chest' || lacks(e, k)) return; const b = e.body!, l = b.life, iron = l.iron?.includes(k), who = w.nameOf(e), at = w.where(e);
  const it = w.create(iron ? METAL[k] : ITEMS[k], ...scatter(w, at.x, at.y, clean ? 0.3 : 0.8)); if (!iron) { it.color = b.life.zombie ? undefined : b.look.skin; it.label = who === 'Unknown' ? undefined : who; it.mind = k === 'head' ? e.id : undefined; }
  if (iron) l.iron = l.iron!.filter((q) => q !== k); (l.lost ??= []).push(k); if (l.parts) delete l.parts[k]; const bone = l.sore?.[boneIn(k)]; if (bone && !PARTS.some((q) => q !== k && boneIn(q) === boneIn(k) && !lacks(e, q))) delete l.sore![boneIn(k)]; if (l.sore && !Object.keys(l.sore).length) l.sore = undefined;
  if (k === 'head') for (const s of ['head', 'mask', 'eyes', 'ears']) { const q = w.get(b.slots[s]); if (q && !q.fixed) w.toFloor(q, ...scatter(w, at.x, at.y, 0.6)); }
  if (!iron && l.state !== IS_DEAD) l.bleed = Math.min(10, l.bleed + (clean ? 1 : D.bleed)); stumps(w, e); if (b.cuffs && ARM[k] != null) loose(w, e);
  b.lookVer++; b.invVer++; if (!clean) { w.sound('chop', at.x, at.y, 1, 14); w.happenings.push({ k: 'emote', who: e.id, name: who, text: `loses their ${NAMES[k]}!`, x: at.x, y: at.y }); if (l.state !== IS_DEAD) w.fall(e, 2); } w.tell(e.id, k === 'head' ? 'That was your head.' : `Your ${NAMES[k]} is gone.`, 'warn'); w.log(by?.id ?? e.id, by && by !== e ? `cut off ${b.name}'s ${NAMES[k]}` : `lost their ${NAMES[k]}`);
  if (k === 'head' && l.state !== IS_DEAD) die(w, e); if (k === 'head') w.round?.moment(`${b.name} lost their head.`); return it;
}
/** A missing arm keeps its hand full of nothing, so everything that asks for a free hand gets the right answer. */
export function stumps(w: World, e: Ent) {
  const b = e.body!; for (const k of ['armR', 'armL'] as const) { const i = ARM[k]!, it = w.get(b.hands[i]), gone = lacks(e, k);
    if (gone && !isStump(it)) { if (it?.fixed) w.remove(it); else if (it) w.toFloor(it, ...scatter(w, e.x, e.y, 0.4)); const s = w.create('Stump', e.x, e.y); w.put(s, e, HANDS[i]); s.fixed = e.id; } else if (!gone && isStump(it)) w.remove(it!); }
  if (isStump(w.get(b.hands[b.active])) && !isStump(w.get(b.hands[1 - b.active]))) b.active = (1 - b.active) as 0 | 1; b.invVer++; b.lookVer++;
}
/** Everything back where it belongs: a new body, or one that grows its own. */
export function regrow(w: World, e: Ent) { const l = e.body!.life; l.organ = undefined; if (!l.lost && !l.parts) return; l.lost = l.iron = l.parts = undefined; stumps(w, e); }
/** How fast somebody gets about on what legs they have. */
export const legs = (e: Ent) => { const n = ['legR', 'legL'].filter((k) => lacks(e, k as Part)).length; return n > 1 ? D.noLegs : n ? D.oneLeg : 1; };

const partFor = (it: Ent): { k: Part; iron: boolean } | null => { for (const [k, p] of Object.entries(ITEMS)) if (p === it.p) return { k: k as Part, iron: false }; for (const [k, p] of Object.entries(METAL)) if (p === it.p) return { k: k as Part, iron: true }; return null; };
/** Holding a limb to somebody who lacks that one. Null when it is not a limb, or nothing is missing there. */
export function refit(w: World, a: Ent, t: Ent, it: Ent, place: number, lying: boolean): boolean | null {
  const q = partFor(it); if (!q || !whole(t) || a.body!.combat) return null; const no = (s: string) => { w.tell(a.id, s, 'warn'); return false; }; if (!lacks(t, q.k)) return t.body!.life.lost?.length ? no(`Their ${NAMES[q.k]} is where it should be.`) : null;
  if (t === a) return no('You cannot do that to yourself.'); if (!lying) return no('Lay them down first, on a table if there is one.'); if (q.k === 'head' && it.mind !== t.id) return no('That is not their head.');
  return begin(w, a, `Attaching the ${NAMES[q.k]}`, D.fit.sec, () => {
    if (!w.get(it.id) || !lacks(t, q.k)) return; const l = t.body!.life; if (!w.rng.chance(place)) { hurtBody(w, t, { ...D.fit.hurt }, { armour: false, quiet: true }); w.tell(a.id, 'It will not hold. Try again.', 'warn'); return; }
    w.remove(it); l.lost = l.lost!.filter((k) => k !== q.k); if (!l.lost.length) l.lost = undefined; if (q.iron) (l.iron ??= []).push(q.k); stumps(w, t); w.sound(q.iron ? 'ratchet' : 'bandage', t.x, t.y, 0.7, 8); a.body!.invVer++; w.tell(a.id, 'It holds.'); w.tell(t.id, `You have a ${NAMES[q.k]} again.`); w.round?.count('surgery', a.id); w.log(a.id, `gave ${t.body!.name} ${q.iron ? 'a metal' : 'back their'} ${NAMES[q.k]}`);
  }, t.id);
}
/** What anybody can see is missing or made of metal. */
export function missing(e: Ent): string[] { const l = e.body?.life; return [...(l?.lost ?? []).map((k) => `Their ${NAMES[k]} is missing.`), ...(l?.iron ?? []).map((k) => `Their ${NAMES[k]} is made of metal.`)]; }
/** For their own screen: each part from 0, fine, to 4, ruined; 5 is gone; metal ones are told apart. */
export function doll(e: Ent): number[] | undefined {
  if (!whole(e)) return; const l = e.body!.life, p = partsOf(l); if (!l.lost && !l.iron && !Object.values(p).some((v) => v >= 3)) return []; return PARTS.map((k) => (l.lost?.includes(k) ? 5 : Math.min(4, Math.ceil(((p[k] ?? 0) - 2.99) / 15)) + (l.iron?.includes(k) ? 10 : 0)).valueOf()).map((n) => Math.max(0, n));
}
