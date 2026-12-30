// Cuts pictures out of the sprite pages, for the game view (Pixi textures) and for menus (canvas).
import { Rectangle, Texture, TextureSource, ImageSource } from 'pixi.js';
import { PROTOS } from '../sim/content.ts';
import atlasUrl from '../content/atlas/atlas.json?url';
// However many pages the packer made.
const PAGES = Object.entries(import.meta.glob('../content/atlas/page*.png', { eager: true, import: 'default', query: '?url' }) as Record<string, string>).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })).map(([, u]) => u);

interface Sheet { pages: number; size: number; cuts: number[]; states: Record<string, any[]> }
let sheet: Sheet;
const images: ImageBitmap[] = [], sources: TextureSource[] = [], textures = new Map<number, Texture>();
const STRIDE = 7;

export async function loadAtlas(progress: (f: number) => void) {
  let done = 0; const step = () => progress(++done / (PAGES.length + 1));
  const pic = async (u: string, i: number) => {
    const b = await (await fetch(u)).blob();
    images[i] = await createImageBitmap(b, { premultiplyAlpha: 'premultiply' });
    sources[i] = new ImageSource({ resource: images[i], scaleMode: 'nearest', alphaMode: 'premultiplied-alpha' }); step();
  };
  await Promise.all([fetch(atlasUrl).then((r) => r.json()).then((s) => { sheet = s; step(); }), ...PAGES.map(pic)]);
}
/** Frees the decoded copies' GPU side after the graphics context was lost, so they are sent again. */
export const reupload = () => sources.forEach((s) => s.update());

export interface Strip { w: number; h: number; dirs: number; frames: number; ms: number[]; cuts: number[] }
const strips = new Map<string, Strip | null>();
export function strip(key: string): Strip | null {
  let s = strips.get(key);
  if (s === undefined) { const a = sheet.states[key]; s = a ? { w: a[0], h: a[1], dirs: a[2], frames: a[3], ms: (a[4] as unknown as number[]) || [], cuts: a.slice(5) } : null; strips.set(key, s); }
  return s;
}
export const cutOf = (s: Strip, dir: number, frame: number) => s.cuts[(s.dirs > 1 ? Math.min(dir, s.dirs - 1) : 0) * s.frames + (frame % s.frames)];
/** Which frame of a looping strip shows after `t` milliseconds; with `once`, it stops on the last. */
export function frameAt(s: Strip, t: number, once = false): number {
  if (s.frames < 2 || !s.ms.length) return 0;
  const total = s.ms.reduce((a, b) => a + b, 0);
  if (once && t >= total) return s.frames - 1;
  let k = t % total;
  for (let i = 0; i < s.frames; i++) if ((k -= s.ms[i]) < 0) return i;
  return 0;
}
export function texture(cut: number, s: Strip): Texture {
  let t = textures.get(cut);
  if (!t) {
    const [page, x, y, w, h, ox, oy] = sheet.cuts.slice(cut * STRIDE, cut * STRIDE + STRIDE);
    // Transparent borders were trimmed when packing; `trim` puts them back.
    t = w ? new Texture({ source: sources[page], frame: new Rectangle(x, y, w, h), orig: new Rectangle(0, 0, s.w, s.h), trim: new Rectangle(ox, oy, w, h) }) : Texture.EMPTY;
    textures.set(cut, t);
  }
  return t;
}

/** Clothes on somebody who has lost an arm or a leg: the same picture, less whatever covered that part and nothing else. */
const cuttings = new Map<string, Texture>();
export function trimmed(cut: number, s: Strip, dir: number, off: string[], keep: string[]): Texture {
  const id = `${cut}|${dir}|${off}`; let t = cuttings.get(id); if (t) return t; const [page, x, y, w, h, ox, oy] = sheet.cuts.slice(cut * STRIDE, cut * STRIDE + STRIDE); if (!w) return Texture.EMPTY;
  const make = () => { const c = new OffscreenCanvas(s.w, s.h); return [c, c.getContext('2d')!] as const; }, [hole, g] = make(), [out, q] = make();
  const put = (c: OffscreenCanvasRenderingContext2D, key: string, dx: number, dy: number) => { const p = strip(key); if (!p) return; const at = cutOf(p, dir, 0) * STRIDE, [pg, px, py, pw, ph, tx, ty] = sheet.cuts.slice(at, at + STRIDE); if (pw) c.drawImage(images[pg], px, py, pw, ph, Math.round((s.w - p.w) / 2) + tx + dx, s.h - p.h + ty + dy, pw, ph); };
  for (const k of off) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) put(g, k, dx, dy);
  g.globalCompositeOperation = 'destination-out'; for (const k of keep) put(g, k, 0, 0); q.drawImage(images[page], x, y, w, h, ox, oy, w, h); q.globalCompositeOperation = 'destination-out'; q.drawImage(hole, 0, 0);
  t = new Texture({ source: new ImageSource({ resource: out.transferToImageBitmap(), scaleMode: 'nearest', alphaMode: 'premultiplied-alpha' }) }); if (cuttings.size > 300) cuttings.clear(); cuttings.set(id, t); return t;
}

function paint(c: CanvasRenderingContext2D, key: string, dir: number, color?: string, ox = 0, oy = 0) {
  const s = strip(key); if (!s) return false;
  const [page, x, y, w, h, tx, ty] = sheet.cuts.slice(cutOf(s, dir, 0) * STRIDE, cutOf(s, dir, 0) * STRIDE + STRIDE);
  if (!w) return true;
  const dx = Math.round((32 - s.w) / 2) + tx + ox, dy = 32 - s.h + ty + oy;
  if (!color || /^#?fff/i.test(color)) c.drawImage(images[page], x, y, w, h, dx, dy, w, h);
  else {
    const t = new OffscreenCanvas(w, h), g = t.getContext('2d')!;
    g.drawImage(images[page], x, y, w, h, 0, 0, w, h);
    g.globalCompositeOperation = 'multiply'; g.fillStyle = color; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(images[page], x, y, w, h, 0, 0, w, h);
    c.drawImage(t, dx, dy);
  }
  return true;
}
export function icon(p: string): HTMLCanvasElement {
  const el = document.createElement('canvas'); el.width = el.height = 32; el.className = 'ico';
  const c = el.getContext('2d')!, def = PROTOS[p]; let any = false;
  for (const l of def?.sprite ?? []) any = paint(c, `${l.rsi}#${l.state}`, 0, l.color ?? def.tint, (l.offset?.[0] ?? 0) * 32, -(l.offset?.[1] ?? 0) * 32) || any;
  if (!any) any = paint(c, `own#${p}`, 0) || paint(c, 'own#parcel', 0);
  if (!any) { c.fillStyle = '#b9b4a4'; c.fillRect(9, 11, 14, 12); c.fillStyle = '#6b675c'; c.fillRect(9, 15, 14, 2); }
  return el;
}
export function portrait(layers: { key: string; color?: string }[], dir = 0): HTMLCanvasElement {
  const el = document.createElement('canvas'); el.width = el.height = 32; el.className = 'ico';
  const c = el.getContext('2d')!; for (const l of layers) paint(c, l.key, dir, l.color); return el;
}
/** One floor tile, for the editor's choices. */
export function tilePic(id: string): HTMLCanvasElement { const el = document.createElement('canvas'); el.width = el.height = 32; paint(el.getContext('2d')!, `tile#${id}`, 0); return el; }
