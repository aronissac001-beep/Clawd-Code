// What a person can do. Players and bots both come through here, and every rule
// (reach, line of sight, hands, access) is checked here and nowhere else.
import { nextCut, operate, splint, splintable } from './surgery.ts';
import { handshake, swab, vialText } from './virus.ts';
import { organText } from './organs.ts';
import { farHands, geneText, has as hasGene, injector } from './genes.ts';
import { isFrame, isSuit, leave, nextStep, suitDesc, mendSuit, suitAct, suitOf, suitTap, suitVerb, suitVerbs, suitWords } from './exosuit.ts';
import { draggable } from './yard.ts';
import { aside } from './rng.ts';
import { fittingLook } from './pipes.ts';
import { hijack, hijackVerbs, tapped, under, underLook, underUse } from './underhand.ts';
import { text } from './texts.ts';
import { heldBy, nextGrip, shoveAt, tighten } from './grips.ts';
import { allyUse, order } from './allies.ts';
import { clings, moduleIn, oddOn, oddUse, unmask } from './contraband.ts';
import { gadgetAt, gadgetOn, gadgetUse } from './gadgets.ts';
import { characterOf } from './mind/nature.ts';
import { SENSOR, sensorLocked, sensorOf, setSensors } from './sensors.ts';
import { settle } from './implants.ts';
import { urge } from './growth.ts';
import { exorcise, inCult, invoke, runeVerbs, scrub } from './rites.ts';
import { canDrain, drain } from './pirates.ts';
import { drawn } from './rogue.ts';
import { convert, maker, morsel } from './xeno.ts';
import { use } from './gifts.ts';
import { tucked } from './morph.ts';
import { garble } from './spells.ts';
import { milk } from './flesh.ts';
import { bedTap, carryUse, fold, foldable, isBed, tie } from './carry.ts';
import { tegSays } from './teg.ts';
import { jammed } from './blast.ts';
import { butcher, called, kindOf, noise, paw, power, wild } from './beasts.ts';
import threats from '../content/ours/threats.json' with { type: 'json' };
import { pry, turnSelf, undead } from './zombie.ts';
import { flashAll, shieldGoesIn } from './revolt.ts';
import { CHASSIS, aiDo, aiVerbs, assemble, choose, flat, hack, lawsOf, mend, recell, moveEye, nextPart, numbered, remote } from './silicon.ts';
import { nextFor } from './frame.ts';
import { PARTICLES } from './anomaly.ts';
import { C, CHANNELS, JOB, PROTOS, isTable } from './content.ts';
import { GAMES } from './table.ts';
import { accept, delivered, post, word } from './board.ts';
import { DOOR, HANDS, SLOTS, fitsPocket } from './world.ts';
import { isPart, isStump, missing, partName } from './limbs.ts';
import type { Ent, World } from './world.ts';
import { DIRS, dirOf } from './map.ts';
import { deflate, everyUse, handyAt, handyOn, handyUse, inflated, isBola, snagOf, toolsOf, unsnag } from './handy.ts';
import { buttonFor, switchTap } from './switches.ts';
import { use as useMachine, device } from './machines.ts';
import { attack, feed, load } from './combat.ts';
import { openMail, stick } from './cargo.ts';
import { doseOf, intoPod, isCup, known, listOf, prick } from './chem.ts';
import { touchCore } from './engines.ts';
import { seedText, trayText } from './plants.ts';
import { eat, eatAway, handOver, pourInto, slice, tip, tintOf, useOnThing, volume } from './food.ts';
import { force, forceable, has, make, take, workFloor, workThing, workTile, workName } from './build.ts';
import { brace } from './shields.ts';
import { cuff, emag, loose, resist, scan, strip, touchMark, uncuff, wipe } from './crime.ts';
import { prime } from './blast.ts';
import { bless, plays, strike } from './office.ts';
import { ALIVE, IN_CRIT, IS_DEAD, begin, die, heal, hurtBody, putOut, revive, roll, toggleInternals, wounds } from './life.ts';
import { rotText, rotten } from './rot.ts';
import { adriftAt, closeDoor, closeLocker, cremate, isDown, letGo, openLocker, scatter, stand, openDoor, tryDoor } from './systems.ts';

export type Place = { k: 'hand'; i: 0 | 1 } | { k: 'slot'; s: string } | { k: 'store'; id: number } | { k: 'floor'; x: number; y: number };
export type Intent =
  | { t: 'power'; s: string; x?: number; y?: number } | { t: 'tap'; id: number } | { t: 'tile'; x: number; y: number } | { t: 'verb'; id: number; v: string }
  | { t: 'swap' } | { t: 'hand'; i: 0 | 1 } | { t: 'use' } | { t: 'drop' } | { t: 'throw'; x: number; y: number }
  | { t: 'move'; id: number; to: Place } | { t: 'say'; ch: string; text: string } | { t: 'close' }
  | { t: 'vend'; id: number; item: string } | { t: 'point'; x: number; y: number } | { t: 'write'; id: number; text: string }
  | { t: 'hit'; id?: number; x: number; y: number } | { t: 'swing'; a: number } | { t: 'aim'; a: number | null; go?: boolean; id?: number; x?: number; y?: number } | { t: 'combat'; on: boolean } | /** Which part to aim for. */ { t: 'zone'; z: string } | { t: 'shove'; id?: number; a: number } | /** A line to one person's PDA. */ { t: 'text'; to: string; text: string }
  | { t: 'build'; id: string; x: number; y: number } | /** Looking through what they could make by hand. */ { t: 'bench'; on: boolean } | /** Up with the shield, or down. */ { t: 'brace' } | { t: 'internals' } | { t: 'roll' } | { t: 'last'; text: string } | { t: 'set'; id: number; do: string; v?: number; s?: string }
  | { t: 'eye'; x?: number; y?: number; who?: string } | { t: 'chassis'; s: string } | { t: 'laws'; ch?: string }
  | { t: 'resist' } | { t: 'free' } | /** The first to carry it stop holding it back. */ { t: 'turn' } | { t: 'strip'; id: number; slot: string } | /** Something for the department board: a request put up, or taken on. */ { t: 'board'; do: 'ask' | 'take' | 'thank' | 'complain'; s?: string; to?: string; no?: number } | { t: 'buy'; id: string };
export interface Verb { v: string; name: string }

export const REACH = C.interactRange;
export const MAX_SAY = 240;

const the = (e: Ent, w: World) => (e.body ? w.nameOf(e) : `the ${labelOf(e)}`);
export const labelOf = (e: Ent) => (e.idName ? `${e.idName}'s ID card` : e.as ? PROTOS[e.as].name : e.def.name) + (e.label ? ` (${e.label})` : '') + (e.count && e.count > 1 ? ` (${e.count})` : '');

/** Distance from a person to the nearest part of a thing. Furniture fills its tile; items are points. */
function gap(from: Ent, e: Ent): number {
  if (e.def.item || e.body || e.pulledBy) return Math.hypot(e.x - from.x, e.y - from.y);
  const tx = Math.floor(e.x), ty = Math.floor(e.y);
  return Math.hypot(from.x - Math.min(Math.max(from.x, tx), tx + 1), from.y - Math.min(Math.max(from.y, ty), ty + 1));
}
/** Straight line with no wall, window or shut door in the way. The end tile itself does not count. */
export function clearLine(w: World, x0: number, y0: number, x1: number, y1: number): boolean {
  const ex = Math.floor(x1), ey = Math.floor(y1), sx = Math.floor(x0), sy = Math.floor(y0), n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 8);
  for (let i = 1; i < n; i++) {
    const tx = Math.floor(x0 + ((x1 - x0) * i) / n), ty = Math.floor(y0 + ((y1 - y0) * i) / n);
    if ((tx === ex && ty === ey) || (tx === sx && ty === sy)) continue;
    const wall = w.wallAt(tx, ty); if (wall === 1 || wall === 2) return false; // an arm fits through a grille
    const d = w.doorAt(tx, ty);
    if (d && (d.door!.state === DOOR.closed || d.door!.state === DOOR.closing)) return false;
  }
  return true;
}
export function canReach(w: World, a: Ent, t: Ent): boolean {
  const o = w.owner(t);
  if (o === a) return true;
  if (a.body!.eye) return remote(w, a, t);
  if (o !== t && !o.def.storage && !(o.locker && a.body!.inside === o.id)) return false; // inside someone else, or a shut locker
  if (a.body!.inside) return o.id === a.body!.inside; if (farHands(w, a, o)) return true;
  return gap(a, o) <= REACH && (clearLine(w, a.x, a.y, o.x, o.y) || besideWall(w, a, o));
}
/** Something on a wall is reached at its near edge, from anywhere in front of it, so the window next to it is not in the way. */
function besideWall(w: World, a: Ent, o: Ent): boolean {
  const tx = Math.floor(o.x), ty = Math.floor(o.y); if (o.def.item || o.body || o.door || !w.wallAt(tx, ty)) return false; const [dx, dy] = DIRS[o.dir & 3]; if ((a.x - o.x) * dx + (a.y - o.y) * dy < 0.6) return false;
  return clearLine(w, a.x, a.y, Math.min(Math.max(a.x, tx + 0.02), tx + 0.98), Math.min(Math.max(a.y, ty + 0.02), ty + 0.98));
}
export const activeItem = (w: World, a: Ent) => w.get(a.body!.hands[a.body!.active]);
const freeHand = (a: Ent) => (!a.body!.hands[a.body!.active] ? a.body!.active : !a.body!.hands[1 - a.body!.active] ? ((1 - a.body!.active) as 0 | 1) : null);

/** Runs one intent. Returns true if it did something. */
export function act(w: World, a: Ent, it: Intent): boolean {
  const b = a.body!;
  if (it.t === 'power' && b.gifts) return use(w, a, String(it.s), Number(it.x ?? NaN), Number(it.y ?? NaN));
  if (b.life.state === IS_DEAD) return false;
  if (it.t === 'turn') return turnSelf(w, a);
  if (b.life.state === IN_CRIT) { // SS14: one last whisper, or let go
    if (it.t !== 'last') return false;
    const words = clean(it.text, 30); if (words) say(w, a, 'whisper', `${words}...`);
    w.log(a.id, 'gave up'); die(w, a); return true;
  }
  if (it.t === 'say') return b.life.asleep > w.tick ? false : b.life.mute > w.tick && it.ch !== 'emote' ? (w.tell(a.id, 'No sound comes out.', 'warn'), false) : say(w, a, it.ch, it.text);
  if (it.t === 'board') { const no = b.guest || b.beast ? 'That is for the crew.' : it.do === 'take' ? accept(w, a, Number(it.no)) : it.do === 'thank' || it.do === 'complain' ? word(w, a, String(it.to), it.do === 'thank') : post(w, a, String(it.s), String(it.to)); if (no) w.tell(a.id, no, 'warn'); return !no; }
  if (it.t === 'text') return b.life.asleep > w.tick || b.cuffs || isDown(w, a) || b.chassis || b.beast || b.life.zombie ? false : text(w, a, String(it.to), it.text);
  if (it.t === 'close') { b.ui = 0; b.scan = 0; return true; }
  if (it.t === 'roll') return roll(w, a);
  if (it.t === 'internals') return toggleInternals(w, a);
  if (it.t === 'combat') { b.combat = it.on === true; if (!b.combat) { b.aim = null; b.queued = null; } return true; }
  if (it.t === 'bench') { b.bench = !!it.on; return true; } if (it.t === 'brace') return brace(w, a);
  if (it.t === 'zone') { if (!isPart(it.z)) return false; b.zone = it.z; return true; }
  if (it.t === 'aim' && it.a == null) { b.aim = null; return true; }
  if (b.beast === 'blob' && /^(hit|swing|tap|tile)$/.test(it.t)) { const o = 'id' in it ? w.get(it.id as number) : undefined, q = it as { x?: number; y?: number }; return urge(w, a, o ? o.x : q.x ?? NaN, o ? o.y : q.y ?? NaN); }
  if (b.beast && b.slots._mech && it.t === 'resist') return leave(w, a);
  if (b.beast) { if (!/^(aim|hit|swing|tap|point|verb|power)$/.test(it.t) || isDown(w, a)) return false; if (it.t === 'power') return power(w, a, String(it.s), Number(it.x ?? NaN), Number(it.y ?? NaN)); }
  if (it.t === 'power') return false;
  if (b.life.zombie && !/^(aim|hit|swing|tap|point|verb)$/.test(it.t)) return false; // clever things are behind them now
  if (it.t === 'resist') return b.life.stunned ? false : b.slots._mech ? leave(w, a) : resist(w, a);
  if (it.t === 'free') { const n = b.implants?.FreedomImplant ?? 0; if (!n || !b.cuffs) return false; b.implants!.FreedomImplant = n - 1; loose(w, a); w.log(a.id, 'slipped the cuffs with an implant'); return true; }
  if (isDown(w, a)) return false;
  { const m = suitOf(w, a); if (m) { const did = suitAct(w, a, m, it as { t: string }); if (did != null) return did; } }
  if (b.chassis) {
    if (it.t === 'eye') return moveEye(w, a, it); if (it.t === 'chassis') return choose(w, a, String(it.s));
    if (it.t === 'laws') { numbered(lawsOf(w, a)).forEach(([n, t], i) => { if (i < 12) say(w, a, it.ch ?? 'local', `${n}. ${t}`); }); return true; }
    if (flat(a)) { w.tell(a.id, 'No power.', 'warn'); return false; }
    if (b.eye && !/^(tap|verb|set|point|buy)$/.test(it.t)) return false;
  }
  if (b.cuffs && !(it.t === 'point' || (it.t === 'verb' && it.v === 'examine') || it.t === 'swap' || (it.t === 'tap' && (w.get(it.id)?.def.seat || (w.get(it.id)?.door && !w.get(it.id)!.def.reader?.length))))) { if (it.t !== 'hand' && it.t !== 'aim') w.tell(a.id, 'Your hands are cuffed.'); return false; }
  if (isStump(activeItem(w, a)) && !(it.t === 'point' || it.t === 'shove' || (it.t === 'verb' && /^(examine|sit)$/.test(it.v)) || (it.t === 'tap' && (w.get(it.id)?.def.seat || w.get(it.id)?.door)) || it.t === 'swap' || it.t === 'hand')) { if (it.t !== 'aim') w.tell(a.id, 'You have no arms.', 'warn'); return false; }
  switch (it.t) {
    case 'swap': if (isStump(w.get(b.hands[1 - b.active]))) { w.tell(a.id, `You have no ${partName(b.active ? 'armR' : 'armL')}.`); return false; } b.active = b.active ? 0 : 1; b.invVer++; b.lookVer++; return true;
    case 'hand': if (it.i !== 0 && it.i !== 1) return false; if (isStump(w.get(b.hands[it.i]))) { w.tell(a.id, `You have no ${partName(it.i ? 'armL' : 'armR')}.`); return false; } b.active = it.i; b.invVer++; b.lookVer++; return true;
    case 'use': { const h = activeItem(w, a); return h ? useInHand(w, a, h) : false; }
    case 'drop': { const h = activeItem(w, a); return h ? dropItem(w, a, h, a.x, a.y) : b.pulling ? (letGo(w, a), true) : false; }
    case 'throw': return throwItem(w, a, it.x, it.y);
    case 'tile': return tapTile(w, a, it.x, it.y);
    case 'point': return point(w, a, it.x, it.y);
    case 'tap': { const t = w.get(it.id); return t && !under(w, t) ? tap(w, a, t) : false; }
    case 'verb': { const t = w.get(it.id); return !!t && !under(w, t) && verbsFor(w, a, t).some((v) => v.v === it.v) && doVerb(w, a, t, it.v); }
    case 'move': { const t = w.get(it.id); return t ? moveItem(w, a, t, it.to) : false; }
    case 'vend': { const t = w.get(it.id); return t ? vend(w, a, t, it.item) : false; }
    case 'write': return write(w, a, it.id, it.text);
    case 'hit': { const t = it.id ? w.get(it.id) : undefined; return attack(w, a, { id: t && !t.holder ? t.id : 0, x: Number(it.x), y: Number(it.y), wide: false }); }
    case 'swing': return attack(w, a, { id: 0, x: a.x + Math.cos(Number(it.a)), y: a.y + Math.sin(Number(it.a)), wide: true });
    case 'shove': return shoveAt(w, a, Number(it.id) || 0, Number(it.a));
    case 'aim': if (!Number.isFinite(it.a)) return false; b.aim = { a: it.a!, id: Number(it.id) || 0, go: it.go !== false, ...(Number.isFinite(it.x) && Number.isFinite(it.y) ? { x: it.x, y: it.y } : {}) }; return true;
    case 'build': return make(w, a, String(it.id), Number(it.x), Number(it.y));
    case 'set': { const t = w.get(it.id), m = /^sensor([0-3])$/.exec(String(it.do)); if (m && t?.body) return b.ui === t.id && t !== a && canReach(w, a, t) && setSensors(w, a, t, +m[1]); return !!t && (b.ui === t.id || t.holder === a.id) && canReach(w, a, t) && device(w, a, t, String(it.do), Number(it.v), String(it.s ?? '')); }
    case 'strip': { const t = w.get(it.id); return !!t?.body && b.ui === t.id && canReach(w, a, t) && strip(w, a, t, String(it.slot)); }
    case 'buy': { const no = w.round?.buy(a, String(it.id)); if (no) w.tell(a.id, no, 'warn'); return no === ''; }
    default: return false;
  }
}

const face = (a: Ent, t: { x: number; y: number }) => { if (!a.body!.seat && !a.body!.inside) a.dir = dirOf(t.x - a.x, t.y - a.y, a.dir); };

// ---- tapping something -------------------------------------------------------
export function tap(w: World, a: Ent, t: Ent): boolean {
  const b = a.body!, held = activeItem(w, a); b.wiring = 0;
  if (b.eye) { if (t.body || t.def.item) { w.tell(a.id, describe(w, a, t)); return true; } if (!canReach(w, a, t)) { w.tell(a.id, 'You have no line to that.'); return false; } return t.door ? aiDo(w, a, t, 'ai:open') : useMachine(w, a, t, undefined) ?? (w.tell(a.id, describe(w, a, t)), true); }
  if (t.id === held?.id) return useInHand(w, a, t);
  if (b.beast) { if (t === a || t.holder || !canReach(w, a, t)) return false; face(a, t); return paw(w, a, t); }
  if (held && t.door && /^DoorRemote/.test(held.p)) return !!gadgetOn(w, a, held, t);
  if (!canReach(w, a, t)) { const far = t.holder ? null : buttonFor(w, t, (e) => canReach(w, a, e)); if (far?.button) return !!switchTap(w, a, far.button); if (!t.holder) w.tell(a.id, far?.says ?? 'Too far away.'); return false; }
  if (!t.holder) face(a, t); if (hasGene(a, 'far') && Math.hypot(t.x - a.x, t.y - a.y) > 2.2 && !t.holder) { const own = w.tick; if (own - (b.wavedAt ?? -99) > 60) { b.wavedAt = own; w.happenings.push({ k: 'emote', who: a.id, name: w.nameOf(a), text: t.def.item ? `crooks a finger, and the ${t.def.name} comes.` : `points, and the ${t.def.name} moves by itself.`, x: a.x, y: a.y }); } w.sound('hum', t.x, t.y, 0.3, 5); } if (t.p === 'ChangelingFleshCocoon' && !b.combat) return milk(w, a, t); if (t.p === 'Decoy' && b.inside !== t.id) return unmask(w, t);
  if (held && clings(held) && !(t.body && t !== a)) { w.tell(a.id, 'It will not come off your hand. Somebody else has to take it.', 'warn'); return false; }
  if (b.life.zombie) { if (t.door) return w.opens(a, t) && t.powered !== false ? (tryDoor(w, t, a), true) : pry(w, a, t); return t.holder ? false : t.body && !undead(t) || t.locker && !t.locker.open ? attack(w, a, { id: t.id, x: t.x, y: t.y, wide: false }) : false; }
  if (t.body?.beast && t.body.wits!.pal && t.body.wits!.boss === a.id && !held && !t.body.life.state) return order(w, a, t);
  { const m = t.body && t !== a ? suitOf(w, t) : undefined; if (m) return held && has(held, 'Welding') ? mendSuit(w, a, m) : (w.tell(a.id, `${w.nameOf(t)} is inside the ${m.def.name}, out of reach.`), false); } if (isFrame(t) || isSuit(t)) { const did = suitTap(w, a, t, held); if (did != null) return did; }
  if (held && /^RemoteSignaller/.test(held.p)) { const did = tie(w, a, held, t); if (did != null) return did; } if (/^Teg/.test(t.p) && !held) { w.tell(a.id, t.p === 'TegCenter' ? tegSays(w, t) : t.on ? 'Gas is going through it.' : 'Nothing is going through it.'); return true; }
  if (t.body && held && (held.def.sticks || held.p === 'ChameleonProjector')) { const did = oddOn(w, a, held, t); if (did != null) return did; }
  if (t.body?.beast) { const did = pet(w, a, t, held); if (did != null) return did; }
  touchMark(w, a, t); if (/^Rune/.test(t.p) && runeVerbs(w, a, t)[0].v === 'invoke') return invoke(w, a, t);
  if (held) {
    if (held.def.emag) { const did = emag(w, a, t, held); if (did != null) return did; }
    if (t.body?.chassis) { const did = recell(w, a, t, held) ?? mend(w, a, t, held); if (did != null) return did; if (held.def.cuff) { w.tell(a.id, 'It has no wrists.'); return false; } }
    { const did = moduleIn(w, a, held, t) ?? oddOn(w, a, held, t) ?? assemble(w, a, t, held) ?? handyOn(w, a, held, t) ?? gadgetOn(w, a, held, t); if (did != null) return did; }
    if (held.def.cuff && t.body) return cuff(w, a, t, held);
    if (held.def.flash && t.body && t !== a) return attack(w, a, { id: t.id, x: t.x, y: t.y, wide: false });
    if (held.def.implant && t.body && t !== a) return inject(w, a, t, held);
    if (held.def.forensic && !t.holder) return scan(w, a, t, held);
    if ((held.def.cleans || held.def.residue) && wipe(w, a, t, held)) return true;
    if (held.def.fuse?.stick && !held.fuse && !t.holder && !t.def.item && !t.body) return plant(w, a, held, t.x, t.y);
    if (held.def.agent && t.def.idCard && t !== held) { held.access = [...new Set([...(held.access ?? []), ...(t.access ?? [])])]; w.tell(a.id, 'The card quietly copies its access.'); w.sound('id_swipe', a.x, a.y, 0.3, 3); return true; }
    if (t.def.headset && held.def.keyChannels) { const l = held.def.keyChannels.filter((c) => Object.hasOwn(CHANNELS, c)), ch = l[0]; if (!ch) return false; t.keys = [...new Set([...(t.keys ?? []), ...l])]; w.remove(held); b.invVer++; w.sound('click', a.x, a.y, 0.4, 4); w.tell(a.id, `The headset can now hear ${ch === 'Syndicate' ? 'the other side' : ch === 'Binary' ? 'the machines talking among themselves' : l.join(', ')}.`); return true; }
  }
  if (held && !t.holder && (t.door || (!t.body && !t.def.item && !t.locker?.open))) { const did = workThing(w, a, held, t); if (did != null) return did; }
  if (t.door) { if (t.door.state === DOOR.open) return closeDoor(w, t); if (t.def.door!.firelock && t.door.state === DOOR.closed && t.powered !== false && !t.welded && w.opens(a, t)) { openDoor(w, t); w.log(a.id, 'let a firelock up'); return true; } if (forceable(w, t)) return force(w, a, t); tryDoor(w, t, a); return true; }
  if (GAMES[t.p] && !t.holder) { b.ui = t.id; w.touch(t); return true; }
  if (t.locker && held?.bounty) return stick(w, a, t, held);
  if (t.locker) return tapLocker(w, a, t, held);
  if (/^CryoPod/.test(t.p) && b.pulling) return intoPod(w, a, t);
  if (!t.holder && !t.body) { const did = useMachine(w, a, t, held); if (did != null) return did; }
  if (t.stock) { if (t.powered === false) { w.tell(a.id, 'It has no power.', 'warn'); return false; } b.ui = t.id; w.sound('keyboard', t.x, t.y, 0.3, 5); return true; }
  if (t.body && held?.p === 'Bible' && t !== a && exorcise(w, a, t)) return true; if (t.body && held?.p === 'Bible' && t !== a) return bless(w, a, t, held);
  if (t.body && held) { const did = operate(w, a, t, held) ?? swab(w, a, t, held) ?? injector(w, a, t, held); if (did != null) return did; }
  if (t.body && held) { const did = treat(w, a, t, held); if (did != null) { if (did) t.body.treated = (t.body.treated ?? 0) + 1; return did; } }
  if (t.body) return held ? offer(w, a, t, held) : t.id === a.id ? false : pat(w, a, t);
  if (t.core) return touchCore(w, a, t, held);
  if (/Kudzu$/.test(t.p) && !held?.def.comps?.includes('Spray')) return attack(w, a, { id: t.id, x: t.x, y: t.y, wide: false });
  if (held) { const did = useOnThing(w, a, t, held); return did ?? useOn(w, a, held, t); }
  if (t.p === 'FultonBeacon' && t.still) { t.still = false; w.touch(t); } if (t.def.mine && t.on && t.def.item) { t.on = false; w.fields.delete(t.id); }
  if (t.p === 'Mousetrap' && t.on) { t.on = false; w.touch(t); w.sound('cuff_end', t.x, t.y, 0.9, 8); hurtBody(w, a, { Blunt: 1.7 }, { armour: false }); w.tell(a.id, 'SNAP. It was set.', 'warn'); }
  if (t.def.item) return pickUp(w, a, t);
  { const did = bedTap(w, a, t); if (did != null) return did; } if (t.def.seat) return sit(w, a, t);
  if (b.pulling === t.id) { letGo(w, a); return true; }
  w.tell(a.id, describe(w, a, t));
  return true;
}

/** Sticks a charge to something and starts its clock. */
function plant(w: World, a: Ent, held: Ent, x: number, y: number): boolean {
  return begin(w, a, `Planting ${held.def.name}`, held.def.fuse!.stick!, () => { if (held.holder !== a.id) return; w.toFloor(held, x, y); held.still = true; prime(w, held, a, held.mode || held.def.fuse!.options?.[0]); w.tell(a.id, `${held.mode || held.def.fuse!.options?.[0]} seconds. Walk away.`, 'warn'); }, 0, 'click');
}
function useOn(w: World, a: Ent, held: Ent, t: Ent): boolean {
  if (t.def.gun) return load(w, a, t, held); if (t.def.ammo) { const did = feed(w, a, t, held); if (did != null) return did; }
  // Stacks of the same material join up.
  if (held.def.stack && t.def.stack?.type === held.def.stack.type) { t.count = (t.count ?? 1) + (held.count ?? 1); w.remove(held); a.body!.invVer++; a.body!.lookVer++; w.touch(t); w.sound('rustle', a.x, a.y, 0.3, 5); return true; }
  if (t.def.pda && held.def.idCard) {
    const old = t.items!.map((i) => w.get(i)!).find((c) => c.def.idCard);
    w.put(held, t, 'pda'); if (old) w.put(old, a, HANDS[a.body!.active]);
    w.sound('id_insert', a.x, a.y, 0.5, 5); return true;
  }
  if (t.def.reader && t.locker) return tapLocker(w, a, t, held);
  if (t.def.storage) return putIn(w, a, held, t);
  if (t.text != null && /Pen/.test(held.p)) { a.body!.ui = t.id; return true; }
  if (isTable(t.def)) return dropItem(w, a, held, t.x + w.rng.range(-0.25, 0.25), t.y + w.rng.range(-0.25, 0.1));
  // Tapping loose items with a bag scoops them up.
  if (t.def.item && held.def.storage) return putIn(w, a, t, held);
  if (t.def.item) { const f = freeHand(a); if (f != null) return pickUp(w, a, t); w.tell(a.id, 'Your hands are full.'); return false; }
  w.tell(a.id, `Nothing happens when you use the ${held.def.name} on the ${t.def.name}.`);
  return false;
}

function putIn(w: World, a: Ent, item: Ent, bag: Ent): boolean {
  const no = w.storeProblem(item, bag);
  if (no) { w.tell(a.id, no, 'warn'); return false; }
  w.store(item, bag);
  w.sound('rustle', a.x, a.y, 0.4, 6);
  return true;
}

function pickUp(w: World, a: Ent, t: Ent, hand = freeHand(a)): boolean {
  if (hand == null) { w.tell(a.id, 'Your hands are full.'); return false; }
  if (t.fly) return false;
  if (t.still && (t.fuse || w.hijacks.has(t.id))) { w.tell(a.id, 'It will not come off.', 'warn'); return false; }
  const from = w.owner(t);
  if (from.body && from !== a) return false;
  w.put(t, a, HANDS[hand]);
  if (from.id === t.id) w.log(a.id, `picked up the ${labelOf(t)}`);
  w.sound('pickup', a.x, a.y, 0.35, 6);
  return true;
}

export function dropItem(w: World, a: Ent, t: Ent, x: number, y: number): boolean {
  if (w.owner(t) !== a) return false; if (clings(t)) { w.tell(a.id, 'It will not leave your hand!', 'warn'); return false; }
  if (a.body!.inside) { const l = w.get(a.body!.inside); if (l?.items) { w.put(t, l, 'store'); return true; } x = a.x; y = a.y; } // a sleeping pod or a disguise holds nothing: it lands beside them
  const slot = t.holder === a.id ? t.slot : '';
  const d = Math.hypot(x - a.x, y - a.y);
  if (d > REACH + 0.5 || w.wallAt(Math.floor(x), Math.floor(y)) || !clearLine(w, a.x, a.y, x, y)) { x = a.x; y = a.y; }
  if (x === a.x && y === a.y) [x, y] = scatter(w, a.x, a.y + 0.15, 0.15);
  w.toFloor(t, x, y);
  if (slot) w.loseDependents(a, slot);
  w.log(a.id, `put down the ${labelOf(t)}`); delivered(w, a, t);
  w.sound('drop', x, y, 0.45, 7);
  return true;
}

function tapTile(w: World, a: Ent, x: number, y: number): boolean {
  const held = activeItem(w, a);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !w.inside(Math.floor(x), Math.floor(y))) return false;
  const k = w.at(Math.floor(x), Math.floor(y)), wall = w.wallId(k);
  if (held && w.tick >= a.body!.nextUse && /^FireExt/.test(held.p)) return spray(w, a, held, x, y);
  if (held?.def.fuse?.stick && !held.fuse && wall && Math.hypot(x - a.x, y - a.y) <= REACH + 0.6) return plant(w, a, held, Math.floor(x) + 0.5, Math.floor(y) + 0.5);
  if (held) { const did = handyAt(w, a, held, x, y) ?? gadgetAt(w, a, held, x, y); if (did != null) return did; }
  if (held && wall && workTile(w, a, held, k)) return true;
  if (held && !wall) { const did = workFloor(w, a, held, k); if (did != null) return did; }
  if (wall && !(a.body!.pulling && !held)) { w.tell(a.id, tileText(w, k)); return false; }
  if (!held) { if (a.body!.pulling) { letGo(w, a); return true; } return false; }
  if (Math.hypot(x - a.x, y - a.y) > REACH + 0.3) return false;
  return dropItem(w, a, held, x, y);
}

/** What a wall or window looks like up close. */
export function tileText(w: World, k: number): string {
  const p = PROTOS[w.wallId(k) ?? '']; if (!p) return ''; const c = w.cracks(k), glass = /Window/.test(p.id);
  return `${p.name[0].toUpperCase()}${p.name.slice(1)}.${c ? (glass ? [' It has a few cracks.', ' It is badly cracked.', ' It is about to shatter!'] : [' It is dented.', ' It is badly damaged.', ' It is about to give way!'])[c - 1] : ''}`;
}

/** Medicine, scanners and defibrillators. Null when the item is not for treating people. */
function treat(w: World, a: Ent, t: Ent, it: Ent): boolean | null {
  const h = it.def.heal, l = t.body!.life, who = t === a ? 'yourself' : w.nameOf(t);
  if (it.def.scanner === 'health') return begin(w, a, `Scanning ${who}`, 0.8, () => { a.body!.ui = t.id; a.body!.scan = t.id; w.sound('scanner', t.x, t.y, 0.6, 6); }, t.id);
  if (it.def.defib) {
    if (it.charge == null) it.charge = 360; if (it.charge < 60) { w.tell(a.id, 'The defibrillator is flat.', 'warn'); return false; }
    if (l.state !== IS_DEAD) { w.tell(a.id, 'They still have a pulse.'); return false; } if (l.zombie) { w.tell(a.id, 'Better not.', 'warn'); return false; } if (rotten(l)) { w.tell(a.id, 'The body has started to rot. No shock will bring that back.', 'warn'); return false; }
    w.sound('defib_charge', t.x, t.y, 0.7);
    return begin(w, a, `Defibrillating ${who}`, it.def.defib.wait, () => {
      it.charge! -= 60; heal(w, t, it.def.defib!.heal); w.sound('defib_zap', t.x, t.y, 1); const back = revive(w, t);
      w.happenings.push({ k: 'emote', who: t.id, name: w.nameOf(t), text: back ? 'jerks, and draws a breath!' : 'jerks, but does not wake.', x: t.x, y: t.y }); if (!back) w.tell(a.id, `Too badly hurt to restart: treat the wounds first.`, 'warn');
      w.log(a.id, `defibrillated ${t.body!.name}${back ? ', who lives' : ''}`);
    }, t.id);
  }
  if (it.def.needle) return prick(w, a, t, it);
  if (it.def.inject) {
    if (!volume(it.soln)) { w.tell(a.id, 'It has been used.'); return false; } if (l.state === IS_DEAD) { w.tell(a.id, 'It is too late for that.'); return false; }
    return begin(w, a, `Injecting ${who}`, 0.5, () => { pourInto(it.soln!, l.chem, volume(it.soln)); w.touch(it); a.body!.invVer++; w.sound('hiss', t.x, t.y, 0.4, 5); w.tell(t.id, 'You feel a tiny prick.'); w.log(a.id, `injected ${t.body!.name} with the ${it.def.name}`); }, t.id);
  }
  if (!h) return null; if (it.p === 'Gauze' && splintable(t) && l.bleed <= 0.6) return begin(w, a, `Binding ${who}`, 3, () => { if (take(w, a, it, 1)) splint(w, a, t); }, t.id, 'bandage');
  if (l.state === IS_DEAD && !Object.values(h.damage).some((v) => v < 0)) { w.tell(a.id, 'It is too late for that.'); return false; }
  const helps = () => Object.keys(h.damage).some((k) => h.damage[k] < 0 && (l.dmg[k] ?? 0) > 0) || (h.bleed < 0 && l.bleed > 0) || (h.blood > 0 && l.blood < 600);
  if (!helps()) { w.tell(a.id, `${t === a ? 'You have' : `${w.nameOf(t)} has`} no wounds a ${it.def.name} would help.`); return false; }
  // SS14: treating yourself is slower the worse you are.
  const sec = h.delay * (t === a ? 1 + (h.self - 1) * Math.min(1, wounds(t) / 100) : 1);
  const go = (): boolean => begin(w, a, `Treating ${who}`, sec, () => {
    if (!take(w, a, it, 1)) return;
    heal(w, t, h.damage); const worse = Object.fromEntries(Object.entries(h.damage).filter(([, v]) => v > 0)); if (Object.keys(worse).length) hurtBody(w, t, worse, { armour: false, quiet: true });
    l.bleed = Math.max(0, l.bleed + h.bleed); l.blood = Math.min(600, l.blood + h.blood); w.sound('bandage', t.x, t.y, 0.5, 6); w.log(a.id, `treated ${t.body!.name} with a ${it.def.name}`);
    if (t !== a && !(w.get(it.id) && helps())) w.tell(t.id, `${w.nameOf(a)} patched you up.`);
    if (w.get(it.id) && helps()) go(); // keep going while there is something to do, as in SS14
  }, t.id, 'bandage');
  return go();
}

function spray(w: World, a: Ent, it: Ent, x: number, y: number): boolean {
  a.body!.nextUse = w.ticks(0.5); if (it.level == null) it.level = 10;
  if (it.level <= 0) { w.tell(a.id, 'It is empty. A water tank would refill it.'); return false; }
  it.level--; face(a, { x, y }); w.sound('spray', a.x, a.y, 0.8, 10); const ang = Math.atan2(y - a.y, x - a.x);
  for (let r = 0.4; r <= 4; r += 0.5) for (const off of r < 1 ? [0] : [-0.35, 0, 0.35]) {
    const px = a.x + Math.cos(ang + off) * r, py = a.y + Math.sin(ang + off) * r; if (!clearLine(w, a.x, a.y, px, py) || w.wallAt(Math.floor(px), Math.floor(py)) === 1) continue;
    w.gas.douse(w.at(Math.floor(px), Math.floor(py))); for (const t of w.near(px, py, 0.5)) if (t.body) putOut(w, t);
  }
  w.happenings.push({ k: 'shot', x: a.x, y: a.y, a: ang, d: 3, kind: 4 });
  if (adriftAt(w, a) || !w.floorAt(Math.floor(a.x), Math.floor(a.y))) { a.body!.driftX = -Math.cos(ang) * 0.12; a.body!.driftY = -Math.sin(ang) * 0.12; }
  return true;
}

const THROW_SPEED = 10; // SS14 ThrowForce
function throwItem(w: World, a: Ent, x: number, y: number): boolean {
  const t = activeItem(w, a); if (clings(t)) { w.tell(a.id, 'It will not leave your hand!', 'warn'); return false; }
  if (!t || a.body!.inside || !Number.isFinite(x) || !Number.isFinite(y)) return false;
  const dx = x - a.x, dy = y - a.y, d = Math.min(Math.hypot(dx, dy), 9);
  if (d < 0.3) return dropItem(w, a, t, a.x, a.y);
  face(a, { x, y });
  w.toFloor(t, a.x, a.y);
  const len = Math.hypot(dx, dy);
  t.fly = { by: a.id, vx: (dx / len) * THROW_SPEED, vy: (dy / len) * THROW_SPEED, left: Math.max(1, Math.round((d / THROW_SPEED) * 20)) };
  w.moving.add(t.id);
  if (adriftAt(w, a)) { a.body!.driftX -= (dx / len) * 0.08; a.body!.driftY -= (dy / len) * 0.08; } // the only way home without a tether
  w.sound('throw', a.x, a.y, 0.6);
  w.log(a.id, `threw the ${labelOf(t)}`);
  return true;
}

function tapLocker(w: World, a: Ent, l: Ent, held?: Ent): boolean {
  if (a.body!.inside === l.id && l.locker!.locked) return false; if (l.pyre) { w.tell(a.id, 'It will not open until it has finished.', 'warn'); return false; } if (l.welded) { w.tell(a.id, 'It is welded shut.', 'warn'); return false; }
  if (l.locker!.open) {
    const drag = l.def.locker!.tray ? w.get(a.body!.pulling) : undefined; // somebody in tow is laid on the tray; the next tap shuts it
    if (drag?.body && Math.hypot(drag.x - l.x, drag.y - l.y) < 2.6 && !(Math.floor(drag.x) === Math.floor(l.x) && Math.floor(drag.y) === Math.floor(l.y + l.def.locker!.tray!))) { letGo(w, a); w.moveTo(drag, l.x, l.y + l.def.locker!.tray!); w.sound('rustle', l.x, l.y, 0.6, 6); w.log(a.id, `laid ${drag.body.name} on the tray of the ${l.def.name}`); return true; }
    if (held && (Math.floor(a.x) !== Math.floor(l.x) || Math.floor(a.y) !== Math.floor(l.y))) return dropItem(w, a, held, l.x + w.rng.range(-0.2, 0.2), l.y + (l.def.locker!.tray ?? 0) + w.rng.range(-0.1, 0.2));
    closeLocker(w, l); return true;
  }
  if (l.locker!.locked) {
    if (!w.opens(a, l)) { w.sound('deny', l.x, l.y, 0.5); w.tell(a.id, `The ${l.def.name} is locked. Your ID does not open it.`, 'warn'); return false; }
    l.locker!.locked = false; w.sound('lock_off', l.x, l.y, 0.5);
  }
  openLocker(w, l);
  w.log(a.id, `opened the ${l.def.name}`);
  return true;
}

function sit(w: World, a: Ent, t: Ent): boolean {
  if (a.body!.seat === t.id) { stand(w, a); return true; }
  for (const id of w.bodies) if (w.get(id)!.body!.seat === t.id) { w.tell(a.id, 'Someone is already there.'); return false; }
  if (a.body!.pulling) letGo(w, a);
  a.body!.seat = t.id; a.body!.standAt = 0; a.dir = t.dir;
  w.moveTo(a, t.x, t.y);
  w.sound('buckle', a.x, a.y, 0.4, 6);
  return true;
}

const sharp = (it: Ent | undefined) => !!it && (!!it.def.tool?.includes('Slicing') || (it.def.melee?.damage.Slash ?? 0) >= 5);
/** What a person does with an animal within reach. Null when their hands had something else in mind. */
function pet(w: World, a: Ent, t: Ent, held: Ent | undefined): boolean | null {
  const k = kindOf(t)!, l = t.body!.life, look = () => { w.tell(a.id, describe(w, a, t)); return true; };
  if (l.state === IS_DEAD) return sharp(held) ? butcher(w, a, t) : held ? null : look();
  if (held?.def.food && !held.def.food.drink && !wild(k)) { const n = eatAway(w, held, 3); if (n <= 0) return null; a.body!.invVer++; w.sound('eat', t.x, t.y, 0.5, 6); l.food = Math.min(200, l.food + n * 5); return emote(w, a, `feeds ${called(t)} a bite of ${held.def.name}.`); }
  if (held) return a.body!.combat || wild(k) || held.def.heal ? null : look(); if (wild(k)) return emote(w, a, `reaches out to ${called(t)}. This is not wise.`);
  noise(w, t, 0.6); return emote(w, a, k.pet ? w.rng.pick(k.pet).replaceAll('{it}', t.body!.name) : `strokes ${called(t)}.`);
}
function pat(w: World, a: Ent, t: Ent): boolean {
  if (t.body!.life.state === IS_DEAD) return emote(w, a, `checks ${w.nameOf(t)} for a pulse, and finds none.`);
  if (t.body!.life.state === IN_CRIT) return emote(w, a, `tries to wake ${w.nameOf(t)}.`);
  if (isDown(w, t)) { t.body!.downUntil = Math.min(t.body!.downUntil, w.ticks(0.3)); return emote(w, a, `helps ${w.nameOf(t)} up.`); }
  handshake(w, a, t); return emote(w, a, `pats ${w.nameOf(t)} on the back.`);
}

// ---- handing things over -------------------------------------------------------
const OFFER_SECONDS = 12;
export const offers = aside<World, Map<number, { from: number; item: number; until: number }>>('actions.offers');
const offerBook = (w: World) => { let m = offers.get(w); if (!m) offers.set(w, (m = new Map())); return m; };
export function offerTo(w: World, id: number) {
  const o = offerBook(w).get(id);
  if (!o) return undefined;
  const from = w.get(o.from), item = w.get(o.item), to = w.get(id);
  if (o.until < w.tick || !from || !item || !to || item.holder !== from.id || !canReach(w, to, from)) { offerBook(w).delete(id); return undefined; }
  return { from, item };
}
function offer(w: World, a: Ent, t: Ent, held: Ent): boolean {
  if (t.id === a.id) return equip(w, a, held);
  offerBook(w).set(t.id, { from: a.id, item: held.id, until: w.ticks(OFFER_SECONDS) });
  return emote(w, a, `holds out the ${held.def.name} to ${w.nameOf(t)}.`);
}
export function takeOffer(w: World, a: Ent, yes: boolean): boolean {
  const o = offerTo(w, a.id);
  offerBook(w).delete(a.id);
  if (!o) { if (yes) w.tell(a.id, 'The offer is gone.'); return false; }
  if (!yes) return emote(w, a, `shakes their head at ${w.nameOf(o.from)}.`);
  const hand = freeHand(a);
  if (hand == null) { w.tell(a.id, 'Your hands are full.'); return false; }
  w.put(o.item, a, HANDS[hand]);
  w.sound('pickup', a.x, a.y, 0.4, 6);
  w.log(a.id, `took the ${labelOf(o.item)} from ${o.from.body!.name}`); delivered(w, o.from, o.item, a);
  return emote(w, a, `takes the ${o.item.def.name} from ${w.nameOf(o.from)}.`);
}

// ---- clothes and bags ----------------------------------------------------------
export function slotProblem(w: World, a: Ent, t: Ent, slot: string): string | null {
  if (!(SLOTS as readonly string[]).includes(slot)) return 'There is no such place.';
  if (a.body!.slots[slot]) return 'Something is already there.';
  if (/pocket|id/.test(slot) && !a.body!.slots.jumpsuit) return 'You need a jumpsuit for that.';
  if (slot.startsWith('pocket')) return fitsPocket(t.def) ? null : 'It does not fit in a pocket.';
  if (slot === 'suitstorage') return w.get(a.body!.slots.outer)?.def.suitStore && t.def.clothing?.slots.includes('suitstorage') ? null : 'Nothing to clip it to.';
  return t.def.clothing?.slots.includes(slot) ? null : `You cannot wear the ${t.def.name} there.`;
}
export function equip(w: World, a: Ent, t: Ent): boolean {
  for (const s of t.def.clothing?.slots ?? []) for (const slot of s === 'pocket' ? ['pocket1', 'pocket2'] : [s]) if (!slotProblem(w, a, t, slot)) { w.put(t, a, slot); hood(w, a, t, slot); w.sound('equip', a.x, a.y, 0.4, 6); return true; }
  w.tell(a.id, t.def.clothing ? 'Something is already there.' : `You cannot wear the ${t.def.name}.`);
  return false;
}

/** A hardsuit's helmet comes up by itself if there is room for it. */
function hood(w: World, a: Ent, t: Ent, slot: string) { if (slot === 'outer' && t.def.hood && !a.body!.slots.head) { const h = w.create(t.def.hood, a.x, a.y); h.mode = 7; w.put(h, a, 'head'); } }
function moveItem(w: World, a: Ent, t: Ent, to: Place): boolean {
  if (!t.def.item || isStump(t) || !canReach(w, a, t) || !to) return false;
  if (t.mode === 7) { w.remove(t); w.sound('equip', a.x, a.y, 0.4, 6); return true; } // folds back into the suit
  const owner = w.owner(t);
  if (owner.body && owner !== a) return false;
  if (t.holder && owner !== a && a.body!.ui !== t.holder) return false; // must have that bag open
  const fromSlot = t.holder === a.id ? t.slot : '';
  let done = false;
  if (to.k === 'hand') {
    if (to.i !== 0 && to.i !== 1) return false;
    const there = w.get(a.body!.hands[to.i]);
    if (there === t) return true;
    if (there?.def.storage && there !== t) done = putIn(w, a, t, there);
    else if (there) { if (HANDS.includes(fromSlot as any)) { w.detach(there); w.put(t, a, HANDS[to.i]); w.put(there, a, fromSlot); done = true; } else w.tell(a.id, 'That hand is full.'); }
    else done = pickUp(w, a, t, to.i);
  } else if (to.k === 'slot') {
    const there = w.get(a.body!.slots[to.s]);
    if (there?.def.storage && there !== t) done = putIn(w, a, t, there);
    else if (there?.def.pda && t.def.idCard) done = useOn(w, a, t, there);
    else {
      const no = slotProblem(w, a, t, to.s);
      if (no) w.tell(a.id, no, 'warn'); else { w.put(t, a, to.s); hood(w, a, t, to.s); w.sound('equip', a.x, a.y, 0.4, 6); done = true; }
    }
  } else if (to.k === 'store') {
    const bag = w.get(to.id);
    if (!bag || !canReach(w, a, bag)) return false;
    done = putIn(w, a, t, bag);
  } else if (to.k === 'floor') done = owner === a ? dropItem(w, a, t, Number(to.x), Number(to.y)) : pickUp(w, a, t);
  if (done && fromSlot && !HANDS.includes(fromSlot as any) && t.slot !== fromSlot) w.loseDependents(a, fromSlot);
  return done;
}

/** Puts an implant in somebody. */
function inject(w: World, a: Ent, t: Ent, it: Ent): boolean {
  if (t.body!.chassis || undead(t)) { w.tell(a.id, 'There is nothing in there for it to work on.'); return false; } if (t !== a) w.tell(t.id, `${w.nameOf(a)} is putting something under your skin!`, 'warn');
  return begin(w, a, t === a ? 'Implanting' : `Implanting ${w.nameOf(t)}`, 5, () => { if (it.holder !== a.id || Math.hypot(a.x - t.x, a.y - t.y) > 1.7) return; const kind = it.def.implant!; w.remove(it); a.body!.invVer++; const said = settle(w, t, kind); w.tell(a.id, t === a || kind === 'MindShieldImplant' ? said || 'It is in.' : 'It is in.'); w.log(a.id, `implanted ${t.body!.name} (${kind})`); }, t.id);
}
function rollDie(w: World, a: Ent, t: Ent): boolean {
  const n = t.p === 'PercentileDie' ? 100 : Number(/\d+/.exec(t.p)?.[0] ?? 0), one = () => 1 + w.rng.int(n || 6), got = t.p === 'DiceBag' ? `${one()}, ${one()} and ${one()}` : t.p === 'd2Dice' ? (one() === 1 ? 'heads' : 'tails') : String(one()); w.sound('drop', a.x, a.y, 0.4, 6);
  for (const e of w.crew()) if (Math.hypot(e.x - a.x, e.y - a.y) < 6) w.tell(e.id, `${e === a ? 'You roll' : `${w.nameOf(a)} rolls`} ${got}${n > 2 ? ` on ${n === 100 ? 'the percentile dice' : `a d${n}`}` : ''}.`); return true;
}
function useInHand(w: World, a: Ent, t: Ent): boolean {
  if (w.tick < a.body!.nextUse) return false;
  a.body!.nextUse = w.ticks(0.4);
  if (/^WeaponPistolCHIMP/.test(t.p)) { const i = PARTICLES.indexOf((t.particle || 'Delta') as 'Delta'); t.particle = PARTICLES[(i + 1) % 4]; a.body!.invVer++; w.tell(a.id, `Now firing ${t.particle} particles.`); w.sound('click', a.x, a.y, 0.5, 4); return true; }
  if (/^(d\d+Dice|PercentileDie|DiceBag)$/.test(t.p)) return rollDie(w, a, t);
  { const did = handyUse(w, a, t) ?? carryUse(w, a, t) ?? allyUse(w, a, t) ?? underUse(w, a, t) ?? oddUse(w, a, t) ?? gadgetUse(w, a, t); if (did != null) return did; }
  const how = t.def.toggle;
  if (t.p === 'BoxMouthSwab') { if (!t.rounds) { w.tell(a.id, 'It is empty.'); return false; } t.rounds--; handOver(w, a, w.create('DiseaseSwab', a.x, a.y)); a.body!.invVer++; w.sound('rustle', a.x, a.y, 0.4, 5); return true; }
  if (t.post) return openMail(w, a, t);
  if (t.def.unwrap) { const { x, y } = a, ids = t.def.unwrap; w.remove(t); for (const p of ids) if (PROTOS[p]) { const e = w.create(p, x, y), f = freeHand(a); if (f != null) w.put(e, a, HANDS[f]); else w.toFloor(e, x, y); } w.sound('rustle', x, y, 0.4, 5); return true; }
  if (/Jammer$/.test(t.p)) { t.on = !t.on; if (t.on) w.jammers.add(t.id); else w.jammers.delete(t.id); w.sound('click', a.x, a.y, 0.4, 3); a.body!.invVer++; w.tell(a.id, t.on ? 'Nobody within a few steps can use a radio now.' : 'You switch it off.'); return true; }
  if (/^Pinpointer.*Nuclear/.test(t.p)) { t.on = !t.on; w.sound('click', a.x, a.y, 0.4, 3); a.body!.invVer++; w.tell(a.id, t.on ? 'The needle swings round to the disk.' : 'You switch it off.'); return true; }
  if (t.p === 'NukeOpsDeclarationOfWar') { a.body!.ui = t.id; w.sound('page', a.x, a.y, 0.3, 4); return true; }
  if (t.def.flash) return flashAll(w, a, t);
  if (t.def.implant === 'MindShieldImplant') return inject(w, a, a, t);
  if (t.def.implant) { return begin(w, a, 'Implanting', 5, () => { if (t.holder !== a.id) return; const kind = t.def.implant!; w.remove(t); a.body!.invVer++; w.tell(a.id, settle(w, a, kind)); }); }
  if (t.def.fuse?.stick) { const o = t.def.fuse.options!, i = o.indexOf(t.mode || o[0]); t.mode = o[(i + 1) % o.length]; w.tell(a.id, `Timer: ${t.mode} seconds. Use it on a wall, a door or a machine to plant it.`); w.sound('click', a.x, a.y, 0.3, 3); return true; }
  if (t.def.fuse && (t.def.bomb?.total || t.def.emp || t.def.comps?.includes('SmokeOnTrigger'))) { if (prime(w, t, a)) w.tell(a.id, `${t.def.fuse.sec} seconds. Throw it!`, 'warn'); return true; }
  if (t.def.forensic || /^HandheldCrewMonitor/.test(t.p)) { a.body!.ui = t.id; return true; }
  if (t.def.gun?.mags) { const m = w.get(t.items![0]); if (!m) { w.tell(a.id, 'There is no magazine in it.'); return false; } const f = freeHand(a); if (f != null) w.put(m, a, HANDS[f]); else w.toFloor(m, ...scatter(w, a.x, a.y)); w.sound('mag_out', a.x, a.y, 0.7); a.body!.invVer++; return true; }
  if (t.def.food && t.text == null && volume(t.soln)) return eat(w, a, a, t); // paper can be eaten, but reading it comes first
  if (t.def.tank) return toggleInternals(w, a);
  if (/^(Vaccine|DnaInjector)$/.test(t.p) || (t.p === 'DiseaseSwab' && !t.gene && t.strain == null)) return !!(swab(w, a, a, t) ?? injector(w, a, a, t)); if (/^Scalpel/.test(t.p)) { a.body!.ui = t.id; return true; }
  if (t.def.defib || t.def.scanner === 'health' || t.def.heal || t.def.inject) return !!treat(w, a, a, t);
  if (t.def.needle) return t.def.needle.take.length > 1 ? doVerb(w, a, t, 'dose') : (w.tell(a.id, `It gives ${doseOf(t)} units at a time. Tap somebody with it, or yourself.`), true);
  if (how && (t.def.lit || t.def.shoveOn || t.def.tool?.includes('Welding'))) {
    if (t.def.stun && !t.on && (t.charge ?? 0) < 50) { w.sound('empty', a.x, a.y, 0.5); w.tell(a.id, 'The battery is flat.'); return false; }
    t.on = !t.on; w.sound(t.def.stun ? 'sparks' : /Welder/.test(t.p) ? (t.on ? 'welder_on' : 'welder_off') : t.on ? 'blade_on' : 'blade_off', a.x, a.y, 0.6); a.body!.lookVer++; a.body!.invVer++; return true;
  }
  if (t.def.light?.toggle) { t.on = !t.on; w.sound('click', a.x, a.y, 0.4, 5); a.body!.lookVer++; a.body!.invVer++; return true; }
  if (t.def.storage || t.text != null || t.def.pda) { a.body!.ui = t.id; w.sound(t.def.storage ? 'rustle' : 'page', a.x, a.y, 0.3, 5); return true; }
  if (t.p === 'DoorElectronics') { a.body!.ui = t.id; w.sound('click', a.x, a.y, 0.3, 4); return true; }
  if (t.def.scanner === 'gas') { a.body!.ui = t.id; w.sound('scanner', a.x, a.y, 0.4, 5); return true; }
  if (plays(t)) return strike(w, a, t);
  if (t.def.useSound) { w.sound(/Horn/.test(t.def.useSound) ? 'horn' : /pen/i.test(t.def.useSound) ? 'pen' : 'squeak', a.x, a.y, 0.8, 10); return true; }
  if (t.def.clothing?.quickEquip) return equip(w, a, t);
  w.tell(a.id, describe(w, a, t));
  return true;
}

// ---- everything else -----------------------------------------------------------
function vend(w: World, a: Ent, t: Ent, item: string): boolean {
  if (!t.stock || t.powered === false || a.body!.ui !== t.id || !canReach(w, a, t) || (t.busyUntil ?? 0) > w.tick) return false;
  if (!Object.hasOwn(t.stock, item)) return false;
  if (!t.stock[item]) { w.sound('deny', t.x, t.y, 0.5); w.tell(a.id, 'Sold out.', 'warn'); return false; }
  w.round?.count('vends', a.id); t.stock[item]--; t.busyUntil = w.ticks(t.def.vending!.eject);
  const e = w.create(item, a.x, a.y);
  const hand = freeHand(a);
  if (hand != null) w.put(e, a, HANDS[hand]); else w.toFloor(e, ...scatter(w, a.x, a.y));
  w.touch(t);
  w.sound('vend', t.x, t.y, 0.7);
  return true;
}

function write(w: World, a: Ent, id: number, text: string): boolean {
  const t = w.get(id);
  if (!t || t.text == null || typeof text !== 'string' || !canReach(w, a, t)) return false;
  if (!a.body!.hands.some((h) => /Pen/.test(w.get(h)?.p ?? ''))) { w.tell(a.id, 'You need a pen in your hand.', 'warn'); return false; }
  t.text = clean(text, 1200, true); w.touch(t);
  w.log(a.id, `wrote on the ${t.def.name}: ${t.text.slice(0, 80)}`);
  return true;
}

function point(w: World, a: Ent, x: number, y: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y) || Math.hypot(x - a.x, y - a.y) > 12 || w.tick < a.body!.nextUse) return false;
  a.body!.nextUse = w.ticks(1);
  face(a, { x, y });
  let best: Ent | null = null, bd = 0.7;
  for (const e of w.near(x, y, 0.7)) { const d = Math.hypot(e.x - x, e.y - y); if (e !== a && d < bd && !(e.body?.inside)) { bd = d; best = e; } }
  w.happenings.push({ k: 'point', who: a.id, x, y });
  return emote(w, a, `points at ${best ? the(best, w) : 'the floor'}.`);
}

/** Every action available on a thing right now, for the radial menu. */
export function verbsFor(w: World, a: Ent, t: Ent): Verb[] {
  const out: Verb[] = [{ v: 'examine', name: 'Examine' }];
  if (a.body!.eye) { out.push(...aiVerbs(w, a, t)); if (!t.holder) out.push({ v: 'point', name: 'Point at' }); if (t.body && t !== a) out.push({ v: 'ai:follow', name: 'Go to them' }); return out; }
  const near = canReach(w, a, t), b = a.body!, held = activeItem(w, a);
  if (!t.holder) out.push({ v: 'point', name: 'Point at' });
  if (!near) return out;
  { const mine = suitOf(w, a), more = suitVerbs(w, a, t); if (mine) return [...out, ...more, ...(t.door && !forceable(w, t) ? [{ v: 'door', name: t.door.state === DOOR.open ? 'Close' : 'Open' }] : []), ...(canPull(t) && t !== a && t !== mine ? [{ v: 'pull', name: b.pulling === t.id ? 'Let go' : 'Pull' }] : [])]; if (!b.beast) out.push(...more); if (!b.beast && t.body && t !== a && suitOf(w, t)) { if (canPull(t)) out.push({ v: 'pull', name: b.pulling === t.id ? 'Let go' : 'Pull' }); return out; } }
  if (b.beast) { if (t !== a && !t.holder && (t.door || t.body || t.def.food)) out.push({ v: 'paw', name: t.door ? 'Get through' : t.def.food ? 'Eat' : 'Bite' }); return out; }
  if (t.body?.beast) { const l = t.body.life; if (l.state !== IS_DEAD) out.push({ v: 'pat', name: 'Stroke' }); else if (sharp(held)) out.push({ v: 'butcher', name: 'Butcher' }); if (held?.def.heal && l.state !== IS_DEAD) out.push({ v: 'treat', name: `Use ${held.def.name}` }); if (canPull(t)) out.push({ v: 'pull', name: b.pulling === t.id ? 'Let go' : 'Pull' }); return out; }
  if (/^CryoPod/.test(t.p)) out.push({ v: 'climb', name: b.pulling ? 'Put them in' : 'Climb in' });
  if (t.def.item) {
    if (w.owner(t) !== a || (t.holder === a.id && !HANDS.includes(t.slot as any)) || t.holder !== a.id) out.push({ v: 'take', name: t.holder === a.id ? 'Take off' : 'Pick up' });
    if (t.def.clothing && t.holder === a.id && HANDS.includes(t.slot as any)) out.push({ v: 'wear', name: 'Wear' });
    if (t.def.light?.toggle) out.push({ v: 'toggle', name: t.on ? 'Turn off' : 'Turn on' });
    if (t.text != null) out.push({ v: 'read', name: 'Read' });
    if (t.def.pda && t.items?.length) out.push({ v: 'ejectId', name: 'Eject ID' });
    if (t.def.food && volume(t.soln)) { out.push({ v: 'eat', name: t.def.food.drink ? 'Drink' : 'Eat' }); }
    if (t.def.food?.keep && volume(t.soln)) out.push({ v: 'tip', name: 'Tip out' });
    if (t.def.needle && t.def.needle.take.length > 1) out.push({ v: 'dose', name: `Dose: ${doseOf(t)}u` });
    if (t.def.slice && held?.def.tool?.includes('Slicing')) out.push({ v: 'slice', name: 'Slice' });
    if ((t.count ?? 1) > 1) out.push({ v: 'split', name: 'Split stack' });
  }
  if (t.body && t !== a && !t.body.chassis) { out.push({ v: 'search', name: 'Search' }); { const s = snagOf(w, t); if (s) out.push({ v: 'unsnag', name: isBola(s) ? 'Untangle them' : `Pull out the ${s.def.name}` }); } if (t.body.cuffs) out.push({ v: 'uncuff', name: 'Take cuffs off' }); else if (held?.def.cuff) out.push({ v: 'cuff', name: 'Cuff' }); }
  if (t.door && /Brig|Cell/.test(t.p)) out.push({ v: 'cell', name: 'Cell timer' });
  if (t.def.storage) out.push({ v: 'openBag', name: 'Open' });
  if (held && t.def.storage && held !== t) out.push({ v: 'stash', name: 'Put in' });
  if (t.door && !forceable(w, t)) out.push({ v: 'door', name: t.door.state === DOOR.open ? 'Close' : 'Open' });
  if (t.locker) {
    out.push({ v: 'locker', name: t.locker.open ? 'Close' : 'Open' });
    if (t.def.lock && !t.locker.open) out.push({ v: 'lock', name: t.locker.locked ? 'Unlock' : 'Lock' });
    if (t.def.burns && !t.locker.open && !t.pyre) out.push({ v: 'cremate', name: 'Cremate' });
    if (t.locker.open && Math.hypot(a.x - t.x, a.y - t.y) < REACH && !/Crate/.test(t.p)) out.push({ v: 'hide', name: 'Hide inside' });
  }
  if (held && !t.body && !t.door && !t.holder) { const v = workName(held, t); if (v) out.push({ v: 'work', name: v }); }
  { const v = morsel(w, a, t); if (v) out.push({ v: 'convert', name: `Put ${v.body!.name} in` }); }
  if (t.stock) out.push({ v: 'shop', name: 'Browse' }); if (/^Rune/.test(t.p)) out.push(...runeVerbs(w, a, t)); if (canDrain(w, a, t)) out.push({ v: 'drain', name: 'Empty the accounts' });
  if (t.def.tank && w.owner(t) === a) out.push({ v: 'air', name: b.life.internals ? 'Stop using air' : 'Breathe from it' });
  if (t.slot === 'jumpsuit' && t.holder === a.id && !sensorLocked(t)) out.push({ v: 'sensor', name: `Sensors: ${SENSOR[sensorOf(w, t)]}` });
  if (t.def.hood && t.slot === 'outer' && t.holder === a.id) out.push({ v: 'hood', name: b.slots.head ? 'Lower helmet' : 'Raise helmet' });
  if (t.body && held) { if (held.def.heal) out.push({ v: 'treat', name: `Use ${held.def.name}` }); if (held.def.scanner === 'health') out.push({ v: 'treat', name: 'Scan' }); if (held.def.defib) out.push({ v: 'treat', name: 'Defibrillate' }); }
  if (foldable(w, t)) out.push({ v: 'foldup', name: 'Fold it up' });
  if (t.def.seat) out.push({ v: 'sit', name: b.seat === t.id ? 'Get up' : t.def.seat.lying ? 'Lie down' : 'Sit' });
  if (isTable(t.def) && held) out.push({ v: 'place', name: 'Put down here' });
  if (t.body && !t.body.chassis && t !== a && held?.def.food && volume(held.soln)) out.push({ v: 'feed', name: held.def.food.drink ? 'Give a drink' : 'Feed' });
  if (t.body && t !== a && !t.body.chassis && !isDown(w, t)) out.push({ v: 'shove', name: 'Shove' });
  { const g = nextGrip(w, a, t); if (g) out.push({ v: 'grip', name: g }); }
  if (t.body && t !== a) { if (held) out.push({ v: 'offer', name: `Offer ${held.def.name}` }); out.push({ v: 'pat', name: isDown(w, t) ? 'Help up' : 'Pat' }); }
  if (forceable(w, t)) out.push({ v: 'force', name: 'Force open' });
  if (t.door && held) { const f = t.def.door!.firelock; if (has(held, 'Prying') && (f || t.powered === false)) out.push({ v: 'work', name: 'Pry' }); if (has(held, 'Welding') && t.door.state === DOOR.closed) out.push({ v: 'work', name: t.welded ? 'Cut weld' : 'Weld shut' }); }
  if (inflated(t)) out.push({ v: 'deflate', name: 'Let the air out' }); out.push(...hijackVerbs(w, t)); if (canPull(t) && t !== a) out.push({ v: 'pull', name: b.pulling === t.id ? 'Let go' : 'Pull' });
  return out;
}
export const canPull = (t: Ent) => !t.holder && !t.port && !t.nuke?.fixed && !t.body?.eye && (!!t.body || !!t.def.item || !!t.locker || (!!t.def.seat && (/Chair|Stool/.test(t.p) || isBed(t))) || draggable(t) || isSuit(t) || (isFrame(t) && !t.def.item) || /Canister|Tank|Crate|NuclearBomb|Scrubber|SpaceHeater|Generator.*Pacman|XenoborgExtractor|PottedPlant/.test(t.p));

function doVerb(w: World, a: Ent, t: Ent, v: string): boolean {
  if (v === 'ai:follow') return moveEye(w, a, { who: t.body!.name }); if (v.startsWith('ai:')) return aiDo(w, a, t, v);
  const b = a.body!, held = activeItem(w, a);
  if (!t.holder && v !== 'examine') face(a, t); if (/^suit/.test(v)) return suitVerb(w, a, t, v);
  switch (v) {
    case 'sensor': if (t.slot !== 'jumpsuit' || t.holder !== a.id || sensorLocked(t)) return false; t.sensor = (sensorOf(w, t) + 1) % SENSOR.length; w.tell(a.id, `Suit sensors: ${SENSOR[t.sensor].toLowerCase()}.`); return true;
    case 'examine': return true; // answered by the room, which knows who asked
    case 'point': return point(w, a, t.x, t.y);
    case 'take': return moveItem(w, a, t, { k: 'hand', i: freeHand(a) ?? b.active });
    case 'wear': return equip(w, a, t);
    case 'toggle': t.on = !t.on; b.lookVer++; b.invVer++; w.sound('click', a.x, a.y, 0.4, 5); return true;
    case 'eat': if (t.holder !== a.id || b.hands[b.active] !== t.id) { if (!moveItem(w, a, t, { k: 'hand', i: freeHand(a) ?? b.active })) return false; b.active = b.hands[0] === t.id ? 0 : 1; b.invVer++; } return eat(w, a, a, t);
    case 'feed': return !!held && eat(w, a, t, held);
    case 'tip': return tip(w, a, t);
    case 'slice': return slice(w, a, t);
    case 'air': return toggleInternals(w, a);
    case 'dose': { const n = t.def.needle?.take; if (!n) return false; t.level = n[(n.indexOf(doseOf(t)) + 1) % n.length]; w.tell(a.id, `Each push now gives ${t.level} units.`); return true; }
    case 'climb': return /^CryoPod/.test(t.p) && intoPod(w, a, t);
    case 'treat': return !!held && !!treat(w, a, t, held);
    case 'hood': { const h = w.get(b.slots.head); if (!h) hood(w, a, t, 'outer'); else if (h.mode === 7) w.remove(h); else { w.tell(a.id, 'Take off what is on your head first.'); return false; } w.sound('equip', a.x, a.y, 0.4, 6); return true; }
    case 'foldup': return fold(w, a, t);
    case 'unsnag': return !!t.body && unsnag(w, a, t); case 'deflate': return inflated(t) && deflate(w, a, t);
    case 'search': b.ui = t.id; touchMark(w, a, t); return true;
    case 'cell': b.ui = t.id; return true; case 'drain': return drain(w, a, t); case 'invoke': return invoke(w, a, t); case 'scrub': return scrub(w, a, t);
    case 'cuff': return !!held?.def.cuff && cuff(w, a, t, held);
    case 'force': return force(w, a, t);
    case 'uncuff': return uncuff(w, a, t);
    case 'read': case 'openBag': case 'shop': b.ui = t.id; return true;
    case 'stash': return !!held && putIn(w, a, held, t);
    case 'ejectId': { const c = w.get(t.items![0]); const h = freeHand(a); if (!c || h == null) { w.tell(a.id, 'Your hands are full.'); return false; } w.put(c, a, HANDS[h]); w.sound('id_swipe', a.x, a.y, 0.5, 5); return true; }
    case 'split': { const h = freeHand(a); if (h == null) { w.tell(a.id, 'Your hands are full.'); return false; } const n = Math.floor(t.count! / 2); t.count! -= n; const e = w.create(t.p, a.x, a.y); e.count = n; w.put(e, a, HANDS[h]); w.touch(t); b.invVer++; return true; }
    case 'work': return !!held && !!workThing(w, a, held, t);
    case 'door': return tap(w, a, t);
    case 'locker': return tapLocker(w, a, t);
    case 'lock':
      if (!w.opens(a, t)) { w.sound('deny', t.x, t.y, 0.5); w.tell(a.id, 'Your ID does not work on it.', 'warn'); return false; }
      t.locker!.locked = !t.locker!.locked; w.sound(t.locker!.locked ? 'lock_on' : 'lock_off', t.x, t.y, 0.5); return true;
    case 'hijack': case 'unhijack': return hijack(w, a, t, v === 'hijack');
    case 'hide': w.moveTo(a, t.x, t.y + (t.def.locker!.tray ?? 0)); closeLocker(w, t); return true; case 'cremate': return cremate(w, a, t); case 'convert': return convert(w, a, t);
    case 'sit': return sit(w, a, t);
    case 'place': return !!held && dropItem(w, a, held, t.x + w.rng.range(-0.2, 0.2), t.y + w.rng.range(-0.2, 0.1));
    case 'offer': return !!held && offer(w, a, t, held);
    case 'pat': return t.body?.beast ? !!pet(w, a, t, undefined) : pat(w, a, t);
    case 'paw': return paw(w, a, t); case 'butcher': return butcher(w, a, t);
    case 'pull': return pull(w, a, t); case 'grip': return tighten(w, a, t); case 'shove': return shoveAt(w, a, t.id, Math.atan2(t.y - a.y, t.x - a.x));
    default: return false;
  }
}

function pull(w: World, a: Ent, t: Ent): boolean {
  const b = a.body!;
  if (b.pulling === t.id) { letGo(w, a); return true; }
  if (b.hands[0] && b.hands[1]) { w.tell(a.id, 'You need a free hand to pull things.'); return false; }
  if (b.pulling) letGo(w, a);
  if (t.pulledBy) { const o = w.get(t.pulledBy); if (o) letGo(w, o); }
  if (t.body?.seat) { w.tell(a.id, 'They are sitting down.'); return false; }
  b.pulling = t.id; t.pulledBy = a.id; if (!t.body && !t.def.item) t.still = false;
  w.refreshSolid(t);
  w.sound('grab', a.x, a.y, 0.4, 6);
  w.log(a.id, `started pulling ${t.body ? t.body.name : `the ${t.def.name}`}`);
  return true;
}

// ---- looking -------------------------------------------------------------------
export function describe(w: World, a: Ent, t: Ent): string {
  if (t.body?.chassis) {
    const b = t.body, n = wounds(t), ai = !!b.eye; return [`This is ${b.name}${t === a ? ', you' : ''}, ${ai ? 'the station AI. The core hums' : `a ${CHASSIS[b.chassis!].name.toLowerCase()} cyborg`}.`, b.life.state === IS_DEAD ? 'It is dark and still. A welder and some cable might bring it back.' : b.life.state !== ALIVE ? 'It is sparking and cannot move.' : flat(t) ? 'Its lights are dim: the battery is flat.' : '', n >= 10 ? `It is ${n >= 90 ? 'a wreck' : n >= 45 ? 'badly dented' : 'scratched'}.` : '', t !== a && b.laws && !ai ? 'Its lights flicker in an odd rhythm.' : ''].filter(Boolean).join(' ');
  }
  if (t.body?.beast) { const k = kindOf(t)!, n = wounds(t) / k.dead, l = t.body.life; return [`This is ${t.body.name === k.name ? called(t) : `${t.body.name}, a ${k.side === 'pet' ? k.key : k.name}`}${t === a ? ': you' : ''}.`, t.text ?? k.desc, l.state === IS_DEAD ? `It is dead.${k.drops.length ? ' A knife would get something off it.' : ''} ${rotText(l, true)}`.trim() : n > 0.6 ? 'It is badly hurt.' : n > 0.25 ? 'It is hurt.' : '', l.burning ? 'It is on fire!' : '', t.body.wits!.smart ? 'It is watching you with understanding.' : ''].filter(Boolean).join('\n'); }
  if (t.p === 'CyborgEndoskeleton') return `This is ${t.def.name}. ${nextPart(t)}`; if (isFrame(t)) return `${t.def.desc} ${nextStep(t)}`; if (isSuit(t)) return suitDesc(w, t);
  if (t.body) {
    const lines = [`This is ${w.nameOf(t)}${t === a ? ', you' : ''}.`];
    const id = w.wornId(t);
    if (id?.idJob) lines.push(`Their ID says ${id.idName}, ${JOB[id.idJob]?.name ?? id.idJob}.`); else lines.push('They are not wearing an ID.');
    if (w.nameOf(t) !== 'Unknown') lines.push(characterOf(w.nameOf(t)).look);
    const see = ['outer', 'jumpsuit', 'head', 'mask', 'eyes', 'gloves', 'shoes', 'back', 'belt', 'neck'].map((s) => w.get(t.body!.slots[s])?.def.name).filter(Boolean);
    if (see.length) lines.push(`Wearing: ${see.join(', ')}.`);
    const hold = t.body.hands.map((h) => (isStump(w.get(h)) ? '' : w.get(h)?.def.name)).filter(Boolean); lines.push(...missing(t));
    if (hold.length) lines.push(`Holding: ${hold.join(' and ')}.`);
    const l = t.body.life, bad = (k: string[], words: [string, string, string]) => { const n = k.reduce((q, x) => q + (l.dmg[x] ?? 0), 0); if (n >= 10) lines.push(`They have ${words[n >= 60 ? 2 : n >= 30 ? 1 : 0]}.`); };
    if (l.zombie) lines.push(l.state === IS_DEAD ? 'They are dead, and this time they mean it.' : 'Their skin has gone green and their eyes are red. They died, and it did not stop them.');
    else if (l.state === IS_DEAD) lines.push('They are dead.', rotText(l)); else if (l.state !== ALIVE) lines.push('They are unconscious and barely breathing.'); else if (isDown(w, t)) lines.push('They are on the floor.');
    bad(['Blunt'], ['some bruises', 'heavy bruising', 'broken bones']); bad(['Slash', 'Piercing'], ['a few cuts', 'deep wounds', 'terrible wounds']); bad(['Heat', 'Shock', 'Caustic'], ['light burns', 'bad burns', 'horrific burns']); bad(['Cold'], ['frostnip', 'frostbite', 'severe frostbite']);
    if (volume(l.chem) > 0.5 && l.chem.Epinephrine) lines.push('There is a fresh needle mark on their arm.'); if (l.burning) lines.push('They are on fire!'); if (l.bleed > 0.5) lines.push(l.bleed > 4 ? 'They are bleeding heavily.' : 'They are bleeding.'); if (l.blood < 420) lines.push('They look deathly pale.');
    if (l.sore && Object.keys(l.sore).some((k) => /leg|arm/.test(k))) lines.push(`Their ${['leg', 'arm'].filter((k) => l.sore![k]).join(' and ')} ${l.sore.leg && l.sore.arm ? 'are' : 'is'} at the wrong angle${['leg', 'arm'].some((k) => l.sore![k] === 1) ? '' : ', and bound'}.`); if (l.cut) lines.push(`They are cut open. ${nextCut(t)}`); if (l.genes?.includes('glow')) lines.push('They glow, faintly.');
    if (t.body.cuffs) lines.push('They are in handcuffs.'); { const s = snagOf(w, t); if (s) lines.push(isBola(s) ? 'There is a bola round their legs.' : `There is a ${s.def.name} sticking out of them.`); } if (t.body.bloody?.length) lines.push('There is blood on their clothes.');
    if (t.body.seat) lines.push('They are sitting down.');
    return lines.join('\n');
  }
  if (t.p === 'Decoy') { const p = PROTOS[t.as ?? '']; return p ? `${p.name[0].toUpperCase()}${p.name.slice(1)}.\n${p.desc}` : 'Something.'; } if (t.as) { const p = PROTOS[t.as], own = w.owner(t) === a; return [`${p.name[0].toUpperCase()}${p.name.slice(1)}.`, p.desc, own ? `Really: ${t.def.name}.` : ''].filter(Boolean).join('\n'); }
  const lines = [`${labelOf(t)[0].toUpperCase()}${labelOf(t).slice(1)}.`, t.def.desc];
  if (t.p === 'HydroponicsTray') lines.push(trayText(t)); if (t.gene) lines.push(t.p === 'DiseaseSwab' ? 'It has pollen on it.' : seedText(t.gene));
  if (t.soln && t.def.food) { const f = volume(t.soln) / t.def.soln!.max; lines.push(!t.def.food.keep ? (f < 0.95 ? 'Some of it has been eaten.' : '') : f < 0.01 ? 'It is empty.' : `It is ${f > 0.95 ? 'full' : f > 0.6 ? 'more than half full' : f > 0.35 ? 'about half full' : 'nearly empty'}.`); }
  if (t.soln && (isCup(t) || t.def.needle || t.def.pill) && volume(t.soln) && known(a, w)) lines.push(`Goggles: ${listOf(t.soln).map((q) => `${q[3]}u ${q[1]}`).join(', ')}.`);
  if (t.p === 'Puddle') lines.push(`It looks ${/^#[6-9a-f].0?[0-3]/.test(tintOf(t.soln!)) && t.soln!.Blood ? 'like blood' : 'wet'}.`);
  if (/^WeaponPistolCHIMP/.test(t.p)) lines.push(`Set to ${t.particle || 'Delta'} particles.`);
  if (t.broken) lines.push('It is broken.');
  if (t.powered === false && t.def.power) lines.push('It has no power.');
  if (t.loom?.open) lines.push('Its wiring panel is open.'); if (/Frame$|^AirlockAssembly$/.test(t.p)) lines.push(nextFor(w, t)); if (t.def.board) lines.push(`Goes in a ${t.def.board.screen ? 'computer' : 'machine'} frame.`);
  if (t.door) lines.push(t.door.state === DOOR.closed ? 'It is closed.' : ''); if (t.bolt === 'shut') lines.push('Its bolts are down.'); if (t.jam) lines.push('Its bolts are down, and holding it open.'); if (t.live) lines.push('The handle hums with current.'); if (drawn(w, t)) lines.push('Its display is a flat blue, and it does not answer the buttons at once.');
  if (t.welded) lines.push('It is welded shut.');
  if (t.hurt && t.def.hp) lines.push(t.hurt > t.def.hp.n * 0.6 ? 'It is nearly wrecked.' : t.hurt > t.def.hp.n * 0.25 ? 'It is badly damaged.' : 'It is scratched and dented.');
  if (t.def.melee) { const d = Object.entries(t.on && t.def.lit ? t.def.lit.damage : t.def.melee.damage).filter(([, v]) => v); if (d.length) lines.push(`Hits for ${d.map(([k, v]) => `${v} ${k.toLowerCase()}`).join(', ')}.`); }
  if (t.def.grip) lines.push(t.def.grip.must ? 'It takes both hands to use.' : 'It works best in both hands: keep the other one empty.');
  { const s = underLook(w, t) || fittingLook(w, t); if (s) lines.push(s); }
  if (t.def.item) lines.push(`Size: ${t.def.item.size.toLowerCase()}.`);
  if (t.idJob) lines.push(`Job: ${JOB[t.idJob]?.name ?? t.idJob}.`);
  if (t.locker) lines.push(t.locker.open ? 'It is open.' : t.locker.locked ? 'It is locked.' : 'It is closed.');
  if ((t.reader ?? t.def.reader)?.length) lines.push(`Opens for: ${(t.reader ?? t.def.reader)!.map((s) => s.map(spaced).join(' and ')).join(', or ')}.`);
  if (t.def.headset) lines.push(`Channels: ${t.def.headset.join(', ')}.`);
  if (t.def.contraband) lines.push(t.def.contraband.level === 'Syndicate' ? 'Nobody aboard should have one of these.' : `Not to be carried about${t.def.contraband.depts.length ? `, except by ${t.def.contraband.depts.join(' and ')}` : ''}.`);
  if (t.marks?.dna?.length) lines.push('There is blood on it.'); if (t.fuse) lines.push('It is counting down!');
  if (everyUse(t).length) lines.push(`Good for: ${everyUse(t).map((q) => q.toLowerCase()).join(', ')}.${everyUse(t).length > 1 && toolsOf(t).length === 1 ? ` Set to ${toolsOf(t)[0].toLowerCase()}; use it in your hand to change.` : ''}`);
  { const s = vialText(w, t) || geneText(t) || organText(t); if (s) lines.push(s); } if (t.mind && t.idName) lines.push(t.p === 'MMI' ? `Somebody is in there: ${t.idName}.` : `It was ${t.idName}'s.`);
  if (t.text) lines.push('Something is written on it.');
  return lines.filter(Boolean).join('\n');
}
const spaced = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();

// ---- talking -------------------------------------------------------------------
/** Control characters and runs of spaces go; everything else is escaped where it is shown. */
export function clean(s: unknown, max = MAX_SAY, lines = false): string {
  let t = String(s ?? '').normalize('NFC').replace(lines ? /[^\P{C}\n]/gu : /\p{C}/gu, lines ? '' : ' ');
  if (!lines) t = t.replace(/\s+/g, ' ');
  return [...t.trim()].slice(0, max).join('');
}
export const channelsFor = (w: World, a: Ent): string[] => (inCult(w, a) && !a.body!.beast ? [...tuned(w, a), 'Murmur'] : tuned(w, a));
function tuned(w: World, a: Ent): string[] { const l = heard(w, a); return (a.body!.implants?.RadioImplant || (w.pals.size && tapped(w, a))) && !l.includes('Syndicate') ? [...l, 'Syndicate'] : l; }
function heard(w: World, a: Ent): string[] { if (a.body!.beast) return []; if (a.body!.chassis) return flat(a) ? [] : maker(a) ? [maker(a) === 'xeno' ? 'Xenoborg' : 'Syndicate'] : a.body!.eye ? Object.keys(CHANNELS).filter((c) => !/^(Syndicate|Xenoborg|Freelance|Murmur)$/.test(c)) : ['Common', ...(CHASSIS[a.body!.chassis]?.radio ? [CHASSIS[a.body!.chassis].radio!] : []), 'Science', 'Binary']; const h = w.get(a.body!.slots.ears); return !h || (h.dead ?? 0) > w.tick ? [] : h.keys ? [...(h.def.headset ?? []), ...h.keys] : h.def.headset ?? []; }
/** A department's channel only works while a telecoms server is running it. */
export const channelUp = (w: World, ch: string) => ch === 'Syndicate' || ch === 'Binary' || ch === 'Xenoborg' || ch === 'Freelance' || ch === 'Murmur' || !w.jammed.has(ch) && [...w.servers].some((id) => { const e = w.get(id)!; return e.powered !== false && e.def.telecom!.includes(ch); });

/** Drink thickens the tongue: SS14's slurred accent, for anyone. */
function slur(w: World, a: Ent, t: string): string { const d = a.body!.life.drunk; return d < 20 ? t : [...t].map((c) => (w.rng.chance(Math.min(0.3, d / 700)) ? (({ s: 'sh', S: 'Sh', o: 'oo', a: 'ah', u: 'oo', c: 'k' }) as Record<string, string>)[c] ?? c + c.toLowerCase() : c)).join('').slice(0, MAX_SAY); }
function say(w: World, a: Ent, ch: string, raw: string): boolean {
  if (tucked(w, a)) return false; let text = slur(w, a, clean(raw)); if (a.body!.cluwne && ch !== 'emote') text = garble(w, text); if (ch !== 'emote' && hasGene(a, 'hulk')) text = `${text.toUpperCase().replace(/[.,!?]+$/, '')}!!`;
  if (!text) return false; if (a.body!.life.zombie && ch !== 'emote') { text = w.rng.pick(threats.groans); ch = 'local'; w.sound('groan', a.x, a.y, 0.7, 10); }
  { const k = kindOf(a); if (k && ch !== 'emote') { if (!k.speaks && !a.body!.wits!.smart) text = w.rng.pick(k.says ?? ['...']); ch = 'local'; noise(w, a, 0.6); } }
  if (ch === 'emote') return emote(w, a, text);
  if (ch !== 'local' && ch !== 'whisper') {
    if (!Object.hasOwn(CHANNELS, ch) || !channelsFor(w, a).includes(ch)) { w.tell(a.id, 'Your headset does not have that channel.', 'warn'); return false; }
    if (jammed(w, a)) { w.tell(a.id, 'Only a loud hiss.', 'warn'); return false; }
    if (!channelUp(w, ch)) { w.tell(a.id, 'Only static. Telecoms must be down.', 'warn'); return false; }
  }
  const radio = ch !== 'local' && ch !== 'whisper';
  const card = radio ? w.wornId(a) : undefined;
  w.happenings.push({ k: 'say', who: a.id, name: radio && !a.body!.chassis ? (card ? `${card.idName}` : 'Unknown') : w.nameOf(a), text, ch, x: a.x, y: a.y });
  w.log(a.id, `[${ch}] ${text}`); w.round?.count('talk', a.id);
  return true;
}
export function emote(w: World, a: Ent, text: string): boolean {
  w.happenings.push({ k: 'emote', who: a.id, name: w.nameOf(a), text: clean(text, 160), x: a.x, y: a.y });
  return true;
}
