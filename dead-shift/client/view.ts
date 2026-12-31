// Draws the station: floors, walls, things, people, light, and the dark beyond sight.
import { KINDS } from './beasts.ts';
import 'pixi.js/unsafe-eval';
import { Application, Container, Graphics, RenderTexture, Sprite, Texture, TilingSprite } from 'pixi.js';
import { PROTOS } from '../sim/content.ts';
import type { Proto, SpriteLayer } from '../sim/content.ts';
import { S } from '../sim/wire.ts';
import { MAP, fabric, floorAt, inside, wallAt } from './state.ts';
import { ALLPIPE, FITTING, dirOf, mouthsOf } from '../sim/map.ts';
import { drawMouths, drawPipes } from './plumbing.ts';
import type { Fit } from './plumbing.ts';
import type { Person, State, Thing } from './state.ts';
import { cutOf, frameAt, reupload, strip, texture, trimmed } from './atlas.ts';
import type { Strip } from './atlas.ts';
import { Lamp, Shade, sweep } from './sight.ts';
import extras from '../content/sprites.json' with { type: 'json' };

const SMOOTH = extras.smooth as unknown as Record<string, [string, string]>;
const U = 1 / 32; // one source pixel, in tiles
const CHUNK = 9;

// ---- walls and tables that join up ---------------------------------------------
type Same = (dx: number, dy: number) => 0 | 1 | 2; // 0 different, 1 same, 2 a different thing that walls still meet
const CORNERS = [ // quadrant order SE, NE, NW, SW with the art's direction index and its three neighbours
  { dir: 0, n: [[0, 1], [1, 1], [1, 0]] }, { dir: 2, n: [[1, 0], [1, -1], [0, -1]] },
  { dir: 1, n: [[0, -1], [-1, -1], [-1, 0]] }, { dir: 3, n: [[-1, 0], [-1, 1], [0, 1]] },
];
function cornerState(same: Same, n: number[][], cardinal: boolean): number {
  const [a, d, b] = n.map(([x, y]) => same(x, y));
  if (!cardinal) return (a === 1 ? 1 : 0) | (d === 1 ? 2 : 0) | (b === 1 ? 4 : 0);
  const c = (a === 1 ? 1 : 0) | (b === 1 ? 2 : 0), all = (a ? 1 : 0) | (b ? 2 : 0);
  if (all < 3) return all !== c ? all + 2 : c;
  if (c === 3) return d === 1 ? 6 : d === 2 ? 7 : 5;
  return d ? c + 11 : c + 8;
}
function smooth(into: Container, id: string, tx: number, ty: number, same: Same, z?: number) {
  const [rsi, base] = SMOOTH[id], cardinal = strip(`${rsi}#${base}13`) !== null || strip(`${rsi}#${base}8`) !== null;
  for (const c of CORNERS) {
    let s = strip(`${rsi}#${base}${cornerState(same, c.n, cardinal)}`);
    if (!s) s = strip(`${rsi}#${base}0`);
    if (!s) continue;
    const sp = new Sprite(texture(cutOf(s, c.dir, 0), s));
    sp.scale.set(U); sp.position.set(tx, ty); if (z != null) sp.zIndex = z;
    into.addChild(sp);
  }
}

// ---- drawing order ----------------------------------------------------------------
const DEPTH: Record<string, number> = { FloorTiles: 1, Puddles: 1.5, FloorObjects: 2, HighFloorObjects: 3, Walls: 4, WallTops: 5, Objects: 6, SmallObjects: 7, WallMountedItems: 8, LargeObjects: 9, Items: 10, Mobs: 12, OverMobs: 13, Doors: 14, Overdoors: 15, Ghosts: 16, Effects: 17 };
const depthOf = (d: Proto) => DEPTH[d.depth ?? ''] ?? (d.door ? DEPTH.Doors : d.item ? DEPTH.Items : DEPTH.Objects);

const PARTS = 'Mobs/Species/Human/parts.rsi';
const WEAR: [string, string][] = [['jumpsuit', 'INNERCLOTHING'], ['gloves', 'HAND'], ['shoes', 'FEET'], ['ears', 'EARS'], ['outer', 'OUTERCLOTHING'], ['eyes', 'EYES'], ['belt', 'BELT'], ['id', 'IDCARD'], ['neck', 'NECK'], ['back', 'BACKPACK']];
const HEAD: [string, string][] = [['mask', 'MASK'], ['head', 'HELMET']];

/** Which pictures make up each part of a body. */
const PIECES: Record<string, string[]> = { armR: ['r_arm', 'r_hand'], armL: ['l_arm', 'l_hand'], legR: ['r_leg', 'r_foot'], legL: ['l_leg', 'l_foot'] }, STEEL = '#8794a6';
export interface Layer { /** Cut away where these parts of the body would be. */ off?: string[]; key: string; color?: string; ox?: number; oy?: number; glow?: boolean }
function worn(p: string, slot: string, place: string): Layer[] {
  const def = PROTOS[p], c = def?.clothing; if (!c) return [];
  const v = c.visuals?.[slot === 'jumpsuit' ? 'jumpsuit' : slot === 'outer' ? 'outerClothing' : slot] as { state?: string; sprite?: string; color?: string; offset?: string }[] | undefined;
  if (v) return v.map((l) => { const [ox, oy] = (l.offset ?? '0,0').split(',').map(Number); return { key: `${l.sprite ?? c.sprite}#${l.state}`, color: l.color, ox, oy: -oy }; }).filter((l) => strip(l.key));
  const pre = c.prefix ? `${c.prefix}-` : '';
  const key = [`${c.sprite}#${c.state ?? `${pre}equipped-${place}`}`, `${c.sprite}#equipped-${place}`].find((k) => strip(k));
  return key ? [{ key, color: def.tint }] : [];
}
/** Every picture that makes up a person, bottom to top. Also used for the portrait on the join screen. */
export function personLayers(e: Person): Layer[] {
  if (e.as) return (PROTOS[e.as]?.sprite ?? []).filter((l) => l.state && !/Door|Lock|Weld|Panel|effect/i.test(l.key ?? '')).map((l) => ({ key: `${l.rsi}#${l.state}`, glow: !!l.glow }));
  if (e.bt) { const k = KINDS[e.bt]; if (!k) return []; return (e.d === 2 && k.deadPics.length ? k.deadPics : k.pics).map(([key, glow]) => ({ key, glow: !!glow, ...(e.tc && !glow && { color: e.tc }) })); }
  if (e.sx) return [{ key: `${e.sx}#base` }];
  if (e.c === 'ai') return [{ key: 'Mobs/Silicon/station_ai.rsi#base' }, { key: `Mobs/Silicon/station_ai.rsi#${e.d === 1 ? 'ai_dead' : e.d ? 'ai_unpowered' : 'ai'}`, glow: !e.d }];
  if (e.c) { const k = `Mobs/Silicon/Chassis/${e.c}.rsi#${e.c}`, worn = e.wn ? (e.c === 'robot' ? 'Mobs/Silicon/Chassis/robot.rsi#derelict' : `${k}_derelict`) : ''; return [{ key: worn || k }, ...(e.d ? [] : [{ key: e.c === 'robot' && worn ? `${worn}_e` : `${k}_e`, glow: true }])]; }
  const l = e.l, sex = l.body, out: Layer[] = [];
  if (e.bn) { for (const p of ['torso_m', 'head_m', 'r_arm', 'l_arm', 'r_leg', 'l_leg', 'l_foot', 'r_foot', 'l_hand', 'r_hand']) out.push({ key: `Mobs/Species/Skeleton/parts.rsi#${strip(`Mobs/Species/Skeleton/parts.rsi#${p}`) ? p : p.replace('_m', '')}` }); }
  const lost = e.ls ?? [], iron = e.ir ?? [], bare = lost.flatMap((k) => PIECES[k] ?? []), metal = iron.flatMap((k) => PIECES[k] ?? []), noHead = lost.includes('head');
  if (!e.bn) for (const p of [`torso_${sex}`, ...(noHead ? [] : [`head_${sex}`]), 'r_arm', 'l_arm', 'r_leg', 'l_leg', 'l_foot', 'r_foot', 'l_hand', 'r_hand']) if (!bare.includes(p)) out.push({ key: `${PARTS}#${p}`, color: metal.includes(p) ? STEEL : l.skin });
  if (!e.bn && !noHead) out.push({ key: 'Mobs/Customization/eyes.rsi#eyes', color: e.mk ? (e.mk === 'heretic' ? '#7fffd0' : '#ff2424') : l.eyes, ...(e.mk && { glow: true }) });
  for (const [slot, place] of WEAR) if (e.w[slot]) out.push(...worn(e.w[slot], slot, place).map((q) => (bare.length && /jumpsuit|gloves|shoes|outer/.test(slot) ? { ...q, off: bare } : q)));
  if (l.beard && !noHead) out.push({ key: `Mobs/Customization/human_facial_hair.rsi#${l.beard}`, color: l.hairColor });
  if (l.hair && !noHead) out.push({ key: `Mobs/Customization/human_hair.rsi#${l.hair}`, color: l.hairColor });
  for (const [slot, place] of HEAD) if (e.w[slot]) out.push(...worn(e.w[slot], slot, place));
  // SS14: the active hand is not marked. The right hand is drawn first.
  e.h.forEach((h, i) => {
    if (!h) return;
    const def = PROTOS[h[0]], rsi = def?.item?.sprite ?? def?.sprite[0]?.rsi; if (!rsi) return;
    const side = i === 0 ? 'right' : 'left', pre = def.item?.heldPrefix ? `${def.item.heldPrefix}-` : '';
    const key = [`${rsi}#${pre}inhand-${side}`, `${rsi}#inhand-${side}`].find((k) => strip(k));
    if (key) out.push({ key, color: def.tint });
  });
  return out;
}

interface Pic { off?: string[]; sp: Sprite; s: Strip; glow: boolean; key?: string; cut: number; ox: number; oy: number }
class Actor {
  /** Rings that turn, and how far out it reaches past its own tile. */ rings: Container[] = []; reach = 0;
  box = new Container(); glow = new Container(); pics: Pic[] = []; ver = -1; state = -1; dir = -1; z: number; spin = 0; lamp?: Lamp; bob = 0; at: [number, number] = [0, 0]; anim = false; alpha = 0;
  constructor(t: Thing) { this.z = t.human ? DEPTH.Mobs : depthOf(t.def); this.box.eventMode = 'none'; }
  clear() { for (const p of this.pics) p.sp.destroy(); this.pics = []; }
}

export class View {
  app = new Application();
  world = new Container(); private floors = new Container(); private things = new Container({ sortableChildren: true }); private lights = new Container(); private bright = new Container({ sortableChildren: true });
  private marks = new Container();
  private stars!: TilingSprite; private lightTex!: RenderTexture; private lightPic!: Sprite; private shade = new Shade();
  private chunks: { c: Container; x: number; y: number; pipes?: Graphics }[] = []; private doorTiles = new Set<number>();
  private air = new Container(); private flames = new Container();
  private clouds = new Map<number, { sp: Sprite; v: number }[]>(); private lunges = new Map<number, { t: number; a: number; hit: number }>(); private fx: { t: number; life: number; g: Container; step: (f: number, dt: number) => boolean | void }[] = [];
  private actors = new Map<number, Actor>();
  private lampPool: Lamp[] = [];
  private selfLamp = new Lamp();
  /** On a desktop: how wide the column beside the station is, and how far the wheel has gone in. */
  column = 0; zoom = 1;
  scale = 40; cx = 0; cy = 0; shiftY = 0; shiftX = 0; private sx = 0; private sy = 0;
  /** For the station editor: bright and flat, at whatever size it asks for. */
  plain = false;
  lampVer = -1; menu = false; private glowPics = new Map<Sprite, Sprite>();
  reduce = false;

  async start(host: HTMLElement) {
    await this.app.init({ backgroundColor: 0x05070a, antialias: false, resolution: Math.min(devicePixelRatio || 1, 2), autoDensity: true, resizeTo: host, preference: 'webgl', powerPreference: 'low-power', autoStart: false, sharedTicker: false });
    this.app.ticker.stop();
    host.prepend(this.app.canvas);
    this.app.canvas.addEventListener('webglcontextrestored', reupload);
    this.stars = new TilingSprite({ texture: starfield(), width: 10, height: 10 });
    this.lightTex = RenderTexture.create({ width: 64, height: 64, scaleMode: 'linear' });
    this.lightPic = new Sprite(this.lightTex); this.lightPic.blendMode = 'multiply';
    this.world.addChild(this.floors, this.under, this.things, this.air);
    this.app.stage.addChild(this.stars, this.world, this.lightPic, this.bright, this.flames, this.shade.mesh, this.veil, this.marks);
    this.shade.mesh.tint = 0x05070a; this.shade.mesh.alpha = 0.9;
    this.buildStation();
    this.resize();
    addEventListener('resize', () => this.resize());
  }
  get canvas() { return this.app.canvas; }

  resize() {
    this.app.resize();
    const { width: w, height: h } = this.app.screen;
    // About nine tiles across the short side, and never more than twenty-three down the long one.
    const r = this.app.renderer.resolution; // whole screen pixels per tile, or seams show between tiles
    // A desktop sees fifteen tiles down, and no further across than anybody can see.
    this.scale = Math.round((this.column ? Math.max(h / 15, (w - this.column) / 23, 26) * this.zoom : Math.max(Math.min(w, h) / 9.4, Math.max(w, h) / 23, 26)) * r) / r;
    this.stars.width = w; this.stars.height = h;
    const k = 7; // light is drawn small and stretched, which also softens it
    const old = this.lightTex;
    this.lightTex = RenderTexture.create({ width: Math.ceil(w / this.scale) * k + k * 2, height: Math.ceil(h / this.scale) * k + k * 2, scaleMode: 'linear' });
    this.lightPic.texture = this.lightTex; old.destroy(true);
  }

  /** Another station has been loaded: throw the old picture away. */
  redoors() { const old = this.doorTiles; this.doorTiles = new Set(); for (const e of MAP.entities) if (PROTOS[e.p]?.door) this.doorTiles.add(e.y * MAP.w + e.x); const out: number[] = []; for (const k of old) if (!this.doorTiles.has(k)) out.push(k); for (const k of this.doorTiles) if (!old.has(k)) out.push(k); return out; }
  station() { for (const c of this.chunks) c.c.destroy({ children: true }); this.chunks.length = 0; this.tables.clear(); this.fits.clear(); this.fitAt.clear(); this.lampVer = -1; this.buildStation(); }
  /** Floors and walls are drawn in blocks, and a block is redrawn only when something in it changes. */
  private buildStation() {
    this.doorTiles.clear();
    for (const e of MAP.entities) if (PROTOS[e.p]?.door) this.doorTiles.add(e.y * MAP.w + e.x);
    for (let y = 0; y < MAP.h; y += CHUNK) for (let x = 0; x < MAP.w; x += CHUNK) { const c = new Container(); this.floors.addChild(c); this.chunks.push({ c, x, y }); }
    this.chunks.forEach((_, i) => this.buildChunk(i));
  }
  private buildChunk(i: number) {
    const { c, x: x0, y: y0 } = this.chunks[i], base = new Container(), pipes = new Graphics(), wires = new Container(), top = new Container(), W = MAP.w;
    for (const o of c.removeChildren()) o.destroy({ children: true }); c.addChild(base, pipes, wires, top); this.chunks[i].pipes = pipes; this.paintPipes(i);
    const id = (tx: number, ty: number) => (inside(tx, ty) ? MAP.walls[fabric.wall[ty * W + tx] - 1] ?? '' : '');
    const put = (into: Container, key: string, tx: number, ty: number, alpha = 1, frame = 0) => { const s = strip(key); if (!s) return; const sp = new Sprite(texture(cutOf(s, 0, frame), s)); sp.scale.set(U); sp.position.set(tx, ty); sp.alpha = alpha; into.addChild(sp); };
    for (let ty = y0; ty < Math.min(MAP.h, y0 + CHUNK); ty++) for (let tx = x0; tx < Math.min(W, x0 + CHUNK); tx++) {
      const k = ty * W + tx, f = floorAt(tx, ty), w = id(tx, ty); if (!f && !w) continue;
      const floor = MAP.floors[f - 1], s = f ? strip(`tile#${floor}`) : null; if (s) put(base, `tile#${floor}`, tx, ty, 1, (tx * 7 + ty * 13) % s.frames);
      // Cables, like pipes, show wherever the floor tile is missing.
      if (/^Plating|^Lattice/.test(floor ?? '') && fabric.under[k] && wallAt(tx, ty) !== 1) {
        const joins = (bit: number) => (fabric.under[k - W] & bit ? 1 : 0) | (fabric.under[k + W] & bit ? 2 : 0) | (fabric.under[k + 1] & bit ? 4 : 0) | (fabric.under[k - 1] & bit ? 8 : 0);
        for (const [bit, n] of [[1, 'hv'], [2, 'mv'], [4, 'lv']] as [number, string][]) if (fabric.under[k] & bit) put(wires, `Structures/Power/Cables/${n}_cable.rsi#${n}cable_${joins(bit)}`, tx, ty);
      }
      if (!w || w === 'Void') continue; // the strip the shuttle waits on is walled off with nothing at all
      if (w === 'Girder') { put(top, 'Structures/Walls/solid.rsi#wall_girder', tx, ty); continue; }
      if (w === 'ReinforcedGirder') { put(top, 'Structures/Walls/solid-reinforced.rsi#reinforced_wall_girder', tx, ty); continue; }
      if (w === 'GrilleBroken') { put(top, 'Structures/Walls/grille.rsi#broken', tx, ty); continue; }
      const win = wallAt(tx, ty) === 2, mine = wallAt(tx, ty);
      const same: Same = (dx, dy) => { const o = id(tx + dx, ty + dy), n = wallAt(tx + dx, ty + dy); if (/Girder/.test(o)) return 0; return n === mine && (mine !== 1 || !!o) ? 1 : mine === 1 && (n || this.doorTiles.has((ty + dy) * W + tx + dx)) ? 2 : 0; };
      if (win && fabric.grille[k] === 1) smooth(top, 'Grille', tx, ty, same); else if (win && fabric.grille[k] === 2) put(top, 'Structures/Walls/grille.rsi#broken', tx, ty);
      const vein = /^AsteroidRock(\w+)/.exec(w)?.[1]; smooth(top, vein ? 'AsteroidRock' : w, tx, ty, same); if (vein) put(top, `Structures/Walls/stone-ore.rsi#rock_${vein === 'Plasma' ? 'phoron' : vein.toLowerCase()}`, tx, ty);
      if (fabric.cracks[k]) put(top, `Structures/Windows/cracks.rsi#DamageOverlay_${[5, 10, 20][fabric.cracks[k] - 1]}`, tx, ty, win ? 1 : 0.75);
    }
  }
  /** Machines that pipes run up to, by tile, and where each of them was. */
  private fits = new Map<number, Fit>(); private fitAt = new Map<number, number>(); private wet = new Set<number>();
  /** Pipes are drawn apart from the floor they lie on, since a machine put down or turned changes them and nothing else. */
  private paintPipes(i: number) {
    const { x: x0, y: y0, pipes: g } = this.chunks[i]; if (!g) return; g.clear();
    for (let ty = y0; ty < Math.min(MAP.h, y0 + CHUNK); ty++) for (let tx = x0; tx < Math.min(MAP.w, x0 + CHUNK); tx++) { const k = ty * MAP.w + tx; if (fabric.under[k] & ALLPIPE && wallAt(tx, ty) !== 1 && /^Plating|^Lattice/.test(MAP.floors[floorAt(tx, ty) - 1] ?? '')) drawPipes(g, k, MAP.w, fabric.under, this.fits); }
  }
  private fitted(t: Thing): Fit | null {
    if (!FITTING.test(t.p)) return null; const f: Fit = { id: t.id, m: t.extra?.mouths ?? mouthsOf(t.p, t.state & 3), lay: t.extra?.lay ?? 0 }, k = Math.floor(t.y) * MAP.w + Math.floor(t.x), was = this.fits.get(k), at = this.fitAt.get(t.id);
    if (at !== k || was?.id !== f.id || was.m !== f.m || was.lay !== f.lay) { if (at != null && at !== k) this.unfit(t.id); this.fits.set(k, f); this.fitAt.set(t.id, k); this.around(k); } return f;
  }
  private unfit(id: number) { const k = this.fitAt.get(id); if (k == null) return; this.fitAt.delete(id); if (this.fits.get(k)?.id === id) { this.fits.delete(k); this.around(k); } }
  /** What is next to a machine that has come, gone or turned is drawn again. */
  private around(k: number) { const across = Math.ceil(MAP.w / CHUNK); this.seen = ''; for (const o of [0, 1, -1, MAP.w, -MAP.w]) { const q = k + o, f = o ? this.fits.get(q) : undefined, a = f && this.actors.get(f.id); if (a) a.ver = -1; this.wet.add(Math.floor(Math.floor(q / MAP.w) / CHUNK) * across + Math.floor((q % MAP.w) / CHUNK)); } }
  private rebuild(st: State) {
    if (this.wet.size) { for (const i of this.wet) if (this.chunks[i]) this.paintPipes(i); this.wet.clear(); }
    if (!st.redraw.length) return; const across = Math.ceil(MAP.w / CHUNK), all = st.redraw.includes(-1), set = new Set<number>();
    if (all) this.chunks.forEach((_, i) => set.add(i)); else for (const k of st.redraw) for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const x = (k % MAP.w) + dx, y = Math.floor(k / MAP.w) + dy; if (inside(x, y)) set.add(Math.floor(y / CHUNK) * across + Math.floor(x / CHUNK)); }
    for (const i of set) this.buildChunk(i); if (set.size) for (const id of this.fitAt.keys()) { const a = this.actors.get(id); if (a) a.ver = -1; } st.redraw.length = 0;
  }

  // ---- fire, gas and blows ---------------------------------------------------------------
  private clouding(st: State, now: number, x0: number, y0: number, x1: number, y1: number) {
    const drop = (l: { sp: Sprite }[]) => { for (const c of l) c.sp.destroy(); };
    for (const [k, l] of this.clouds) if (!st.air.has(k)) { drop(l); this.clouds.delete(k); }
    for (const [k, v] of st.air) {
      let l = this.clouds.get(k); const x = k % MAP.w, y = Math.floor(k / MAP.w);
      if (!l || l[0]?.v !== v) {
        if (l) drop(l); l = []; const fire = v >> 5, kind = (v >> 2) & 7, thick = v & 3;
        if (kind) { const sp = new Sprite(); sp.alpha = [0, 0.35, 0.6, 0.85][thick]; this.air.addChild(sp); l.push({ sp, v }); (sp as any).strip = strip(`Effects/atmospherics.rsi#${['', 'plasma', 'tritium', 'water_vapor', 'miasma', 'frezon'][kind]}`); }
        if (fire) { const sp = new Sprite(); sp.alpha = 0.6; this.flames.addChild(sp); l.push({ sp, v }); // people stay visible in it
          (sp as any).strip = strip(`Effects/fire.rsi#${fire}`); }
        for (const c of l) { c.sp.scale.set(U); c.sp.position.set(x, y); } this.clouds.set(k, l);
      }
      const on = x > x0 - 1 && y > y0 - 1 && x < x1 && y < y1;
      for (const c of l) { c.sp.visible = on; const s = (c.sp as any).strip as Strip | null; if (on && s) { const cut = cutOf(s, 0, this.reduce ? 0 : frameAt(s, now + (k % 7) * 60)); if ((c.sp as any).cut !== cut) { (c.sp as any).cut = cut; c.sp.texture = texture(cut, s); } } }
    }
  }
  /** Chips fly off whoever was hit, so a blow that lands looks different from one that misses. */
  private spray([x, y]: [number, number], kind: string) {
    if (this.reduce) return; const color = kind === 'Blunt' ? 0xf2efe6 : /Heat|Shock/.test(kind) ? 0xffb05a : 0xc23a2c, bits = Array.from({ length: 6 }, () => { const a = Math.random() * Math.PI * 2; return [Math.cos(a), Math.sin(a), 0.35 + Math.random() * 0.4]; }), g = new Graphics();
    this.effect(g, 0.28, (f) => { g.clear(); for (const [dx, dy, r] of bits) g.circle(x + dx * r * f, y - 0.1 + dy * r * f, 0.055 * (1 - f)); g.fill(color); });
  }
  private effect(g: Container, life: number, step: (f: number, dt: number) => boolean | void) { this.marks.addChild(g); this.fx.push({ t: 0, life, g, step }); }
  /** Where an attack is pointed: a line for guns, a ring round whoever is picked, and a reload arc. */
  private jolt = 0;
  aimAt: { a: number; go: boolean; foe: number; gun: boolean; idle?: boolean } | null = null; private sight = new Graphics(); private coolAt = 0; private coolFor = 1;
  /** Your own weapon is getting ready again. */
  cooling(ms: number, now: number) { this.coolAt = now; this.coolFor = ms; }
  /** What the glasses say about everybody in sight: a bar over the head, and a mark beside it. */
  glasses: number[][] = []; private readings = new Graphics();
  private readout() {
    const g = this.readings; if (!g.parent) this.marks.addChild(g); g.clear(); for (const [id, hp, sh, rec] of this.glasses) {
      const p = this.place(id); if (!p) continue; const y = p[1] - 0.72;
      if (hp >= 0) { const dead = hp === 99, f = dead ? 0 : hp >= 10 ? Math.max(0.08, (20 - hp) / 20) : 1 - hp / 20; g.rect(p[0] - 0.32, y, 0.64, 0.09).fill({ color: 0x0a0f0e, alpha: 0.8 }); if (dead) g.moveTo(p[0] - 0.3, y + 0.045).lineTo(p[0] + 0.3, y + 0.045).stroke({ color: 0xb03a30, width: 0.03 }); else g.rect(p[0] - 0.3, y + 0.02, 0.6 * f, 0.05).fill(hp >= 10 ? 0xff5a3c : hp >= 5 ? 0xffc04d : 0x6fe08a); }
      if (sh) { const x = p[0] + 0.42, z = y + 0.02; g.poly([x - 0.08, z - 0.08, x + 0.08, z - 0.08, x + 0.08, z + 0.02, x, z + 0.12, x - 0.08, z + 0.02]).fill(0x59b7ff); }
      if (rec) { const c = [0, 0xffc04d, 0xff4a3a, 0xff8a3a, 0x6fb0ff, 0x9fd8a8][rec], x = p[0] - 0.44, z = y + 0.04; g.rect(x - 0.08, z - 0.1, 0.16, 0.2).fill(c).rect(x - 0.02, z - 0.07, 0.04, 0.09).fill(0x101614).rect(x - 0.02, z + 0.04, 0.04, 0.03).fill(0x101614); }
    }
  }
  private aimLine(now: number, me: [number, number]) {
    this.readout();
    const g = this.sight; if (!g.parent) this.marks.addChild(g); g.clear(); const m = this.aimAt, f = (now - this.coolAt) / this.coolFor;
    if (m?.gun) { const dx = Math.cos(m.a), dy = Math.sin(m.a); let d = 0.6; while (d < 9 && !(wallAt(Math.floor(me[0] + dx * d), Math.floor(me[1] + dy * d)) % 3)) d += 0.25; for (let i = 0.6; i < d; i += 0.5) g.moveTo(me[0] + dx * i, me[1] + dy * i).lineTo(me[0] + dx * (i + 0.24), me[1] + dy * (i + 0.24)); g.stroke({ color: m.go ? 0xff7a55 : 0xf2efe6, width: 0.045, alpha: 0.7 }); }
    else if (m) g.arc(me[0], me[1], 0.95, m.a - 0.45, m.a + 0.45).stroke({ color: 0xff7a55, width: 0.06, alpha: 0.75 });
    const p = m?.foe ? this.place(m.foe) : null; if (p) g.circle(p[0], p[1], 0.56).stroke({ color: 0xff5a3c, width: 0.06, alpha: 0.9 });
    if (f >= 0 && f < 1) g.arc(me[0], me[1] + 0.02, 0.62, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2).stroke({ color: 0xf2efe6, width: 0.05, alpha: 0.55 });
  }
  /** Blows and shots someone here saw happen. */
  show(st: State, l: any[]) {
    for (const m of l) {
      if (m[0] === 'h') {
        const at = this.place(m[1]); if (!at) continue;
        if (m[2] === 'Drip') continue; const u = this.lunges.get(m[1]) ?? { t: 1, a: 0, hit: 0 }; u.hit = 1; this.lunges.set(m[1], u); this.spray(at, m[2]);
      } else if (m[0] === 's') {
        this.lunges.set(m[1], { t: 0, a: m[2], hit: 0 }); const at = this.place(m[1]); if (!at || !m[3]) continue;
        const g = new Graphics(); g.position.set(at[0], at[1]); g.rotation = m[2]; this.effect(g, 0.22, (f) => { g.clear().arc(0, 0, 1.15, -0.55 + f * 0.5, 0.55).stroke({ color: 0xf2efe6, width: 0.13 * (1 - f), alpha: 0.85 * (1 - f), cap: 'round' }); });
      } else if (m[0] === 'x') {
        const [, x, y, r] = m, R = Math.abs(r), g = new Graphics(), emp = r < 0; this.jolt = Math.max(this.jolt, Math.min(0.5, (R * 0.12) / (1 + Math.hypot(x - this.cx, y - this.cy) / 6))); g.position.set(x, y);
        const bits = Array.from({ length: emp ? 0 : 16 }, (_, i) => [Math.cos(i * 2.4) * (0.5 + (i % 5) * 0.18), Math.sin(i * 2.4) * (0.5 + (i % 5) * 0.18)]);
        this.effect(g, emp ? 0.5 : 0.75, (f) => { g.clear(); const e = 1 - (1 - f) ** 3; if (emp) { g.circle(0, 0, R * e).stroke({ color: 0x7fd8ff, width: 0.16 * (1 - f), alpha: 0.9 * (1 - f) }).circle(0, 0, R * e * 0.7).stroke({ color: 0xd9f4ff, width: 0.08 * (1 - f), alpha: 0.7 * (1 - f) }); return; }
          g.circle(0, 0, R * (0.35 + e * 0.65)).fill({ color: 0x3a332e, alpha: 0.55 * (1 - f) }); if (f < 0.5) g.circle(0, 0, R * (0.3 + e * 0.5)).fill({ color: 0xff8a3c, alpha: 0.85 * (1 - f * 2) }).circle(0, 0, R * (0.2 + e * 0.3)).fill({ color: 0xfff0c2, alpha: 1 - f * 2 }); for (const [bx, by] of bits) g.circle(bx * R * e, by * R * e, 0.07 * (1 - f)).fill({ color: 0xffb35a, alpha: 1 - f }); });
      } else if (m[0] === 'f') {
        const [, x, y] = m, g = new Graphics(); g.position.set(x, y); this.effect(g, 0.35, (f) => { g.clear().circle(0, 0, 0.5 + f * 2.2).fill({ color: 0xffffff, alpha: 0.7 * (1 - f) }); });
      } else if (m[0] === 'b') {
        const [, x, y, a, d, kind] = m, g = new Graphics(), dx = Math.cos(a), dy = Math.sin(a);
        if (kind === 9) { const n = Math.max(3, Math.round(d * 1.6)), way = Array.from({ length: n + 1 }, (_, i) => { const f = i / n, off = i && i < n ? (Math.sin(i * 12.9 + x * 7 + y * 3 + d * 11) % 1) * 0.42 : 0; return [x + dx * d * f - dy * off, y + dy * d * f + dx * off]; }); for (const [c, wide, al] of [[0x4080ff, 0.3, 0.3], [0x9fd0ff, 0.13, 0.85], [0xffffff, 0.05, 1]]) { g.moveTo(way[0][0], way[0][1]); for (const [px, py] of way.slice(1)) g.lineTo(px, py); g.stroke({ color: c, width: wide, alpha: al, cap: 'round', join: 'round' }); } this.effect(g, 0.35, (f) => { g.alpha = (1 - f) * (this.reduce || f < 0.15 || f > 0.3 ? 1 : 0.45); }); }
        else if (kind === 3) { g.moveTo(x, y).lineTo(x + dx * d, y + dy * d).stroke({ color: 0xff6a55, width: 0.09, cap: 'round' }).moveTo(x, y).lineTo(x + dx * d, y + dy * d).stroke({ color: 0xffe0d5, width: 0.035 }); this.effect(g, 0.2, (f) => { g.alpha = 1 - f; }); }
        else if (kind === 4) { for (let i = 0; i < 7; i++) g.circle(x + dx * (0.6 + i * 0.45) + Math.sin(i * 9) * 0.2, y + dy * (0.6 + i * 0.45) + Math.cos(i * 7) * 0.2, 0.16 + i * 0.045).fill({ color: 0xdfe9ea, alpha: 0.55 }); this.effect(g, 0.6, (f) => { g.alpha = 1 - f; }); }
        else if (kind >= 5) { const ball = kind === 5; let px = x, py = y, age = 0; if (kind === 7) g.circle(0, 0, 0.26).fill({ color: 0x4dff88, alpha: 0.3 }).circle(0, 0, 0.13).fill({ color: 0xb6ffd0, alpha: 0.95 }); else if (ball) g.circle(0, 0, 0.34).fill({ color: 0xff7a22, alpha: 0.4 }).circle(0, 0, 0.22).fill({ color: 0xffb347, alpha: 0.9 }).circle(0.03, 0, 0.11).fill(0xfff3c4); else for (let i = 0; i < 4; i++) g.poly([0, -0.035, 0.17, 0, 0, 0.035].map((v, j) => { const q = (i * Math.PI) / 2, xs = [0, 0.17, 0], ys = [-0.035, 0, 0.035], n = j >> 1; return j % 2 ? xs[n] * Math.sin(q) + ys[n] * Math.cos(q) : xs[n] * Math.cos(q) - ys[n] * Math.sin(q); })).fill(0xc8d2d6); g.position.set(x, y);
          this.effect(g, 2.5, (_, dt) => { age += dt; px += dx * d * dt; py += dy * d * dt; g.position.set(px, py); g.rotation = ball ? a : age * 20; if (wallAt(Math.floor(px), Math.floor(py)) % 3 || st.opaque(Math.floor(px), Math.floor(py))) return true; for (const t of st.things.values()) if (t.human && t.id !== st.me && age > 0.08 && Math.hypot(t.x - px, t.y - py) < 0.4) return true; }); }
        else { let px = x, py = y; g.moveTo(-0.25, 0).lineTo(0.1, 0).stroke({ color: kind === 2 ? 0x74c8ff : 0xffd98a, width: 0.075, cap: 'round' }); g.rotation = a; g.position.set(x, y);
          this.effect(g, 0.9, (_, dt) => { px += dx * 30 * dt; py += dy * 30 * dt; g.position.set(px, py); if (wallAt(Math.floor(px), Math.floor(py)) % 3 || st.opaque(Math.floor(px), Math.floor(py))) return true; for (const t of st.things.values()) if (t.human && !(t.state & S.down) && t.id !== st.me && Math.hypot(t.x - px, t.y - py) < 0.35 && Math.hypot(px - x, py - y) > 0.8) return true; }); }
      }
    }
  }

  // ---- things --------------------------------------------------------------------------
  /** Blood that has not been washed off, and handcuffs: both are there for anybody to notice. */
  private stains(a: Actor, e: Person) {
    if (e.bl) { const g = new Graphics(); for (const [x, y, r] of [[-0.1, 0.12, 0.05], [0.04, 0.06, 0.04], [0.11, 0.2, 0.035], [-0.03, 0.26, 0.045], [-0.17, 0.2, 0.035], [0.17, 0.1, 0.03]]) g.circle(x, y, r); g.fill({ color: 0x8a1410, alpha: 0.9 }); a.box.addChild(g); }
    if (e.cuf) { const g = new Graphics(); g.rect(-0.2, 0.17, 0.4, 0.035).fill(0x20272a).rect(-0.23, 0.13, 0.1, 0.11).rect(0.13, 0.13, 0.1, 0.11).fill(0xc9d2d4); a.box.addChild(g); }
  }
  private dress(a: Actor, t: Thing, st: State) {
    a.clear(); a.box.removeChildren(); a.glow.removeChildren(); a.ver = t.extraVer; a.anim = false; a.rings = []; a.reach = 0;
    const add = (key: string, o: { color?: string; ox?: number; oy?: number; glow?: boolean; off?: string[]; id?: string } = {}) => {
      const s = strip(key); if (!s) return false;
      const sp = new Sprite(); sp.scale.set(U);
      if (o.color) sp.tint = o.color.slice(0, 7);
      const ox = -s.w * U / 2 + (o.ox ?? 0), oy = -s.h * U + 0.5 + (o.oy ?? 0);
      sp.position.set(ox, oy);
      (o.glow ? a.glow : a.box).addChild(sp);
      a.pics.push({ sp, s, glow: !!o.glow, key: o.id, cut: -1, ox, oy, ...(o.off && { off: o.off }) }); if (s.frames > 1) a.anim = true;
      return true;
    };
    if (t.human && (t.extra as Person).bt) { for (const l of personLayers(t.extra as Person)) add(l.key, { ...l, id: l.glow ? undefined : 'beast' }); add('Mobs/Effects/onfire.rsi#Generic_mob_burning', { glow: true, id: 'onfire' }); a.anim = true; return; }
    if (t.human) { for (const l of personLayers(t.extra as Person)) add(l.key, l); this.stains(a, t.extra as Person); add('Mobs/Effects/onfire.rsi#Generic_mob_burning', { glow: true, id: 'onfire' }); a.anim = true; return; }
    const d = t.def, sm = SMOOTH[t.p];
    if (sm) {
      const same: Same = (dx, dy) => (this.tableAt(st, Math.floor(t.x) + dx, Math.floor(t.y) + dy, t.p) ? 1 : 0);
      const inner = new Container(); inner.position.set(-0.5, -0.5); smooth(inner, t.p, 0, 0, same); a.box.addChild(inner); return;
    }
    if (t.p === 'Puddle') { const x = t.extra ?? {}; add(`Fluids/puddle.rsi#${x.v ? 'splat0' : x.m & 1 ? 'splata' : 'splatb'}`, { color: x.col }); a.box.alpha = 0.75; return; }
    if (t.p === 'Crystal') { // bigger than anything else in the room, and lit by what it is holding
      const n = Number(/\d$/.exec(t.extra?.is ?? '')?.[0] ?? 0), g = new Graphics(), c = [0xffd34d, 0xffd34d, 0xfff0a0, 0xff6a3c][n], r = [0.7, 1.7, 2.6, 2.4][n]; for (let i = 7; i > 0; i--) g.circle(0, -0.1, (r * i) / 7).fill({ color: c, alpha: n ? 0.075 : 0.03 });
      add(t.extra?.is ?? 'own#Crystal'); a.box.scale.set(1.45); a.glow.addChild(g); return;
    }
    if (t.extra?.hole) { // black in the middle, with whatever it is eating going round the edge of it
      const r = Math.max(0.42, t.extra.hole - 0.5), G = (c: Container) => { const g = new Graphics(); c.addChild(g); return g; }; a.reach = r * 2.2; const halo = G(a.glow); for (let i = 9; i > 0; i--) halo.circle(0, 0, r * (1 + i * 0.13)).fill({ color: i > 4 ? 0x5b2fa8 : 0xff9a4a, alpha: 0.05 });
      for (let n = 0; n < 3; n++) { const g = G(a.glow); a.rings.push(g); for (let i = 0; i < 5 + n * 2; i++) { const s = (i / (5 + n * 2)) * 6.283, k = r * (1.04 + n * 0.17 + (i % 3) * 0.03); g.moveTo(Math.cos(s) * k, Math.sin(s) * k).arc(0, 0, k, s, s + 0.55 + (i % 2) * 0.3).stroke({ color: [0xfff1c9, 0xffa24f, 0xa56bff][n], width: r * [0.07, 0.055, 0.04][n], alpha: 0.95 - n * 0.2, cap: 'round' }); } }
      G(a.glow).circle(0, 0, r).fill(0x030208).circle(0, 0, r).stroke({ color: 0xffe2b0, width: 0.05 + r * 0.02, alpha: 0.9 }); return;
    }
    if (t.p === 'ContainmentField') { const g = new Graphics(); g.rect(-0.06, -0.5, 0.12, 1).fill({ color: 0xbfe6ff, alpha: 0.95 }).rect(-0.16, -0.5, 0.32, 1).fill({ color: 0x4aa8ff, alpha: 0.4 }).rect(-0.34, -0.5, 0.68, 1).fill({ color: 0x4080ff, alpha: 0.14 }); if (t.extra?.side) g.rotation = Math.PI / 2; a.glow.addChild(g); return; }
    if (t.extra?.is) { add(t.extra.is); return; }
    let any = false;
    const layer = (l: SpriteLayer) => {
      const k = l.key ?? '';
      if (k === 'MaterialStorageVisualLayers.Inserting') return;
      if (/Weld|Bolted|Emergency|Pipe\b|MaintenancePanel/.test(k)) return;
      let state = l.state, id: string | undefined;
      if (k === 'flip') id = 'flip'; else if (/DoorVisualLayers.Base$/.test(k)) id = 'door'; else if (/DoorVisualLayers.BaseUnlit$/.test(k)) id = 'doorlight';
      else if (/StorageVisualLayers.Door/.test(k)) id = 'lid'; else if (/StorageVisualLayers.Base/.test(k) && d.locker?.baseOpen) id = 'case'; else if (/LockVisualLayers/.test(k)) id = 'lock'; else if (k === 'Cooking' || k === 'running') id = 'glow';
      else if (/PoweredLightLayers.Glow/.test(k)) id = 'glow'; else if (/PoweredLightLayers.Base/.test(k)) id = 'tube';
      else if (k === 'airAlarmState') id = 'alarm'; else if (l.glow) id = 'screen';
      if (d.id === 'GasVentPump' && state === 'vent_off') state = 'vent_out';
      if (d.id === 'GasVentScrubber' && state === 'scrub_off') state = 'scrub_on';
      const col = l.color ?? (l.glow ? undefined : t.extra?.col ?? d.tint);
      any = add(`${l.rsi}#${state}`, { color: col, ox: l.offset?.[0], oy: l.offset ? -l.offset[1] : 0, glow: l.glow, id }) || any;
    };
    { const f = this.dressing ? null : this.fitted(t); if (f) { const g = new Graphics(); drawMouths(g, this.fitAt.get(t.id)!, MAP.w, fabric.under, this.fits, f); a.box.addChild(g); } }
    if (t.extra?.la) for (const s of t.extra.la) any = add(s) || any; else d.sprite.forEach(layer);
    if (d.locker && !d.locker.tray) add(`${d.sprite[0].rsi}#welded`, { id: 'weld' });
    if (d.door) { add(`${d.sprite[0].rsi}#welded`, { id: 'weld' }); if (/^Airlock/.test(d.id)) for (const o of ['open', 'closed']) add(`Structures/Doors/Airlocks/Effects/airlock-effects.rsi#panel_${o}`, { id: `panel_${o}` }); }
    if (t.extra?.ov) add(t.extra.ov, { glow: true }); for (const s of t.extra?.lit ?? []) add(s, { glow: true });
    if (t.extra?.bp) for (const s of t.extra.bp) add(`Objects/Specific/Robotics/cyborg_parts.rsi#${s}+o`);
    for (const l of t.extra?.al ?? []) add(`Structures/Hydroponics/overlays.rsi#${l}`, { glow: true });
    if (t.extra?.pl) add(`${t.extra.pl[0]}#${t.extra.pl[1]}`, {});
    if (!any) { const own = t.p === 'AmeShielding' && t.def ? 'AmeShielding' : t.p; add(`own#${own}`) || add('own#parcel'); if (t.extra?.fill && own === 'DrinkGlass') add(`own#fill${t.extra.fill[0]}`, { color: t.extra.fill[1] }); }
  }
  private tables = new Map<number, string>();
  private tableAt(_: State, tx: number, ty: number, p: string) { return this.tables.get(ty * MAP.w + tx) === p; }

  /** With a pipe dispenser or a scanner in hand, what runs under the floor shows through it. */
  xray = false; private under = new Graphics(); private seen = '';
  private showPipes(st: State) {
    this.under.visible = this.xray; if (!this.xray) { this.seen = ''; return; } const far = this.plain ? 999 : 17, cx = this.plain ? 0 : Math.round(this.cx / 5) * 5, cy = this.plain ? 0 : Math.round(this.cy / 5) * 5 /* some to spare, so a few steps do not draw it all again */, key = `${cx},${cy}`; if (key === this.seen && !st.redraw.length) return; this.seen = key;
    const g = this.under; g.clear(); for (let ty = Math.max(1, cy - far); ty <= Math.min(MAP.h - 2, cy + far); ty++) for (let tx = Math.max(1, cx - far); tx <= Math.min(MAP.w - 2, cx + far); tx++) if (fabric.under[ty * MAP.w + tx] & ALLPIPE) drawPipes(g, ty * MAP.w + tx, MAP.w, fabric.under, this.fits);
  }

  private ghost = new Container(); private ghostKey = '';
  /** What the dispenser in hand would put on a tile, drawn thin: null for nothing. Red when it cannot go there. */
  preview(st: State, at: { k: number; set: [string | number, number, number]; near: boolean } | null, now: number) {
    const c = this.ghost; if (!at) { if (this.ghostKey) { this.ghostKey = ''; c.removeChildren().forEach((q) => q.destroy({ children: true })); } return; }
    const { k, set: [what, lay, dir], near } = at, x = k % MAP.w, y = Math.floor(k / MAP.w), u = fabric.under[k], wall = !fabric.floor[k] || wallAt(x, y) > 0, bad = !near || (what === '' ? !(u & ALLPIPE) && !this.fits.has(k) : wall && typeof what === 'string') || (typeof what === 'number' && !!(u & what)) || (typeof what === 'string' && what !== '' && this.fits.has(k)), key = `${k},${what},${lay},${dir},${bad},${u}`; if (!c.parent) this.marks.addChildAt(c, 0); c.position.set(x + 0.5, y + 0.5); if (key === this.ghostKey) return; this.ghostKey = key;
    c.removeChildren().forEach((q) => q.destroy({ children: true })); const edge = new Graphics().rect(-0.48, -0.48, 0.96, 0.96).fill({ color: bad ? 0xff5a4a : what === '' ? 0xffc24a : 0x7fd0c4, alpha: 0.16 }).stroke({ color: bad ? 0xff5a4a : what === '' ? 0xffc24a : 0x7fd0c4, width: 0.05, alpha: 0.95 }); c.addChild(edge);
    if (what === '') { const g = new Graphics(); g.moveTo(-0.22, -0.22).lineTo(0.22, 0.22).moveTo(0.22, -0.22).lineTo(-0.22, 0.22).stroke({ color: 0xffc24a, width: 0.07 }); c.addChild(g); return; }
    if (typeof what === 'number') { // the pipes as they would be with this one among them
      const g = new Graphics(), under = { [k]: u | what } as Record<number, number>; for (const n of [k - 1, k + 1, k - MAP.w, k + MAP.w]) under[n] = fabric.under[n]; drawPipes(g, k, MAP.w, under as unknown as ArrayLike<number>, this.fits); g.position.set(-x - 0.5, -y - 0.5); g.alpha = 0.85; c.addChild(g); return;
    }
    const def = PROTOS[what]; if (!def) return; const t = { id: -7, p: what, def, human: false, x: x + 0.5, y: y + 0.5, state: dir, stateAt: 0, extra: null, extraVer: 0, path: [], solidAt: 0, born: 0 } as unknown as Thing, a = new Actor(t); if (FITTING.test(what)) { const g = new Graphics(); drawMouths(g, k, MAP.w, fabric.under, this.fits, { id: -7, m: mouthsOf(what, dir), lay }); g.alpha = 0.8; c.addChild(g); }
    this.dressing = true; this.dress(a, t, st); this.dressing = false; this.pose(a, t, dir, now); a.box.alpha = 0.7; c.addChild(a.box); a.glow.destroy({ children: true });
  }
  private dressing = false;

  /** Swaps pictures when a thing turns, opens, or plays an animation. */
  private pose(a: Actor, t: Thing, dir: number, now: number) {
    const age = now - t.stateAt, rsi = t.def.sprite[0]?.rsi;
    for (const p of a.pics) {
      let s = p.s, once = false, frameTime = now;
      if (p.key === 'door' || p.key === 'doorlight') {
        const st = t.state & 3, un = p.key === 'doorlight', base = un ? 'Structures/Doors/Airlocks/Effects/airlock-effects.rsi' : rsi;
        const deny = un && !!(t.state & S.deny);
        const name = (deny ? 'deny' : ['closed', 'opening', 'open', 'closing'][st]) + (un ? '_unlit' : '');
        const q = strip(`${base}#${name}`) ?? (un ? null : strip(`${base}#closed`));
        p.sp.visible = !!q && !(un && (st === 2 && !deny || !!(t.state & S.nopower))); if (!q) continue;
        s = q; once = !deny; frameTime = st === 1 || st === 3 ? age : 1e6;
        if (deny) frameTime = now;
      } else if (p.key === 'lid') {
        const l = t.def.locker!, open = !!(t.state & S.open), q = strip(`${rsi}#${open ? l.open : l.closed}`); p.sp.visible = !!q; if (q) s = q;
      } else if (p.key === 'lock') { p.sp.visible = !(t.state & S.open); const q = strip(`${rsi}#${t.state & S.locked ? 'locked' : 'unlocked'}`); if (q) s = q; }
      else if (p.key === 'flip') s = strip(`${rsi}#${t.state & S.on ? 'on' : 'off'}${p.glow ? '-unshaded' : ''}`) ?? s;
      else if (p.key === 'case') s = strip(`${rsi}#${t.state & S.open ? t.def.locker!.baseOpen : t.def.locker!.base}`) ?? s;
      else if (p.key === 'glow') p.sp.visible = !!(t.state & S.on) && !(t.state & S.nopower);
      else if (p.key === 'panel_open' || p.key === 'panel_closed') p.sp.visible = !!(t.state & S.panel) && (t.state & 3) === (p.key === 'panel_open' ? 2 : 0);
      else if (p.key === 'weld') p.sp.visible = !!(t.state & S.welded) && (t.def.locker ? !(t.state & S.open) : (t.state & 3) === 0);
      else if (p.key === 'onfire') p.sp.visible = !!(t.state & S.fire);
      else if (p.key === 'alarm') { p.sp.visible = !(t.state & S.nopower); s = strip(`${rsi}#${t.state & S.open ? 'alarm2' : 'alarm0'}`) ?? s; }
      else if (p.key === 'screen') p.sp.visible = !!t.def.locker || !(t.state & S.nopower);
      else if (p.key === 'tube') s = strip(`${rsi}#${t.state & S.broken ? 'broken' : 'base'}`) ?? s;
      const cut = cutOf(s, dir, frameAt(s, frameTime, once));
      if (cut !== p.cut) { p.cut = cut; p.sp.texture = p.off ? trimmed(cut, s, dir, p.off.map((k) => `${PARTS}#${k}`), [`${PARTS}#torso_m`, ...Object.values(PIECES).flat().filter((k) => !p.off!.includes(k)).map((k) => `${PARTS}#${k}`)]) : texture(cut, s); }
    }
  }

  /** Brings the picture up to date and draws it. Returns where each thing is now, for the overlay. */
  frame(st: State, self: [number, number], now: number, dt: number) {
    const { width: W, height: H } = this.app.screen, z = this.scale, r = this.app.renderer.resolution;
    // Leave a little lag on the camera shift when a sheet opens, so the view glides rather than jumps.
    const k = this.reduce ? 1 : 1 - Math.exp(-dt * 9);
    this.sx += (this.shiftX - this.sx) * k; this.sy += (this.shiftY - this.sy) * k;
    this.cx = self[0]; this.cy = self[1];
    if (this.jolt > 0.01) { if (!this.reduce) { this.cx += Math.sin(now * 0.09) * this.jolt; this.cy += Math.cos(now * 0.11) * this.jolt; } this.jolt *= Math.exp(-dt * 6); }
    const ox = Math.round((W / 2 + this.sx - this.cx * z) * r) / r, oy = Math.round((H / 2 + this.sy - this.cy * z) * r) / r;
    for (const c of [this.world, this.bright, this.flames, this.shade.mesh, this.veil, this.marks]) { c.position.set(ox, oy); c.scale.set(z); }
    this.origin = [ox, oy];
    this.stars.tilePosition.set(-this.cx * 3, -this.cy * 3);
    const x0 = -ox / z, y0 = -oy / z, x1 = x0 + W / z, y1 = y0 + H / z;
    for (const c of this.chunks) c.c.visible = c.x < x1 && c.y < y1 && c.x + CHUNK > x0 && c.y + CHUNK > y0;

    this.aimLine(now, self); this.showPipes(st); this.rebuild(st); this.clouding(st, now, x0, y0, x1, y1);
    this.fx = this.fx.filter((e) => { e.t += dt; if (e.t >= e.life || e.step(Math.min(1, e.t / e.life), dt)) { e.g.destroy(); return false; } return true; });
    for (const id of st.gone) { this.unfit(id); const a = this.actors.get(id); if (a) { a.clear(); a.box.destroy({ children: true }); a.glow.destroy({ children: true }); this.dropLamp(a); this.actors.delete(id); } }
    st.gone.length = 0;
    if (st.changed.size) {
      let tables = false;
      for (const id of st.changed) { const t = st.things.get(id)!; if (SMOOTH[t.p]) { const q = Math.floor(t.y) * MAP.w + Math.floor(t.x); if (this.tables.get(q) !== t.p) { this.tables.set(q, t.p); tables = true; } } }
      if (tables) for (const [id, a] of this.actors) { const t = st.things.get(id); if (t && SMOOTH[t.p]) a.ver = -1; }
    }
    st.changed.clear();

    for (const t of st.things.values()) {
      const mine = t.id === st.me && !st.floating, [x, y] = mine ? self : t.path.length > 1 || t.human ? st.at(t, now) : [t.x, t.y];
      let a = this.actors.get(t.id);
      if (!a) { a = new Actor(t); this.actors.set(t.id, a); this.things.addChild(a.box); this.bright.addChild(a.glow); a.alpha = t.human && t.born < st.tick - 0 ? 0 : 1; }
      const on = x > x0 - 1.5 - a.reach && x < x1 + 1.5 + a.reach && y > y0 - 1.5 - a.reach && y < y1 + 2 + a.reach; if (on && !this.reduce) a.rings.forEach((g, i) => { g.rotation = (now / 1000) * [2.6, -1.7, 1.1][i]; });
      a.box.visible = a.glow.visible = on && !(mine && (st.me2 as any)?.shut > 1);
      if (!on) { this.dropLamp(a); a.at = [x, y]; continue; }
      if (a.ver !== t.extraVer) { this.dress(a, t, st); a.state = -1; }
      const dir = t.def.door ? 0 : mine && !(t.state & (S.down | S.seat)) ? (this.aimAt && !this.aimAt.idle ? dirOf(Math.cos(this.aimAt.a), Math.sin(this.aimAt.a), st.dir) : st.dir) : t.state & 3;
      if (a.state !== t.state || a.dir !== dir || a.anim || now - t.stateAt < 1500) { this.pose(a, t, dir, now); a.state = t.state; a.dir = dir; }
      let dy = 0, turn = 0;
      if (t.human) {
        const step = Math.hypot(x - a.at[0], y - a.at[1]);
        a.bob = step > 0.004 && step < 0.5 ? a.bob + step * 5.2 : 0;
        if (!this.reduce && a.bob) dy = -Math.abs(Math.sin(a.bob)) * 0.045;
        const bt = (t.extra as Person).bt; turn = t.state & S.down && !(bt && (t.extra as Person).d === 2) ? Math.PI / 2 : 0; if (bt) dy *= KINDS[bt]?.moving ? 0 : 0.7;
        if (t.state & S.seat) dy -= 0.06;
      } else if (t.extra?.rot) turn = (t.extra.rot / 36) * Math.PI * 2;
      else if (t.state & S.fly && !this.reduce) { a.spin += dt * 14; turn = a.spin; } else a.spin = 0;
      a.at = [x, y]; let lx = 0, ly = 0;
      const u = this.lunges.get(t.id);
      if (u) {
        u.t = Math.min(1, u.t + dt * 5.5); u.hit = Math.max(0, u.hit - dt * 6); if (u.t < 1 && !this.reduce) { const f = Math.sin(u.t * Math.PI) * 0.28; lx = Math.cos(u.a) * f; ly = Math.sin(u.a) * f; }
        a.box.tint = u.hit > 0 ? 0xff7d6b : 0xffffff; if (u.t >= 1 && !u.hit) this.lunges.delete(t.id);
      } else if (t.human) a.box.tint = t.state & S.dead ? ((t.extra as Person)?.rt ? 0x8f9c62 : 0xa9b0b5) : 0xffffff;
      a.box.position.set(x + lx, y + dy + ly); a.glow.position.copyFrom(a.box.position); a.box.rotation = a.glow.rotation = turn;
      a.box.zIndex = a.z * 1000 + y; a.glow.zIndex = a.z * 1000 + y;
      const off = t.def.offset;
      if (off && !t.def.item) { // SS14 turns the offset with the thing, so a light sits on the wall behind it
        const [ux, uy] = [[off[0], -off[1]], [-off[0], off[1]], [-off[1], -off[0]], [off[1], off[0]]][dir];
        a.box.position.set(x + ux, y + uy); a.glow.position.copyFrom(a.box.position);
      }
      if (a.alpha < 1) a.alpha = Math.min(1, a.alpha + dt * 8); a.box.alpha = t.human && (t.extra as Person | null)?.ck ? a.alpha * 0.5 : a.alpha;
      if (this.plain) this.dropLamp(a); else this.light(a, t, st, x, y);
    }
    this.lightPic.visible = !this.plain; if (!this.plain) this.drawLight(st, x0, y0, x1, y1, self);
    this.veil.visible = !!this.cover && !this.menu; if (this.menu || this.cover) this.shade.mesh.visible = false;
    else { this.shade.mesh.visible = true; this.shade.update(sweep(st.opaque, self[0], self[1], 15), self[0], self[1]); }
    this.app.render();
  }
  origin: [number, number] = [0, 0];
  /** What the AI's cameras do not cover, greyed out square by square. */
  private veil = new Graphics(); cover: { x: number; y: number; m: string } | null = null;
  covered(c: { x: number; y: number; m: string } | null) {
    this.cover = c; const g = this.veil.clear(); if (!c) return; const n = Math.round(Math.sqrt(c.m.length * 6 - 3)), S = n * n > c.m.length * 6 ? n - 1 : n, F = 60;
    for (let y = 0; y < S; y++) for (let x = 0; x < S;) { const dark = (q: number) => (((c.m.charCodeAt(Math.floor((y * S + q) / 6)) - 48) >> ((y * S + q) % 6)) & 1) === 0; if (!dark(x)) { x++; continue; } const from = x; while (x < S && dark(x)) x++; g.rect(c.x + from, c.y + y, x - from, 1); }
    g.rect(c.x - F, c.y - F, S + F * 2, F).rect(c.x - F, c.y + S, S + F * 2, F).rect(c.x - F, c.y, F, S).rect(c.x + S, c.y, F, S).fill({ color: 0x0a1216, alpha: 0.9 });
  }

  private light(a: Actor, t: Thing, st: State, x: number, y: number) {
    const lit = t.human ? (t.extra as Person)?.lit : undefined, l = lit ? PROTOS[lit]?.light : t.def.light;
    const on = !!l && (t.human || t.def.item || !(t.state & S.nopower)) && (lit ? true : t.def.light!.toggle || /light/i.test(t.p) ? !!(t.state & S.on) : t.def.vending || t.def.light!.on || /Computer|Vending|Telecom/.test(t.p));
    if (!on || !l) return this.dropLamp(a);
    if (!a.lamp) { a.lamp = this.lampPool.pop() ?? new Lamp(); this.lights.addChild(a.lamp.mesh); a.lamp.ver = -1; }
    const L = a.lamp;
    // Fittings hang at the edge of their tile; light them from there so the wall behind catches some.
    const small = l.radius < 3;
    if (L.ver !== st.sightVer || Math.hypot(L.x - x, L.y - y) > 0.02 || L.r !== l.radius) { L.place(st.opaque, x, y, l.radius); L.ver = st.sightVer; L.mesh.tint = l.color.slice(0, 7); L.mesh.alpha = Math.min(1, small ? l.energy * 0.16 : l.energy * 1.05); }
  }
  private dropLamp(a: Actor) { if (!a.lamp) return; this.lights.removeChild(a.lamp.mesh); this.lampPool.push(a.lamp); a.lamp = undefined; }

  private night = new Graphics(); /** Sees in the dark. */ keen = false;
  private lightRoot = new Container();
  private drawLight(st: State, x0: number, y0: number, _x1: number, _y1: number, self: [number, number]) {
    const k = 7, w = this.lightTex.width, h = this.lightTex.height, X = Math.floor(x0) , Y = Math.floor(y0);
    if (!this.lightRoot.children.length) { this.lightRoot.addChild(this.night, this.lights); this.selfLamp.mesh.tint = '#c9d6dd'; this.selfLamp.mesh.alpha = 0.22; this.lights.addChild(this.selfLamp.mesh); }
    this.night.clear().rect(0, 0, w, h).fill(this.menu ? 0x59606a : this.keen ? 0xb9c4b4 : 0x474d57);
    for (const [q, v] of st.air) if (v >> 5) { const fx = (q % MAP.w) + 0.5 - X, fy = Math.floor(q / MAP.w) + 0.5 - Y; if (fx > -4 && fy > -4 && fx < w / k + 4 && fy < h / k + 4) this.night.circle(fx * k, fy * k, k * 2.6).fill({ color: 0xff9a4a, alpha: 0.13 }); }
    if (Math.hypot(this.selfLamp.x - self[0], this.selfLamp.y - self[1]) > 0.02 || this.selfLamp.ver !== st.sightVer) { this.selfLamp.place(st.opaque, self[0], self[1], 4); this.selfLamp.ver = st.sightVer; }
    this.lights.position.set(-X * k, -Y * k); this.lights.scale.set(k);
    this.app.renderer.render({ container: this.lightRoot, target: this.lightTex, clear: true });
    this.lightPic.position.set(this.origin[0] + X * this.scale, this.origin[1] + Y * this.scale); this.lightPic.scale.set(this.scale / k);
  }

  // ---- for touch and overlays --------------------------------------------------------------
  toWorld(px: number, py: number): [number, number] { return [(px - this.origin[0]) / this.scale, (py - this.origin[1]) / this.scale]; }
  toScreen(x: number, y: number): [number, number] { return [x * this.scale + this.origin[0], y * this.scale + this.origin[1]]; }
  place(id: number) { return this.actors.get(id)?.at; }
  /** What a fingertip means: people and small things first, then the furniture behind them. */
  pick(st: State, x: number, y: number, held: boolean): Thing | null {
    let best: Thing | null = null, score = 1e9;
    for (const [id, a] of this.actors) {
      const t = st.things.get(id); if (!t || !a.box.visible || /^(GasVent|SurveillanceCam|Carpet)/.test(t.p)) continue;
      if (id === st.me && !held) continue;
      const dx = Math.abs(a.at[0] - x), dy = a.at[1] - y; let s = 1e9;
      if (t.human) { if (dx < 0.42 && dy > -0.5 && dy < 0.62) s = 1 + dx + Math.abs(dy) * 0.4; }
      else if (t.def.item) { const r = Math.hypot(dx, dy); if (r < 0.5) s = 0.5 + r * 2.2; }
      else if (Math.floor(x) === Math.floor(a.at[0]) && Math.floor(y) === Math.floor(a.at[1])) s = t.def.door ? 1.6 : /Table|Rack/.test(t.p) ? 3 : t.def.locker ? 2 : /WallMounted/.test(t.def.depth ?? '') ? 2.8 : 2.2;
      if (s < score) { score = s; best = t; }
    }
    return best;
  }
  /** A ring that marks what was tapped, or where someone pointed. */
  ping(x: number, y: number, color = 0xf2efe6) {
    const g = new Graphics().circle(0, 0, 0.32).stroke({ color, width: 0.05 }); g.position.set(x, y); this.marks.addChild(g);
    const t0 = performance.now(), go = () => { const f = (performance.now() - t0) / 550; if (f >= 1 || g.destroyed) { g.destroy(); return; } g.scale.set(0.6 + f * 0.9); g.alpha = 1 - f; requestAnimationFrame(go); }; go();
  }
}

function starfield(): Texture {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
  g.fillStyle = '#05070a'; g.fillRect(0, 0, 256, 256);
  let s = 99; const r = () => (s = (s * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 110; i++) { const v = 90 + r() * 150 | 0; g.fillStyle = `rgba(${v},${v},${Math.min(255, v + 20)},${0.35 + r() * 0.6})`; const z = r() > 0.93 ? 2 : 1; g.fillRect(r() * 256 | 0, r() * 256 | 0, z, z); }
  const t = Texture.from(c); t.source.scaleMode = 'nearest'; return t;
}
