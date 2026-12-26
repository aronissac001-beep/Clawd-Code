// Draws the station: floors, walls, things, people, light, and the dark beyond sight.
import 'pixi.js/unsafe-eval';
import { Application, Container, Graphics, RenderTexture, Sprite, Texture, TilingSprite } from 'pixi.js';
import { PROTOS } from '../sim/content.ts';
import type { Proto, SpriteLayer } from '../sim/content.ts';
import { S } from '../sim/wire.ts';
import { MAP, floorAt, inside, wallAt } from './state.ts';
import type { Person, State, Thing } from './state.ts';
import { cutOf, frameAt, reupload, strip, texture } from './atlas.ts';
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
const DEPTH: Record<string, number> = { FloorTiles: 1, FloorObjects: 2, HighFloorObjects: 3, Walls: 4, WallTops: 5, Objects: 6, SmallObjects: 7, WallMountedItems: 8, LargeObjects: 9, Items: 10, Mobs: 12, OverMobs: 13, Doors: 14, Overdoors: 15, Ghosts: 16, Effects: 17 };
const depthOf = (d: Proto) => DEPTH[d.depth ?? ''] ?? (d.door ? DEPTH.Doors : d.item ? DEPTH.Items : DEPTH.Objects);

const PARTS = 'Mobs/Species/Human/parts.rsi';
const WEAR: [string, string][] = [['jumpsuit', 'INNERCLOTHING'], ['gloves', 'HAND'], ['shoes', 'FEET'], ['ears', 'EARS'], ['outer', 'OUTERCLOTHING'], ['eyes', 'EYES'], ['belt', 'BELT'], ['id', 'IDCARD'], ['neck', 'NECK'], ['back', 'BACKPACK']];
const HEAD: [string, string][] = [['mask', 'MASK'], ['head', 'HELMET']];

export interface Layer { key: string; color?: string; ox?: number; oy?: number; glow?: boolean }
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
  const l = e.l, sex = l.body, out: Layer[] = [];
  for (const p of [`torso_${sex}`, `head_${sex}`, 'r_arm', 'l_arm', 'r_leg', 'l_leg', 'l_foot', 'r_foot', 'l_hand', 'r_hand']) out.push({ key: `${PARTS}#${p}`, color: l.skin });
  out.push({ key: 'Mobs/Customization/eyes.rsi#eyes', color: l.eyes });
  for (const [slot, place] of WEAR) if (e.w[slot]) out.push(...worn(e.w[slot], slot, place));
  if (l.beard) out.push({ key: `Mobs/Customization/human_facial_hair.rsi#${l.beard}`, color: l.hairColor });
  if (l.hair) out.push({ key: `Mobs/Customization/human_hair.rsi#${l.hair}`, color: l.hairColor });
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

interface Pic { sp: Sprite; s: Strip; glow: boolean; key?: string; cut: number; ox: number; oy: number }
class Actor {
  box = new Container(); glow = new Container(); pics: Pic[] = []; ver = -1; state = -1; dir = -1; z: number; spin = 0; lamp?: Lamp; bob = 0; at: [number, number] = [0, 0]; anim = false; alpha = 0;
  constructor(t: Thing) { this.z = t.human ? DEPTH.Mobs : depthOf(t.def); this.box.eventMode = 'none'; }
  clear() { for (const p of this.pics) p.sp.destroy(); this.pics = []; }
}

export class View {
  app = new Application();
  world = new Container(); private floors = new Container(); private things = new Container({ sortableChildren: true }); private lights = new Container(); private bright = new Container({ sortableChildren: true });
  private marks = new Container();
  private stars!: TilingSprite; private lightTex!: RenderTexture; private lightPic!: Sprite; private shade = new Shade();
  private chunks: { c: Container; x: number; y: number }[] = [];
  private actors = new Map<number, Actor>();
  private lampPool: Lamp[] = [];
  private selfLamp = new Lamp();
  scale = 40; cx = 0; cy = 0; shiftY = 0; shiftX = 0; private sx = 0; private sy = 0;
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
    this.world.addChild(this.floors, this.things);
    this.app.stage.addChild(this.stars, this.world, this.lightPic, this.bright, this.shade.mesh, this.marks);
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
    this.scale = Math.round(Math.max(Math.min(w, h) / 9.4, Math.max(w, h) / 23, 26) * r) / r;
    this.stars.width = w; this.stars.height = h;
    const k = 7; // light is drawn small and stretched, which also softens it
    const old = this.lightTex;
    this.lightTex = RenderTexture.create({ width: Math.ceil(w / this.scale) * k + k * 2, height: Math.ceil(h / this.scale) * k + k * 2, scaleMode: 'linear' });
    this.lightPic.texture = this.lightTex; old.destroy(true);
  }

  /** Floors and walls never change in this milestone, so each block of tiles is built once. */
  private buildStation() {
    const kind = (tx: number, ty: number) => (inside(tx, ty) ? MAP.wall[ty * MAP.w + tx] : 0);
    const doors = new Set(MAP.entities.filter((e) => PROTOS[e.p]?.door).map((e) => e.y * MAP.w + e.x));
    for (let y0 = 0; y0 < MAP.h; y0 += CHUNK) for (let x0 = 0; x0 < MAP.w; x0 += CHUNK) {
      const c = new Container(), top = new Container();
      for (let ty = y0; ty < Math.min(MAP.h, y0 + CHUNK); ty++) for (let tx = x0; tx < Math.min(MAP.w, x0 + CHUNK); tx++) {
        const f = floorAt(tx, ty); if (!f) continue;
        const s = strip(`tile#${MAP.floors[f - 1]}`);
        if (s) { const sp = new Sprite(texture(cutOf(s, 0, (tx * 7 + ty * 13) % s.frames), s)); sp.scale.set(U); sp.position.set(tx, ty); c.addChild(sp); }
        const w = kind(tx, ty); if (!w) continue;
        const win = wallAt(tx, ty) === 2;
        const same: Same = (dx, dy) => { const k = wallAt(tx + dx, ty + dy); return k === wallAt(tx, ty) ? 1 : !win && (k || doors.has((ty + dy) * MAP.w + tx + dx)) ? 2 : 0; };
        if (win && SMOOTH.Grille) smooth(top, 'Grille', tx, ty, same);
        smooth(top, MAP.walls[w - 1], tx, ty, same);
      }
      if (!c.children.length) continue;
      c.addChild(top);
      this.floors.addChild(c); this.chunks.push({ c, x: x0, y: y0 });
    }
  }

  // ---- things --------------------------------------------------------------------------
  private dress(a: Actor, t: Thing, st: State) {
    a.clear(); a.box.removeChildren(); a.glow.removeChildren(); a.ver = t.extraVer; a.anim = false;
    const add = (key: string, o: { color?: string; ox?: number; oy?: number; glow?: boolean; id?: string } = {}) => {
      const s = strip(key); if (!s) return false;
      const sp = new Sprite(); sp.scale.set(U);
      if (o.color) sp.tint = o.color.slice(0, 7);
      const ox = -s.w * U / 2 + (o.ox ?? 0), oy = -s.h * U + 0.5 + (o.oy ?? 0);
      sp.position.set(ox, oy);
      (o.glow ? a.glow : a.box).addChild(sp);
      a.pics.push({ sp, s, glow: !!o.glow, key: o.id, cut: -1, ox, oy }); if (s.frames > 1) a.anim = true;
      return true;
    };
    if (t.human) { for (const l of personLayers(t.extra as Person)) add(l.key, l); return; }
    const d = t.def, sm = SMOOTH[t.p];
    if (sm) {
      const same: Same = (dx, dy) => (this.tableAt(st, Math.floor(t.x) + dx, Math.floor(t.y) + dy, t.p) ? 1 : 0);
      const inner = new Container(); inner.position.set(-0.5, -0.5); smooth(inner, t.p, 0, 0, same); a.box.addChild(inner); return;
    }
    let any = false;
    const layer = (l: SpriteLayer) => {
      const k = l.key ?? '';
      if (/Weld|Bolted|Emergency|Pipe\b|MaintenancePanel/.test(k)) return;
      let state = l.state, id: string | undefined;
      if (/DoorVisualLayers.Base$/.test(k)) id = 'door'; else if (/DoorVisualLayers.BaseUnlit$/.test(k)) id = 'doorlight';
      else if (/StorageVisualLayers.Door/.test(k)) id = 'lid'; else if (/StorageVisualLayers.Base/.test(k) && d.locker?.baseOpen) id = 'case'; else if (/LockVisualLayers/.test(k)) id = 'lock';
      else if (/PoweredLightLayers.Glow/.test(k)) id = 'glow'; else if (/PoweredLightLayers.Base/.test(k)) id = 'tube';
      if (d.id === 'GasVentPump' && state === 'vent_off') state = 'vent_out';
      if (d.id === 'GasVentScrubber' && state === 'scrub_off') state = 'scrub_on';
      const col = l.color ?? (l.glow ? undefined : t.extra?.col ?? d.tint);
      any = add(`${l.rsi}#${state}`, { color: col, ox: l.offset?.[0], oy: l.offset ? -l.offset[1] : 0, glow: l.glow, id }) || any;
    };
    d.sprite.forEach(layer);
    if (!any) { const own = t.p === 'AmeShielding' && t.def ? 'AmeShielding' : t.p; add(`own#${own}`) || add('own#parcel'); }
  }
  private tables = new Map<number, string>();
  private tableAt(_: State, tx: number, ty: number, p: string) { return this.tables.get(ty * MAP.w + tx) === p; }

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
        p.sp.visible = !!q && !(un && st === 2 && !deny); if (!q) continue;
        s = q; once = !deny; frameTime = st === 1 || st === 3 ? age : 1e6;
        if (deny) frameTime = now;
      } else if (p.key === 'lid') {
        const l = t.def.locker!, open = !!(t.state & S.open), q = strip(`${rsi}#${open ? l.open : l.closed}`); p.sp.visible = !!q; if (q) s = q;
      } else if (p.key === 'lock') { p.sp.visible = !(t.state & S.open); const q = strip(`${rsi}#${t.state & S.locked ? 'locked' : 'unlocked'}`); if (q) s = q; }
      else if (p.key === 'case') s = strip(`${rsi}#${t.state & S.open ? t.def.locker!.baseOpen : t.def.locker!.base}`) ?? s;
      else if (p.key === 'glow') p.sp.visible = !!(t.state & S.on);
      else if (p.key === 'tube') s = strip(`${rsi}#${t.state & S.broken ? 'broken' : 'base'}`) ?? s;
      const cut = cutOf(s, dir, frameAt(s, frameTime, once));
      if (cut !== p.cut) { p.cut = cut; p.sp.texture = texture(cut, s); }
    }
  }

  /** Brings the picture up to date and draws it. Returns where each thing is now, for the overlay. */
  frame(st: State, self: [number, number], now: number, dt: number) {
    const { width: W, height: H } = this.app.screen, z = this.scale, r = this.app.renderer.resolution;
    // Leave a little lag on the camera shift when a sheet opens, so the view glides rather than jumps.
    const k = this.reduce ? 1 : 1 - Math.exp(-dt * 9);
    this.sx += (this.shiftX - this.sx) * k; this.sy += (this.shiftY - this.sy) * k;
    this.cx = self[0]; this.cy = self[1];
    const ox = Math.round((W / 2 + this.sx - this.cx * z) * r) / r, oy = Math.round((H / 2 + this.sy - this.cy * z) * r) / r;
    for (const c of [this.world, this.bright, this.shade.mesh, this.marks]) { c.position.set(ox, oy); c.scale.set(z); }
    this.origin = [ox, oy];
    this.stars.tilePosition.set(-this.cx * 3, -this.cy * 3);
    const x0 = -ox / z, y0 = -oy / z, x1 = x0 + W / z, y1 = y0 + H / z;
    for (const c of this.chunks) c.c.visible = c.x < x1 && c.y < y1 && c.x + CHUNK > x0 && c.y + CHUNK > y0;

    for (const id of st.gone) { const a = this.actors.get(id); if (a) { a.clear(); a.box.destroy({ children: true }); a.glow.destroy({ children: true }); this.dropLamp(a); this.actors.delete(id); } }
    st.gone.length = 0;
    if (st.changed.size) {
      let tables = false;
      for (const id of st.changed) { const t = st.things.get(id)!; if (SMOOTH[t.p]) { const q = Math.floor(t.y) * MAP.w + Math.floor(t.x); if (this.tables.get(q) !== t.p) { this.tables.set(q, t.p); tables = true; } } }
      if (tables) for (const [id, a] of this.actors) { const t = st.things.get(id); if (t && SMOOTH[t.p]) a.ver = -1; }
    }
    st.changed.clear();

    for (const t of st.things.values()) {
      const mine = t.id === st.me, [x, y] = mine ? self : t.path.length > 1 || t.human ? st.at(t, now) : [t.x, t.y];
      let a = this.actors.get(t.id);
      if (!a) { a = new Actor(t); this.actors.set(t.id, a); this.things.addChild(a.box); this.bright.addChild(a.glow); a.alpha = t.human && t.born < st.tick - 0 ? 0 : 1; }
      const on = x > x0 - 1.5 && x < x1 + 1.5 && y > y0 - 1.5 && y < y1 + 2;
      a.box.visible = a.glow.visible = on;
      if (!on) { this.dropLamp(a); a.at = [x, y]; continue; }
      if (a.ver !== t.extraVer) { this.dress(a, t, st); a.state = -1; }
      const dir = t.def.door ? 0 : mine && !(t.state & (S.down | S.seat)) ? st.dir : t.state & 3;
      if (a.state !== t.state || a.dir !== dir || a.anim || now - t.stateAt < 1500) { this.pose(a, t, dir, now); a.state = t.state; a.dir = dir; }
      let dy = 0, turn = 0;
      if (t.human) {
        const step = Math.hypot(x - a.at[0], y - a.at[1]);
        a.bob = step > 0.004 && step < 0.5 ? a.bob + step * 5.2 : 0;
        if (!this.reduce && a.bob) dy = -Math.abs(Math.sin(a.bob)) * 0.045;
        turn = t.state & S.down ? Math.PI / 2 : 0;
        if (t.state & S.seat) dy -= 0.06;
      } else if (t.state & S.fly && !this.reduce) { a.spin += dt * 14; turn = a.spin; } else a.spin = 0;
      a.at = [x, y];
      a.box.position.set(x, y + dy); a.glow.position.set(x, y + dy); a.box.rotation = a.glow.rotation = turn;
      a.box.zIndex = a.z * 1000 + y; a.glow.zIndex = a.z * 1000 + y;
      const off = t.def.offset;
      if (off && !t.def.item) { // SS14 turns the offset with the thing, so a light sits on the wall behind it
        const [ux, uy] = [[off[0], -off[1]], [-off[0], off[1]], [-off[1], -off[0]], [off[1], off[0]]][dir];
        a.box.position.set(x + ux, y + uy); a.glow.position.copyFrom(a.box.position);
      }
      if (a.alpha < 1) a.alpha = Math.min(1, a.alpha + dt * 8); a.box.alpha = a.alpha;
      this.light(a, t, st, x, y);
    }
    this.drawLight(st, x0, y0, x1, y1, self);
    if (this.menu) this.shade.mesh.visible = false;
    else { this.shade.mesh.visible = true; this.shade.update(sweep(st.opaque, self[0], self[1], 15), self[0], self[1]); }
    this.app.render();
  }
  origin: [number, number] = [0, 0];

  private light(a: Actor, t: Thing, st: State, x: number, y: number) {
    const lit = t.human ? (t.extra as Person)?.lit : undefined, l = lit ? PROTOS[lit]?.light : t.def.light;
    const on = !!l && (lit ? true : t.def.light!.toggle || /light/i.test(t.p) ? !!(t.state & S.on) : t.def.vending || t.def.light!.on || /Computer|Vending|Telecom/.test(t.p));
    if (!on || !l) return this.dropLamp(a);
    if (!a.lamp) { a.lamp = this.lampPool.pop() ?? new Lamp(); this.lights.addChild(a.lamp.mesh); a.lamp.ver = -1; }
    const L = a.lamp;
    // Fittings hang at the edge of their tile; light them from there so the wall behind catches some.
    const small = l.radius < 3;
    if (L.ver !== st.sightVer || Math.hypot(L.x - x, L.y - y) > 0.02 || L.r !== l.radius) { L.place(st.opaque, x, y, l.radius); L.ver = st.sightVer; L.mesh.tint = l.color.slice(0, 7); L.mesh.alpha = Math.min(1, small ? l.energy * 0.16 : l.energy * 1.05); }
  }
  private dropLamp(a: Actor) { if (!a.lamp) return; this.lights.removeChild(a.lamp.mesh); this.lampPool.push(a.lamp); a.lamp = undefined; }

  private night = new Graphics();
  private lightRoot = new Container();
  private drawLight(st: State, x0: number, y0: number, _x1: number, _y1: number, self: [number, number]) {
    const k = 7, w = this.lightTex.width, h = this.lightTex.height, X = Math.floor(x0) , Y = Math.floor(y0);
    if (!this.lightRoot.children.length) { this.lightRoot.addChild(this.night, this.lights); this.selfLamp.mesh.tint = '#c9d6dd'; this.selfLamp.mesh.alpha = 0.22; this.lights.addChild(this.selfLamp.mesh); }
    this.night.clear().rect(0, 0, w, h).fill(this.menu ? 0x59606a : 0x474d57);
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
