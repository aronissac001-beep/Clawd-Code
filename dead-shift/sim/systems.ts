// Per-tick systems: doors, thrown and dragged things, slipping, and body movement.
import { isBola, snag, snagOf } from './handy.ts';
import { chuteTick, climbOut } from './chute.ts';
import { cloneTick } from './clone.ts';
import { analyserTick } from './virus.ts';
import { suitOf, suitPace, stride, suitTick } from './exosuit.ts';
import { yardTick } from './yard.ts';
import { underTick } from './underhand.ts';
import { heldBy, squeeze, wriggle } from './grips.ts';
import { giftTick } from './gifts.ts';
import { tucked } from './morph.ts';
import { braced } from './shields.ts';
import { isBed, wheel } from './carry.ts';
import { curseTick, wandTick } from './spells.ts';
import { fleshTick } from './flesh.ts';
import { beastTick, kindOf, speeds, swallowed } from './beasts.ts';
import { musicTick } from './office.ts';
import { CHASSIS, flat, hovers, siliconTick } from './silicon.ts';
import { jolt } from './combat.ts';
import { crush, electric, out, wireTick } from './wires.ts';
import { tableTick } from './table.ts';
import { consoleTick } from './consoles.ts';
import { gadgetTick, portalTick } from './gadgets.ts';
import GADGETS from '../content/ours/gadgets.json' with { type: 'json' };
import { cargoTick } from './cargo.ts';
import { boardTick } from './board.ts';
import { latheTick } from './lathe.ts';
import { anomalyTick } from './anomaly.ts';
import { artifactTick } from './artifact.ts';
import { magnetTick } from './salvage.ts';
import { benchTick, burstOpen, sloshes } from './chem.ts';
import { C, TILES } from './content.ts';
import { DT, HALF, PULL_FACTOR, TICK_RATE, slide, wish } from './move.ts';
import type { MoveInput } from './move.ts';
import { DIRS, dirOf } from './map.ts';
import { DOOR } from './world.ts';
import type { Ent, World } from './world.ts';
import { hurtBody, IS_DEAD, carryOn, die, limp, live, stopDoing } from './life.ts';
import { rpdTick } from './rpd.ts';
import { scorch } from './rot.ts';
import { firelocks, pipeTick, powerTick } from './power.ts';
import { shotTick } from './combat.ts';
import { allyTick } from './allies.ts';
import { clings, drive, fieldTick, letOut, oddTick, pricked, shellOf } from './contraband.ts';
import { PRECIOUS, fuseTick, goOff } from './blast.ts';
import { alight } from './machines.ts';
import { kitchenTick, puddleTick, slick } from './food.ts';
import { coreTick, freezeTick } from './engines.ts';
import { growTick, tangle, vineTick } from './plants.ts';
import rules from '../content/ours/round.json' with { type: 'json' };

const LATCH = rules.latch;

export const RESIST_SECONDS = 120; // SS14 ResistLocker

export function step(w: World) {
  w.tick++;
  doors(w);
  thrown(w);
  dragged(w); squeeze(w);
  air(w);
  shotTick(w);
  if (w.tick % TICK_RATE === 1) powerTick(w);
  if (w.tick % TICK_RATE === 13) { alight(w); scorch(w); benchTick(w); }
  if (w.tick % (TICK_RATE * 2) === 27) refill(w, 2);
  if (w.tick % 5 === 3) kitchenTick(w);
  if (w.tick % TICK_RATE === 17) { growTick(w); puddleTick(w); }
  if (w.tick % (TICK_RATE / 2) === 3) vineTick(w);
  if (w.bins.size || w.tubes.size) chuteTick(w); cargoTick(w); boardTick(w); tableTick(w); wireTick(w); if (w.portals.size) portalTick(w); if (w.layers.size) rpdTick(w); if (w.tick % TICK_RATE === 7) { consoleTick(w); gadgetTick(w); if (w.vats.size) cloneTick(w); if (w.brewing.size) analyserTick(w); } latheTick(w); magnetTick(w); siliconTick(w); anomalyTick(w); artifactTick(w);
  if (w.fuses.size) fuseTick(w); if (w.fields.size) fieldTick(w); yardTick(w); if (w.hosts.size) allyTick(w); if (w.tick % TICK_RATE === 9) oddTick(w); if (w.tick % TICK_RATE === 11) underTick(w);
  for (const id of w.bodies) bodyTick(w, w.get(id)!);
  for (const id of w.beasts) bodyTick(w, w.get(id)!);
  suitTick(w); if (w.beasts.size || w.rifts.size || w.flames.length) beastTick(w);
  if (w.gifted.size || w.fleeting.size) giftTick(w); if (w.pyres.size) pyreTick(w);
  if (w.tick % TICK_RATE === 5) cellTick(w); if (w.tick % TICK_RATE === 15) { curseTick(w); fleshTick(w); if (w.wands.size) wandTick(w); }
  w.round?.tick();
}

/** Air moves twice a second, a piece of the work on each of several ticks. */
const AIR_STEP = TICK_RATE / 2;
function air(w: World) {
  switch (w.tick % AIR_STEP) {
    case 0: rushing.clear(); w.gas.onRush = (a, b) => { rush(w, a); rush(w, b); }; w.gas.equalise(); break;
    case 2: w.gas.share(); break;
    case 4: w.gas.burn(); break;
    case 6: pipeTick(w, 0.5); freezeTick(w); break;
    case 8: firelocks(w, rushing); blast(w); coreTick(w); musicTick(w); break;
  }
}
const rushing = new Set<number>();
/** Air tearing through a doorway drops the firelock there at once. */
function rush(w: World, k: number) {
  const d = w.doorAt(k % w.w, Math.floor(k / w.w));
  if (!d?.def.door!.firelock || d.door!.state !== DOOR.open || w.tick < (d.busyUntil ?? 0) || !w.trouble(d)) return;
  d.door!.state = DOOR.closing; d.door!.until = w.ticks(0.2); w.refreshSolid(d); w.sound('firelock', d.x, d.y, 0.8, 12);
}
/** Fire breaks windows, and a gale is loud. */
function blast(w: World) {
  const g = w.gas;
  if (g.wind.length && w.tick % 40 < AIR_STEP) { const top = g.wind.reduce((a, b) => (b[2] > a[2] ? b : a)); if (top[2] > 25) w.sound('wind', (top[0] % w.w) + 0.5, Math.floor(top[0] / w.w) + 0.5, Math.min(1, top[2] / 120), 16); }
}

// ---- doors -----------------------------------------------------------------
export function doorOccupied(w: World, d: Ent): boolean {
  const tx = Math.floor(d.x), ty = Math.floor(d.y);
  for (const e of w.near(d.x, d.y, 1)) {
    if (e === d || e.still) continue;
    const r = e.body ? HALF : 0;
    if ((e.body || e.pulledBy || e.locker) && e.x + r > tx && e.x - r < tx + 1 && e.y + r > ty && e.y - r < ty + 1) return true;
  }
  return false;
}

export function openDoor(w: World, d: Ent) {
  if (d.door!.state !== DOOR.closed || (d.p === 'BlastDoor' && d.bolt !== 'open')) return; // only its console lifts that one
  d.door!.state = DOOR.opening; d.door!.until = w.ticks(C.doorOpenOne);
  w.refreshSolid(d);
  if (d.def.door!.firelock) { d.busyUntil = w.ticks(4); return w.sound('firelock', d.x, d.y, 0.6, 10); }
  if (d.p === 'BlastDoor') return w.sound('metal_hit', d.x, d.y, 0.9, 14);
  w.sound(/External/.test(d.p) ? 'airlock_ext_open' : 'airlock_open', d.x, d.y, 0.7);
}
export function closeDoor(w: World, d: Ent): boolean {
  if (d.door!.state !== DOOR.open || d.bolt === 'open' || doorOccupied(w, d)) return false;
  d.door!.state = DOOR.closing; d.door!.until = w.ticks(C.doorCloseOne + C.doorCloseTwo);
  w.refreshSolid(d);
  w.sound(/External/.test(d.p) ? 'airlock_ext_close' : 'airlock_close', d.x, d.y, 0.7);
  return true;
}
/** Someone pushes or presses a door. */
export function tryDoor(w: World, d: Ent, by: Ent) {
  const s = d.door!;
  if (s.state !== DOOR.closed || w.tick < s.denyUntil) return;
  if (d.p === 'BlastDoor') { s.denyUntil = w.ticks(1.5); return w.tell(by.id, 'It is worked from a console somewhere, and only from there.', 'warn'); }
  if (d.welded || (d.powered === false && !d.def.door!.firelock) || (d.def.door!.firelock && (w.trouble(d) || d.mode))) {
    s.denyUntil = w.ticks(1.5);
    return w.tell(by.id, d.welded ? 'It is welded shut.' : d.def.door!.firelock ? 'Danger on the other side. A crowbar would force it.' : 'No power. Tap it to force it by hand, or use a crowbar.', 'warn');
  }
  if (d.loom && by.body && electric(w, d) && jolt(w, by, 1, d)) { s.denyUntil = w.ticks(1.5); return; }
  if (d.bolt === 'shut') { s.denyUntil = w.ticks(1.5); return w.tell(by.id, [w.map.dock, w.map.supply].some((m) => m && m.gate === w.at(Math.floor(d.x), Math.floor(d.y))) ? 'It is bolted shut while no shuttle is docked.' : 'It is bolted shut.', 'warn'); }
  if (w.opens(by, d) || latched(w, by, d)) { const o = across(w, d); if (o && o.bolt !== 'open' && o.door!.state !== DOOR.closed) { closeDoor(w, o); s.denyUntil = w.ticks(0.5); return w.tell(by.id, 'It waits for the other door to shut.', 'info'); } if (by.body && !d.def.door!.firelock && !(d.loom && out(w, d, 'log'))) { (d.uses ??= []).push([Math.floor(w.seconds), w.wornId(by)?.idName ?? 'Unknown']); if (d.uses.length > 12) d.uses.shift(); } return openDoor(w, d); }
  s.denyUntil = w.ticks(C.doorDeny + 0.6);
  w.sound('airlock_deny', d.x, d.y, 0.6);
  w.tell(by.id, 'Access denied.', 'warn');
}

/** The other end of an airlock: two outer doors in a line with only a small chamber between. Never both open at once. */
function across(w: World, d: Ent): Ent | undefined {
  if (!/^AirlockExternal/.test(d.p)) return; const x = Math.floor(d.x), y = Math.floor(d.y);
  for (const [a, b] of DIRS) for (let i = 1; i < 5; i++) { const o = w.doorAt(x + a * i, y + b * i); if (o) { if (i > 1 && /^AirlockExternal/.test(o.p)) return o; break; } if (!w.floorAt(x + a * i, y + b * i) || w.wallId(w.at(x + a * i, y + b * i))) break; }
}

/** Cell doors open by themselves when the time is up. */
/** The ways out of the brig and medbay open from inside without a card, or nobody would ever finish a sentence, or get over being ill. */
function latched(w: World, by: Ent, d: Ent) {
  if (!by.body || by.body.cuffs) return false; const from = w.areaAt(by.x, by.y)?.id, ways = LATCH.filter((l) => !!from && l.inside.includes(from)); if (!ways.length) return false;
  const x = Math.floor(d.x), y = Math.floor(d.y); return DIRS.some(([a, b]) => ways.some((l) => l.out.includes(w.areaAt(x + a, y + b)?.id ?? '')));
}
function cellTick(w: World) { for (const id of w.doors) { const d = w.get(id)!; if (!d.timer || w.seconds < d.timer.until) continue; d.timer = undefined; d.bolt = undefined; openDoor(w, d); d.bolt = 'open'; w.happenings.push({ k: 'cell', door: d.id, open: true }); w.sound('alert', d.x, d.y, 0.6, 9); w.touch(d); } }
function doors(w: World) {
  for (const id of w.doors) {
    const d = w.get(id)!, s = d.door!;
    if (s.state === DOOR.closed || w.tick < s.until || (d.def.door!.firelock && s.state === DOOR.open) || (d.bolt === 'open' && s.state === DOOR.open)) continue;
    if (s.state === DOOR.open && d.powered === false) continue; // nothing to drive it shut
    if (s.state === DOOR.opening) { s.state = DOOR.open; s.until = w.ticks(C.doorOpenTwo + C.autoClose * (!d.loom || !out(w, d, 'timing') ? 1 : (d.loom.till.timing ?? 0) > w.tick ? 0.5 : 0.01)); }
    else if (s.state === DOOR.open) { if (d.loom && crush(w, d)) s.until = w.ticks(2); else if (!closeDoor(w, d)) s.until = w.ticks(1); }
    else if (s.state === DOOR.closing) { s.state = DOOR.closed; s.until = 0; }
    w.refreshSolid(d);
  }
}

// ---- thrown and dragged things ----------------------------------------------
function thrown(w: World) {
  for (const id of w.moving) {
    const e = w.get(id);
    if (!e?.fly) { w.moving.delete(id); continue; }
    const f = e.fly, nx = e.x + f.vx * DT, ny = e.y + f.vy * DT;
    const tx = Math.floor(nx), ty = Math.floor(ny);
    // Thrown items clear tables and machines, but not walls, windows or shut doors.
    const door = w.doorAt(tx, ty);
    if (!w.inside(tx, ty) || w.wallAt(tx, ty) || (door && door.door!.state !== DOOR.open && door.door!.state !== DOOR.opening)) { land(w, e); continue; }
    w.moveTo(e, nx, ny);
    if (e.def.thrown || isBola(e)) { const hit = [...w.near(nx, ny, 0.55)].find((t) => t.body && t.id !== f.by && !t.body.inside && !t.body.eye && t.body.beast !== 'revenant' && t.body.beast !== 'blob' && t.body.life.state !== IS_DEAD && Math.hypot(t.x - nx, t.y - ny) < 0.5); if (hit) { const by = w.get(f.by ?? 0); if (e.def.thrown) hurtBody(w, hit, e.def.thrown, { by }); pricked(w, e, hit); w.sound('slash', hit.x, hit.y, 0.8, 9); if (by) w.log(by.id, `hit ${hit.body!.name} with a thrown ${e.def.name}`); if (!snag(w, e, hit)) land(w, e); continue; } }
    if (--f.left <= 0) land(w, e);
  }
}
/** A dart that comes down on a dartboard. How well depends on how far off they stood. */
function dart(w: World, e: Ent, by?: Ent): boolean {
  const t = [...w.near(e.x, e.y, 1.1)].find((q) => q.p === 'TargetDarts'); if (!t || !by?.body) return false; const d = Math.hypot(by.x - t.x, by.y - t.y), miss = Math.abs(w.rng.range(-1, 1) + w.rng.range(-1, 1)) * (0.35 + d * 0.13), n = miss < 0.09 ? 50 : miss < 0.2 ? 25 : miss < 1.35 ? (1 + w.rng.int(20)) * (w.rng.chance(0.12) ? 3 : w.rng.chance(0.1) ? 2 : 1) : 0;
  w.toFloor(e, t.x, t.y + 0.75); w.sound(n ? 'click' : 'drop', t.x, t.y, 0.7, 8); for (const q of w.crew()) if (Math.hypot(q.x - t.x, q.y - t.y) < 7) w.tell(q.id, `${q === by ? 'You throw' : `${w.nameOf(by)} throws`} ${n === 50 ? 'a bullseye, 50' : n ? String(n) : 'wide of the board'}.`); w.log(by.id, n === 50 ? 'threw a bullseye' : `scored ${n} at darts`); if (n === 50) w.round?.moment(`${by.body.name} threw a bullseye.`); w.happenings.push({ k: 'game', g: 'darts', x: t.x, y: t.y, who: by.body.name, whom: [String(n)] }); return true;
}
function land(w: World, e: Ent) { const by = w.get(e.fly?.by ?? 0); delete e.fly; w.moving.delete(e.id); if (/^Dart/.test(e.p) && dart(w, e, by)) return; if (e.def.impact) return goOff(w, e, e.fuse?.by ?? 0); if (sloshes(e)) burstOpen(w, e, by); w.sound('drop', e.x, e.y, 0.5, 7); }

export function letGo(w: World, e: Ent) {
  const t = w.get(e.body!.pulling);
  if (e.body!.pulling) e.body!.invVer++; e.body!.pulling = 0; e.body!.grip = 0;
  if (!t) return;
  t.pulledBy = undefined;
  if (t.body || t.def.item || isBed(t)) return w.refreshSolid(t);
  // Crates and lockers settle onto the nearest free tile so nobody is walled in by half a crate.
  let best: [number, number] | null = null, bd = 9;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const tx = Math.floor(t.x) + dx, ty = Math.floor(t.y) + dy, d = Math.hypot(tx + 0.5 - t.x, ty + 0.5 - t.y);
    if (d < bd && !w.blocked(tx, ty) && w.floorAt(tx, ty) && !(w.doorAt(tx, ty)) && !bodyOn(w, tx, ty)) { bd = d; best = [tx + 0.5, ty + 0.5]; }
  }
  if (best) w.moveTo(t, best[0], best[1]);
  w.refreshSolid(t);
}
function bodyOn(w: World, tx: number, ty: number) {
  for (const o of w.near(tx + 0.5, ty + 0.5, 0.8)) if (o.body && !o.body.inside && Math.abs(o.x - tx - 0.5) < 0.5 + HALF - 0.05 && Math.abs(o.y - ty - 0.5) < 0.5 + HALF - 0.05) return true;
  return false;
}

function dragged(w: World) {
  for (const id of w.bodies) {
    const e = w.get(id)!, t = w.get(e.body!.pulling);
    if (!e.body!.pulling) continue;
    if (!t || t.holder || e.body!.inside || e.body!.downUntil > w.tick) { letGo(w, e); continue; }
    const dx = e.x - t.x, dy = e.y - t.y, d = Math.hypot(dx, dy);
    if (d > 2.4) { w.tell(e.id, `You lose your grip on ${t.body ? w.nameOf(t) : `the ${t.def.name}`}.`); letGo(w, e); continue; }
    if (d > 0.95) {
      const s = Math.min(d - 0.95, C.runSpeed * DT * 1.2) / d;
      const m = { x: t.x, y: t.y };
      slide(m, dx * s, dy * s, w.blocked);
      w.moveTo(t, m.x, m.y); wheel(w, t);
    }
  }
}

// ---- bodies ----------------------------------------------------------------
export const isDown = (w: World, e: Ent) => e.body!.downUntil > w.tick || e.body!.life.state > 0;

/** Boots that hold a deck by themselves. */
const GRIPS = /BootsMag/;
/** No weight on their feet though there is a deck under them: the gravity has gone. */
const weightless = (w: World, e: Ent) => { const b = e.body!; return w.floaty && !b.beast && !b.chassis && !b.slots._mech && !b.jet && !b.pulling && !e.pulledBy && !GRIPS.test(w.get(b.slots.shoes)?.p ?? ''); };
/** Nothing within arm's reach to take hold of. */
const reachless = (w: World, e: Ent) => { const x = Math.floor(e.x), y = Math.floor(e.y); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (w.blocked(x + i, y + j)) return false; return true; };
/** Out of reach of everything, in space or on a station with no gravity: only a push will move them. */
export const adriftAt = (w: World, e: Ent) => w.adrift(e.x, e.y) || (weightless(w, e) && reachless(w, e));
/** The same, and already moving. Feet that are on the floor are good for one push off it, so nobody hangs there for good. */
const afloat = (w: World, e: Ent) => w.adrift(e.x, e.y) || (Math.hypot(e.body!.driftX, e.body!.driftY) > 0.01 && adriftAt(w, e));

/** Speed multiplier the client also needs for prediction. */
export function speedFactor(w: World, e: Ent): number {
  const b = e.body!;
  if (b.eye) return b.life.state || flat(e) ? 0 : 1.6;
  if (b.slots._mech) { const m = suitOf(w, e)!; return isDown(w, e) || b.inside || w.adrift(e.x, e.y) ? 0 : suitPace(w, m) * (b.pulling ? PULL_FACTOR : 1); }
  if (b.beast) { const k = kindOf(e)!; return isDown(w, e) || b.inside || (!k.flies && w.adrift(e.x, e.y)) ? 0 : (k.big ? 1 : tangle(w, e)) * ((b.slowUntil ?? 0) > w.tick ? 0.5 : 1) * speeds(w, e, k); }
  if (b.inside > 0 && !isDown(w, e)) { const s = shellOf(w.get(b.inside)); if (s && !(s === 'box' && w.get(b.inside)!.locker!.open)) return s === 'box' ? 0.8 : 1; }
  if (heldBy(w, e) || braced(w, e)) return 0;
  if (isDown(w, e) || b.seat || b.inside || (!hovers(e) && !b.jet && afloat(w, e))) return 0;
  return (w.floaty && !hovers(e) && !GRIPS.test(w.get(b.slots.shoes)?.p ?? '') ? GADGETS.gravity.speed : 1) * tangle(w, e) * ((b.slowUntil ?? 0) > w.tick ? 0.5 : 1) * (isBola(snagOf(w, e)) ? GADGETS.bolaSpeed : 1) * (b.pulling && !isBed(w.get(b.pulling)) ? PULL_FACTOR : 1) * (b.chassis ? (flat(e) ? 0.25 : CHASSIS[b.chassis]?.speed ?? 1) : limp(w, e));
}

/** One movement step. Runs only on the authority; the client predicts with the same `slide`. */
export function walk(w: World, e: Ent, i: MoveInput) {
  const b = e.body!;
  if (b.eye) { const [x, y] = wish(i, Math.round(speedFactor(w, e) * 100) / 100); b.eye.x = Math.max(1, Math.min(w.w - 1, b.eye.x + x)); b.eye.y = Math.max(1, Math.min(w.h - 1, b.eye.y + y)); return; }
  if (b.life.state) return; // out cold or dead: nobody pushes a drawer open from in there
  const pushing = Math.hypot(i.dx, i.dy) > 20; if (pushing && b.cam) { b.cam = 0; b.ui = 0; return; }
  if (b.inside > 0 && shellOf(w.get(b.inside))) return pushing && !isDown(w, e) ? drive(w, e, w.get(b.inside)!, i, wish) : undefined;
  if (pushing && heldBy(w, e)) { wriggle(w, e); return; }
  if (pushing && b.inside) return b.inside < 0 || swallowed(w, e) ? undefined : struggle(w, e);
  if (pushing && b.seat && !isDown(w, e)) {
    // Standing up takes a moment, so brushing the stick does not tip you out of a chair.
    if (!b.standAt) b.standAt = w.ticks(0.25);
    else if (w.tick >= b.standAt) stand(w, e);
    return;
  }
  if (!pushing) { b.standAt = 0; b.resistAt = b.inside ? b.resistAt : 0; }
  const f = Math.round(speedFactor(w, e) * 100) / 100, [vx, vy] = wish(i, f); // the client is told whole per cents
  if (!vx && !vy) return;
  const light = weightless(w, e); if (light || !w.floorAt(Math.floor(e.x), Math.floor(e.y))) { b.driftX = vx; b.driftY = vy; }
  const x0 = e.x, y0 = e.y, m = { x: e.x, y: e.y };
  const bump = slide(m, vx, vy, (b.phase ?? 0) > w.tick || b.beast === 'revenant' || b.beast === 'blob' ? (tx, ty) => !w.inside(tx, ty) : w.blocked);
  e.dir = dirOf(i.dx, i.dy, e.dir);
  w.moveTo(e, m.x, m.y);
  if (bump) { const d = w.doorAt(bump[0], bump[1]); if (d) tryDoor(w, d, e); else shove(w, e, bump[0], bump[1], i.dx, i.dy); }
  if (b.slots._mech) { stride(w, suitOf(w, e)!, e, Math.hypot(e.x - x0, e.y - y0)); return; }
  if (light) return; footsteps(w, e, Math.hypot(e.x - x0, e.y - y0), i.run);
  if (i.run) slip(w, e, vx, vy);
}

/** Walking into a crate or a canister moves it along, if there is room behind it. */
function shove(w: World, e: Ent, tx: number, ty: number, dx: number, dy: number) {
  const b = e.body!; let t: Ent | undefined; for (const i of w.on(tx, ty)) { const q = w.get(i)!; if (!q.holder && !q.body && !q.def.item && q.id !== b.pulling && /Crate|Canister|(Water|Fuel)Tank/.test(q.p)) { t = q; break; } } if (!t) return;
  if (b.lean?.id !== t.id || w.tick - b.lean.last > 3) { b.lean = { id: t.id, at: w.tick, last: w.tick }; return; } b.lean.last = w.tick; if (w.tick - b.lean.at < TICK_RATE * 0.5) return;
  const [ox, oy] = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)], nx = tx + ox, ny = ty + oy; if (Math.floor(e.x) + ox !== tx || Math.floor(e.y) + oy !== ty) return;
  if (w.blocked(nx, ny) || w.doorAt(nx, ny) || !w.floorAt(nx, ny) || [...w.on(nx, ny)].some((i) => w.get(i)!.body && !w.get(i)!.body!.inside)) return;
  b.lean = undefined; w.moveTo(t, nx + 0.5, ny + 0.5); w.sound('thud', t.x, t.y, 0.25, 7); w.touch(t);
}
function footsteps(w: World, e: Ent, dist: number, run: boolean) {
  const b = e.body!;
  b.stepped += dist;
  if (b.stepped < (run ? 2 : 1.6)) return;
  b.stepped = 0;
  const shoes = w.get(b.slots.shoes);
  const f = w.map.floors[w.floorAt(Math.floor(e.x), Math.floor(e.y)) - 1]; if (!f) return;
  const kind = shoes && /Clown/.test(shoes.p) ? 'clownstep' : (TILES[f]?.steps ?? 'FootstepFloor').replace('Footstep', 'step_').toLowerCase();
  w.sound(kind, e.x, e.y, run ? 0.35 : 0.12, run ? 9 : 4);
}

function slip(w: World, e: Ent, vx: number, vy: number) {
  if (e.body!.chassis || (e.body!.beast && kindOf(e)?.sure)) return;
  if (w.get(e.body!.slots.shoes)?.def.noSlip) return;
  for (const o of w.near(e.x, e.y + 0.2, 0.4)) {
    if (!(o.def.slip || o.gene?.g.slip) || o.fly || Math.abs(o.x - e.x) > 0.4 || Math.abs(o.y - e.y - 0.2) > 0.4) continue;
    if (o.p === 'Puddle' && !slick(o)) continue;
    if (o.def.bomb && !o.holder) { goOff(w, o, o.touchedBy ?? 0); return; }
    const s = o.def.slip ?? { stun: 0.5, down: 1.5, force: 1.5 };
    knockDown(w, e, s.down);
    const len = Math.hypot(vx, vy) || 1;
    e.body!.slideX = (vx / len) * C.runSpeed * s.force * 0.6; e.body!.slideY = (vy / len) * C.runSpeed * s.force * 0.6;
    e.body!.slideUntil = w.ticks(0.35);
    w.sound('slip', e.x, e.y, 0.9); w.round?.count('slips', e.id);
    w.tell(e.id, `You slip on the ${o.def.name}!`, 'warn');
    w.log(e.id, `slipped on the ${o.def.name}`);
    return;
  }
}

export function knockDown(w: World, e: Ent, sec: number, keep = false) {
  const b = e.body!;
  b.downUntil = Math.max(b.downUntil, w.ticks(sec));
  if (b.seat) stand(w, e);
  stopDoing(w, e);
  if (!keep) for (const id of b.hands) { const it = w.get(id); if (it && !clings(it)) w.toFloor(it, ...scatter(w, e.x, e.y)); }
  if (b.pulling) letGo(w, e);
}
/** A spot near a point that is not inside a wall. */
export function scatter(w: World, x: number, y: number, r = 0.35): [number, number] {
  for (let i = 0; i < 6; i++) { const nx = x + w.rng.range(-r, r), ny = y + w.rng.range(-r, r); if (!w.wallAt(Math.floor(nx), Math.floor(ny))) return [nx, ny]; }
  return [x, y];
}

export function stand(w: World, e: Ent) { e.body!.seat = 0; e.body!.standAt = 0; w.sound('unbuckle', e.x, e.y, 0.4, 6); }

function bodyTick(w: World, e: Ent) {
  const b = e.body!;
  if (tucked(w, e)) { const q = w.get(b.inside)!; w.moveTo(e, q.x, q.y); return; } live(w, e); carryOn(w, e);
  if (!b.inside && !b.pulling && !e.pulledBy && !(b.beast && kindOf(e)!.flies) && !hovers(e) && !b.jet && !b.seat && afloat(w, e)) { // no footing and nothing to hold: you keep going
    const m = { x: e.x, y: e.y }; if (slide(m, b.driftX, b.driftY, w.blocked)) { b.driftX *= -0.4; b.driftY *= -0.4; } w.moveTo(e, m.x, m.y);
  }
  else if (w.floaty && (b.driftX || b.driftY) && w.floorAt(Math.floor(e.x), Math.floor(e.y))) b.driftX = b.driftY = 0; // caught hold of something
  if (b.slideUntil > w.tick) {
    const m = { x: e.x, y: e.y };
    slide(m, b.slideX * DT, b.slideY * DT, w.blocked);
    w.moveTo(e, m.x, m.y);
  }
  if (b.seat) { const s = w.get(b.seat); if (!s || Math.hypot(s.x - e.x, s.y - e.y) > 1) b.seat = 0; else if (s.pulledBy) w.moveTo(e, s.x, s.y); }
  if (b.inside) { const l = w.get(b.inside); if (l) w.moveTo(e, l.x, l.y); else if (b.inside > 0) b.inside = 0; }
}

// ---- lockers ---------------------------------------------------------------
export function openLocker(w: World, l: Ent) {
  if (l.pyre || l.welded) return; const ty = l.y + (l.def.locker!.tray ?? 0); l.locker!.open = true;
  // Laid out side by side rather than in a heap, so a fingertip can choose one.
  const list = [...l.items!], cols = Math.ceil(Math.sqrt(list.length)), rows = Math.ceil(list.length / cols), gap = (n: number) => (n > 1 ? Math.min(0.46, 0.9 / n) : 0);
  list.forEach((id, i) => w.toFloor(w.get(id)!, l.x + ((i % cols) - (cols - 1) / 2) * gap(cols), ty + (Math.floor(i / cols) - (rows - 1) / 2) * gap(rows)));
  for (const id of w.bodies) { const b = w.get(id)!; if (b.body!.inside === l.id) { b.body!.inside = 0; b.body!.resistAt = 0; if (ty !== l.y) w.moveTo(b, l.x, ty); } }
  w.refreshSolid(l); letOut(w, l);
  w.sound('locker_open', l.x, l.y, 0.6);
}
/** One of those lockers. Everything in it is in another one now, and so is the habit. */
function warp(w: World, l: Ent) {
  const who = [...w.bodies, ...w.beasts].map((i) => w.get(i)!).filter((e) => e.body!.inside === l.id); if (!who.length && !l.items?.length) return; const to = [...w.ents.values()].filter((e) => e !== l && e.locker && !e.locker.open && !e.holder && !e.welded && !/Crate/.test(e.p)); if (!to.length) return; const t = w.rng.pick(to);
  for (const e of who) { e.body!.inside = t.id; e.body!.trail = []; w.moveTo(e, t.x, t.y); w.tell(e.id, 'Everything folds. This is not the same locker.'); } for (const i of [...(l.items ?? [])]) { const e = w.get(i); if (e) w.put(e, t, 'store'); } l.locker!.warp = false; t.locker!.warp = true; w.sound('blink', l.x, l.y, 0.6, 8); w.sound('blink', t.x, t.y, 0.6, 8);
}
export function closeLocker(w: World, l: Ent) {
  l.locker!.open = false;
  let room = (l.def.locker!.capacity ?? 30) - l.items!.length;
  const tray = l.def.locker!.tray ?? 0, tx = Math.floor(l.x), ty = Math.floor(l.y + tray), found = [...w.on(tx, ty)]; if (l.p === 'BodyBag') { const flat = (i: number) => { const q = w.get(i)!; return q.body ? (isDown(w, q) ? 2 : 1) : 0; }; found.sort((a, b) => flat(b) - flat(a)); } if (tray) found.sort((a, b) => +!!w.get(b)!.body - +!!w.get(a)!.body);
  for (const id of found) {
    const e = w.get(id)!;
    if (e === l || room <= 0) continue;
    if (e.body && !e.body.seat && (tray ? true : Math.hypot(e.x - l.x, e.y - l.y) < 0.45) && !e.body.inside && !e.body.eye) { if (e.body.pulling) letGo(w, e); e.body.inside = l.id; w.moveTo(e, l.x, l.y); room--; }
    else if (e.def.item && !e.fly) { w.put(e, l, 'store'); room--; }
  }
  w.refreshSolid(l);
  w.sound('locker_close', l.x, l.y, 0.6); if (l.locker!.warp) warp(w, l);
}
/** Five seconds, and then there is only ash. Whoever is in there goes with it, alive or not. */
export function cremate(w: World, a: Ent, l: Ent): boolean {
  if (l.pyre || l.locker!.open) return false; if (!l.items!.length && ![...w.bodies, ...w.beasts].some((i) => w.get(i)!.body!.inside === l.id)) { w.tell(a.id, 'There is nothing in it.'); return false; }
  l.pyre = [w.ticks(l.def.burns!), a.id]; l.on = true; w.pyres.add(l.id); w.sound('burning', l.x, l.y, 0.8, 10); w.touch(l); w.log(a.id, `lit the ${l.def.name}`); return true;
}
function burnt(w: World, l: Ent) {
  const by = l.pyre![1]; l.pyre = undefined; l.on = false; w.pyres.delete(l.id); w.touch(l); let n = 0; const spill = (e: Ent) => { for (const i of [...(e.items ?? [])]) { const q = w.get(i); if (q) spill(q); } if (PRECIOUS.test(e.p)) w.toFloor(e, l.x, l.y + 1); else w.remove(e); };
  for (const i of [...l.items!]) { const e = w.get(i); if (e) { spill(e); n++; } }
  for (const i of [...w.bodies, ...w.beasts]) { const e = w.get(i), b = e?.body; if (!e || !b || b.inside !== l.id) continue; n++;
    if (b.life.state !== IS_DEAD) { b.life.byId = by; b.life.hurtAt = w.tick; b.life.by = w.get(by)?.body?.name ?? 'the fire'; b.life.dmg.Heat = (b.life.dmg.Heat ?? 0) + 400; die(w, e); }
    for (const q of [...b.hands, ...Object.values(b.slots)]) { const it = w.get(q); if (it) spill(it); } b.ash = true; b.inside = -1; b.lookVer++; b.invVer++; w.round?.moment(`${b.name} was cremated.`); }
  if (n) w.create('Ash', l.x, l.y + 0.9); openLocker(w, l); w.sound('ding', l.x, l.y, 0.7, 8);
}
export function pyreTick(w: World) { for (const id of w.pyres) { const l = w.get(id); if (!l?.pyre) w.pyres.delete(id); else if (w.tick >= l.pyre[0]) burnt(w, l); } }
function struggle(w: World, e: Ent) {
  if (climbOut(w, e) !== null) return; const b = e.body!, l = w.get(b.inside)!; if (l.pyre) return;
  if (!l.locker!.locked) return openLocker(w, l);
  if (!b.resistAt) { b.resistAt = w.ticks(RESIST_SECONDS); w.tell(e.id, `It is locked. Forcing it open will take about ${RESIST_SECONDS / 60} minutes. Shouting may be quicker.`, 'warn'); }
  if (w.tick % (TICK_RATE * 2) === 0) w.sound('locker_bang', l.x, l.y, 0.8, 12);
  if (w.tick >= b.resistAt) { l.locker!.locked = false; openLocker(w, l); }
}

/** Guns with their own little reactor, and the few vessels that fill themselves. */
function refill(w: World, sec: number) {
  for (const e of w.ents.values()) { const f = e.def.refill; if (!f) continue; if (f.charge && e.def.battery && e.charge != null) e.charge = Math.min(e.def.battery.max, e.charge + f.charge * sec);
    if (f.soln && e.def.soln && e.soln) for (const [k, n] of Object.entries(f.soln)) { let have = 0; for (const q of Object.values(e.soln)) have += q; const more = Math.min(n * sec, e.def.soln.max - have); if (more > 0) e.soln[k] = (e.soln[k] ?? 0) + more; } }
}
