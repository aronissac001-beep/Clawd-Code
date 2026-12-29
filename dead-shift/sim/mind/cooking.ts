// What a chef does beyond bread and steak: dishes from the cookbook, out of what they know is to hand.
import { KITCHEN, PROTOS } from '../content.ts';
import type { Mind } from './mind.ts';
import { active, beat, busy, dist, fetch, free, go, has, hold, lying, part, pick, place, reach, stow } from './tasks.ts';
import type { Task } from './tasks.ts';
import { T } from './types.ts';
import type { Item } from './types.ts';

type Recipe = (typeof KITCHEN.recipes)[number];
const exact = (p: string) => new RegExp(`^${p}$`), here = (m: Mind, t: { x: number; y: number }) => /^(kitchen|bar|hydro)/.test(m.placeOf(t.x, t.y));
export const dishName = (r: Recipe) => PROTOS[r.to].name.toLowerCase();
/** What each thing is cut from, and what plain cooking makes it. */
const CUT = new Map(Object.entries(PROTOS).flatMap(([p, d]) => (/^Food/.test(p) && d.item ? d.slice ?? [] : []).map((s) => [s.id, p] as const))), BASE = new Map(KITCHEN.recipes.filter((r) => /^Food(BreadBun|MeatCutletCooked|MeatCooked|BreadPlain)$/.test(r.to) && !Object.keys(r.reagents).length).map((r) => [r.to, r]));
const BOOK = KITCHEN.recipes.filter((r) => PROTOS[r.to]?.item && /^Food/.test(r.to) && !Object.keys(r.reagents).length && Object.entries(r.solids).every(([p, n]) => /^Food(?!.*(Amanita|Cannabis|Plate|Ambrosia))/.test(p) && n <= 3) && !/^Food(BreadPlain|MeatCooked|BreadBun|DonkpocketWarm)$|Moldy|Copy|Empowered/.test(r.to));

/** Do they know where to get this, or how to make it? */
function able(m: Mind, p: string, n: number, deep = 0): boolean {
  const re = exact(p), out = lying(m, re, (t) => here(m, t)).length + (has(m, re) ? 1 : 0); if (out >= n || m.plan.sources(re).some((f) => /^(kitchen|bar)/.test(f.area) && !m.missed.has(-f.k))) return true; if (p === 'FoodDough') return !!m.plan.sources(/Flour/).length; if (deep > 2) return false;
  const from = CUT.get(p), r = BASE.get(p); return (!!from && able(m, from, 1, deep + 1)) || (!!r && n === 1 && Object.entries(r.solids).every(([q, k]) => able(m, q, k, deep + 1)));
}
/** Something from the book they could make now and have not lately. */
export function idea(m: Mind): Recipe | null { if (m.now < m.ideaAt) return m.nextDish as Recipe | null; m.ideaAt = m.now + 45; const l = BOOK.filter((r) => !m.cooked.has(r.to) && Object.entries(r.solids).every(([p, n]) => able(m, p, n))); return (m.nextDish = l.length ? m.r.pick(l) : null) as Recipe | null; }

/** One of these in hand: off the side, out of the machine, cut from something bigger, or cooked first. */
function* get(m: Mind, p: string, deep = 0): Task<Item | null> {
  const re = exact(p), held = yield* hold(m, re); if (held) return held; for (const t of lying(m, re, (q) => here(m, q)).slice(0, 2)) { const i = yield* pick(m, t); if (i) return i; } if (deep > 3) return null;
  if (p === 'FoodDough') { if (!(yield* mix(m))) return null; const t = lying(m, re)[0]; return t ? yield* pick(m, t) : yield* hold(m, re); }
  if (m.plan.sources(re).some((f) => /^(kitchen|bar)/.test(f.area))) { const i = yield* fetch(m, re, PROTOS[p].name.toLowerCase(), { shops: /Vending|Freezer|Fridge|Locker|Closet|Crate/ }); if (i) return i; }
  const from = CUT.get(p);
  if (from) { const whole = yield* get(m, from, deep + 1); if (whole) { if (!(yield* place(m, ['kitchen']))) return null; yield 4; m.look(); if (!(yield* hold(m, /^(KitchenKnife|ButchCleaver)$/)) && !(yield* fetch(m, /^(KitchenKnife|ButchCleaver)$/, 'a knife'))) return null; const t = m.mem.things.get(whole.id); if (!t || !(yield* go(m, t.x, t.y, 1.25))) return null; yield* beat(m); m.body.act({ t: 'verb', id: t.id, v: 'slice' }); yield* busy(m); yield 5; m.look(); yield* stow(m, false); const s = lying(m, re, (q) => dist(m, q.x, q.y) < 3)[0]; return s ? yield* pick(m, s) : null; } }
  const r = BASE.get(p); if (r && (yield* oven(m, r, deep + 1))) { const t = lying(m, re)[0]; return t ? yield* pick(m, t) : null; } return null;
}
/** Everything the recipe asks for, into the microwave, and wait for the bell. */
function* oven(m: Mind, r: Recipe, deep = 0): Task {
  // Gather it all on the side first, so nothing is left half done in the machine.
  const parts: string[] = Object.entries(r.solids).flatMap(([p, n]) => Array(n).fill(p)), got: number[] = [];
  for (const p of parts) { let i: Item | null = null; const spare = lying(m, exact(p), (t) => /^kitchen/.test(m.placeOf(t.x, t.y)) && !got.includes(t.id))[0]; if (spare) { got.push(spare.id); continue; } i = yield* get(m, p, deep); if (!i) return false; got.push(i.id); if (!(yield* place(m, ['kitchen']))) return false; yield 4; m.look(); }
  for (const id of got) { const t = m.mem.things.get(id); if (!t || !(yield* pick(m, t))) return false; const o = yield* reach(m, /^KitchenMicrowave/); if (!o || !m.body.act({ t: 'tap', id: o })) return false; yield 6; }
  return yield* ding(m);
}
/** Off the page and onto the bar. */
export function* dish(m: Mind, r: Recipe): Task {
  m.cooked.add(r.to); m.nextDish = null; m.ideaAt = 0; if (!(yield* oven(m, r))) return false;
  const t = lying(m, exact(r.to))[0]; if (!t || !(yield* pick(m, t))) return false; yield* place(m, ['bar']); m.pride = Math.min(100, m.pride + 6); if (m.can('announce')) { m.rest('announce', 200); m.tell(['dish.up'], { what: dishName(r) }, { ch: m.radio('Common') }); } return true;
}
function* ding(m: Mind): Task {
  const o = yield* reach(m, /^KitchenMicrowave/); if (!o) return false; yield* free(m); m.body.act({ t: 'tap', id: o }); yield 5; if (!m.body.act({ t: 'set', id: o, do: 'start' })) return false; m.body.act({ t: 'close' });
  for (let i = 0; i < 40; i++) { yield 20; m.look(); if (!((m.mem.things.get(o)?.s ?? 0) & T.on)) break; } yield 5; m.look(); m.done.push({ act: 'cook', t: m.now }); return true;
}

/** Water in a big beaker, flour into it: dough on the side. */
function* mix(m: Mind): Task {
  let dough = lying(m, /^FoodDough$/).length + (has(m, /^FoodDough$/) ? 1 : 0);
  if (!dough) {
    // Flour first, then a splash of water: three parts to one.
    const cup = yield* fetch(m, /^(LargeBeaker|Beaker|FoodBowlBig)$/, 'a mixing bowl', { ok: (i) => i.v === 0 }); if (!cup) return false; const max = PROTOS[cup.p].soln?.max ?? 60; if (!(yield* hold(m, cup.id)) || !(yield* place(m, ['kitchen']))) return false; yield 4; m.look();
    const bowl = m.mem.things.get(cup.id); if (!bowl) return false; let put = 0; for (let k = 0; k < 2 && put < Math.floor((max * 0.75) / 15); k++) { const flour = yield* fetch(m, /Flour/, 'flour', { ok: (i) => i.v > 0 }); if (!flour || !(yield* go(m, bowl.x, bowl.y, 1.25)) || !(yield* hold(m, flour.id))) break; while (put < Math.floor((max * 0.75) / 15)) { yield* beat(m); if (!m.body.act({ t: 'tap', id: bowl.id })) break; put++; } yield* stow(m); }
    if (!put) return false; if (!(yield* go(m, bowl.x, bowl.y, 1.25))) return false; yield* free(m); m.body.act({ t: 'tap', id: bowl.id }); yield 5; const sink = yield* reach(m, /^Sink/, { x: 34, y: 38 }); if (!sink || !(yield* hold(m, cup.id))) return false; m.body.act({ t: 'tap', id: sink }); yield 6; m.look(); yield* place(m, ['kitchen']); m.look(); dough = lying(m, /^FoodDough$/).length; if (!dough) return false;
  }
  return true;
}
export function* bread(m: Mind): Task { return (yield* mix(m)) && (yield* bake(m, /^FoodDough$/, 3)); }
export function* bake(m: Mind, re: RegExp, n: number): Task {
  let put = 0; for (let i = 0; i < n; i++) { let it = yield* hold(m, re); if (!it) { const t = lying(m, re, (q) => /^kitchen/.test(m.placeOf(q.x, q.y)))[0]; if (t) it = yield* pick(m, t); } if (!it) break; const o = yield* reach(m, /^KitchenMicrowave/); if (!o) return false; yield* hold(m, it.id); if (m.body.act({ t: 'tap', id: o })) put++; yield 6; } if (!put) return false;
  return yield* ding(m);
}
