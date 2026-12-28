// Entity layer (owner C; doc 12.4 "drawn per frame, culled to the view"): plants, buildings and
// furniture, item stacks, colonists, animals and foes, y-sorted. Adapted from the roguelite
// render.js (drawSorted, drawNode, drawBuilding, drawUnit, flame, progressBar) onto the colony
// state (s.L.plant, s.bld, s.items, s.col, s.anim, s.foes; schema.js C2).
//
// Art comes through the art lookup (index.js artFor, C9): D's kit registry when it has the key,
// else kit.js stand-ins (walls autotiled by neighbouring walls, doors and rock; furniture; benches),
// else the roguelite sprites for the Hearth and the old debug-scene ids. Footprints come from the
// structure data (size, rotated). Plants come from js/data/plants.js by layer code (kind tree or
// crop). Positions are interpolated render-side between ticks (the sim has no px/py fields).
// Level of detail: zoom < strategicZoom draws colonists as constant-size pips (after the darkness)
// with the role glyph, a mood ring and job and draft badges, a 44 pt hit area (pipAt), and item
// stacks as 4 px dots.
// W5.5 life (EMBERCROWN-WORLD.md 6.5): plants sway in the wind on the near band (2 baked frames, the canopy top
// 1 art px downwind; frame ((time * gust * rate + phase) | 0) & 1, no state), still animals take an idle pose
// (graze), and critters.js adds the critters (shadows under the entities, bodies over them, the emissive kinds
// after the darkness) and the debris. All off at the strategic zoom; sway and idle off under Reduce motion and
// Battery saver (6.7).

import { TILE, W, H, PLANE, TER, ROOF, getBit } from '../../game/core/grid.js';
import { structDef } from '../../game/core/content.js';
import { FIX, fromPlain } from '../../game/core/schema.js';
import { visitorsOf } from '../../game/colony/visitors.js';
import { plantDef } from '../../game/world/defs.js';
import { seasonOf } from '../../game/core/time.js';
import { PLANT_CODE } from '../../data/plants.js';
import { buildWork } from '../../game/work/construct.js';
import { foeStats } from '../../game/threat/stats.js';
import { beastByKey } from '../../game/threat/beasts/gen.js';
import { drawBeast } from '../art/beasts.js';
import * as SP from '../sprites.js';
import { PAL } from '../art/palette.js';
import { kitSprite, drawScaffold, drawItem, itemDot, fireCold } from './kit.js';
import { CritterLayer } from './critters.js';
import { darkOf } from './light.js';
import { Groves } from './groves.js';
import { swayFrame, idleFrame, wadeFrame } from '../art/critters.js';
import { caravanAt } from '../../game/work/tradedepot.js';   // v0.8 W3-SHIP: walking caravans (TRADE2)
import { child2On } from '../../game/people/childhood.js';   // v0.9 KID (children's lives)
import { guestSprite, guestPose } from '../art/guests.js';   // v0.9 VIS (visitors with stories)
import { drawFurnTrim } from '../art/furniture2.js';   // v0.9 WSH (deeper workshops)
import { marksOf, limpDip, drawMarks } from '../art/combat2.js';   // v0.9 CMB (better combat)
import { drawChanged, drawAlchMarks } from './alchfx.js';   // v0.10.3 AART (mixtures in the world)
import { sleeperSprite, restFrame, FRAME, wearOf, weaponOn, weaponTool, youthOf } from '../art/people.js';   // v0.11 ARC (sleepers in beds); what someone wears and holds
import { wagonSprite } from '../art/animals.js';
import { weaponOf } from '../../game/threat/fight.js';
import { mixRec } from '../../game/threat/mixstate.js';

const T = TILE;
/** Where the 2nd, 3rd and 4th pile on one tile lie, from the first (px): a heap, not one pile drawn four times. */
const HEAP_AT = Object.freeze([[0, 0], [-5, -4], [5, -3], [0, -8]]);
const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
/** Snap a world coordinate to whole art pixels (2 world units). */
const snap = (v) => Math.round(v / 2) * 2;
/** Pixel walk and carry cycles by step 0-3 (constant tables: no per-frame arrays). */
const WALK_CYCLE = [1, 0, 2, 0], CARRY_CYCLE = [6, 5, 7, 5];

/** Flame sizes of structures that burn (the Hearth's flame is part of its old art). */
const FLAME = { hearth: 15, brazier: 9, sconce: 4.5, torch: 4, fireplace: 8, campfire: 8 };
/** Plant layer codes (js/data/plants.js order: index + 1). Debug scenes use these. */
export const PLANT = Object.freeze({ TREE: PLANT_CODE.oak || 1, PINE: PLANT_CODE.pine || 2, CROP: PLANT_CODE.hearthroot || 3 });
const JOB_COL = { idle: null, mine: '#e8a050', build: '#6ab0e8', construct: '#6ab0e8', deliver: '#6ab0e8', chop: '#7ac85a', haul: '#d8c08a', craft: '#c88ae8', deconstruct: '#e87a6a' };
/** Raid blobs: members within BLOB_R world units (5 tiles) of a cluster's first member merge; at least BLOB_MIN of them. */
const BLOB_R = 160, BLOB_MIN = 2;
const ROLE_GLYPH = { miner: 1, builder: 2, crafter: 3, hauler: 4, generalist: 0 };

/** The weapon kind a colonist fights with (fight.js weaponOf: gear.slots.weapon, an item kind or a stack). */
/** The state itself: on a map with levels s is a view of one level (levelview.js), and a hold's beasts are found by the state. */
const realState = (s) => (s.__lvl === undefined ? s : Object.getPrototypeOf(s));
/** What someone wears now (people.js wearOf): armed for a fight when drafted; children and teens smaller (CHILD2 only). */
const wearing = (e, armed) => wearOf(e, armed, child2On() ? youthOf(e) : 0);
/** Out of doors in the cold season: the hooded cloak. */
const inTheCold = (s, x, y) => seasonOf(s.tick) === 3 && x >= 0 && y >= 0 && x < W && y < H && s.L.roof[y * W + x] === ROOF.OPEN;
/** Has e thrown a flask this moment (js/game/threat/alchfight.js: a flight that began at their feet)? */
function threw(s, e) { const r = mixRec(s); if (r && r.fl) for (const q of r.fl) if (q.how === 'throw' && s.tick - q.t0 < 9 && Math.abs(q.x0 - e.x) < 8 && Math.abs(q.y0 - e.y) < 8) return true; return false; }
/** A live foe within d world units of e (render-side pose choice only). */
function foeNear(s, e, d) { const d2 = d * d; for (const f of s.foes) { const dx = f.x - e.x, dy = f.y - e.y; if (dx * dx + dy * dy <= d2) return true; } return false; }
/** The foe's target colonist within d world units. */
function colNear(s, f, d) { const d2 = d * d; for (const c of s.col) if (c.id === f.target) { const dx = c.x - f.x, dy = c.y - f.y; return dx * dx + dy * dy <= d2; } return false; }

const FLOORISH = new Map();
const isFloorDef = (id) => { let v = FLOORISH.get(id); if (v === undefined) { const d = structDef(id); v = !!(d && d.flags && d.flags.includes('floor')); FLOORISH.set(id, v); } return v; };
const DOORY = new Map();
/** A door (door flag, 1 tile deep): sorted just above the middle of its tile, so a colonist standing in the doorway draws over its
 *  frame and dark opening (sorted by the tile's foot, an open door's black doorway painted over whoever stood in it). */
const isDoorDef = (id) => { let v = DOORY.get(id); if (v === undefined) { const d = structDef(id); v = !!(d && d.flags && d.flags.includes('door')); DOORY.set(id, v); } return v; };
const MOUNTED = new Map();
/** A light hung on a wall (data mount: 'wall'): it has no tile of its own, so its depth follows the face it hangs on (hangs). */
const isMounted = (id) => { let v = MOUNTED.get(id); if (v === undefined) { const d = structDef(id); v = !!(d && d.mount === 'wall'); MOUNTED.set(id, v); } return v; };
/** Depth of a wall light: on the north face behind its wall, on the south face just over it, on a side beside it, so whoever
 *  walks past goes in front. (Sorted like its wall it was painted under that wall whenever its slot in s.bld came first.) */
const hangs = (b) => { const f = b.rot & 3; return f === 0 ? b.y * T + 1 : f === 2 ? (b.y + 1) * T - 1 : b.y * T + (T >> 1) - 1; };
/** Creatures that swim or fly: water does not hide their legs. */
const AFLOAT = new Set(['blindfish', 'mere_eel', 'mire_leech', 'hawk', 'grey_bat']);
/** How deep someone at world (x, y) stands in the water, in art px: 0 on land, on a bridge or on whatever is built there, up
 *  to the knees in shallow water (also a flood two or three deep), up to the shoulders where it is too deep to walk. */
function depthAt(s, x, y) {
  const tx = Math.floor(x / T), ty = Math.floor(y / T);
  if (tx < 0 || ty < 0 || tx >= W || ty >= H) return 0;
  const i = ty * W + tx, t = s.L.terrain[i], v = s.L.fluid ? s.L.fluid[i] & 15 : 0, d = v > 8 ? 0 : v & 7;
  if (t !== TER.SHALLOW && t !== TER.DEEP && d < 2) return 0;
  if (s.rt.occ && s.rt.occ[i] >= 0) return 0;
  return t === TER.DEEP || d > 3 ? 5 : 3;
}
const GHOST = new Map();
/** Blueprints drawn as a faint ghost of the finished piece: anything but walls and floors. */
const bpGhost = (id) => { let v = GHOST.get(id); if (v === undefined) { const d = structDef(id); v = !!d && !(d.flags && (d.flags.includes('floor') || d.flags.includes('wall'))); GHOST.set(id, v); } return v; };

/** Bar colours (palette.js). */
const PAL_BAR = { ink: PAL.ink, back: PAL.umber0, ok: PAL.moss3, warn: PAL.gold, bad: PAL.danger, foe: PAL.violet };
const PIP_OPT = { kind: 'colonist', mood: 50, role: 'generalist', drafted: false, job: false, alert: false };
const UNIT_OPT = { field: '', charge: '', second: '', hue: undefined, tool: undefined };
function unitKey(type, frame, flip, opt) { return `u:${type}:${frame}:${flip ? 1 : 0}:${opt.tool || ''}:${opt.hue || 0}:${opt.field || ''}`; }

/** How strongly people are drawn again over the darkness of light level lv: they keep nine tenths of their own colours from
 *  full dark up to full light, so nobody turns darker by stepping from the dark into half light. */
export function overDark(lv) { const d = darkOf(lv); return d > 0.1 ? (d - 0.1) / d : 0; }

export class EntityLayer {
  constructor(cfg) {
    this.onTile = new Map();   // piles seen on each tile in one gather (drawPile)
    this.cfg = cfg;
    this.list = [];                      // draw records, reused
    this.pool = [];
    this.ry = new Float64Array(512); this.ord = [];
    this.byDepth = (a, b) => { const d = this.ry[a] - this.ry[b]; return d < 0 ? -1 : d > 0 ? 1 : a - b; };
    this.motion = new Map();             // 'c12' -> { px, py, x, y, tick, anim, face, walk }
    this.pips = [];                      // strategic pips queued for after the darkness
    this.pipXY = new Float32Array(4 * 128); this.pipN = 0; // screen x, y, kind (0 colonist, 1 foe), id
    this.flames = [];                    // tile indexes of flames this frame (to the light layer)
    this.colAt = null;                   // Uint8Array(PLANE): a colonist stands here this frame (doors open)
    this.lit = [];                       // people and foes drawn this frame: [sprite, x, y, tile] x n (redrawn over the darkness)
    this.litAt = [];                     // the place of each of them in the depth order
    this.str = [];                       // how strongly each of them is drawn again (0: not at all)
    this.many = 10;                      // more than this many of them go over one canvas together (crowd)
    this.box = new Float64Array(4); this.taken = new Uint8Array(0);
    this.tall = 0;                       // how far the tallest piece in view reaches up from its foot
    this.cutC = this.cutG = null; this.cutX = this.cutY = this.cutW = this.cutH = 0;   // the small canvas of open() and close()
    this.bars = [];                      // health bars drawn over the darkness: [x, y, fraction, kind 0 foe / 1 colonist] x n
    this.blobN = 0;                      // raid blobs drawn last frame (strategic view)
    this.clu = []; this.cluN = 0;        // strategic clustering scratch (reused)
    this.st = { drawn: 0, sway: 0 };
    this.critters = new CritterLayer();  // W5.5 critters and debris
    this.groves = new Groves();          // zoomed out: plants in still pictures per block of map
    this.swayOn = false; this.swayT = 0; this.swayDir = 1; this.idleOn = false;
  }
  setState(s) { this.s = s; this.motion.clear(); this.colAt = new Uint8Array(PLANE); this.critters.reset(); this.groves.reset(); }

  /** A visitor's drawable stand-in (cached by id): their saved colonist row at the centre of their tile. */
  visitorEnt(v, T) {
    if (!v || !v.plain || v.at === undefined || v.at === null) return null;
    const cache = this.visCache || (this.visCache = new Map());
    let e = cache.get(v.id);
    if (!e || e.__at !== v.at) {
      try { e = fromPlain('col', v.plain); } catch (_) { return null; }
      const p = v.at % PLANE;
      e.x = (p % W) * T + (T >> 1); e.y = Math.floor(p / W) * T + (T >> 1); e.z = Math.floor(v.at / PLANE);
      e.job = null; e.drafted = false; e.__at = v.at; e.__visitor = true;
      cache.set(v.id, e);
      if (cache.size > 32) cache.delete(cache.keys().next().value);
    }
    return e;
  }
  rec() { const r = this.pool.pop() || { k: '', e: null, sp: null, dx: 0, dy: 0, mk: null }; r.sp = r.mk = null; this.list.push(r); return r; }

  /** Render-side motion: previous and current world position per mover, refreshed when s.tick moves. */
  moved(key, x, y, tick) {
    let m = this.motion.get(key);
    if (!m) { m = { px: x, py: y, x, y, tick, anim: 0, face: 1, walk: 0 }; this.motion.set(key, m); return m; }
    if (m.tick !== tick) {
      const dx = x - m.x, dy = y - m.y, d = Math.abs(dx) + Math.abs(dy);
      // last drawn long ago or far off (they were on another level or off the screen): draw them where they are. Gliding in
      // from the old spot, a paused picture showed people and foes tiles away from where a tap finds them.
      const stale = tick - m.tick > 24 || d > 64;
      m.px = stale ? x : m.x; m.py = stale ? y : m.y; m.tick = tick;
      m.x = x; m.y = y;
      if (dx > 0.05) m.face = 1; else if (dx < -0.05) m.face = -1;
      m.walk = d > 0.04 ? 1 : 0; m.anim += d / 6;
    }
    return m;
  }

  /** Wall-like neighbour (connects walls and frames doors): natural rock, or a wall or door that is not a blueprint. */
  wallish(s, x, y) {
    if (x < 0 || y < 0 || x >= W || y >= H) return true;
    const i = y * W + x;
    if (s.L.terrain[i] === TER.ROCK) return true;
    const id = s.rt.occ ? s.rt.occ[i] : -1;
    if (id < 0) return false;
    const b = s.bld[id];
    if (!b || b.st === 'bp') return false;
    const d = structDef(b.def);
    return !!(d && d.flags && (d.flags.includes('wall') || d.flags.includes('door')));
  }

  gather(s, view, ctx) {
    for (const r of this.list) this.pool.push(r);
    this.list.length = 0;
    this.flames.length = 0;
    this.tall = 3 * T;
    const inView = (x, y, pad = 0) => x > view.x0 - pad && x < view.x1 + pad && y > view.y0 - pad && y < view.y1 + pad;
    // a level view (D > 1, levelview.js): only what stands on the view level (6.3 "filtered by z before the y-sort")
    const lz = s.__lvl === undefined ? -1 : s.__lvl, off = (e) => lz >= 0 && (e.z | 0) !== lz;
    const L = s.L, hid = (x, y) => lz >= 0 && !!L.fog && L.roof[y * W + x] !== ROOF.OPEN && !getBit(L.fog, y * W + x);   // roofed and never seen: what stands there is not drawn
    // Colonists' tiles (doors stand open under them).
    const colAt = this.colAt;
    for (const c of s.col) { if (off(c)) continue; const tx = Math.floor(c.x / T), ty = Math.floor(c.y / T); if (tx >= 0 && ty >= 0 && tx < W && ty < H) colAt[ty * W + tx] = 1; }
    // foes mark their tiles too (2: not a door opener), so a tree canopy over anyone fades (drawPlant)
    for (const f of s.foes) { if (off(f)) continue; const tx = Math.floor(f.x / T), ty = Math.floor(f.y / T); if (tx >= 0 && ty >= 0 && tx < W && ty < H && !colAt[ty * W + tx]) colAt[ty * W + tx] = 2; }
    for (const b of s.bld) {
      if (!b || off(b)) continue;
      // blueprints are an overlay (dashed footprint); furniture, benches and doors also get a faint
      // ghost of the finished piece so a planned bed reads as a bed (walls and floors stay dashed)
      if (b.st === 'bp' && !bpGhost(b.def)) continue;
      if (b.st === 'done' && isFloorDef(b.def)) continue; // a laid floor lives in the floor layer (baked)
      const f = ctx.footOf(b), w = f[0], h = f[1];
      if (hid(b.x, b.y) && hid(Math.min(W, b.x + w) - 1, Math.min(H, b.y + h) - 1)) continue;
      const fl = FLAME[b.def];
      if (fl && b.st === 'done' && !fireCold(s, b)) this.flames.push(Math.min(PLANE - 1, (b.y + (h >> 1)) * W + b.x + (w >> 1)));
      if (!inView((b.x + w / 2) * T, (b.y + h / 2) * T, 64 + Math.max(w, h) * T)) continue;
      const r = this.rec(); r.k = 'bld'; r.e = b; r.w = w; r.h = h; r.y = isDoorDef(b.def) ? (b.y + h) * T - (T >> 1) - 1 : isMounted(b.def) ? hangs(b) : (b.y + h) * T - 2;
      if ((h + 2) * T > this.tall) this.tall = (h + 2) * T;
    }
    // burning tiles (weather.js holds the list): the flames stand on what burns and behind whoever stands in front of it
    if (ctx.fires) for (const q of ctx.fires) {
      const i = lz < 0 ? q[0] : q[0] - lz * PLANE;
      if (i < 0 || i >= PLANE) continue;
      const x = i % W, y = (i / W) | 0;
      if (!inView((x + 0.5) * T, (y + 0.5) * T, T)) continue;
      const id = s.rt.occ ? s.rt.occ[i] : -1, b = id >= 0 ? s.bld[id] : null;
      const r = this.rec(); r.k = 'fire'; r.e = q; r.i = i; r.y = (b ? b.y + ctx.footOf(b)[1] : y + 1) * T - 1;
    }
    const tick = s.tick;
    this.onTile.clear();
    for (const it of s.items) {
      if (!it || off(it) || hid(it.x, it.y)) continue;
      const x = (it.x + 0.5) * T, y = (it.y + 0.5) * T;
      if (!inView(x, y, 16)) continue;
      const r = this.rec(); r.k = 'item'; r.e = it; r.y = y - 4;
      // several piles thrown on one tile (a dump): each further one sits a little aside and on top
      const ti = it.y * W + it.x, n = this.onTile.get(ti) || 0; this.onTile.set(ti, n + 1);
      r.n = n && !(s.rt.occ && s.rt.occ[ti] >= 0) ? n : 0; r.y += r.n;
    }
    const strategic = view.z < this.cfg.strategicZoom;
    this.pips.length = 0;
    // forget movers not seen for 600 ticks (dead, gone or off the map)
    if ((this.gathers = (this.gathers || 0) + 1) % 300 === 0) for (const [k, m] of this.motion) if (tick - m.tick > 600) this.motion.delete(k);
    for (const c of s.col) {
      if (off(c)) continue;
      const m = this.moved('c' + c.id, c.x, c.y, tick);
      if (!inView(c.x, c.y, 40)) continue;
      if (strategic) { this.pips.push(c, m, 0); continue; }
      const r = this.rec(); r.k = 'col'; r.e = c; r.m = m; r.y = this.over(s, c, lerp(m.py, m.y, ctx.alpha), ctx);
      const bed = this.bedUnder(s, c);   // v0.11 ARC: a sleeper lies on the bed, not under it
      if (bed) { r.k = 'sleeper'; r.bed = bed; r.y = (bed.y + ctx.footOf(bed)[1]) * T - 1; }
    }
    // Z2.8: visitors stand in their hall (the colonist sprite from their saved look; never in s.col)
    for (const v of visitorsOf(s)) {
      const e = this.visitorEnt(v, T);
      if (!e || off(e) || !inView(e.x, e.y, 40)) continue;
      const m = this.moved('v' + v.id, e.x, e.y, tick);
      if (strategic) { this.pips.push(e, m, 0); continue; }
      const r = this.rec(); r.k = 'col'; r.e = e; r.m = m; r.y = lerp(m.py, m.y, ctx.alpha);
    }
    // ---- v0.8 W3-SHIP: a caravan's wagon on its road to the trade depot, then standing by it until it leaves (TRADE2 visits
    // with a road; tradedepot.js caravanAt); render-side only, interpolated between road tiles like any mover
    const tr = s.colony && s.colony.trade;
    if (!strategic && tr && Array.isArray(tr.visits)) for (const v of tr.visits) {
      if (!v || !Array.isArray(v.road) || !v.road.length || tick >= v.until) continue;
      const at = caravanAt(s, v);
      if (at < 0) continue;
      const p = at % PLANE, z = Math.floor(at / PLANE);
      if (lz >= 0 && z !== lz) continue;
      const wx = (p % W) * T + (T >> 1), wy = Math.floor(p / W) * T + (T >> 1);
      const m = this.moved('w' + v.id, wx, wy, tick);
      if (!inView(wx, wy, 48)) continue;
      const r = this.rec(); r.k = 'wagon'; r.e = v; r.m = m; r.y = lerp(m.py, m.y, ctx.alpha) + 6;
    }
    for (const a of s.anim) {
      if (off(a)) continue;
      const m = this.moved('a' + a.id, a.x, a.y, tick);
      if (!inView(a.x, a.y, 40)) continue;
      // strategic view: a hostile beast (a manhunter) is a red pip like a foe (12.4 "a lone beast is a red pip")
      if (strategic && a.st && a.st.mode === 'manhunt') { this.pips.push(a, m, 2); continue; }
      const r = this.rec(); r.k = 'anim'; r.e = a; r.m = m; r.y = lerp(m.py, m.y, ctx.alpha);
    }
    for (const f of s.foes) {
      if (off(f)) continue;
      const m = this.moved('f' + f.id, f.x, f.y, tick);
      if (!inView(f.x, f.y, 60)) continue;
      if (strategic) { this.pips.push(f, m, 1); continue; }
      const r = this.rec(); r.k = 'foe'; r.e = f; r.m = m; r.y = lerp(m.py, m.y, ctx.alpha);
    }
    this.gatherPlants(s, view, ctx, lz, off);
  }

  /** Plants, per visible tile. Zoomed out they are still pictures (groves.js) wherever nothing else stands among them. */
  gatherPlants(s, view, ctx, lz, off) {
    const G = this.groves, K = ctx.kit, still = !!(K && K.treeSprite) && view.z < this.cfg.bands[0].minZoom;
    const tx0 = Math.max(0, Math.floor(view.x0 / T)), tx1 = Math.min(W - 1, Math.floor(view.x1 / T));
    const ty0 = Math.max(0, Math.floor(view.y0 / T)), ty1 = Math.min(H - 1, Math.floor(view.y1 / T));
    G.begin();
    if (still) {
      for (const r of this.list) {
        const e = r.e;
        if (r.k === 'bld') G.mark(e.x - 1, e.y - 3, e.x + r.w, e.y + r.h);
        else if (r.k === 'fire') G.mark(r.i % W, ((r.i / W) | 0) - 1, r.i % W, (r.i / W) | 0);
        else if (r.k === 'item') G.mark(r.n ? e.x - 1 : e.x, e.y - 1, r.n ? e.x + 1 : e.x, e.y);
        else { const x = Math.floor(r.m.x / T), y = Math.floor(r.m.y / T); G.mark(x - 2, y - 3, x + 2, y + 2); }
      }
      // whoever stands under a crown makes it fade (underCanopy); a pip lies over the crowns as it is
      if (view.z >= this.cfg.strategicZoom) for (const list of [s.col, s.foes]) for (const e of list) if (!off(e)) { const x = Math.floor(e.x / T), y = Math.floor(e.y / T); G.mark(x - 2, y - 3, x + 2, y + 2); }
      G.settle(s, lz, { x0: tx0, y0: ty0, x1: tx1, y1: ty1 }, seasonOf(s.tick), K, (g, i) => this.drawPlant(g, s, { i, p: s.L.plant[i] }, ctx, true));
    }
    const xa = Math.max(0, tx0 - 1), xb = Math.min(W - 1, tx1 + 1);   // half a crown leans in from beside the view
    for (let ty = ty0, yn = Math.min(H - 1, ty1 + 2); ty <= yn; ty++) for (let tx = xa; tx <= xb; tx++) {
      const i = ty * W + tx, p = s.L.plant[i];
      if (!p || (still && !G.isLive(tx, ty))) continue;
      const r = this.rec(); r.k = 'plant'; r.p = p; r.i = i; r.y = (ty + 0.5) * T + 6; r.fade = this.underCanopy(tx, ty);
    }
  }

  /** Draw every record in depth order (g in world transform). */
  draw(g, s, view, ctx) {
    this.gather(s, view, ctx);
    const lit = this.lit, at = this.litAt;
    lit.length = 0; at.length = 0; this.bars.length = 0;
    this.s = s; this.ctx = ctx; this.z = view.z;   // for cut(), after the darkness
    // W5.5: sway on the near band in wind; the critters' step and their shadows under everything
    const A = ctx.atmos, calm = !A || A.strategic || A.reduce || A.battery || view.z < this.cfg.strategicZoom;
    this.swayOn = !calm && A.surface === 1 && A.wind > 0.12 && view.z >= (this.cfg.bands ? this.cfg.bands[0].minZoom : 0.75);
    if (this.swayOn) { this.swayT = ctx.time * A.gust * (0.6 + 1.8 * A.wind); this.swayDir = A.windX < 0 ? -1 : 1; }
    this.idleOn = !calm;
    this.st.sway = 0;
    const C = this.critters;
    C.update(s, view, ctx, this.flames);
    C.drawShadows(g);
    const L = this.list, n = L.length;
    if (this.ry.length < n) this.ry = new Float64Array(n * 2);
    const ry = this.ry, ord = this.ord;
    ord.length = n;
    for (let i = 0; i < n; i++) { ry[i] = L[i].y; ord[i] = i; }
    ord.sort(this.byDepth);
    for (let j = 0; j < n; j++) {
      const r = L[ord[j]], n0 = lit.length;
      let e0 = SP.emisLen();
      switch (r.k) {
        case 'plant': this.drawPlant(g, s, r, ctx); break;
        case 'bld': this.drawBuilding(g, s, r, ctx); break;
        case 'item': this.drawPile(g, r, ctx, view.z); break;
        case 'col': this.drawMover(g, s, r, ctx, 'villager', false); break;
        case 'anim': this.drawMover(g, s, r, ctx, 'hound', false); break;
        case 'foe': this.drawMover(g, s, r, ctx, 'husk', true); break;
        case 'wagon': this.drawWagon(g, s, r, ctx); break;   // v0.8 W3-SHIP
        case 'sleeper': this.drawSleeper(g, s, r, ctx); break;   // v0.11 ARC
        case 'fire': ctx.weather.drawFlame(g, r.e, r.i, ctx); break;
        default: break;
      }
      if (lit.length > n0) { r.sp = lit[n0]; r.dx = lit[n0 + 1]; r.dy = lit[n0 + 2]; at.push(j); }
      for (; e0 < SP.emisLen(); e0 += SP.EMIS_N) SP.EMIS[e0 + 7] = j + 1;   // its glow has the same place (light.js drawEmissive)
    }
    this.groves.draw(g);
    C.draw(g);
    C.drawDebris(g, view, ctx);
    // clear the colonist tile marks
    for (const c of s.col) { const tx = Math.floor(c.x / T), ty = Math.floor(c.y / T); if (tx >= 0 && ty >= 0 && tx < W && ty < H) this.colAt[ty * W + tx] = 0; }
    for (const f of s.foes) { const tx = Math.floor(f.x / T), ty = Math.floor(f.y / T); if (tx >= 0 && ty >= 0 && tx < W && ty < H) this.colAt[ty * W + tx] = 0; }
    this.st.drawn = n;
  }

  // ---- behind what stands in front --------------------------------------------------------------------------------
  // What is drawn again after the darkness (people and foes in the dark, their rims, lit windows and coils) would lie over the
  // wall, tree or shelf that stands in front of it. So it is first cut to what the depth order left to be seen: whatever came
  // later and overlaps it is taken out of a small canvas, and that canvas goes over the picture.

  /** The first record after place j of the depth order (-1: from the first) that overlaps the box (world units), or -1. */
  covered(j, x, y, w, h) {
    const L = this.list, ord = this.ord, ry = this.ry, n = ord.length;
    let lo = j + 1, hi = n;
    while (lo < hi) { const m = (lo + hi) >> 1; if (ry[ord[m]] > y) hi = m; else lo = m + 1; }   // what ends above the box cannot lie over it
    return this.nextOver(lo, x, y, w, h);
  }
  /** The place of building b in the depth order of this frame, or -1. */
  placeOf(b) {
    const L = this.list, ord = this.ord, ry = this.ry, n = ord.length, foot = (b.y + 8) * T;   // no footprint is deeper than 8 tiles
    let lo = 0, hi = n;
    while (lo < hi) { const m = (lo + hi) >> 1; if (ry[ord[m]] >= b.y * T) hi = m; else lo = m + 1; }
    for (; lo < n && ry[ord[lo]] <= foot; lo++) if (L[ord[lo]].e === b) return lo;
    return -1;
  }
  nextOver(k, x, y, w, h) {
    const L = this.list, ord = this.ord, ry = this.ry, n = ord.length, x1 = x + w, y1 = y + h, end = y1 + this.tall, B = this.box;
    for (; k < n; k++) {
      const r = L[ord[k]];
      if (ry[ord[k]] > end) return -1;
      if (this.boxOf(r) && B[2] > x && B[0] < x1 && B[3] > y && B[1] < y1) return k;
    }
    return -1;
  }
  /** What record r can cover, [x0, y0, x1, y1] in this.box; false for what covers nothing. */
  boxOf(r) {
    const B = this.box, e = r.e;
    if (r.k === 'plant' && !r.sp) { const px = (r.i % W) * T; B[0] = px - 2 * T; B[1] = r.y - 3 * T; B[2] = px + 3 * T; B[3] = r.y; }
    else if (r.k === 'bld') { if (e.st !== 'done') return false; B[0] = e.x * T - 6; B[1] = (e.y - 2) * T; B[2] = (e.x + r.w) * T + 6; B[3] = Math.max(r.y, (e.y + r.h) * T); }
    else if (r.k === 'item') { const o = r.n ? 6 : 0; B[0] = e.x * T - o; B[1] = e.y * T - 8 - o; B[2] = (e.x + 1) * T + o; B[3] = (e.y + 1) * T + o; }
    else if (r.sp) { B[0] = r.dx; B[1] = r.dy; B[2] = r.dx + r.sp.w; B[3] = r.dy + r.sp.h; }
    else return false;
    return true;
  }
  /** A cleared canvas for the box, in world units (art pixels, 2 units each); close() puts it on the picture. */
  open(x, y, w, h) {
    const cw = Math.ceil(w / 2), ch = Math.ceil(h / 2);
    let c = this.cutC;
    if (!c) { c = this.cutC = document.createElement('canvas'); c.width = c.height = 64; this.cutG = c.getContext('2d'); }
    if (c.width < cw || c.height < ch) { c.width = Math.max(c.width, cw); c.height = Math.max(c.height, ch); }
    const q = this.cutG;
    this.cutX = x; this.cutY = y; this.cutW = cw; this.cutH = ch;
    q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'source-over'; q.globalAlpha = 1; q.imageSmoothingEnabled = false;
    q.clearRect(0, 0, cw, ch);
    q.setTransform(0.5, 0, 0, 0.5, -x / 2, -y / 2);
    return q;
  }
  /** Take what stands in front (from place k on, as covered() found it) out of the open box and draw the rest on g. */
  close(g, k) {
    const q = this.cutG, x = this.cutX, y = this.cutY, w = this.cutW * 2, h = this.cutH * 2;
    q.globalCompositeOperation = 'destination-out';
    for (; k >= 0; k = this.nextOver(k + 1, x, y, w, h)) this.stamp(q, this.list[this.ord[k]]);
    g.drawImage(this.cutC, 0, 0, this.cutW, this.cutH, x, y, w, h);
  }
  /** The shape of record r on q (q takes it out: destination-out). */
  stamp(q, r) {
    const e = r.e, ctx = this.ctx, K = ctx.kit;
    if (r.k === 'plant' && !r.sp) this.drawPlant(q, this.s, r, ctx);
    else if (r.k === 'plant') { q.globalAlpha = r.dim; q.drawImage(r.sp.c, r.dx, r.dy, r.sp.w, r.sp.h); }
    else if (r.k === 'item') this.drawPile(q, r, ctx, this.z);
    else if (r.k !== 'bld') q.drawImage(r.sp.c, r.dx, r.dy, r.sp.w, r.sp.h);
    else {
      const art = ctx.artFor(e);
      if (!art) return;
      const sp = art.own && K && K.outlineOf ? K.outlineOf(e, art) : art.shape ? art.shape(e, ctx) : null;
      if (sp) q.drawImage(sp.c, e.x * T - sp.ax, e.y * T - sp.ay, sp.w, sp.h);
      else if (!art.shape && art.draw) art.draw(q, e, ctx);   // a wall light: plain rectangles, nothing noted
    }
    q.globalAlpha = 1;
  }
  /** Draw picture c (w x h at x, y) as seen at place j of the depth order, with the marks of record r on it. */
  cut(g, c, x, y, w, h, j, r = null) {
    const k = this.covered(j, x, y, w, h);
    if (k < 0 && !(r && r.mk)) { g.drawImage(c, x, y, w, h); return; }
    const q = this.open(x, y, w, h);
    q.drawImage(c, x, y, w, h);
    if (r && r.mk) drawMarks(q, r.mk, x, y, r.sp, this.ctx.time, r.e.id, !!this.ctx.reduceMotion);
    this.close(g, k);
  }

  // ---- v0.11 ARC: sleepers in beds (the bed was painted over them, so every bed looked empty at night) ----
  /** Depth of a person: in front of the stool, shelf, bench or bed they stand on (its foot is lower than their feet, so it
   *  was painted over them; on the upper end of a bed only the hat showed). */
  over(s, c, y, ctx) {
    const occ = s.rt.occ, tx = Math.floor(c.x / T), ty = Math.floor(c.y / T);
    if (!occ || tx < 0 || ty < 0 || tx >= W || ty >= H) return y;
    const id = occ[ty * W + tx], b = id >= 0 ? s.bld[id] : null;
    return b && b.st === 'done' && !isDoorDef(b.def) && !isFloorDef(b.def) ? Math.max(y, (b.y + ctx.footOf(b)[1]) * T - 1) : y;
  }
  /** The bed this colonist lies asleep in (or rests in), or null. */
  bedUnder(s, c) {
    const ty = c.job && c.job.type;
    if ((ty !== 'sleep' && ty !== 'bedrest') || restFrame(c) !== FRAME.sleep || !s.rt.occ) return null;
    const x = Math.floor(c.x / T), y = Math.floor(c.y / T), id = x >= 0 && y >= 0 && x < W && y < H ? s.rt.occ[y * W + x] : -1, b = id >= 0 ? s.bld[id] : null;
    return b && b.st === 'done' && ((structDef(b.def) || {}).flags || []).includes('bed') ? b : null;
  }
  /** Head and shoulders on the pillow; two in a double bed lie side by side, on a small bed they lie across it. */
  drawSleeper(g, s, r, ctx) {
    const b = r.bed, c = r.e, K = ctx.kit, f = ctx.footOf(b), rot = b.rot & 3, long = rot & 1 ? f[0] : f[1], wide = rot & 1 ? f[1] : f[0];
    if (long < 2 || !K || !K.colonistSprite || c.hp.down) { this.drawMover(g, s, r, ctx, 'villager', false); return; }
    let k = 0;
    if (wide > 1) for (const o of s.col) if (o.id < c.id && !o.hp.dead && (o.z | 0) === (c.z | 0) && this.bedUnder(s, o) === b) k++;
    const sp = sleeperSprite(c, rot, wearing(c, false)), off = (k % wide) * T, dx = b.x * T + (rot & 1 ? 0 : off) - sp.ax, dy = b.y * T + (rot & 1 ? off : 0) - sp.ay;
    const sel = ctx.select;
    if (sel && sel.kind === 'colonist' && sel.id === c.id && K.selectRing) { const rg = K.selectRing(false); g.drawImage(rg.c, dx + (sp.w >> 1) - rg.ax, dy + (sp.h >> 1) - rg.ay, rg.w, rg.h); }
    this.lit.push(sp, dx, dy, Math.floor(c.y / T) * W + Math.floor(c.x / T));
    g.drawImage(sp.c, dx, dy, sp.w, sp.h);
    if (c.hp.blood < 98 * FIX) this.bars.push(dx + (sp.w >> 1), dy - 4, Math.max(0, Math.min(1, c.hp.blood / (100 * FIX))), 1);
  }

  /** Is a colonist or foe on tile (tx, ty) or in the row above it (tx - 1 .. tx + 1)? */
  underCanopy(tx, ty) {
    const A = this.colAt;
    if (!A) return false;
    if (A[ty * W + tx]) return true;
    if (ty < 1) return false;
    const r = (ty - 1) * W;
    return !!(A[r + tx] || (tx > 0 && A[r + tx - 1]) || (tx < W - 1 && A[r + tx + 1]));
  }

  /** One plant (still: into a picture, where nobody stands beneath it). */
  drawPlant(g, s, r, ctx, still = false) {
    const i = r.i, tx = i % W, ty = (i / W) | 0, x = (tx + 0.5) * T, y = (ty + 0.5) * T;
    r.sp = null;
    const p = r.p, gr = s.L.growth[i], pd = plantDef(p);
    const kind = pd ? pd.kind : p === PLANT.TREE || p === PLANT.PINE ? 'tree' : 'crop';
    const v = (tx * 7 + ty * 13) % 3;
    const K = ctx.kit;
    if (K && K.treeSprite) { // D's pixel kit: growth stages instead of scaling (pixels stay whole)
      const st = K.stageOf(gr), id = pd ? pd.id : '';
      const tid = id || (p === PLANT.PINE ? 'pine' : 'oak');
      // W7.1: seasonal tree art with a baked sway frame (cave fungus keeps one look all year)
      const sw = kind === 'tree' && K.treeArt && this.swayOn && st > 0 && ((this.swayT + ((tx * 7 + ty * 13) & 7) * 0.125) | 0) & 1 ? 1 : 0;
      const tsp = kind === 'tree' && K.treeArt ? K.speciesOf(tid) : '';
      const sp = kind === 'tree' ? (K.treeArt ? K.treeArt(tsp, v, st, tsp === 'cavefungus' ? 1 : seasonOf(s.tick), sw) : K.treeSprite(tid, v, st))
        : kind === 'bush' || id === 'berry' ? K.bushSprite(v, gr >= 230) : K.cropSprite(id || 'hearthroot', st);
      const by = kind === 'tree' ? y + 8 : y + 10;
      // a colonist or foe under the canopy (its tile or the row above it): the tree fades, so a fight in
      // the woods stays readable (1b play-test: drafted colonists vanished behind the trees)
      const under = kind === 'tree' && !still && r.fade;
      if (under) g.globalAlpha = 0.45;
      let spd = sp;
      if (sw) this.st.sway++;
      else if (!(kind === 'tree' && K.treeArt) && this.swayOn && st > 0 && ((this.swayT + ((tx * 7 + ty * 13) & 7) * 0.125) | 0) & 1) { spd = swayFrame(sp, this.swayDir); this.st.sway++; }
      g.drawImage(spd.c, x - sp.ax, by - sp.ay, sp.w, sp.h);
      r.sp = spd; r.dx = x - sp.ax; r.dy = by - sp.ay; r.dim = under ? 0.45 : 1;   // for boxOf() and stamp()
      if (under) g.globalAlpha = 1;
      return;
    }
    if (kind === 'tree') {
      const pine = pd ? pd.id === 'pine' : p === PLANT.PINE;
      const sp = SP.treeSprite(pine ? 3 + (v & 1) : v, ctx.scale, ctx.pal);
      const k = 0.4 + 0.6 * (gr / 255);
      g.drawImage(sp.c, x - sp.ax * k, y + 6 - sp.ay * k, sp.w * k, sp.h * k);
      return;
    }
    const k = 0.35 + 0.65 * (gr / 255);
    g.fillStyle = '#4f8a3a';
    for (let q = 0; q < 3; q++) { const a = -1.9 + q * 0.6; g.beginPath(); g.ellipse(x + Math.cos(a) * 4 * k, y + 2 + Math.sin(a) * 6 * k, 2.6 * k, 6 * k, a + 1.57, 0, TAU); g.fill(); }
  }

  drawBuilding(g, s, r, ctx) {
    if (r.e.st === 'bp') { g.globalAlpha = 0.5; this.drawBuildingArt(g, s, r, ctx); g.globalAlpha = 1; return; }
    this.drawBuildingArt(g, s, r, ctx);
    if (r.e.st === 'done') drawFurnTrim(g, s, r.e, r.w, r.h, T);   // v0.9 WSH: quality trims and a broken crack (WORKSHOP2 only)
  }
  drawBuildingArt(g, s, r, ctx) {
    const b = r.e, w = r.w, h = r.h;
    const cx = (b.x + w / 2) * T;
    const art = ctx.artFor(b);
    if (art && art.draw) { // a kit drawer from D (C9 art key lookup); a deconstruct order shows the kit's cancel mark
      art.draw(g, b, ctx);
      if (b.dcon && ctx.kit && ctx.kit.markSprite) { const mk = ctx.kit.markSprite('cancel'); g.drawImage(mk.c, b.x * T + ((w - 1) * T) / 2, b.y * T + ((h - 1) * T) / 2, mk.w, mk.h); }
      return;
    }
    if (art && art.sprite) { this.drawOldArt(g, b, art, w, ctx, fireCold(s, b)); return; }
    // kit.js stand-in
    const d = structDef(b.def);
    let mask = 0, open = false;
    const flags = d && d.flags;
    if (flags && (flags.includes('wall') || flags.includes('door'))) {
      mask = (this.wallish(s, b.x, b.y - 1) ? 1 : 0) | (this.wallish(s, b.x + 1, b.y) ? 2 : 0) | (this.wallish(s, b.x, b.y + 1) ? 4 : 0) | (this.wallish(s, b.x - 1, b.y) ? 8 : 0);
      if (flags.includes('door')) open = this.colAt[b.y * W + b.x] === 1;
    }
    const sp = kitSprite(b, d, w, h, ctx.scale, mask, open);
    const x = b.x * T, y = b.y * T;
    if (b.st === 'frame') {
      const p = Math.max(0, Math.min(1, (b.work || 0) / buildWork(b)));
      g.globalAlpha = 0.45 + 0.4 * p; g.drawImage(sp.c, x, y, sp.w, sp.h); g.globalAlpha = 1;
      drawScaffold(g, x, y, w, h);
      if (p > 0) this.progressBar(g, cx, y - 4, p, '#f0c040');
    } else {
      g.drawImage(sp.c, x, y - sp.ay, sp.w, sp.h);
      const fl = FLAME[b.def];
      if (fl && !fireCold(s, b)) this.flame(g, cx, y + 4, fl, ctx);
    }
    if (b.dcon) { // marked for deconstruction
      g.strokeStyle = 'rgba(240,90,70,0.9)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(x + 6, y + 6); g.lineTo(x + w * T - 6, y + h * T - 6); g.moveTo(x + w * T - 6, y + 6); g.lineTo(x + 6, y + h * T - 6); g.stroke();
    }
  }
  /** The roguelite building art (the Hearth until D's kit lands; old ids in the flat debug scene). */
  drawOldArt(g, b, art, sz, ctx, cold = false) {
    const cx = (b.x + sz / 2) * T;
    const sp = art.sprite(ctx.scale, b);
    const x = b.x * T - sp.ax, y = b.y * T - sp.ay;
    if (b.st === 'frame') {
      const p = Math.max(0.05, Math.min(1, (b.work || 0) / Math.max(1, buildWork(b))));
      const sh = sp.h * p;
      g.globalAlpha = 0.95;
      g.drawImage(sp.c, 0, (sp.h - sh) * (sp.c.height / sp.h), sp.c.width, sh * (sp.c.height / sp.h), x, y + sp.h - sh, sp.w, sh);
      g.globalAlpha = 1;
      const sc = SP.scaffoldSprite(sz, ctx.scale);
      g.drawImage(sc.c, b.x * T - sc.ax, b.y * T - sc.ay, sc.w, sc.h);
      this.progressBar(g, cx, b.y * T - 10, p, '#f0c040');
      return;
    }
    g.drawImage(sp.c, x, y, sp.w, sp.h);
    if (b.hitT > 0 && art.key) {
      const f = sp.flash || SP.flashOf(sp, art.key, ctx.scale);
      g.globalAlpha = Math.min(1, b.hitT / 0.14) * 0.7; g.drawImage(f.c, x, y, sp.w, sp.h); g.globalAlpha = 1;
    }
    const fl = cold ? 0 : FLAME[b.def];
    if (fl && b.def === 'hearth') this.flame(g, cx, b.y * T - sp.ay + 58, fl, ctx);
    else if (fl && b.def === 'brazier') this.flame(g, cx, b.y * T - sp.ay + 20 - (b.lvl - 1) * 3, 7 + (b.lvl - 1) * 2, ctx);
    else if (fl) this.flame(g, cx, b.y * T + 6, fl, ctx);
  }
  flame(g, x, y, r, ctx) {
    const t = ctx.time;
    const f1 = ctx.reduceMotion ? 0 : Math.sin(t * 11 + x) * 0.12 + Math.sin(t * 7.3 + y) * 0.1;
    const layers = [['rgba(255,110,30,0.9)', 1], ['rgba(255,170,60,0.95)', 0.72], ['rgba(255,236,160,1)', 0.42]];
    for (const [c, k] of layers) {
      const rr = r * k;
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(x - rr, y);
      g.quadraticCurveTo(x - rr * 0.9, y - rr * (1.4 + f1), x + f1 * rr * 2, y - rr * (2.3 + f1 * 2));
      g.quadraticCurveTo(x + rr * 0.9, y - rr * (1.3 - f1), x + rr, y);
      g.quadraticCurveTo(x, y + rr * 0.5, x - rr, y);
      g.fill();
    }
  }
  progressBar(g, x, y, p, color) {
    g.fillStyle = 'rgba(20,14,10,0.75)'; g.fillRect(x - 15, y - 2, 30, 5);
    g.fillStyle = color; g.fillRect(x - 14, y - 1, 28 * Math.max(0, Math.min(1, p)), 3);
  }

  /** v0.8 W3-SHIP: a trader's covered wagon and its draught ox, facing its way. */
  drawWagon(g, s, r, ctx) {
    const m = r.m, a = ctx.alpha, sp = wagonSprite(m.walk ? 1 + ((m.anim | 0) & 1) : 0, m.face < 0);
    r.sp = sp; r.dx = snap(lerp(m.px, m.x, a)) - sp.ax; r.dy = snap(lerp(m.py, m.y, a)) - sp.ay;
    g.drawImage(sp.c, r.dx, r.dy, sp.w, sp.h);
  }

  /** A pile at its place, or, thrown on others, a step aside and up. */
  drawPile(g, r, ctx, z) {
    if (!r.n) { this.drawItem(g, r.e, ctx, z); return; }
    const [dx, dy] = HEAP_AT[r.n % HEAP_AT.length];
    g.translate(dx, dy); this.drawItem(g, r.e, ctx, z); g.translate(-dx, -dy);
  }

  drawItem(g, it, ctx, z) {
    const K = ctx.kit;
    if (K && K.drawItem) { K.drawItem(g, it, z, ctx.scale); return; } // D's kit
    const x = (it.x + 0.5) * T, y = (it.y + 0.5) * T;
    if (z < this.cfg.strategicZoom) { g.fillStyle = itemDot(it); g.fillRect(x - 2 / z, y - 2 / z, 4 / z, 4 / z); return; }
    drawItem(g, it, x, y, ctx.scale);
  }

  drawMover(g, s, r, ctx, type, foe) {
    const e = r.e, m = r.m;
    const x = lerp(m.px, m.x, ctx.alpha), y = lerp(m.py, m.y, ctx.alpha);
    const K = ctx.kit;
    if (drawChanged(this, g, s, r, ctx, x, y, type)) return;   // v0.10.3 AART: someone who is a small animal for now
    // a great beast (Z3.3): its own part-based painter at its size, from its generated body
    if (foe && e.st && e.st.gb) { const b = beastByKey(realState(s), e.st.gb); if (b) {
      const at = drawBeast(g, b, x, y, ctx.time, { hit: e.hitT || 0, walk: m.walk, flip: m.face < 0, calm: !!ctx.reduceMotion }), tx = Math.floor(x / T), ty = Math.floor(y / T);
      this.lit.push(at.sp, at.dx, at.dy, tx >= 0 && ty >= 0 && tx < W && ty < H ? ty * W + tx : -1);   // seen in the dark as every foe is
      if (K && K.pixelRim) SP.pushEmissive(at.sp, K.pixelRim(at.sp, SP.rimIndex(e)), at.dx, at.dy, at.sp.w, at.sp.h, 1);
      if (e.hp && e.hp.max > 0 && e.hp.hp < e.hp.max) this.bars.push(snap(x), at.dy - 2, Math.max(0, e.hp.hp / e.hp.max), 0);
      return;
    } }
    if (K && K.colonistSprite) { this.drawPixelMover(g, s, r, m, x, y, ctx, type, foe, K); return; }
    let frame = m.walk ? ((m.anim / 2.4) | 0) % 2 ? 1 : 2 : 0;
    const opt = UNIT_OPT;
    opt.field = ctx.her.field; opt.charge = ctx.her.charge; opt.second = ctx.her.second; opt.hue = undefined; opt.tool = undefined;
    if (type === 'villager') {
      opt.hue = e.look ? (e.look.cloth | 0) % 3 : 0;
      const jt = e.job && e.job.type;
      if (jt && !m.walk) {
        opt.tool = jt === 'build' || jt === 'construct' || jt === 'deconstruct' ? 'hammer' : jt === 'chop' ? 'axe' : jt === 'mine' ? 'pick' : jt === 'grow' ? 'hoe' : undefined;
        if (opt.tool) frame = ((ctx.time * 3 + e.id * 0.37) | 0) % 2 ? 3 : 4;
      }
      opt.field = ''; opt.charge = ''; opt.second = '';
    }
    const flip = m.face < 0;
    const sp = SP.unitSprite(type, frame, flip, ctx.scale, opt);
    const dx = x - sp.ax, dy = y - sp.ay;
    if (type === 'villager') { const tx = Math.floor(x / T), ty = Math.floor(y / T); this.lit.push(sp, dx, dy, tx >= 0 && ty >= 0 && tx < W && ty < H ? ty * W + tx : -1); }
    if (foe) { const cs = SP.contactShadow(); g.drawImage(cs.c, x - cs.ax, y + 0.5 - cs.ay, cs.w, cs.h); }
    g.drawImage(sp.c, dx, dy, sp.w, sp.h);
    if (e.hitT > 0) {
      const f = sp.flash || SP.flashOf(sp, unitKey(type, frame, flip, opt), ctx.scale);
      g.globalAlpha = Math.min(1, e.hitT / 0.08) * 0.95; g.drawImage(f.c, dx, dy, sp.w, sp.h); g.globalAlpha = 1;
    }
    if (foe) {
      const ci = SP.rimIndex(e), rim = sp.rim && sp.rim[ci];
      if (rim) SP.pushEmissive(sp, rim, dx, dy, sp.w, sp.h, 1);
      else SP.markEmissive(sp, unitKey(type, frame, flip, opt), ctx.scale, dx, dy, sp.w, sp.h, 1, ci);
    }
  }
  /**
   * D's pixel sprites (docs/ART-STYLE.md): the walk cycle 1, 0, 2, 0 by distance walked, the carry
   * pose while a job carries a stack (5, 6, 0 -> 7), the work swing (3, 4) with the job's tool, and
   * the draw position snapped to whole art pixels (2 world units) so sprites never shimmer.
   */
  drawPixelMover(g, s, r, m, x, y, ctx, type, foe, K) {
    const e = r.e, flip = m.face < 0, step = ((m.anim / 1.6) | 0) & 3; // 0..3 through the cycle
    let sp, frame = 0;
    if (type === 'villager') {
      const down = e.hp && (e.hp.down || e.hp.dead);
      if (down && K.downedSprite) sp = K.downedSprite(e, flip, wearing(e, false));
      else {
        const carry = K.carryOf ? K.carryOf(e) : 0, jt = e.job && e.job.type;
        let tool = jt && !m.walk && !carry && K.toolOfJob ? K.toolOfJob(jt) : '';
        if (e.drafted) { // drafted (doc 9.5): the weapon in hand, swung or shot on its own cadence when a foe is in reach
          tool = weaponTool(weaponOn(e));
          frame = m.walk ? WALK_CYCLE[step] : 0;
          if (threw(s, e)) { tool = 'flask'; frame = 4; }
          else if (!m.walk && tool) { const w = weaponOf(e), ph = (s.tick + 7 * e.id) % w.every; if (foeNear(s, e, w.reach * 1.25)) frame = ph < 4 ? 4 : ph >= w.every - (w.ranged ? 16 : 6) ? 3 : 0; }
        } else if (carry) frame = m.walk ? CARRY_CYCLE[step] : 5;
        else if (tool) frame = ((ctx.time * 3 + e.id * 0.37) | 0) % 2 ? 3 : 4;
        else frame = m.walk ? WALK_CYCLE[step] : guestPose(e, s, ctx.time) || (K.restFrame ? K.restFrame(e, ctx.time) : 0);
        sp = K.colonistSprite(e, frame, flip, ctx.scale, tool, '', inTheCold(s, Math.floor(x / T), Math.floor(y / T)), wearing(e, !!e.drafted));
        sp = guestSprite(sp, e, s);   // v0.9 VIS: a tavern guest carries their kind's prop (GUESTS2 only)
      }
      const sel = ctx.select;
      if (sel && sel.kind === 'colonist' && sel.id === e.id && K.selectRing) { const rg = K.selectRing(!!e.drafted); g.drawImage(rg.c, snap(x) - rg.ax, snap(y) - rg.ay, rg.w, rg.h); }
      // a hurt colonist's blood as a bar (downed: always)
      if (e.hp && !e.hp.dead && (e.hp.down || e.hp.blood < 98 * FIX)) this.bars.push(snap(x), snap(y) - (e.hp.down ? 26 : 34), Math.max(0, Math.min(1, e.hp.blood / (100 * FIX))), 1);
    } else if (foe) {
      // the strike pose on the foe's own blow cadence (fight.js: (tick + 7 id) % every == 0) while it is
      // on a colonist or breaking a building; render-side only, from saved fields
      const st = foeStats(e.kind), ph = (s.tick + 7 * e.id) % st.every;
      const busy = (e.st && e.st.bt !== null && e.st.bt !== undefined) || (e.target !== null && e.target !== undefined && colNear(s, e, st.reach * 1.25));
      const lies = !!(e.st && e.st.down);   // beaten and taken alive: on the ground, no longer a threat (no glow, no wound marks)
      frame = lies ? 4 : busy && ph < 5 ? 3 : m.walk ? WALK_CYCLE[step] : 0;
      sp = K.foeSprite(e.kind, frame, flip);
      if (e.hp && e.hp.max > 0 && e.hp.hp < e.hp.max) this.bars.push(snap(x), snap(y) - (lies ? 26 : 2 * (sp.tall || 16) + 4), Math.max(0, e.hp.hp / e.hp.max), 0);   // over the head, never across the face
    } else {
      frame = m.walk ? WALK_CYCLE[step] : 0;
      sp = K.animalSprite(e.kind, frame, flip);
      // W5.5 idle pose (7.2 item 8): a still animal grazes about a third of the time (render time, hashed by id)
      if (!m.walk && this.idleOn && !(e.st && e.st.mode === 'manhunt')) { const ph = ctx.time * 0.23 + e.id * 0.618; if (ph - Math.floor(ph) < 0.35) sp = idleFrame(sp, flip); }
    }
    const lying = e.hp && (e.hp.down || e.hp.dead) || (foe && frame === 4) || frame === FRAME.sleep, wet = lying || AFLOAT.has(e.kind) ? 0 : depthAt(s, x, y);
    if (wet) sp = wadeFrame(sp, wet);
    const cmb = !wet && (type === 'villager' || foe) && frame !== FRAME.sleep && !(e.hp && e.hp.down) && !(foe && frame === 4) ? marksOf(e) : null;   // v0.9 CMB: wound marks (COMBAT2 only)
    const dx = snap(x) - sp.ax, dy = snap(y) - sp.ay + limpDip(cmb, m.walk, ctx.time, e.id, sp);
    // colonists and foes are drawn again over the darkness at partial alpha (drawOverDark): a fight in
    // an unlit tunnel stays readable (the Hollow keep their glowing rim on top)
    if (type === 'villager' || foe) { const tx = Math.floor(x / T), ty = Math.floor(y / T); this.lit.push(sp, dx, dy, tx >= 0 && ty >= 0 && tx < W && ty < H ? ty * W + tx : -1); }
    g.drawImage(sp.c, dx, dy, sp.w, sp.h);
    drawAlchMarks(this, g, s, e, m, sp, dx, dy, ctx, type);   // v0.10.3 AART: haste, stoneskin, sleep, frost ...
    r.sp = sp; r.dx = dx; r.dy = dy; r.mk = cmb;
    if (cmb) drawMarks(g, cmb, dx, dy, sp, ctx.time, e.id, !!ctx.reduceMotion);   // v0.9 CMB
    if (e.hitT > 0) {
      const f = sp.flash || SP.flashOf(sp, sp.k || `mv:${type}:${e.kind}:${frame}:${flip ? 1 : 0}`, 0.5);
      g.globalAlpha = Math.min(1, e.hitT / 0.08) * 0.95; g.drawImage(f.c, dx, dy, sp.w, sp.h); g.globalAlpha = 1;
    }
    if (foe && frame !== 4 && K.pixelRim) SP.pushEmissive(sp, K.pixelRim(sp, SP.rimIndex(e)), dx, dy, sp.w, sp.h, 1);
  }

  /**
   * Readability in the dark (render only, not light): a colonist or foe out of full light (a night without a lamp, an
   * unlit tunnel) is drawn again over the darkness at partial alpha (overDark), so the player can follow the digging and
   * the watch, still behind whatever stands in front (cut). levelOf(i) is the light layer's level for tile i (or < 0 for
   * fog and rock).
   */
  drawOverDark(g, levelOf) {
    this.critters.drawEmissive(g);   // W5.5 fireflies, spores and sparks (added light, after the darkness)
    const L = this.lit, A = this.str;
    let n = 0;
    for (let k = 0; k < L.length; k += 4) {
      const i = L[k + 3], lv = i < 0 ? -1 : levelOf(i), a = lv < 0 ? 0 : overDark(lv);
      A[k >> 2] = a < 0.02 ? 0 : a;
      if (a >= 0.02) n++;
    }
    this.redraw(g, n);
    // health bars over the darkness (pixel bars, 16 x 2 art px in an ink frame): foes danger, colonists moss to danger
    const B = this.bars;
    for (let k = 0; k < B.length; k += 4) {
      const x = B[k] - 18, y = B[k + 1], f = B[k + 2], col = B[k + 3] === 1;
      g.fillStyle = PAL_BAR.ink; g.fillRect(x, y, 36, 8);
      g.fillStyle = PAL_BAR.back; g.fillRect(x + 2, y + 2, 32, 4);
      g.fillStyle = col ? (f > 0.5 ? PAL_BAR.ok : f > 0.25 ? PAL_BAR.warn : PAL_BAR.bad) : PAL_BAR.foe;
      g.fillRect(x + 2, y + 2, Math.max(2, Math.round(f * 16) * 2), 4);
    }
  }

  /** The n of the lit list that have a strength (this.str) once more, as the depth order left them: a few are cut out one by one, a crowd goes over one canvas. */
  redraw(g, n) {
    const L = this.lit, A = this.str;
    if (n > this.many) { this.crowd(g); return; }
    for (let k = 0; k < L.length; k += 4) {
      if (!(A[k >> 2] > 0)) continue;
      const sp = L[k], j = this.litAt[k >> 2];
      g.globalAlpha = A[k >> 2];
      this.cut(g, sp.c, L[k + 1], L[k + 2], sp.w, sp.h, j, this.list[this.ord[j]]);
    }
    g.globalAlpha = 1;
  }
  /** One by one, everyone in a crowd is cut to everyone in front of them (60 people in a square: thousands of pictures). Here
   *  all are drawn once, in depth order: each takes their place out of what is there already, then stands in it. Those of the
   *  greatest strength (in the dark: nearly all) are drawn whole, which does both at once; the canvas goes on at that strength. */
  crowd(g) {
    const L = this.lit, A = this.str, at = this.litAt, ord = this.ord, ry = this.ry, B = this.box, m = at.length;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, a = -1, top = 0;
    for (let k = 0; k < m; k++) {
      if (!(A[k] > 0)) continue;
      if (a < 0) a = k;
      if (A[k] > top) top = A[k];
      const sp = L[k * 4], x = L[k * 4 + 1], y = L[k * 4 + 2];
      if (x < x0) x0 = x; if (y < y0) y0 = y; if (x + sp.w > x1) x1 = x + sp.w; if (y + sp.h > y1) y1 = y + sp.h;
    }
    if (a < 0) return;
    x0 = Math.floor(x0 / T) * T; y0 = Math.floor(y0 / T) * T;
    const tw = Math.ceil((x1 - x0) / T), th = Math.ceil((y1 - y0) / T), cw = tw * T / 2, ch = th * T / 2;
    if (this.taken.length < tw * th) this.taken = new Uint8Array(tw * th * 2); else this.taken.fill(0, 0, tw * th);
    const M = this.taken;   // the tiles someone is drawn on: what stands clear of them all takes nothing out
    let c = this.crowdC;
    if (!c) { c = this.crowdC = document.createElement('canvas'); c.width = cw; c.height = ch; this.crowdG = c.getContext('2d'); }
    if (c.width < cw || c.height < ch) { c.width = Math.max(c.width, cw); c.height = Math.max(c.height, ch); }
    const q = this.crowdG;
    q.setTransform(1, 0, 0, 1, 0, 0); q.globalAlpha = 1; q.imageSmoothingEnabled = false; q.clearRect(0, 0, cw, ch);
    q.setTransform(0.5, 0, 0, 0.5, -x0 / 2, -y0 / 2); q.globalCompositeOperation = 'destination-out';
    for (let j = at[a], n = ord.length; j < n && ry[ord[j]] <= y1 + this.tall; j++) {
      const r = this.list[ord[j]], k = a < m && at[a] === j ? a++ : -1, own = k >= 0 && A[k] > 0, whole = own && A[k] === top;
      if (!this.boxOf(r)) continue;
      const bx0 = Math.max(0, Math.floor((B[0] - x0) / T)), by0 = Math.max(0, Math.floor((B[1] - y0) / T)), bx1 = Math.min(tw - 1, Math.floor((B[2] - x0 - 1) / T)), by1 = Math.min(th - 1, Math.floor((B[3] - y0 - 1) / T));
      let hit = whole;
      for (let ty = by0; ty <= by1 && !hit; ty++) for (let tx = bx0; tx <= bx1; tx++) if (M[ty * tw + tx]) { hit = true; break; }
      if (hit && !whole) this.stamp(q, r);
      if (!own) continue;
      const sp = L[k * 4], x = L[k * 4 + 1], y = L[k * 4 + 2];
      let pic = sp.c, pw = sp.c.width, ph = sp.c.height;
      if (r.mk && !whole) { const o = this.open(x, y, sp.w, sp.h); o.drawImage(sp.c, x, y, sp.w, sp.h); drawMarks(o, r.mk, x, y, sp, this.ctx.time, r.e.id, !!this.ctx.reduceMotion); pic = this.cutC; pw = this.cutW; ph = this.cutH; }
      q.globalCompositeOperation = 'source-over'; q.globalAlpha = A[k] / top;
      q.drawImage(pic, 0, 0, pw, ph, x, y, sp.w, sp.h);
      if (r.mk && whole) drawMarks(q, r.mk, x, y, sp, this.ctx.time, r.e.id, !!this.ctx.reduceMotion);
      q.globalCompositeOperation = 'destination-out'; q.globalAlpha = 1;
      for (let ty = by0; ty <= by1; ty++) for (let tx = bx0; tx <= bx1; tx++) M[ty * tw + tx] = 1;
    }
    g.globalAlpha = top;
    g.drawImage(c, 0, 0, cw, ch, x0, y0, tw * T, th * T);
    g.globalAlpha = 1;
  }

  /** The same over a fog of strength a (0-1, weather.js veil): the people and foes in view come forward out of the mist. */
  drawOverVeil(g, a) {
    const L = this.lit;
    let n = 0;
    for (let k = 0; k < L.length; k += 4) { this.str[k >> 2] = L[k + 3] >= 0 ? Math.min(0.7, a * 1.8) : 0; if (L[k + 3] >= 0) n++; }
    this.redraw(g, n);
  }

  /**
   * Strategic view (zoom < strategicZoom): constant-size pips after the darkness (12.4). A colonist
   * pip is a 20 pt disc with its role glyph, a mood ring, a job badge (colour of the job) and a
   * draft badge; a foe is a red pip. (ox, oy) is the screen offset of world (0, 0) so pipAt can hit
   * test in screen space (44 pt hit area).
   */
  drawPips(g, ctx, z, ox = 0, oy = 0) {
    const P = this.pips, k = 1 / z, rr = (this.cfg.pipPt / 2) * k;
    if (this.pipXY.length < (P.length / 3) * 4) this.pipXY = new Float32Array(P.length * 2 + 64);
    const XY = this.pipXY;
    // raid blobs (doc 12.4): the members of a raid that stand together (within BLOB_R of a cluster's
    // first member) merge into one red hull with a count; a lone hostile stays a red pip
    const merged = ctx.kit && ctx.kit.drawRaidBlob ? this.clusterFoes(P, ctx.alpha) : 0;
    if (merged) this.drawBlobs(g, ctx, z);
    let n = 0;
    for (let i = 0; i < P.length; i += 3) {
      const e = P[i], m = P[i + 1], foe = P[i + 2] >= 1;
      const x = lerp(m.px, m.x, ctx.alpha), y = lerp(m.py, m.y, ctx.alpha);
      XY[n * 4] = ox + x * z; XY[n * 4 + 1] = oy + y * z; XY[n * 4 + 2] = P[i + 2]; XY[n * 4 + 3] = e.id; n++;
      if (foe && merged && this.inBlob[i / 3]) continue; // drawn as part of its blob (still hit-testable)
      if (ctx.kit && ctx.kit.pipSprite) { // D's pixel pips, drawn in screen space on whole device pixels (2 css px per pip pixel)
        const o = PIP_OPT; o.kind = foe ? 'foe' : 'colonist'; o.mood = foe ? 0 : (e.mood | 0) / FIX; o.role = (e.role && e.role[0]) || 'generalist';
        o.drafted = !!e.drafted; o.job = !foe && !!(e.job && e.job.type !== 'idle'); o.alert = !foe && !!(e.hp && e.hp.down);
        const sp = ctx.kit.pipSprite(o), dpr = ctx.dpr || 1, pw = sp.c.width * 2, ph = sp.c.height * 2;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        const sm = g.imageSmoothingEnabled; g.imageSmoothingEnabled = false;
        g.drawImage(sp.c, Math.round((XY[(n - 1) * 4] - pw / 2) * dpr) / dpr, Math.round((XY[(n - 1) * 4 + 1] - ph / 2) * dpr) / dpr, pw, ph);
        g.imageSmoothingEnabled = sm;
        g.setTransform(z * (ctx.dpr || 1), 0, 0, z * (ctx.dpr || 1), ox * (ctx.dpr || 1), oy * (ctx.dpr || 1));
        continue;
      }
      g.fillStyle = 'rgba(10,8,6,0.6)'; g.beginPath(); g.arc(x, y + 1.5 * k, rr + 2.5 * k, 0, TAU); g.fill();
      g.fillStyle = foe ? '#c8506a' : e.drafted ? '#d8835a' : '#e8c06a'; g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill();
      if (foe) { g.strokeStyle = '#ffd0d8'; g.lineWidth = 2 * k; g.beginPath(); g.arc(x, y, rr - 1 * k, 0, TAU); g.stroke(); continue; }
      // mood ring: the share of the circle is the mood; colour by band
      const mood = Math.max(0, Math.min(100, (e.mood | 0) / FIX));
      g.lineWidth = 2.5 * k;
      g.strokeStyle = 'rgba(30,22,16,0.7)'; g.beginPath(); g.arc(x, y, rr + 1 * k, 0, TAU); g.stroke();
      g.strokeStyle = mood < 25 ? '#e8504a' : mood < 40 ? '#e8b040' : '#7ad06a';
      g.beginPath(); g.arc(x, y, rr + 1 * k, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0.04, mood / 100)); g.stroke();
      this.roleGlyph(g, x, y, k, ROLE_GLYPH[e.role && e.role[0]] || 0);
      const jt = e.job && e.job.type;
      if (jt && JOB_COL[jt] !== null) { g.fillStyle = JOB_COL[jt] || '#d8d0c0'; g.strokeStyle = 'rgba(20,14,10,0.9)'; g.lineWidth = 1.2 * k; g.beginPath(); g.arc(x + rr * 0.8, y - rr * 0.8, 4 * k, 0, TAU); g.fill(); g.stroke(); }
      if (e.drafted) { g.fillStyle = '#c83a3a'; g.strokeStyle = '#fff0e0'; g.lineWidth = 1.2 * k; g.beginPath(); g.moveTo(x - rr * 0.8 - 4 * k, y - rr * 0.8 - 4 * k); g.lineTo(x - rr * 0.8 + 4 * k, y - rr * 0.8 - 4 * k); g.lineTo(x - rr * 0.8, y - rr * 0.8 + 5 * k); g.closePath(); g.fill(); g.stroke(); }
    }
    this.pipN = n;
  }
  /**
   * Group the queued foe pips into raid blobs and draw them (world transform). A foe joins the first
   * cluster of its raid whose seed member is within BLOB_R; clusters of BLOB_MIN or more are drawn as a
   * blob and their members' pips are skipped (inBlob). Returns the number of blobs drawn. Reuses its
   * scratch arrays (no allocation once warm).
   */
  clusterFoes(P, alpha) {
    const nP = P.length / 3;
    if (!this.inBlob || this.inBlob.length < nP) this.inBlob = new Uint8Array(nP + 32);
    this.inBlob.fill(0, 0, nP);
    const C = this.clu; let nc = 0;
    for (let i = 0; i < P.length; i += 3) {
      if (P[i + 2] !== 1) continue;
      const e = P[i], m = P[i + 1], x = lerp(m.px, m.x, alpha), y = lerp(m.py, m.y, alpha), raid = e.raid ?? -1;
      let c = null;
      for (let j = 0; j < nc; j++) { const q = C[j]; if (q.raid === raid && (q.x - x) * (q.x - x) + (q.y - y) * (q.y - y) <= BLOB_R * BLOB_R) { c = q; break; } }
      if (!c) { c = C[nc] || (C[nc] = { raid: 0, x: 0, y: 0, pts: [], idx: [] }); nc++; c.raid = raid; c.x = x; c.y = y; c.pts.length = 0; c.idx.length = 0; }
      c.pts.push(x, y); c.idx.push(i / 3);
    }
    this.cluN = nc;
    this.blobN = 0;
    return nc;
  }
  /** Draw the raid blobs found by clusterFoes (world transform; z the zoom). */
  drawBlobs(g, ctx, z) {
    const K = ctx.kit; this.blobN = 0;
    if (!K || !K.drawRaidBlob) return;
    for (let j = 0; j < this.cluN; j++) {
      const c = this.clu[j];
      if (c.idx.length < BLOB_MIN) continue;
      for (const i of c.idx) this.inBlob[i] = 1;
      K.drawRaidBlob(g, c.pts, z, c.idx.length);
      this.blobN++;
    }
  }
  /** Role glyphs drawn in ink inside the pip: 0 generalist (figure), 1 miner (pick), 2 builder (hammer), 3 crafter (saw), 4 hauler (crate). */
  roleGlyph(g, x, y, k, kind) {
    g.strokeStyle = '#3a2a1a'; g.fillStyle = '#3a2a1a'; g.lineWidth = 2 * k; g.lineCap = 'round';
    g.beginPath();
    if (kind === 1) { g.moveTo(x - 4 * k, y + 5 * k); g.lineTo(x + 3 * k, y - 3 * k); g.moveTo(x - 1 * k, y - 6 * k); g.quadraticCurveTo(x + 5 * k, y - 6 * k, x + 7 * k, y); g.stroke(); }
    else if (kind === 2) { g.moveTo(x - 4 * k, y + 5 * k); g.lineTo(x + 2 * k, y - 2 * k); g.stroke(); g.fillRect(x - 1 * k, y - 7 * k, 8 * k, 5 * k); }
    else if (kind === 3) { g.moveTo(x - 6 * k, y + 2 * k); g.lineTo(x + 6 * k, y - 2 * k); g.lineTo(x + 6 * k, y + 2 * k); g.lineTo(x - 6 * k, y + 4 * k); g.closePath(); g.fill(); g.fillRect(x + 5 * k, y - 4 * k, 3 * k, 8 * k); }
    else if (kind === 4) { g.strokeRect(x - 5 * k, y - 4 * k, 10 * k, 9 * k); g.moveTo(x - 5 * k, y); g.lineTo(x + 5 * k, y); g.stroke(); }
    else { g.arc(x, y - 3 * k, 3 * k, 0, TAU); g.fill(); g.fillRect(x - 4 * k, y + 1.5 * k, 8 * k, 4 * k); }
    g.lineCap = 'butt';
  }
  /** Hit test of the pips drawn last frame (screen CSS px): nearest within the 44 pt hit area. */
  pipAt(sx, sy) {
    const XY = this.pipXY, r = this.cfg.pipHitPt / 2;
    let best = -1, bd = r * r;
    for (let i = 0; i < this.pipN; i++) {
      const dx = XY[i * 4] - sx, dy = XY[i * 4 + 1] - sy, d = dx * dx + dy * dy;
      if (d <= bd) { bd = d; best = i; }
    }
    if (best < 0) return null;
    const k = XY[best * 4 + 2];
    return { kind: k === 2 ? 'animal' : k ? 'foe' : 'colonist', id: XY[best * 4 + 3] };
  }
}
