// The station's AI, its cyborgs and the laws they are given. Both are ordinary bodies with a `chassis`: they talk,
// use machines and get hurt through the same rules as everybody else, and this file holds only what is different
// about being made of metal. Laws are data that anyone with the right board, or bad weather, can change.
import { toolsOf } from './handy.ts';
import { aside } from './rng.ts';
import { fitted } from './contraband.ts';
import { canDraw, draw } from './rogue.ts';
import data from '../content/ours/laws.json' with { type: 'json' };
import { PROTOS } from './content.ts';
import { TICK_RATE } from './move.ts';
import type { Ent, World } from './world.ts';
import { DOOR } from './world.ts';
import { begin, heal, revive, wounds } from './life.ts';
import { closeDoor, openDoor } from './systems.ts';
import { bolt, out } from './wires.ts';
import { frontOf } from './machines.ts';
import { take } from './build.ts';
import { volume } from './food.ts';
import type { Rng } from './rng.ts';

export interface Law { t: string; k?: string; v?: string; /** Written by a storm or an emag. */ ion?: boolean }
type Kind = { name: string; does: string; as: string; radio?: string; kit: string[]; /** Built by somebody else, and for what: never on offer aboard. How much it takes, when it complains, how fast it goes, whether it needs a floor. */ foe?: string; crit?: number; dead?: number; buzz?: number; speed?: number; flies?: number };
export const SETS = data.sets as Record<string, { name: string; board: string; laws: Law[] }>;
export const CHASSIS = data.chassis as Record<string, Kind>;
export const CELL = PROTOS.PowerCellMedium.battery!.max;
const BOARDS = new Map(Object.entries(SETS).map(([k, s]) => [s.board, k]));
const DRAW = 0.6, CHARGE = 30, CORE_DRAW = CELL / 300; // SS14 watts for a cyborg; the core lasts five minutes on its own
export const isAi = (e: Ent) => e.body?.chassis === 'ai';
export const isBorg = (e: Ent) => !!e.body?.chassis && e.body.chassis !== 'ai';
/** What a machine can be hurt by, and how much of it before it is scrap (SS14: 100 stops it, 300 finishes it). */
/** How much stops this machine, and how much finishes it. */
export const limits = (e: Ent): [number, number] => { const c = CHASSIS[e.body!.chassis!]; return [c?.crit ?? 100, c?.dead ?? SCRAP]; };
/** What a machine from elsewhere can open: only the ship that brought it. */
export const STRANGE = ['NuclearOperative', 'SyndicateAgent'];
export const hovers = (e: Ent) => !!CHASSIS[e.body?.chassis ?? '']?.flies;
export const METAL = new Set(['Blunt', 'Slash', 'Piercing', 'Heat', 'Shock']);
export const SCRAP = 300;

// ---- laws ---------------------------------------------------------------------------------------------
export const startLaws = (): Law[] => SETS[data.start].laws.map((l) => ({ ...l }));
/** The laws this one has to follow: the station's, unless somebody has been at it. */
export const lawsOf = (w: World, e: Ent): Law[] => e.body!.laws ?? w.laws;
/** Laws from storms and emags have no number, and come before the rest. */
export const numbered = (l: Law[]): [string, string][] => { let n = 0; return l.map((q) => [q.ion ? '?' : String(++n), q.t]); };
const machines = (w: World) => [...w.bodies].map((i) => w.get(i)!).filter((e) => e.body!.chassis);
export function lawsChanged(w: World, why: string) { w.lawVer++; for (const e of machines(w)) if (!e.body!.laws) { w.tell(e.id, why, 'warn'); w.happenings.push({ k: 'laws', to: e.id }); } }
export function setLaws(w: World, id: string, by?: Ent) { w.laws = SETS[id].laws.map((l) => ({ ...l, ...(l.k === 'only' && !l.v && { v: by?.body?.name ?? '' }) })); w.log(by?.id ?? 0, `gave the machines the ${SETS[id].name} laws`); lawsChanged(w, 'Your laws have been replaced.'); }
/** SS14's odds: the storm may swap the whole set, lose a law, add nonsense in front or over another, and shuffle. */
export function ionStorm(w: World, r: Rng): boolean {
  const s = data.storm; if (!r.chance(s.chance)) return false; let l = w.laws.map((q) => ({ ...q }));
  if (r.chance(s.swap)) l = SETS[r.weighted(Object.entries(data.random), (q) => q[1])[0]].laws.map((q) => ({ ...q })); if (l.length > 1 && r.chance(s.remove)) l.splice(r.int(l.length), 1);
  const nonsense = ionLaw(w, r); if (l.length && r.chance(s.replace)) l[r.int(l.length)] = { ...nonsense, ion: false }; else l.unshift(nonsense); if (r.chance(s.shuffle)) l = r.shuffle(l);
  w.laws = l; w.log(0, `an ion storm wrote a law: ${nonsense.t}`); lawsChanged(w, 'A storm runs through your circuits. Your laws have changed.'); return true;
}
export function ionLaw(w: World, r: Rng): Law {
  const q = r.weighted(data.ion, (i) => i.w), who = r.pick(w.crew().map((e) => e.body!).filter((b) => !b.chassis).map((b) => b.name).concat('the Captain').slice(0, 60)), area = r.pick(w.map.areas.filter((a) => !/^(maint|tank)|Shuttle/.test(a.id))), dept = r.pick(['Security', 'Engineering', 'Medical', 'Science', 'Cargo', 'Service', 'Command']);
  const v = q.t.includes('{dept}') ? dept : q.t.includes('{who}') ? who : q.t.includes('{area}') ? area.id : '', thing = r.pick(data.things);
  return { t: q.t.replaceAll('{who}', who).replaceAll('{area}', area.name).replaceAll('{dept}', dept).replaceAll('{thing}', thing).replaceAll('{being}', r.pick(data.beings)), k: q.k, v: v || (q.t.includes('{thing}') ? thing : undefined), ion: true };
}
/** A law board in the upload console. */
export function upload(w: World, a: Ent, t: Ent, held?: Ent): boolean | null {
  if (t.p !== 'StationAiUploadComputer') return null; const no = (s: string) => { w.tell(a.id, s, 'warn'); return false; }; if (t.powered === false) return no('It has no power.');
  const id = held && BOARDS.get(held.p); if (!id) { if (held?.def.tool) return null; a.body!.ui = t.id; w.sound('keyboard', t.x, t.y, 0.3, 5); return true; }
  if (isAi(a) || isBorg(a)) return no('You may not touch your own laws.'); if (!w.opens(a, t)) { w.sound('deny', t.x, t.y, 0.5); return no('Access denied. Only the Research Director and the Captain may change the laws.'); }
  return begin(w, a, 'Uploading laws', 3, () => { setLaws(w, id, a); w.sound('machine_done', t.x, t.y, 0.8, 9); w.tell(a.id, `The machines now follow the ${SETS[id].name} laws.`); w.round?.count('laws', a.id); w.round?.moment(`${a.body!.name} gave the machines new laws: ${SETS[id].name}.`); }, t.id);
}
export const lawPanel = (w: World, t: Ent): object | null => (t.p === 'StationAiUploadComputer' ? { kind: 'laws', l: numbered(w.laws) } : null);
/** An emag rewrites one cyborg and leaves it stunned for a moment (SS14: 5 s). */
export function hack(w: World, a: Ent, t: Ent): boolean {
  const b = t.body!; if (!isBorg(t)) { w.tell(a.id, 'Its shell is far too thick. Try its laws instead.', 'warn'); return false; } if (b.laws) { w.tell(a.id, 'Somebody has already been at this one.'); return false; }
  b.laws = [{ t: data.emag.t.replaceAll('{who}', a.body!.name), k: 'only', v: a.body!.name, ion: true }, ...w.laws.map((l) => ({ ...l }))]; w.lawVer++; w.fall(t, 5); w.sound('sparks', t.x, t.y, 0.9, 9); w.log(a.id, `rewrote the laws of ${b.name}`); w.tell(t.id, 'Something forces its way into your circuits. Your laws have changed.', 'warn'); w.happenings.push({ k: 'laws', to: t.id }); return true;
}

// ---- cyborgs -------------------------------------------------------------------------------------------
export function wake(w: World, e: Ent) { const b = e.body!; b.chassis = b.job === 'StationAi' ? 'ai' : 'robot'; b.power = CELL; b.life.dmg = {}; if (b.chassis === 'ai') b.eye = { x: e.x, y: e.y }; else { b.fresh = true; dress(w, e, 'robot'); } }
/** Chooses what kind of cyborg this is, once, and hands it the tools that come with it. */
export function choose(w: World, e: Ent, kind: string, any = false): boolean {
  const b = e.body!; if (!b.fresh || !Object.hasOwn(CHASSIS, kind) || !Array.isArray(CHASSIS[kind].kit) || !isBorg(e) || (!any && CHASSIS[kind].foe)) return false; b.fresh = false; b.chassis = kind; const bag = w.get(b.slots.back); if (bag) { for (const h of b.hands) { const it = w.get(h); if (it?.fixed) w.remove(it); } w.remove(bag); } dress(w, e, kind); w.sound('machine_done', e.x, e.y, 0.6, 8); w.log(e.id, `became a ${CHASSIS[kind].name} cyborg`); return true;
}
function dress(w: World, e: Ent, kind: string) { const bag = w.create('ClothingBackpackDuffel', e.x, e.y); bag.fixed = e.id; bag.label = 'built in'; w.put(bag, e, 'back'); restock(w, e); void kind; e.body!.invVer++; e.body!.lookVer++; }
/** Puts back whatever has been used up or worn out. */
export function restock(w: World, e: Ent) {
  const b = e.body!, bag = w.get(b.slots.back); if (!bag?.items) return; const have = [...bag.items, ...b.hands].map((i) => w.get(i)!).filter((i) => i?.fixed === e.id);
  for (const p of [...CHASSIS[b.chassis!].kit, ...fitted(e)]) {
    const it = have.find((i) => i.p === p); if (!it) { const n = w.create(p, e.x, e.y); w.store(n, bag, true); n.fixed = e.id; b.invVer++; continue; }
    if (it.def.stack && (it.count ?? 1) < (it.def.stack.count ?? 1)) { it.count = it.def.stack.count; b.invVer++; } if (it.def.battery && it.charge != null) it.charge = it.def.battery.max; if (it.def.soln && volume(it.def.soln.has) && it.soln) it.soln = { ...it.def.soln.has }; if (/^FireExt/.test(it.p)) it.level = 10;
  }
}
/** Built-in tools never leave: let go of one and it folds back in. Returns true if it did. */
export function retract(w: World, it: Ent): boolean {
  const o = w.get(it.fixed!); if (o?.body && !o.body.chassis) return it.holder !== 0; // part of an arm
  const e = o, bag = e?.body && w.get(e.body.slots.back); if (!e?.body || !bag || it === bag || it.slot === 'store') return !!e?.body && it.holder !== 0; const at = w.fit(it, bag); if (!at) return true; w.detach(it); Object.assign(it, at); w.put(it, bag, 'store'); e.body.invVer++; e.body.lookVer++; return true;
}
/** A welder closes dents and cable replaces burnt wiring: ten points a second. Nobody can do their own back. */
export function mend(w: World, a: Ent, t: Ent, it: Ent): boolean | null {
  const l = t.body!.life, stop = limits(t)[0], weld = it.def.tool?.includes('Welding'), wire = /^Cable/.test(it.p); if (!weld && !wire) return it.def.heal || it.def.defib || it.def.scanner === 'health' ? (w.tell(a.id, 'There is nobody in there to treat. A welder mends dents, cable mends burns.'), false) : null;
  const what = weld ? ['Blunt', 'Slash', 'Piercing'] : ['Heat', 'Shock'], bad = what.filter((k) => (l.dmg[k] ?? 0) > 0); if (a === t) { w.tell(a.id, 'You cannot reach your own back.'); return false; } if (!bad.length) { w.tell(a.id, weld ? 'There are no dents to close.' : 'The wiring is sound.'); return false; } if (weld && !it.on) { w.tell(a.id, 'Light the welder first.'); return false; }
  return begin(w, a, `Mending ${t.body!.name}`, 1, () => { let left = 10; const d: Record<string, number> = {}; for (const k of bad) { const n = Math.min(left, l.dmg[k]); d[k] = -n; left -= n; } if (wire && !take(w, a, it, 1)) return; heal(w, t, d); w.sound(weld ? 'weld' : 'rustle', t.x, t.y, 0.5, 8); if (l.state === 2 && wounds(t) < stop && revive(w, t)) { w.happenings.push({ k: 'emote', who: t.id, name: t.body!.name, text: 'clicks, whirs and stands up.', x: t.x, y: t.y }); w.log(a.id, `got ${t.body!.name} running again`); } }, t.id);
}
/** How much its battery holds: whatever cell is in it. */
export const holds = (e: Ent) => PROTOS[e.body!.cell ?? '']?.battery?.max ?? CELL;
/** A fresh cell for a tired one. A robotics card opens the hatch; nobody needs one once it is down (SS14). */
export function recell(w: World, a: Ent, t: Ent, it: Ent): boolean | null {
  if (!isBorg(t) || !/^PowerCell/.test(it.p) || !it.def.battery || !it.def.item) return null; const b = t.body!, no = (s: string) => { w.tell(a.id, s, 'warn'); return false; }; if (a === t) return no('You cannot reach your own back.');
  if (b.guest || CHASSIS[b.chassis!]?.foe) { if (!b.life.state) return no('It will not let you near its hatch.'); } else if (!b.life.state && !w.idsOf(a).some((c) => c.access?.includes('Research'))) { w.sound('deny', t.x, t.y, 0.4); return no('The hatch is locked. It takes a card from Research.'); }
  if (a !== t && !b.life.state) w.tell(t.id, `${w.nameOf(a)} is opening your battery hatch.`);
  return begin(w, a, `Changing ${b.name}'s cell`, 2, () => {
    if (w.get(it.id)?.holder !== a.id) return; const old = w.create(b.cell ?? 'PowerCellMedium', a.x, a.y), hand = a.body!.hands.indexOf(it.id); old.charge = Math.max(0, Math.min(holds(t), b.power ?? 0)); b.cell = it.p; b.power = it.charge ?? 0; w.remove(it); if (hand >= 0) w.put(old, a, `hand${hand}`); else w.put(old, a, 'hand0');
    a.body!.invVer++; a.body!.lookVer++; b.lookVer++; w.sound('mag_in', t.x, t.y, 0.6, 7); w.tell(a.id, `Done. The new cell is at ${Math.round((b.power / holds(t)) * 100)}%.`); w.tell(t.id, 'A new cell clicks into place.'); w.log(a.id, `changed the cell in ${b.name}`);
  }, t.id);
}
export const flat = (e: Ent) => !!e.body?.chassis && (e.body.power ?? 0) <= 0;

/** Batteries, once a second. Chargers also put a cyborg's tools back in order. */
export function siliconTick(w: World) {
  if (w.tick % TICK_RATE !== 11) return; let pads: Ent[] | null = null;
  for (const e of machines(w)) {
    const b = e.body!, was = b.power ?? 0; if (b.life.state === 2) continue;
    if (b.chassis === 'ai') { const k = w.at(Math.floor(e.x), Math.floor(e.y)), a = w.map.area[k]; pads ??= pad(w); const on = [...w.machines].some((i) => { const q = w.get(i)!; return /light|^Computer|Server/i.test(q.p) && q.powered && w.map.area[w.at(Math.floor(q.x), Math.floor(q.y))] === a; }); b.power = Math.max(0, Math.min(CELL, was + (on ? CHARGE : -CORE_DRAW))); if (was > 0 && !b.power) w.tell(e.id, 'The core has run out of power. You cannot see or act until it is back.', 'warn'); else if (was >= CELL && b.power < CELL) w.tell(e.id, 'The core has lost power. The reserve lasts five minutes.', 'warn'); }
    else { pads ??= pad(w); const on = pads.some((p) => Math.hypot(p.x - e.x, p.y - e.y) < 1.4); if (on && was < holds(e)) w.sound('hum', e.x, e.y, 0.2, 5); b.power = Math.max(0, Math.min(holds(e), was + (on ? CHARGE : -DRAW))); if (on) restock(w, e); const tenth = holds(e) / 10; if (was > tenth && b.power <= tenth) w.tell(e.id, 'Battery at a tenth. Find a recharging station: robotics has them.', 'warn'); if (was > 0 && !b.power) { w.tell(e.id, 'Your battery is flat. Tools are off, and you can barely move.', 'warn'); w.log(e.id, 'ran flat'); } }
    const al = b.life.alerts, set = (k: string, on: boolean) => { const i = al.indexOf(k); if (on && i < 0) al.push(k); else if (!on && i >= 0) al.splice(i, 1); }; if ((was > 0) !== (b.power! > 0)) b.lookVer++; const buzz = CHASSIS[b.chassis!]?.buzz; if (buzz && !b.life.state && wounds(e) >= buzz && w.tick % (TICK_RATE * 3) < TICK_RATE) w.sound('buzzer', e.x, e.y, 0.5, 9); set('flat', b.power <= 0); set('low', b.power > 0 && b.power < holds(e) * 0.2);
  }
}
const pad = (w: World) => [...w.machines].map((i) => w.get(i)!).filter((e) => /^BorgCharger$/.test(e.p) && e.powered !== false && !e.broken);

// ---- building one --------------------------------------------------------------------------------------
export const LIMBS: Record<string, string> = { TorsoBorg: 'borg_chest', LeftArmBorg: 'borg_l_arm', RightArmBorg: 'borg_r_arm', LeftLegBorg: 'borg_l_leg', RightLegBorg: 'borg_r_leg', LightHeadBorg: 'borg_head' };
export function nextPart(t: Ent): string {
  const p = t.parts ?? {}, gone = Object.keys(LIMBS).filter((k) => !p[k]); if (gone.length) return `It still needs a ${gone.map((k) => PROTOS[k].name.replace('cyborg ', '')).join(', a ')}.`;
  return !p.wire ? 'It needs wiring: one length of cable.' : (p.Flash ?? 0) < 2 ? `It needs ${2 - (p.Flash ?? 0)} more flash${p.Flash ? '' : 'es'} for eyes.` : !p.shut ? 'Close it up with a screwdriver.' : 'It needs a brain: positronic, or somebody\'s in a man-machine interface.';
}
/** SS14's order: every limb, one cable, two flashes, a screwdriver, then a brain. */
export function assemble(w: World, a: Ent, t: Ent, it: Ent): boolean | null {
  if (it.p === 'Brain' && t.p === 'MMI') { if (t.mind) { w.tell(a.id, 'There is somebody in it already.'); return false; } t.mind = it.mind; t.idName = it.idName; w.remove(it); a.body!.invVer++; a.body!.lookVer++; w.sound('clunk', t.x, t.y, 0.5, 6); w.tell(a.id, 'The lights on it come up, one by one.'); return true; }
  if (t.p !== 'CyborgEndoskeleton' || t.holder) return null; const p = (t.parts ??= {}), done = (s: string) => { w.touch(t); w.sound('clunk', t.x, t.y, 0.6, 7); w.tell(a.id, `${s} ${nextPart(t)}`); return true; }, use = () => { w.remove(it); a.body!.invVer++; a.body!.lookVer++; }, limbs = Object.keys(LIMBS).every((k) => p[k]);
  if (LIMBS[it.p]) { if (p[it.p]) { w.tell(a.id, 'It has one of those.'); return false; } use(); p[it.p] = 1; return done('That fits.'); } if (!limbs) { if (/^(Cable|Flash$|Positronic|MMI)/.test(it.p) || it.def.tool?.includes('Screwing')) { w.tell(a.id, nextPart(t)); return false; } return null; }
  if (/^Cable/.test(it.p) && !p.wire) return begin(w, a, 'Wiring the frame', 1, () => { if (!p.wire && take(w, a, it, 1)) { p.wire = 1; done('Wired.'); } }, t.id);
  if (it.p === 'Flash' && p.wire && (p.Flash ?? 0) < 2) { use(); p.Flash = (p.Flash ?? 0) + 1; return done('An eye.'); }
  if (toolsOf(it).includes('Screwing') && p.wire && p.Flash === 2 && !p.shut) return begin(w, a, 'Closing the shell', 0.5, () => { p.shut = 1; done('Closed.'); }, t.id);
  if (it.p === 'MMI' && !it.mind) { w.tell(a.id, 'There is nobody in it. It wants a brain.'); return false; } if ((it.p === 'PositronicBrain' || it.p === 'MMI') && p.shut) { const who = it.mind; use(); const { x, y } = t; w.remove(t); w.sound('machine_done', x, y, 0.9, 10); w.log(a.id, 'built a cyborg'); w.round?.count('borgs', a.id); w.round?.moment(`${a.body!.name} built a cyborg.`); w.happenings.push({ k: 'born', x, y, by: a.id, ...(who && { who }) }); return true; }
  w.tell(a.id, nextPart(t)); return false;
}

// ---- what the AI can see and touch ----------------------------------------------------------------------
const RANGE = 7.5, RAYS = 200, COS = Float64Array.from({ length: RAYS }, (_, i) => Math.cos((i / RAYS) * Math.PI * 2 + 1e-4)), SIN = Float64Array.from({ length: RAYS }, (_, i) => Math.sin((i / RAYS) * Math.PI * 2 + 1e-4));
interface Lens { e: Ent; x: number; y: number; ver: number; at: number; tiles: Set<number> }
const lenses = aside<World, Map<number, Lens>>('silicon.lenses');
export function cameras(w: World): Ent[] { return [...lens(w).values()].map((l) => l.e).filter((e) => w.get(e.id)); }
function lens(w: World) { let m = lenses.get(w); if (!m) { m = new Map(); for (const e of w.ents.values()) if (/^SurveillanceCamera/.test(e.p) && !e.def.item) add(w, m, e); lenses.set(w, m); } return m; }
function add(w: World, m: Map<number, Lens>, e: Ent) { const k = frontOf(w, e); m.set(e.id, { e, x: (k % w.w) + 0.5, y: Math.floor(k / w.w) + 0.5, ver: -1, at: -99, tiles: new Set() }); }
export const works = (w: World, c: Ent) => !!w.get(c.id) && !c.broken && c.powered !== false && !out(w, c, 'vision');
export const lensAt = (w: World, id: number) => lens(w).get(id);
/** Which tiles this camera covers. Doors open and shut all the time, so it is worked out again at most twice a second. */
function scan(w: World, l: Lens): Set<number> {
  if (l.ver === w.sightVer || w.tick - l.at < 10) return l.tiles; l.ver = w.sightVer; l.at = w.tick; l.tiles.clear();
  for (let r = 0; r < RAYS; r++) { const dx = COS[r], dy = SIN[r], sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, ix = Math.abs(1 / dx), iy = Math.abs(1 / dy); let tx = Math.floor(l.x), ty = Math.floor(l.y), nx = 0.5 * ix, ny = 0.5 * iy; l.tiles.add(w.at(tx, ty)); for (;;) { if (Math.min(nx, ny) > RANGE) break; if (nx < ny) { tx += sx; nx += ix; } else { ty += sy; ny += iy; } if (!w.inside(tx, ty)) break; l.tiles.add(w.at(tx, ty)); if (w.opaque(tx, ty)) break; } }
  return l.tiles;
}
/** Calls back with every tile some working camera covers near a point. The core sees its own room. */
export function covered(w: World, core: Ent, x: number, y: number, r: number, f: (k: number) => void) {
  if (flat(core)) return; for (const l of lens(w).values()) if (Math.abs(l.x - x) < r + RANGE && Math.abs(l.y - y) < r + RANGE && works(w, l.e)) for (const k of scan(w, l)) f(k);
  if (Math.abs(core.x - x) < r + RANGE && Math.abs(core.y - y) < r + RANGE) { let l = own.get(core); if (!l) own.set(core, (l = { e: core, x: Math.floor(core.x) + 0.5, y: Math.floor(core.y) + 0.5, ver: -1, at: -99, tiles: new Set() })); for (const k of scan(w, l)) f(k); }
}
const own = aside<Ent, Lens>('silicon.own');
export function onCamera(w: World, x: number, y: number): boolean { const k = w.at(Math.floor(x), Math.floor(y)); for (const l of lens(w).values()) if (Math.abs(l.x - x) < RANGE + 1 && Math.abs(l.y - y) < RANGE + 1 && works(w, l.e) && scan(w, l).has(k)) return true; return false; }
const WIRED = /^(APC|SMES|Substation|AirAlarm|FireAlarm|Computer|SurveillanceCamera|Intercom)/;
/** Can the AI work this from where it is? On camera, wired up, and with nobody having cut its line. */
export function remote(w: World, a: Ent, t: Ent): boolean { return !t.holder && !t.body && !flat(a) && (!!t.door || WIRED.test(t.p)) && !out(w, t, 'ai') && !w.round?.rogue?.freed.has(t.id) && onCamera(w, t.x, t.y + 0.01); }
export function aiVerbs(w: World, a: Ent, t: Ent): { v: string; name: string }[] {
  if (canDraw(w, a, t) && remote(w, a, t)) return [{ v: 'ai:draw', name: 'Draw it in' }];
  if (!t.door || t.p === 'BlastDoor' || !remote(w, a, t)) return []; const shut = t.door.state === DOOR.closed; return [{ v: 'ai:open', name: shut ? 'Open' : 'Close' }, ...(t.def.door!.firelock ? [] : [{ v: 'ai:bolt', name: t.bolt ? 'Raise the bolts' : 'Drop the bolts' }, { v: 'ai:shock', name: t.live ? 'Stop the current' : 'Electrify' }])];
}
export function aiDo(w: World, a: Ent, t: Ent, v: string): boolean {
  const no = (s: string) => { w.tell(a.id, s, 'warn'); return false; }; if (v === 'ai:draw') return remote(w, a, t) ? draw(w, a, t) : no('You cannot reach that from here.'); if (!t.door || t.p === 'BlastDoor') return false; if (!remote(w, a, t)) return no(out(w, t, 'ai') ? 'Your line to it has been cut.' : 'You cannot reach that from here.'); if (t.powered === false) return no('It has no power.');
  if (v === 'ai:open') { if (t.welded) return no('It is welded shut.'); if (t.bolt) return no('It is bolted.'); if (t.door.state === DOOR.closed) openDoor(w, t); else if (t.door.state === DOOR.open) closeDoor(w, t); else return false; w.log(a.id, `worked the ${t.def.name} from afar`); return true; }
  if (v === 'ai:bolt') { const down = !t.bolt; if (!bolt(w, t, down)) return no('The bolts do not answer.'); w.log(a.id, `${down ? 'bolted' : 'unbolted'} the ${t.def.name}`); return true; }
  if (v === 'ai:shock') { t.live = !t.live; w.touch(t); w.sound('sparks', t.x, t.y, 0.4, 6); w.log(a.id, `${t.live ? 'electrified' : 'made safe'} the ${t.def.name}`); return true; } return false;
}
/** Moves the view: to a spot, to somebody on camera, or home to the core. */
export function moveEye(w: World, a: Ent, it: { x?: number; y?: number; who?: string }): boolean {
  const b = a.body!; if (!b.eye || flat(a)) return false; let x = Number(it.x), y = Number(it.y);
  if (it.who) { const e = [...w.bodies].map((i) => w.get(i)!).find((q) => q.body!.name === it.who); if (!e || e.body!.inside || !onCamera(w, e.x, e.y)) { w.tell(a.id, 'They are not on any camera.'); return false; } x = e.x; y = e.y; } else if (!Number.isFinite(x) || !Number.isFinite(y)) { x = a.x; y = a.y; }
  b.eye = { x: Math.max(1, Math.min(w.w - 1, x)), y: Math.max(1, Math.min(w.h - 1, y)) }; return true;
}
