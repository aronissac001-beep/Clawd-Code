// Light and line of sight: polygons swept around a point, and the meshes drawn from them.
import { Mesh, MeshGeometry, Texture } from 'pixi.js';
import { inside } from './state.ts';
import { MAP } from './state.ts';

type Opaque = (tx: number, ty: number) => boolean;

/** Follows a ray to where sight ends: the far side of the first wall it meets, so wall faces stay visible. */
function cast(o: Opaque, x: number, y: number, dx: number, dy: number, max: number): number {
  let tx = Math.floor(x), ty = Math.floor(y), hit = false;
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, ix = Math.abs(1 / dx), iy = Math.abs(1 / dy);
  let nx = (dx > 0 ? tx + 1 - x : x - tx) * ix, ny = (dy > 0 ? ty + 1 - y : y - ty) * iy;
  for (;;) {
    const t = Math.min(nx, ny);
    if (t >= max) return max;
    if (nx < ny) { tx += sx; nx += ix; } else { ty += sy; ny += iy; }
    const wall = o(tx, ty);
    if (hit && !wall) return t;
    if (wall && !hit) { hit = true; max = Math.min(max, t + 1.42); }
  }
}

/** Points around (x, y) marking the edge of what can be seen, in order of angle. */
export function sweep(o: Opaque, x: number, y: number, radius: number): number[] {
  const angles: number[] = [];
  const r = Math.ceil(radius), cx = Math.floor(x), cy = Math.floor(y);
  for (let ty = Math.max(0, cy - r); ty <= Math.min(MAP.h, cy + r + 1); ty++) for (let tx = Math.max(0, cx - r); tx <= Math.min(MAP.w, cx + r + 1); tx++) {
    // Only corners where wall meets not-wall can start or end a shadow.
    const n = (o(tx, ty) ? 1 : 0) + (o(tx - 1, ty) ? 1 : 0) + (o(tx, ty - 1) ? 1 : 0) + (o(tx - 1, ty - 1) ? 1 : 0);
    if (n === 0 || n === 4) continue;
    const a = Math.atan2(ty - y, tx - x);
    angles.push(a - 2e-4, a + 2e-4);
  }
  for (let i = 0; i < 32; i++) angles.push((i / 32) * Math.PI * 2 - Math.PI + 1e-3);
  angles.sort((a, b) => a - b);
  const out: number[] = [];
  let was = -9;
  for (const a of angles) {
    if (a - was < 5e-5) continue;
    was = a;
    const dx = Math.cos(a) || 1e-9, dy = Math.sin(a) || 1e-9, d = cast(o, x, y, dx, dy, radius);
    out.push(x + dx * d, y + dy * d);
  }
  return out;
}
void inside;

/** A mesh whose shape is replaced now and then, growing its buffers only when it must. */
class Shape {
  mesh: Mesh; private geo: MeshGeometry; private cap = 0;
  constructor(tex: Texture) {
    this.geo = new MeshGeometry({ positions: new Float32Array(6), uvs: new Float32Array(6), indices: new Uint32Array(3) });
    this.mesh = new Mesh({ geometry: this.geo, texture: tex });
  }
  set(pos: Float32Array, uv: Float32Array, idx: Uint32Array) {
    const n = idx.length;
    if (n > this.cap || !this.cap) { this.cap = n; this.geo.indices = idx; this.geo.positions = pos; this.geo.uvs = uv; return; }
    const i = new Uint32Array(this.cap); i.set(idx); // the rest are zero-area triangles
    this.geo.indices = i; this.geo.positions = pos; this.geo.uvs = uv;
  }
}

/** Everything outside the sight polygon, as strips running from its edge out past the screen. */
export class Shade extends Shape {
  constructor() { super(Texture.WHITE); }
  update(poly: number[], x: number, y: number) {
    const n = poly.length / 2, pos = new Float32Array(n * 4), idx = new Uint32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const px = poly[i * 2], py = poly[i * 2 + 1], dx = px - x, dy = py - y, k = 60 / (Math.hypot(dx, dy) || 1);
      pos.set([px, py, x + dx * k, y + dy * k], i * 4);
      const a = i * 2, b = ((i + 1) % n) * 2;
      idx.set([a, a + 1, b, b, a + 1, b + 1], i * 6);
    }
    this.set(pos, new Float32Array(n * 4), idx);
  }
}

let glow: Texture;
/** Soft round light, brightest in the middle and reaching nothing at the edge. */
export function glowTexture(): Texture {
  if (glow) return glow;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!, d = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const r = Math.min(1, Math.hypot(x - 63.5, y - 63.5) / 62), v = (1 - r * r) ** 2 / (1 + 1.6 * r * r);
    const k = (y * 128 + x) * 4; d.data[k] = d.data[k + 1] = d.data[k + 2] = 255; d.data[k + 3] = v * 255;
  }
  g.putImageData(d, 0, 0);
  return (glow = Texture.from(c));
}
export class Lamp extends Shape {
  x = 0; y = 0; r = 0; ver = -1; near = 0;
  constructor() { super(glowTexture()); this.mesh.blendMode = 'add'; }
  place(o: Opaque, x: number, y: number, r: number) {
    this.x = x; this.y = y; this.r = r;
    const poly = sweep(o, x, y, r), n = poly.length / 2, pos = new Float32Array(n * 2 + 2), uv = new Float32Array(n * 2 + 2), idx = new Uint32Array(n * 3);
    pos.set([x, y]); uv.set([0.5, 0.5]); pos.set(poly, 2);
    for (let i = 0; i < n; i++) { uv[i * 2 + 2] = 0.5 + (poly[i * 2] - x) / r / 2; uv[i * 2 + 3] = 0.5 + (poly[i * 2 + 1] - y) / r / 2; idx.set([0, i + 1, ((i + 1) % n) + 1], i * 3); }
    this.set(pos, uv, idx);
  }
}
