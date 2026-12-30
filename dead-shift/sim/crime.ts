// Handcuffs, searching people, and what is left behind on things that were touched.
// SS14: bare hands leave a fingerprint, gloves leave fibres, wounds leave DNA, and soap leaves its own trace.
import { snagOf, unsnag } from './handy.ts';
import { heldBy, wriggle } from './grips.ts';
import { climbOut } from './chute.ts';
import { clings, emerge, shellOf } from './contraband.ts';
import { hack } from './silicon.ts';
import { PROTOS } from './content.ts';
import { DOOR, HANDS, SLOTS } from './world.ts';
import { isStump } from './limbs.ts';
import type { Ent, World } from './world.ts';
import { begin } from './life.ts';
import { letGo, openDoor, openLocker, scatter } from './systems.ts';
import { slotProblem } from './actions.ts';

export interface Marks { prints?: string[]; fibres?: string[]; dna?: string[]; residue?: string }
const code = (s: string, salt: number) => { let h = 0x811c9dc5 ^ salt; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0).toString(16).toUpperCase().padStart(8, '0'); };
/** What a detective would write down for somebody. The same for a whole shift. */
export const printOf = (name: string) => code(name, 17).slice(0, 6);
export const dnaOf = (name: string) => { const c = code(name, 91); return [...c].map((d) => 'GATC'[parseInt(d, 16) % 4]).join(''); };

const add = (l: string[] | undefined, v: string) => { const o = l ?? []; if (!o.includes(v)) { o.push(v); if (o.length > 8) o.shift(); } return o; };
/** Somebody handled something. */
export function touchMark(w: World, a: Ent, t: Ent) {
  if (!a.body || t.id === a.id) return; const m = (t.marks ??= {}), g = w.get(a.body.slots.gloves);
  if (g?.def.fibre) m.fibres = add(m.fibres, g.def.fibre); if (!g?.def.gloved) m.prints = add(m.prints, printOf(a.body.name));
}
export function bloodMark(w: World, a: Ent, weapon: Ent | undefined, victim: Ent) {
  const v = victim.body!, d = dnaOf(v.name); if (weapon) (weapon.marks ??= {}).dna = add(weapon.marks?.dna, d); else touchMark(w, a, victim);
  if (a.body && v.life.bleed > 0.4 && Math.hypot(a.x - victim.x, a.y - victim.y) < 1.8) { a.body.bloody = add(a.body.bloody, d); a.body.lookVer++; }
}
/** Soap and water take everything off, and leave a smell of soap. */
export function wipe(w: World, a: Ent, t: Ent, soap: Ent): boolean {
  const dirty = t.body ? t.body.bloody?.length : t.marks && (t.marks.prints?.length || t.marks.fibres?.length || t.marks.dna?.length); if (!dirty) return false;
  return begin(w, a, 'Cleaning', soap.def.cleans ?? 8, () => { if (t.body) { t.body.bloody = undefined; t.body.lookVer++; } else t.marks = {}; (t.marks ??= {}).residue = soap.def.residue || 'soap'; w.sound('splash', a.x, a.y, 0.4, 6); w.tell(a.id, 'Spotless.'); }, t.id);
}
export function scan(w: World, a: Ent, t: Ent, tool: Ent): boolean {
  if (tool.def.forensic === 'pad') { if (!t.body) return false; if (w.get(t.body.slots.gloves)?.def.gloved) { w.tell(a.id, 'They are wearing gloves.', 'warn'); return false; } return begin(w, a, 'Taking prints', 2, () => { tool.note = { of: w.nameOf(t), marks: { prints: [printOf(t.body!.name)], dna: [dnaOf(t.body!.name)] } }; a.body!.ui = tool.id; w.touch(tool); }, t.id); }
  return begin(w, a, 'Scanning', 3, () => { tool.note = { of: t.body ? w.nameOf(t) : t.def.name, marks: { ...(t.marks ?? {}), ...(t.body?.bloody ? { dna: [...(t.marks?.dna ?? []), ...t.body.bloody] } : {}) }, log: t.uses?.slice(-6) }; a.body!.ui = tool.id; w.sound('scanner', a.x, a.y, 0.6, 7); w.touch(tool); }, t.id);
}
/** Whose marks these are, as far as the station's staff files go. */
export function match(w: World, m: Marks | undefined): string[] { if (!m) return []; const out: string[] = []; for (const e of w.crew()) { const n = e.body!.name; if (m.prints?.includes(printOf(n))) out.push(n); } return out; }

// ---- handcuffs ----------------------------------------------------------------------
export function cuff(w: World, a: Ent, t: Ent, item: Ent): boolean {
  const c = item.def.cuff!, b = t.body!; if (t === a) { w.tell(a.id, 'Not on yourself.'); return false; } if (b.cuffs) { w.tell(a.id, 'They are already cuffed.'); return false; }
  const free = b.downUntil <= w.tick && b.life.state === 0; w.tell(t.id, `${w.nameOf(a)} is putting ${item.def.name} on you!`, 'warn'); w.log(a.id, `started cuffing ${b.name}`);
  return begin(w, a, `Cuffing ${w.nameOf(t)}`, Math.max(0.1, c.on - (b.life.stunned || b.downUntil > w.tick ? c.bonus : 0)), () => {
    if (Math.hypot(a.x - t.x, a.y - t.y) > 1.7 || b.cuffs || !item.holder) { w.tell(a.id, 'They got away.', 'warn'); return; }
    b.cuffs = item.p; if ((item.count ?? 1) > 1) { item.count!--; w.touch(item); } else w.remove(item);
    for (const h of b.hands) { const q = w.get(h); if (q) w.toFloor(q, ...scatter(w, t.x, t.y)); } if (b.pulling) letGo(w, t); b.aim = null; b.queued = null; b.lookVer++; b.invVer++; a.body!.invVer++;
    w.sound('cuff_end', t.x, t.y, 0.8, 9); w.tell(t.id, 'You are in handcuffs. Resist to work them loose.', 'warn'); w.log(a.id, `cuffed ${b.name}`); touchMark(w, a, t); void free;
  }, t.id, 'cuff_start');
}
export function uncuff(w: World, a: Ent, t: Ent): boolean {
  const b = t.body!, def = PROTOS[b.cuffs ?? '']; if (!def?.cuff) return false; const own = a === t, sec = own ? (b.life.genes?.includes('hulk') ? 3 : def.cuff.out) : def.cuff.off;
  if (own) w.happenings.push({ k: 'emote', who: a.id, name: w.nameOf(a), text: 'strains against the handcuffs.', x: a.x, y: a.y });
  return begin(w, a, own ? 'Working loose' : 'Taking the cuffs off', sec, () => { if (!own && Math.hypot(a.x - t.x, a.y - t.y) > 1.7) return; loose(w, t); w.log(a.id, own ? 'broke out of handcuffs' : `uncuffed ${b.name}`); }, t.id, 'cuff_start');
}
export function loose(w: World, t: Ent) { const b = t.body!, def = PROTOS[b.cuffs ?? '']; if (!def) return; b.cuffs = undefined; b.lookVer++; b.invVer++; if (!def.cuff!.breaks) w.create(def.id, ...scatter(w, t.x, t.y)); w.sound(def.cuff!.breaks ? 'cuff_break' : 'cuff_off', t.x, t.y, 0.8, 9); }
export function resist(w: World, a: Ent): boolean {
  const b = a.body!; if (heldBy(w, a)) return wriggle(w, a); if (b.cuffs) return uncuff(w, a, a); if (!b.inside && snagOf(w, a)) return unsnag(w, a, a); if (b.inside) { { const out = climbOut(w, a); if (out !== null) return out; } if (shellOf(w.get(b.inside))) return emerge(w, a); const l = w.get(b.inside); if (l?.locker && !l.locker.locked && !l.welded) { openLocker(w, l); return true; } return !!l && begin(w, a, 'Forcing the door', 120 /* SS14's ResistLocker */, () => { if (l.locker) { l.locker.locked = false; l.welded = false; w.sound('metal_hit', l.x, l.y, 0.9, 12); openLocker(w, l); } }, l.id); } return false;
}

// ---- searching ------------------------------------------------------------------------
const SLOW = new Set(['jumpsuit', 'outer', 'back', 'belt']);
export const HIDDEN = new Set(['pocket1', 'pocket2']);
/** Takes something off somebody, or puts what you hold on them. They always notice. */
export function strip(w: World, a: Ent, t: Ent, slot: string): boolean {
  const b = t.body, hand = HANDS.indexOf(slot as any); if (!b || t === a || (hand < 0 && !SLOTS.includes(slot as any))) return false; if (hand >= 0 && (clings(w.get(b.hands[hand])) || isStump(w.get(b.hands[hand])))) { w.tell(a.id, isStump(w.get(b.hands[hand])) ? 'There is no arm there.' : 'It will not come off their hand.', 'warn'); return false; } const cur = () => w.get(hand >= 0 ? b.hands[hand] : b.slots[slot] ?? 0), it = cur(), held = w.get(a.body!.hands[a.body!.active]);
  if (it && held && !w.get(a.body!.hands[1 - a.body!.active]) === false && w.get(a.body!.hands[0]) && w.get(a.body!.hands[1])) { w.tell(a.id, 'Your hands are full.'); return false; }
  if (!it && !held) { if (HIDDEN.has(slot)) w.tell(a.id, 'Nothing there.'); return false; }
  const light = w.round?.roles.get(a.id)?.k === 'thief', sec = (SLOW.has(slot) ? 6 : 3) - (light ? 2 : a.body!.gifts?.kind === 'ninja' ? 1 : 0), sly = light || a.body!.gifts?.kind === 'ninja', name = HIDDEN.has(slot) ? 'something in your pocket' : it?.def.name ?? ''; if (b.life.state !== 2 && !sly) w.tell(t.id, it ? `${w.nameOf(a)} is trying to take ${HIDDEN.has(slot) ? name : `your ${name}`}!` : `${w.nameOf(a)} is trying to put something on you!`, 'warn');
  return begin(w, a, it ? 'Taking it off them' : 'Putting it on them', sec, () => {
    if (Math.hypot(a.x - t.x, a.y - t.y) > 1.7 || cur() !== it) { w.tell(a.id, 'It is not there any more.', 'warn'); return; } touchMark(w, a, t);
    if (it) { const f = !a.body!.hands[a.body!.active] ? a.body!.active : 1 - a.body!.active; if (hand < 0) w.loseDependents(t, slot); if (a.body!.hands[f]) w.toFloor(it, ...scatter(w, a.x, a.y)); else w.put(it, a, HANDS[f]); touchMark(w, a, it); w.log(a.id, `took the ${it.def.name} from ${b.name}`); w.happenings.push({ k: 'took', who: a.id, from: t.id, item: it.p }); if (w.round?.roles.has(a.id)) w.round.count('stolen', a.id); }
    else if (held?.holder === a.id) { const no = hand >= 0 ? '' : slotProblem(w, t, held, slot); if (no) w.tell(a.id, no, 'warn'); else { w.put(held, t, slot); w.log(a.id, `put the ${held.def.name} on ${b.name}`); } }
    w.sound('rustle', a.x, a.y, 0.4, 5);
  }, t.id);
}

// ---- breaking locks ---------------------------------------------------------------------
/** SS14 has two: one for doors and lockers, one for machines. Three uses, coming back one at a time. */
export function emag(w: World, a: Ent, t: Ent, tool: Ent): boolean | null {
  const m = tool.def.emag!, door = !!t.door, lock = !!(t.locker && t.def.lock), metal = !!t.body?.chassis, machine = !door && !lock && (w.machines.has(t.id) || metal); if (!door && !lock && !machine) return null; if ((m.type === 'Access') === machine) { w.tell(a.id, 'It is the wrong tool for that.'); return false; }
  if (tool.charge == null) { tool.charge = m.charges; tool.busyUntil = 0; } while (tool.charge < m.charges && tool.busyUntil && w.tick >= tool.busyUntil) { tool.charge++; tool.busyUntil += m.refill * 20; } if (tool.charge <= 0) { w.tell(a.id, 'It needs a moment to recover.', 'warn'); return false; }
  if (metal && (t.body!.laws || t.body!.eye)) return hack(w, a, t);
  if ((t.emagged && !metal) || (door && (t.powered === false || t.def.door!.firelock || t.bolt || t.p === 'BlastDoor'))) { w.tell(a.id, 'Nothing happens.'); return false; }
  if (tool.charge === m.charges) tool.busyUntil = w.ticks(m.refill); tool.charge--; t.emagged = true; if (metal) hack(w, a, t); w.sound('sparks', t.x, t.y, 0.8, 9); w.log(a.id, `used the ${tool.def.name} on the ${t.def.name}`); w.round?.count('emagged', a.id); touchMark(w, a, t);
  if (door && t.door!.state === DOOR.closed) openDoor(w, t); if (lock) { t.locker!.locked = false; w.touch(t); } return true;
}
