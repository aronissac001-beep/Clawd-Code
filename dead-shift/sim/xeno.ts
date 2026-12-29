// Hostile cyborgs: a mothership with a core that turns the dead into more of them, extractors that
// make its crystals out of the station's power, and the strays that drift in from wrecks with laws
// nobody has checked in years. Numbers from SS14's xenoborg rule and derelict events; words are ours.
import data from '../content/ours/xeno.json' with { type: 'json' };
import looks from '../content/ours/looks.json' with { type: 'json' };
import { explode } from './blast.ts';
import { mix } from './gas.ts';
import { IS_DEAD, begin, die, wounds } from './life.ts';
import { TICK_RATE } from './move.ts';
import { CHASSIS, choose, ionLaw, startLaws } from './silicon.ts';
import { endow } from './gifts.ts';
import { letGo } from './systems.ts';
import type { Craft } from './ops.ts';
import { bolt, onBoat, sail } from './ops.ts';
import type { Round, Side } from './round.ts';
import type { Eid, Ent, Look, World } from './world.ts';

const X = data.extractor;
// Looked up when asked for: these files need one another, and the order they load in differs between Node and the browser.
const kinds = () => Object.keys(CHASSIS).filter((k) => CHASSIS[k].foe === 'xeno');
export interface Hive extends Craft { core: Eid; crystals: number; steel: number; /** What the next body becomes. */ next: string; made: number; most: number; rigs: Set<Eid>; forced: boolean; quiet: boolean; lost: boolean }
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));
/** Which side a machine was built for, if it was not the station's. */
export const maker = (e: Ent): string => CHASSIS[e.body?.chassis ?? '']?.foe ?? '';
export const isXeno = (e: Ent) => maker(e) === 'xeno';
const bodies = (w: World) => [...w.bodies].map((i) => w.get(i)!);
const up = (w: World) => bodies(w).filter((e) => isXeno(e) && e.body!.life.state !== IS_DEAD);
const crew = (w: World) => w.crew().filter((e) => e.body!.life.state !== IS_DEAD && !e.body!.chassis && !e.body!.life.zombie).length;

// ---- arriving ----------------------------------------------------------------------------------
/** The ship is the unmarked shuttle with its insides changed: a core where the bomb was, and two chargers. */
export function hive(r: Round): boolean {
  const w = r.w, m = w.map.raid; if (!m || r.raid || r.hive || r.loot) return false; const picks = r.choose(data.team.length, 'xenoborgs'); let at: [number, number] | null = null; const pads: [number, number][] = [];
  for (const e of [...w.ents.values()]) { if (e.holder || !onBoat(w, e)) continue; if (e.p === 'NuclearBomb') { at = [e.x, e.y]; w.nukes.delete(e.id); w.remove(e); } else if (/^SuitStorage/.test(e.p)) { for (const i of [...(e.items ?? [])]) { const q = w.get(i); if (q) w.remove(q); } pads.push([e.x, e.y]); w.remove(e); } else if (/^(NukeCodePaper|Medkit)/.test(e.p)) { if (/^Med/.test(e.p)) pads.push([e.x, e.y]); for (const i of [...(e.items ?? [])]) { const q = w.get(i); if (q) w.remove(q); } w.remove(e); } }
  if (!at) return false; const core = w.create('MothershipCore', ...at); for (const p of pads) w.create('BorgCharger', ...p);
  r.hive = { core: core.id, crystals: data.crystals, steel: data.steel, next: data.team[1], made: 0, most: 0, rigs: new Set(), forced: false, quiet: false, lost: false, boat: 'away', due: 0, hold: 0 };
  const deck = m.cells.filter((k) => w.map.area[k] === m.area && !w.wall[k] && ![...w.on(k % w.w, Math.floor(k / w.w))].some((i) => { const e = w.get(i)!; return e.body || (!e.def.item && !e.def.seat); }));
  data.team.forEach((kind, i) => { const k = deck.splice(r.rng.int(deck.length), 1)[0], e = build(r, kind, (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5); w.happenings.push({ k: 'draft', from: picks[i]?.id ?? 0, to: e.id }); }); r.hive.made = 0;
  bolt(w, 'shut'); r.moment('Something without a crew came out of the dark.', true); return true;
}
const plain = (r: Round): Look => ({ body: 'm', skin: r.rng.pick(looks.skin), hair: '', hairColor: '', beard: '', eyes: '' });
export function shell(r: Round, kind: string, name: string, job: string, x: number, y: number): Ent { const w = r.w, e = w.spawnBody(name, 'Borg', plain(r), x, y), b = e.body!; b.guest = true; choose(w, e, kind, true); b.job = job; return e; }
/** One more of them. */
function build(r: Round, kind: string, x: number, y: number): Ent {
  const w = r.w, used = new Set(bodies(w).map((e) => e.body!.name)); let name = ''; do name = `${CHASSIS[kind].name} ${100 + r.rng.int(900)}`; while (used.has(name));
  const e = shell(r, kind, name, 'Xenoborg', x, y); e.body!.laws = data.laws.map((l) => ({ ...l })); r.join(e, 'xeno' as Side, true); if (kind === 'xenoborg_stealth') endow(w, e, 'xeno', ['cloak'], data.cloak.most, data.cloak.gain); r.hive!.made++; r.hive!.quiet = false; return e;
}

// ---- the core ----------------------------------------------------------------------------------
const ofHive = (w: World, a: Ent) => w.round?.teams.get(a.id)?.k === 'xeno';
/** Tapping it with steel or crystals feeds it; anything else opens its panel. It ignores everybody who is not one of its own. */
export function useCore(w: World, a: Ent, t: Ent, held?: Ent): boolean | null {
  if (t.p !== 'MothershipCore') return null; const h = w.round?.hive; if (!h || !ofHive(w, a)) { if (held) return null; w.tell(a.id, 'It hums, and pays you no attention at all.'); return true; }
  const what = /^SheetSteel/.test(held?.p ?? '') ? 'steel' as const : /^MaterialXenoborgCrystal/.test(held?.p ?? '') ? 'crystals' as const : ''; if (what) { if (held!.fixed) { w.tell(a.id, 'That is part of you.', 'warn'); return false; } const n = held!.count ?? held!.def.stack?.count ?? 1; h[what] += n; w.remove(held!); a.body!.invVer++; a.body!.lookVer++; w.sound('mag_in', t.x, t.y, 0.7, 7); w.tell(a.id, `The core takes ${n} ${what === 'steel' ? 'steel' : n === 1 ? 'crystal' : 'crystals'}.`); w.touch(t); return true; }
  if (held?.def.tool?.includes('Welding') && held.on && t.hurt) return begin(w, a, 'Mending the core', data.heal, () => { t.hurt = 0; w.touch(t); w.sound('welder', t.x, t.y, 0.6); w.log(a.id, 'mended the core'); }, t.id, 'welder');
  a.body!.ui = t.id; w.sound('beep', t.x, t.y, 0.3, 4); return true;
}
export function corePanel(w: World, t: Ent, a?: Ent): object | null {
  if (t.p !== 'MothershipCore') return null; const h = w.round?.hive; if (!h || !a || !ofHive(w, a)) return { kind: 'core', no: 1 }; const n = t.def.hp!.n;
  return { kind: 'core', c: h.crystals, s: h.steel, next: h.next, hp: Math.max(0, Math.round((1 - (t.hurt ?? 0) / n) * 100)), kinds: kinds().map((k) => [k, CHASSIS[k].name, CHASSIS[k].does]), cost: [data.shell.crystals, X.steel], rigs: h.rigs.size, l: bodies(w).filter(isXeno).filter((e) => !e.body!.ash).map((e) => [e.body!.name, w.areaAt(e.x, e.y)?.name ?? 'Outside', e.body!.life.state === IS_DEAD ? 2 : e.body!.life.state ? 1 : 0, Math.max(0, Math.round((1 - wounds(e) / CHASSIS[e.body!.chassis!].dead!) * 100))]) };
}
export function coreRun(w: World, a: Ent, t: Ent, what: string, s: string): boolean | null {
  if (t.p !== 'MothershipCore') return null; const h = w.round?.hive; if (!h || !ofHive(w, a)) return false; const no = (x: string) => { w.tell(a.id, x, 'warn'); w.sound('deny', t.x, t.y, 0.4, 4); return false; };
  if (what === 'kind') { if (!kinds().includes(s)) return false; h.next = s; w.touch(t); w.sound('click', t.x, t.y, 0.3, 3); return true; }
  if (what === 'rig') { if (h.steel < X.steel) return no(`An extractor takes ${X.steel} steel.`); return begin(w, a, 'Printing an extractor', X.sec, () => { if (h.steel < X.steel) return; h.steel -= X.steel; const e = w.create('XenoborgExtractor', a.x, a.y); e.charge = 0; h.rigs.add(e.id); w.sound('machine_done', t.x, t.y, 0.7, 8); w.touch(t); w.tell(a.id, 'Pull it onto a high-voltage cable aboard the station and let go.'); }, t.id); }
  if (what === 'take') { if (h.crystals < 1) return no('There are no crystals left.'); h.crystals--; const e = w.create('MaterialXenoborgCrystal', a.x, a.y); e.count = 1; w.touch(t); return true; }
  return false;
}
/** Somebody being dragged who could go in. */
export function morsel(w: World, a: Ent, t: Ent): Ent | null { if (t.p !== 'MothershipCore' || !ofHive(w, a)) return null; const v = w.get(a.body!.pulling), b = v?.body; return v && b && !b.beast && !b.chassis && !b.ash && !b.bones ? v : null; }
export function convert(w: World, a: Ent, t: Ent): boolean {
  const r = w.round, h = r?.hive, v = morsel(w, a, t), no = (s: string) => { w.tell(a.id, s, 'warn'); return false; }; if (!r || !h) return false; if (!v) return no('Drag a body over first.'); const b = v.body!; if (b.life.state !== IS_DEAD) return no('It only takes the dead.'); if (h.crystals < data.shell.crystals) return no('There are no crystals for another shell.');
  w.sound('hum', t.x, t.y, 0.7, 9); return begin(w, a, `Putting ${b.name} in the core`, data.shell.sec, () => {
    if (b.life.state !== IS_DEAD || b.ash || h.crystals < data.shell.crystals || Math.hypot(v.x - t.x, v.y - t.y) > 3) return; h.crystals -= data.shell.crystals; letGo(w, a); const { x, y } = v;
    for (const i of [...b.hands, ...Object.values(b.slots)]) { const it = w.get(i); if (it) w.toFloor(it, x, y); } b.ash = true; b.inside = -1; b.lookVer++; b.invVer++; b.life.zombie = undefined;
    const e = build(r, h.next, x, y); r.leave(v.id); w.happenings.push({ k: 'draft', from: v.id, to: e.id }); w.sound('machine_done', x, y, 0.9, 10); w.touch(t); w.log(a.id, `turned ${b.name} into ${e.body!.name}`); r.count('converted', a.id); r.moment(`${b.name} was made into ${e.body!.name}.`, true);
  }, t.id);
}
/** Without it they are only metal. Called as it comes apart. */
export function coreLost(w: World, t: Ent, by?: Ent) {
  if (t.p === 'XenoborgExtractor') { const h = w.round?.hive; h?.rigs.delete(t.id); if (t.def.bomb) explode(w, t.x, t.y, t.def.bomb, by); return; }
  if (t.p !== 'MothershipCore') return; const r = w.round, h = r?.hive, k = w.at(Math.floor(t.x), Math.floor(t.y)); w.gas.add(k, mix(1000, { CarbonDioxide: data.gas.moles }, data.gas.temp), Infinity); if (t.def.bomb) explode(w, t.x, t.y, t.def.bomb, by);
  if (!r || !h || h.lost) return; h.lost = true; for (const e of up(w)) { w.sound('sparks', e.x, e.y, 0.8, 8); die(w, e); } w.announce('Long-range scan', data.say.core, 'info', 'hiveOver'); r.moment(by?.body ? `${by.body.name} destroyed the mothership core.` : 'The mothership core was destroyed.', true); if (by?.body) r.count('cores', by.id);
}

// ---- what drives it ----------------------------------------------------------------------------
/** Extractors that stand on a cable aboard the station, for the grid: it asks what they want and says what they got. */
export function rigs(w: World): Ent[] { const h = w.round?.hive; if (!h?.rigs.size) return []; return [...h.rigs].map((i) => w.get(i)).filter((e): e is Ent => !!e && !e.pulledBy && !onBoat(w, e)); }
export const RIG_DRAW = X.draw;
export function rigGets(w: World, e: Ent, f: number) {
  const on = f > 0.02; if (!!e.on !== on) { e.on = on; w.touch(e); if (on) w.sound('machine_start', e.x, e.y, 0.5, 8); } if (!on) return; e.charge = (e.charge ?? 0) + X.draw * f * X.keep; if (w.tick % (TICK_RATE * 4) < TICK_RATE) w.sound('hum', e.x, e.y, 0.35, 7);
  if (e.charge < X.full) return; e.charge -= X.full; const near = [...w.near(e.x, e.y, 1.2)].find((q) => /^MaterialXenoborgCrystal/.test(q.p) && !q.holder && (q.count ?? 1) < 10); if (near) { near.count = (near.count ?? 1) + 1; w.touch(near); } else { const c = w.create('MaterialXenoborgCrystal', e.x, e.y + 0.6); c.count = 1; } w.sound('ding', e.x, e.y, 0.4, 6);
}
/** Once a second. */
export function hiveTick(r: Round) {
  const h = r.hive, w = r.w; if (!h) return; if (h.due) sail(r, h, ['The mothership tied up at the ', 'The mothership cast off.']); if (h.lost) return;
  const n = up(w).length; h.most = Math.max(h.most, n); if (Math.floor(r.now) % data.check) return;
  if (!n && !h.quiet) { h.quiet = true; w.announce('Long-range scan', data.say.fallen, 'info', 'hiveQuiet'); r.moment('The last of the xenoborgs was shut down.', true); }
  const men = crew(w); if (!h.forced && n && n / (n + men) > data.callAt && r.ship !== 'docked' && r.ship !== 'flight') { h.forced = true; if (!r.call('', '', { trip: data.trip, say: data.say.many, note: 'Head Office gave the station up and sent a shuttle.' })) r.moment('There were more machines than people.', true); }
}
export function hiveOutcome(r: Round): { head: string; text: string } {
  const h = r.hive!, w = r.w, n = up(w).length, men = crew(w), E = data.end, how = h.lost ? 'core' : !n ? 'none' : n < 5 || 4 * n < men ? 'crew' : 2 * n < men ? 'minor' : 1.5 * n < men ? 'even' : n < men ? 'borgs' : 'major', [head, text] = E[how as keyof typeof E]; return { head, text: `${text} At their most there were ${h.most} of them.` };
}
export const hiveOrders = data.say.orders;

// ---- out of a wreck ----------------------------------------------------------------------------
/** A cyborg nobody aboard built. Most follow the usual laws under three that make no sense; a few were made for war. */
export function derelict(r: Round, at: [number, number] | null, far: [number, number], own = false): boolean {
  const D = data.derelict, w = r.w, g = r.rng, good = !!at && g.chance(D.ordinary), kind = good ? g.weighted(Object.entries(D.kinds), (q) => q[1])[0] : 'synd_sec', name = `${g.pick(['Old', 'Lost', 'Rusted', 'Stray', 'Forgotten', 'Late'])} ${g.pick(['Lantern', 'Anvil', 'Kettle', 'Bishop', 'Compass', 'Harrow', 'Piston', 'Magpie'])}`;
  const e = shell(r, kind, name, good ? 'Derelict' : 'Assault', ...(good ? at! : far)), b = e.body!; b.worn = true; b.laws = [...Array.from({ length: D.ion }, () => ionLaw(w, g)), ...(good ? startLaws() : data.assaultLaws.map((l) => ({ ...l })))]; b.lookVer++;
  if (!good) r.join(e, 'stray' as Side, true); w.happenings.push({ k: 'draft', from: own ? r.choose(1, 'derelict')[0]?.id ?? 0 : 0, to: e.id }, { k: 'offer', kind: 'derelict' }); r.moment(good ? `${name}, a cyborg from a wreck, found the station.` : `${name} came out of a wreck, armed.`, true); return true;
}
export const strayText = (good: boolean) => (good ? data.say.derelict : data.say.assault);
