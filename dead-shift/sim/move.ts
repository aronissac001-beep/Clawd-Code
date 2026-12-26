// Movement shared by the simulation and the client's prediction. Both must run
// exactly this code, or a player's own character will jitter.
import { C } from './content.ts';

export const TICK_RATE = 20;
export const DT = 1 / TICK_RATE;
export const WALK = C.walkSpeed, RUN = C.runSpeed;
export const PULL_FACTOR = 0.95; // SS14 PullerComponent
/** Half-width of a body when it meets walls and furniture. */
export const HALF = 0.3;

export interface Mover { x: number; y: number }
/** Joystick position from -127 to 127 on each axis, plus whether it is pushed far enough to run. */
export interface MoveInput { dx: number; dy: number; run: boolean }
export type Blocked = (tx: number, ty: number) => boolean;

/** Where the push would go this tick. SS14 friction and acceleration at 20 ticks a second reach full speed at once. */
export function wish(i: MoveInput, factor: number): [number, number] {
  const len = Math.hypot(i.dx, i.dy);
  if (len < 1) return [0, 0];
  const v = (i.run ? RUN : WALK) * factor * DT / len;
  return [i.dx * v, i.dy * v];
}

const hits = (b: Blocked, x: number, y: number) =>
  b(Math.floor(x - HALF), Math.floor(y - HALF)) || b(Math.floor(x + HALF), Math.floor(y - HALF)) ||
  b(Math.floor(x - HALF), Math.floor(y + HALF)) || b(Math.floor(x + HALF), Math.floor(y + HALF));

/**
 * Moves a body by (vx, vy) and slides it along anything solid. Returns the tile it
 * pushed against, so the caller can open a door by walking into it.
 */
export function slide(m: Mover, vx: number, vy: number, b: Blocked): [number, number] | null {
  let bump: [number, number] | null = null;
  // If something solid appeared on top of us, allow any move rather than trapping the body.
  const stuck = hits(b, m.x, m.y);
  if (vx) {
    const nx = m.x + vx;
    if (stuck || !hits(b, nx, m.y)) m.x = nx;
    else {
      const edge = vx > 0 ? Math.floor(nx + HALF) - HALF - 1e-4 : Math.floor(nx - HALF) + 1 + HALF + 1e-4;
      if (Math.abs(edge - m.x) <= Math.abs(vx) && !hits(b, edge, m.y)) m.x = edge;
      bump = [Math.floor(m.x + Math.sign(vx) * (HALF + 0.1)), Math.floor(m.y)];
      if (Math.abs(vy) < Math.abs(vx) * 0.4) nudge(m, 'y', Math.abs(vx), b, bump[0]);
    }
  }
  if (vy) {
    const ny = m.y + vy;
    if (stuck || !hits(b, m.x, ny)) m.y = ny;
    else {
      const edge = vy > 0 ? Math.floor(ny + HALF) - HALF - 1e-4 : Math.floor(ny - HALF) + 1 + HALF + 1e-4;
      if (Math.abs(edge - m.y) <= Math.abs(vy) && !hits(b, m.x, edge)) m.y = edge;
      const by: [number, number] = [Math.floor(m.x), Math.floor(m.y + Math.sign(vy) * (HALF + 0.1))];
      if (Math.abs(vx) < Math.abs(vy) * 0.4) nudge(m, 'x', Math.abs(vy), b, by[1]);
      if (!bump || Math.abs(vy) > Math.abs(vx)) bump = by;
    }
  }
  return bump;
}

/** Thumbs are imprecise: clipping a doorway's corner slides you into the gap instead of stopping you. */
function nudge(m: Mover, axis: 'x' | 'y', step: number, b: Blocked, ahead: number) {
  const cur = m[axis], tile = Math.floor(cur), centre = tile + 0.5;
  const open = axis === 'y' ? !b(ahead, tile) : !b(tile, ahead);
  if (!open || Math.abs(cur - centre) < 1e-3) return;
  const next = cur + Math.sign(centre - cur) * Math.min(step, Math.abs(centre - cur));
  if (!(axis === 'y' ? hits(b, m.x, next) : hits(b, next, m.y))) m[axis] = next;
}
