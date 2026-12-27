// Art kit API (owner D; doc 14.2 row D, 14.3 C9 "art key lookup", docs/ART-STYLE.md). Turns an art
// key (keys.js) and the thing being drawn (a building, a stack, a colonist, a tile) into pixel-art
// sprites baked at their native size (16 px per tile, pixel.js) and cached through sprites.js. The
// renderer draws them at an integer scale with image smoothing off. Render only: js/game/ never
// imports this.
//
// For C's renderer (js/engine/render/*):
//   installKit(registerArt, registerTileArt, { state })   register an entry for every structure def whose art
//                                        key is in the kit (C9 registerArt(def, entry)) and the tile painters
//                                        'rock', 'rough' and 'floor'; state() -> the bound colony
//   GROUND_ART                           the surface painters terrain.js uses (surface, shadowN, blight, shimmer)
//   entry = { key, size, w, h, draw(g, b, ctx, s?) }  draw places the building itself (b.x, b.y, b.rot,
//                                        b.mat, b.st 'frame' | 'done', b.open, b.work)
//   paintRockTile / paintMinedFloor / paintOreGlint / paintFloorTile / paintPileMark (ground.js, chunk bakes)
//   floorKeyOf(id)                       floor layer id -> art key ('struct.f_planks', ...), from the data order
//   drawItem(g, it, z, scale)            an item stack at its tile (zoom z < 0.5: a 4 px dot)
//   itemColour(it)                       the stack's dot colour (strategic view and minimap)
//   colonistSprite / downedSprite / toolOfJob / carryOf / selectRing (people.js); foeSprite / animalSprite / treeSprite /
//   bushSprite / cropSprite / stageOf (beings.js); markSprite / zoneSprite / ghostSprite / pipSprite /
//   drawDesigMark / drawZoneTile / zoneTint / drawPip / drawRaidBlob / edgeMarker (marks.js); flame / flameSprite (kit.js);
//   scaffoldSprite(w), drawProgress(g, x, y, p), pixelRim(sp, ci)
// General:
//   drawArt(g, key, x, y, o)             any key with its footprint's top-left at world (x, y); o as in kit.js
//   missingParts()                       KIT_PARTS with no drawer (must be empty; the contact sheet checks it)

import { TILE, TER, W, H } from '../../game/core/grid.js';
import { CONTENT } from '../../data/index.js';
import { buildWork } from '../../game/work/construct.js';
import { bridgeRaised } from '../../game/world/fluids.js';
import { trackMask, LINE } from '../../game/work/carts.js';
import * as SP from '../sprites.js';
import { fireCold } from '../render/kit.js';
import { PAL, RAMP, rampOf } from './palette.js';
import { kinRampOf } from './kindled.js';   // the Kindled look
import { bake, Px, NPX, pixelRim, peek } from './pixel.js';
import { TRACK_PARTS } from './vertical.js';
import { MACH_PARTS, MACH_TOP, installMachines2 } from './machines2.js';   // v0.10.1 MART (machines at work)
import { FLOW3_PARTS, FLOW3_TOP, installPipes3 } from './pipes3.js';   // v0.10.2 FART (pipes and steam)
import { drawMixItem, mixKeyOf, mixColour, deliveryOf, installAlchemy2, ALCH2_PARTS } from './alchemy2.js';   // v0.10.3 AART (mixtures)
import { MODERN_PARTS, MODERN_TOP, installModern } from './modern.js';   // v0.11.0 MART (the modern age)
import { GOOD_PARTS, GOOD_OWN } from './goods.js';   // v0.11.0 MART (every item its own picture)
import { BRIDGE2_PARTS } from './bridges2.js';   // v0.8 BRG (bridges over water)
import { WARE_PARTS, WARE_TOP } from './items2.js';
import { WATER_PARTS, WATER_TOP } from './water.js';   // WATER track: the mist fountains
import { ART, KIT_PARTS, artMeta, tintOf, familyOf, STONE_IDS, STONE_LOOK, ORE_LOOK } from './keys.js';
import { PARTS, TOP, WH, WHP, FLAME_AT as FLAME_AT1, flame, flameSprite, bucketOf, weatherOf } from './kit.js';
import { PARTS2, TOP2, KEY_TOP, FLAME_AT2, SMOKE_AT2, SWAY_KEYS, swayFrame, TURN_KEYS, turnFrame } from './kit2.js';
import { PEOPLE_PARTS, colonistSprite, downedSprite, drawColonist, toolOfJob, carryOf, selectRing, restFrame, FRAME, CW, CH, CAX, CAY } from './people.js';
import { treeArt, stumpArt, logArt, tuftArt, speciesOf } from './trees.js';
import { foeSprite, animalSprite, treeSprite, bushSprite, cropSprite, stageOf } from './beings.js';
import { MARK_PARTS, markSprite, zoneSprite, ghostSprite, pipSprite, stripeSprite, previewSprite, pixelPath, drawDesigMark, drawZoneTile, zoneTint, drawPip, drawRaidBlob, edgeMarker, PATH_ROUTE, DESIG_MARKS } from './marks.js';
import { paintGround, paintRockTile, paintMinedFloor, paintOreGlint, paintFloorTile, paintPileMark, paintSurfaceTile, paintCreep, paintShadowN, paintBlight, paintShimmer, rockColour, floorColour, terrainColour } from './ground.js';

export { paintGround, paintRockTile, paintMinedFloor, paintOreGlint, paintFloorTile, paintPileMark, paintSurfaceTile, rockColour, floorColour, terrainColour };
export { treeArt, stumpArt, logArt, tuftArt, speciesOf };
export { colonistSprite, downedSprite, drawColonist, toolOfJob, carryOf, selectRing, restFrame, FRAME, foeSprite, animalSprite, treeSprite, bushSprite, cropSprite, stageOf };
export { markSprite, zoneSprite, ghostSprite, pipSprite, stripeSprite, previewSprite, pixelPath, drawDesigMark, drawZoneTile, zoneTint, drawPip, drawRaidBlob, edgeMarker, PATH_ROUTE, DESIG_MARKS, flame, flameSprite, bucketOf, pixelRim };

const T = TILE;
const FLAME_AT = { ...FLAME_AT1, ...FLAME_AT2 };
const topOf = (base, key) => KEY_TOP[key] ?? TOP[base] ?? TOP2[base] ?? WARE_TOP[base] ?? WATER_TOP[base] ?? MACH_TOP[base] ?? FLOW3_TOP[base] ?? MODERN_TOP[base] ?? 8;
const M = 2; // sprite margin (px) around the footprint (outlines, shadows)
/** Terrain painters for render/terrain.js (installed by useArtKit; not tile-art hooks). */
export const GROUND_ART = Object.freeze({ surface: paintSurfaceTile, creep: paintCreep, shadowN: paintShadowN, blight: paintBlight, shimmer: paintShimmer, colour: terrainColour });

// Ground and creature parts drawn by the other modules, listed here so every KIT_PART has a drawer.
const groundIn = (p, key, o) => { const g = p.g; g.save(); g.translate(p.ox, p.oy); g.scale(1 / NPX, 1 / NPX); paintGround(g, key, 0, 0, o); g.restore(); p.fs = null; };
const GROUND_PARTS = {
  rockface: (p, o) => groundIn(p, o.key && o.key.startsWith('rock.') ? o.key : 'rock.granite', o), roughfloor: (p, o) => groundIn(p, 'floor.mined', o),
  rubblefloor: (p, o) => groundIn(p, 'floor.rubble', o), smoothfloor: (p, o) => groundIn(p, 'floor.smooth', o),
  pilemark: (p, o) => groundIn(p, 'ground.pile', o), oreglint: (p, o) => groundIn(p, o.key && o.key.startsWith('ore.') ? o.key : 'ore.iron', o),
  planks: (p, o) => groundIn(p, 'struct.f_planks', o), flagstone: (p, o) => groundIn(p, 'struct.f_flag', o),
};
const stamp = (p, sp, cx, by) => p.g.drawImage(sp.c, p.ox + Math.round(cx - sp.ax / NPX), p.oy + Math.round(by - sp.ay / NPX));
const PLACE_PARTS = {
  'unit.hound': (p) => stamp(p, foeSprite('hound', 0), 8, 15), 'unit.husk': (p) => stamp(p, foeSprite('husk', 0), 8, 15),
  'unit.delver': (p) => stamp(p, foeSprite('delver', 0), 8, 15), 'unit.shade': (p) => stamp(p, foeSprite('gloomwyrm', 0), 8, 15),
  'unit.knight': (p) => stamp(p, foeSprite('colossus', 0), 8, 15),
  'beast.hen': (p) => stamp(p, animalSprite('hen', 0), 8, 15), 'beast.goat': (p) => stamp(p, animalSprite('goat', 0), 8, 15), 'beast.wolf': (p) => stamp(p, animalSprite('wolf', 0), 8, 15),
  'plant.oak': (p, o) => stamp(p, treeSprite('oak', o.v | 0, 2), 8, 15), 'plant.pine': (p, o) => stamp(p, treeSprite('pine', o.v | 0, 2), 8, 15),
  'plant.hearthroot': (p) => stamp(p, cropSprite('hearthroot', 2), 8, 13), 'plant.berry': (p, o) => stamp(p, bushSprite(o.v | 0, true), 8, 14),
  // Stage 2: one part each for the new animals, foes and crops (the key names the creature)
  beast: (p, o) => stamp(p, animalSprite((o.key || 'animal.wolf').slice(7), 0), 8, 15),
  unit: (p, o) => stamp(p, foeSprite((o.key || 'foe.husk').slice(4), 0), 8, 15),
  crop: (p, o) => stamp(p, cropSprite((o.key || 'plant.grain').slice(6), 3), 8, 13),
};
/** Every part drawer by name: drawer(p, o) in native px (pixel.js Px). */
export const ALL_PARTS = Object.freeze({ ...PARTS, ...PARTS2, ...PEOPLE_PARTS, ...MARK_PARTS, ...GROUND_PARTS, ...PLACE_PARTS, ...TRACK_PARTS, ...WARE_PARTS, ...WATER_PARTS, ...BRIDGE2_PARTS, ...MACH_PARTS, ...FLOW3_PARTS, ...ALCH2_PARTS, ...MODERN_PARTS, ...GOOD_PARTS });   // v0.8 BRG: the bridge decks
export function missingParts() { return KIT_PARTS.filter((p) => typeof ALL_PARTS[p] !== 'function'); }

// ---- Tints -----------------------------------------------------------------------------------------
/** Resolve a meta tint against a material to a palette colour (dot colours, legends). */
export function resolveTint(meta, mat) {
  const t = meta.tint;
  if (t === 'mat') { const fam = familyOf(mat, meta.kind === 'item' ? 'stone' : 'wood'); return tintOf(mat, fam); }
  if (t === 'wood' || t === 'stone') return tintOf(mat && familyOf(mat, t) === t ? mat : null, t);
  if (t && STONE_LOOK[t]) return STONE_LOOK[t].base;
  if (t && ORE_LOOK[t]) return ORE_LOOK[t].c;
  return t || PAL.umber3;
}
function famFor(meta, mat) {
  if (meta.tint === 'wood') return mat && familyOf(mat, 'wood') !== 'wood' ? familyOf(mat, 'wood') : 'wood';
  if (meta.tint === 'stone') return mat && familyOf(mat, 'stone') === 'metal' ? 'metal' : 'stone';
  return familyOf(mat, meta.kind === 'item' ? 'stone' : 'wood');
}
/** The palette ramp a key draws with for material mat. */
function rampFor(meta, mat) {
  const fam = famFor(meta, mat);
  if (meta.base !== 'wallblock') return kinRampOf(meta.tint === 'mat' || (meta.tint === 'wood' && mat) || (meta.tint === 'stone' && mat && familyOf(mat, 'stone') !== 'wood') ? mat : null, fam);
  // a stone piece stays stone when the first thing carried to it was wood (a mason's bench, a quarry)
  if (meta.tint === 'mat' || (meta.tint === 'wood' && mat) || (meta.tint === 'stone' && mat && familyOf(mat, 'stone') !== 'wood')) return rampOf(mat, fam);
  return fam === 'stone' ? RAMP.granite : fam === 'metal' ? RAMP.iron : RAMP.wood;
}

// ---- Structure sprites ------------------------------------------------------------------------------
/** Footprint [w, h] in tiles of a key at rotation rot (odd rotations swap). */
export function footOf(key, rot = 0) { const m = ART[key]; const s = (m && m.size) || [1, 1]; return rot & 1 ? [s[1], s[0]] : [s[0], s[1]]; }
const KEYS = new Map(); // key -> mat -> variant number -> sprite key string (no string building per frame)
function spriteKey(key, mat, vn) {
  let a = KEYS.get(key); if (!a) KEYS.set(key, (a = new Map()));
  const mk = mat || '';
  let b = a.get(mk); if (!b) a.set(mk, (b = new Map()));
  let s = b.get(vn); if (!s) b.set(vn, (s = `kit:${key}:${mk}:${vn}`));
  return s;
}
const PO = { W: 16, H: 16, rot: 0, mask: 0, open: 0, v: 0, n: 0, cold: 0, fill: 0, mat: null, fam: 'wood', r: RAMP.wood, tint: '', key: '' };
/**
 * Cached pixel sprite of a structure, furniture or item key. o: { mat, rot, mask, open, v, n }.
 * Returns the sprites.js record { c, w, h, ax, ay } (world units): draw at (footprint x - ax, y - ay).
 */
export function kitSprite(key, scale, o = {}) {
  const meta = ART[key];
  if (!meta) return null;
  const rot = (o.rot | 0) & 3, mask = (o.mask | 0) & 15, open = o.open ? 1 : 0, v = (o.v | 0) & 7, n = (o.n | 0) & 3, cold = o.cold ? 1 : 0;
  // mask bit 4 (ROCK_S, wallMask): the south neighbour is natural rock, so a wall's cap runs down to it (no gap)
  const fill = (o.mask | 0) & ROCK_S && mask & 4 ? 1 : 0;
  const vn = rot | (mask << 2) | (open << 6) | (v << 7) | (n << 10) | (cold << 12) | (fill << 13);
  const sk = spriteKey(key, o.mat, vn), hit = peek(sk);
  if (hit) return hit;
  const [fw, fh] = meta.kind === 'item' ? [1, 1] : footOf(key, rot);
  const Wd = fw * 16, Hd = fh * 16, top = topOf(meta.base, key);
  const wall = meta.base === 'wallblock';
  const skip = wall ? (x, y) => ((mask & 2) && x >= M + Wd) || ((mask & 8) && x < M) || ((mask & 1) && y < M + top - WHP) || ((mask & 4) && y >= M + top + Hd) : null;
  const sp = bake(sk, Wd + M * 2, Hd + top + M * 2, M, M + top, (p) => {
    const q = new Px(p.g, M, M + top);
    const po = PO;
    po.W = Wd; po.H = Hd; po.rot = rot; po.mask = mask; po.open = open; po.v = v; po.n = n; po.cold = cold; po.mat = o.mat || null; po.fill = fill;
    po.fam = famFor(meta, o.mat); po.r = rampFor(meta, o.mat); po.tint = resolveTint(meta, o.mat); po.key = key;
    ALL_PARTS[meta.base](q, po);
    for (const pp of meta.props) if (pp !== 'flame') { q.fs = null; ALL_PARTS[pp](q, po); }
  }, wall ? { plain: true, skip, after: (p) => { if (!(mask & 4)) { p.dither(M, M + top + Hd + 1, Wd, 1, PAL.ink, 8); } } } : null);
  sp.k = sk;
  return sp;
}

const LINE_SET = new Set(LINE);   // W6.6 mine-cart line pieces (rails joined by mask)
const WALLISH = new Set(['wall', 'mortarwall', 'panel_wall', 'door', 'palisade', 'rwall', 'embrasure', 'window', 'stonedoor', 'padded_door', 'draft_curtain', 'gate', 'fence', 'fencegate']);
// Full-height pieces (wall blocks, doors, the gate): a wall block joins only these and rock. A fence is low, so
// a wall beside one keeps its edge and its face (it used to drop its face over a fence: a strip of bare ground
// between the cap and the rails); fences and doors still join every WALLISH piece.
const FULL = new Set(['wall', 'mortarwall', 'panel_wall', 'door', 'palisade', 'rwall', 'embrasure', 'window', 'stonedoor', 'padded_door', 'draft_curtain', 'gate']);
const BLOCKISH = new Set(['wall', 'mortarwall', 'panel_wall', 'palisade', 'rwall', 'embrasure', 'window']);
const DOORISH = new Set(['door', 'stonedoor', 'padded_door', 'draft_curtain', 'gate', 'fencegate']);
/** wallMask bit 4: the south neighbour is natural rock (a wall block's cap then runs down to the rock's top). */
export const ROCK_S = 16;
/**
 * Neighbour mask of a wall or door: N 1, E 2, S 4, W 8 when that side is a wall, a door or natural rock, plus ROCK_S
 * when the south side is rock. Read on the bound level (a level view's plane layers on a D > 1 map).
 */
export function wallMask(s, b) {
  if (!s || !s.rt || !s.rt.occ) return 0;
  const occ = s.rt.occ, L = s.L, x = b.x, y = b.y, set = BLOCKISH.has(b.def) ? FULL : WALLISH;
  const join = (nx, ny) => {
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) return 0;
    const i = ny * W + nx;
    if (L.terrain[i] === TER.ROCK) return 2;
    const id = occ[i];
    const o = id >= 0 ? s.bld[id] : null;
    return !!o && o.st !== 'bp' && set.has(o.def) ? 1 : 0;
  };
  const sj = join(x, y + 1);
  return (join(x, y - 1) ? 1 : 0) | (join(x + 1, y) ? 2 : 0) | (sj ? 4 : 0) | (join(x - 1, y) ? 8 : 0) | (sj === 2 ? ROCK_S : 0);
}
/** A door stands open while a colonist (or anything that walks) is on its tile. */
function doorOpen(s, b) {
  if (b.open) return true;
  if (!s) return false;
  for (const c of s.col) if (Math.floor(c.x / T) === b.x && Math.floor(c.y / T) === b.y) return true;
  for (const f of s.foes) if (Math.floor(f.x / T) === b.x && Math.floor(f.y / T) === b.y) return true;
  return false;
}
/** Bed blanket colour (by building id) and the stone joint pattern of walls (by tile). */
// W7.3: walls also carry a weathering level 0-3 (kit.js weatherOf, by tile only) in bits 1-2
const WEATHERED = new Set(['wall', 'mortarwall', 'panel_wall', 'palisade', 'rwall', 'embrasure', 'window']);
const variantOf = (b) => (b.def === 'bed' ? b.id & 3 : b.def === 'shelf' ? (b.x + b.y * 2) & 3 : ((b.x * 7 + b.y * 3) & 1) | (WEATHERED.has(b.def) ? weatherOf(b) << 1 : 0));

/** Pixel scaffold over a frame being built (w tiles wide): poles, a cross brace and a plank. */
export function scaffoldSprite(w = 1) {
  const Wd = w * 16;
  return bake(`scaffold:${w}`, Wd + 2, 28, 1, 10, (p) => {
    const r = RAMP.wood;
    for (let x = 1; x <= Wd; x += Math.max(8, Wd / Math.max(1, w * 2))) p.rect(Math.min(Wd - 1, x), 0, 1, 26, r[1]);
    p.rect(1, 0, 1, 26, r[1]); p.rect(Wd, 0, 1, 26, r[1]);
    p.line(1, 24, Wd, 4, r[0]);
    p.rect(1, 12, Wd, 2, r[2]); p.hl(1, 12, Wd, r[3]);
    p.rect(1, 1, Wd, 1, r[2]);
  });
}
/** A pixel progress bar (14 x 3 px) centred at world (x, y). */
export function drawProgress(g, x, y, f) {
  const x0 = Math.round(x / NPX) * NPX - 16, y0 = Math.round(y / NPX) * NPX - 4;
  g.fillStyle = PAL.ink; g.fillRect(x0, y0, 32, 8);
  g.fillStyle = PAL.umber1; g.fillRect(x0 + 2, y0 + 2, 28, 4);
  g.fillStyle = PAL.gold; g.fillRect(x0 + 2, y0 + 2, Math.round(14 * Math.max(0, Math.min(1, f))) * NPX, 4);
}

/** A renderer entry for one structure def (C9). */
export function entryFor(defId, key, getState) {
  const meta = ART[key];
  const d = CONTENT.get('structure', defId);
  const size = (d && d.size) || meta.size;
  const isFloor = meta.kind === 'floor';
  const flameAt = FLAME_AT[key];
  const o = { mat: null, rot: 0, mask: 0, open: false, v: 0, n: 0, cold: false };
  const fo = { W: 0, H: 0 };
  /** b's sprite as it stands now. */
  const pose = (b, ctx, st) => {
    o.mat = b.mat; o.rot = b.rot | 0; o.open = DOORISH.has(b.def) ? doorOpen(st, b) : b.def === 'liftbridge' && !!st && bridgeRaised(st, b); o.v = variantOf(b);
    o.n = SWAY_KEYS.has(key) ? swayFrame(ctx.time, b.x, b.y, !!ctx.reduceMotion) // W7.3 banner sway frame
      : TURN_KEYS.has(key) ? turnFrame(ctx.time, b.x, b.y, !!ctx.reduceMotion || b.st !== 'done') : 0; // C8.6 turning drive parts
    o.mask = WALLISH.has(b.def) ? wallMask(st, b) : LINE_SET.has(b.def) ? trackMask(st, b) : 0;
    // a fire that is out (no fuel, or the ruin of a fallen hold) shows ash and no flame
    o.cold = !!flameAt && b.st === 'done' && fireCold(st, b);
    return kitSprite(key, ctx.scale, o);
  };
  return {
    key, size: Math.max(size[0], size[1]), w: size[0], h: size[1],
    sprite: null,
    /** What hides whoever stands behind b (render/entities.js cut): its sprite; null for a floor. */
    shape: (b, ctx) => (isFloor ? null : pose(b, ctx, ctx.state || (getState && getState()) || null)),
    draw(g, b, ctx, s) {
      const st = s || ctx.state || (getState && getState()) || null;
      const x = b.x * T, y = b.y * T;
      if (isFloor) { // a floor still being laid (done floors live in the floor layer)
        const pr = b.st === 'frame' ? progressOf(b) : 1, laid = Math.max(NPX * 2, Math.round((T * pr) / NPX) * NPX);
        g.save(); g.globalAlpha = 0.3; paintFloorTile(g, key, b.x, b.y, b.mat, true); g.restore();   // the ghost of the finished tile, and what is laid of it, from the bottom up
        g.save(); g.beginPath(); g.rect(x, y + T - laid, T, laid); g.clip(); paintFloorTile(g, key, b.x, b.y, b.mat, true); g.restore();
        if (b.st === 'frame') { g.fillStyle = PAL.ink; g.fillRect(x, y + T - laid - NPX, T, NPX); drawProgress(g, x + T / 2, y + 6, pr); }
        return;
      }
      const sp = pose(b, ctx, st);
      if (!sp) return;
      const dx = x - sp.ax, dy = y - sp.ay;
      if (b.st === 'frame') {
        const pr = progressOf(b), hpx = sp.c.height, shp = Math.max(1, Math.round(hpx * pr));
        g.globalAlpha = 0.4; g.drawImage(sp.c, dx, dy, sp.w, sp.h); g.globalAlpha = 1; // the ghost of the finished piece
        g.drawImage(sp.c, 0, hpx - shp, sp.c.width, shp, dx, dy + (hpx - shp) * NPX, sp.w, shp * NPX);
        const [fw] = footOf(key, o.rot);
        const sc = scaffoldSprite(Math.max(1, fw));
        g.drawImage(sc.c, x - sc.ax, y - sc.ay, sc.w, sc.h);
        drawProgress(g, x + (fw * T) / 2, dy - 6, pr);
        return;
      }
      g.drawImage(sp.c, dx, dy, sp.w, sp.h);
      if (b.hitT > 0) { const f = sp.flash || SP.flashOf(sp, sp.k, 0.5); g.globalAlpha = Math.min(1, b.hitT / 0.14) * 0.7; g.drawImage(f.c, dx, dy, sp.w, sp.h); g.globalAlpha = 1; }
      if (flameAt && !o.cold) { const [fw, fh] = footOf(key, o.rot); fo.W = fw * T; fo.H = fh * T; const [fx, fy, fr] = flameAt(fo); flame(g, x + fx, y + fy, fr, ctx.time || 0, !!ctx.reduceMotion); }
    },
  };
}
const STANDS = new Map(), LAID = new Map(), STILL = Object.freeze({ bld: [], col: [], tick: 0, L: {}, rt: {} });   // LAID: the entry each key was registered with last
/** The first row of canvas c with something in it (its height when there is none). */
function firstRow(c) {
  const a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let k = 3; while (k < a.length && a[k] < 128) k += 4;
  return Math.min(c.height, (k >> 2) / c.width | 0);
}
const OUTLINE = new Map(), OVER = 48;   // how far a piece with a drawer of its own may reach above its kit sprite
/**
 * The picture of a piece with a drawer of its own (the alchemist's glass, a boiler's stack): drawn once, unlit and at rest,
 * by its registered entry e. A sprite record at 1 px a world unit (ax, ay as kitSprite); null without a canvas.
 */
export function outlineOf(b, e) {
  const d = CONTENT.get('structure', b.def), key = d && ART[d.art] ? d.art : `struct.${b.def}`;
  if (!e || !ART[key] || typeof document === 'undefined') return null;
  const id = `${b.def}:${b.rot & 3}`, was = OUTLINE.get(id);
  if (was !== undefined) return was;
  const sp = kitSprite(key, 2, { rot: b.rot | 0 }), c = document.createElement('canvas'), g = (c.width = sp.w, c.height = sp.h + OVER, c.getContext('2d'));
  let out = null;
  g.imageSmoothingEnabled = false; g.translate(sp.ax, sp.ay + OVER);
  try { e.draw(g, { ...b, x: 0, y: 0, z: -1, st: 'done' }, { time: 0, scale: 2, reduceMotion: true, state: STILL }, STILL); out = { c, w: c.width, h: c.height, ax: sp.ax, ay: sp.ay + OVER }; } catch (_) { /* the kit's sprite stands in */ }
  OUTLINE.set(id, out);
  return out;
}
/** How far building b's picture stands up over the top of its footprint, in world units (the selection frame goes round it). */
export function standsOver(b) {
  const d = CONTENT.get('structure', b.def), key = d && ART[d.art] ? d.art : `struct.${b.def}`;
  if (!ART[key] || ART[key].kind !== 'struct') return 0;
  const id = `${key}:${b.rot & 1}`, was = STANDS.get(id);
  if (was !== undefined) return was;
  const sp = kitSprite(key, 2, { rot: b.rot | 0 }), e = LAID.get(b.def) || LAID.get(d.art);
  let up = Math.max(0, sp.ay - firstRow(sp.c) * NPX);
  const own = e && e.own ? outlineOf(b, e) : null;   // its own drawer may reach higher than the kit's piece
  if (own) up = Math.max(up, own.ay - firstRow(own.c));
  STANDS.set(id, up);
  return up;
}
// ---- smoke anchors (W5.6, EMBERCROWN-WORLD.md 6.5 "Chimney smoke"): where a lit flue lets its smoke out, beside
// FLAME_AT. A row [fx, fy, dx, dy] puts the flue at (fx * W + dx, fy * H + dy) world units from the footprint's
// top-left (W, H: the footprint after rotation); the sprite top sits above the footprint, so a flue above the roof
// line has a negative y. Plain numbers, so a lookup allocates nothing. Render only.
export const SMOKE_AT = Object.freeze({
  'struct.hearth': Object.freeze([0.5, 0.5, 0, -12]),
  'struct.campfire': Object.freeze([0, 0, 16, 10]),
  'struct.bloomery': Object.freeze([0, 0, 32, -34]),
  'struct.forge': Object.freeze([0, 0, 14, -4]),
  'struct.kiln': Object.freeze([0.5, 0, 0, -14]),
  'struct.smelter': Object.freeze([0.5, 0, 0, -14]),
  'struct.smokehouse': Object.freeze([0.5, 0, 0, -12]),
  'struct.glassworks': Object.freeze([1, 0, -14, -12]),
  'struct.stove': Object.freeze([1, 0, -12, -6]),
  'struct.chimney': Object.freeze([0.5, 0, 0, -22]),
  ...SMOKE_AT2,
});
const SMOKE_KEY = new Map(); // def id -> the art key with a SMOKE_AT row, or null
/** The art key of a structure def that has a smoke anchor, else null (memoised; no allocation on a repeat call). */
export function smokeKeyOf(defId) {
  let k = SMOKE_KEY.get(defId);
  if (k !== undefined) return k;
  const d = CONTENT.get('structure', defId);
  k = null;
  if (d) { const a = d.art && SMOKE_AT[d.art] ? d.art : `struct.${d.id}`; if (SMOKE_AT[a]) k = a; }
  SMOKE_KEY.set(defId, k);
  return k;
}
/** The world position of building b's flue into out[0], out[1] (a Float32Array(2) or an array). False when b has none. */
export function smokeAt(b, out) {
  const key = b && smokeKeyOf(b.def);
  if (!key) return false;
  const m = ART[key], sz = (m && m.size) || null, r = (b.rot | 0) & 1, a = SMOKE_AT[key];
  const w = (sz ? (r ? sz[1] : sz[0]) : 1) * T, h = (sz ? (r ? sz[0] : sz[1]) : 1) * T;
  out[0] = b.x * T + a[0] * w + a[2]; out[1] = b.y * T + a[1] * h + a[3];
  return true;
}
/** True when b's flame is lit (done, fuelled, the hold standing): its flue smokes. */
export const flueLit = (s, b) => !!b && b.st === 'done' && !fireCold(s, b);

function progressOf(b) {
  let need = 1;
  try { need = Math.max(1, buildWork(b)); } catch (_) { need = 1; }
  return Math.max(0.06, Math.min(1, (b.work || 0) / need));
}

/**
 * Register the kit with the renderer (C9). registerArt(key, entry) for every structure art key the kit
 * draws (placeholders included, so later defs never fall back to a blank box); registerTileArt(kind,
 * fn) for the baked tile painters 'rock', 'rough' and 'floor' (render/terrain.js hooks). opts.state:
 * () => the bound colony (wall and door joins, doors open under a colonist) when ctx has no `state`.
 * Returns the art keys registered.
 */
export function installKit(registerArt, registerTileArt = null, opts = {}) {
  const done = [];
  const put0 = registerArt; registerArt = (k, e) => { LAID.set(k, e); put0(k, e); };   // v0.11.0 MART: the last entry of each key, for installModern to wrap
  for (const d of CONTENT.all('structure')) {
    const meta = d.art && artMeta(d.art);
    if (!meta || (meta.kind !== 'struct' && meta.kind !== 'floor')) {
      // a def whose art is not a kit key yet (an icon standing in) draws the kit key named after it,
      // registered under the def id (C9 artFor falls back to the id): 'bloomery' -> struct.bloomery
      const k = `struct.${d.id}`, m = artMeta(k);
      if (m && m.kind === 'struct' && !done.includes(d.id)) { registerArt(d.id, entryFor(d.id, k, opts.state)); done.push(d.id); }
      continue;
    }
    if (done.includes(d.art)) continue;
    registerArt(d.art, entryFor(d.id, d.art, opts.state));
    done.push(d.art);
  }
  // ---- v0.10.1 MART: the machines draw their state and turn with the drive (over the entries above) ----
  installMachines2(registerArt, entryFor, opts.state, artMeta, kitSprite);
  // ---- v0.10.2 FART: valves, tanks, grilles, radiators and engines, pipes through walls, the boiler's gauge ----
  installPipes3(registerArt, entryFor, opts.state, artMeta, kitSprite);
  // ---- v0.10.3 AART: the alchemist's bench shows what is in its retort ----
  installAlchemy2(registerArt, entryFor, opts.state, artMeta);
  // ---- v0.11.0 MART: the nine machines of the modern age, motors on the older ones, wire over walls ----
  installModern(registerArt, entryFor, opts.state, artMeta, (k) => LAID.get(k));
  if (registerTileArt) {
    registerTileArt('rock', (g, x, y, t) => { paintRockTile(g, x, y, t.mask, t.mat, t.known, t.detail); if (t.known && t.ore) paintOreGlint(g, x, y, t.ore, t.detail, t.mask); return true; });
    registerTileArt('rough', (g, x, y, t) => { paintMinedFloor(g, x, y, t.mat, t.detail, !!t.rubble); return true; });
    registerTileArt('floor', (g, x, y, t) => {
      const d = t.id ? CONTENT.get('structure', t.id) : null;
      const k = d ? floorArt(d) : null;
      if (!k) return false;
      paintFloorTile(g, k, x, y, (!(d.cost && d.cost.wood) && t.mat) || null, t.detail); return true;   // boards are wood whatever rock lies under them
    });
  }
  return done;
}

// ---- Floors from the floor layer --------------------------------------------------------------------
/** The floor kit key of a floor def: its data art when that is a floor key, else struct.<id> (Stage 2), else null. */
export function floorArt(d) {
  if (d.art && artMeta(d.art) && artMeta(d.art).kind === 'floor') return d.art;
  const k = `struct.${d.id}`;
  return artMeta(k) && artMeta(k).kind === 'floor' ? k : null;
}
let FLOOR_KEYS = null;
/** Floor layer id (1-based, the data order of 'floor' structures, core/apply.js floorIdOf) -> art key. */
export function floorKeyOf(id) {
  if (!FLOOR_KEYS) FLOOR_KEYS = CONTENT.all('structure').filter((d) => d.flags && d.flags.includes('floor')).map((d) => floorArt(d));
  return id > 0 ? FLOOR_KEYS[id - 1] || null : null;
}

// ---- Items ------------------------------------------------------------------------------------------
const ITEM_DOT = { wood: RAMP.wood[2], stone: PAL.stone1, ore: PAL.ember1, coal: PAL.night, block: PAL.mist, ingot: PAL.slate3, berries: PAL.danger, hearthroot: PAL.orange, meal: PAL.gold, pick: PAL.slate3, spear: PAL.slate3 };
/** Dot colour of a stack (strategic view, minimap). */
export function itemColour(it) {
  if (deliveryOf(it.k)) { const mx = mixKeyOf(it); if (mx) return mixColour(mx); }   // v0.10.3 AART: a mixture's own colour
  if (it.k === 'stone' || it.k === 'block' || it.k === 'ore') return tintOf(it.m, 'stone');
  return ITEM_DOT[it.k] || PAL.gold;
}
const IO = { mat: null, n: 0 };
const ITEM_KEY = new Map();
/** The kit key an item kind draws with: its own picture (goods.js), its data art when that is an item kit key, else item.<kind>, else the stone pile. */
export function itemKeyOf(k, d = CONTENT.get('item', k)) {
  let key = ITEM_KEY.get(k);
  if (key) return key;
  const a = d && d.art, m = a && ART[a];
  key = GOOD_OWN.has(k) && ART[`item.${k}`] ? `item.${k}` : m && (m.kind === 'item' || (m.kind === 'plant' && !ART[`item.${k}`])) ? a : ART[`item.${k}`] ? `item.${k}` : 'item.stone';
  ITEM_KEY.set(k, key);
  return key;
}
/** An item stack at its tile (g in world units). z < 0.5: a 4 px colour dot. */
export function drawItem(g, it, z = 1, scale = 2) {
  const x = it.x * T, y = it.y * T;
  if (z < 0.5) { const s2 = 2 / z; g.fillStyle = itemColour(it); g.fillRect(x + T / 2 - s2, y + T / 2 - s2, s2 * 2, s2 * 2); return; }
  const d = CONTENT.get('item', it.k);
  const key = itemKeyOf(it.k, d);
  IO.mat = it.m; IO.n = bucketOf(it.n | 0, d ? d.stack : 75);
  const sp = drawMixItem(g, it) ? null : kitSprite(key, scale, IO);   // v0.10.3 AART: a potion, flask, coated bundle or vessel shows its mixture
  if (sp) g.drawImage(sp.c, x - sp.ax, y - sp.ay, sp.w, sp.h);
  if (it.f) { // forbidden: a small red slashed ring
    const f = bake('forbid-badge', 7, 7, 0, 0, (p) => { p.ring(3, 3, 3, PAL.danger); p.line(1, 5, 5, 1, PAL.danger); }, { outline: false });
    g.drawImage(f.c, x + T - 14, y, f.w, f.h);
  }
}

// ---- Any key ---------------------------------------------------------------------------------------
/**
 * Draw any key with its footprint's top-left at world (x, y). o: { mat, rot, mask, open, v, n, t,
 * look, tool, prof, frame, mood, role, z, scale }. Ground keys use (o.tx, o.ty) for their hash.
 * Returns false for an unknown key (or an icon: those are SVG, see js/ui/icons.js).
 */
export function drawArt(g, key, x, y, o = {}) {
  const meta = artMeta(key);
  if (!meta || meta.kind === 'icon') return false;
  const scale = o.scale || 2;
  switch (meta.kind) {
    case 'ground': case 'floor': {
      const tx = o.tx | 0, ty = o.ty | 0;
      g.save(); g.translate(x - tx * T, y - ty * T);
      paintGround(g, key, tx, ty, { ...o, mat: o.mat ?? (meta.tint === 'mat' ? 'granite' : undefined) });
      g.restore();
      return true;
    }
    case 'struct': case 'item': {
      const sp = kitSprite(key, scale, o);
      g.drawImage(sp.c, x - sp.ax, y - sp.ay, sp.w, sp.h);
      const fa = FLAME_AT[key];
      if (fa) { const [fw, fh] = footOf(key, o.rot | 0); const [fx, fy, fr] = fa({ W: fw * T, H: fh * T }); flame(g, x + fx, y + fy, fr, o.t || 0); }
      return true;
    }
    case 'mark': {
      if (meta.base === 'ghost') { const sp = ghostSprite(1, 1); g.drawImage(sp.c, x, y, sp.w, sp.h); return true; }
      const sp = markSprite(key.slice(5)); g.drawImage(sp.c, x, y, sp.w, sp.h);
      return true;
    }
    case 'tree': {
      const sp = key === 'tree.stump' ? stumpArt('oak', o.season ?? 1) : key === 'tree.log' ? logArt('oak', o.v | 0, o.season ?? 1)
        : key === 'tree.tuft' ? tuftArt(o.biome || 'greenvale', o.v | 0, o.season ?? 1) : treeArt(key.slice(5), o.v | 0, o.stage ?? 2, o.season ?? 1, o.sway | 0);
      g.drawImage(sp.c, x + T / 2 - sp.ax, y + T - 4 - sp.ay, sp.w, sp.h);
      return true;
    }
    case 'zone': { const sp = zoneSprite(key.slice(8), 15, o.v | 0); g.drawImage(sp.c, x, y, sp.w, sp.h); return true; }
    case 'pip': {
      if (meta.base === 'raidblob') { drawRaidBlob(g, [x + 8, y + 10, x + 22, y + 12, x + 14, y + 22], o.z || 1.6, 3); return true; }
      drawPip(g, x + T / 2, y + T / 2, o.z || 1, { kind: key === 'pip.foe' ? 'foe' : 'colonist', role: o.role || 'miner', mood: o.mood ?? 72, drafted: key === 'pip.drafted' });
      return true;
    }
    case 'colonist': {
      const anc = key.slice(9);
      const sp = colonistSprite({ anc, look: o.look || { skin: 1, hair: 0, hairC: 1, beard: 2, cloth: 0 }, role: o.role }, o.frame | 0, !!o.flip, scale, o.tool || '', o.prof || '');
      g.drawImage(sp.c, x + T / 2 - sp.ax, y + T - 4 - sp.ay, sp.w, sp.h);
      return true;
    }
    case 'plant': case 'animal': case 'foe': {
      const sp = creatureOf(key, o);
      g.drawImage(sp.c, x + T / 2 - sp.ax, y + T - 4 - sp.ay, sp.w, sp.h);
      return true;
    }
    default: { // look, hair, beard, cloth, tool: their part draws in a 16 x 16 px cell
      const sp = bake(`part:${key}:${o.v | 0}`, 20, 22, 2, 4, (p) => { const q = new Px(p.g, 2, 4); ALL_PARTS[meta.base](q, { W: 16, H: 16, v: o.v | 0, tint: meta.tint, look: o.look, key }); });
      g.drawImage(sp.c, x - sp.ax, y - sp.ay, sp.w, sp.h);
      return true;
    }
  }
}
/** The sprite of a plant, animal or foe key. */
export function creatureOf(key, o = {}) {
  switch (key) {
    case 'plant.oak': return treeSprite('oak', o.v | 0, o.stage ?? 2);
    case 'plant.pine': return treeSprite('pine', o.v | 0, o.stage ?? 2);
    case 'plant.berry': return bushSprite(o.v | 0, o.ripe !== false);
    case 'plant.hearthroot': return cropSprite('hearthroot', o.stage ?? 2);
    case 'animal.hen': return animalSprite('hen', o.frame | 0, !!o.flip);
    case 'animal.goat': return animalSprite('goat', o.frame | 0, !!o.flip);
    case 'animal.wolf': return animalSprite('wolf', o.frame | 0, !!o.flip);
    case 'foe.hound': return foeSprite('hound', o.frame | 0, !!o.flip);
    case 'foe.delver': return foeSprite('delver', o.frame | 0, !!o.flip);
    case 'boss.gloomwyrm': return foeSprite('gloomwyrm', o.frame | 0, !!o.flip);
    case 'boss.colossus': return foeSprite('colossus', o.frame | 0, !!o.flip);
    default:
      if (key.startsWith('animal.')) return animalSprite(key.slice(7), o.frame | 0, !!o.flip);
      if (key.startsWith('plant.')) return cropSprite(key.slice(6), o.stage ?? 3);
      if (key.startsWith('foe.')) return foeSprite(key.slice(4), o.frame | 0, !!o.flip);
      return foeSprite('husk', o.frame | 0, !!o.flip);
  }
}
export { CW, CH, CAX, CAY, WH, STONE_IDS };
