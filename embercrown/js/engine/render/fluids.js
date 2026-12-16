// Fluid render (Stage Z3.4; EMBERCROWN-FORTRESS.md 2.8 Z3): water and ember voxels of the view level drawn over
// the terrain from the `fluid` layer (bits 0-2 depth, bit 3 ember). Render-only: reads s.L.fluid, writes
// nothing the sim reads. Pixel art: whole-tile fills in four water bands by depth plus a 2 px rim line on the
// deep ones, ember in two bands with a slow flicker (still under reduce-motion). No allocation per frame.
//   installFluidRender(renderer)  adds the draw hook to BUS.draw.world (idempotent); the hook reads
//                                 renderer.viewZ, so it draws the level the player is looking at. It also installs
//                                 the W5.6 glow layer (glow.js: smoke, steam, breath, shafts, windows, aurora, ember
//                                 glow) as renderer.glow, so js/ui/shell.js needs no change.
// W5.6 (EMBERCROWN-WORLD.md 6.5 "Steam", "Ember glow"): the same loop lists the hot spots of the view, which the glow
// layer reads in the same frame: layer.steam (plane indexes of water touching ember or magma, at most STEAM_MAX) and
// layer.halo (magma edge tiles on a 1-in-3 lattice, at most HALO_MAX); layer.magma counts the magma tiles in view.
// Track WATER (v0.7): layer.fx (waterfx.js) adds current streaks, wet edges and rings on the water tiles, a falling sheet on
// every level a fall passes and a foam pool where it lands, fountain jets, the sim's mist as a haze, and splashes; it
// honours Reduce motion (layer.calm) and Battery saver (layer.saver). Its counters (fx.falls, fx.foam, ...) are per frame.

import { TILE, W, H, D, PLANE, TER } from '../../game/core/grid.js';
import { BUS } from '../../game/core/bus.js';
import { installGlow } from './glow.js';
import { WaterFx, FX_HOLE_T, FX_SOLID_T } from './waterfx.js';
import { fluids2On } from '../../game/world/fluids.js';
import { flowDirAt } from '../../game/world/fluids2.js';

// original palette: river slate blues and ember reds
const WATER = ['rgba(0,0,0,0)', 'rgba(70,120,170,0.35)', 'rgba(62,110,164,0.45)', 'rgba(54,98,156,0.55)', 'rgba(40,78,138,0.68)',
  'rgba(34,68,126,0.74)', 'rgba(28,58,114,0.80)', 'rgba(22,48,100,0.86)'];
const RIM = 'rgba(150,190,220,0.55)';
const EMBER = ['rgba(196,72,24,0.85)', 'rgba(232,120,40,0.90)'];

// v0.9 FLU (FLUIDS2): seven clearly stepped water bands (a film is a pale sheen, 4+ stops walking and reads as deep,
// 7 is full and takes a dark inner rim), and magma in three bands by depth with a slow glow pulse (held still under
// Reduce motion) and fixed dark crust flecks.
const WATER2 = ['rgba(0,0,0,0)', 'rgba(120,170,205,0.30)', 'rgba(92,150,196,0.42)', 'rgba(70,128,184,0.54)', 'rgba(46,96,160,0.68)',
  'rgba(36,80,146,0.76)', 'rgba(28,64,128,0.84)', 'rgba(20,48,108,0.90)'];
const FULL2 = 'rgba(12,30,72,0.55)';
const MAGMA2 = ['rgba(176,60,20,0.88)', 'rgba(214,92,28,0.92)', 'rgba(240,134,40,0.95)'];
const GLOW2 = ['rgba(255,190,90,0.10)', 'rgba(255,190,90,0.18)', 'rgba(255,190,90,0.26)'];
const CRUST2 = 'rgba(60,24,16,0.65)';
const magmaBand = (d) => (d <= 2 ? 0 : d <= 5 ? 1 : 2);
export const STEAM_MAX = 24, HALO_MAX = 48;
// magma at voxel i: the ember bit of the fluid layer, or lava rock
const hotAt = (fl, ter, i) => ((fl[i] & 15) > 8) || ter[i] === TER.LAVA;

export class FluidLayer {
  constructor() {
    this.calm = false; this.saver = false; this.drawn = 0; this.fx = new WaterFx();
    this.steam = new Int32Array(STEAM_MAX); this.nSteam = 0;
    this.halo = new Int32Array(HALO_MAX); this.nHalo = 0; this.magma = 0;
  }
  /** Draw level z's fluid inside view (world px); list the hot spots (steam, magma halos) on the way. */
  draw(g, s, view, z, time = 0) {
    this.drawn = 0; this.nSteam = 0; this.nHalo = 0; this.magma = 0;
    const fl = s && s.L && s.L.fluid, ter = s && s.L && s.L.terrain;
    if (!fl || !ter || D <= 1 || z < 0 || z >= D) return 0;
    const x0 = Math.max(0, Math.floor(view.x0 / TILE)), x1 = Math.min(W - 1, Math.floor(view.x1 / TILE));
    const y0 = Math.max(0, Math.floor(view.y0 / TILE)), y1 = Math.min(H - 1, Math.floor(view.y1 / TILE));
    const base = z * PLANE, flick = this.calm ? 0 : ((time * 2) | 0) & 1, fx = this.fx;
    fx.calm = this.calm; fx.saver = this.saver; fx.reset(); fx.level(z);
    const up = z + 1 < D, occ = s.rt && s.rt.occ, f2 = fluids2On();
    const pulse = this.calm ? 1 : (((time * 1.5) | 0) % 3);
    let n = 0;
    for (let y = y0; y <= y1; y++) {
      const row = base + y * W;
      for (let x = x0; x <= x1; x++) {
        const i = row + x, v = fl[i], d = v & 7, t = ter[i];
        if (!d) {
          if (t === TER.LAVA) this.hot(fl, ter, i, x, y);
          else if (FX_HOLE_T[t]) { if (fx.fallCol(fl, ter, i)) fx.sheet(g, x, y, time); }
          else if (up && !FX_SOLID_T[t] && FX_HOLE_T[ter[i + PLANE]] && fx.fallCol(fl, ter, i + PLANE)) fx.foamAt(g, x, y, time);
          continue;
        }
        if ((v & 8) && f2) {
          const b = magmaBand(d), hh = (x * 73 + y * 151) & 255;
          g.fillStyle = MAGMA2[b]; g.fillRect(x * TILE, y * TILE, TILE, TILE);
          g.fillStyle = GLOW2[(b + pulse + (hh & 1)) % 3]; g.fillRect(x * TILE + 4, y * TILE + 4, TILE - 8, TILE - 8);
          g.fillStyle = CRUST2; g.fillRect(x * TILE + (hh & 15) + 4, y * TILE + ((hh >> 4) & 15) + 6, 6, 3);
          this.hot(fl, ter, i, x, y);
        } else if (v & 8) { g.fillStyle = EMBER[((x + y) & 1) ^ flick]; g.fillRect(x * TILE, y * TILE, TILE, TILE); this.hot(fl, ter, i, x, y); }
        else if (occ && occ[i] >= 0 && fx.inFountain(s, occ[i])) { n++; continue; }   // a fountain's own basin water: waterfx draws its jets
        else if (f2) {
          g.fillStyle = WATER2[d]; g.fillRect(x * TILE, y * TILE, TILE, TILE);
          if (d === 7) { g.fillStyle = FULL2; g.fillRect(x * TILE + 2, y * TILE + 2, TILE - 4, 2); g.fillRect(x * TILE + 2, y * TILE + TILE - 4, TILE - 4, 2); }
          else if (d >= 4) { g.fillStyle = RIM; g.fillRect(x * TILE + 4, y * TILE + ((x * 7 + y * 3) & 15) + 6, TILE - 8, 2); }
          if (this.nSteam < STEAM_MAX && ((x > 0 && hotAt(fl, ter, i - 1)) || (x < W - 1 && hotAt(fl, ter, i + 1)) || (y > 0 && hotAt(fl, ter, i - W)) || (y < H - 1 && hotAt(fl, ter, i + W)))) this.steam[this.nSteam++] = i - base;
          const dir = flowDirAt(s, i);
          if (dir === 4 || (FX_HOLE_T[t] && fx.fallCol(fl, ter, i))) fx.sheet(g, x, y, time);
          else {
            fx.flow(g, fl, ter, i, x, y, d, time, dir);
            if (up && FX_HOLE_T[ter[i + PLANE]] && fx.fallCol(fl, ter, i + PLANE)) fx.foamAt(g, x, y, time);
            fx.watchItem(s, i, x, y, time);
          }
        }
        else {
          g.fillStyle = WATER[d]; g.fillRect(x * TILE, y * TILE, TILE, TILE);
          if (d >= 4) { g.fillStyle = RIM; g.fillRect(x * TILE + 4, y * TILE + ((x * 7 + y * 3) & 15) + 6, TILE - 8, 2); }
          if (this.nSteam < STEAM_MAX && ((x > 0 && hotAt(fl, ter, i - 1)) || (x < W - 1 && hotAt(fl, ter, i + 1)) || (y > 0 && hotAt(fl, ter, i - W)) || (y < H - 1 && hotAt(fl, ter, i + W)))) this.steam[this.nSteam++] = i - base;
          if (FX_HOLE_T[t] && fx.fallCol(fl, ter, i)) fx.sheet(g, x, y, time);
          else {
            fx.flow(g, fl, ter, i, x, y, d, time);
            if (up && FX_HOLE_T[ter[i + PLANE]] && fx.fallCol(fl, ter, i + PLANE)) fx.foamAt(g, x, y, time);
            fx.watchItem(s, i, x, y, time);
          }
        }
        n++;
      }
    }
    fx.drawFountains(g, s, view, z, time);
    fx.drawMist(g, s, view, z, time);
    fx.watchSplashes(s, z, time);
    fx.drawSplashes(g, time);
    this.drawn = n;
    return n;
  }
  /** A magma tile in view: counted; an edge tile on the 1-in-3 lattice takes a bloom halo. */
  hot(fl, ter, i, x, y) {
    this.magma++;
    if (this.nHalo >= HALO_MAX || (x + 2 * y) % 3) return;
    if ((x > 0 && !hotAt(fl, ter, i - 1)) || (x < W - 1 && !hotAt(fl, ter, i + 1)) || (y > 0 && !hotAt(fl, ter, i - W)) || (y < H - 1 && !hotAt(fl, ter, i + W))) this.halo[this.nHalo++] = i % PLANE;
  }
}

/** Add the fluid draw hook for renderer r (once per renderer). */
export function installFluidRender(r) {
  if (!r || r.fluidLayer) return r && r.fluidLayer;
  const layer = new FluidLayer();
  r.fluidLayer = layer;
  const hook = (g, s, view, time) => { layer.calm = !!(r.settings && r.settings.reduceMotion); layer.saver = !!(r.settings && r.settings.batterySaver); layer.draw(g, s, view, r.d3 ? r.viewZ : 0, time); };
  BUS.draw.world.push(hook);
  const glow = installGlow(r, layer);   // W5.6: after the fluid hook, so it reads this frame's hot spots
  layer.unhook = () => { const k = BUS.draw.world.indexOf(hook); if (k >= 0) BUS.draw.world.splice(k, 1); r.fluidLayer = null; if (glow && glow.unhook) glow.unhook(); };
  return layer;
}
