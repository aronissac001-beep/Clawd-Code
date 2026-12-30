// Wire panels. Each kind of machine has its own loom, laid afresh every round: SS14's actions behind colours and
// letters nobody can read in advance. All a wire does is change the machine's own state, so everything that
// opens, bolts, shocks or sells goes on working through the same rules as before.
import { toolsOf } from './handy.ts';
import looms from '../content/generated/wires.json' with { type: 'json' };
import { goOff, prime } from './blast.ts';
import { jolt } from './combat.ts';
import { TICK_RATE } from './move.ts';
import { DOOR, type Ent, type World } from './world.ts';
import { doorOccupied, scatter } from './systems.ts';
import { begin, hurtBody } from './life.ts';
import { Rng } from './rng.ts';
import { setAlarm } from './power.ts';
import { frontOf } from './machines.ts';

const LOOMS = looms as Record<string, string[]>;
export const COLOURS: Record<string, string> = { red: '#d8342c', blue: '#3a6fe0', green: '#3aa83e', orange: '#ee8a1d', brown: '#8a5a33', gold: '#d8b23a', gray: '#8d9099', cyan: '#35c4cf', navy: '#2a3a78', purple: '#8a48c8', pink: '#ee8ec0', fuchsia: '#e034b8' };
const LETTERS = [...'αβγδεζηθικλμνξοπρστυφχψω'];
export interface Wire { c: string; l: string; a: string }
export interface Loom { open: boolean; cut: number[]; till: Record<string, number> }

/** What is behind each colour on this kind of machine, this round. */
export function loomOf(w: World, layout: string): Wire[] {
  let l = w.looms.get(layout); if (l) return l;
  let h = w.seed ^ 0x51ed; for (const c of layout) h = Math.imul(h ^ c.charCodeAt(0), 16777619); const r = new Rng(h >>> 0), acts = r.shuffle([...LOOMS[layout]]), cs = r.shuffle(Object.keys(COLOURS)), ls = r.shuffle([...LETTERS]);
  l = acts.map((a, i) => ({ c: cs[i % cs.length], l: ls[i % ls.length], a })); w.looms.set(layout, l); return l;
}
const layoutOf = (e: Ent) => (e.def.wires && LOOMS[e.def.wires] ? e.def.wires : undefined);
const which = (w: World, e: Ent, a: string) => (layoutOf(e) ? loomOf(w, e.def.wires!) : []).map((q, i) => ({ a: q.a, i })).filter((q) => q.a.split(':')[0] === a);
const cutOf = (w: World, e: Ent, a: string) => (e.loom ? which(w, e, a).filter((q) => e.loom!.cut.includes(q.i)).length : 0);
const pulsed = (w: World, e: Ent, a: string) => !!e.loom && (e.loom.till[a] ?? 0) > w.tick;
/** Is this part of the machine switched off, by a cut or for a while by a pulse? */
export const out = (w: World, e: Ent, a: string) => !!e.loom && (pulsed(w, e, a) || cutOf(w, e, a) > 0);
/** Every power wire cut, or one of them pulsed. */
export const unplugged = (w: World, e: Ent) => !!e.loom && (pulsed(w, e, 'power') || (cutOf(w, e, 'power') > 0 && cutOf(w, e, 'power') === which(w, e, 'power').length));
/** A door with some of its power wires cut, but not all of them, has its casing live. */
export const electric = (w: World, e: Ent) => (!!e.live && !!e.door && e.powered !== false) || !!e.loom && !!e.door && e.powered !== false && cutOf(w, e, 'power') > 0 && cutOf(w, e, 'power') < which(w, e, 'power').length;
export const panelOpen = (e: Ent) => !!e.loom?.open;

/** A tool on a panel. Null when it has no business there. */
export function workPanel(w: World, a: Ent, it: Ent, t: Ent): boolean | null {
  const id = layoutOf(t); if ((!id && !t.def.panel) || t.def.item) return null; const q = toolsOf(it);
  if (q.includes('Screwing')) return begin(w, a, `${t.loom?.open ? 'Closing' : 'Opening'} the panel`, 1, () => { t.loom ??= { open: false, cut: [], till: {} }; t.loom.open = !t.loom.open; w.hacked.add(t.id); w.touch(t); w.sound('screwdriver', t.x, t.y, 0.5, 6); w.tell(a.id, t.loom.open ? (id ? 'The panel is open. Wirecutters and a multitool work on the wires.' : 'The panel is open. A crowbar takes it apart from here.') : 'You screw the panel shut.'); w.log(a.id, `${t.loom.open ? 'opened' : 'closed'} the panel of the ${t.def.name}`); }, t.id, 'screwdriver');
  if (id && t.loom?.open && (q.includes('Cutting') || q.includes('Pulsing'))) { a.body!.ui = t.id; a.body!.wiring = t.id; return true; } return null;
}
const lamp = (w: World, t: Ent, a: string, label: string, colour: string): [string, string, string] | null => (which(w, t, a).length ? [label, colour, pulsed(w, t, a) ? 'blink' : cutOf(w, t, a) ? 'off' : 'on'] : null);
export function wirePanel(w: World, t: Ent): object | null {
  const id = layoutOf(t); if (!id || !t.loom?.open) return null; const on = t.powered !== false;
  const lamps = [[`POWR`, 'red', !on ? 'off' : cutOf(w, t, 'power') || pulsed(w, t, 'power') ? 'blink' : 'on'], t.door ? ['BOLT', 'red', cutOf(w, t, 'boltlight') || !on ? 'off' : t.bolt === 'shut' ? 'on' : 'off'] : null, lamp(w, t, 'timing', 'TIME', 'orange'), lamp(w, t, 'safety', 'SAFE', 'red'), lamp(w, t, 'log', 'LOG', 'blue'), lamp(w, t, 'access', 'ACC', 'green'), lamp(w, t, 'contraband', 'MNGR', 'green'), lamp(w, t, 'eject', 'EJCT', 'red'), lamp(w, t, 'panic', 'PANC', 'red'), lamp(w, t, 'vision', 'EYE', 'cyan'), lamp(w, t, 'ai', 'AI', 'cyan')].filter(Boolean);
  // Never what a wire does: finding that out is the game.
  return { kind: 'wires', lamps, wires: loomOf(w, id).map((q, i) => [q.c, q.l, t.loom!.cut.includes(i)]) };
}
export function wireRun(w: World, a: Ent, t: Ent, what: string): boolean | null {
  const m = /^(cut|mend|pulse):(\d+)$/.exec(what), id = layoutOf(t); if (!m) return null; if (!id || !t.loom?.open) return false; const l = loomOf(w, id), i = +m[2], q = l[i], it = w.get(a.body!.hands[a.body!.active]); if (!q) return false; const need = m[1] === 'pulse' ? 'Pulsing' : 'Cutting';
  if (!toolsOf(it).includes(need)) { w.tell(a.id, m[1] === 'pulse' ? 'You need a multitool in your hand.' : 'You need wirecutters in your hand.', 'warn'); return false; }
  const cut = t.loom.cut.includes(i); if ((m[1] === 'mend') !== cut) return false; const [act, sec] = [q.a.split(':')[0], Number(q.a.split(':')[1] ?? 30)], live = t.powered !== false;
  w.sound(m[1] === 'pulse' ? 'multitool' : 'wirecutter', t.x, t.y, 0.5, 6); w.log(a.id, `${m[1] === 'pulse' ? 'pulsed' : m[1] === 'cut' ? 'cut' : 'mended'} the ${q.c} wire of the ${t.def.name}`);
  // Touching a live power wire with bare hands. The cut does not go through if it bites.
  if (act === 'power' && live && jolt(w, a, 1, t)) return true;
  if (m[1] === 'cut') t.loom.cut.push(i); else if (m[1] === 'mend') t.loom.cut.splice(t.loom.cut.indexOf(i), 1); w.hacked.add(t.id);
  if (m[1] === 'pulse') { if (/^(power|timing|safety|access|contraband|panic|speech|listen)$/.test(act)) t.loom.till[act] = w.ticks(sec); }
  if (act === 'bolt' && t.door) { if (m[1] === 'cut' ? live && !t.bolt : m[1] === 'pulse' && (live || !t.bolt)) bolt(w, t, m[1] === 'cut' || !t.bolt); }
  if (act === 'contraband') smuggle(w, t); if (act === 'eject' && m[1] === 'pulse') spit(w, t, false); if (act === 'panic' && m[1] !== 'mend') setAlarm(w, w.map.area[frontOf(w, t)], 2);
  if (/^(activate|delay|proceed|boom|anchor)$/.test(act)) tamper(w, a, t, act, m[1]);
  if (act === 'power') w.rewire = true; w.touch(t); return true;
}
/** The insides of a bomb with a clock. One wire stops it, one lets go of the floor, two change the time, and three are the end of you. */
function tamper(w: World, a: Ent, t: Ent, act: string, how: string) {
  const f = t.fuse; if (how === 'mend') return; if (act === 'boom') { if (f) goOff(w, t, a.id); else if (how === 'cut') { t.dud = true; w.tell(a.id, 'Something in there gives up for good.'); } return; }
  if (act === 'activate') { if (how === 'cut') { if (f) { t.fuse = undefined; w.fuses.delete(t.id); t.dud = true; t.on = false; w.sound('machine_done', t.x, t.y, 0.8, 12); w.tell(a.id, 'The clock stops.'); w.log(a.id, `made a ${t.def.name} safe`); w.round?.count('defused', a.id); w.round?.moment(`${a.body!.name} took a bomb apart with its clock running.`, true); } } else if (f && !t.lit) { t.lit = true; f.at += 600; w.tell(a.id, 'The clock jumps up by thirty seconds.'); } else if (!f && !t.dud) prime(w, t, a, t.mode || t.def.fuse?.options?.[0]); return; }
  if (act === 'anchor') { t.still = false; w.tell(a.id, 'It comes loose from the floor. It could be dragged now.'); return; } if (!f) return;
  if (act === 'delay' && how === 'pulse' && (t.level ?? 0) < 2) { t.level = (t.level ?? 0) + 1; f.at += 600; w.tell(a.id, 'The clock jumps up by thirty seconds.'); } if (act === 'proceed') { f.at = Math.max(w.ticks(3), f.at - 300); w.tell(a.id, 'The clock jumps down by fifteen seconds.', 'warn'); }
}
/** Bolts go up or down. A door whose bolt wire is cut cannot lift them. */
/** Drops or raises the bolts. */
export function bolt(w: World, t: Ent, down: boolean): boolean {
  if (t.door && t.bolt === 'open' && t.jam && !down && !(t.loom && cutOf(w, t, 'bolt') > 0)) { t.bolt = t.jam = undefined; t.door.until = w.ticks(1); w.sound('bolts_up', t.x, t.y, 0.7, 9); w.touch(t); return true; }
  if (!t.door || t.bolt === 'open' || (!down && t.loom && cutOf(w, t, 'bolt') > 0) || (t.bolt === 'shut') === down) return false; if (down && t.door.state === DOOR.open) { t.bolt = 'open'; t.jam = true; } /* SS14: bolts hold a door the way it is, open or shut */ else t.bolt = down ? 'shut' : undefined; w.sound(down ? 'bolts_down' : 'bolts_up', t.x, t.y, 0.7, 9); w.touch(t); return true;
}
function smuggle(w: World, t: Ent) { const more = t.def.vending?.banned; if (!more || !t.stock) return; t.hidden ??= { ...more }; const on = out(w, t, 'contraband'); for (const k of Object.keys(more)) if (on) { if (k in t.hidden) { t.stock[k] = t.hidden[k]; delete t.hidden[k]; } } else if (k in t.stock) { t.hidden[k] = t.stock[k]; delete t.stock[k]; } }
const asideOf = (w: World, t: Ent): [number, number] => { const k = frontOf(w, t); return [(k % w.w) + 0.5, Math.floor(k / w.w) + 0.5]; };
function spit(w: World, t: Ent, hard: boolean) { if (!t.stock || t.powered === false) return; const l = Object.keys(t.stock).filter((k) => t.stock![k] > 0); if (!l.length) return; const k = w.rng.pick(l); t.stock[k]--; const e = w.create(k, t.x, t.y); w.toFloor(e, ...scatter(w, ...asideOf(w, t))); if (hard) w.sound('vend', t.x, t.y, 0.7); w.touch(t); }

/** Once a second: pulses run out, live casings and spitting machines do what they do. */
export function wireTick(w: World) {
  if (w.tick % TICK_RATE !== 7) return; for (const id of w.hacked) {
    const t = w.get(id); if (!t?.loom) { w.hacked.delete(id); continue; } for (const [k, v] of Object.entries(t.loom.till)) if (v <= w.tick) { delete t.loom.till[k]; if (k === 'contraband') smuggle(w, t); if (k === 'power') w.rewire = true; w.touch(t); }
    if (cutOf(w, t, 'eject') && w.rng.chance(0.2)) spit(w, t, true); if (!t.loom.open && !t.loom.cut.length && !Object.keys(t.loom.till).length) w.hacked.delete(id);
  }
}
/** A door with its safety off closes on whoever is standing in it. SS14: 15 blunt and two seconds on the floor. */
export function crush(w: World, d: Ent): boolean {
  if (!d.loom || !out(w, d, 'safety') || !doorOccupied(w, d)) return false;
  for (const e of [...w.near(d.x, d.y, 1)]) if (e.body && Math.abs(e.x - d.x) < 0.8 && Math.abs(e.y - d.y) < 0.8) { hurtBody(w, e, { Blunt: 15 }, {}); w.fall(e, 2); w.sound('metal_hit', d.x, d.y, 0.9, 12); w.tell(e.id, 'The door closes on you!', 'warn'); } return true;
}
