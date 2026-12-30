// Broken bones, torn vessels, and the knife that puts them right. SS14 has no surgery at this commit, so the
// rules here are ours: a heavy blow on somebody already badly bruised may break something, and mending it takes
// the right tools in the right order on somebody lying down. Nothing here kills by itself; it makes hurt people worse.
import data from '../content/ours/medicine.json' with { type: 'json' };
import type { Desk } from './consoles.ts';
import { BLOOD, IS_DEAD, begin, heal, hurtBody, tire, wounds } from './life.ts';
import type { Hurt } from './content.ts';
import { cuts, graft, isOrgan, mended, organName, organNotes, takeOut } from './organs.ts';
import { boneIn, partName, refit, sever } from './limbs.ts';
import type { Part } from './limbs.ts';
import { scatter } from './systems.ts';
import { HANDS } from './world.ts';
import type { Ent, World } from './world.ts';

type Op = keyof typeof data.ops; type Kind = keyof typeof data.tools;
const PLACE = data.limbs.fit.rough;
/** An operation under way: what, on which part, and how far along. */
export interface Cut { op: Op; part: string; at: number }
const B = data.break, F = data.bone, TOOLS = Object.fromEntries(Object.entries(data.tools).map(([k, t]) => [k, { ...t, re: new RegExp(t.re) }])) as Record<Kind, { name: string; re: RegExp; rough: string; sound: string }>;
const BONES = data.bones as Record<string, string>;
const plain = (e: Ent) => { const b = e.body!; return !b.chassis && !b.beast && !b.bones && !b.life.zombie; };

/** Called with what a blow really did. */
export function fracture(w: World, e: Ent, got: Hurt, part: Part) {
  if (!plain(e) || e.body!.life.state === IS_DEAD) return; const l = e.body!.life, blunt = got.Blunt ?? 0, sharp = (got.Slash ?? 0) + (got.Piercing ?? 0);
  if (blunt >= B.blow && (l.dmg.Blunt ?? 0) >= B.sore && !l.genes?.includes('bones') && w.rng.chance(Math.min(B.most, blunt / B.per))) {
    const k = boneIn(part); if (!l.sore?.[k] && !l.iron?.includes(part)) { (l.sore ??= {})[k] = 1; w.sound('chop', e.x, e.y, 0.9, 9); w.tell(e.id, `Something cracks. Your ${BONES[k]} ${k === 'rib' ? 'are' : 'is'} broken.`, 'warn'); w.log(e.id, `broke their ${BONES[k]}`); w.happenings.push({ k: 'emote', who: e.id, name: w.nameOf(e), text: 'lets out a sharp cry as something cracks!', x: e.x, y: e.y }); }
  }
  if (sharp >= B.cut && (l.dmg.Slash ?? 0) + (l.dmg.Piercing ?? 0) >= B.torn && !l.sore?.vein && w.rng.chance(B.tear)) { (l.sore ??= {}).vein = 1; w.tell(e.id, 'Something is wrong inside. You feel cold.', 'warn'); w.log(e.id, 'was bleeding inside'); }
}
const weight = (n: number | undefined) => (n == null ? 0 : n > 1 ? F.splint : 1);
/** How much a broken leg slows somebody, and how much longer a broken arm makes everything take. */
export const lame = (e: Ent) => { const n = weight(e.body!.life.sore?.leg); return n && e.body!.life.numb === 0 ? 1 - (1 - F.leg) * n : 1; };
export const unhandy = (e: Ent) => 1 + (F.arm - 1) * weight(e.body?.life.sore?.arm);
/** Every three seconds, for the living. */
export function ache(w: World, e: Ent) {
  const l = e.body!.life, s = l.sore; if (!s) return; const still = !l.asleep || l.asleep <= w.tick;
  if (s.vein) l.blood = Math.max(BLOOD * data.vein.floor, l.blood - data.vein.loss);
  if (s.rib && still && !l.state && w.rng.chance(F.ribOdds * weight(s.rib))) { tire(w, e, F.rib); w.tell(e.id, 'Your ribs catch, and for a moment you cannot breathe in.', 'warn'); }
  if (s.skull && still && !l.state && w.rng.chance(F.skullOdds)) { l.dazed = Math.max(l.dazed, w.ticks(F.skull)); w.tell(e.id, 'The room swims.', 'warn'); }
}
/** Gauze round a broken limb takes half the trouble out of it. */
export function splintable(t: Ent) { const s = t.body!.life.sore; return s ? ['leg', 'arm', 'rib'].find((k) => s[k] === 1) : undefined; }
export function splint(w: World, a: Ent, t: Ent): boolean { const k = splintable(t); if (!k) return false; t.body!.life.sore![k] = 2; w.sound('bandage', t.x, t.y, 0.5, 6); w.tell(a.id, `You bind the ${BONES[k]}. It will hold until somebody can set it.`); w.log(a.id, `splinted ${t.body!.name}`); return true; }
export const soreNames = (e: Ent): string[] => Object.entries(e.body!.life.sore ?? {}).map(([k, n]) => (k === 'vein' ? 'Bleeding inside' : `Broken ${BONES[k]}${n > 1 ? ', bound' : ''}`)).concat(organNotes(e.body!.life));

// ---- the operation ----------------------------------------------------------------------------------------------
const kindOfTool = (it: Ent): [Kind, boolean] | null => { for (const k in TOOLS) if (TOOLS[k as Kind].re.test(it.p)) return [k as Kind, true]; for (const k in TOOLS) if (it.def.tool?.includes(TOOLS[k as Kind].rough) && (k !== 'close' || it.on)) return [k as Kind, false]; return null; };
/** How good a place it is. The dead and the unconscious are not strapped in, but they are lying on it all the same. */
const bedOf = (w: World, t: Ent) => { const of = (p: string) => Object.entries(data.places).find(([k]) => p.startsWith(k))?.[1], seat = w.get(t.body!.seat); if (seat) return of(seat.p) ?? data.places.floor; let best = data.places.floor; for (const i of w.on(Math.floor(t.x), Math.floor(t.y))) { const n = of(w.get(i)!.p); if (n && n > best) best = n; } return best; };
const flatOut = (w: World, t: Ent) => { const b = t.body!; return b.life.state > 0 || b.life.asleep > w.tick || b.downUntil > w.tick || !!w.get(b.seat)?.def.seat?.lying; };
const opName = (c: { op: Op; part: string }) => data.ops[c.op].name.replace('{part}', c.op === 'off' ? partName(c.part as Part) : isOrgan(c.part) ? organName(c.part) : BONES[c.part] ?? '');
export const nextCut = (t: Ent): string => { const c = t.body?.life.cut; return c ? `${opName(c)}: next, ${TOOLS[data.ops[c.op].steps[c.at] as Kind].name}.` : ''; };
/** What could be done to them. What is broken shows to whoever has them on the table; what is hidden does not. */
export function choices(t: Ent): { op: Op; part: string }[] {
  const l = t.body!.life, s = l.sore ?? {}, dead = l.state === IS_DEAD; return [...Object.keys(BONES).filter((k) => s[k]).map((part) => ({ op: 'bone' as Op, part })), ...(s.vein ? [{ op: 'vein' as Op, part: '' }] : []), ...cuts(l), { op: 'mend', part: '' }, { op: 'implant', part: '' }, ...(dead && !l.hollow && !l.lost?.includes('head') ? [{ op: 'brain' as Op, part: '' }] : []), ...(['armR', 'armL', 'legR', 'legL'] as Part[]).filter((k) => !l.lost?.includes(k)).map((part) => ({ op: 'off' as Op, part }))];
}
/** A surgeon's tool on somebody lying down. Null when this is not surgery. */
export function operate(w: World, a: Ent, t: Ent, it: Ent): boolean | null {
  const c = t.body!.life.cut, tool = kindOfTool(it); { const did = refit(w, a, t, it, Math.max(PLACE, bedOf(w, t)), flatOut(w, t)); if (did != null) return did; } { const did = graft(w, a, t, it, Math.max(PLACE, bedOf(w, t)), flatOut(w, t)); if (did != null) return did; } if (t === a || !plain(t) || a.body!.combat || !tool || (!c && !(tool[0] === 'cut' && tool[1]))) return null;
  const no = (s: string) => { w.tell(a.id, s, 'warn'); return false; }; if (!flatOut(w, t)) return c ? no('They have to be lying down.') : tool[1] ? no('Lay them down first: a bed, a table, or the floor if there is nothing better.') : null;
  if (!c) { a.body!.ui = it.id; a.body!.knife = t.id; return true; }
  const steps = data.ops[c.op].steps, want = steps[c.at] as Kind; if (tool[0] === 'close' && want !== 'close') return begin(w, a, 'Closing up', data.sec.close, () => { t.body!.life.cut = undefined; w.sound('sear', t.x, t.y, 0.5, 6); w.tell(a.id, 'Closed up again, with nothing mended.'); }, t.id);
  if (tool[0] !== want) { if (tool[1]) return no(nextCut(t)); return null; } return step(w, a, t, it, tool[1]);
}
function step(w: World, a: Ent, t: Ent, it: Ent, proper: boolean): boolean {
  const l = t.body!.life, c = l.cut!, want = data.ops[c.op].steps[c.at] as Kind; w.sound(TOOLS[want].sound, t.x, t.y, 0.5, 7);
  return begin(w, a, data.say[want], data.sec[want] * (proper ? 1 : 1.6), () => {
    if (l.cut !== c || !flatOut(w, t)) return; const feels = l.state !== IS_DEAD && !l.state && l.asleep <= w.tick && l.numb <= w.tick, odds = bedOf(w, t) * (proper ? 1 : data.rough) - (feels ? data.awake : 0);
    if (feels) { w.happenings.push({ k: 'emote', who: t.id, name: w.nameOf(t), text: 'screams!', x: t.x, y: t.y }); w.tell(t.id, 'You can feel all of it.', 'warn'); }
    if (!w.rng.chance(odds)) { hurtBody(w, t, { ...data.slip }, { armour: false, quiet: true }); l.bleed = Math.min(10, l.bleed + 1.5); w.tell(a.id, `Your hand slips.${feels ? ' They would lie stiller asleep.' : ''}`, 'warn'); return; }
    done(w, a, t, c, it);
  }, t.id);
}
function done(w: World, a: Ent, t: Ent, c: Cut, it: Ent) {
  const l = t.body!.life, steps = data.ops[c.op].steps, last = c.at === steps.length - 1, clamp = steps[c.at] === 'clamp'; void it; if (c.at === 0 && l.state !== IS_DEAD) l.bleed = Math.min(10, l.bleed + 0.6);
  if (clamp && c.op === 'mend') { const bad = ['Blunt', 'Slash', 'Piercing', 'Heat', 'Cold', 'Shock', 'Caustic'].filter((k) => (l.dmg[k] ?? 0) > 0), sum = bad.reduce((n, k) => n + l.dmg[k], 0); heal(w, t, Object.fromEntries(bad.map((k) => [k, (-data.mend * 2 * l.dmg[k]) / Math.max(sum, data.mend * 2)]))); if (sum > data.mend * 2 + 6) { w.tell(a.id, `There is more to do in there: ${Math.round(wounds(t))} left. Again.`); return; } }
  if (clamp && c.op === 'implant') { const [k] = Object.keys(t.body!.implants ?? {}); if (k) { delete t.body!.implants![k]; w.tell(a.id, 'Something small and hard comes out, and stops working in your hand.'); w.tell(t.id, 'Something that was in you is not any more.', 'warn'); w.log(a.id, `cut an implant out of ${t.body!.name}`); } else w.tell(a.id, 'There is nothing in there that should not be.'); }
  if (last) {
    l.cut = undefined; if (c.op === 'bone') delete l.sore![c.part]; if (c.op === 'organ') mended(l, c.part); if (c.op === 'vein') { delete l.sore!.vein; l.bleed = Math.max(0, l.bleed - 3); } if (l.sore && !Object.keys(l.sore).length) l.sore = undefined;
    if (c.op === 'brain') { l.hollow = true; const b = w.create('Brain', ...scatter(w, t.x, t.y, 0.3)); b.mind = t.id; b.text = undefined; b.idName = t.body!.name; const h = a.body!.hands.indexOf(0); if (h >= 0) w.put(b, a, HANDS[h]); w.log(a.id, `took out ${t.body!.name}'s brain`); w.tell(a.id, 'It is warm, and lighter than you expected.'); return; }
    if (c.op === 'take' && isOrgan(c.part)) { const q = takeOut(w, t, c.part), h = a.body!.hands.indexOf(0); if (h >= 0) w.put(q, a, HANDS[h]); w.log(a.id, `took ${t.body!.name}'s ${organName(c.part)}`); w.tell(a.id, `Out come${/s$/.test(c.part) ? '' : 's'} the ${organName(c.part)}. Somebody can use ${/s$/.test(c.part) ? 'them' : 'it'}.`); return; }
    if (c.op === 'off') { const it = sever(w, t, c.part as Part, a, true); if (it) w.tell(a.id, `The ${it.def.name} comes away.`); return; }
    w.round?.count('surgery', a.id); w.log(a.id, `operated on ${t.body!.name}`); w.tell(a.id, 'Done. Closed up, and neat enough.'); return;
  }
  c.at++; w.tell(a.id, nextCut(t));
}
const patient = (w: World, a?: Ent) => { const t = w.get(a?.body?.knife ?? 0); return t?.body && Math.hypot(t.x - a!.x, t.y - a!.y) < 2 ? t : undefined; };
export function knifePanel(w: World, e: Ent, a?: Ent): Desk | null {
  if (!TOOLS.cut.re.test(e.p)) return null; const t = patient(w, a); if (!t) return { kind: 'desk', title: e.def.name, note: 'Tap somebody who is lying down with it to operate.' };
  const c = t.body!.life.cut, bed = bedOf(w, t), feels = !t.body!.life.state && t.body!.life.asleep <= w.tick && t.body!.life.numb <= w.tick; return { kind: 'desk', title: `Operate on ${w.nameOf(t)}`, note: c ? nextCut(t) : `Choose, then follow each step with the tool it asks for.${bed < 0.8 ? ' A proper table would make your hand surer.' : ''}${feels ? ' They are awake: nitrous oxide or a painkiller first would be kinder.' : ''}`, btns: c ? [] : choices(t).map((q, i) => ['op', i, `${q.op}:${q.part}`, opName(q)]) };
}
export function knifeRun(w: World, a: Ent, e: Ent, what: string, s: string): boolean | null {
  if (what !== 'op' || !TOOLS.cut.re.test(e.p)) return null; const t = patient(w, a), q = t && choices(t).find((c) => `${c.op}:${c.part}` === s); if (!t || !q || t.body!.life.cut || !plain(t) || !flatOut(w, t) || a.body!.hands[a.body!.active] !== e.id) return false;
  t.body!.life.cut = { ...q, at: 0 }; a.body!.ui = 0; w.log(a.id, `began to operate on ${t.body!.name}`); if (step(w, a, t, e, true)) return true; t.body!.life.cut = undefined; return false;
}
