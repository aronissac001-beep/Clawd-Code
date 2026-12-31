// Heart, lungs, liver and eyes. Each wears out by what is done to it, goes on working badly, and at the end stops.
// A knife mends what is only worn. What has stopped has to be replaced: out of somebody dead, or grown in the
// cloning pod. SS14 has organs but nothing that harms them one by one, so the sums here are ours, after SS13.
import data from '../content/ours/medicine.json' with { type: 'json' };
import type { Hurt } from './content.ts';
import { rotten } from './rot.ts';
import { IS_DEAD, begin, hurtBody, tire } from './life.ts';
import type { Life } from './life.ts';
import { scatter } from './systems.ts';
import type { Ent, World } from './world.ts';

const D = data.organs; export type Organ = keyof typeof D.names;
export const ORGANS = Object.keys(D.names) as Organ[], organName = (k: string): string => D.names[k as Organ] ?? k, ITEM = D.items as Record<Organ, string>;
export const isOrgan = (k: string): k is Organ => k in D.names;
const plain = (e: Ent) => { const b = e.body!; return !b.chassis && !b.beast && !b.bones && !b.life.zombie; }, many = (k: Organ) => k === 'lungs' || k === 'eyes';
export const worn = (l: Life, k: Organ) => l.organ?.[k] ?? 0;
/** Working badly, or not at all. */
export const weak = (l: Life, k: Organ) => worn(l, k) >= D.weak, failed = (l: Life, k: Organ) => worn(l, k) >= D.dead;
/** Harm to one of them. What happens when it goes is told once, at the moment it does. */
export function wear(w: World, e: Ent, k: Organ, n: number) {
  if (!plain(e) || e.body!.life.state === IS_DEAD || !(n > 0)) return; const l = e.body!.life, was = worn(l, k), now = Math.min(D.dead, was + n); if (was >= D.dead) return; (l.organ ??= {})[k] = now;
  if (was < D.weak && now >= D.weak) w.tell(e.id, D.say[k][0], 'warn'); if (now >= D.dead) { w.tell(e.id, D.say[k][1], 'warn'); w.log(e.id, `lost the use of their ${D.names[k]}`); }
}
/** What a blow does further in: a shock goes to the heart. */
export function jolt(w: World, e: Ent, got: Hurt) { if ((got.Shock ?? 0) >= D.shock.from) wear(w, e, 'heart', got.Shock * D.shock.per); }
/** A torch looked at with nothing over the eyes. */
export function glare(w: World, e: Ent, sec: number) { if (sec < 0.5 || !plain(e) || Object.values(e.body!.slots).some((i) => w.get(i)?.def.flashproof)) return; wear(w, e, 'eyes', D.weld); if (w.rng.chance(0.4)) w.tell(e.id, 'The arc leaves spots in your eyes. Something over them would help.', 'warn'); }
/** How much of a breath the lungs still take in. */
export const draws = (l: Life) => (!l.organ?.lungs ? 1 : failed(l, 'lungs') ? 0 : weak(l, 'lungs') ? D.short : 1);
/** Once every breath: bad air, hot air and no air. */
export function inhale(w: World, e: Ent, toxin: number, hot: number) { const l = e.body!.life; if (toxin > 0.4) wear(w, e, 'lungs', D.air.toxin); if (hot > D.air.over) wear(w, e, 'lungs', D.air.hot); if (l.choking) wear(w, e, 'lungs', D.air.none); }
/** Every three seconds, for the living. */
export function labour(w: World, e: Ent) {
  if (!plain(e)) return; const l = e.body!.life; if (l.state) wear(w, e, 'heart', D.crit); if (l.drunk > D.drunk.over) wear(w, e, 'liver', D.drunk.per); if ((l.dmg.Poison ?? 0) > D.poison.over) wear(w, e, 'liver', D.poison.per);
  const o = l.organ; if (!o) return; const quiet = { armour: false, quiet: true }, eyes = l.chem?.Oculine ? D.drops : D.rest;
  for (const k of ORGANS) if (o[k] && (o[k]! < D.weak || (k === 'eyes' && l.chem?.Oculine && o[k]! < D.dead))) { o[k] = Math.max(0, o[k]! - (k === 'eyes' ? eyes : D.rest)); if (!o[k]) delete o[k]; } if (!Object.keys(o).length) { l.organ = undefined; return; }
  if (failed(l, 'heart')) hurtBody(w, e, { Asphyxiation: D.stop.heart }, quiet); else if (weak(l, 'heart') && !l.state && w.rng.chance(D.pang.odds)) { tire(w, e, D.pang.tire); w.tell(e.id, 'Your chest tightens.', 'warn'); }
  if (failed(l, 'liver')) hurtBody(w, e, { Poison: D.stop.liver }, quiet); else if (weak(l, 'liver') && l.drunk > 0) hurtBody(w, e, { Poison: D.slow }, quiet);
  if (weak(l, 'lungs') && !l.state && w.rng.chance(D.pang.odds)) w.happenings.push({ k: 'emote', who: e.id, name: w.nameOf(e), text: 'wheezes.', x: e.x, y: e.y });
}
/** What a scanner calls them. */
export const organNotes = (l: Life): string[] => ORGANS.filter((k) => weak(l, k)).map((k) => `${worn(l, k) > D.dead ? 'Missing' : failed(l, k) ? 'Failed' : 'Damaged'} ${D.names[k]}`);
/** What a knife could do about them: mend what is only worn, or take a good one out of somebody dead. */
export const cuts = (l: Life): { op: 'organ' | 'take'; part: string }[] => (l.state === IS_DEAD ? ORGANS.filter((k) => !failed(l, k)).map((part) => ({ op: 'take' as const, part })) : ORGANS.filter((k) => weak(l, k) && !failed(l, k)).map((part) => ({ op: 'organ' as const, part })));
export function mended(l: Life, k: string) { if (!l.organ) return; delete l.organ[k as Organ]; if (!Object.keys(l.organ).length) l.organ = undefined; }
export function takeOut(w: World, t: Ent, k: Organ): Ent { const l = t.body!.life, it = w.create(ITEM[k], ...scatter(w, t.x, t.y, 0.3)); it.level = rotten(l) ? D.dead : worn(l, k); it.label = w.nameOf(t) === 'Unknown' ? undefined : w.nameOf(t); (l.organ ??= {})[k] = D.dead + 1; return it; }
/** Holding one to somebody whose own has stopped. Null when it is not an organ, or theirs still works. */
export function graft(w: World, a: Ent, t: Ent, it: Ent, place: number, lying: boolean): boolean | null {
  const k = ORGANS.find((q) => ITEM[q] === it.p); if (!k || !t.body || !plain(t) || a.body!.combat) return null; const no = (s: string) => { w.tell(a.id, s, 'warn'); return false; };
  if (!failed(t.body.life, k)) return no(`Their own ${D.names[k]} still ${many(k) ? 'work' : 'works'}.`); if (t === a) return no('You cannot do that to yourself.'); if (!lying) return no('Lay them down first, on a table if there is one.');
  return begin(w, a, `Putting in the ${D.names[k]}`, D.fit.sec, () => {
    const l = t.body!.life; if (!w.get(it.id) || !failed(l, k)) return; if (!w.rng.chance(place)) { hurtBody(w, t, { ...D.fit.hurt }, { armour: false, quiet: true }); w.tell(a.id, 'It slips. Try again.', 'warn'); return; }
    if (worn(l, k) === D.dead) { const old = takeOut(w, t, k); old.level = D.dead; old.label = 'dead'; } w.remove(it); mended(l, k); if ((it.level ?? 0) > 0) (l.organ ??= {})[k] = Math.min(D.dead, it.level!); a.body!.invVer++; w.sound('bandage', t.x, t.y, 0.7, 8);
    w.tell(a.id, `${many(k) ? 'They take' : 'It takes'}.`); w.tell(t.id, D.say[k][2]); w.round?.count('surgery', a.id); w.log(a.id, `gave ${t.body!.name} a new ${D.names[k]}`);
  }, t.id);
}
export const organText = (t: Ent) => (ORGANS.some((k) => ITEM[k] === t.p) ? ((t.level ?? 0) >= D.dead ? 'It has had it.' : (t.level ?? 0) >= D.weak ? 'It has seen better days.' : 'It is in good order.') : '');
