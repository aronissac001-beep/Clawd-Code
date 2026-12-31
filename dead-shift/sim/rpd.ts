// The rapid pipe dispenser: lays any pipe, or anything that goes on one, without steel and without lifting the floor,
// and takes it out again. SS14 has none, so how it works is ours; what it builds is what sim/pipes.ts builds.
import P from '../content/ours/pipes.json' with { type: 'json' };
import { PROTOS } from './content.ts';
import { begin } from './life.ts';
import { ALLPIPE, FITTING, PIPING, mouthsOf } from './map.ts';
import { LAID, fitOut, room4 } from './pipes.ts';
import type { Ent, World } from './world.ts';

const D = P.rpd, MAKE = P.make.filter((p) => !/^Teg/.test(p));
export interface Rpd { /** A pipe's bit, a machine's name, or '' for taking out. */ what: number | string; /** The colour it works in. */ lay: number; dir: number; /** A filter's or a mixer's third mouth is on the other side. */ flip?: boolean; /** Lays as its owner walks. */ walk: boolean; /** The last tile it did that on. */ last: number }
export const rpdOf = (e: Ent): Rpd => (e.rpd ??= { what: D.first, lay: D.first, dir: 2, walk: false, last: -1 });
const tell = (w: World, a: Ent, s: string, warn = false) => { w.tell(a.id, s, warn ? 'warn' : undefined); return !warn; };
const near = (a: Ent, k: number, W: number) => Math.hypot((k % W) + 0.5 - a.x, Math.floor(k / W) + 0.5 - a.y) <= D.reach;

/** Used on a tile, or on whatever stands there. */
export function rpdAt(w: World, a: Ent, it: Ent, x: number, y: number, t?: Ent): boolean {
  const s = rpdOf(it), tx = Math.floor(x), ty = Math.floor(y); if (!w.inside(tx, ty) || tx < 2 || ty < 2 || tx > w.w - 3 || ty > w.h - 3) return false; const k = w.at(tx, ty); if (!near(a, k, w.w)) return tell(w, a, 'Too far away.', true);
  if (s.what === '') return takeOut(w, a, it, k, t);
  if (typeof s.what === 'number') { const bad = room4(w, k, '', s.what, true); if (bad) return tell(w, a, bad, true); if ((it.busyUntil ?? 0) > w.tick) return false; it.busyUntil = w.ticks(D.pipe); fitOut(w, a, k, '', s.what, 0); return true; }
  const p = s.what, mine = pieceOn(w, k); if (mine && (plain(mine.p) === p || t === mine)) { a.body!.ui = mine.id; return true; } // tapping one that is there opens it, dispenser or no
  const bad = room4(w, k, p, 0, true, s.lay); if (bad) return tell(w, a, bad, true); w.sound('spark', a.x, a.y, 0.4, 7);
  return begin(w, a, `Building ${PROTOS[p].name}`, D.machine, () => { const why = room4(w, k, p, 0, true, s.lay); if (why || it.holder !== a.id) return void (why && tell(w, a, why, true)); const over = s.flip && HANDED.test(p), dir = along(w, k, p, s.dir, s.lay); if (dir !== s.dir) tell(w, a, 'Turned to run along the pipe.'); fitOut(w, a, k, over ? `${p}Flipped` : p, 0, over ? dir ^ 1 : dir, s.lay); }, 0, 'build', true);
}
const plain = (p: string) => p.replace(/Flipped$/, ''), HANDED = /^Gas(Filter|Mixer)$/;
/** Set across the run of a pipe, a pump would join nothing: it goes along it instead. */
function along(w: World, k: number, p: string, dir: number, lay: number): number {
  if (!FITTING.test(p)) return dir; const on = (d: number) => [[1, -w.w], [2, w.w], [4, 1], [8, -1]].filter(([bit, o]) => mouthsOf('GasValve', d) & bit && (w.under[k + o] & (lay || ALLPIPE) || [...w.on((k + o) % w.w, Math.floor((k + o) / w.w))].some((i) => w.fittings.has(i) && FITTING.test(w.get(i)!.p)))).length, turned = [2, 3, 0, 1][dir];
  return !on(dir) && on(turned) === 2 ? turned : dir;
}
const pieceOn = (w: World, k: number) => [...w.on(k % w.w, Math.floor(k / w.w))].map((i) => w.get(i)!).find((q) => (w.fittings.has(q.id) || /^GasVent/.test(q.p)) && MAKE.includes(plain(q.p)));
function takeOut(w: World, a: Ent, it: Ent, k: number, t?: Ent): boolean {
  const s = rpdOf(it), find = () => { const q = pieceOn(w, k); if (q && (!t || q === t || FITTING.test(q.p))) return q; return w.under[k] & s.lay ? s.lay : (PIPING.find((b) => w.under[k] & b) ?? 0) /* what the crew laid before what the station needs */; }, was = find(); if (!was) return tell(w, a, 'There is no pipe there.', true);
  return begin(w, a, 'Taking it out', D.out, () => { if (it.holder !== a.id) return; const q = find(); if (!q) return; if (typeof q === 'number') w.setTile(k, { under: w.under[k] & ~q }); else { w.remove(q); w.rewire = true; } w.sound('deconstruct', (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5, 0.6, 9); w.log(a.id, `took out ${typeof q === 'number' ? 'pipe' : `a ${q.def.name}`} at ${k % w.w},${Math.floor(k / w.w)}`); }, 0, 'build', true);
}
/** Ten times a second, for those laying pipe as they go. */
export function rpdTick(w: World) {
  for (const id of w.layers) { const it = w.get(id), s = it?.rpd, a = it ? w.get(it.holder) : undefined; if (!it || !s?.walk || typeof s.what !== 'number' || !a?.body || a.body.hands[a.body.active] !== id || a.body.life.state) { if (!it || !s?.walk) w.layers.delete(id); continue; } const k = w.at(Math.floor(a.x), Math.floor(a.y)); if (k === s.last) continue; const was = s.last, bit = s.what, dx = (k % w.w) - (was % w.w), put = (q: number) => { if (!room4(w, q, '', bit, true)) fitOut(w, a, q, '', bit, 0); }; s.last = k; put(k);
    if (was >= 0 && Math.abs(dx) === 1 && Math.abs(k - was - dx) === w.w && w.under[was] & bit) { const l = [k - dx, was + dx]; if (!l.some((q) => w.under[q] & bit)) { const q = l.find((q) => !room4(w, q, '', bit, true)); if (q != null) put(q); } } // round the corner of a step taken slantwise
  }
}
/** What it is set to do, for whoever is holding it to see where it would go. */
export const laying = (e: Ent) => { const s = rpdOf(e); return [typeof s.what === 'string' && s.flip && HANDED.test(s.what) ? `${s.what}Flipped` : s.what, s.lay, s.flip && typeof s.what === 'string' && HANDED.test(s.what) ? s.dir ^ 1 : s.dir]; };
export function rpdPanel(e: Ent): object | null { if (e.p !== 'RPD') return null; const s = rpdOf(e); return { kind: 'rpd', what: s.what, lay: s.lay, dir: s.dir, walk: s.walk, ...(typeof s.what === 'string' && HANDED.test(s.what) && { flip: !!s.flip }), pipes: LAID.map(([, name, bit]) => [bit, name]), make: MAKE.map((p) => [p, PROTOS[p].name, (P.note as Record<string, string>)[p] ?? '']) }; }
export function rpdRun(w: World, a: Ent, e: Ent, what: string, v: number, str: string): boolean | null {
  if (e.p !== 'RPD') return null; if (e.holder !== a.id) return false; const s = rpdOf(e), ok = () => { w.touch(e); a.body!.invVer++; w.sound('click', a.x, a.y, 0.3, 4); return true; };
  switch (what) {
    case 'pipe': if (!LAID.some((l) => l[2] === v)) return false; s.what = s.lay = v; return ok(); case 'lay': if (v && !LAID.some((l) => l[2] === v)) return false; s.lay = v; return ok();
    case 'make': if (!MAKE.includes(str)) return false; if (typeof s.what === 'number') s.lay = 0; s.what = str; return ok(); case 'out': s.what = ''; return ok(); case 'dir': if (![0, 1, 2, 3].includes(v)) return false; s.dir = v; return ok();
    case 'flip': s.flip = !s.flip; return ok();
    case 'walk': s.walk = !s.walk; s.last = -1; if (s.walk) { w.layers.add(e.id); if (typeof s.what !== 'number') s.what = s.lay || D.first; } else w.layers.delete(e.id); return ok();
  } return false;
}
