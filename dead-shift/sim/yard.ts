// The engine yard: what makes a hole in space or a ball of lightning, what holds it, and what lives off it. Nothing
// here is staged. Emitters keep the containment generators charged, two charged generators in line hold a field between
// them, and a hole that meets no field goes where it likes and eats what it meets.
import { has } from './build.ts';
import D from '../content/ours/yard.json' with { type: 'json' };
import { zap } from './anomaly.ts';
import { explode, PRECIOUS } from './blast.ts';
import { hurtThing } from './combat.ts';
import { PLASMA } from './gas.ts';
import { begin, die, hurtBody, IS_DEAD } from './life.ts';
import { slide, TICK_RATE } from './move.ts';
import { letGo } from './systems.ts';
import type { Desk } from './consoles.ts';
import type { Ent, World } from './world.ts';

/** What a hole or a ball is about: how much it has eaten, which way it is going, and when it does the next thing. */
export interface Hole { e: number; vx: number; vy: number; turn: number; arc: number; leap: number; end: number; /** Had something round it, a moment ago. */ held: boolean; told: number; by: number }
const FIELD = 'ContainmentField', PEN = 'ContainmentFieldGenerator', BOX = 'ParticleAcceleratorControlBox', HOLE = 'Singularity', BALL = 'TeslaEnergyBall', MINI = 'TeslaMiniEnergyBall';
export const YARD = /^(ContainmentField(Generator)?|SingularityGenerator|TeslaGenerator|ParticleAcceleratorControlBox|Singularity|TeslaEnergyBall|TeslaMiniEnergyBall|TeslaCoil|SingularityBeacon)$/;
const WAYS = [[0, 1], [0, -1], [1, 0], [-1, 0]], flr = Math.floor, span = (w: World, [a, b]: number[]) => w.ticks(w.rng.range(a, b));
/** What comes in a crate and has to be stood somewhere and bolted down before it is any use. */
export const KIT = /^(Emitter|ContainmentFieldGenerator|RadiationCollector\w*|TeslaCoil|TeslaGroundingRod|SingularityBeacon|ParticleAccelerator(ControlBox|EndCap|FuelChamber|PowerBox|Emitter\w+))$/;
export const draggable = (e: Ent) => /^(Singularity|Tesla)Generator$/.test(e.p) || KIT.test(e.p) && !e.still;
export const isHole = (e: Ent) => e.p === HOLE || e.p === BALL || e.p === MINI;
/** Set up as it is made. */
export function newYard(w: World, e: Ent) {
  w.yard.add(e.id); if (e.p === PEN) { e.on = false; e.charge = 0; e.mode = 0; } if (e.p === BOX) { e.on = false; e.level = 0; } if (/^(Singularity|Tesla)Generator$/.test(e.p)) e.charge = 0; if (e.p === 'TeslaCoil') e.charge = 0; if (e.p === 'SingularityBeacon') e.on = false;
  if (isHole(e)) { e.still = true; e.hole = { e: e.p === HOLE ? D.hole.start : 0, vx: 0, vy: 0, turn: 0, arc: span(w, D.ball.every), leap: span(w, D.ball.jump), end: e.p === MINI ? w.ticks(D.ball.mini.life) : 0, held: false, told: 0, by: 0 }; }
}
const at = (w: World, x: number, y: number, re: string | RegExp) => { for (const id of w.on(x, y)) { const q = w.get(id); if (q && (typeof re === 'string' ? q.p === re : re.test(q.p))) return q; } return undefined; };
const heard = (w: World, e: Ent, text: string, tone = 0.7) => { w.radio('Engineering', text, 'Engine yard'); w.sound('alarm', e.x, e.y, tone, 16); };
const shot = (w: World, x: number, y: number, tx: number, ty: number, kind: number) => w.happenings.push({ k: 'shot', x, y, a: Math.atan2(ty - y, tx - x), d: Math.hypot(tx - x, ty - y), kind });

// ---- holding it in --------------------------------------------------------------------------------
/** The next generator along, with nothing but open deck or space between. */
function partner(w: World, e: Ent, dx: number, dy: number): { q: Ent; tiles: [number, number][] } | null {
  const tiles: [number, number][] = []; for (let i = 1; i <= D.pen.reach + 1; i++) { const x = flr(e.x) + dx * i, y = flr(e.y) + dy * i; if (!w.inside(x, y)) return null; const q = at(w, x, y, PEN); if (q) return i > 1 && q.still ? { q, tiles } : null; if (w.blocked(x, y) && !at(w, x, y, FIELD)) return null; tiles.push([x, y]); } return null;
}
const linesOf = (w: World, e: Ent) => { const out: Ent[] = []; for (const id of w.yard) { const f = w.get(id); if (f?.p === FIELD && f.ends!.includes(e.id)) out.push(f); } return out; };
function link(w: World, e: Ent) {
  for (const [dx, dy] of WAYS) {
    const m = partner(w, e, dx, dy); if (!m || !m.q.on || !m.tiles.length || at(w, ...m.tiles[0], FIELD)?.ends?.includes(m.q.id)) continue; if (m.tiles.some(([x, y]) => at(w, x, y, FIELD) || [...w.on(x, y)].some((i) => w.get(i)?.body))) continue;
    for (const [x, y] of m.tiles) { const f = w.create(FIELD, x + 0.5, y + 0.5); f.still = true; f.ends = [e.id, m.q.id]; f.dir = dx ? 2 : 0; w.refreshSolid(f); } w.sound('power_on', e.x, e.y, 0.9, 14); for (const q of [e, m.q]) w.touch(q);
  }
}
function unlink(w: World, e: Ent, all: boolean) {
  let cut = false; for (const f of linesOf(w, e)) { const o = w.get(f.ends!.find((i) => i !== e.id)!); if (!all && o && o.on && o.charge! >= D.pen.need) continue; w.remove(f); cut = true; if (o) w.touch(o); }
  if (cut) { w.touch(e); w.sound('power_off', e.x, e.y, 1, 18); if (holes(w).length) heard(w, e, 'A containment field is down.', 1); }
}
/** What lights show: 0 to 3 for charge, and whether it is holding a line. */
export const penLook = (w: World, e: Ent) => [e.charge! >= 25 * 0.66 ? 'p6' : e.charge! >= D.pen.need ? 'p3' : e.charge! > 0 ? 'p1' : '', e.on ? (linesOf(w, e).length ? 'on' : 'a1') : ''];
/** What an onlooker sees of anything here. */
export function yardLook(w: World, e: Ent): string {
  const G = 'Structures/Power/Generation/'; if (e.p === HOLE) return JSON.stringify({ hole: Math.max(1, levelOf(e)) }); if (e.p === PEN) { const l = penLook(w, e).filter(Boolean); return l.length ? JSON.stringify({ lit: l.map((s) => `${G}Singularity/containment.rsi#${s}`) }) : ''; }
  if (e.p === FIELD) return e.dir === 2 ? '{"side":1}' : ''; if (e.p === 'TeslaCoil') return (e.busyUntil ?? 0) > w.tick ? JSON.stringify({ is: `${G}Tesla/coil.rsi#coilhit` }) : ''; return '';
}
function penTick(w: World, e: Ent) {
  if (e.mode! > 0) e.mode!--; if (e.charge! > 0 && !e.mode) { e.charge = Math.max(0, e.charge! - D.pen.lose); e.mode = D.pen.every; w.touch(e); if (e.charge < D.pen.need) unlink(w, e, false); }
  if (e.charge! >= D.pen.need && e.on && e.still) link(w, e);
}
/** An emitter faces the nearest generator in line with it, and puts a bolt into whatever it meets on the way. */
export function emitters(w: World) {
  for (const id of w.machines) {
    const m = w.get(id)!; if (m.p !== 'Emitter' || !m.still || m.broken || !m.on || m.powered === false) continue; let best: { d: number; n: number } | null = null;
    for (let n = 0; n < 4; n++) for (let i = 1; i <= D.emitter.range; i++) { const x = flr(m.x) + WAYS[n][0] * i, y = flr(m.y) + WAYS[n][1] * i; if (!w.inside(x, y)) break; if (at(w, x, y, PEN)) { if (!best || i < best.d) best = { d: i, n }; break; } if (w.blocked(x, y)) break; }
    if (!best) continue; if (m.dir !== best.n) { m.dir = best.n; w.touch(m); }
    const [dx, dy] = WAYS[best.n]; let hit: Ent | undefined, d = best.d; for (let i = 1; i <= best.d && !hit; i++) for (const q of w.on(flr(m.x) + dx * i, flr(m.y) + dy * i)) { const t = w.get(q); if (t && (t.p === PEN || t.body && !t.body.inside && !t.body.eye)) { hit = t; d = i; break; } }
    shot(w, m.x, m.y, m.x + dx * d, m.y + dy * d, 3); w.sound('laser', m.x, m.y, 0.35, 9); if (!hit) continue;
    if (hit.body) { hurtBody(w, hit, { Heat: D.emitter.heat }); w.tell(hit.id, 'You are standing in front of an emitter.', 'warn'); continue; }
    const was = hit.charge!; hit.charge = Math.min(D.pen.most, was + D.pen.bolt); hit.mode = D.pen.every; if (was < D.pen.most) w.touch(hit); if (hit.charge >= D.pen.need && hit.on && hit.still) link(w, hit);
  }
}

// ---- the accelerator ------------------------------------------------------------------------------
const PARTS = { EndCap: 'end cap', FuelChamber: 'fuel chamber', PowerBox: 'power box', EmitterPort: 'port emitter', EmitterFore: 'fore emitter', EmitterStarboard: 'starboard emitter' } as const;
type Part = keyof typeof PARTS;
/** SS14 lays it out beside the control box: cap, chamber, power box and three emitters abreast. It works any way round. */
export function yardOf(w: World, e: Ent): { dx: number; dy: number; ok: boolean; got: Set<Part>; ports: Ent[] } {
  let best = { dx: -1, dy: 0, ok: false, got: new Set<Part>(), ports: [] as Ent[] };
  for (const [dx, dy] of WAYS) for (const side of [1, -1]) { // dx,dy: the way it fires. side: which side of the box the machine is on
    const sx = dy * side, sy = -dx * side, spot = (along: number, over: number, p: Part) => at(w, flr(e.x) + dx * along + sx * over, flr(e.y) + dy * along + sy * over, `ParticleAccelerator${p}`), got = new Set<Part>(), ports: Ent[] = [];
    const put = (p: Part, along: number, over: number) => { const q = spot(along, over, p); if (q?.still) { got.add(p); if (/^Emitter/.test(p)) ports.push(q); } };
    put('EndCap', -1, 1); put('FuelChamber', 0, 1); put('PowerBox', 1, 1); put('EmitterFore', 2, 1); for (const [a, b] of [['EmitterPort', 'EmitterStarboard'], ['EmitterStarboard', 'EmitterPort']] as [Part, Part][]) { const l = spot(2, 0, a), r = spot(2, 2, b); if (l && r) { got.add(a); got.add(b); ports.push(l, r); break; } if (l) got.add(a); if (r) got.add(b); }
    if (got.size > best.got.size) best = { dx, dy, ok: got.size === 6, got, ports };
  }
  return best;
}
export const beamDraw = (e: Ent) => D.beam.base + (e.on ? D.beam.level * (e.level ?? 0) : 0);
function boxTick(w: World, e: Ent) {
  if (w.tick % 10 === e.id % 10) { const lit = e.on && e.powered !== false ? 1 + (e.level ?? 0) : 0; if (e.mode !== lit) { e.mode = lit; w.touch(e); for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const q = at(w, flr(e.x) + i, flr(e.y) + j, /^ParticleAccelerator(FuelChamber|PowerBox|Emitter\w+)$/); if (q && q.mode !== lit) { q.mode = lit; w.touch(q); } } } }
  if (!e.on) return; const g = yardOf(w, e); if (!g.ok || e.powered === false) { e.on = false; w.touch(e); w.sound('power_off', e.x, e.y, 0.9, 12); return; }
  if (w.tick < (e.busyUntil ?? 0)) return; e.busyUntil = w.ticks(D.beam.every); w.sound('sparks', e.x, e.y, 0.6, 14); for (const p of g.ports) { if (p.dir !== WAYS.findIndex(([x, y]) => x === g.dx && y === g.dy)) { p.dir = WAYS.findIndex(([x, y]) => x === g.dx && y === g.dy); w.touch(p); } ray(w, p, g.dx, g.dy, e); }
}
/** One particle, from one emitter, until it meets something. */
function ray(w: World, p: Ent, dx: number, dy: number, box: Ent) {
  const s = box.level ?? 0; let x = flr(p.x), y = flr(p.y), i = 0;
  for (; i < D.beam.range; i++) {
    x += dx; y += dy; if (!w.inside(x, y)) break; const h = holes(w).find((q) => Math.hypot(q.x - x - 0.5, q.y - y - 0.5) < sizeOf(q) + 0.48); if (h) { feed(w, h, D.beam.food[s]); break; }
    const g = at(w, x, y, /^(Singularity|Tesla)Generator$/); if (g) { charge(w, g, D.gen.adds[s], box); break; } const b = [...w.on(x, y)].map((q) => w.get(q)!).find((q) => q?.body && !q.body.inside && !q.body.eye); if (b) { hurtBody(w, b, { Radiation: D.beam.rads }); break; }
    if (w.blocked(x, y) && !at(w, x, y, new RegExp(`^(${FIELD}|${PEN})$`))) break;
  }
  shot(w, p.x, p.y, x + 0.5, y + 0.5, 3);
}
/** Enough of a push makes it. With nothing to hold it, it stops itself: that part SS14 fitted after the first few. */
function charge(w: World, g: Ent, n: number, box: Ent) {
  g.charge = (g.charge ?? 0) + n; w.touch(g); if (g.charge < D.gen.need) return; const x = flr(g.x), y = flr(g.y);
  if (!WAYS.every(([dx, dy]) => { for (let i = 1; i <= D.gen.failsafe; i++) if (at(w, x + dx * i, y + dy * i, FIELD)) return true; return false; })) { g.charge = D.gen.need; if (w.tick >= (g.busyUntil ?? 0)) { g.busyUntil = w.ticks(D.gen.say); heard(w, g, `The ${g.def.name} is charged and will not start: there is no field on every side of it.`); } return; }
  const ball = g.p === 'TeslaGenerator', by = box.touchedBy ?? 0; w.remove(g); const h = w.create(ball ? BALL : HOLE, g.x, g.y); h.hole!.held = true; h.hole!.by = by; w.sound(ball ? 'sparks' : 'hum', h.x, h.y, 1, 40); w.log(by, `started the ${ball ? 'tesla' : 'singularity'} engine`); w.round?.moment(`Engineering started ${ball ? 'a ball of lightning' : 'a singularity'}.`); heard(w, h, ball ? 'There is a ball of lightning in the yard. Keep the emitters on.' : 'There is a singularity in the yard. Keep the emitters on.');
}

// ---- the thing itself -----------------------------------------------------------------------------
export const holes = (w: World) => { const out: Ent[] = []; for (const id of w.yard) { const e = w.get(id); if (e?.hole) out.push(e); } return out; };
export const levelOf = (e: Ent) => { if (e.p !== HOLE) return 1; let n = 0; for (const v of D.hole.levels) if (e.hole!.e >= v) n++; return e.hole!.e > 0 ? Math.max(1, n) : 0; };
/** How far out it takes things. */
export const sizeOf = (e: Ent) => (e.p === HOLE ? Math.max(0.5, levelOf(e) - 0.5) : D.ball.size);
export function feed(w: World, h: Ent, n: number) { h.hole!.e += n; if (h.p !== HOLE) { if (h.p === BALL && h.hole!.e > D.ball.young) { h.hole!.e -= D.ball.young; w.create(MINI, h.x, h.y); w.sound('sparks', h.x, h.y, 1, 20); } if (h.hole!.e < D.ball.gone) fade(w, h); } }
function fade(w: World, h: Ent) { w.sound('power_off', h.x, h.y, 1, 30); w.log(0, `the ${h.def.name} went out`); if (h.p !== MINI) heard(w, h, h.p === HOLE ? 'The singularity has gone out.' : 'The ball lightning has gone out.'); w.remove(h); w.yard.delete(h.id); }
const keeps = (w: World, h: Ent, x: number, y: number) => !w.inside(x, y) || x < 1 || y < 1 || x > w.w - 2 || y > w.h - 2 || levelOf(h) < D.hole.breach && !!at(w, x, y, /^ContainmentField(Generator)?$/);
/** Whether it is shut in: a field on every side, near enough to matter. */
export const penned = (w: World, h: Ent) => levelOf(h) < D.hole.breach && WAYS.every(([dx, dy]) => { for (let i = 0; i <= 12; i++) if (at(w, flr(h.x) + dx * i, flr(h.y) + dy * i, /^ContainmentField(Generator)?$/)) return true; return false; });
/** A tile a second for each level over the distance, whatever is not fastened down. Nobody who is strapped in goes. */
function draw(w: World, h: Ent, lv: number) {
  const r = 2 * (lv + 1); for (const t of [...w.near(h.x, h.y, r)]) {
    const dx = h.x - t.x, dy = h.y - t.y, d = Math.hypot(dx, dy); if (t === h || d > r || d < 0.25 || t.holder || t.still || t.fixed || !t.body && !t.def.item || t.body && (t.body.inside || t.body.eye || t.body.seat)) continue;
    const f = Math.min(d, (D.hole.pull * lv) / Math.max(1, d) / TICK_RATE), m = { x: t.x, y: t.y }; slide(m, (dx / d) * f, (dy / d) * f, w.blocked); w.moveTo(t, m.x, m.y);
  }
}
/** Everything it reaches, deck and all. */
function eat(w: World, h: Ent) {
  const r = sizeOf(h), lv = levelOf(h), hole = h.p === HOLE; let n = 0;
  for (const q of [...w.near(h.x, h.y, r + 0.7)]) {
    if (q === h || q.holder || !w.get(q.id) || q.p === 'GravityWell') continue; const d = Math.hypot(q.x - h.x, q.y - h.y); if (d > r + (q.body ? 0.2 : 0.35)) continue;
    if (/^ContainmentField/.test(q.p)) { if (hole && lv >= D.hole.breach) { if (q.p === PEN) unlink(w, q, true); w.remove(q); } continue; }
    if (q.hole) { if (hole && q.p === HOLE && q.hole.e <= h.hole!.e) { h.hole!.e += q.hole.e; w.remove(q); } continue; }
    if (q.body) { if (q.body.eye || q.body.inside) continue; gone(w, h, q); n++; continue; }
    if (PRECIOUS.test(q.p)) { const a = [...w.bodies].map((i) => w.get(i)!).filter((b) => b.body!.life.state !== IS_DEAD); if (a.length) w.moveTo(q, ...w.clear(w.rng.pick(a).x, w.rng.pick(a).y)); continue; }
    if (q.p === 'SingularityBeacon' && hole) h.hole!.e += D.hole.beacon.food; if (q.locker) for (const i of w.bodies) { const b = w.get(i)!; if (b.body!.inside === q.id) { b.body!.inside = 0; gone(w, h, b); } } if (q.def.item || !hole) w.remove(q); else { if (q.door) w.gas.setOpen(w.at(flr(q.x), flr(q.y)), true); w.remove(q); } n++;
  }
  if (hole) { const R = Math.ceil(r); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const x = flr(h.x) + i, y = flr(h.y) + j; if (!w.inside(x, y) || Math.hypot(x + 0.5 - h.x, y + 0.5 - h.y) > r + 0.2) continue; const k = w.at(x, y); if (w.wall[k] || w.floor[k]) { w.setTile(k, { wall: null, floor: null, grille: 0, under: 0 }); n++; } } }
  if (n) { if (hole) h.hole!.e += n * D.hole.thing; else feed(w, h, n * D.ball.eat); w.sound(hole ? 'crunch' : 'sear', h.x, h.y, 0.9, 16); }
}
function gone(w: World, h: Ent, q: Ent) {
  const b = q.body!, what = h.p === HOLE ? 'the singularity' : 'the ball lightning'; if (b.pulling) letGo(w, q); if (b.life.state !== IS_DEAD) { w.tell(q.id, h.p === HOLE ? 'You fall in. It takes no time at all, or all of it.' : 'It is very bright.', 'warn'); w.log(q.id, `went into ${what}`); if (!b.beast) w.round?.moment(`${b.name} went into ${what}.`, true); hurtBody(w, q, { Heat: 400 }, { armour: false }); die(w, q); }
  if (b.beast) { w.remove(q); return; } for (const i of [...b.hands, ...Object.values(b.slots)]) { const it = w.get(i); if (it) { if (PRECIOUS.test(it.p)) w.toFloor(it, ...w.clear(q.x + 6, q.y)); else w.remove(it); } } b.ash = true; b.inside = -1; b.lookVer++; b.invVer++;
}
function steer(w: World, h: Ent, lv: number) {
  const c = h.hole!, hole = h.p === HOLE; if (w.tick < c.turn) return; const a = w.rng.next() * Math.PI * 2;
  if (hole) { c.turn = span(w, D.hole.turn); const s = w.rng.range(7.5, 10) / Math.max(lv, 4), b = [...w.yard].map((i) => w.get(i)!).find((q) => q?.p === 'SingularityBeacon' && q.on && q.powered !== false && Math.hypot(q.x - h.x, q.y - h.y) < D.hole.beacon.range), t = b ? Math.atan2(b.y - h.y, b.x - h.x) + w.rng.range(-0.5, 0.5) : a; c.vx = Math.cos(t) * s; c.vy = Math.sin(t) * s; return; }
  const m = h.p === MINI ? D.ball.mini.speed : D.ball.speed, s = w.rng.range(m[0], m[1]), near = [...w.bodies].map((i) => w.get(i)!).filter((q) => !q.body!.inside && !q.body!.eye && q.body!.life.state !== IS_DEAD && Math.hypot(q.x - h.x, q.y - h.y) < D.ball.sees), t = near.length ? w.rng.pick(near) : null, g = t ? Math.atan2(t.y - h.y, t.x - h.x) : a; c.turn = span(w, D.ball.turn); c.vx = Math.cos(g) * s; c.vy = Math.sin(g) * s;
}
/** Every tick. */
function roam(w: World, h: Ent) {
  const c = h.hole!, lv = levelOf(h); if (c.end && w.tick >= c.end || !lv) return fade(w, h); steer(w, h, lv); let vx = c.vx / TICK_RATE, vy = c.vy / TICK_RATE;
  if (h.p === BALL && w.tick >= c.leap) { c.leap = span(w, D.ball.jump); vx *= D.ball.leap * 4; vy *= D.ball.leap * 4; }
  // It keeps half a tile clear of a field, and comes back off it.
  for (const n of [0, 1]) { const v = n ? vy : vx, steps = Math.max(1, Math.ceil(Math.abs(v) / 0.4)); for (let i = 0; i < steps; i++) { const d = v / steps, x = h.x + (n ? 0 : d), y = h.y + (n ? d : 0), s = 0.45; if ([[-s, -s], [s, -s], [-s, s], [s, s]].some(([a, b]) => keeps(w, h, flr(x + a), flr(y + b)))) { if (n) c.vy = -c.vy; else c.vx = -c.vx; break; } w.moveTo(h, x, y); } }
  w.touch(h); if (h.p === HOLE) { c.e -= D.hole.drain[lv] / TICK_RATE; draw(w, h, lv); } if (w.tick % 5 === h.id % 5) eat(w, h); if (h.p !== HOLE && w.tick >= c.arc) arcs(w, h);
  if (w.tick % 40 === h.id % 40) w.sound(h.p === HOLE ? 'hum' : 'sparks', h.x, h.y, 0.5 + lv * 0.08, 8 + lv * 3); if (h.p !== MINI && w.tick % 20 === h.id % 20) watch(w, h, lv);
}
/** Whether anything still holds it, and telling the station once it does not. */
function watch(w: World, h: Ent, lv: number) {
  const c = h.hole!, in_ = penned(w, h), what = h.p === HOLE ? 'singularity' : 'ball lightning'; if (in_) { c.held = true; c.told = 0; if (h.p === HOLE && lv === D.hole.breach - 1 && c.e > D.hole.levels[lv - 1] * 1.6 && w.tick >= c.end) heard(w, h, 'The singularity is nearly too big for its fields. Turn the accelerator down.', 1); return; }
  if (c.held) { c.held = false; w.log(c.by, `the ${what} got loose`); w.round?.moment(`The ${what} got loose.`, true); w.round?.count('loose', c.by); }
  if (c.told && w.seconds < c.told + 75) return; c.told = w.seconds || 1; const k = w.map.area[w.at(flr(h.x), flr(h.y))], near = k ? w.map.areas[k - 1] : null; w.announce('Engine yard', `The ${what} is loose${near ? `, at ${near.name}` : ', outside the station'}. ${h.p === HOLE ? 'It cannot be fought. Keep away from it.' : 'Get behind something and keep away from machines.'}`, 'bad', 'loose', near?.id ?? 'yard');
}
/** Twice a second or so: what it gives off, through whatever stands in the way. */
export function radsAt(w: World, x: number, y: number): number {
  let n = 0; for (const h of holes(w)) { if (h.p !== HOLE) continue; const lv = levelOf(h), dx = x - h.x, dy = y - h.y, d = Math.hypot(dx, dy); if (d > D.hole.far) continue; let r = D.hole.rads * lv - D.hole.slope * d; const s = Math.ceil(d * 2); let last = -1; for (let i = 1; i < s && r > 0; i++) { const k = w.at(flr(h.x + (dx * i) / s), flr(h.y + (dy * i) / s)); if (k !== last) { last = k; if (w.wallKind[k] === 1) r -= /Reinforced/.test(w.map.walls[w.wall[k] - 1] ?? '') ? 5 : 2; } } n += Math.max(0, r); } return n;
}

// ---- lightning ------------------------------------------------------------------------------------
/** What draws it, first to last: a coil, a rod, somebody, then any machine. A coil or a rod may be missed. */
const pull = (e: Ent) => (KIT.test(e.p) && !e.still ? 0 : e.p === 'TeslaCoil' ? 4 : e.p === 'TeslaGroundingRod' ? 3 : e.body && !e.body.inside && !e.body.eye && e.body.life.state !== IS_DEAD ? 2 : (e.powered != null || e.door) && !e.def.item && !/^(Emitter|ParticleAccelerator)/.test(e.p) ? 1 : 0);
function open(w: World, a: Ent, t: Ent) { const n = Math.ceil(Math.hypot(t.x - a.x, t.y - a.y) * 2), k1 = w.at(flr(t.x), flr(t.y)); for (let i = 1; i < n; i++) { const k = w.at(flr(a.x + ((t.x - a.x) * i) / n), flr(a.y + ((t.y - a.y) * i) / n)); if (k !== k1 && w.wall[k]) return false; } return true; }
export function lightning(w: World, from: Ent, reach: number, n: number, depth: number, by: Ent, seen = new Set<number>()) {
  seen.add(from.id); const l = w.rng.shuffle([...w.near(from.x, from.y, reach)].filter((q) => q !== from && !q.holder && !seen.has(q.id) && pull(q) && Math.hypot(q.x - from.x, q.y - from.y) <= reach && open(w, from, q))).sort((a, b) => pull(b) - pull(a)); let done = 0;
  for (const t of l) { if (done >= n) break; const coil = pull(t) >= 3; if (coil && !w.rng.chance(D.coil.hit)) continue; done++; seen.add(t.id); shot(w, from.x, from.y, t.x, t.y, 9); w.sound('sparks', t.x, t.y, 1, 14); strike(w, t, by); if (!coil && depth > 1) lightning(w, t, reach, 1, depth - 1, by, seen); }
}
function strike(w: World, t: Ent, by: Ent) {
  if (t.p === 'TeslaCoil') { t.charge = Math.min(D.coil.most, (t.charge ?? 0) + D.coil.charge); t.busyUntil = w.tick + 8; w.touch(t); return; } if (t.p === 'TeslaGroundingRod') { t.busyUntil = w.tick + 8; w.touch(t); return; }
  if (t.body) { zap(w, t, D.ball.shock, D.ball.stun); return; } hurtThing(w, t, { Structural: D.ball.shock, Heat: 5 }); if (w.get(t.id)) explode(w, t.x, t.y, { ...D.ball.blast, vacuum: false }); void by;
}
function arcs(w: World, h: Ent) { const m = h.p === MINI ? D.ball.mini : D.ball; h.hole!.arc = span(w, m.every); lightning(w, h, m.reach, Math.max(1, w.rng.int(Math.max(1, m.arcs - 1)) + 1), m.depth, h); }

// ---- each tick, and what it is worth --------------------------------------------------------------
export function yardTick(w: World) {
  if (!w.yard.size) return; const sec = w.tick % TICK_RATE === 0; if (w.tick % (D.emitter.every * TICK_RATE) === 0) emitters(w);
  for (const id of [...w.yard]) { const e = w.get(id); if (!e) { w.yard.delete(id); continue; } if (e.hole) roam(w, e); else if (e.p === BOX) boxTick(w, e); else if (e.p === 'TeslaCoil') { if (e.busyUntil === w.tick) w.touch(e); } else if (e.p === PEN && sec) penTick(w, e); else if (e.p === FIELD && sec && !e.ends!.every((i) => { const g = w.get(i); return g && g.on; })) w.remove(e); }
  if (sec && holes(w).some((h) => h.p === HOLE)) for (const set of [w.bodies, w.beasts]) for (const i of set) { const q = w.get(i)!; if (q.body!.inside || q.body!.eye || q.body!.life.state === IS_DEAD) continue; const r = radsAt(w, q.x, q.y); if (r > 0.05) hurtBody(w, q, { Radiation: r }, { quiet: true }); }
}
/** Watts from one collector or coil, and what that costs it. */
export function yardPower(w: World, e: Ent): number {
  if (!e.still) return 0;
  if (e.p === 'TeslaCoil') { if (!e.charge) return 0; const out = Math.min(D.coil.out, e.charge * D.coil.ease); e.charge = e.charge - out < 50 ? 0 : e.charge - out; return out; }
  if (e.on === false || e.broken || !holes(w).length) return 0; const r = radsAt(w, e.x, e.y); if (r <= 0) return 0; e.charge ??= D.collector.moles; const p = r * e.charge * D.collector.watts * D.collector.warm; e.charge = Math.max(0, e.charge * (1 - r * D.collector.wear)); return p;
}

// ---- hands on it ----------------------------------------------------------------------------------
export function yardTap(w: World, a: Ent, t: Ent, held?: Ent): boolean | null {
  const no = (s: string) => { w.tell(a.id, s, 'warn'); return false; };
  if (t.p === FIELD) { w.tell(a.id, 'It throws you back.', 'warn'); w.sound('sparks', t.x, t.y, 0.7, 8); const d = Math.hypot(a.x - t.x, a.y - t.y) || 1, m = { x: a.x, y: a.y }; slide(m, ((a.x - t.x) / d) * 1.5, ((a.y - t.y) / d) * 1.5, w.blocked); w.moveTo(a, m.x, m.y); w.fall(a, 1.5); return true; }
  if (isHole(t)) { if (Math.hypot(a.x - t.x, a.y - t.y) > sizeOf(t) + 1.2) return null; if (held && !held.fixed) { w.tell(a.id, `The ${held.def.name} is gone.`, 'warn'); w.remove(held); a.body!.invVer++; a.body!.lookVer++; feed(w, t, 1); return true; } gone(w, t, a); return true; }
  if (/^RadiationCollector/.test(t.p) && held?.def.tank && held.air) { const i = PLASMA, n = held.air.m[i] ?? 0; if (n < 0.05) return no('It wants a tank of plasma.'); const was = t.charge ?? D.collector.moles; t.charge = n; held.air.m[i] = was; w.sound('mag_in', t.x, t.y, 0.7, 7); w.tell(a.id, 'You swap the plasma tank.'); w.touch(t); return true; }
  if (KIT.test(t.p) && held && has(held, 'Anchoring')) {
    if (t.still && (t.on || linesOf(w, t).length)) return no('Not while it is running.'); if (!t.still && at(w, flr(t.x), flr(t.y), KIT) !== t) return no('There is something bolted down here already.');
    return begin(w, a, t.still ? 'Unbolting it' : 'Bolting it down', 2, () => { if (!w.get(t.id)) return; t.still = !t.still; if (t.still) { if (t.pulledBy) { const p = w.get(t.pulledBy); if (p) letGo(w, p); } w.moveTo(t, flr(t.x) + 0.5, flr(t.y) + 0.5); } w.refreshSolid(t); w.rewire = true; w.touch(t); w.sound('ratchet', t.x, t.y, 0.7, 9); w.tell(a.id, t.still ? 'It is bolted down.' : 'It is loose. It can be dragged.'); w.log(a.id, `${t.still ? 'bolted down' : 'unbolted'} the ${t.def.name}`); }, t.id, 'ratchet');
  }
  if (held) return null; if (KIT.test(t.p) && !t.still) return no('It has to be bolted down first. That takes a wrench.');
  if (t.p === PEN) { if (!t.on) { t.on = true; w.tell(a.id, 'It is on. It wants an emitter pointed at it.'); } else if (linesOf(w, t).length) return no('It is holding a field. Stop the emitters and let it run down first.'); else { t.on = false; w.tell(a.id, 'It is off.'); } w.touch(t); w.sound(t.on ? 'power_on' : 'power_off', t.x, t.y, 0.6, 9); w.log(a.id, `${t.on ? 'turned on' : 'turned off'} a containment generator`); return true; }
  if (t.p === 'SingularityBeacon') { t.on = !t.on; w.touch(t); w.sound(t.on ? 'power_on' : 'power_off', t.x, t.y, 0.7, 10); w.tell(a.id, t.on ? (t.powered === false ? 'It is on, and has no power here.' : 'It is calling.') : 'It is off.'); w.log(a.id, `turned ${t.on ? 'on' : 'off'} a singularity beacon`); return true; }
  if (/^(Singularity|Tesla)Generator$/.test(t.p)) { w.tell(a.id, `${t.def.desc} It is ${Math.round(Math.min(1, (t.charge ?? 0) / D.gen.need) * 100)}% charged. It wants a particle accelerator pointed at it, and a field on every side.`); return true; }
  if (t.p === BOX) { if (t.powered === false) return no('It has no power.'); a.body!.ui = t.id; w.sound('keyboard', t.x, t.y, 0.3, 5); return true; }
  return null;
}
const NAMES = ['Lowest', 'Low', 'High', 'Overloaded'];
export function yardPanel(w: World, e: Ent): Desk | null {
  if (e.p !== BOX) return null; const g = yardOf(w, e), miss = (Object.keys(PARTS) as Part[]).filter((p) => !g.got.has(p)).map((p) => PARTS[p]), h = holes(w).filter((q) => q.p !== MINI), top = e.free ? 3 : 2;
  return { kind: 'desk', note: g.ok ? 'It feeds whatever it points at. Too much and the fields will not hold it.' : `Not finished. It has no ${miss.join(', no ')}.`, rows: [['State', e.powered === false ? 'No power' : e.on ? `Firing, ${NAMES[e.level ?? 0].toLowerCase()}` : 'Off', e.on ? 0 : 1], ['Draws', `${(beamDraw(e) / 1000).toFixed(1)} kW`], ...h.map((q) => (q.p === HOLE ? ['Singularity', `size ${levelOf(q)} of 6, ${Math.round(q.hole!.e)} energy${penned(w, q) ? '' : ', loose'}`, levelOf(q) > 2 || !penned(w, q) ? 1 : 0] : ['Ball lightning', penned(w, q) ? 'held' : 'loose', penned(w, q) ? 0 : 1]) as [string, string, number])], btns: [['on', 0, '', e.on ? 'Switch off' : 'Switch on', e.on ? 1 : 0], ...NAMES.slice(0, top + 1).map((n, i) => ['strength', i, '', n, (e.level ?? 0) === i ? 1 : 0] as [string, number, string, string, number])] };
}
export function yardRun(w: World, a: Ent, t: Ent, what: string, v: number): boolean | null {
  if (t.p !== BOX) return null; const no = (s: string) => { w.sound('deny', t.x, t.y, 0.4); w.tell(a.id, s, 'warn'); return false; }; if (t.powered === false) return no('It has no power.'); if (!w.opens(a, t, [['Engineering']])) return no('Access denied.');
  if (what === 'on') { if (!t.on && !yardOf(w, t).ok) return no('It is not finished.'); t.on = !t.on; t.busyUntil = w.ticks(D.beam.every); t.touchedBy = a.id; w.sound(t.on ? 'power_on' : 'power_off', t.x, t.y, 0.9, 12); w.log(a.id, `${t.on ? 'started' : 'stopped'} the accelerator`); w.touch(t); return true; }
  if (what === 'strength' && Number.isInteger(v) && v >= 0 && v <= (t.free ? 3 : 2)) { t.level = v; t.touchedBy = a.id; w.sound('click', t.x, t.y, 0.5, 5); w.log(a.id, `set the accelerator to ${NAMES[v].toLowerCase()}`); w.touch(t); return true; }
  return false;
}
