// Exosuits: built limb by limb on a harness, run off a power cell, and worn rather than parked in. Whoever is inside
// stays where they are in the world; the suit takes the blows first and lets the rest through to them. What each one
// is made of and what it can do is SS14's, from content/generated/mechs.json.
import data from '../content/generated/mechs.json' with { type: 'json' };
import { has, take } from './build.ts';
import { throughArmour } from './combat.ts';
import type { Desk } from './consoles.ts';
import { PROTOS, type Hurt } from './content.ts';
import { begin } from './life.ts';
import { RUN, TICK_RATE } from './move.ts';
import { isDown, letGo, scatter } from './systems.ts';
import { HANDS } from './world.ts';
import type { Ent, World } from './world.ts';

interface Stage { tool?: string; mat?: string; n?: number; tag?: string; cell?: number; time: number; look?: number }
export interface Suit { frame: string; parts: string[]; steps: Stage[]; walk: number; run: number; through: number; kit: number; small: boolean; hands: boolean; rider: string; tight: boolean; draw: number; fix: number; fuel: number; breaks: number; gone: number; melee: Hurt; rate: number }
export const SUITS = data.mechs as unknown as Record<string, Suit>, CLAMPS = data.clamps as Record<string, { max: number; sec: number; cost: number }>;
const FRAMES = new Map(Object.entries(SUITS).map(([id, s]) => [s.frame, id])), KIT = /^MechEquipment/, DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0]];
export const isSuit = (e: Ent | undefined) => !!e && !!SUITS[e.p];
export const isFrame = (e: Ent | undefined) => !!e && FRAMES.has(e.p);
/** The exosuit somebody is in, if any. */
export const suitOf = (w: World, e: Ent): Ent | undefined => (e.body?.slots._mech ? w.get(e.body.slots._mech) : undefined);
const inside = (w: World, m: Ent, f: (q: Ent) => boolean) => (m.items ?? []).map((i) => w.get(i)!).find((q) => q && f(q));
const isCell = (q: Ent) => !!q.def.comps?.includes('PowerCell');
export const cellOf = (w: World, m: Ent) => inside(w, m, isCell), clampOf = (w: World, m: Ent) => inside(w, m, (q) => !!CLAMPS[q.p]);
const juice = (w: World, m: Ent) => cellOf(w, m)?.charge ?? 0;
const full = (q: Ent) => q.def.battery?.max ?? 1;
const tell = (w: World, a: Ent, s: string, ok = false) => { w.tell(a.id, s, ok ? undefined : 'warn'); return ok; };
/** How fast it goes against somebody on foot. Nothing, with a dead cell. */
export const suitPace = (w: World, m: Ent) => (m.broken || juice(w, m) <= 0 ? 0 : SUITS[m.p].run / RUN);
/** Shut tight: nobody inside minds what the air is like. */
export const sealed = (w: World, e: Ent) => { const m = suitOf(w, e); return !!m && SUITS[m.p].tight; };
export function stride(w: World, m: Ent, e: Ent, dist: number) {
  const c = cellOf(w, m); if (!c || dist <= 0) return; const was = c.charge ?? 0, low = full(c) * 0.15; c.charge = Math.max(0, was - SUITS[m.p].draw / TICK_RATE); if (was > low && c.charge <= low) tell(w, e, 'The suit is running low. It wants a fresh cell.'); if (was > 0 && !c.charge) tell(w, e, 'The suit is dead. Climb out and change the cell.');
  if ((e.body!.stepped += dist) >= 1.5) { e.body!.stepped = 0; w.sound(m.p === 'MechHonker' ? 'clownstep' : 'stomp', e.x, e.y, m.p === 'MechVim' ? 0.2 : 0.5, 9); }
}

// ---- taking it apart, one way or another ----------------------------------------------------------
/** A blow. Returns what gets through to whoever is inside. */
export function onSuit(w: World, m: Ent, d: Hurt, by?: Ent): Hurt {
  const out: Hurt = {}, f = SUITS[m.p].through; for (const k in d) if (k !== 'Structural') out[k] = /^(Blunt|Slash|Piercing|Heat|Cold|Shock)$/.test(k) ? d[k] * f : d[k]; dent(w, m, d, by); return out;
}
export function dent(w: World, m: Ent, d: Hurt, by?: Ent): number {
  const s = SUITS[m.p], n = Object.values(throughArmour(d, m.def.hp?.mod)).reduce((a, b) => a + Math.max(0, b), 0); if (n <= 0) return 0; const at = w.owner(m); m.hurt = (m.hurt ?? 0) + n; w.sound('metal_hit', at.x, at.y, 0.8, 11); w.touch(m);
  if (m.hurt >= s.breaks && !m.broken) wreckSuit(w, m, by); else if (m.hurt >= s.gone) { spillOut(w, m); w.log(by?.id ?? 0, `destroyed the ${m.def.name}`); w.sound('metal_break', m.x, m.y, 1, 14); w.remove(m); }
  return n;
}
function wreckSuit(w: World, m: Ent, by?: Ent) { m.broken = true; m.on = false; const o = w.owner(m); w.log(by?.id ?? 0, `wrecked the ${m.def.name}`); if (by?.body) w.round?.count('broken', by.id); spillOut(w, m); w.sound('mech_broken', o.x, o.y, 1, 14); w.touch(m); }
/** Everybody and everything out of it, on to the floor. */
export function spillOut(w: World, m: Ent) { const o = w.get(m.holder); if (o?.body) leave(w, o, m); for (const id of [...(m.items ?? [])]) { const q = w.get(id); if (!q) continue; for (const j of [...(q.items ?? [])]) { const c = w.get(j); if (c) w.toFloor(c, ...scatter(w, m.x, m.y)); } w.toFloor(q, ...scatter(w, m.x, m.y)); } }

// ---- in and out -----------------------------------------------------------------------------------
const fitsIn = (m: Ent, a: Ent) => { const r = SUITS[m.p].rider, b = a.body!; return r === 'Human' ? !b.beast && !b.chassis && !b.life.zombie : r === 'Hamster' ? b.beast === 'hamster' : !!b.beast && /^(hamster|corgi|cat|fox|parrot|lizard|duck|chicken|monkey|mouse|mothroach|penguin|crab|pig)$/.test(b.beast); };
function climb(w: World, a: Ent, m: Ent, who = a): boolean {
  const s = SUITS[m.p], b = who.body!; if (m.holder) return tell(w, a, 'There is somebody in it.'); if (m.broken) return tell(w, a, 'It is wrecked. It has to be mended first.');
  if (!fitsIn(m, who)) return tell(w, a, s.rider === 'Human' ? 'That will not fit you.' : s.rider === 'Hamster' ? 'The cockpit is the size of a hamster.' : 'It is made for something much smaller.'); if (b.cuffs || b.seat || b.inside || suitOf(w, who)) return false;
  if (s.hands && (b.hands[0] || b.hands[1])) return tell(w, a, 'It takes both hands. Put those down first.');
  return begin(w, a, who === a ? 'Climbing in' : 'Putting it in', data.enter, () => { const q = w.get(m.id); if (!q || q.holder || q.broken || !w.get(who.id) || isDown(w, who) || s.hands && (b.hands[0] || b.hands[1])) return; if (b.pulling) letGo(w, who); if (who.pulledBy) { const p = w.get(who.pulledBy); if (p) letGo(w, p); } w.moveTo(who, m.x, m.y); w.put(m, who, '_mech'); b.combat = false; b.aim = null; w.sound('mech_on', who.x, who.y, 0.8, 9); w.log(who.id, `climbed into the ${m.def.name}`); w.tell(who.id, cellOf(w, m) ? `Battery at ${charge(w, m)}%. Tap yourself for the controls.` : 'It has no power cell. It will not move.'); }, m.id);
}
export function leave(w: World, a: Ent, m = suitOf(w, a)): boolean { if (!m) return false; a.body!.ui = 0; if (a.body!.pulling) letGo(w, a); w.toFloor(m, a.x, a.y); m.gx = m.gy = 0; m.dir = a.dir; w.refreshSolid(m); a.body!.lookVer++; w.sound('mech_off', a.x, a.y, 0.6, 8); w.log(a.id, `got out of the ${m.def.name}`); return true; }
const charge = (w: World, m: Ent) => { const c = cellOf(w, m); return c ? Math.round(((c.charge ?? 0) / full(c)) * 100) : 0; };
/** Somebody who cannot stand falls out of it, where they can be got at. */
export function suitTick(w: World) { if (w.tick % 5) return; for (const set of [w.bodies, w.beasts]) for (const i of set) { const e = w.get(i)!, m = suitOf(w, e); if (m && e.body!.life.state) { leave(w, e, m); w.happenings.push({ k: 'emote', who: e.id, name: w.nameOf(e), text: 'falls out of the exosuit.', x: e.x, y: e.y }); } } }

// ---- what the arms are for ------------------------------------------------------------------------
const load = (w: World, m: Ent) => (clampOf(w, m)?.items ?? []).map((i) => w.get(i)!).filter(Boolean);
export const liftable = (w: World, t: Ent) => !t.body && !t.holder && !t.door && !t.still && !t.nuke && !t.hole && !t.anom && !t.art && !t.port && !(t.on && t.def.supply) && !isSuit(t) && !!(t.def.item || t.locker || /Canister|Tank|Crate|Chair|Stool|PottedPlant|Generator/.test(t.p)) && ![...w.bodies, ...w.beasts].some((i) => w.get(i)!.body!.inside === t.id);
function lift(w: World, a: Ent, m: Ent, t: Ent): boolean {
  const c = clampOf(w, m); if (!c) return tell(w, a, 'It has fists and nothing to hold with. It wants a hydraulic clamp.'); const k = CLAMPS[c.p]; if (!liftable(w, t)) return tell(w, a, 'The clamp cannot get hold of that.'); if ((c.items ?? []).length >= k.max) return tell(w, a, 'The clamp is full.'); if (juice(w, m) < k.cost) return tell(w, a, 'There is not enough left in the cell.');
  return begin(w, a, `Lifting the ${t.def.name}`, k.sec, () => { const q = w.get(t.id), cell = cellOf(w, m); if (!q || !liftable(w, q) || !cell || (cell.charge ?? 0) < k.cost || (c.items ??= []).length >= k.max) return; cell.charge! -= k.cost; if (q.pulledBy) { const p = w.get(q.pulledBy); if (p) letGo(w, p); } w.put(q, c, ''); w.refreshSolid(q); w.touch(m); w.log(a.id, `picked up the ${q.def.name} in a clamp`); }, t.id, 'hydraulic');
}
export function lower(w: World, a: Ent, m: Ent, id = 0): boolean {
  const l = load(w, m), t = id ? l.find((q) => q.id === id) : l.at(-1); if (!t) return false; const [dx, dy] = DIRS[a.dir] ?? DIRS[0], x = Math.floor(a.x) + dx, y = Math.floor(a.y) + dy; if (!w.inside(x, y) || w.blocked(x, y) || w.doorAt(x, y) || !w.floorAt(x, y)) return tell(w, a, 'There is no room in front.');
  w.toFloor(t, x + 0.5, y + 0.5); w.refreshSolid(t); w.touch(m); w.sound('hydraulic', a.x, a.y, 0.6, 8); w.log(a.id, `put down the ${t.def.name}`); return true;
}
function honk(w: World, a: Ent, m: Ent) { if (!inside(w, m, (q) => q.p === 'MechEquipmentHorn') || (m.busyUntil ?? 0) > w.tick) return false; m.busyUntil = w.ticks(0.5); w.sound(w.rng.pick(['horn', 'horn', 'squeak', 'yip', 'squawk']), a.x, a.y, 1, 14); return true; }
/** Everything somebody in a suit may do with it. Null for what they do as anybody would. */
export function suitAct(w: World, a: Ent, m: Ent, it: { t: string; id?: number; v?: string }): boolean | null {
  const t = it.id ? w.get(it.id) : undefined;
  switch (it.t) {
    case 'tap': if (!t || t === m || t === a) { a.body!.ui = m.id; return true; } if (t.door) return null; if (t.body) return tell(w, a, 'Not with these hands.'); if (Math.hypot(t.x - a.x, t.y - a.y) > 1.8 || t.holder) return tell(w, a, 'Too far away.'); return a.body!.doing ? false : lift(w, a, m, t);
    case 'use': a.body!.ui = m.id; return true;
    case 'drop': if (load(w, m).length) return lower(w, a, m); if (a.body!.pulling) { letGo(w, a); return true; } return false;
    case 'resist': return leave(w, a, m);
    case 'set': return t === m ? null : false;
    case 'verb': return /^(examine|point|pull|door|force|suit)/.test(it.v ?? '') ? null : false;
    case 'point': case 'hit': case 'swing': case 'aim': return null;
    case 'swap': case 'hand': return false;
    default: return tell(w, a, 'Not from inside the suit.');
  }
}

// ---- hands on it, from outside --------------------------------------------------------------------
const partOf = (s: Suit, it: Ent) => s.parts.find((p) => it.p === p || it.def.tags?.includes(p));
const missing = (s: Suit, got: Record<string, number>) => { const l = [...s.parts]; for (const [p, n] of Object.entries(got)) for (let i = 0; i < n; i++) { const j = l.indexOf(p); if (j >= 0) l.splice(j, 1); } return l; };
const NAME: Record<string, string> = { BorgLeg: 'cyborg leg', HelmetEVA: 'EVA helmet', RipleyCentralControlModule: 'ripley central control module', RipleyPeripheralsControlModule: 'ripley peripherals control module', HonkerCentralControlModule: 'H.O.N.K. central control module', HonkerPeripheralsControlModule: 'H.O.N.K. peripherals control module', HonkerTargetingControlModule: 'H.O.N.K. targeting module', HamtrCentralControlModule: 'HAMTR central control module', HamtrPeripheralsControlModule: 'HAMTR peripherals control module', LightBulb: 'light bulb', VoiceTrigger: 'voice trigger', ClownMask: 'clown mask', ClownShoes: 'pair of clown shoes' };
const TOOL: Record<string, string> = { Anchoring: 'a wrench', Screwing: 'a screwdriver', Cutting: 'wirecutters', Welding: 'a lit welder', Honking: 'a bike horn' }, MAT: Record<string, string> = { Cable: 'cable', Steel: 'steel sheets', MetalRod: 'metal rods' };
export function nextStep(e: Ent): string {
  const s = SUITS[FRAMES.get(e.p)!], gone = missing(s, e.parts ?? {}); if (gone.length) return `It still needs: ${gone.map((p) => NAME[p] ?? PROTOS[p]?.name ?? p).join(', ')}.`;
  const q = s.steps[e.work ?? 0]; return `Next: ${q.tool ? TOOL[q.tool] ?? q.tool : q.mat ? `${q.n! > 1 ? `${q.n} ` : ''}${MAT[q.mat] ?? q.mat}` : q.cell ? 'a power cell' : `a ${NAME[q.tag!] ?? q.tag}`}. Step ${(e.work ?? 0) + 1} of ${s.steps.length}.`;
}
/** What the next step takes, for somebody working out what to fetch. */
export const wants = (e: Ent): Stage & { part?: string } => { const s = SUITS[FRAMES.get(e.p)!], gone = missing(s, e.parts ?? {}); return gone.length ? { part: gone[0], time: 0 } : s.steps[e.work ?? 0]; };
function build(w: World, a: Ent, e: Ent, it: Ent): boolean | null {
  if (e.holder) return null; const id = FRAMES.get(e.p)!, s = SUITS[id], got = (e.parts ??= {}), gone = missing(s, got), use = () => { w.remove(it); a.body!.invVer++; a.body!.lookVer++; }, done = (n: string) => { w.touch(e); w.sound(n, e.x, e.y, 0.6, 8); w.tell(a.id, nextStep(e)); return true; };
  if (gone.length) { const p = partOf(s, it); if (!p || !gone.includes(p)) return p ? tell(w, a, 'It has one of those.') : it.def.tool || it.def.stack ? tell(w, a, nextStep(e)) : null; use(); got[p] = (got[p] ?? 0) + 1; e.still = true; return done('clunk'); }
  const q = s.steps[e.work ?? 0], ok = q.tool ? has(it, q.tool) : q.mat ? it.def.stack?.type === q.mat && (it.count ?? 1) >= q.n! : q.cell ? isCell(it) : !!it.def.tags?.includes(q.tag!); if (!ok) return tell(w, a, nextStep(e)); const now = e.work ?? 0;
  return begin(w, a, 'Putting it together', q.time, () => {
    if ((e.work ?? 0) !== now || !w.get(e.id) || !w.get(it.id)) return; if (q.mat && !take(w, a, it, q.n!)) return; if (q.cell) w.put(it, (e.items ??= [], e), ''); else if (q.tag) use(); e.work = now + 1; if (q.look != null) e.mode = q.look;
    if (e.work < s.steps.length) { done(q.tool ? ({ Welding: 'welder', Screwing: 'screwdriver', Anchoring: 'ratchet', Cutting: 'wirecutter', Honking: 'horn' } as Record<string, string>)[q.tool] ?? 'clunk' : 'clunk'); return; }
    const { x, y } = e, c = inside(w, e, isCell), m = w.create(id, x, y); m.items = []; if (c) w.put(c, m, ''); w.remove(e); w.sound('machine_done', x, y, 0.9, 10); w.tell(a.id, `The ${m.def.name} is finished.`); w.log(a.id, `built a ${m.def.name}`); w.round?.count('suits', a.id); w.round?.moment(`${a.body!.name} built ${/^[AEIOH]/.test(m.def.name) ? 'an' : 'a'} ${m.def.name}.`);
  }, e.id);
}
/** Tapping a harness, or a suit with nobody in it. */
export function suitTap(w: World, a: Ent, t: Ent, held?: Ent): boolean | null {
  if (isFrame(t)) return held ? build(w, a, t, held) : t.def.item && !t.parts ? null : tell(w, a, nextStep(t), true); if (!isSuit(t)) return null; const s = SUITS[t.p]; t.items ??= [];
  if (held && has(held, 'Welding')) return mendSuit(w, a, t);
  if (held && isCell(held)) { if (cellOf(w, t)) return tell(w, a, 'There is a cell in it. Take that out first.'); w.put(held, t, ''); w.sound('mag_in', t.x, t.y, 0.7, 7); w.tell(a.id, `In. Battery at ${charge(w, t)}%.`); return true; }
  if (held && KIT.test(held.p)) { if (t.broken) return tell(w, a, 'Mend it first.'); if (!s.kit || s.small && !/Small$/.test(held.p)) return tell(w, a, 'It has nowhere to put that.'); if (t.items.filter((i) => KIT.test(w.get(i)?.p ?? '')).length >= s.kit) return tell(w, a, 'There is no more room on it.'); return begin(w, a, `Fitting the ${held.def.name}`, data.fit, () => { if (w.get(t.id) && held.holder === a.id) { held.items ??= []; w.put(held, t, ''); w.sound('ratchet', t.x, t.y, 0.7, 8); w.tell(a.id, 'Fitted.'); } }, t.id); }
  if (held && s.hands) return tell(w, a, 'It takes both hands to drive. Put that down first.'); const pet = w.get(a.body!.pulling); if (pet?.body?.beast && fitsIn(t, pet)) return climb(w, a, t, pet); if (s.rider !== 'Human') { a.body!.ui = t.id; return true; } return climb(w, a, t);
}
export function mendSuit(w: World, a: Ent, m: Ent): boolean { if (!(m.hurt ?? 0)) return tell(w, a, 'It has no dents in it.'); if (suitOf(w, a) === m) return false; return begin(w, a, `Mending the ${m.def.name}`, SUITS[m.p].fix, () => { if (!w.get(m.id)) return; m.hurt = 0; m.broken = undefined; w.touch(m); const o = w.owner(m); w.sound('welder', o.x, o.y, 0.7, 9); w.tell(a.id, 'As good as new.'); }, m.id, 'welder'); }
export const petIn = (w: World, a: Ent, t: Ent): boolean => isSuit(t) && climb(w, a, t);
export function suitVerbs(w: World, a: Ent, t: Ent): { v: string; name: string }[] {
  const mine = suitOf(w, a); if (mine && (t === a || t === mine)) return [{ v: 'suitDesk', name: 'Controls' }, { v: 'suitOut', name: 'Climb out' }]; if (mine) return liftable(w, t) && clampOf(w, mine) ? [{ v: 'suitLift', name: 'Lift' }] : [];
  if (isSuit(t) && !t.holder) return [...(t.broken ? [] : [{ v: 'suitIn', name: 'Climb in' }]), { v: 'suitDesk', name: 'Open the hatch' }]; return t.body && suitOf(w, t) ? [{ v: 'suitPry', name: 'Pull them out' }] : [];
}
export function suitVerb(w: World, a: Ent, t: Ent, v: string): boolean {
  const mine = suitOf(w, a), m = isSuit(t) ? t : suitOf(w, t); if (v === 'suitOut') return leave(w, a, mine); if (v === 'suitLift') return !!mine && lift(w, a, mine, t); if (!m) return false; if (v === 'suitDesk') { a.body!.ui = m.id; return true; } if (v === 'suitIn') return climb(w, a, m);
  return v === 'suitPry' && t !== a && begin(w, a, `Pulling ${w.nameOf(t)} out`, data.leave, () => { if (suitOf(w, t) !== m) return; leave(w, t, m); w.tell(t.id, 'You are pulled out of the suit.', 'warn'); }, t.id, 'crowbar');
}
export function suitPanel(w: World, m: Ent, a?: Ent): Desk | null {
  if (!isSuit(m)) return null; const s = SUITS[m.p], me = !!a && suitOf(w, a) === m, c = cellOf(w, m), kit = (m.items ?? []).map((i) => w.get(i)!).filter((q) => KIT.test(q.p)), l = load(w, m), clamp = clampOf(w, m), hull = Math.max(0, Math.round((1 - (m.hurt ?? 0) / s.gone) * 100));
  return { kind: 'desk', title: m.def.name, note: m.broken ? 'Wrecked. A welder and ten seconds will put it right.' : me ? (clamp ? 'Tap something to lift it. Drop puts the last one down in front of you.' : 'It has fists. A hydraulic clamp would let it carry.') : 'Nobody is in it.', rows: [['Hull', `${hull}%`, hull < 50 ? 1 : 0], ['Battery', c ? `${charge(w, m)}%` : 'No cell', charge(w, m) < 15 ? 1 : 0], ...(s.kit ? [['Fitted', kit.length ? kit.map((q) => q.def.name).join(', ') : 'nothing', 0] as [string, string, number]] : []), ...(clamp ? [['Carrying', `${l.length} of ${CLAMPS[clamp.p].max}`, 0] as [string, string, number]] : [])],
    btns: me ? [['out', 0, '', 'Climb out', 0], ...(kit.some((q) => q.p === 'MechEquipmentHorn') ? [['horn', 0, '', 'Horn', 0] as [string, number, string, string, number]] : []), ['light', 0, '', m.on ? 'Light off' : 'Light on', m.on ? 1 : 0], ...l.map((q) => ['down', q.id, '', `Put down the ${q.def.name}`, 0] as [string, number, string, string, number])] : [...(c ? [['cell', 0, '', 'Take the cell out', 0] as [string, number, string, string, number]] : []), ...kit.map((q) => ['off', q.id, '', `Take off the ${q.def.name}`, 0] as [string, number, string, string, number])] };
}
export function suitRun(w: World, a: Ent, m: Ent, what: string, v: number): boolean | null {
  if (!isSuit(m)) return null; const me = suitOf(w, a) === m;
  if (me) { if (what === 'out') return leave(w, a, m); if (what === 'horn') return honk(w, a, m); if (what === 'down') return lower(w, a, m, v); if (what === 'light') { if (!m.on && juice(w, m) <= 0) return tell(w, a, 'The cell is dead.'); m.on = !m.on; a.body!.lookVer++; a.body!.invVer++; w.touch(m); w.sound('click', a.x, a.y, 0.5, 6); return true; } return false; }
  if (m.holder) return false; const free = a.body!.hands.findIndex((h) => !h); if (free < 0 && /^(cell|off)$/.test(what)) return tell(w, a, 'Your hands are full.');
  if (what === 'cell') { const c = cellOf(w, m); return !!c && begin(w, a, 'Pulling the cell', data.cellOut, () => { if (c.holder === m.id && !a.body!.hands[free]) { w.put(c, a, HANDS[free]); w.sound('mag_out', m.x, m.y, 0.7, 7); w.touch(m); } }, m.id); }
  if (what === 'off') { const q = w.get(v); if (!q || q.holder !== m.id) return false; if (q.items?.length) return tell(w, a, 'It is still holding something.'); w.put(q, a, HANDS[free]); w.sound('ratchet', m.x, m.y, 0.6, 7); w.touch(m); return true; } return false;
}
/** How a harness or an empty suit looks. */
export function suitLook(e: Ent): string {
  if (isSuit(e)) return JSON.stringify({ is: `${e.def.sprite[0].rsi}#${e.broken ? 'broken' : 'open'}` }); const s = SUITS[FRAMES.get(e.p)!], set = e.def.sprite[0].rsi, id = FRAMES.get(e.p)!.slice(4).toLowerCase(), vim = id === 'vim'; if (!e.parts) return '';
  if (!missing(s, e.parts).length) return JSON.stringify({ is: `${set}#${id}${e.mode ?? 0}` }); const of = (p: string, i: number) => (vim ? (p === 'BorgLeg' ? (i ? 'right_leg' : 'left_leg') : 'helmet') : `${id}_${p.slice(id.length).replace(/^([LR])(Arm|Leg)$/, '$1_$2').toLowerCase()}+o`);
  return JSON.stringify({ la: [`${set}#${e.def.sprite[0].state}`, ...Object.entries(e.parts).flatMap(([p, n]) => Array.from({ length: n }, (_, i) => `${set}#${of(p, i)}`))] });
}
export const suitWords = (w: World, e: Ent) => { const m = suitOf(w, e); return m ? `They are inside ${/^[AEIOH]/.test(m.def.name) ? 'an' : 'a'} ${m.def.name}.` : ''; };
export const suitDesc = (w: World, m: Ent) => { const kit = (m.items ?? []).map((i) => w.get(i)!).filter((q) => KIT.test(q.p)).map((q) => q.def.name); return `${m.def.desc} ${m.broken ? 'It is wrecked, and wants a welder.' : cellOf(w, m) ? `Battery at ${charge(w, m)}%.` : 'It has no power cell.'}${(m.hurt ?? 0) > 60 && !m.broken ? ' It has taken a beating.' : ''}${kit.length ? ` Fitted: ${kit.join(', ')}.` : ''}`; };
