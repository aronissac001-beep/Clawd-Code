// v0.8 LIT: placing wall-mounted lights (docs/FEATURES-v08.md, step LIT; flag LIGHTS2). Owner LIT.
// A wall light hangs on a wall voxel (natural rock or a finished wall) on one face, the open side it lights. The finger may
// tap the wall itself or the floor in front of a wall. Where one side fits the light hangs there; where more than one does,
// all of them are shown and the player picks (v0.12.0). The sim side (no footprint, the giver, the wall
// check) is js/game/colony/verbs/lightnet.js; the light itself is world/light.js.
//   checkMount(s, defId, x, y, z, face)  the refusal of a wall light at wall (x, y, z) on `face`, or null
//   resolveTap(s, defId, x, y, z, side)  { ok, why, x, y, face, wall, open } for a tap (side: null = auto, or 0-3)
//   mountSpots(s, defId, x, y, z)        every side that fits for a tap, the one seen first ahead
//   wallMountCmd(s, c)                   the `wallMount` applier (registered by installWallMountCmd)
//   wallMountTool(t, s, ctx, h)          the Build tool for a wall light (js/ui/toolbar.js hands it its helpers)
// Pure placement rules are Node-testable; the tool only reads state and sends commands.

import { W, H, D, DX8, DY8, idx } from '../core/grid.js';
import { registerApplier, COMMANDS } from '../core/commands.js';
import { structDef } from '../core/content.js';
import { addBuilding, atLevelOf } from '../core/apply.js';
import { isOpaque } from '../world/pass.js';
import { lights2On, setLights2 } from '../world/fuel.js';
import { isMountDef, isWallVoxel, mountFace, wallMountTouched } from '../colony/verbs/lightnet.js';

// ?lights2=1 opens LIGHTS2 for this page (tests and the debug build), never in a save
try {
  const q = typeof globalThis !== 'undefined' && globalThis.location && globalThis.location.search;
  if (q && new URLSearchParams(q).get('lights2') === '1') setLights2(true);
} catch (_) { /* no location */ }

/** Faces in grid.js DX8 order: 0 north, 1 east, 2 south, 3 west. */
export const FACE_NAMES = Object.freeze(['north', 'east', 'south', 'west']);
/** The order an auto face is picked on a tapped wall: the face seen first (south), then east, west, north. */
const WALL_ORDER = Object.freeze([2, 1, 3, 0]);
/** The order a wall is looked for beside a tapped floor: the wall to its north first (its south face faces the view). */
const FLOOR_ORDER = Object.freeze([0, 3, 1, 2]);

/** Is defId a wall-light row? */
export const isMountId = (defId) => isMountDef(structDef(defId));
/** Is the voxel next to wall (x, y, z) on `face` open (in the map, not opaque)? */
function faceOpen(s, x, y, z, face) {
  const nx = x + DX8[face], ny = y + DY8[face];
  if (nx < 0 || ny < 0 || nx >= W || ny >= H) return false;
  return !isOpaque(s, idx(nx, ny, z));
}

/** Why wall light `defId` cannot hang on wall (x, y, z) facing `face`, or null when it can. */
export function checkMount(s, defId, x, y, z = 0, face = 2) {
  const d = structDef(defId);
  if (!isMountDef(d)) return 'not a wall light';
  if (!lights2On()) return 'wall lights are not available yet';
  if (x < 0 || y < 0 || x >= W || y >= H || z < 0 || z >= D) return 'off the map';
  if (!(face >= 0 && face <= 3)) return 'pick a side';
  const i = idx(x, y, z);
  if (!isWallVoxel(s, i)) return 'needs a wall: rock or a finished wall';
  const f = s.L.fog;
  if (f && f.length && !(f[i >> 3] & (1 << (i & 7))) && !faceKnown(s, x, y, z, face)) return 'unexplored ground';
  if (!faceOpen(s, x, y, z, face)) return 'that side is not open';
  for (const b of s.bld) if (b && b.x === x && b.y === y && (b.z | 0) === z && (b.rot | 0) === face && isMountDef(structDef(b.def))) return 'a light already hangs there';
  return null;
}
function faceKnown(s, x, y, z, face) {
  const j = idx(x + DX8[face], y + DY8[face], z), f = s.L.fog;
  return !!(f[j >> 3] & (1 << (j & 7)));
}

/**
 * The wall light a tap at (x, y, z) asks for: { ok, why, x, y, face, wall, open } (x, y: the wall voxel; open: the lit
 * voxel). side: the side chip (null = auto).
 */
export function resolveTap(s, defId, x, y, z = 0, side = null) {
  const out = (wx, wy, face) => {
    const why = checkMount(s, defId, wx, wy, z, face);
    return { ok: !why, why, x: wx, y: wy, face, wall: idx(wx, wy, z), open: idx(wx + DX8[face], wy + DY8[face], z) };
  };
  if (x < 0 || y < 0 || x >= W || y >= H) return { ok: false, why: 'off the map', x, y, face: 0, wall: -1, open: -1 };
  const i = idx(x, y, z);
  if (isWallVoxel(s, i)) {
    if (side !== null && side !== undefined) return out(x, y, side);
    for (const f of WALL_ORDER) if (faceOpen(s, x, y, z, f)) return out(x, y, f);
    return out(x, y, 2);
  }
  // a floor: the wall beside it on the chosen side (or the first wall found), lighting this floor
  const order = side !== null && side !== undefined ? [(side + 2) & 3] : FLOOR_ORDER;
  for (const dir of order) {
    const wx = x + DX8[dir], wy = y + DY8[dir];
    if (wx < 0 || wy < 0 || wx >= W || wy >= H || !isWallVoxel(s, idx(wx, wy, z))) continue;
    return out(wx, wy, (dir + 2) & 3);
  }
  return { ok: false, why: 'tap a wall, or the floor beside one', x, y, face: 0, wall: -1, open: -1 };
}

/**
 * Every wall light a tap at (x, y, z) could mean (v0.12.0), the one resolveTap would pick first: a tapped wall's sides, or the
 * walls round a tapped floor. The rows are resolveTap's: { x, y, face, wall, open }.
 */
export function mountSpots(s, defId, x, y, z = 0) {
  if (x < 0 || y < 0 || x >= W || y >= H) return [];
  const wall = isWallVoxel(s, idx(x, y, z)), out = [];
  for (const dir of wall ? WALL_ORDER : FLOOR_ORDER) {
    const wx = wall ? x : x + DX8[dir], wy = wall ? y : y + DY8[dir], face = wall ? dir : (dir + 2) & 3;
    if (checkMount(s, defId, wx, wy, z, face) === null) out.push({ x: wx, y: wy, face, wall: idx(wx, wy, z), open: idx(wx + DX8[face], wy + DY8[face], z) });
  }
  return out;
}

/** The `wallMount` applier: { def, x, y, z?, face } -> { ok, id } | { ok: false, reason }. */
export function wallMountCmd(s, c) {
  const z = c.z | 0;
  const why = checkMount(s, c.def, c.x, c.y, z, c.face);
  if (why) return { ok: false, reason: why };
  const b = atLevelOf(z, () => addBuilding(s, c.def, c.x, c.y, c.face));
  wallMountTouched();
  return { ok: true, id: b.id };
}
/** Register the applier (installLights2 calls it). */
export function installWallMountCmd() { if ('wallMount' in COMMANDS) registerApplier('wallMount', wallMountCmd); }

// ---- The Build tool --------------------------------------------------------------------------------------------
/**
 * Turn toolbar tool `t` (kind 'place', def a wall light) into the wall-light tool. A tap where one side fits hangs the
 * light at once. Where more than one does (v0.12.0) nothing is hung yet: every side that fits is drawn with the light on
 * it, with a button for each in the bar's row; a tap on one of them, or its button, hangs it there. h: the toolbar's helpers
 * { S: its strings (sides, side, wall, hint, pick, onFace, done), sendOk, deep, zv, tileBox, lamp(g, spot), OK_FILL, BAD_FILL,
 * OK_LINE, BAD_LINE, costText }.
 */
export function wallMountTool(t, s, ctx, h) {
  const d = structDef(t.def);
  t.name = d.name;
  t.shape = 'single';
  const z = () => (h.deep ? h.zv() : 0);
  const at = (tile) => ({ tile, z: z(), spots: mountSpots(s, t.def, tile.x, tile.y, z()), first: resolveTap(s, t.def, tile.x, tile.y, z(), null) });
  /** What tells one side from another: the floor it lights when the wall was tapped, the wall when the floor was. */
  const byWall = (q) => q.spots.every((p) => p.wall === q.spots[0].wall);
  const ask = (q) => { t.pending = q; ctx.refreshBar(); ctx.hint(); ctx.redraw(); };
  const hang = (p) => {
    t.pending = null;
    const cmd = { t: 'wallMount', def: t.def, x: p.x, y: p.y, face: p.face };
    if (h.deep) cmd.z = (p.wall / (W * H)) | 0;
    const r = h.sendOk(cmd, (o) => (o.id !== undefined ? [{ t: 'deconstruct', ids: [o.id] }] : []));
    ctx.refreshBar(); ctx.hint(); ctx.redraw();
    return r;
  };
  const take = (tile) => {
    const q = t.pending && t.pending.z === z() ? t.pending : null;
    if (q) {
      const i = idx(tile.x, tile.y, z()), hit = q.spots.filter((p) => p.wall === i || p.open === i);
      if (hit.length === 1) return hang(hit[0]);
      if (hit.length) return null;   // the tapped tile itself: the question stands
    }
    const g0 = at(tile);
    if (g0.spots.length > 1) { ask(g0); return null; }
    if (g0.spots.length) return hang(g0.spots[0]);
    ask(null);
    ctx.toast(`${d.name}: ${g0.first.why}.`, 'bad');
    return null;
  };
  // the buttons: an arrow from the tapped tile to the side, and its name
  t.row = () => {
    const q = t.pending;
    if (!q) return [];
    const one = byWall(q);
    return q.spots.map((p) => { const dir = one ? p.face : (p.face + 2) & 3; return { id: 'side-' + dir, ask: true, icon: 'wind.' + dir * 2, label: (one ? h.S.side : h.S.wall)(h.S.sides[dir]), act: () => hang(p) }; });
  };
  t.tap = (tile) => { t.ghost = null; take(tile); };
  t.strokeStart = (a) => { t.stroke = { single: true }; t.ghost = at(a); };
  t.strokeMove = (b) => { t.ghost = at(b); };
  t.strokeEnd = (cancelled) => {
    t.stroke = null;
    const g0 = t.ghost; t.ghost = null;
    if (!cancelled && g0) take(g0.tile);
  };
  t.done = () => { t.pending = null; };
  t.doneLabel = () => h.S.done;
  t.label = () => { const q = t.ghost; return !q ? '' : q.spots.length > 1 ? h.S.pick : q.spots.length ? h.S.onFace(d.name, h.S.sides[q.spots[0].face]) : q.first.why; };
  t.draw = (g, view) => {
    const q = t.ghost || t.pending;
    if (!q || q.z !== z()) return;
    if (!q.spots.length) { if (q.first.wall >= 0) h.tileBox(g, view, q.first.wall, h.BAD_FILL, h.BAD_LINE); return; }
    const one = byWall(q);
    h.tileBox(g, view, one ? q.spots[0].wall : q.spots[0].open, null, h.OK_LINE);
    for (const p of q.spots) h.tileBox(g, view, one ? p.open : p.wall, 'rgba(255,214,120,0.28)', 'rgba(255,214,120,0.95)');
    for (const p of q.spots) h.lamp(g, p);
  };
  t.hintText = () => (t.pending ? h.S.pick : `${h.S.hint(d.name)} ${h.costText(d)}`);
  return t;
}

export { mountFace };
