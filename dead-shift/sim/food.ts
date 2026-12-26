// Eating, drinking, cooking, mixing, growing and mopping up. Every amount, recipe and plant
// comes from content/generated/kitchen.json, which is SS14's data.
import { KITCHEN, PROTOS } from './content.ts';
import type { Cooking, FillTable } from './content.ts';
import { HANDS } from './world.ts';
import type { Ent, World } from './world.ts';
import { begin, heal, hurtBody } from './life.ts';
import type { Life } from './life.ts';
import { scatter } from './systems.ts';
import { TICK_RATE } from './move.ts';

export type Soln = Record<string, number>;
export const volume = (s: Soln | undefined) => { let n = 0; for (const k in s) n += s[k]; return n; };
const put = (s: Soln, k: string, n: number) => { const v = (s[k] ?? 0) + n; if (v < 0.005) delete s[k]; else s[k] = Math.round(v * 1000) / 1000; };
/** Moves up to `n` units, taking a fair share of everything in the mix. */
export function pourInto(from: Soln, to: Soln, n: number) { const v = volume(from); if (v <= 0) return 0; const f = Math.min(1, n / v); for (const k of Object.keys(from)) { const q = from[k] * f; put(to, k, q); put(from, k, -q); } return v * f; }
const hex = (c: string) => (/^#/.test(c) ? c.slice(1, 7) : c === 'white' ? 'ffffff' : 'c8c8c8');
/** What a mixture looks like. All anyone can tell without a lab. */
export function tintOf(s: Soln): string {
  const v = volume(s) || 1; let r = 0, g = 0, b = 0;
  for (const k in s) { const c = parseInt(hex(KITCHEN.reagents[k]?.color ?? '#ffffff'), 16), f = s[k] / v; r += (c >> 16) * f; g += ((c >> 8) & 255) * f; b += (c & 255) * f; }
  return `#${((1 << 24) | (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b)).toString(16).slice(1)}`;
}
const no = (w: World, a: Ent, t: string) => { w.tell(a.id, t, 'warn'); return false; };
const nameOf = (id: string) => PROTOS[id]?.name ?? id;
/** A thing's contents changed: anyone looking sees the level move. */
const changed = (w: World, e: Ent) => { w.touch(e); const o = w.owner(e); if (o.body) { o.body.invVer++; o.body.lookVer++; } };
const isCup = (e: Ent | undefined) => !!e?.soln && !e.def.oven && !/^(Hydro|Puddle)/.test(e.p) && (!!e.def.food?.keep || !e.def.food);
export const freeSlot = (a: Ent) => { const b = a.body!; return !b.hands[b.active] ? HANDS[b.active] : !b.hands[1 - b.active] ? HANDS[1 - b.active] : null; };
export function handOver(w: World, a: Ent, e: Ent) { const h = freeSlot(a); if (h) w.put(e, a, h); else w.toFloor(e, ...scatter(w, a.x, a.y)); }

// ---- hunger and thirst ------------------------------------------------------------
const H = KITCHEN.hunger, T = KITCHEN.thirst, STOMACH = 50;
/** Which band a level falls in: 0 full, 1 fine, 2 wanting, 3 desperate. */
const band = (v: number, steps: number[]) => (v > steps[1] ? 0 : v > steps[2] ? 1 : v > steps[3] ? 2 : 3);
/** Once a second: the stomach empties into the body, and the body uses it up. */
export function digest(w: World, e: Ent, l: Life, flag: (a: string, on: boolean) => void) {
  for (const k of Object.keys(l.gut)) {
    const r = KITCHEN.reagents[k], had = l.gut[k], n = Math.min(r?.fx ? r.rate! : 1, had);
    for (const f of r?.fx ?? []) if (had >= (f.min ?? 0) && had <= (f.max ?? Infinity) && (!f.crit || l.state === 1)) { const good: Soln = {}, bad: Soln = {}; for (const [d, v] of Object.entries(f.d)) (v < 0 ? good : bad)[d] = v * (n / r.rate!); heal(w, e, good); if (Object.keys(bad).length) hurtBody(w, e, bad, { armour: false, quiet: true }); }
    put(l.gut, k, -n); if (!r) continue;
    if (r.hunger) l.food = Math.min(H.max, l.food + r.hunger * n); if (r.thirst) l.water = Math.max(0, Math.min(T.max, l.water + r.thirst * n));
    if (r.drunk) l.drunk = Math.min(300, l.drunk + 2.4 * n);
  }
  if (l.drunk > 0) l.drunk = Math.max(0, l.drunk - 1);
  const f = band(l.food, H.steps), t = band(l.water, T.steps);
  l.food = Math.max(0, l.food - H.rate * H.slow[f]); l.water = Math.max(0, l.water - T.rate * T.slow[t]);
  flag('peckish', f === 2); flag('starving', f === 3); flag('thirsty', t === 2); flag('parched', t === 3); flag('drunk', l.drunk > 20);
}
export const hungrySpeed = (l: Life) => (l.food <= H.steps[3] ? 0.75 : 1) * (l.water <= T.steps[3] ? 0.75 : 1);

/** Eats or drinks on, a mouthful at a time, until it is gone or something interrupts. */
export function eat(w: World, a: Ent, t: Ent, it: Ent): boolean {
  const f = it.def.food!; if (!volume(it.soln)) return no(w, a, `The ${it.def.name} is empty.`);
  const l = t.body!.life; if (l.state) return no(w, a, `${w.nameOf(t)} cannot swallow anything.`);
  const m = w.get(t.body!.slots.mask); if (m?.def.breath || m?.def.hidesFace === 'full') return no(w, a, t === a ? 'Take off your mask first.' : 'Their mask is in the way.');
  if (volume(l.gut) >= STOMACH - 1) return no(w, a, t === a ? 'You are too full to manage any more.' : 'They are too full.');
  const verb = f.drink ? 'Drinking' : 'Eating';
  return begin(w, a, t === a ? `${verb} ${it.def.name}` : `Feeding ${w.nameOf(t)}`, t === a ? f.delay : 3, () => {
    if (!w.get(it.id) || !it.soln) return;
    const at = Math.max(f.bite, f.drink ? 10 : 5); pourInto(it.soln, l.gut, Math.min(at, STOMACH - volume(l.gut)));
    w.sound(f.drink ? 'drink' : 'eat', t.x, t.y, 0.5, 6);
    if (volume(it.soln) < 0.05) {
      if (f.keep) changed(w, it); else { const { x, y } = w.owner(it); w.remove(it); a.body!.invVer++; a.body!.lookVer++; for (const id of f.trash) { const j = w.create(id, x, y); if (j.soln) j.soln = {}; handOver(w, a, j); } }
      w.log(a.id, `finished a ${it.def.name}`); return;
    }
    changed(w, it); if (volume(l.gut) < STOMACH - 1) eat(w, a, t, it);
  }, t === a ? 0 : t.id);
}

// ---- containers --------------------------------------------------------------------
/** Runs every mixture that can happen, in whole portions. */
function react(w: World, e: Ent) {
  const s = e.soln!;
  for (let i = 0; i < 8; i++) {
    let best: (typeof KITCHEN.reactions)[number] | null = null, times = 0;
    for (const r of KITCHEN.reactions) { let n = Infinity; for (const k in r.from) { n = Math.min(n, (s[k] ?? 0) / r.from[k]); if (n <= 0) break; } if (r.spawn) n = Math.floor(n + 1e-6); if (n > 0.01 && (!best || Object.keys(r.from).length > Object.keys(best.from).length)) { best = r; times = n; } }
    if (!best) return;
    for (const k in best.from) put(s, k, -best.from[k] * times); for (const k in best.to) put(s, k, best.to[k] * times);
    if (best.spawn) { const o = w.owner(e); for (let j = 0; j < times; j++) w.create(best.spawn, ...scatter(w, o.x, o.y, 0.25)); w.sound('drop', o.x, o.y, 0.5, 6); }
  }
}
/** Pouring, filling, planting and mopping: using what you hold on something that takes it. Null when it means nothing. */
export function useOnThing(w: World, a: Ent, t: Ent, held: Ent | undefined): boolean | null {
  const b = a.body!;
  if (t.def.oven || /ReagentGrinder/.test(t.p)) return appliance(w, a, t, held);
  if (/^SmartFridge/.test(t.p)) { if (held?.def.food) { w.put(held, t, 'store'); w.sound('rustle', t.x, t.y, 0.4, 6); w.touch(t); return true; } b.ui = t.id; w.sound('locker_open', t.x, t.y, 0.3, 6); return true; }
  if (/^(Booze|Soda)Dispenser/.test(t.p)) { b.ui = t.id; w.sound('keyboard', t.x, t.y, 0.3, 5); return true; }
  if (t.p === 'HydroponicsTray') return tray(w, a, t, held);
  if (/^DisposalUnit/.test(t.p)) { if (!held) { w.tell(a.id, 'Put rubbish in with something in your hand.'); return false; } return flush(w, a, t, held); }
  if (!held) return null;
  if (/^(Sink|WaterTank|WaterCooler)/.test(t.p)) {
    if (held.def.mop) { held.level = 0; w.sound('slosh', t.x, t.y, 0.5, 6); w.tell(a.id, 'You wring out the mop.'); return true; }
    if (!isCup(held)) return null; const room = held.def.soln!.max - volume(held.soln); if (room <= 0) return no(w, a, `The ${held.def.name} is full.`);
    put(held.soln!, 'Water', room); react(w, held); w.sound('slosh', t.x, t.y, 0.5, 6); changed(w, held); return true;
  }
  if (held.def.mop && t.p === 'Puddle') return mop(w, a, t, held);
  if (held.def.mop && /Bucket/.test(t.p)) { held.level = 0; w.sound('slosh', t.x, t.y, 0.5, 6); w.tell(a.id, 'You wring out the mop.'); return true; }
  if (held.def.tool?.includes('Slicing') && t.def.slice) return slice(w, a, t);
  if (isCup(held) && isCup(t) && volume(held.soln)) {
    const room = t.def.soln!.max - volume(t.soln); if (room <= 0.01) return no(w, a, `The ${t.def.name} is full.`);
    const n = pourInto(held.soln!, t.soln!, Math.min(room, 15)); w.sound('slosh', a.x, a.y, 0.35, 5); w.tell(a.id, `${Math.round(n)} units poured.`); react(w, t); changed(w, t); changed(w, held); return true;
  }
  return null;
}
export function slice(w: World, a: Ent, t: Ent): boolean {
  return begin(w, a, `Slicing ${t.def.name}`, 1, () => {
    if (!w.get(t.id)) return; const o = w.owner(t), { x, y } = o, on = o === a ? null : [t.x, t.y]; w.remove(t);
    for (const s of t.def.slice!) for (let i = 0; i < s.n; i++) w.create(s.id, ...(on ? [on[0] + w.rng.range(-0.3, 0.3), on[1] + w.rng.range(-0.25, 0.25)] as [number, number] : scatter(w, x, y, 0.4)));
    w.sound('chop', x, y, 0.6, 7); a.body!.invVer++; w.log(a.id, `sliced a ${t.def.name}`);
  }, t.id, 'chop');
}
/** Tips a container out where you stand. */
export function tip(w: World, a: Ent, e: Ent): boolean { if (!volume(e.soln)) return false; spill(w, a.x, a.y, e.soln!); e.soln = {}; w.sound('splash', a.x, a.y, 0.6, 8); changed(w, e); w.log(a.id, `tipped out a ${e.def.name}`); return true; }

// ---- microwave and grinder -------------------------------------------------------------
const inside = (w: World, m: Ent) => (m.items ?? []).map((i) => w.get(i)!).filter(Boolean);
/** The biggest meal that fits what is in there, and how many of it. */
export function cookable(items: { p: string; soln?: Soln }[]): { r: Cooking; n: number } | null {
  const have: Record<string, number> = {}, mix: Soln = {}; for (const i of items) { have[i.p] = (have[i.p] ?? 0) + 1; for (const k in i.soln) mix[k] = (mix[k] ?? 0) + i.soln[k]; }
  let best: { r: Cooking; n: number } | null = null, size = 0;
  for (const r of KITCHEN.recipes) {
    let n = Infinity, k = 0; for (const s in r.solids) { n = Math.min(n, Math.floor((have[s] ?? 0) / r.solids[s])); k += r.solids[s]; if (!n) break; } if (n) for (const s in r.reagents) { n = Math.min(n, Math.floor((mix[s] ?? 0) / r.reagents[s] + 1e-6)); k++; if (!n) break; }
    if (n > 0 && n < Infinity && k > size) { best = { r, n }; size = k; }
  }
  return best;
}
function appliance(w: World, a: Ent, t: Ent, held?: Ent): boolean {
  if (t.powered === false) return no(w, a, 'It has no power.');
  if (held && held.def.item && !held.def.tool?.length && (t.busyUntil ?? 0) <= w.tick && (held.soln || held.def.food || t.def.oven)) {
    if ((t.items ??= []).length >= (t.def.oven?.cap ?? 6)) return no(w, a, 'It is full.');
    w.put(held, t, 'store'); w.sound('rustle', t.x, t.y, 0.4, 6); w.touch(t);
  }
  a.body!.ui = t.id; return true;
}
export function runAppliance(w: World, a: Ent, t: Ent, what: string): boolean {
  if ((t.busyUntil ?? 0) > w.tick) return false;
  if (what === 'eject') { for (const e of inside(w, t)) w.toFloor(e, ...spot(w, t)); w.touch(t); return true; }
  if (t.powered === false) return no(w, a, 'It has no power.');
  const items = inside(w, t); if (!items.length) return no(w, a, 'There is nothing in it.');
  if (t.def.oven && what === 'start') {
    const c = cookable(items), sec = Math.min(30, c ? c.r.time * c.n : 10); t.busyUntil = w.ticks(sec); t.on = true; w.sound('microwave', t.x, t.y, 0.6, 9); w.machinesOn.add(t.id); w.touch(t); w.log(a.id, `started the microwave${c ? ` (${nameOf(c.r.to)})` : ''}`); return true;
  }
  if (!t.def.oven && (what === 'grind' || what === 'juice')) {
    const cup = items.find((i) => isCup(i) && !i.def.grind); if (!cup) return no(w, a, 'It needs a beaker or bowl to catch the result.');
    if (!items.some((i) => i.def.grind && (what === 'grind' || i.def.grind.juice))) return no(w, a, `Nothing in it can be ${what === 'grind' ? 'ground' : 'juiced'}.`);
    t.work = what === 'juice' ? 1 : 0; t.busyUntil = w.ticks(3.5); t.on = true; w.sound('grinder', t.x, t.y, 0.7, 9); w.machinesOn.add(t.id); w.touch(t); return true;
  }
  return false;
}
/** Where things come out: on the worktop in front of the machine. */
const spot = (w: World, t: Ent): [number, number] => [t.x + w.rng.range(-0.3, 0.3), t.y + w.rng.range(0.05, 0.35)];
function finish(w: World, t: Ent) {
  t.on = false; const items = inside(w, t);
  if (t.def.oven) {
    const c = cookable(items);
    if (c) {
      for (const s in c.r.solids) { let n = c.r.solids[s] * c.n; for (const e of items) if (n && e.p === s) { w.remove(e); n--; } }
      for (const s in c.r.reagents) { let n = c.r.reagents[s] * c.n; for (const e of inside(w, t)) { const q = Math.min(n, e.soln?.[s] ?? 0); if (q) { put(e.soln!, s, -q); n -= q; } } }
      for (let i = 0; i < c.n; i++) w.create(c.r.to, ...spot(w, t));
    }
    for (const e of inside(w, t)) if (e.def.cook) { w.remove(e); w.create(e.def.cook, ...spot(w, t)); } else w.toFloor(e, ...spot(w, t));
    w.sound('ding', t.x, t.y, 0.8, 10);
  } else {
    const cup = items.find((i) => isCup(i) && !i.def.grind);
    if (cup) for (const e of items) if (e !== cup && e.def.grind && (!t.work || e.def.grind.juice)) { const s = t.work ? { ...e.def.grind.juice! } : { ...e.soln! }; pourInto(s, cup.soln!, cup.def.soln!.max - volume(cup.soln)); w.remove(e); }
    if (cup) react(w, cup);
    for (const e of inside(w, t)) w.toFloor(e, ...spot(w, t));
  }
  w.touch(t);
}
export function kitchenTick(w: World) {
  for (const id of w.machinesOn) { const t = w.get(id); if (!t) { w.machinesOn.delete(id); continue; } if (t.powered === false) { t.busyUntil = (t.busyUntil ?? 0) + 5; continue; } if (w.tick >= (t.busyUntil ?? 0)) { w.machinesOn.delete(id); finish(w, t); } }
}

// ---- dispensers and fridge ---------------------------------------------------------------
function tapOf(e: Ent): Soln {
  if (e.soln) return e.soln; const s: Soln = {};
  const walk = (t: FillTable) => { if ('children' in t) t.children.forEach(walk); else if (t.type === 'item') for (const [k, v] of Object.entries(PROTOS[t.id]?.soln?.has ?? {})) put(s, k, v * (t.min ?? 1)); };
  if (e.def.fill) walk(e.def.fill); return (e.soln = s);
}
export function dispense(w: World, a: Ent, t: Ent, what: string): boolean {
  if (t.powered === false) return no(w, a, 'It has no power.');
  const s = tapOf(t), cup = w.get(a.body!.hands[a.body!.active]); if (!Object.hasOwn(s, what)) return false;
  if (!cup || !isCup(cup)) return no(w, a, 'Hold a glass or a jug.');
  const n = Math.min(10, s[what], cup.def.soln!.max - volume(cup.soln)); if (n <= 0) return no(w, a, `The ${cup.def.name} is full.`);
  put(s, what, -n); put(cup.soln!, what, n); react(w, cup); w.sound('slosh', t.x, t.y, 0.4, 6); w.touch(t); changed(w, cup); return true;
}
export function takeOut(w: World, a: Ent, t: Ent, p: string): boolean {
  const e = inside(w, t).find((i) => i.p === p); if (!e) return false; handOver(w, a, e); w.sound('rustle', t.x, t.y, 0.4, 6); w.touch(t); return true;
}
/** What the sheets of these machines show. */
export function foodPanel(w: World, e: Ent): object | null {
  if (e.def.oven || /ReagentGrinder/.test(e.p)) return { kind: 'oven', grind: !e.def.oven, busy: (e.busyUntil ?? 0) > w.tick ? Math.ceil((e.busyUntil! - w.tick) / TICK_RATE) : 0, power: e.powered !== false, items: inside(w, e).map((i) => i.p), makes: e.def.oven ? (() => { const c = cookable(inside(w, e)); return c ? [c.r.to, c.n] : null; })() : null };
  if (/^SmartFridge/.test(e.p)) { const n: Record<string, number> = {}; for (const i of inside(w, e)) n[i.p] = (n[i.p] ?? 0) + 1; return { kind: 'fridge', stock: Object.entries(n).sort() }; }
  if (/^(Booze|Soda)Dispenser/.test(e.p)) return { kind: 'taps', power: e.powered !== false, taps: Object.entries(tapOf(e)).map(([k, v]) => [k, KITCHEN.reagents[k]?.name ?? k, KITCHEN.reagents[k]?.color ?? '#fff', Math.round(v)]) };
  return null;
}

// ---- growing ---------------------------------------------------------------------------
export interface Crop { id: string; age: number; last: number; hp: number; ready: boolean; dead: boolean; wait: number }
const CYCLE = 15; // seconds, PlantHolderComponent.CycleDelay
function tray(w: World, a: Ent, t: Ent, held?: Ent): boolean {
  t.level ??= 100; t.charge ??= 100; const c = t.crop, name = c ? KITCHEN.plants[c.id].name : '';
  if (held?.def.seed) {
    if (c) return no(w, a, `There is already ${name} growing here.`); if (!KITCHEN.plants[held.def.seed]) return false;
    t.crop = { id: held.def.seed, age: 1, last: 0, hp: 100, ready: false, dead: false, wait: 0 }; w.remove(held); a.body!.invVer++; w.sound('rustle', t.x, t.y, 0.5, 6); w.crops.add(t.id); w.touch(t); w.log(a.id, `planted ${KITCHEN.plants[t.crop.id].name}`); return true;
  }
  if (held && isCup(held) && volume(held.soln)) { const n = Math.min(held.soln!.Water ?? 0, 100 - t.level); if (!(held.soln!.Water > 0)) return no(w, a, 'Plants want water.'); if (n < 1) return no(w, a, 'It has plenty of water.'); put(held.soln!, 'Water', -n); t.level += n; w.sound('slosh', t.x, t.y, 0.5, 6); w.touch(t); changed(w, held); return true; }
  if (!c) { w.tell(a.id, 'Nothing is planted here. Use a packet of seeds on it.'); return true; }
  if (c.dead) { t.crop = undefined; w.crops.delete(t.id); w.touch(t); w.tell(a.id, 'You clear away the dead plant.'); return true; }
  if (!c.ready) { w.tell(a.id, trayText(t)); return true; }
  const d = KITCHEN.plants[c.id];
  for (let i = 0; i < Math.max(1, d.yield); i++) if (PROTOS[d.gives]) { const e = w.create(d.gives, ...scatter(w, a.x, a.y, 0.4)); if (Object.keys(d.chems).length && e.soln) e.soln = { ...d.chems }; }
  c.ready = false; c.last = c.age; if (!d.again) { t.crop = undefined; w.crops.delete(t.id); }
  w.sound('rustle', t.x, t.y, 0.7, 7); w.touch(t); w.log(a.id, `harvested ${d.name}`); return true;
}
export function trayText(t: Ent): string {
  const c = t.crop, wet = t.level ?? 100, fed = t.charge ?? 100, n = c && KITCHEN.plants[c.id].name;
  return `${!c ? 'Nothing is planted.' : c.dead ? `The ${n} is dead.` : c.ready ? `The ${n} is ready to harvest.` : `The ${n} is growing${c.hp < 50 ? ' badly' : ''}.`} Water ${wet > 60 ? 'plenty' : wet > 20 ? 'getting low' : 'nearly gone'}, food ${fed > 40 ? 'plenty' : fed > 10 ? 'getting low' : 'nearly gone'}.`;
}
/** Which picture of the plant to show. */
export function stageOf(c: Crop): string { const d = KITCHEN.plants[c.id]; return c.dead ? 'dead' : c.ready ? 'harvest' : `stage-${Math.max(1, Math.min(d.stages, Math.ceil((c.age / Math.max(1, d.mature)) * d.stages)))}`; }
export function growTick(w: World) {
  const r = w.rng; let i = 0;
  for (const id of w.crops) {
    if ((Math.floor(w.tick / TICK_RATE) + i++) % CYCLE) continue;
    const t = w.get(id), c = t?.crop; if (!t || !c) { w.crops.delete(id); continue; } if (c.dead) continue;
    const d = KITCHEN.plants[c.id], was = stageOf(c), k = 1 + r.int(2); // PlantGrowthSystem, line by line in effect
    if (c.wait > 0) c.wait--; else if (r.chance(0.8)) c.age++;
    if (t.level! > 0 && r.chance(0.75)) t.level = Math.max(0, t.level! - d.water * 2); if (t.charge! > 0 && r.chance(0.75)) t.charge = Math.max(0, t.charge! - d.food * 2);
    for (const good of [t.level! > 10, t.charge! > 5]) if (good) { if (r.chance(0.35)) c.hp = Math.min(100, c.hp + k); } else { if (c.age < d.mature) c.wait++; c.hp -= k; }
    if (c.age < d.mature) c.last = c.age; if (c.age - c.last > d.produce && !c.ready && d.yield) { c.ready = true; c.last = c.age; }
    if (d.life && c.age > d.life) c.hp -= 4 * (r.chance(0.35) ? 1 : 0.5);
    if (c.hp <= 0) c.dead = true; if (stageOf(c) !== was) w.touch(t);
  }
}

// ---- mess ------------------------------------------------------------------------------
const SLIPPERY = 15, DRY = 0.3; // PuddleComponent: 50 units overflow, slippery from 30% of that; water evaporates 0.3 a second
export const puddleAt = (w: World, k: number) => { for (const id of w.on(k % w.w, Math.floor(k / w.w))) { const e = w.get(id)!; if (e.p === 'Puddle') return e; } return undefined; };
export function spill(w: World, x: number, y: number, s: Soln) {
  const tx = Math.floor(x), ty = Math.floor(y); if (!volume(s) || !w.floorAt(tx, ty) || w.wallAt(tx, ty)) return; // out there it just drifts off
  let p = puddleAt(w, w.at(tx, ty)); if (!p) { p = w.create('Puddle', tx + 0.5, ty + 0.5); p.soln = {}; p.still = true; p.mode = w.rng.int(4); w.puddles.add(p.id); }
  for (const k in s) put(p.soln!, k, s[k]); w.touch(p);
  const over = volume(p.soln) - 50; if (over > 5) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q: Soln = {}; if (!w.blocked(tx + dx, ty + dy) && volume(puddleAt(w, w.at(tx + dx, ty + dy))?.soln) < 45) { pourInto(p.soln!, q, over / 4); spill(w, tx + dx + 0.5, ty + dy + 0.5, q); } }
}
/** Wet enough, and of the right stuff, to put a running person on their back. */
export function slick(e: Ent): boolean { let n = 0; for (const k in e.soln) if (KITCHEN.reagents[k]?.slip) n += e.soln[k]; return volume(e.soln) > SLIPPERY && n > volume(e.soln) / 2; }
export function puddleTick(w: World) {
  for (const id of w.puddles) { const p = w.get(id); if (!p) { w.puddles.delete(id); continue; } if (p.soln!.Water) { const big = volume(p.soln) > SLIPPERY; put(p.soln!, 'Water', -DRY); if (volume(p.soln) < 0.5) { w.puddles.delete(id); w.remove(p); } else if (big !== volume(p.soln) > SLIPPERY) w.touch(p); } }
}
function mop(w: World, a: Ent, p: Ent, held: Ent): boolean {
  const room = held.def.mop!.hold - (held.level ?? 0); if (room < 1) return no(w, a, 'The mop is soaked. Wring it out in a bucket or a sink.');
  return begin(w, a, 'Mopping', 1, () => {
    if (!w.get(p.id)) return; const was = volume(p.soln), wet: Soln = {}, only = (p.soln!.Water ?? 0) >= was - 0.1;
    pourInto(p.soln!, wet, Math.min(room, held.def.mop!.pick)); held.level = (held.level ?? 0) + volume(wet);
    if (volume(p.soln) < 0.5) { if (only) { w.puddles.delete(p.id); w.remove(p); } else { p.soln = { Water: 18 }; w.touch(p); } } // clean, and wet: mind your step
    w.sound('slosh', p.x, p.y, 0.5, 7); w.log(a.id, 'mopped the floor');
  }, p.id);
}
function flush(w: World, a: Ent, t: Ent, held: Ent): boolean {
  const go = held.p === 'TrashBag' && held.items?.length ? held.items.map((i) => w.get(i)!) : [held], out = [...w.ents.values()].find((e) => e.p === 'Recycler');
  for (const e of go) if (e.def.tags?.includes('Trash') || !out) w.remove(e); else w.toFloor(e, out.x + w.rng.range(-0.3, 0.3), out.y + 0.8);
  a.body!.invVer++; a.body!.lookVer++; w.sound('flush', t.x, t.y, 0.7, 9); w.log(a.id, `sent ${go.length} thing${go.length > 1 ? 's' : ''} down the chute`); return true;
}
