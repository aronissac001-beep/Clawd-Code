// Things that go round. A strain is made up when it first turns up: a name, a few symptoms, one thing that kills it.
// It rides on coughs and hands, a mask stops most of it, a body gets over a mild one by itself, and a swab in the
// pathogen analyser tells Medical what it is and makes a vaccine. SS14 took its diseases out; the rules here are ours.
import data from '../content/ours/medicine.json' with { type: 'json' };
import type { Desk } from './consoles.ts';
import { KITCHEN } from './content.ts';
import { vomit } from './chem.ts';
import { IS_DEAD, begin, hurtBody, tire } from './life.ts';
import type { Life } from './life.ts';
import { clearLine } from './actions.ts';
import { scatter } from './systems.ts';
import type { Ent, World } from './world.ts';

const V = data.virus, MASK = new RegExp(V.masks), WORDS = V.words as Record<string, string>;
export interface Bug { name: string; signs: string[]; cure: string; bad: boolean; /** Medical has worked it out. */ known?: boolean }
/** What somebody is carrying: which, since when, when it lets go of them by itself. */
export interface Ill { s: number; at: number; over: number; dosed?: number }
const CURES = V.cures.filter((k) => KITCHEN.reagents[k]?.fx);
const able = (e: Ent) => { const b = e.body; return !!b && !b.chassis && !b.beast && !b.bones && !b.life.zombie && b.life.state !== IS_DEAD && !b.ash; };
export function brew(w: World, bad = w.rng.chance(V.badOdds)): number {
  const names = V.names.filter((n) => !w.strains.some((s) => s.name === n)), signs = [w.rng.pick(['cough', 'sneeze'])]; while (signs.length < 3) { const k = w.rng.pick(V.mild); if (!signs.includes(k)) signs.push(k); } if (bad) signs.push(w.rng.pick(V.bad));
  return w.strains.push({ name: names.length ? w.rng.pick(names) : `Strain ${w.strains.length + 1}`, signs, cure: w.rng.pick(CURES), bad }) - 1;
}
export function infect(w: World, e: Ent, s: number): boolean {
  if (!able(e) || !w.strains[s]) return false; const l = e.body!.life; if (l.ill || l.proof?.includes(s)) return false; l.ill = { s, at: w.tick, over: w.strains[s].bad ? Infinity : w.ticks(w.rng.range(V.over[0], V.over[1])) }; w.log(e.id, `caught ${w.strains[s].name}`); return true;
}
export function recover(w: World, e: Ent, say = 'You feel like yourself again.') { const l = e.body!.life; if (!l.ill) return; const n = l.proof ??= []; if (!n.includes(l.ill.s)) n.push(l.ill.s); l.ill = undefined; w.tell(e.id, say); w.log(e.id, 'got over it'); }
const stage = (w: World, i: Ill) => Math.min(3, Math.floor((w.tick - i.at) / (V.stage * 20)));
const covered = (w: World, e: Ent) => e.body!.life.internals || MASK.test(w.get(e.body!.slots.mask)?.p ?? '') || !!w.get(e.body!.slots.head)?.def.breath;
/** A cough or a sneeze, and whoever is standing in it. */
function burst(w: World, e: Ent, s: number, text: string) {
  w.happenings.push({ k: 'emote', who: e.id, name: w.nameOf(e), text, x: e.x, y: e.y }); if (covered(w, e)) return;
  for (const q of w.near(e.x, e.y, V.reach)) if (q !== e && q.body && !q.body.inside && !covered(w, q) && clearLine(w, e.x, e.y, q.x, q.y) && w.rng.chance(V.odds)) infect(w, q, s);
}
/** Once a second while they have it. */
export function fester(w: World, e: Ent, l: Life) {
  const i = l.ill!, s = w.strains[i.s], n = stage(w, i); if (!able(e)) return; if (w.tick >= i.over) return recover(w, e); if ((l.chem[s.cure] ?? 0) > 0 && (i.dosed = (i.dosed ?? 0) + 1) >= V.dose) return recover(w, e, 'The fever breaks. Whatever that was, it worked.'); if (!n) return;
  const odd = (p: number) => w.rng.chance(p * n), up = !l.state && l.asleep <= w.tick;
  for (const k of s.signs) switch (k) {
    case 'cough': if (up && odd(0.012)) burst(w, e, i.s, 'coughs.'); break; case 'sneeze': if (up && odd(0.012)) burst(w, e, i.s, 'sneezes.'); break;
    case 'itch': if (up && odd(0.008)) { w.tell(e.id, 'You cannot stop scratching.'); hurtBody(w, e, { Slash: 0.5 }, { armour: false, quiet: true }); } break;
    case 'tired': if (up && odd(0.01)) { tire(w, e, 15); w.tell(e.id, 'Your legs feel like wet rope.'); } break; case 'queasy': if (up && n > 1 && odd(0.003)) vomit(w, e); break;
    case 'fever': if (n > 1) { l.temp = Math.min(316.5, l.temp + 0.06 * n); if (odd(0.01)) w.tell(e.id, 'You are burning up.', 'warn'); } break; case 'lungs': if (n > 1) hurtBody(w, e, { Asphyxiation: 0.35 * n }, { armour: false, quiet: true }); break;
    case 'blood': if (n > 1) hurtBody(w, e, { Poison: 0.11 * n }, { armour: false, quiet: true }); break; case 'sleep': if (up && n > 1 && odd(0.005)) { l.asleep = w.ticks(6); w.fall(e, 6); } break;
  }
}
/** Hands carry it too. */
export function handshake(w: World, a: Ent, t: Ent) { for (const [p, q] of [[a, t], [t, a]]) if (p.body?.life.ill && able(q) && !w.get(q.body!.slots.gloves) && w.rng.chance(V.touch)) infect(w, q, p.body.life.ill.s); }
/** What the analyser in a medic's hand makes of it. */
export function illness(w: World, e: Ent): [string, string] | null { const i = e.body!.life.ill; if (!i || !stage(w, i)) return null; const s = w.strains[i.s]; return s.known ? [s.name, KITCHEN.reagents[s.cure].name] : ['Something catching', '']; }

export function swab(w: World, a: Ent, t: Ent, it: Ent): boolean | null {
  if (it.p === 'Vaccine') {
    if (it.strain == null) return false; if (!able(t)) { w.tell(a.id, 'It would do nothing for them.'); return false; }
    return begin(w, a, t === a ? 'Vaccinating yourself' : `Vaccinating ${w.nameOf(t)}`, 1.5, () => { const l = t.body!.life, s = it.strain!; if ((it.count ?? 0) <= 0) return; if (l.proof?.includes(s) && !l.ill) { w.tell(a.id, 'They have had it already.'); return; } it.count!--; if (l.ill?.s === s) recover(w, t); else (l.proof ??= []).push(s); w.sound('hiss', t.x, t.y, 0.4, 5); w.tell(t.id, 'You feel a tiny prick.'); w.round?.count('jabs', a.id); w.log(a.id, `vaccinated ${t.body!.name}`); if (it.count! <= 0) { w.remove(it); a.body!.lookVer++; } a.body!.invVer++; }, t.id);
  }
  if (it.p !== 'DiseaseSwab' || it.gene) return null; if (it.strain != null) { w.tell(a.id, 'It has been used. The pathogen analyser reads it.'); return false; }
  return begin(w, a, t === a ? 'Swabbing your own throat' : `Swabbing ${w.nameOf(t)}`, 1.5, () => { it.strain = t.body!.life.ill?.s ?? -1; it.idName = t.body!.name; w.tell(a.id, 'Got it. The pathogen analyser reads these.'); w.touch(it); }, t.id);
}
const isBox = (e: Ent) => e.p === 'Vaccinator';
export function analyserTap(w: World, a: Ent, t: Ent, held?: Ent): boolean | null {
  if (!isBox(t)) return null; if (held?.p !== 'DiseaseSwab') { if (held && held.p !== 'Vaccine') return null; a.body!.ui = t.id; w.sound('keyboard', t.x, t.y, 0.3, 5); return true; }
  if (t.powered === false) { w.tell(a.id, 'It has no power.', 'warn'); return false; } if (held.strain == null) { w.tell(a.id, 'The swab is clean. Take it to a sick person first.'); return false; }
  const s = held.strain; return begin(w, a, 'Reading the swab', V.read, () => { if (!w.get(held.id)) return; w.remove(held); a.body!.invVer++; a.body!.lookVer++; const q = w.strains[s]; if (!q) { w.tell(a.id, 'Nothing on it but spit.'); t.strain = undefined; return; } t.strain = s; w.sound('machine_done', t.x, t.y, 0.6, 7); if (!q.known) { q.known = true; w.round?.count('strains', a.id); } w.tell(a.id, `${q.name}. ${KITCHEN.reagents[q.cure].name} clears it.`); w.log(a.id, `identified ${q.name}`); a.body!.ui = t.id; }, t.id);
}
export function analyserPanel(w: World, e: Ent): Desk | null {
  if (!isBox(e)) return null; if (e.powered === false) return { kind: 'desk', note: 'It has no power.' }; const known = w.strains.map((s, i) => ({ s, i })).filter((q) => q.s.known), busy = (e.busyUntil ?? 0) > w.tick, s = w.strains[e.strain ?? -1];
  return { kind: 'desk', note: known.length ? '' : 'Swab the throat of somebody who is ill, then tap this with the swab.', rows: s?.known ? [['Illness', s.name, s.bad ? 1 : 0], ['Signs', s.signs.map((k) => WORDS[k]).join(', '), 0], ['Passes', s.bad ? 'Only with treatment' : 'By itself, in time', 0], ['Cleared by', `${KITCHEN.reagents[s.cure].name}, a few units in the blood`, 0]] : [],
    btns: [...known.filter((q) => q.i !== e.strain).map((q) => ['show', q.i, '', q.s.name, 0] as [string, number, string, string, number]), ...(s?.known ? [['make', 0, '', busy ? 'Making vaccine…' : `Make ${V.shots} doses of vaccine`, 1] as [string, number, string, string, number]] : [])] };
}
export function analyserRun(w: World, a: Ent, e: Ent, what: string, v: number): boolean | null {
  if (!isBox(e)) return null; if (e.powered === false) return false; if (what === 'show' && w.strains[v]?.known) { e.strain = v; return true; }
  if (what === 'make' && w.strains[e.strain ?? -1]?.known) { if ((e.busyUntil ?? 0) > w.tick) return false; e.busyUntil = w.ticks(V.make); e.on = true; w.brewing.set(e.id, e.strain!); w.touch(e); w.sound('hum', e.x, e.y, 0.5, 7); w.log(a.id, `made vaccine for ${w.strains[e.strain!].name}`); return true; }
  return false;
}
export function analyserTick(w: World) { for (const [id, s] of w.brewing) { const e = w.get(id); if (e && e.busyUntil! > w.tick) continue; w.brewing.delete(id); if (!e) continue; e.on = false; w.touch(e); if (e.powered === false) continue; const it = w.create('Vaccine', ...scatter(w, e.x, e.y + 0.7, 0.2)); it.strain = s; it.count = V.shots; w.sound('machine_done', e.x, e.y, 0.7, 8); } }
/** What a swab or a needle says on it. */
export const vialText = (w: World, t: Ent): string => (t.p === 'Vaccine' && t.strain != null ? `For ${w.strains[t.strain].name}. ${t.count ?? 0} doses left.` : t.p === 'DiseaseSwab' && t.strain != null ? `Taken from ${t.idName}.` : '');
