// Fluid render (Stage Z3.4; EMBERCROWN-FORTRESS.md 2.8 Z3): water and ember voxels of the view level drawn over
// the terrain and under the entities (it lay over them, so bridges, furniture and people vanished in it), from the `fluid` layer (bits 0-2 depth, bit 3 ember). Render-only: reads s.L.fluid, writes
// nothing the sim reads. Pixel art: whole-tile fills in four water bands by depth plus a 2 px rim line on the
// deep ones, ember in two bands with a slow flicker (still under reduce-motion). No allocation per frame.
//   layer.draw(g, s, view, z, t)      the water and magma of level z (render/index.js, through layer.under)
//   layer.drawOver(g, s, view, z, t)  what stands over it, after the entities: fountain jets, mist, splashes
//   installFluidRender(renderer)  makes renderer.fluidLayer and hooks drawOver to BUS.draw.world (idempotent); both read
//                                 renderer.viewZ, so they draw the level the player is looking at. It also installs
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
import { paintRipple, paintFoam, paintDeeper, paintMagma, paintCrust } from '../art/ground.js';

// original palette: river slate blues and ember reds
const WATER = ['rgba(0,0,0,0)', 'rgba(70,120,170,0.35)', 'rgba(62,110,164,0.45)', 'rgba(54,98,156,0.55)', 'rgba(40,78,138,0.68)',
  'rgba(34,68,126,0.74)', 'rgba(28,58,114,0.80)', 'rgba(22,48,100,0.86)'];
const RIM = 'rgba(150,190,220,0.55)';
const EMBER = ['rgba(196,72,24,0.85)', 'rgba(232,120,40,0.90)'];

// v0.9 FLU (FLUIDS2): seven clearly stepped water bands in the colours of the drawn river (a film is a pale sheen, 4+ stops
// walking and reads as deep), with the river's low ripples over the deeper ones and foam where dry ground begins; and magma
// in three bands by depth, its bright veins breathing slowly (held still under Reduce motion), with a crust at its edge.
const WATER2 = ['rgba(0,0,0,0)', 'rgba(126,176,188,0.28)', 'rgba(84,144,162,0.44)', 'rgba(57,118,145,0.6)', 'rgba(45,101,130,0.76)',
  'rgba(38,84,114,0.84)', 'rgba(33,72,102,0.9)', 'rgba(30,62,92,0.94)'];
/** What makes water of depth d look like depth e when it is laid over it (e > d): the colour of the deep's ragged edge in the tile beside it. */
const STEP2 = WATER2.map((a, d) => WATER2.map((b, e) => {
  if (e <= d || !d) return '';
  const [r0, g0, b0, a0] = a.match(/[\d.]+/g).map(Number), [r1, g1, b1, a1] = b.match(/[\d.]+/g).map(Number), o = 1 - (1 - a1) / (1 - a0);
  const mix = (u, v) => Math.max(0, Math.min(255, Math.round((a1 * v - (1 - o) * a0 * u) / o)));
  return `rgba(${mix(r0, r1)},${mix(g0, g1)},${mix(b0, b1)},${o.toFixed(3)})`;
}));
const NX = [0, 1, 0, -1], NY = [-1, 0, 1, 0];   // N, E, S, W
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
    const beat = ((time * 1.2) | 0) & 3, pulse = this.calm ? 1 : beat === 3 ? 1 : beat;
    let n = 0;
    for (let y = y0; y <= y1; y++) {
      const row = base + y * W;
      for (let x = x0; x <= x1; x++) {
        const i = row + x, v = fl[i], d = v & 7, t = ter[i];
        if (!d) {
          if (t === TER.LAVA) this.hot(fl, ter, i, x, y);
          else if (FX_HOLE_T[t]) { if (fx.fallCol(fl, ter, i)) fx.sheet(g, x, y, time, fl, ter, i); }
          else if (up && !FX_SOLID_T[t] && FX_HOLE_T[ter[i + PLANE]] && fx.fallCol(fl, ter, i + PLANE)) fx.foamAt(g, fl, ter, i, x, y, time);
          continue;
        }
        if ((v & 8) && f2) {
          paintMagma(g, x, y, magmaBand(d), pulse);
          for (let k = 0; k < 4; k++) { const u = x + NX[k], q = y + NY[k]; if (u >= 0 && q >= 0 && u < W && q < H && !hotAt(fl, ter, base + q * W + u)) paintCrust(g, x, y, k); }
          this.hot(fl, ter, i, x, y);
        } else if (v & 8) { g.fillStyle = EMBER[((x + y) & 1) ^ flick]; g.fillRect(x * TILE, y * TILE, TILE, TILE); this.hot(fl, ter, i, x, y); }
        else if (occ && occ[i] >= 0 && fx.inFountain(s, occ[i])) { n++; continue; }   // a fountain's own basin water: waterfx draws its jets
        else if (f2) {
          g.fillStyle = WATER2[d]; g.fillRect(x * TILE, y * TILE, TILE, TILE);
          for (let k = 0; k < 4; k++) { const u = x + NX[k], q = y + NY[k], e = u >= 0 && q >= 0 && u < W && q < H ? fl[base + q * W + u] & 15 : 0; if (e > d && e < 8) paintDeeper(g, x, y, k, d * 8 + e, STEP2[d][e]); }
          if (d >= 3) paintRipple(g, x, y);
          for (let k = 0; k < 4; k++) { const u = x + NX[k], q = y + NY[k], j = base + q * W + u; if (u >= 0 && q >= 0 && u < W && q < H && !(fl[j] & 7) && !FX_SOLID_T[ter[j]] && !FX_HOLE_T[ter[j]] && ter[j] !== TER.SHALLOW && ter[j] !== TER.DEEP) paintFoam(g, x, y, k); }
          if (this.nSteam < STEAM_MAX && ((x > 0 && hotAt(fl, ter, i - 1)) || (x < W - 1 && hotAt(fl, ter, i + 1)) || (y > 0 && hotAt(fl, ter, i - W)) || (y < H - 1 && hotAt(fl, ter, i + W)))) this.steam[this.nSteam++] = i - base;
          const dir = flowDirAt(s, i);
          if (dir === 4 || (FX_HOLE_T[t] && fx.fallCol(fl, ter, i))) fx.sheet(g, x, y, time, fl, ter, i);
          else {
            fx.flow(g, fl, ter, i, x, y, d, time, dir);
            if (up && FX_HOLE_T[ter[i + PLANE]] && fx.fallCol(fl, ter, i + PLANE)) fx.foamAt(g, fl, ter, i, x, y, time);
            fx.watchItem(s, i, x, y, time);
          }
        }
        else {
          g.fillStyle = WATER[d]; g.fillRect(x * TILE, y * TILE, TILE, TILE);
          if (d >= 4) { g.fillStyle = RIM; g.fillRect(x * TILE + 4, y * TILE + ((x * 7 + y * 3) & 15) + 6, TILE - 8, 2); }
          if (this.nSteam < STEAM_MAX && ((x > 0 && hotAt(fl, ter, i - 1)) || (x < W - 1 && hotAt(fl, ter, i + 1)) || (y > 0 && hotAt(fl, ter, i - W)) || (y < H - 1 && hotAt(fl, ter, i + W)))) this.steam[this.nSteam++] = i - base;
          if (FX_HOLE_T[t] && fx.fallCol(fl, ter, i)) fx.sheet(g, x, y, time, fl, ter, i);
          else {
            fx.flow(g, fl, ter, i, x, y, d, time);
            if (up && FX_HOLE_T[ter[i + PLANE]] && fx.fallCol(fl, ter, i + PLANE)) fx.foamAt(g, fl, ter, i, x, y, time);
            fx.watchItem(s, i, x, y, time);
          }
        }
        n++;
      }
    }
    this.drawn = n;
    return n;
  }
  /** After the entities: the jets of running fountains, the mist, and splashes. */
  drawOver(g, s, view, z, time = 0) {
    const fx = this.fx, fl = s && s.L && s.L.fluid;
    if (!fl || D <= 1 || z < 0 || z >= D) return;
    fx.drawFountains(g, s, view, z, time);
    fx.drawMist(g, s, view, z, time);
    fx.watchSplashes(s, z, time);
    fx.drawSplashes(g, time);
  }
  /** A magma tile in view: counted; an edge tile on the 1-in-3 lattice takes a bloom halo. */
  hot(fl, ter, i, x, y) {
    this.magma++;
    if (this.nHalo >= HALO_MAX || (x + 2 * y) % 3) return;
    if ((x > 0 && !hotAt(fl, ter, i - 1)) || (x < W - 1 && !hotAt(fl, ter, i + 1)) || (y > 0 && !hotAt(fl, ter, i - W)) || (y < H - 1 && !hotAt(fl, ter, i + W))) this.halo[this.nHalo++] = i % PLANE;
  }
}

/** Give renderer r its fluid layer (once per renderer): layer.under is called before the entities, the hook after them. */
export function installFluidRender(r) {
  if (!r || r.fluidLayer) return r && r.fluidLayer;
  const layer = new FluidLayer();
  r.fluidLayer = layer;
  const level = () => (r.d3 ? r.viewZ : 0);
  layer.under = (g, s, view, time) => { layer.calm = !!(r.settings && r.settings.reduceMotion); layer.saver = !!(r.settings && r.settings.batterySaver); layer.draw(g, s, view, level(), time); };
  const hook = (g, s, view, time) => layer.drawOver(g, s, view, level(), time);
  BUS.draw.world.push(hook);
  const glow = installGlow(r, layer);   // W5.6: after the fluid hook, so it reads this frame's hot spots
  layer.unhook = () => { const k = BUS.draw.world.indexOf(hook); if (k >= 0) BUS.draw.world.splice(k, 1); r.fluidLayer = null; if (glow && glow.unhook) glow.unhook(); };
  return layer;
}
