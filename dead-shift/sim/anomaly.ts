// Anomalies: how they grow, pulse, decay and go off, what a scanner says about one, and the particles
// that steer them. The numbers are SS14's (AnomalyComponent and each kind's own component).
import { clearLine } from './actions.ts';
import { explode, pulse as emp } from './blast.ts';
import { PROTOS } from './content.ts';
import { hurtTile } from './combat.ts';
import { mix } from './gas.ts';
import { begin, hurtBody, setAlight } from './life.ts';
import { TICK_RATE } from './move.ts';
import { knockDown, scatter } from './systems.ts';
import type { Eid, Ent, World } from './world.ts';

export const PARTICLES = ['Delta', 'Epsilon', 'Zeta', 'Sigma'] as const;
/** What each particle does to it, in order: raises severity, upsets it, weakens it, does something odd. */
export interface Anomaly { stab: number; sev: number; hp: number; parts: string[]; next: number; boom: number; vessel: Eid; hidden: number }
const KINDS = ['AnomalyPyroclastic', 'AnomalyGravity', 'AnomalyElectricity', 'AnomalyBluespace', 'AnomalyIce', 'AnomalyRockIron'];
/** The one waiting in the lab when the shift starts neither freezes nor cooks the room before anybody has found the scanner. */
export const MILD = KINDS.filter((k) => !/Pyro|Ice/.test(k));
const SLOW = /Rock/, clamp = (v: number) => Math.max(0, Math.min(1, v)), lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const CORE_LIFE = 600;

export function spawnAnomaly(w: World, x: number, y: number, kind = w.rng.pick(KINDS)): Ent {
  const e = w.create(kind, x, y); e.anom = { stab: w.rng.range(0.4, 0.6), sev: w.rng.range(0.1, 0.5), hp: 1, parts: w.rng.shuffle([...PARTICLES]), next: 0, boom: 0, vessel: 0, hidden: w.rng.int(3) };
  again(w, e); w.anomalies.add(e.id); w.sound('ftl_end', x, y, 0.6, 12); return e;
}
/** Somewhere in the public part of the station with room for one. */
export function anywhere(w: World): [number, number] | null {
  for (let i = 0; i < 80; i++) { const x = 2 + w.rng.int(w.w - 4), y = 2 + w.rng.int(w.h - 4), k = w.at(x, y), a = w.map.areas[w.map.area[k] - 1]; if (a && !/^(rock|tank|supplyShuttle|evacShuttle|arrivalsShuttle|raider|pod|space|engine|crystal|solar|yard)/.test(a.id) && w.floor[k] && !w.blocked(x, y) && !w.doorAt(x, y)) return [x + 0.5, y + 0.5]; } return null;
}
const again = (w: World, e: Ent) => { const a = e.anom!, [lo, hi] = SLOW.test(e.p) ? [180, 300] : [120, 240]; a.next = w.seconds + (lo + (hi - lo) * clamp((a.stab - 0.5) / 0.5)) * w.rng.range(0.9, 1.1); };
export const pointsOf = (a: Anomaly) => Math.floor(60 * (1 / (1 + Math.exp(-7 * (a.sev - 0.5)))) * (a.stab > 0.5 ? 1.5 : 1) * (1.5 ** a.hp - 0.5)) + 10;
export const moodOf = (a: Anomaly) => (a.stab < 0.15 ? 'decaying' : a.stab > 0.5 ? 'growing' : 'stable');
function sever(w: World, e: Ent, n: number) { const a = e.anom!; if (a.sev + n >= 1 && !a.boom) { a.boom = w.seconds + (e.p === 'AnomalyGravity' ? 15 : 10); w.sound('alarm', e.x, e.y, 1, 20); w.log(0, `${e.p} began to go critical`); e.on = true; w.touch(e); } a.sev = clamp(a.sev + n); }

/** One particle arriving. The same particle can be the cure for one anomaly and the end of another. */
export function struck(w: World, e: Ent, part: string, by?: Ent) {
  const a = e.anom!, v = (n: number) => n * w.rng.range(0.8, 1.2), i = a.parts.indexOf(part); w.sound('sear', e.x, e.y, 0.5, 8);
  if (i === 1) a.stab = clamp(a.stab + v(0.04)); if (i === 0 || i === 3) sever(w, e, v(0.025)); if (i === 2) { a.stab = clamp(a.stab - v(0.1)); a.hp -= v(0.05); if (a.hp < 0) end(w, e, false, by); }
}
/** Bare hands and blunt instruments. */
export function touchAnomaly(w: World, a: Ent, t: Ent, held?: Ent): boolean {
  if (held?.def.probe === 'anomaly') return begin(w, a, `Scanning the anomaly`, 5, () => { held.link = t.id; a.body!.ui = t.id; a.body!.scan = t.id; w.sound('scanner', t.x, t.y, 0.6, 6); w.round?.count('scans', a.id); w.log(a.id, 'scanned an anomaly'); }, t.id);
  w.tell(a.id, 'It burns to touch.', 'warn'); hurtBody(w, a, { [/Pyro/.test(t.p) ? 'Heat' : /Ice/.test(t.p) ? 'Cold' : /Electric/.test(t.p) ? 'Shock' : 'Radiation']: 10 }); if (/Bluespace/.test(t.p)) blink(w, a, 10); return true;
}
/** Hands a scan over to a vessel, which turns it into research points. */
export function vessel(w: World, a: Ent, t: Ent, held?: Ent): boolean | null {
  if (!/^MachineAnomalyVessel/.test(t.p)) return null; const no = (s: string) => { w.sound('deny', t.x, t.y, 0.4); w.tell(a.id, s, 'warn'); return false; }, have = w.get(t.link ?? 0)?.anom;
  if (held?.def.probe !== 'anomaly') { a.body!.ui = t.id; return true; } if (t.powered === false) return no('It has no power.'); if (have) return no('It is already following an anomaly.'); const q = w.get(held.link ?? 0); if (!q?.anom) return no('The scanner has no anomaly in it. Scan one first.'); if (w.get(q.anom.vessel)) return no('Another vessel has that one.');
  t.link = q.id; q.anom.vessel = t.id; w.sound('mag_in', t.x, t.y, 0.7, 8); w.tell(a.id, 'The vessel takes the scan and begins to hum.'); w.log(a.id, 'tuned a vessel to an anomaly'); w.round?.count('vessels', a.id); w.touch(t); return true;
}
export function anomalyPanel(w: World, e: Ent, a?: Ent): object | null {
  if (e.anom) { if (!a || a.body!.scan !== e.id) return { kind: 'text', text: 'It would take a scanner to say anything sensible about this.' }; const q = e.anom, hide = (n: number, s: string) => (q.hidden === n ? '' : s); return { kind: 'anomaly', mood: hide(1, moodOf(q)), sev: q.hidden === 2 ? -1 : Math.round(q.sev * 100), pts: pointsOf(q), boom: q.boom ? Math.max(0, Math.ceil(q.boom - w.seconds)) : 0, parts: q.parts, linked: !!w.get(q.vessel) }; }
  if (/^MachineAnomalyVessel/.test(e.p)) { const q = w.get(e.link ?? 0)?.anom; return { kind: 'vessel', power: e.powered !== false, on: !!q, mood: q ? moodOf(q) : '', pts: q ? pointsOf(q) : 0 }; }
  if (e.p === 'MachineAPE') return { kind: 'ape', power: e.powered !== false, mode: e.particle || 'Delta', on: e.on === true, target: !!aimAt(w, e) }; return null;
}
/** An emitter turns to whatever anomaly it can see. */
const aimAt = (w: World, e: Ent) => [...w.anomalies].map((i) => w.get(i)!).filter((q) => q && Math.hypot(q.x - e.x, q.y - e.y) < 12 && clearLine(w, e.x, e.y, q.x, q.y)).sort((p, q) => Math.hypot(p.x - e.x, p.y - e.y) - Math.hypot(q.x - e.x, q.y - e.y))[0];
export function anomalyRun(w: World, a: Ent, t: Ent, what: string): boolean | null {
  if (t.p !== 'MachineAPE') return null; const no = (s: string) => { w.sound('deny', t.x, t.y, 0.4); w.tell(a.id, s, 'warn'); return false; }; if (t.powered === false) return no('It has no power.'); if (!w.opens(a, t, [['Research']])) return no('Access denied.');
  if ((PARTICLES as readonly string[]).includes(what)) { t.particle = what; w.sound('click', t.x, t.y, 0.5, 5); return true; }
  if (what === 'fire') { t.on = !t.on; w.sound('click', t.x, t.y, 0.5, 5); if (t.on) { w.apes.add(t.id); w.log(a.id, `set an emitter firing ${t.particle || 'Delta'} particles`); } w.touch(t); return true; } return false;
}

function around(w: World, e: Ent, r: number) { return [...w.near(e.x, e.y, r)].filter((q) => q !== e && !q.holder && Math.hypot(q.x - e.x, q.y - e.y) <= r); }
/** Puts somebody or something down somewhere else nearby, if there is floor there. */
export function blink(w: World, e: Ent, r: number) { for (let i = 0; i < 30; i++) { const x = Math.floor(e.x + w.rng.range(-r, r)), y = Math.floor(e.y + w.rng.range(-r, r)); if (!w.inside(x, y) || !w.floor[w.at(x, y)] || w.blocked(x, y)) continue; w.sound('ftl_start', e.x, e.y, 0.5, 9); w.moveTo(e, x + 0.5, y + 0.5); w.sound('ftl_end', e.x, e.y, 0.5, 9); return true; } return false; }
export function hurl(w: World, e: Ent, r: number, force: number) {
  for (const q of around(w, e, r)) { const d = Math.max(0.2, Math.hypot(q.x - e.x, q.y - e.y)), ux = (q.x - e.x) / d, uy = (q.y - e.y) / d; if (q.body) { knockDown(w, q, 1.5); hurtBody(w, q, { Blunt: Math.round(force / 2) }); const x = q.x + ux, y = q.y + uy; if (!w.blocked(Math.floor(x), Math.floor(y)) && w.floor[w.at(Math.floor(x), Math.floor(y))]) w.moveTo(q, x, y); } else if (q.def.item) { q.fly = { vx: ux * force, vy: uy * force, left: 10 }; w.moving.add(q.id); } }
}
const spots = (w: World, e: Ent, n: number, lo: number, hi: number) => { const out: number[] = []; for (let i = 0; i < n * 8 && out.length < n; i++) { const g = w.rng.range(0, Math.PI * 2), d = w.rng.range(lo, hi), x = Math.floor(e.x + Math.cos(g) * d), y = Math.floor(e.y + Math.sin(g) * d); if (!w.inside(x, y)) continue; const k = w.at(x, y); if (w.floor[k] && !w.wall[k] && !w.blocked(x, y) && !w.doorAt(x, y) && !out.includes(k) && ![...w.on(x, y)].some((i) => w.get(i)?.body)) out.push(k); } return out; };
/** What a pulse does, and at full strength what the end does. */
function burst(w: World, e: Ent, last: boolean) {
  const a = e.anom!, sev = last ? 1 : a.sev, stab = last ? 1 : a.stab, k = w.at(Math.floor(e.x), Math.floor(e.y)); w.happenings.push({ k: 'boom', x: e.x, y: e.y, r: -(last ? 8 : 3) });
  if (/Pyro/.test(e.p)) { for (const q of around(w, e, 5 * stab * (last ? 2 : 1))) if (q.body && clearLine(w, e.x, e.y, q.x, q.y)) setAlight(w, q, 1 + Math.floor(sev / 0.15)); w.gas.ignite(k, 1000, 50, false); if (last) for (const s of [k, ...spots(w, e, 5, 0, 4)]) if (w.gas.open[s]) { w.gas.add(s, mix(2500, { Plasma: 30 }, 700), Infinity); w.gas.ignite(s, 1000, 50, false); } }
  else if (/Gravity/.test(e.p)) { hurl(w, e, last ? 10 : 5 * sev, last ? 20 : 10 * sev); if (last) for (let y = Math.floor(e.y - 3); y <= e.y + 3; y++) for (let x = Math.floor(e.x - 3); x <= e.x + 3; x++) if (w.inside(x, y) && Math.hypot(x + 0.5 - e.x, y + 0.5 - e.y) <= 3) { const s = w.at(x, y); if (w.wall[s]) hurtTile(w, s, { Structural: 2000 }); w.setTile(s, { floor: null }); } }
  else if (/Electric/.test(e.p)) { const r = 7 * (last ? 3 : stab), n = last ? 15 : Math.floor(lerp(2, 5, sev)); if (last) emp(w, e.x, e.y, 21, 100000, 60, 0); for (const q of w.rng.shuffle(around(w, e, r).filter((t) => (t.body || w.machines.has(t.id)) && clearLine(w, e.x, e.y, t.x, t.y))).slice(0, n)) { w.happenings.push({ k: 'shot', x: e.x, y: e.y, a: Math.atan2(q.y - e.y, q.x - e.x), d: Math.hypot(q.x - e.x, q.y - e.y), kind: 3 }); w.sound('sparks', q.x, q.y, 0.9, 10); if (q.body) zap(w, q, 20 * sev, 2); } }
  else if (/Bluespace/.test(e.p)) { const l = around(w, e, last ? 10 : 10 * sev).filter((q) => q.body && !q.body.inside); if (last) for (const q of l) blink(w, q, 50); else { const all = [e, ...l], at = w.rng.shuffle(all.map((q) => [q.x, q.y] as [number, number])); all.forEach((q, i) => w.moveTo(q, at[i][0], at[i][1])); w.sound('ftl_end', e.x, e.y, 0.7, 12); } }
  else if (/Ice/.test(e.p)) { for (const q of around(w, e, last ? 7 : 2 + 4 * sev)) if (q.body && clearLine(w, e.x, e.y, q.x, q.y)) hurtBody(w, q, { Cold: last ? 40 : 15 * sev, Piercing: last ? 20 : 8 * sev }); for (const s of spots(w, e, last ? 20 : Math.round(lerp(3, 6, sev)), 0, last ? 7 : 4)) chill(w, s, last ? 120 : 200); if (last && w.gas.open[k]) w.gas.add(k, mix(2500, { Frezon: 40 }, 70), Infinity); }
  else if (/Rock/.test(e.p)) { for (const s of spots(w, e, last ? 34 : Math.round(lerp(8, 15, sev * stab)), last ? 2 : 4.5, last ? 10 : 7.5)) w.setTile(s, { wall: w.rng.chance(0.35) ? 'AsteroidRockTin' : 'AsteroidRock' }); w.sound('thud', e.x, e.y, 1, 16); }
}
export const zap = (w: World, q: Ent, n: number, sec: number) => { hurtBody(w, q, { Shock: Math.round(n) }); if (sec > 0) knockDown(w, q, sec); };
export const chill = (w: World, k: number, to: number) => { if (w.gas.open[k]) w.gas.temp[k] = Math.min(w.gas.temp[k], to); };
function end(w: World, e: Ent, blown: boolean, by?: Ent) {
  const a = e.anom!, v = w.get(a.vessel); if (blown) { burst(w, e, true); w.sound('explosion', e.x, e.y, 1, 30); w.round?.moment(`An anomaly went off in ${(w.areaAt(e.x, e.y)?.name ?? 'open space')}.`); } else if (by) w.round?.count('calmed', by.id);
  if (v) { v.link = 0; w.touch(v); if (blown) explode(w, v.x, v.y, { type: 'Default', total: 30, slope: 30, max: 20, vacuum: false }); }
  const p = `${e.p.replace(/^Anomaly/, 'AnomalyCore').replace(/Rock\w*/, 'Rock')}${blown ? '' : 'Inert'}`; if (PROTOS[p]) { const [x, y] = scatter(w, e.x, e.y); const c = w.create(p, x, y); if (blown) c.born = w.seconds; } w.anomalies.delete(e.id); w.remove(e);
}
export function anomalyTick(w: World) {
  if (w.tick % 10 === 6) for (const id of w.apes) {
    const e = w.get(id); if (!e?.on || e.powered === false || e.broken) { w.apes.delete(id); if (e) { e.on = false; w.touch(e); } continue; }
    // Three shots, half a second apart, then a breath.
    if ((w.tick / 10 | 0) % 6 > 2) continue; const q = aimAt(w, e); if (!q) continue; const ang = Math.atan2(q.y - e.y, q.x - e.x); w.shots.push({ x: e.x + Math.cos(ang) * 0.6, y: e.y + Math.sin(ang) * 0.6, vx: Math.cos(ang) * 10, vy: Math.sin(ang) * 10, left: 40, by: e.id, lag: 0, at: q.id, damage: {}, stamina: 0, part: e.particle || 'Delta' }); w.happenings.push({ k: 'shot', x: e.x, y: e.y, a: ang, d: 0, kind: 2 }); w.sound('spray', e.x, e.y, 0.5, 9);
  }
  if (w.tick % TICK_RATE !== 6) return; for (const id of w.sci.from.keys()) if (!w.get(id)?.link) w.sci.from.delete(id);
  for (const id of [...w.anomalies]) {
    const e = w.get(id), a = e?.anom; if (!e || !a) { w.anomalies.delete(id); continue; } const k = w.at(Math.floor(e.x), Math.floor(e.y)), v = w.get(a.vessel);
    if (a.vessel && !v) a.vessel = 0; if (v) w.sci.from.set(v.id, v.powered === false || v.broken ? 0 : pointsOf(a) * (/Experimental/.test(v.p) ? 2 : 1));
    if (a.boom) { if (w.seconds >= a.boom) end(w, e, true); continue; } if (a.stab < 0.15) { a.hp -= 0.01; if (a.hp < 0) { end(w, e, false); continue; } }
    if (w.seconds >= a.next) { again(w, e); if (a.stab > 0.5) sever(w, e, (1 + (a.stab - 0.5) * 10) * 0.07); a.stab = clamp(a.stab + w.rng.range(-0.1, 0.15) * a.sev); w.sound('smoke', e.x, e.y, 1, 14); burst(w, e, false); }
    // What it does just by being there.
    if (/Pyro/.test(e.p) && w.gas.open[k]) w.gas.temp[k] = Math.max(w.gas.temp[k], Math.min(420, w.gas.temp[k] + 25 * a.sev)); if (/Ice/.test(e.p)) chill(w, k, Math.max(200, w.gas.temp[k] - 25 * a.sev));
    if (/Electric/.test(e.p) && w.rng.chance(0.05 * a.stab)) for (const q of around(w, e, 7 * a.stab)) if (q.body && clearLine(w, e.x, e.y, q.x, q.y)) { w.sound('sparks', q.x, q.y, 0.8, 9); zap(w, q, 20 * a.sev, 8 * a.sev); }
    if (/Gravity/.test(e.p)) { for (const q of around(w, e, 4)) if (q.body) hurtBody(w, q, { Radiation: (3 * a.sev) / (1 + Math.hypot(q.x - e.x, q.y - e.y)) }); if (w.rng.chance(0.3)) { const x = e.x + w.rng.range(-1, 1) * lerp(0.1, 1, a.sev), y = e.y + w.rng.range(-1, 1) * lerp(0.1, 1, a.sev); if (!w.blocked(Math.floor(x), Math.floor(y)) && w.floor[w.at(Math.floor(x), Math.floor(y))]) w.moveTo(e, x, y); } }
  }
}
/** A live core is worth a great deal, for about ten minutes. */
export const coreWorth = (w: World, e: Ent) => (/^AnomalyCore/.test(e.p) ? (e.born == null ? 200 : Math.round(lerp(10000, 200, Math.min(1, (w.seconds - e.born) / CORE_LIFE)))) : 0);

