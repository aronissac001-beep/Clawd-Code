// Packs every sprite the content uses into texture pages.
//   node tools/build-atlas.ts <space-station-14 checkout>
// Reads the licence of each sprite set, refuses non-commercial art, and writes
// the credits screen from the same metadata.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { parse } from 'yaml';
import { KITCHEN, PROTOS, TILES } from '../sim/content.ts';

const src = process.argv[2] ?? process.env.SS14_DIR;
if (!src) { console.error('usage: node tools/build-atlas.ts <space-station-14 checkout>'); process.exit(1); }
const root = new URL('../', import.meta.url).pathname;
const tex = join(src, 'Resources/Textures');
const own = join(root, 'content/art');
const cfg = JSON.parse(readFileSync(join(root, 'content/sprites.json'), 'utf8'));
const OK = /^(CC0-1\.0|CC-BY-(3|4)\.0|CC-BY-SA-(3|4)\.0)$/;

interface Meta { license: string; copyright: string; size: { x: number; y: number }; states: { name: string; directions?: number; delays?: number[][] }[] }
const metas = new Map<string, Meta | null>();
const refused = new Map<string, string>(), missing = new Set<string>();
const credits = new Map<string, { licence: string; by: string; files: string[] }>();

function credit(licence: string, by: string, file: string) {
  const k = `${licence}|${by}`;
  const c = credits.get(k) ?? { licence, by, files: [] };
  if (!c.files.includes(file)) c.files.push(file);
  credits.set(k, c);
}
function meta(rsi: string): Meta | null {
  if (metas.has(rsi)) return metas.get(rsi)!;
  let m: Meta | null = null;
  const f = join(tex, rsi, 'meta.json');
  if (existsSync(f)) {
    m = JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, '')) as Meta;
    if (!OK.test(m.license)) { refused.set(rsi, m.license); m = null; }
  } else missing.add(rsi);
  metas.set(rsi, m);
  return m;
}

/** A few source files have stray bytes after the end marker, which pngjs rejects. */
function readPng(file: string): PNG {
  const b = readFileSync(file), end = b.indexOf('IEND', 0, 'latin1');
  return PNG.sync.read(end > 0 ? b.subarray(0, end + 8) : b);
}

interface Cut { w: number; h: number; ox: number; oy: number; px: Buffer; page: number; x: number; y: number }
const cuts = new Map<string, Cut>();
/** Trims empty border and shares identical pictures. */
function cut(png: PNG, sx: number, sy: number, w: number, h: number): Cut {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (png.data[((sy + y) * png.width + sx + x) * 4 + 3]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  if (x1 < 0) { x0 = y0 = x1 = y1 = 0; }
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, px = Buffer.alloc(cw * ch * 4);
  for (let y = 0; y < ch; y++) png.data.copy(px, y * cw * 4, ((sy + y0 + y) * png.width + sx + x0) * 4, ((sy + y0 + y) * png.width + sx + x0 + cw) * 4);
  const key = `${cw}x${ch}@${x0},${y0}:${createHash('sha1').update(px).digest('hex')}`;
  let c = cuts.get(key);
  if (!c) cuts.set(key, (c = { w: cw, h: ch, ox: x0, oy: y0, px, page: 0, x: 0, y: 0 }));
  return c;
}

interface State { size: [number, number]; dirs: number; frames: number; ms: number[]; cuts: Cut[] }
const states = new Map<string, State>();
const MAX_FRAMES = 12;
function addState(rsi: string, state: string, need = true, maxFrames = MAX_FRAMES): boolean {
  const key = `${rsi}#${state}`;
  if (states.has(key)) return true;
  const m = meta(rsi);
  const s = m?.states.find((x) => x.name === state);
  const file = join(tex, rsi, `${state}.png`);
  if (!m || !s || !existsSync(file)) { if (need && m) missing.add(key); return false; }
  const png = readPng(file);
  const { x: w, y: h } = m.size, dirs = s.directions ?? 1, cols = Math.floor(png.width / w);
  const perDir = Array.from({ length: dirs }, (_, d) => s.delays?.[d]?.length ?? 1);
  const frames = Math.min(maxFrames, Math.max(...perDir));
  const out: Cut[] = [];
  let base = 0;
  for (let d = 0; d < dirs; d++) {
    for (let f = 0; f < frames; f++) { const i = base + Math.min(f, perDir[d] - 1); out.push(cut(png, (i % cols) * w, Math.floor(i / cols) * h, w, h)); }
    base += perDir[d];
  }
  states.set(key, { size: [w, h], dirs, frames, ms: frames > 1 ? (s.delays![0].slice(0, frames).map((v) => Math.round(v * 1000))) : [], cuts: out });
  credit(m.license, m.copyright, rsi);
  return true;
}

// Everything the content names.
const EQUIP: Record<string, string> = { jumpsuit: 'INNERCLOTHING', shoes: 'FEET', gloves: 'HAND', head: 'HELMET', mask: 'MASK', eyes: 'EYES', ears: 'EARS', neck: 'NECK', back: 'BACKPACK', outer: 'OUTERCLOTHING', belt: 'BELT' };
for (const p of Object.values(PROTOS)) {
  for (const l of p.sprite) addState(l.rsi, l.state, true, p.item ? 4 : MAX_FRAMES);
  if (p.door) for (const l of p.sprite) for (const st of ['open', 'opening', 'closing', 'closed', 'opening_unlit', 'closing_unlit', 'open_unlit', 'closed_unlit', 'deny_unlit', 'welded', 'panel_open', 'panel_closed']) addState(l.rsi, st, false);
  if (p.locker) for (const st of [p.locker.open, p.locker.baseOpen, p.locker.tray ? '' : 'welded']) if (st) for (const l of p.sprite.slice(0, 1)) addState(l.rsi, st, false);
  if (p.item?.sprite) for (const hand of ['left', 'right']) addState(p.item.sprite, `${p.item.heldPrefix ? p.item.heldPrefix + '-' : ''}inhand-${hand}`, false, 1);
  if (p.clothing?.sprite) for (const slot of p.clothing.slots) {
    const e = EQUIP[slot]; if (!e) continue;
    if (p.clothing.state) addState(p.clothing.sprite, p.clothing.state, false, 1);
    else addState(p.clothing.sprite, `${p.clothing.prefix ? p.clothing.prefix + '-' : ''}equipped-${e}`, false, 1);
  }
}
for (const p of Object.values(KITCHEN.plants)) for (const st of ['dead', 'harvest', ...Array.from({ length: p.stages }, (_, i) => `stage-${i + 1}`)]) addState(p.rsi, st, false, 1);
for (const [rsi, list] of Object.entries(cfg.sets as Record<string, string[]>)) for (const st of list) addState(rsi, st);
// Every creature the simulation can put on screen, alive, moving and dead.
for (const v of Object.values({ ...JSON.parse(readFileSync(join(root, 'content/generated/beasts.json'), 'utf8')), ...JSON.parse(readFileSync(join(root, 'content/ours/beasts.json'), 'utf8')).own } as Record<string, { pics?: [string, number][]; deadPics?: [string, number][]; moving?: string }>)) for (const key of [...(v.pics ?? []).map((q) => q[0]), ...(v.deadPics ?? []).map((q) => q[0]), v.moving]) if (key && !key.startsWith('own#')) { const [rsi, st] = key.split('#'); addState(rsi, st); }
for (const [rsi, base] of Object.values(cfg.smooth as Record<string, [string, string]>)) {
  const m = meta(rsi);
  for (const s of m?.states ?? []) if (new RegExp(`^${base}\\d+$`).test(s.name)) addState(rsi, s.name);
}

// Floor tiles carry their licence in attributions.yml next to the picture.
function tileLicence(path: string): { licence: string; by: string } | null {
  const dir = path.slice(0, path.lastIndexOf('/')), name = path.slice(path.lastIndexOf('/') + 1);
  const f = join(tex, dir, 'attributions.yml');
  if (!existsSync(f)) return null;
  for (const a of parse(readFileSync(f, 'utf8')) as any[]) if ((a.files as string[]).some((x) => x === name || `${x}.png` === name)) return { licence: a.license, by: a.copyright };
  return null;
}
for (const t of Object.values(TILES)) {
  const lic = tileLicence(t.sprite);
  if (!lic || !OK.test(lic.licence)) { refused.set(t.sprite, lic?.licence ?? 'no licence found'); continue; }
  const png = readPng(join(tex, t.sprite));
  const n = Math.floor(png.width / 32);
  states.set(`tile#${t.id}`, { size: [32, 32], dirs: 1, frames: n, ms: [], cuts: Array.from({ length: n }, (_, i) => cut(png, i * 32, 0, 32, 32)) });
  credit(lic.licence, lic.by, t.sprite);
}
// Original pictures drawn for this game.
if (existsSync(own)) for (const f of readdirSync(own).filter((x) => x.endsWith('.png'))) {
  const png = readPng(join(own, f));
  if (/^Floor/.test(f)) { const n = Math.floor(png.width / 32); states.set(`tile#${f.slice(0, -4)}`, { size: [32, 32], dirs: 1, frames: n, ms: [], cuts: Array.from({ length: n }, (_, i) => cut(png, i * 32, 0, 32, 32)) }); continue; }
  states.set(`own#${f.slice(0, -4)}`, { size: [png.width, png.height], dirs: 1, frames: 1, ms: [], cuts: [cut(png, 0, 0, png.width, png.height)] });
}

// Shelf packing with a 1 px gap so neighbours never bleed.
const SIZE = 1024;
const list = [...cuts.values()].sort((a, b) => b.h - a.h || b.w - a.w);
let page = 0, x = 1, y = 1, shelf = 0;
for (const c of list) {
  if (x + c.w + 1 > SIZE) { x = 1; y += shelf + 1; shelf = 0; }
  if (y + c.h + 1 > SIZE) { page++; x = 1; y = 1; shelf = 0; }
  c.page = page; c.x = x; c.y = y; x += c.w + 1; shelf = Math.max(shelf, c.h);
}
const outDir = join(root, 'content/atlas');
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
for (let i = 0; i <= page; i++) {
  const png = new PNG({ width: SIZE, height: SIZE });
  for (const c of list) if (c.page === i) for (let r = 0; r < c.h; r++) c.px.copy(png.data, ((c.y + r) * SIZE + c.x) * 4, r * c.w * 4, (r + 1) * c.w * 4);
  writeFileSync(join(outDir, `page${i}.png`), PNG.sync.write(png, { deflateLevel: 9 }));
}
const cutList = list, cutId = new Map(cutList.map((c, i) => [c, i]));
writeFileSync(join(outDir, 'atlas.json'), JSON.stringify({
  pages: page + 1, size: SIZE,
  cuts: cutList.flatMap((c) => [c.page, c.x, c.y, c.w, c.h, c.ox, c.oy]),
  states: Object.fromEntries([...states].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, s]) => [k, [s.size[0], s.size[1], s.dirs, s.frames, s.ms.length ? s.ms : 0, ...s.cuts.map((c) => cutId.get(c)!)]])),
}));
writeFileSync(join(outDir, 'credits.json'), JSON.stringify([...credits.values()].sort((a, b) => b.files.length - a.files.length), null, 1));
writeFileSync(join(outDir, 'REFUSED.md'), `# Art refused or missing\n\nRefused because the licence is not CC0, CC-BY or CC-BY-SA:\n\n${[...refused].map(([k, v]) => `- ${k}: ${v}`).join('\n') || '- none'}\n\nNamed by content but not in the source art:\n\n${[...missing].sort().map((m) => `- ${m}`).join('\n') || '- none'}\n`);
console.log(`${states.size} states, ${cuts.size} pictures, ${page + 1} pages, ${refused.size} refused, ${missing.size} missing`);
