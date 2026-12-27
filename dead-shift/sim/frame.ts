// Machines, computers and doors built up from a bare frame, a board and parts, and taken back down to them.
// What each board needs is SS14's; the frame only checks that it is all there.
import { GRAPHS, MATERIALS, PROTOS } from './content.ts';
import { ACCESS } from './content.ts';
import { drop } from './combat.ts';
import { begin } from './life.ts';
import { DOOR } from './world.ts';
import type { Ent, World } from './world.ts';
import { give, has, take } from './build.ts';
import { loomOf } from './wires.ts';

export const FRAMES: Record<string, { p: string; n: number; s: number }> = { machine: { p: 'UnfinishedMachineFrame', n: 5, s: 2.5 }, computer: { p: 'ComputerFrame', n: 5, s: 2.5 }, door: { p: 'AirlockAssembly', n: 4, s: 2 } };
const BOARD = new Map<string, string>(); for (const [id, p] of Object.entries(PROTOS)) if (p.board && PROTOS[p.board.makes] && !BOARD.has(p.board.makes)) BOARD.set(p.board.makes, id);
export const boardFor = (p: string) => BOARD.get(p.replace(/^TelecomServerFilled.*/, 'TelecomServer'));
const stackName = (t: string) => MATERIALS[t]?.name.toLowerCase() ?? t.toLowerCase();
interface Need { k: string; tag: boolean; n: number; p: string }
const needs = (b: Ent): Need[] => [...Object.entries(b.def.board!.stacks).map(([k, n]) => ({ k, tag: false, n, p: '' })), ...Object.entries(b.def.board!.tags).map(([k, [n, p]]) => ({ k, tag: true, n, p }))];
const wants = (b: Ent, f: Ent) => needs(b).map((q) => ({ ...q, n: q.n - (f.parts?.[q.k] ?? 0) })).filter((q) => q.n > 0);
const label = (q: Need) => `${q.n} ${q.tag ? (PROTOS[q.p]?.name ?? q.k).toLowerCase() : stackName(q.k)}`;
const boardIn = (w: World, f: Ent) => w.get(f.items?.[0] ?? 0);
/** What it is waiting for, in words. */
export function nextFor(w: World, f: Ent): string {
  const b = boardIn(w, f); if (f.p === 'UnfinishedMachineFrame') return 'It needs wiring: one length of low voltage cable.';
  if (f.p === 'MachineFrame') { if (!b) return 'It needs a machine board.'; const l = wants(b, f); return l.length ? `The ${b.def.name} needs ${l.map(label).join(', ')}.` : 'Everything is in. A screwdriver finishes it.'; }
  if (f.p === 'ComputerFrame') return ['It needs a computer board.', 'Screw the board in.', 'It needs 5 low voltage cable.', 'It needs 2 glass for the screen.', 'A screwdriver finishes it.'][f.work ?? 0];
  if (f.p === 'AirlockAssembly') return ['It needs 5 low voltage cable.', 'It needs door electronics. Set who it opens for by using them in your hand first.', `A screwdriver finishes it.${f.parts?.glass ? '' : ' One reinforced glass first makes a glass door.'}`][f.work ?? 0]; return '';
}
const finish = (w: World, a: Ent, f: Ent, p: string) => { const { x, y, dir } = f, b = boardIn(w, f); if (b) w.remove(b); w.remove(f); const e = w.create(p, x, y, dir); e.still = true; w.rewire = true; w.refreshSolid(e); w.sound('deconstruct', x, y, 0.7, 10); w.log(a.id, `built a ${e.def.name}`); w.round?.count('built', a.id); return e; };
const gone = (w: World, f: Ent, l: [string, number][]) => { const { x, y } = f; for (const i of [...(f.items ?? [])]) { const q = w.get(i); if (q) w.toFloor(q, x, y); } w.remove(f); for (const [p, n] of l) drop(w, p, n, x, y); w.sound('deconstruct', x, y, 0.7, 10); };

/** Anything used on a frame, or a crowbar on a finished machine with its panel open. Null when it means nothing. */
export function workFrame(w: World, a: Ent, it: Ent, t: Ent): boolean | null {
  const say = (s: string) => { w.tell(a.id, s); return true; }, mat = it.def.stack?.type, tell = () => { if (w.get(t.id)) w.tell(a.id, nextFor(w, t)); }, noise = (n: string) => w.sound(n, t.x, t.y, 0.5, 7);
  const load = () => { t.items ??= []; w.put(it, t, 'store'); noise('click'); tell(); return true; };
  const use = (n: number, sec: number, then: () => void) => { if (mat !== 'Cable' && mat !== 'Glass' && mat !== 'ReinforcedGlass') return null; if ((it.count ?? 1) < n) return say(`That takes ${n}.`); return begin(w, a, 'Building', sec, () => { if (!w.get(t.id) || !take(w, a, it, n)) return; then(); noise('build'); }, t.id, 'build'); };
  if (t.p === 'UnfinishedMachineFrame') {
    if (mat === 'Cable') return use(1, 0.5, () => { const { x, y, dir } = t; w.remove(t); const f = w.create('MachineFrame', x, y, dir); f.still = true; f.items = []; w.tell(a.id, nextFor(w, f)); });
    if (has(it, 'Screwing')) return begin(w, a, 'Taking the frame apart', 2, () => { if (w.get(t.id)) gone(w, t, [['SheetSteel1', 5]]); }, t.id, 'screwdriver'); return null;
  }
  if (t.p === 'MachineFrame') {
    const b = boardIn(w, t); if (!b) { if (it.def.board && !it.def.board.screen) return load(); if (it.def.board) return say('That board is for a computer.'); if (has(it, 'Cutting')) return begin(w, a, 'Cutting the wiring out', 0.25, () => { if (!w.get(t.id)) return; const { x, y, dir } = t; gone(w, t, [['CableApcStack1', 1]]); w.create('UnfinishedMachineFrame', x, y, dir).still = true; }, t.id, 'wirecutter'); return null; }
    const l = wants(b, t); if (has(it, 'Prying')) return begin(w, a, 'Pulling the board out', 2, () => { if (!w.get(t.id)) return; for (const q of needs(b)) for (let i = t.parts?.[q.k] ?? 0; i > 0; i--) drop(w, q.tag ? q.p : sheetOf(q.k), 1, t.x, t.y); t.parts = {}; w.toFloor(b, t.x, t.y); t.items = []; }, t.id, 'crowbar');
    if (has(it, 'Screwing')) { if (l.length) return say(nextFor(w, t)); return begin(w, a, 'Closing it up', 0.5, () => { if (w.get(t.id) && !wants(b, t).length) finish(w, a, t, b.def.board!.makes); }, t.id, 'screwdriver'); }
    const q = l.find((n) => (n.tag ? it.def.tags?.includes(n.k) || it.p === n.p : mat === n.k)); if (!q) return null; t.parts ??= {};
    if (q.tag) { w.remove(it); a.body!.invVer++; a.body!.lookVer++; t.parts[q.k] = (t.parts[q.k] ?? 0) + 1; } else { const n = Math.min(q.n, it.count ?? 1); if (!take(w, a, it, n)) return false; t.parts[q.k] = (t.parts[q.k] ?? 0) + n; } noise('click'); tell(); return true;
  }
  if (t.p === 'ComputerFrame') {
    const i = t.work ?? 0, on = (n: number) => { t.work = n; tell(); }; if (i === 0) { if (it.def.board?.screen) { t.work = 1; return load(); } if (it.def.board) return say('That board is for a machine, not a computer.'); if (has(it, 'Screwing')) return begin(w, a, 'Taking the frame apart', 2, () => { if (w.get(t.id)) gone(w, t, [['SheetSteel1', 5]]); }, t.id, 'screwdriver'); return null; }
    if (i === 1) { if (has(it, 'Screwing')) { noise('screwdriver'); on(2); return true; } if (has(it, 'Prying')) { const b = boardIn(w, t); if (b) w.toFloor(b, t.x, t.y); t.items = []; on(0); return true; } return null; }
    if (i === 2) return mat === 'Cable' ? use(5, 0.5, () => on(3)) : null; if (i === 3) return mat === 'Glass' ? use(2, 0.5, () => on(4)) : null; if (has(it, 'Screwing')) { const b = boardIn(w, t); if (b) finish(w, a, t, b.def.board!.makes); return true; } return null;
  }
  if (t.p === 'AirlockAssembly') {
    const i = t.work ?? 0; if (i === 0) { if (mat === 'Cable') return use(5, 2.5, () => { t.work = 1; tell(); }); if (has(it, 'Welding')) return begin(w, a, 'Cutting it up', 3, () => { if (w.get(t.id)) gone(w, t, [['SheetSteel1', 4]]); }, t.id, 'welder'); return null; }
    if (i === 1) { if (it.p === 'DoorElectronics') return begin(w, a, 'Fitting the electronics', 3, () => { if (!w.get(t.id) || t.work !== 1 || !w.get(it.id)) return; t.work = 2; load(); }, t.id, 'build'); if (has(it, 'Cutting')) return begin(w, a, 'Cutting the wiring out', 2.5, () => { if (!w.get(t.id)) return; t.work = 0; drop(w, 'CableApcStack1', 5, t.x, t.y); }, t.id, 'wirecutter'); return null; }
    if (mat === 'ReinforcedGlass' && !t.parts?.glass) return use(1, 1, () => { t.parts = { glass: 1 }; tell(); });
    if (has(it, 'Screwing')) return begin(w, a, 'Closing it up', 2.5, () => { if (!w.get(t.id)) return; const b = boardIn(w, t), locks = b?.access?.map((x) => [x]), d = finish(w, a, t, t.parts?.glass ? 'AirlockGlass' : 'Airlock'); d.reader = locks ?? []; }, t.id, 'screwdriver'); return null;
  }
  if (!t.loom?.open || !has(it, 'Prying')) return null;
  if (t.door) { // SS14: a door comes apart only shut, with every wire cut
    if (t.def.door!.firelock || t.door.state !== DOOR.closed || t.bolt || t.loom.cut.length < loomOf(w, t.def.wires!).length) return t.powered === false ? null : say('Every wire has to be cut before it comes apart.');
    return begin(w, a, 'Taking the door apart', 5, () => { if (!w.get(t.id) || t.door!.state !== DOOR.closed) return; const { x, y, dir } = t, l = t.reader ?? t.def.reader ?? []; w.remove(t); const e = w.create('DoorElectronics', x, y); e.access = l.flat(); w.toFloor(e, x, y); const f = w.create('AirlockAssembly', x, y, dir); f.still = true; f.work = 1; w.sound('deconstruct', x, y, 0.7, 10); w.log(a.id, `took apart the ${t.def.name}`); }, t.id, 'crowbar');
  }
  const board = boardFor(t.p); if (!board || t.items?.length) return board ? say('Empty it first.') : null;
  return begin(w, a, `Taking the ${t.def.name} apart`, 2, () => {
    if (!w.get(t.id)) return; const { x, y, dir } = t, screen = !!PROTOS[board].board!.screen; for (const [m, n] of Object.entries(t.shop?.mats ?? {})) { const p = sheetOf(m); if (n >= 100 && PROTOS[p]) drop(w, p, Math.floor(n / 100), x, y); } w.remove(t);
    const f = w.create(screen ? 'ComputerFrame' : 'MachineFrame', x, y, dir), b = w.create(board, x, y); f.still = true; f.items = []; w.put(b, f, 'store'); if (screen) f.work = 4; else { f.parts = {}; for (const q of needs(b)) f.parts[q.k] = q.n; } w.rewire = true; w.sound('deconstruct', x, y, 0.7, 10); w.log(a.id, `took apart the ${t.def.name}`);
  }, t.id, 'crowbar');
}
const sheetOf = (type: string) => { const l = Object.entries(PROTOS).filter(([, p]) => p.stack?.type === type && p.item).sort((a, b) => a[1].stack!.count - b[1].stack!.count); return l[0]?.[0] ?? 'SheetSteel1'; };

/** The lock settings on loose door electronics. */
export const lockPanel = (e: Ent): object | null => (e.p === 'DoorElectronics' ? { kind: 'locks', on: e.access ?? [], all: ACCESS } : null);
export function lockRun(w: World, a: Ent, e: Ent, what: string): boolean | null {
  const m = /^lock:(\w+)$/.exec(what); if (!m || e.p !== 'DoorElectronics') return null; if (!ACCESS.some(([k]) => k === m[1])) return false; const l = new Set(e.access ?? []); if (!l.delete(m[1])) l.add(m[1]); e.access = [...l]; w.sound('click', a.x, a.y, 0.3, 4); return true;
}
void GRAPHS; void give;
