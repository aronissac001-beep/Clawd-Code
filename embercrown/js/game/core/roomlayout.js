// Symmetric room layouts (v0.5.0.2): where a stamp's furniture goes when the stamp command carries
// layout 'sym'. Pure and deterministic: no state, no content reads; the caller passes sizes and roles.
// The layout is worked in a canonical frame with the door on the near (bottom) wall, mirrored about the
// axis through the door (the centre column, or the two centre columns on an even width), then turned to
// the real door side. Rules: the aisle (the centre column or columns) stays clear from the door to the
// far wall, except one centred piece against the far wall; pieces go in mirrored pairs (shelves and casks
// along the side walls, beds head to the wall in rows, tables in the side bands with chairs on both long
// sides, lights in a pair on the side walls); every free tile stays reachable from the door and every
// piece touches a reachable free tile; counts never exceed the caller's budgets.

/** Door sides, in the order the toolbar shows them. */
export const SIDES = Object.freeze(['N', 'E', 'S', 'W']);

/**
 * The canonical frame of an interior w x h with the door on `side`: { cw, cd, toReal(u, v) -> [x, y] }.
 * cw runs along the door wall, cd from the far wall (v = 0) to the door (v = cd - 1).
 */
export function frameOf(w, h, side) {
  if (side === 'N') return { cw: w, cd: h, toReal: (u, v) => [w - 1 - u, h - 1 - v] };
  if (side === 'E') return { cw: h, cd: w, toReal: (u, v) => [v, u] };
  if (side === 'W') return { cw: h, cd: w, toReal: (u, v) => [w - 1 - v, u] };
  return { cw: w, cd: h, toReal: (u, v) => [u, v] };
}
/** The aisle columns of a canonical width: the centre one (odd) or two (even). */
export const aisleCols = (cw) => (cw & 1 ? [(cw - 1) >> 1] : cw >= 2 ? [cw / 2 - 1, cw / 2] : [0]);

/**
 * Lay out a room's furniture.
 * @param {object} o
 *   w, h      interior size (tiles)
 *   side      'N' | 'E' | 'S' | 'W' (the wall the door is in)
 *   door      the door's interior tile index along that wall, in real coordinates (x for N/S, y for E/W);
 *             default the side's middle
 *   items     [{ id, size: [a, b], role: 'focal' | 'table' | 'seat' | 'bed' | 'wall' | 'light', n }]
 * @returns {{ pieces: [{ id, x, y, w, h, axis }], cw, cd, aisle: number[], doorTile: [x, y] }}
 *   x, y, w, h are interior coordinates in the real frame; axis marks a centred piece whose parity could
 *   not match the room's (a 1-wide piece in an even room), the one allowed break in the mirror.
 */
export function layoutRoom(o) {
  const { w, h } = o;
  const side = SIDES.includes(o.side) ? o.side : 'S';
  const F = frameOf(w, h, side);
  const { cw, cd } = F;
  const aisle = aisleCols(cw);
  // the door column in the canonical frame
  let dcol = aisle[0];
  if (o.door !== undefined && o.door !== null) {
    for (let u = 0; u < cw; u++) { const [x, y] = F.toReal(u, cd - 1); if ((side === 'N' || side === 'S' ? x : y) === o.door) { dcol = u; break; } }
  }
  const prot = new Set(aisle.concat(dcol));
  const L = Math.min(...prot);                       // columns 0..L-1 are the left band, mirrored on the right
  const mir = (u, pw = 1) => cw - u - pw;
  const grid = new Int16Array(cw * cd).fill(-1);
  const pieces = [];
  const budget = new Map();
  for (const it of o.items || []) budget.set(it.id, (budget.get(it.id) || 0) + Math.max(0, it.n | 0));
  const inside = (p) => p.u >= 0 && p.v >= 0 && p.u + p.pw <= cw && p.v + p.pd <= cd;
  const cells = (p) => { const out = []; for (let v = p.v; v < p.v + p.pd; v++) for (let u = p.u; u < p.u + p.pw; u++) out.push(v * cw + u); return out; };
  const start = (cd - 1) * cw + dcol;
  /** Centred pieces keep to the far rows: the aisle stays clear for the near half of the room at least. */
  const farRows = cd - Math.max(1, cd >> 1);

  /** Every free tile reachable from the door tile, and every piece touching a reachable free tile. */
  function sound() {
    if (grid[start] >= 0) return false;
    const seen = new Uint8Array(cw * cd), q = [start];
    seen[start] = 1;
    while (q.length) {
      const i = q.pop(), u = i % cw, v = (i / cw) | 0;
      for (const [a, b] of [[u + 1, v], [u - 1, v], [u, v + 1], [u, v - 1]]) {
        if (a < 0 || b < 0 || a >= cw || b >= cd) continue;
        const j = b * cw + a;
        if (!seen[j] && grid[j] < 0) { seen[j] = 1; q.push(j); }
      }
    }
    for (let i = 0; i < grid.length; i++) if (grid[i] < 0 && !seen[i]) return false;
    const touch = new Uint8Array(pieces.length);
    for (let i = 0; i < grid.length; i++) {
      if (!seen[i]) continue;
      const u = i % cw, v = (i / cw) | 0;
      for (const [a, b] of [[u + 1, v], [u - 1, v], [u, v + 1], [u, v - 1]]) {
        if (a < 0 || b < 0 || a >= cw || b >= cd) continue;
        const k = grid[b * cw + a];
        if (k >= 0) touch[k] = 1;
      }
    }
    return touch.every((x) => x === 1);
  }
  /** Try a unit (one centred piece or a mirrored pair); keep it if it fits the budget and the rules. A unit may
   *  use the aisle columns only in rows above onAxis (a centred piece against the far wall). */
  function tryUnit(id, list, onAxis = 0) {
    const uniq = [];
    for (const p of list) if (!uniq.some((x) => x.u === p.u && x.v === p.v && x.pw === p.pw && x.pd === p.pd)) uniq.push(p);
    if ((budget.get(id) || 0) < uniq.length) return false;
    const all = [];
    for (const p of uniq) {
      if (!inside(p)) return false;
      for (const c of cells(p)) {
        if (grid[c] >= 0 || all.includes(c)) return false;
        const u = c % cw, v = (c / cw) | 0;
        if (prot.has(u) && !(v < onAxis)) return false;
      }
      all.push(...cells(p));
    }
    const base = pieces.length;
    uniq.forEach((p, k) => { pieces.push({ id, ...p }); for (const c of cells(p)) grid[c] = base + k; });
    if (sound()) { budget.set(id, budget.get(id) - uniq.length); return true; }
    for (let k = pieces.length - 1; k >= base; k--) { for (const c of cells(pieces[k])) grid[c] = -1; pieces.pop(); }
    return false;
  }
  const pair = (id, u, v, pw, pd) => tryUnit(id, [{ u, v, pw, pd }, { u: mir(u, pw), v, pw, pd }]);
  /** A centred piece against the far wall, its long side along the wall when the parity allows. */
  function centred(id, a, b, vAt = 0) {
    const opts = [[Math.max(a, b), Math.min(a, b)], [Math.min(a, b), Math.max(a, b)]];
    opts.sort((x, y) => ((x[0] & 1) === (cw & 1) ? 0 : 1) - ((y[0] & 1) === (cw & 1) ? 0 : 1));
    for (const [pw, pd] of opts) {
      if ((cw - pw) & 1 && cw > 1) continue;          // would not centre: try the other way round
      if (tryUnit(id, [{ u: (cw - pw) >> 1, v: vAt, pw, pd }], cd - 1)) return true;
    }
    // the parity cannot match (a 1-wide piece in an even room): on the door's column, marked
    const [pw, pd] = opts[0][0] === 1 ? opts[0] : opts[1][0] === 1 ? opts[1] : opts[0];
    const u = pw === 1 ? dcol : (cw - pw) >> 1;
    if (tryUnit(id, [{ u, v: vAt, pw, pd }], cd - 1)) { if ((cw - pw) & 1) pieces[pieces.length - 1].axis = true; return true; }
    // a room too small for any centred spot (a bed in a 5 x 4 bedroom): the first spot that keeps the rules, marked
    for (let v = 0; v < cd; v++) for (let u0 = 0; u0 < cw; u0++) for (const [qw, qd] of opts) {
      if (tryUnit(id, [{ u: u0, v, pw: qw, pd: qd }], cd - 1)) { pieces[pieces.length - 1].axis = true; return true; }
    }
    return false;
  }
  const rowsFar = (skipDoorRow) => { const out = []; for (let v = 0; v < cd - (skipDoorRow && cd >= 3 ? 1 : 0); v++) out.push(v); return out; };
  const byRole = (r) => (o.items || []).filter((it) => it.role === r);
  const tables = [];

  // 1. focal pieces (a workbench, a campfire, a shrine): centred against the far wall
  for (const it of byRole('focal')) for (let k = 0; k < it.n; k++) centred(it.id, it.size[0], it.size[1]);
  // 2. tables: mirrored in the side bands (rows 1, 4, 7 ... leave a chair row each side), then one centred
  for (const it of byRole('table')) {
    const [a, b] = [Math.max(...it.size), Math.min(...it.size)];
    const tryPairs = (pw, pd) => {
      if (L < pw) return;
      const u = (L - pw) >> 1;
      const vs = [];
      for (let v = 1; v + pd <= cd - 1; v += pd + 2) vs.push(v);
      for (const v of vs) { if ((budget.get(it.id) || 0) < 2) break; if (pair(it.id, u, v, pw, pd)) tables.push(pieces[pieces.length - 2], pieces[pieces.length - 1]); }
    };
    tryPairs(a, b);
    if ((budget.get(it.id) || 0) >= 2 && !tables.length) tryPairs(b, a);
    if ((budget.get(it.id) || 0) >= 1) {
      for (const v of [1, 0]) {
        const pw = (cw & 1) === (a & 1) ? a : b, pd = pw === a ? b : a;
        if (tryUnit(it.id, [{ u: (cw - pw) >> 1, v, pw, pd }], farRows)) { pieces[pieces.length - 1].onAxis = true; tables.push(pieces[pieces.length - 1]); break; }
      }
    }
  }
  // 3. seats: on both long sides of each table, in mirrored pairs
  for (const it of byRole('seat')) {
    for (const tb of tables) {
      const spots = [];
      if (tb.pw >= tb.pd) for (let u = tb.u; u < tb.u + tb.pw; u++) spots.push([u, tb.v - 1], [u, tb.v + tb.pd]);
      else for (let v = tb.v; v < tb.v + tb.pd; v++) spots.push([tb.u - 1, v], [tb.u + tb.pw, v]);
      for (const [u, v] of spots) {
        if ((budget.get(it.id) || 0) < 1) break;
        if (u < 0 || v < 0 || u >= cw || v >= cd || grid[v * cw + u] >= 0) continue;
        const m = mir(u);
        if (m === u) tryUnit(it.id, [{ u, v, pw: 1, pd: 1 }], farRows);
        else tryUnit(it.id, [{ u, v, pw: 1, pd: 1 }, { u: m, v, pw: 1, pd: 1 }], tb.onAxis ? farRows : 0);
      }
    }
  }
  // 4. beds: head to the side wall in mirrored rows (a second row by the aisle when the band is wide)
  for (const it of byRole('bed')) {
    const [a, b] = [Math.max(...it.size), Math.min(...it.size)];
    if (L >= a) {
      for (const v of rowsFar(true)) pair(it.id, 0, v, a, b);
      if (L >= 2 * a + 1) for (const v of rowsFar(true)) pair(it.id, L - a, v, a, b);
    } else if (L >= b) for (const v of rowsFar(true)) pair(it.id, 0, v, b, a);
    if ((budget.get(it.id) || 0) >= 1) centred(it.id, a, b);
  }
  // 5. wall pieces (shelves, casks): mirrored along the side walls, then along the far wall, then one centred
  for (const it of byRole('wall')) {
    if (L >= 1) {
      for (const v of rowsFar(true)) pair(it.id, 0, v, 1, 1);
      for (let u = 1; u < L; u++) pair(it.id, u, 0, 1, 1);
    }
    if ((budget.get(it.id) || 0) >= 1 && cw & 1) centred(it.id, 1, 1);
  }
  // 6. lights: a pair on the side walls, from the middle row outward
  for (const it of byRole('light')) {
    if (L < 1) continue;
    const mid = (cd - 1) >> 1, vs = [];
    for (let d = 0; d < cd; d++) for (const v of d ? [mid - d, mid + d] : [mid]) if (v >= 0 && v < cd) vs.push(v);
    for (const v of vs) { if ((budget.get(it.id) || 0) < 2) break; pair(it.id, 0, v, 1, 1); }
  }

  // back to the real frame, in placement order
  const out = pieces.map((p) => {
    const [ax, ay] = F.toReal(p.u, p.v), [bx, by] = F.toReal(p.u + p.pw - 1, p.v + p.pd - 1);
    const r = { id: p.id, x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax) + 1, h: Math.abs(by - ay) + 1 };
    if (p.axis) r.axis = true;
    return r;
  });
  return { pieces: out, cw, cd, aisle, farRows, doorTile: F.toReal(dcol, cd - 1) };
}
