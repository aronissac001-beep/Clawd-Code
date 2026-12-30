// What some people can do that nobody else can: spells, a suit full of tricks, a body that is not
// really a person's. Every gift goes through `use`, which checks that they have it, that it is
// ready and paid for, and that it can reach. Numbers are SS14's, in content/ours/visitors.json.
import { implantTick, planted, trigger } from './implants.ts';
import { isRite, rite } from './rites.ts';
import { scheme } from './rogue.ts';
import xeno from '../content/ours/xeno.json' with { type: 'json' };
import data from '../content/ours/visitors.json' with { type: 'json' };
import { regrow } from './limbs.ts';
import type { Hurt } from './content.ts';
import { clearLine } from './actions.ts';
import { explode, pulse } from './blast.ts';
import { cloud } from './chem.ts';
import { loose } from './crime.ts';
import { BLOOD, IS_DEAD, begin, die, heal, hurtBody, wounds } from './life.ts';
import { DT, TICK_RATE } from './move.ts';
import { knockDown, letGo, openDoor, openLocker, scatter } from './systems.ts';
import { DOOR, HANDS } from './world.ts';
import type { Eid, Ent, Look, World } from './world.ts';
import { gloves } from './ninja.ts';
import { flesh, fleshOn, formOf } from './flesh.ts';
import { morph, rodForm } from './morph.ts';
import { cluwne, largesse, mindSwap, thin, wandful } from './spells.ts';
import { undead } from './zombie.ts';

export interface Form { name: string; look: Look; /** What they had on. */ worn?: Record<string, string> }
export interface Gifts {
  kind: string; has: string[]; /** The tick each is ready again. */ ready: Record<string, number>; /** How often each was bought. */ level: Record<string, number>; on: Record<string, boolean>;
  /** What powers them, if anything does: a suit's battery, or chemicals. */ juice: number; most: number; gain: number;
  /** The thing that comes when called. */ own: Eid; forms: Form[]; /** When they get up again. */ stasis: number;
}
export type GiftDef = Def;
interface Def { /** Done down the wires, wherever the AI is looking. */ wired?: boolean; name: string; at: 'self' | 'spot' | 'body' | 'touch' | 'toggle' | 'form'; cool: number[]; juice?: number; robe?: boolean; say?: string; dead?: boolean; range?: number; last?: number | number[]; blast?: { type: string; total: number; slope: number; max: number; vacuum: boolean; layers: number; tiles: number }; heat?: number; speed?: number; units?: number; drain?: number; sec?: number; harm?: Hurt; stamina?: number; chem?: Record<string, number>; heal?: Hurt; times?: number[]; upkeep?: number[] }
export const GIFTS = data.gifts as unknown as Record<string, Def>;
const N = data.ninja, L = data.ling;

export function endow(w: World, e: Ent, kind: string, has: string[] = [], juice = 0, gain = 0): Gifts {
  const old = e.body!.gifts?.has.filter(planted) ?? []; has = [...has, ...old.filter((h) => !has.includes(h))]; const g: Gifts = { kind, has: [...has], ready: {}, level: Object.fromEntries(has.map((h) => [h, 1])), on: {}, juice, most: juice, gain, own: 0, forms: [], stasis: 0 }; e.body!.gifts = g; w.gifted.add(e.id); return g;
}
export function teach(e: Ent, id: string) { const g = e.body!.gifts!; if (!g.has.includes(id)) g.has.push(id); g.level[id] = (g.level[id] ?? 0) + 1; }
const by = <T>(l: T | T[] | undefined, n: number): T => (Array.isArray(l) ? l[Math.min(l.length, Math.max(1, n)) - 1] : l) as T;
/** What their own screen shows: the button, how it is aimed, when it is ready, whether it is running. */
export function giftsOf(w: World, e: Ent): object | null {
  const g = e.body!.gifts; if (!g?.has.length) return null; const dead = e.body!.life.state > 0;
  return { l: g.has.filter((id) => !dead || GIFTS[id].dead).map((id) => [id, GIFTS[id].name, GIFTS[id].at, Math.max(0, g.ready[id] ?? 0), g.on[id] ? 1 : 0]), ...(g.most && { j: Math.floor(g.juice), m: g.most }), ...(g.forms.length > 1 && { f: g.forms.map((f) => f.name) }), ...(g.stasis && { up: g.stasis }), ...(g.kind === 'wizard' && !robed(w, e) && { bare: 1 }) };
}
const robed = (w: World, e: Ent) => /^ClothingOuterWizard/.test(w.get(e.body!.slots.outer)?.p ?? '') && /^ClothingHeadHatWizard/.test(w.get(e.body!.slots.head)?.p ?? '');
const suited = (w: World, e: Ent) => w.get(e.body!.slots.outer)?.p === 'ClothingOuterSuitSpaceNinja';

/** Uses one. It says why if it cannot. */
export function use(w: World, a: Ent, id: string, x = NaN, y = NaN): boolean {
  const b = a.body!, g = b.gifts, d = GIFTS[id], no = (s: string) => { w.tell(a.id, s, 'warn'); return false; };
  const [key, more] = id.startsWith('become:') ? ['become', id.slice(7)] : [id, '']; const D = d ?? GIFTS[key];
  if (!g || !D || !Object.hasOwn(GIFTS, key) || !g.has.includes(key)) return false;
  if (b.life.state ? !D.dead : b.life.stunned || b.life.asleep > w.tick) return false;
  if (b.phase && b.phase > w.tick) return false;
  if ((g.ready[key] ?? 0) > w.tick) return no(`Not yet. ${Math.ceil((g.ready[key] - w.tick) / TICK_RATE)} seconds.`);
  if (g.kind === 'ninja' && !suited(w, a)) return no('That is the suit\'s doing, and you are not wearing it.');
  if (g.kind === 'ninja' && b.cuffs) return no('Your hands are cuffed.');
  if (planted(key)) { if (b.cuffs && key === 'scramble') return no('Not with your hands cuffed.'); if (!trigger(w, a, g, key, no)) return false; g.ready[key] = w.ticks(by(D.cool, 1)); return true; }
  if (isRite(key)) { if (!rite(w, a, key, D, x, y, no)) return false; g.ready[key] = w.ticks(by(D.cool, 1)); return true; }
  if (g.kind === 'rogue') { if (!scheme(w, a, g, key, D, x, y, no)) return false; g.ready[key] = w.ticks(by(D.cool, 1)); w.log(a.id, `used ${D.name.toLowerCase()}`); return true; }
  if (D.robe && !robed(w, a)) return no('It does not work without the robe and the hat.');
  if (D.say && b.life.mute > w.tick) return no('No sound comes out, and nothing happens.');
  if (D.juice && g.juice < D.juice) return no(g.kind === 'ninja' ? 'The suit\'s battery is too low.' : 'You have not got the chemicals for it.');
  const lvl = g.level[key] ?? 1; let ok: boolean;
  if (D.at === 'toggle') ok = toggle(w, a, g, key);
  else if (D.at === 'form') ok = become(w, a, g, more);
  else if (D.at === 'self') ok = self(w, a, g, key, D, lvl, no);
  else {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false; const far = D.range ?? (D.at === 'touch' ? 1.7 : 14);
    if (Math.hypot(x - a.x, y - a.y) > far + 0.6) return no('Too far away.');
    if (D.at === 'spot') ok = spot(w, a, g, key, D, x, y, no);
    else {
      const t = under(w, a, x, y, D.at === 'touch' && key === 'gloves'); if (!t) return no(key === 'gloves' ? 'There is nothing there for the gloves.' : 'There is nobody there.');
      if (Math.hypot(t.x - a.x, t.y - a.y) > far || !clearLine(w, a.x, a.y, t.x, t.y)) return no('You cannot reach.');
      ok = key === 'gloves' ? gloves(w, a, t, no) : person(w, a, g, key, D, t, no);
    }
  }
  if (!ok) return false; if (D.juice) g.juice -= D.juice; g.ready[key] = w.ticks(by(D.cool, lvl));
  if (D.say) w.happenings.push({ k: 'say', who: a.id, name: w.nameOf(a), text: D.say, ch: 'local', x: a.x, y: a.y }); if (D.at !== 'toggle' && key !== 'become' && key !== 'stasis' && !(g.kind === 'ling')) uncover(w, a);
  w.log(a.id, `used ${D.name.toLowerCase()}`); return true;
}
/** Whoever, or whatever, is under a fingertip. */
function under(w: World, a: Ent, x: number, y: number, things: boolean): Ent | undefined {
  let best: Ent | undefined, bd = 0.9; for (const t of w.near(x, y, 1)) { if (t === a || t.holder || (t.body ? !!t.body.inside || hides(w, a, t) : !things || !!t.def.item || !(t.door || t.locker || w.machines.has(t.id)))) continue; const d = Math.hypot(t.x - x, t.y - y) - (t.body ? 0.25 : 0); if (d < bd) { bd = d; best = t; } } return best;
}

// ---- on the spot -----------------------------------------------------------------------------
function self(w: World, a: Ent, g: Gifts, id: string, d: Def, lvl: number, no: (s: string) => boolean): boolean {
  const b = a.body!, l = b.life; if (/^(mimic|horror|lastresort)$/.test(id)) return flesh(w, a, g, id, no);
  switch (id) {
    case 'spiderform': return !!morph(w, a, 'wizardSpider', { crit: true }) || no('Not here.');
    case 'guns': case 'magics': return largesse(w, id === 'guns' ? 'guns' : 'magic');
    case 'ghosts': return thin(w);
    case 'wall': { const [fx, fy] = ([[0, 1], [0, -1], [1, 0], [-1, 0]] as const)[a.dir & 3], cx = Math.floor(a.x) + fx, cy = Math.floor(a.y) + fy; let n = 0; for (const s of [-1, 0, 1]) { const tx = cx + (fy ? s : 0), ty = cy + (fx ? s : 0); if (!w.inside(tx, ty) || w.blocked(tx, ty) || w.doorAt(tx, ty)) continue; const e = w.create('WallForce', tx + 0.5, ty + 0.5); e.still = true; w.refreshSolid(e); w.fleeting.set(e.id, w.ticks(d.last as number)); n++; } if (!n) return no('There is no room for it.'); w.sound('forcewall', a.x, a.y, 0.8, 12); return true; }
    case 'repulse': { for (const t of [...w.near(a.x, a.y, d.range!)]) { const dx = t.x - a.x, dy = t.y - a.y, r = Math.hypot(dx, dy) || 1; if (t === a || t.holder || r > d.range! || t.body?.eye || !(t.body || t.def.item)) continue; shove(w, t, dx / r, dy / r, d.speed!, a); } w.happenings.push({ k: 'boom', x: a.x, y: a.y, r: -d.range! }); w.sound('forcewall', a.x, a.y, 1, 16); return true; }
    case 'smoke': cloud(w, a.x, a.y, 'Smoke', {}, d.units!, d.last as number); return true;
    case 'knock': { let n = 0; for (const t of [...w.near(a.x, a.y, d.range!)]) { if (Math.hypot(t.x - a.x, t.y - a.y) > d.range!) continue; if (t.door && !t.welded && !(w.round && moored(w, t))) { t.bolt = undefined; if (t.door.state === DOOR.closed) { openDoor(w, t); n++; } w.touch(t); } else if (t.locker && !t.locker.open && !t.welded) { t.locker.locked = false; openLocker(w, t); n++; } } w.sound('knock', a.x, a.y, 1, 14); void n; return true; }
    case 'charge': { const it = w.get(b.hands[b.active]); if (!it) return no('Hold what you want filled.'); const fill = (e: Ent): boolean => { let any = false; if (e.def.battery) { e.charge = e.def.battery.max; any = true; } if (e.def.ammo?.cap) { e.rounds = e.def.ammo.cap; any = true; } { const n = wandful(e); if (n) { e.rounds = n; any = true; } } for (const i of e.items ?? []) { const q = w.get(i); if (q && fill(q)) any = true; } return any; }; if (!fill(it)) return no('There is nothing in that to fill.'); b.invVer++; w.sound('knock', a.x, a.y, 0.6, 8); return true; }
    case 'jaunt': { if (b.pulling) letGo(w, a); b.phase = w.ticks(by(d.last as number[], lvl)); b.lookVer++; w.sound('ethereal', a.x, a.y, 0.8, 12); return true; }
    case 'recall': { const held = w.get(b.hands[b.active]), it = w.get(g.own); if (!it) { if (!held) return no('Hold what you want to mark.'); g.own = held.id; w.tell(a.id, `The ${held.def.name} will come when you call.`); return true; } if (held === it) return no('You are holding it.'); return fetchTo(w, a, it) || no('Empty a hand first.'); }
    case 'blade': { const it = w.get(g.own); if (!it) return no('It does not answer. It is gone.'); const o = w.where(it), cost = Math.hypot(o.x - a.x, o.y - a.y) * N.recall; if (it.holder === a.id && HANDS.includes(it.slot as 'hand0')) return no('You are holding it.'); if (cost > g.juice) return no('Too far for what is left in the battery.'); if (!fetchTo(w, a, it)) return no('Empty a hand first.'); g.juice -= cost; return true; }
    case 'pulse': pulse(w, a.x, a.y, d.range!, d.drain!, d.sec!, a.id); return true;
    case 'acid': { if (b.cuffs) { b.cuffs = 'Zipties'; loose(w, a); return true; } const box = w.get(b.inside); if (box?.locker) { box.locker.locked = false; box.welded = false; openLocker(w, box); w.sound('sear', a.x, a.y, 0.8, 8); return true; } return no('Nothing is holding you.'); }
    case 'mend': { const n = by(d.times, lvl); heal(w, a, Object.fromEntries(Object.entries(d.heal!).map(([k, v]) => [k, v * n]))); l.bleed = Math.max(0, l.bleed - 2 * n); l.blood = Math.min(BLOOD, l.blood + 10 * n); w.tell(a.id, 'Skin closes over.'); return true; }
    case 'stasis': { if (b.ash) return no('There is nothing left to regenerate.'); if (g.stasis) return no('It is already happening.'); if (!l.state) return no('Nothing is wrong with you that would need it.'); if (l.state !== IS_DEAD) die(w, a); g.stasis = w.ticks(Math.min(L.stasis[2], L.stasis[0] + wounds(a) * L.stasis[1])); w.tell(a.id, 'You let the body go still, and start again from the inside.'); return true; }
  } return false;
}
/** The shuttle's own doors, which open onto nothing. */
const moored = (w: World, d: Ent) => [w.map.dock, w.map.supply, w.map.raid].some((m) => !!m && [m.gate, m.ship, m.ship + m.off].includes(w.at(Math.floor(d.x), Math.floor(d.y)))) || /External/.test(d.p);
function fetchTo(w: World, a: Ent, it: Ent): boolean { const b = a.body!, hand = !b.hands[b.active] ? b.active : !b.hands[1 - b.active] ? 1 - b.active : -1; if (hand < 0) return false; if (it.fly) { delete it.fly; w.moving.delete(it.id); } const o = w.where(it); w.sound('blink', o.x, o.y, 0.5, 8); w.put(it, a, HANDS[hand]); w.sound('blink', a.x, a.y, 0.6, 8); return true; }
/** Sent flying: people land on their backs. */
export function shove(w: World, t: Ent, dx: number, dy: number, speed: number, by?: Ent) {
  if (t.body) { if (t.body.inside || t.body.phase) return; knockDown(w, t, 2); t.body.slideX = dx * speed; t.body.slideY = dy * speed; t.body.slideUntil = w.ticks(0.5); if (by) t.body.life.byId = by.id; }
  else { t.fly = { vx: dx * speed, vy: dy * speed, left: 10 }; w.moving.add(t.id); }
}

// ---- over there --------------------------------------------------------------------------------
const stands = (w: World, x: number, y: number) => w.inside(Math.floor(x), Math.floor(y)) && !!w.floorAt(Math.floor(x), Math.floor(y)) && !w.blocked(Math.floor(x), Math.floor(y));
export function whisk(w: World, e: Ent, x: number, y: number) { const b = e.body!; if (b.pulling) letGo(w, e); if (b.seat) b.seat = 0; b.doing = null; b.trail = []; w.moveTo(e, x, y); }
function spot(w: World, a: Ent, g: Gifts, id: string, d: Def, x: number, y: number, no: (s: string) => boolean): boolean {
  const r = Math.hypot(x - a.x, y - a.y) || 1, dx = (x - a.x) / r, dy = (y - a.y) / r;
  if (id === 'fireball') { w.flames.push({ x: a.x + dx * 0.5, y: a.y + dy * 0.5, vx: dx * d.speed!, vy: dy * d.speed!, at: w.tick, left: w.ticks(2.5), by: a.id, ball: true }); w.happenings.push({ k: 'shot', x: a.x + dx * 0.5, y: a.y + dy * 0.5, a: Math.atan2(dy, dx), d: d.speed!, kind: 5 }); w.sound('fireball', a.x, a.y, 1, 16); return true; }
  if (id === 'star') { const k = Math.atan2(dy, dx), h = { x: a.x + dx * 0.4, y: a.y + dy * 0.4 }; w.shots.push({ ...h, vx: dx * 15, vy: dy * 15, left: 20, by: a.id, lag: a.body!.lag, at: 0, damage: d.harm!, stamina: d.stamina! }); w.happenings.push({ k: 'shot', ...h, a: k, d: 15, kind: 6 }); w.sound('throw', a.x, a.y, 0.6, 8); return true; }
  if (id === 'rodform') return rodForm(w, a, dx, dy) || no('Not here.');
  if (id === 'dash') { const it = w.get(g.own); if (!it || it.holder !== a.id || !HANDS.includes(it.slot as 'hand0')) return no('You need the blade in your hand.'); }
  if (!stands(w, x, y)) return no('You cannot stand there.'); if (!clearLine(w, a.x, a.y, x, y)) return no('You cannot see that spot.');
  w.sound('blink', a.x, a.y, 0.8, 12); whisk(w, a, Math.floor(x) + 0.5, Math.floor(y) + 0.5); w.sound('blink', a.x, a.y, 0.8, 12); return true;
}
/** A ball of fire on its way: false once it has burst. */
export function rolling(w: World, f: World['flames'][number]): boolean {
  const d = GIFTS.fireball, n = 4; for (let i = 0; i < n; i++) {
    const x = f.x + (f.vx * DT) / n, y = f.y + (f.vy * DT) / n, tx = Math.floor(x), ty = Math.floor(y), door = w.inside(tx, ty) ? w.doorAt(tx, ty) : undefined; let hit: Ent | undefined;
    for (const t of w.near(x, y, 0.6)) if (t.body && t.id !== f.by && !t.body.inside && !t.body.phase && t.body.life.state !== IS_DEAD && Math.hypot(t.x - x, t.y - y) < 0.45) hit = t;
    if (hit || !w.inside(tx, ty) || w.wallAt(tx, ty) || (door && door.door!.state !== DOOR.open) || w.tick >= f.left) { if (hit) { hurtBody(w, hit, { Heat: d.heat! }, { by: w.get(f.by) }); hit.body!.life.fire = Math.min(6, hit.body!.life.fire + 2); hit.body!.life.burning = true; } explode(w, f.x, f.y, d.blast!, w.get(f.by)); return false; }
    f.x = x; f.y = y;
  } return true;
}

// ---- to somebody ---------------------------------------------------------------------------------
function person(w: World, a: Ent, g: Gifts, id: string, d: Def, t: Ent, no: (s: string) => boolean): boolean {
  const b = t.body!, l = b.life;
  if (id === 'smite') { w.sound('smite', t.x, t.y, 1, 16); w.happenings.push({ k: 'emote', who: t.id, name: w.nameOf(t), text: 'comes apart.', x: t.x, y: t.y }); hurtBody(w, t, { Blunt: 400 }, { by: a, armour: false }); for (const i of [...b.hands, ...Object.values(b.slots)]) { const it = w.get(i); if (it && !it.fixed && it.slot !== 'jumpsuit') { w.toFloor(it, ...scatter(w, t.x, t.y, 0.8)); } } return true; }
  if (id === 'slip') { const r = Math.hypot(t.x - a.x, t.y - a.y) || 1; shove(w, t, (t.x - a.x) / r, (t.y - a.y) / r, 8, a); knockDown(w, t, 4); w.sound('slip', t.x, t.y, 0.9); return true; }
  if (id === 'swap') { if (b.inside || b.eye) return no('Not them.'); const [x, y, tx, ty] = [a.x, a.y, t.x, t.y]; whisk(w, a, tx, ty); whisk(w, t, x, y); w.sound('blink', x, y, 0.9, 12); w.sound('blink', tx, ty, 0.9, 12); return true; }
  if (id === 'devour') return devour(w, a, g, t, no); if (id === 'mindswap') return mindSwap(w, a, t, no); if (id === 'cluwne') return cluwne(w, t, a) || no('Not them.'); if (id === 'bladesting' || id === 'tomb') return fleshOn(w, a, id, d, t, no);
  if (b.chassis || b.beast) return no('There is no blood in that.'); if (l.state === IS_DEAD && id !== 'sting') return no('It would do nothing to the dead.');
  if (id === 'sting') { if (b.gifts?.kind === 'ling' || undead(t)) return no('There is nothing in there you could use.'); if (g.forms.some((f) => f.name === b.name)) return no('You have them already.'); learn(w, a, g, t); return true; }
  w.tell(t.id, 'Something pricks you.', 'warn');
  if (id === 'blind') l.dazed = Math.max(l.dazed, w.ticks(d.sec!)); else if (id === 'hush') l.mute = Math.max(l.mute, w.ticks(d.sec!)); if (d.chem) for (const [k, n] of Object.entries(d.chem)) l.chem[k] = (l.chem[k] ?? 0) + n; l.byId = a.id; return true;
}
function learn(w: World, a: Ent, g: Gifts, t: Ent) { const r = w.round?.roles.get(a.id); if (!g.forms.some((f) => f.name === t.body!.name)) { g.forms.push(formOf(w, t)); if (r) r.tally.dna = (r.tally.dna ?? 0) + 1; } w.tell(a.id, `You could be ${t.body!.name} now.`); }
function devour(w: World, a: Ent, g: Gifts, t: Ent, no: (s: string) => boolean): boolean {
  const b = t.body!, r = w.round?.roles.get(a.id); if (b.chassis || b.beast || undead(t) || b.bones) return no('That is not food.'); if (b.life.state !== IS_DEAD) return no('They are still using it.'); if (b.eaten) return no('Somebody has been here before you.');
  const suit = w.get(b.slots.outer)?.def.armor; if (suit && ['Blunt', 'Slash', 'Piercing'].some((k) => (suit[k] ?? 1) < L.tough)) return no('Their armour is in the way.');
  w.sound('devour', a.x, a.y, 0.7, 9); w.happenings.push({ k: 'emote', who: a.id, name: w.nameOf(a), text: `opens their mouth much too wide over ${w.nameOf(t)}.`, x: a.x, y: a.y });
  return begin(w, a, 'Unfolding', L.devour[0], () => { hurtBody(w, t, L.bite, { by: a, armour: false }); w.sound('devour', a.x, a.y, 0.9, 10);
    begin(w, a, 'Eating', L.devour[1], () => { if (b.eaten || Math.hypot(t.x - a.x, t.y - a.y) > 2) return; b.eaten = true; hurtBody(w, t, L.eat, { by: a, armour: false }); learn(w, a, g, t); if (r) { r.tc += L.worth; r.tally.eat = (r.tally.eat ?? 0) + 1; } heal(w, a, { Blunt: -30, Slash: -30, Piercing: -30, Heat: -30 }); a.body!.life.food = Math.min(200, a.body!.life.food + 50); w.log(a.id, `devoured ${b.name}`); w.round?.moment(`${b.name} was eaten.`, true); }, t.id); }, t.id);
}
function become(w: World, a: Ent, g: Gifts, name: string): boolean {
  const f = g.forms.find((q) => q.name === name), b = a.body!; if (!f) return false;
  w.happenings.push({ k: 'emote', who: a.id, name: w.nameOf(a), text: 'folds in on themselves with a wet sound.', x: a.x, y: a.y }); w.sound('becoming', a.x, a.y, 0.6, 8);
  return begin(w, a, 'Changing', L.become, () => { b.guise = f === g.forms[0] ? undefined : f; b.lookVer++; w.log(a.id, `took the shape of ${f.name}`); });
}

// ---- things left running ------------------------------------------------------------------------------
function toggle(w: World, a: Ent, g: Gifts, id: string): boolean {
  const b = a.body!, on = !g.on[id]; if (/^(flesh|fakeshield|night|sense)$/.test(id)) return flesh(w, a, g, id, () => false);
  if (id === 'armblade') { if (!on) return sheathe(w, a, g); if (b.cuffs) { b.cuffs = 'Zipties'; loose(w, a); } const h = w.get(b.hands[b.active]); if (h) w.toFloor(h, ...scatter(w, a.x, a.y)); const it = w.create('Armblade', a.x, a.y); w.put(it, a, HANDS[b.active]); it.fixed = a.id; g.own = it.id; g.on.armblade = true; w.sound('armblade', a.x, a.y, 0.6, 8); w.happenings.push({ k: 'emote', who: a.id, name: w.nameOf(a), text: 'has a blade where an arm was.', x: a.x, y: a.y }); return true; }
  if (on && g.juice < 5) { w.tell(a.id, 'There is not enough left for that.', 'warn'); return false; } g.on[id] = on; b.cloak = on; b.lookVer++; w.sound('blink', a.x, a.y, 0.25, 4); return true;
}
function sheathe(w: World, a: Ent, g: Gifts): boolean { const it = w.get(g.own); if (it?.p === 'Armblade') w.remove(it); g.own = 0; g.on.armblade = false; a.body!.lookVer++; a.body!.invVer++; return true; }
/** Struck, or striking: nobody stays unseen through that. */
export function uncover(w: World, e: Ent) { const b = e.body; if (!b?.cloak) return; const g = b.gifts; b.cloak = false; b.lookVer++; if (g) for (const id of ['cloak', 'camo']) if (g.on[id]) { g.on[id] = false; g.ready[id] = w.ticks(by(GIFTS[id].cool, 1)); } }
/** Whether somebody standing over there cannot be made out from here. */
export function hides(w: World, a: { x: number; y: number }, t: Ent): boolean { const b = t.body!; return !!(b.phase && b.phase > w.tick) || (!!b.cloak && Math.hypot(t.x - a.x, t.y - a.y) > 2.2); }

export function giftTick(w: World) {
  if (w.wired.size && w.tick % TICK_RATE === 5) implantTick(w);
  for (const [id, at] of w.fleeting) if (w.tick >= at) { w.fleeting.delete(id); const e = w.get(id); if (e) { w.remove(e); w.refreshSolid(e); } }
  for (const id of w.gifted) {
    const e = w.get(id), g = e?.body?.gifts; if (!e || !g) { w.gifted.delete(id); continue; } const b = e.body!, l = b.life;
    if (b.phase && w.tick >= b.phase) { b.phase = 0; b.lookVer++; land(w, e); w.sound('ethereal', e.x, e.y, 0.8, 12); }
    if (g.stasis && w.tick >= g.stasis) rise(w, e, g);
    if (w.tick % TICK_RATE !== 9) continue; if (l.state === IS_DEAD) { if (g.on.armblade) sheathe(w, e, g); if (b.cloak) uncover(w, e); continue; }
    const drain = g.on.cloak ? (g.kind === 'xeno' ? xeno.cloak.drain + g.gain : N.drain) : g.on.camo ? by(GIFTS.camo.upkeep, g.level.camo ?? 1) + g.gain : 0; g.juice = Math.max(0, Math.min(g.most, g.juice + (g.kind === 'ninja' ? 0 : g.gain) - drain)); if (drain && !g.juice) { uncover(w, e); w.tell(id, 'You flicker back into view.', 'warn'); }
  }
}
/** Back in the world, and out of any wall. */
export function land(w: World, e: Ent) { if (!w.blocked(Math.floor(e.x), Math.floor(e.y))) return; for (let r = 1; r < 12; r++) { let best: [number, number] | null = null, bd = 99; for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const tx = Math.floor(e.x) + x, ty = Math.floor(e.y) + y; if (!w.inside(tx, ty) || w.blocked(tx, ty) || !w.floorAt(tx, ty)) continue; const d = Math.hypot(tx + 0.5 - e.x, ty + 0.5 - e.y); if (d < bd) { bd = d; best = [tx + 0.5, ty + 0.5]; } } if (best) { w.moveTo(e, ...best); return; } } }
function rise(w: World, e: Ent, g: Gifts) {
  const b = e.body!, l = b.life; g.stasis = 0; if (l.state !== IS_DEAD || l.zombie || b.ash) return;
  regrow(w, e); l.dmg = {}; l.state = 0; l.blood = BLOOD; l.bleed = 0; l.breath = 5; l.choking = false; l.burning = false; l.fire = 0; l.stam = 0; l.stunned = false; l.asleep = 0; l.chem = {}; l.alerts = []; l.temp = 310.15; b.downUntil = w.ticks(1); b.lookVer++; b.invVer++;
  w.happenings.push({ k: 'emote', who: e.id, name: w.nameOf(e), text: 'draws a long breath and gets up.', x: e.x, y: e.y }); w.sound('recover', e.x, e.y, 0.8, 10); w.log(e.id, 'came back from the dead'); w.round?.moment(`${b.name} got up as if nothing had happened.`, true);
}

// ---- hammers ------------------------------------------------------------------------------------------
/** Two of them, and neither only hits. */
export function hammered(w: World, a: Ent, t: Ent, it: Ent) {
  if (it.busyUntil && it.busyUntil > w.tick) return; it.busyUntil = w.ticks(10); const r = Math.hypot(t.x - a.x, t.y - a.y) || 1;
  if (it.p === 'Mjollnir') { shove(w, t, (t.x - a.x) / r, (t.y - a.y) / r, 14, a); knockDown(w, t, 3); w.sound('smite', t.x, t.y, 0.8, 14); }
  else if (it.p === 'SingularityHammer') { for (const q of [...w.near(t.x, t.y, 5)]) { const d = Math.hypot(q.x - t.x, q.y - t.y); if (q === a || q === t || q.holder || d > 5 || d < 0.4 || !(q.body ? !q.body.eye && !q.body.inside : q.def.item)) continue; shove(w, q, (t.x - q.x) / d, (t.y - q.y) / d, d * 2, a); } w.sound('forcewall', t.x, t.y, 0.8, 14); }
}
export const wares = (kind: string) => data.wares.filter((q) => q.for === kind) as unknown as { id: string; name: string; desc: string; cost: number; cat: string; stock?: number; items?: string[]; gift?: string; path?: string }[];
