// Growing a body back. The scanner copies whoever is lying in it, the console keeps the copy, and the pod grows it
// out of meat. One mind to a body: the copy only wakes once the old one is dead, and the old one is dust when it does.
// SS14 took its cloning out; the sums here are ours.
import data from '../content/ours/medicine.json' with { type: 'json' };
import { stumps } from './limbs.ts';
import { ITEM as ORGAN_ITEM, ORGANS, isOrgan, organName } from './organs.ts';
import type { Organ } from './organs.ts';
import type { Desk } from './consoles.ts';
import { lying } from './consoles.ts';
import { IS_DEAD, begin, newLife } from './life.ts';
import { scatter } from './systems.ts';
import { take } from './build.ts';
import type { Ent, World } from './world.ts';

const C = data.clone, O = data.organs.grow, FEED = new RegExp(C.feed);
export interface Vat { kg: number; /** Whose, and seconds of growing left. */ who: number; left: number; /** Or just a part. */ part?: Organ }
const vat = (e: Ent): Vat => (e.vat ??= { kg: C.start, who: 0, left: 0 });
const near = (w: World, e: Ent, p: string) => [...w.machines].map((i) => w.get(i)!).filter((q) => q.p === p && Math.hypot(q.x - e.x, q.y - e.y) <= C.reach).sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y) || a.id - b.id)[0];
export const scannerBy = (w: World, e: Ent) => near(w, e, 'MedicalScanner');
const fit = (t: Ent) => { const b = t.body!; return b.chassis || b.beast ? 'That is not something it can copy.' : b.life.zombie || b.bones ? 'What is in there no longer reads as a person.' : ''; };

export function clonePanel(w: World, e: Ent, a?: Ent): Desk | null {
  if (e.p === 'CloningPod') { const v = vat(e), q = w.get(v.who), busy = !!v.who || !!v.part; return { kind: 'desk', note: `It runs on meat. Tap it with some to fill it. A whole body takes ${C.mass} kg.`, btns: busy || e.powered === false || (a && !w.opens(a, e, [['Medical']])) ? [] : ORGANS.map((k) => ['part', 0, k, `Grow ${k === 'heart' || k === 'liver' ? 'a ' : ''}${organName(k)}, ${O.kg} kg`, 0] as [string, number, string, string, number]), rows: [['Meat', `${Math.round(v.kg)} of ${C.max} kg`, v.kg < O.kg ? 1 : 0], ['Growing', q ? `${q.body!.name}, ${Math.ceil(v.left)} s` : v.part ? `${v.part[0].toUpperCase()}${v.part.slice(1)}, ${Math.ceil(v.left)} s` : 'Nothing', 0], ...(e.powered === false ? [['Power', 'None', 1] as [string, string, number]] : [])] }; }
  if (e.p !== 'ComputerCloningConsole') return null; if (e.powered === false) return { kind: 'desk', note: 'It has no power.' }; if (a && !w.opens(a, e, [['Medical']])) return { kind: 'desk', note: 'Medical staff only.' };
  const s = scannerBy(w, e), p = near(w, e, 'CloningPod'), q = s && lying(w, s), v = p && vat(p), on = v?.who ? w.get(v.who) : undefined, kept = (e.copies ?? []).map((i) => w.get(i)).filter((t) => t?.body) as Ent[];
  return { kind: 'desk', note: !s ? 'No scanner close enough.' : !p ? 'No cloning pod close enough.' : on ? '' : 'Lay somebody in the scanner and copy them. A copy can be grown once they are dead.',
    rows: [['In the scanner', q ? w.nameOf(q) : 'Nobody', 0], ['Pod', !p ? 'None' : p.powered === false ? 'No power' : on ? `Growing ${on.body!.name}, ${Math.ceil(v!.left)} s` : 'Ready', p?.powered === false ? 1 : 0], ['Meat', v ? `${Math.round(v.kg)} kg. Needs ${C.mass}` : 'None', !v || v.kg < C.mass ? 1 : 0]],
    btns: [...(q ? [['copy', 0, '', 'Copy whoever is in the scanner', 1] as [string, number, string, string, number]] : []), ...(p && !on ? kept.map((t) => ['grow', t.id, '', `Grow ${t.body!.name}`, 0] as [string, number, string, string, number]) : [])] };
}
export function cloneRun(w: World, a: Ent, e: Ent, what: string, v: number, s0 = ''): boolean | null {
  const no = (s: string) => { w.tell(a.id, s, 'warn'); w.sound('deny', e.x, e.y, 0.5, 6); return false; };
  if (e.p === 'CloningPod' && what === 'part' && isOrgan(s0)) { const g = vat(e); if (e.powered === false) return no('The pod has no power.'); if (!w.opens(a, e, [['Medical']])) return no('Access denied.'); if (g.who || g.part) return no('The pod is busy.'); if (g.kg < O.kg) return no(`It needs ${O.kg} kg of meat, and has ${Math.round(g.kg)}.`); g.kg -= O.kg; g.part = s0; g.left = O.sec; w.vats.add(e.id); w.touch(e); w.sound('splash', e.x, e.y, 0.7, 8); w.log(a.id, `set a ${organName(s0)} growing in the cloning pod`); return true; }
  if (e.p !== 'ComputerCloningConsole') return null;
  if (e.powered === false) return no('It has no power.'); if (!w.opens(a, e, [['Medical']])) return no('Access denied.'); const s = scannerBy(w, e), p = near(w, e, 'CloningPod');
  if (what === 'copy') { const q = s && lying(w, s); if (!q) return no('Nobody is in the scanner.'); const bad = fit(q); if (bad) return no(bad); if (s!.powered === false) return no('The scanner has no power.'); if (e.copies?.includes(q.id)) return no('It has a copy of them already.'); return begin(w, a, 'Copying', C.scan, () => { if (lying(w, s!) !== q) return; (e.copies ??= []).push(q.id); w.sound('machine_done', e.x, e.y, 0.6, 7); w.log(a.id, `copied ${q.body!.name}`); }, e.id); }
  if (what === 'grow') {
    const t = w.get(v); if (!p || !t?.body || !e.copies?.includes(v)) return false; const g = vat(p); if (g.who || g.part) return no('The pod is busy.'); if (p.powered === false) return no('The pod has no power.'); if (t.body.life.state !== IS_DEAD) return no('Their mind is still in the body it came with. One at a time.');
    if (g.kg < C.mass) return no(`It needs ${C.mass} kg of meat, and has ${Math.round(g.kg)}.`); g.kg -= C.mass; g.who = v; g.left = C.sec; w.vats.add(p.id); w.touch(p); w.sound('splash', p.x, p.y, 0.7, 8); w.log(a.id, `set ${t.body.name} growing in the cloning pod`); return true;
  }
  return null;
}
export function cloneTap(w: World, a: Ent, t: Ent, held?: Ent): boolean | null {
  if (t.p !== 'CloningPod' && t.p !== 'ComputerCloningConsole') return null; if (t.p === 'CloningPod' && held && FEED.test(held.p)) { const v = vat(t); if (v.kg >= C.max) { w.tell(a.id, 'It is full.'); return false; } if (!(held.def.stack ? take(w, a, held, 1) : (w.remove(held), true))) return false; v.kg = Math.min(C.max, v.kg + C.per); a.body!.invVer++; a.body!.lookVer++; w.sound('splat', t.x, t.y, 0.6, 7); w.tell(a.id, `${Math.round(v.kg)} kg in the tank.`); return true; }
  if (held && t.p === 'CloningPod') return null; a.body!.ui = t.id; w.sound('keyboard', t.x, t.y, 0.3, 5); return true;
}
/** Once a second. */
export function cloneTick(w: World) {
  for (const id of w.vats) {
    const p = w.get(id), v = p?.vat; if (p && v?.part && !v.who) { if (p.powered === false || p.broken) continue; if (--v.left % 10 === 0) w.sound('slosh', p.x, p.y, 0.3, 5); if (v.left <= 0) { w.create(ORGAN_ITEM[v.part], ...scatter(w, p.x, p.y + 1, 0.2)); v.part = undefined; v.left = 0; w.vats.delete(id); w.touch(p); w.sound('machine_done', p.x, p.y, 0.6, 7); } continue; }
    if (!p || !v?.who) { w.vats.delete(id); continue; } const t = w.get(v.who); if (!t?.body || t.body.life.state !== IS_DEAD) { v.who = 0; v.kg = Math.min(C.max, v.kg + C.mass / 2); w.touch(p); w.vats.delete(id); continue; }
    if (p.powered === false || p.broken) continue; v.left--; if (v.left % 10 === 0) w.sound('slosh', p.x, p.y, 0.3, 5); if (v.left > 0) continue; v.who = 0; w.vats.delete(id); w.touch(p); wake(w, t, p);
  }
}
/** The same person, in a new body: what they carried stays where the old one lay. */
function wake(w: World, t: Ent, p: Ent) {
  const b = t.body!; if (!b.ash) { const at = w.where(t); for (const i of [...b.hands, ...Object.values(b.slots)]) { const it = w.get(i); if (it && !it.fixed) w.toFloor(it, ...scatter(w, at.x, at.y, 0.3)); } w.create('Ash', at.x, at.y); const by = w.get(t.pulledBy ?? 0); if (by?.body) by.body.pulling = 0; t.pulledBy = 0; }
  const { food, water } = newLife(); b.life = { ...newLife(), dmg: { ...C.hurt }, blood: C.blood, food: food * 0.6, water: water * 0.6, state: 0 }; b.ash = false; b.inside = 0; b.seat = 0; b.pulling = 0; b.cuffs = undefined; b.implants = undefined; b.bloody = undefined; b.doing = null; b.ui = 0; b.downUntil = 0;
  stumps(w, t); w.moveTo(t, p.x, p.y + 1); w.fall(t, 4); b.lookVer++; b.invVer++; w.sound('splash', p.x, p.y, 1, 10); w.tell(t.id, 'Cold air, and a light. You remember everything up to the end of it.'); w.happenings.push({ k: 'emote', who: t.id, name: w.nameOf(t), text: 'slides out of the pod, coughing.', x: t.x, y: t.y });
  w.log(t.id, 'was cloned'); w.round?.count('cloned', t.id); w.round?.moment(`${b.name} was grown back in the cloning pod.`); w.round?.lost.delete(b.name); w.happenings.push({ k: 'cloned', who: t.id });
}
