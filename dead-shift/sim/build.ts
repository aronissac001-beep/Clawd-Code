// Building, taking apart and mending. The steps come from SS14's construction graphs in
// content/generated/misc.json; this file only knows how to carry a step out.
import { toolsOf } from './handy.ts';
import { pipeRecipes, plumb, unplumb } from './pipes.ts';
import { bare as lifted, tuck } from './underhand.ts';
import { FRAMES, nextFor, workFrame } from './frame.ts';
import { workPanel } from './wires.ts';
import { craft } from './crafts.ts';
import { stand, openLocker } from './systems.ts';
import { GRAPHS, MATERIALS, PROTOS } from './content.ts';
import type { Edge, Step } from './content.ts';
import { DOOR, HANDS } from './world.ts';
import type { Ent, World } from './world.ts';
import { HV, LV, MV } from './map.ts';
import { begin } from './life.ts';
import { drop, shock } from './combat.ts';
import { scatter } from './systems.ts';

const NOISE: Record<string, string> = { Welding: 'welder', Prying: 'crowbar', Screwing: 'screwdriver', Anchoring: 'ratchet', Cutting: 'wirecutter' };
export const has = (it: Ent | undefined, tool: string) => toolsOf(it).includes(tool) && (tool !== 'Welding' || !!it?.on);
/** Uses up part of a stack. */
export function take(w: World, a: Ent, it: Ent, n: number): boolean {
  if ((it.count ?? 1) < n) return false;
  it.count = (it.count ?? 1) - n; if (it.count <= 0) w.remove(it); a.body!.invVer++; a.body!.lookVer++; return true;
}
/** Hands someone new material, joining a stack they already hold. */
export function give(w: World, a: Ent, id: string, n: number) {
  const type = PROTOS[id]?.stack?.type;
  for (const h of a.body!.hands) { const s = w.get(h); if (s?.def.stack && s.def.stack.type === type && (s.count ?? 1) + n <= (MATERIALS[type]?.max ?? 30)) { s.count = (s.count ?? 1) + n; a.body!.invVer++; return; } }
  const e = w.create(id, a.x, a.y); if (e.def.stack) e.count = n;
  const i = a.body!.hands.findIndex((h) => !h); if (i >= 0) w.put(e, a, HANDS[i]); else w.toFloor(e, ...scatter(w, a.x, a.y));
}
const fits = (s: Step, it: Ent) => (s.tool ? has(it, s.tool) : it.def.stack?.type === s.mat && (it.count ?? 1) >= s.n!);
const stepName = (s: Step) => (s.tool ? ({ Welding: 'Welding', Prying: 'Prying', Screwing: 'Unscrewing', Anchoring: 'Wrenching', Cutting: 'Cutting' } as Record<string, string>)[s.tool] ?? s.tool : 'Building');

/** What a person could make right now from what is in their active hand. */
export interface Recipe { id: string; name: string; icon: string; cost: [string, number][]; time: number; tile: boolean }
interface Def { id: string; graph: string; to: string; tile: boolean }
const RECIPES: Def[] = [
  { id: 'girder', graph: 'Girder', to: 'girder', tile: true }, { id: 'grille', graph: 'Grille', to: 'grille', tile: true },
  { id: 'window', graph: 'Window', to: 'window', tile: true }, { id: 'rwindow', graph: 'Window', to: 'reinforcedWindow', tile: true },
  { id: 'frame', graph: 'Table', to: 'TableFrame', tile: true }, { id: 'counter', graph: 'Table', to: 'CounterMetalFrame', tile: true }, { id: 'woodcounter', graph: 'Table', to: 'CounterWoodFrame', tile: true }, { id: 'rods', graph: 'MetalRod', to: 'MetalRod', tile: false }, { id: 'rglass', graph: 'Glass', to: 'SheetRGlass', tile: false },
];
const edgeOf = (r: Def): Edge => GRAPHS[r.graph].nodes[GRAPHS[r.graph].start].edges.find((e) => e.to === r.to)!;
const makes = (r: Def) => GRAPHS[r.graph].nodes[r.to].entity!;
export function recipesFor(w: World, a: Ent): Recipe[] {
  const it = w.get(a.body!.hands[a.body!.active]), t = it?.def.stack?.type; if (!t) return [];
  const list = RECIPES.filter((r) => edgeOf(r).steps.some((s) => s.mat === t)).map((r) => ({ id: r.id, name: PROTOS[makes(r)].name, icon: r.id === 'grille' ? 'PartRodMetal' : makes(r), cost: edgeOf(r).steps.map((s) => [MATERIALS[s.mat!]?.name ?? s.mat!, s.n!] as [string, number]), time: edgeOf(r).steps.reduce((n, s) => n + s.time, 0), tile: r.tile }));
  if (t === 'Steel') for (const [k, f] of Object.entries(FRAMES)) list.push({ id: `frame-${k}`, name: PROTOS[f.p].name, icon: f.p, cost: [['Steel', f.n]], time: f.s, tile: true });
  if (t === 'MetalRod') list.push({ id: 'lattice', name: 'lattice', icon: 'PartRodMetal', cost: [['Metal rod', 1]], time: 0, tile: true });
  if (t === 'Steel') list.push({ id: 'tiles', name: 'floor tiles (4)', icon: 'FloorTileItemSteel', cost: [['Steel', 1]], time: 0, tile: false });
  if (t === 'Steel') list.push(...pipeRecipes());
  return list;
}

const near = (a: Ent, x: number, y: number) => Math.hypot(Math.max(Math.abs(a.x - x) - 0.5, 0), Math.max(Math.abs(a.y - y) - 0.5, 0)) <= 1.5;
const mats = (w: World, a: Ent, s: Step) => a.body!.hands.map((h) => w.get(h)).find((i) => !!i && i.def.stack?.type === s.mat && (i.count ?? 1) >= s.n!);

/** Starts one recipe, on a tile if it is that kind. */
export function make(w: World, a: Ent, id: string, x: number, y: number): boolean {
  const it = w.get(a.body!.hands[a.body!.active]), tx = Math.floor(x), ty = Math.floor(y), k = w.at(tx, ty), no = (t: string) => { w.tell(a.id, t, 'warn'); return false; };
  { const did = craft(w, a, id, x, y); if (did != null) return did; }
  if (id === 'tiles') { if (!it || it.def.stack?.type !== 'Steel') return false; take(w, a, it, 1); give(w, a, 'FloorTileItemSteel', 4); w.sound('drop', a.x, a.y, 0.4); return true; }
  const fr = Object.hasOwn(FRAMES, id.replace(/^frame-/, '')) && id.startsWith('frame-') ? FRAMES[id.slice(6)] : null; if (fr) {
    const free = () => (!Number.isFinite(x) || !Number.isFinite(y) || !w.inside(tx, ty) || !near(a, tx + 0.5, ty + 0.5) ? 'Too far away.' : !w.floor[k] ? 'It needs a floor to stand on.' : w.wallId(k) || w.blocked(tx, ty) || [...w.near(tx + 0.5, ty + 0.5, 0.9)].some((o) => !!o.body && !o.body.inside && Math.abs(o.x - tx - 0.5) < 0.78 && Math.abs(o.y - ty - 0.5) < 0.78) ? 'Something is in the way.' : null), bad = free(); if (bad) return no(bad); if (it?.def.stack?.type !== 'Steel' || (it.count ?? 1) < fr.n) return no(`That takes ${fr.n} steel.`);
    return begin(w, a, `Building ${PROTOS[fr.p].name}`, fr.s, () => { const why = free(); if (why) return void no(why); if (!w.get(it.id) || !take(w, a, it, fr.n)) return; const e = w.create(fr.p, tx + 0.5, ty + 0.5); e.still = true; w.refreshSolid(e); w.sound('deconstruct', tx + 0.5, ty + 0.5, 0.7, 10); w.tell(a.id, nextFor(w, e)); }, 0, 'build', true);
  }
  const r = RECIPES.find((q) => q.id === id);
  if (id !== 'lattice' && !r && !/^(pipe|fit)-/.test(id)) return false;
  if (r && !r.tile) {
    const e = edgeOf(r); if (!e.steps.every((s) => mats(w, a, s))) return no(`That takes ${e.steps.map((s) => `${s.n} ${MATERIALS[s.mat!].name.toLowerCase()}`).join(' and ')}, in your hands.`);
    for (const s of e.steps) take(w, a, mats(w, a, s)!, s.n!); give(w, a, makes(r), e.count ?? 1); w.sound('drop', a.x, a.y, 0.4); return true;
  }
  if (!Number.isFinite(x) || !Number.isFinite(y) || !w.inside(tx, ty) || tx < 2 || ty < 2 || tx > w.w - 3 || ty > w.h - 3) return false;
  if (!near(a, tx + 0.5, ty + 0.5)) return no('Too far away.');
  { const did = plumb(w, a, id, k); if (did != null) return did; }
  if (id === 'lattice') return it?.def.stack?.type === 'MetalRod' ? layFloor(w, a, it, k) : no('That takes a metal rod, in your active hand.');
  const e = edgeOf(r!), wall = w.wallId(k), glass = r!.graph === 'Window';
  const occupied = () => [...w.near(tx + 0.5, ty + 0.5, 0.9)].some((o) => !o.holder && ((o.body && !o.body.inside && Math.abs(o.x - tx - 0.5) < 0.78 && Math.abs(o.y - ty - 0.5) < 0.78) || (!o.def.item && !o.body && Math.floor(o.x) === tx && Math.floor(o.y) === ty && (o.door || o.locker || o.def.layers?.includes('MachineLayer') || o.def.layers?.includes('TableLayer')))));
  const free = () => (wall !== w.wallId(k) ? 'Something changed there.' : !w.floor[k] ? 'It needs a floor to stand on.' : wall && !(glass && /Grille/.test(wall)) ? 'Something is already built there.' : occupied() ? 'Something is in the way.' : null);
  const bad = free(); if (bad) return no(bad);
  const s = e.steps.at(-1)!; if (!e.steps.every((q) => mats(w, a, q))) return no(`That takes ${e.steps.map((q) => `${q.n} ${MATERIALS[q.mat!].name.toLowerCase()}`).join(' and ')}.`);
  return begin(w, a, `Building ${PROTOS[makes(r!)].name}`, e.steps.reduce((n, q) => n + q.time, 0) || s.time, () => {
    const why = free(); if (why) return void no(why);
    for (const q of e.steps) { const m = mats(w, a, q); if (!m) return; take(w, a, m, q.n!); }
    if (r!.graph === 'Table') { w.create(makes(r!), tx + 0.5, ty + 0.5).still = true; }
    else w.setTile(k, { wall: makes(r!), ...(glass && wall ? { grille: wall === 'Grille' ? 1 : 2 } : {}) });
    w.sound('deconstruct', tx + 0.5, ty + 0.5, 0.7, 10); w.log(a.id, `built a ${PROTOS[makes(r!)].name} at ${tx},${ty}`);
  }, 0, 'build', true); // SS14: being hurt stops you starting something new, but not working on what stands
}

const NODE = new Map<string, { graph: string; node: string }>();
for (const [g, def] of Object.entries(GRAPHS)) for (const [n, node] of Object.entries(def.nodes)) if (node.entity && !NODE.has(node.entity)) NODE.set(node.entity, { graph: g, node: n });

/** Using something on a built tile: the next step of taking it apart or carrying it on, or mending it. */
export function workTile(w: World, a: Ent, it: Ent, k: number): boolean {
  const id = w.wallId(k); if (!id) return false;
  const x = (k % w.w) + 0.5, y = Math.floor(k / w.w) + 0.5; if (!near(a, x, y)) { w.tell(a.id, 'Too far away.'); return true; }
  const def = PROTOS[id], glass = it.def.stack?.type;
  if (/Welding/.test(String(it.def.tool)) && !it.on) { w.tell(a.id, 'Light the welder first: use it in your hand.'); return true; }
  if (w.tileHurt.get(k) && has(it, 'Welding')) return begin(w, a, `Mending ${def.name}`, def.weldable?.time ?? 2, () => { if (w.wallId(k) !== id) return; w.tileHurt.delete(k); w.mark(k); w.sound('welder', x, y, 0.6); w.tell(a.id, `You mend the ${def.name}.`); w.log(a.id, `mended a ${def.name}`); }, 0, 'welder');
  // A sheet of glass on a bare grille is a window, without a trip to the building menu.
  if (/^Grille/.test(id) && (glass === 'Glass' || glass === 'ReinforcedGlass') && id === 'Grille') return make(w, a, glass === 'Glass' ? 'window' : 'rwindow', x, y);
  const where = NODE.get(id); if (!where) return false;
  const work = w.tileWork.get(k), edges = GRAPHS[where.graph].nodes[where.node].edges;
  const edge = work ? edges.find((e) => e.to === work.to) : edges.find((e) => fits(e.steps[0], it)); if (!edge) return false;
  const i = work?.step ?? 0, s = edge.steps[i];
  if (!fits(s, it)) { if (it.def.tool || it.def.stack) { w.tell(a.id, `Next: ${s.tool ? `use something for ${s.tool.toLowerCase()}` : `${s.n} ${MATERIALS[s.mat!].name.toLowerCase()}`}.`); return true; } return false; }
  if (s.tool === 'Cutting' && /Grille/.test(id) && shock(w, a, k)) return true;
  return begin(w, a, `${stepName(s)} ${def.name}`, s.time, () => {
    if (w.wallId(k) !== id || (w.tileWork.get(k)?.step ?? 0) !== i) return;
    if (s.mat && !take(w, a, it, s.n!)) return;
    if (i + 1 < edge.steps.length) { w.tileWork.set(k, { to: edge.to, step: i + 1 }); const n = edge.steps[i + 1]; w.sound(NOISE[s.tool ?? ''] ?? 'build', x, y, 0.5); w.tell(a.id, `Next: ${n.tool?.toLowerCase() ?? n.mat} (${i + 2} of ${edge.steps.length}).`); return; }
    for (const g of edge.give) drop(w, g.id, g.n, a.x, a.y);
    if (edge.gone) w.setTile(k, /Window/.test(id) ? { wall: w.grille[k] === 1 ? 'Grille' : w.grille[k] === 2 ? 'GrilleBroken' : null, grille: 0 } : { wall: null });
    else w.setTile(k, { wall: GRAPHS[where.graph].nodes[edge.to].entity! });
    w.sound('deconstruct', x, y, 0.7, 10); w.log(a.id, `turned a ${def.name} at ${k % w.w},${Math.floor(k / w.w)} into ${edge.to}`);
  }, 0, NOISE[s.tool ?? ''] ?? 'build');
}

/** What each kind of tile is once it is down. */
const LAYS: Record<string, string> = { FloorTileSteel: 'FloorSteel', FloorTileWood: 'FloorWood', FloorTileWhite: 'FloorWhite', FloorTileDark: 'FloorDark' };
const CABLES: [number, string, string][] = [[HV, 'CableHV', 'CableHVStack1'], [MV, 'CableMV', 'CableMVStack1'], [LV, 'Cable', 'CableApcStack1']];
/** Using something on bare floor: tiles, cables, prying. Returns null when it means nothing here. */
export function workFloor(w: World, a: Ent, it: Ent, k: number): boolean | null {
  const f = w.floorId(k), x = (k % w.w) + 0.5, y = Math.floor(k / w.w) + 0.5; if (!near(a, x, y)) return null;
  const bare = f === 'Plating' || f === 'PlatingDamaged' || f === 'Lattice';
  if (it.def.cable) {
    if (!bare) { if (!f) return null; w.tell(a.id, 'Pry up the floor tile first.'); return true; }
    if (w.under[k] & it.def.cable) { w.tell(a.id, 'There is already one of those here.'); return true; }
    const c = it.def.cable; if (!take(w, a, it, 1)) return false; w.setTile(k, { under: w.under[k] | c }); w.sound('drop', x, y, 0.5); w.log(a.id, `laid cable at ${k % w.w},${Math.floor(k / w.w)}`); return true;
  }
  if (has(it, 'Cutting') && bare) {
    const c = CABLES.find(([b]) => w.under[k] & b); if (!c) return null;
    return begin(w, a, 'Cutting cable', 1, () => { if (!(w.under[k] & c[0]) || shock(w, a, k, c[0])) return; w.setTile(k, { under: w.under[k] & ~c[0] }); drop(w, c[2], 1, x, y); w.sound('wirecutter', x, y, 0.7); w.log(a.id, `cut a cable at ${k % w.w},${Math.floor(k / w.w)}`); }, 0, 'wirecutter');
  }
  { const did = unplumb(w, a, it, k); if (did != null) return did; }
  if (has(it, 'Prying') && f && !bare) return begin(w, a, 'Prying up the floor', 1, () => { if (w.floorId(k) !== f) return; w.setTile(k, { floor: 'Plating' }); lifted(w, k); drop(w, `FloorTileItem${/^FloorWood/.test(f) ? 'Wood' : /^Floor(White|Dark)/.exec(f)?.[1] ?? 'Steel'}`, 1, x, y); w.sound('crowbar', x, y, 0.6); }, 0, 'crowbar');
  if (LAYS[it.def.stack?.type ?? ''] && (f === 'Plating' || f === 'Lattice')) return layFloor(w, a, it, k);
  if (it.def.stack?.type === 'MetalRod' && !f) return layFloor(w, a, it, k);
  return null;
}
function layFloor(w: World, a: Ent, it: Ent, k: number): boolean {
  const f = w.floorId(k), rod = it.def.stack?.type === 'MetalRod';
  if (rod && f) { w.tell(a.id, 'Lattice goes over open space.'); return false; }
  if (!take(w, a, it, 1)) return false;
  w.setTile(k, { floor: rod ? 'Lattice' : f === 'Lattice' ? 'Plating' : LAYS[it.def.stack!.type] }); if (!rod && f !== 'Lattice') tuck(w, k); w.sound('deconstruct', (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5, 0.5, 8); return true;
}

/** SS14: a door without power can be forced bare-handed, ten times slower than with a crowbar. A firelock on a doorstep gives way too, so that nobody is shut in an airless room for want of a tool. */
export const forceable = (w: World, t: Ent) => !!t.door && t.p !== 'BlastDoor' && (!t.def.door!.firelock || !!w.trouble(t) || !!t.mode) && (t.powered === false || !!t.sill) && t.door.state === DOOR.closed && !t.welded && !t.bolt;
export function force(w: World, a: Ent, t: Ent): boolean {
  if (!forceable(w, t) || a.body!.cuffs) return false; w.tell(a.id, 'You get your fingers into the gap and pull. A crowbar would be quicker.');
  return begin(w, a, 'Forcing it open', 15, () => { if (!forceable(w, t)) return; t.door!.state = DOOR.opening; t.door!.until = w.ticks(0.4); t.busyUntil = w.ticks(t.def.door!.firelock ? 5 : 0); w.refreshSolid(t); w.sound('metal_hit', t.x, t.y, 0.8, 12); w.log(a.id, `forced open the ${t.def.name} by hand`); }, t.id, 'crowbar', !t.sill);
}

/** What this tool would do to that, for the menu. */
export function workName(it: Ent, t: Ent): string | null {
  if (t.locker && !t.locker.open && !t.def.locker!.tray && has(it, 'Welding')) return t.welded ? 'Cut weld' : 'Weld shut'; const node = t.def.graph && !t.def.item && GRAPHS[t.def.graph.id]?.nodes[t.def.graph.node]; if (!node) return null;
  const e = node.edges.find((q) => fits(q.steps[t.work ?? 0] ?? q.steps[0], it)); return !e ? null : e.gone || e.to === GRAPHS[t.def.graph!.id].start || it.def.tool ? 'Take apart' : 'Build on';
}
/** Tools on doors, machines and furniture. Null when the tool has no business there. */
export function workThing(w: World, a: Ent, it: Ent, t: Ent): boolean | null {
  { const did = workFrame(w, a, it, t) ?? workPanel(w, a, it, t); if (did != null) return did; }
  if (t.locker && !t.locker.open && !t.def.locker!.tray && it.def.tool?.includes('Welding')) { if (!it.on) { w.tell(a.id, 'Light the welder first: use it in your hand.'); return true; } return begin(w, a, t.welded ? 'Cutting the weld' : 'Welding it shut', 1, () => { if (t.locker!.open) return; t.welded = !t.welded; w.touch(t); w.sound('welder', t.x, t.y, 0.6); w.log(a.id, `${t.welded ? 'welded' : 'unwelded'} the ${t.def.name}`); }, t.id, 'welder'); }
  if (t.door && t.def.graph?.id !== 'DoorGraph') {
    if (has(it, 'Prying')) {
      if (t.p === 'BlastDoor') { w.tell(a.id, 'Solid steel, and nothing to get a grip on.', 'warn'); return false; }
      const jaws = it.def.pry, live = t.powered !== false; if (t.bolt && !jaws?.force) { w.tell(a.id, 'Bolted. It will not move.', 'warn'); return false; }
      const fl = t.def.door!.firelock; if (t.welded) { w.tell(a.id, 'It is welded shut.', 'warn'); return true; }
      if (live && !fl && !jaws?.powered) return null;
      const shut = t.door.state === DOOR.open; return begin(w, a, shut ? 'Prying it shut' : 'Prying it open', fl ? 1 : (1.5 * (live ? 9 : 1) * (t.bolt ? 3 : 1)) / (jaws?.speed ?? 1), () => { // SS14: nine times slower against a live motor, three times slower against bolts

        const open = t.door!.state === DOOR.open || t.door!.state === DOOR.opening; if (open !== shut) return; // somebody else got there first
        t.door!.state = open ? DOOR.closing : DOOR.opening; t.door!.until = w.ticks(0.4); t.busyUntil = w.ticks(fl ? 5 : 0); w.refreshSolid(t); w.sound('metal_hit', t.x, t.y, 0.8, 12); w.log(a.id, `pried ${open ? 'shut' : 'open'} the ${t.def.name}`);
      }, t.id, 'crowbar');
    }
    if (has(it, 'Welding') && t.door.state === DOOR.closed) return begin(w, a, t.welded ? 'Cutting the weld' : 'Welding it shut', 3, () => { if (t.door!.state !== DOOR.closed) return; t.welded = !t.welded; w.sound('welder', t.x, t.y, 0.6); w.log(a.id, `${t.welded ? 'welded' : 'unwelded'} the ${t.def.name}`); }, t.id, 'welder');
    return null;
  }
  if (t.hurt && has(it, 'Welding') && !t.def.item) return begin(w, a, `Mending the ${t.def.name}`, 2, () => { t.hurt = 0; w.sound('welder', t.x, t.y, 0.6); w.tell(a.id, `You mend the ${t.def.name}.`); }, t.id, 'welder');
  if (/light/i.test(t.p) && t.broken && /^LightReplacer/.test(it.p) && t.def.light) { it.level ??= 42; if (!it.level) { w.tell(a.id, 'The replacer has run out of lights.'); return true; } return begin(w, a, 'Changing the light', 1, () => { if (!t.broken) return; it.level!--; t.broken = false; t.on = true; w.rewire = true; w.touch(t); w.sound('click', t.x, t.y, 0.6); w.log(a.id, 'changed a light'); }, t.id); }
  if (/light/i.test(t.p) && t.broken && /^LightTube|^LightBulb/.test(it.p) && t.def.light) { w.remove(it); t.broken = false; t.on = true; a.body!.invVer++; a.body!.lookVer++; w.rewire = true; w.sound('click', t.x, t.y, 0.6); return true; }
  const g = t.def.graph && GRAPHS[t.def.graph.id], node = g && g.nodes[t.def.graph!.node]; if (!node || t.def.item) return null;
  const edge = node.edges.find((e) => fits(e.steps[t.work ?? 0] ?? e.steps[0], it)); if (!edge) return null;
  const i = t.work ?? 0, s = edge.steps[i] ?? edge.steps[0]; if (t.locker && (t.welded || t.locker.locked)) { w.tell(a.id, t.welded ? 'It is welded shut.' : 'It is locked.', 'warn'); return true; }
  return begin(w, a, `${stepName(s)} ${t.def.name}`, s.time, () => {
    if (!w.get(t.id) || (t.locker && (t.welded || t.locker.locked)) || (s.mat && !take(w, a, it, s.n!))) return;
    if (i + 1 < edge.steps.length) { t.work = i + 1; return; }
    const { x, y } = t; if (t.locker && !t.locker.open) openLocker(w, t); for (const id of w.bodies) { const q = w.get(id)!; if (q.body!.seat === t.id) stand(w, q); }
    w.remove(t); w.rewire = true; for (const q of edge.give) drop(w, q.id, q.n, x, y); w.log(a.id, `took apart a ${t.def.name}`);
    const next = g.nodes[edge.to].entity; if (next && !edge.gone && edge.to !== g.start) w.create(next, x, y, t.dir).still = true;
    w.sound('deconstruct', x, y, 0.7, 10);
  }, t.id, NOISE[s.tool ?? ''] ?? 'build');
}
