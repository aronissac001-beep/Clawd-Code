// Board geometry in world units. The board lies in the XZ plane, centred on the
// origin; +Z points at the viewer (south). Payday (tile 0) is bottom-right and the
// tiles run clockwise as seen from above: bottom row right->left, then up the left
// side, along the top, and down the right side.

export const W = 1; // tile width along an edge
export const C = 1.6; // corner size and tile depth
export const S = 2 * C + 9 * W; // board size (12.2)
export const H = S / 2;
export const BOARD_TOP = 0.32; // y of the playing surface

export interface TileRect {
  /** Centre in world XZ. */
  x: number;
  z: number;
  /** three.js rotation.y that maps an object's local +X to the tile's u axis. */
  rot: number;
  side: number;
  corner: boolean;
}

export function tileRect(i: number): TileRect {
  const side = Math.floor(i / 10);
  const k = i % 10;
  const corner = k === 0;
  const d = corner ? 0 : C + (k - 0.5) * W;
  let x = 0;
  let z = 0;
  switch (side) {
    case 0: x = corner ? H - C / 2 : H - d; z = H - C / 2; break;
    case 1: x = -H + C / 2; z = corner ? H - C / 2 : H - d; break;
    case 2: x = corner ? -H + C / 2 : -H + d; z = -H + C / 2; break;
    default: x = H - C / 2; z = corner ? -H + C / 2 : -H + d; break;
  }
  return { x, z, rot: -side * (Math.PI / 2), side, corner };
}

/**
 * Local tile frame to world XZ. u runs along the edge (to the right of a player
 * sitting at that edge), v points toward the outer edge of the board.
 */
export function tileLocal(i: number, u: number, v: number): { x: number; z: number } {
  const r = tileRect(i);
  const th = r.side * (Math.PI / 2);
  const c = Math.cos(th);
  const s = Math.sin(th);
  return { x: r.x + u * c - v * s, z: r.z + u * s + v * c };
}

/** Where a player's token stands on a tile (slot = seat index, spreading players out). */
export function tokenSpot(i: number, seat: number, inJail = false): { x: number; z: number } {
  if (i === 10) {
    // Lockup corner: the cell is the inner square, visitors walk along the outer edges.
    if (inJail) {
      const off = [[-0.3, -0.3], [-0.62, -0.3], [-0.3, -0.62], [-0.62, -0.62], [-0.05, -0.45], [-0.45, -0.05]][seat];
      return tileLocal(i, off[0], off[1]);
    }
    const vis = [[0.6, -0.55], [0.6, -0.15], [0.6, 0.25], [-0.55, 0.6], [-0.15, 0.6], [0.6, 0.62]][seat];
    return tileLocal(i, vis[0], vis[1]);
  }
  const r = tileRect(i);
  if (r.corner) {
    const off = [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3], [0, -0.55], [0, 0.55]][seat];
    return tileLocal(i, off[0], off[1]);
  }
  const off = [[-0.22, -0.05], [0.22, -0.05], [-0.22, 0.32], [0.22, 0.32], [-0.22, 0.62], [0.22, 0.62]][seat];
  return tileLocal(i, off[0], off[1]);
}

/** Point on a street's colour band where building slot n (0-3, or 'hotel') goes. */
export function buildSpot(i: number, n: number | 'hotel'): { x: number; z: number } {
  const v = -C / 2 + 0.2;
  const u = n === 'hotel' ? 0 : -0.33 + n * 0.22;
  return tileLocal(i, u, v);
}

/** Centre of the Lockup cell. */
export const JAIL_CELL = { u: -0.32, v: -0.32, size: 0.92 };

/** Owner marker: a strip along the outer edge of the tile. */
export function ownerSpot(i: number): { x: number; z: number; rot: number } {
  const p = tileLocal(i, 0, C / 2 - 0.11);
  return { ...p, rot: tileRect(i).rot };
}
