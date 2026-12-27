// What a good botanist does beyond planting and picking: looks after sick trays, feeds the strong ones, tries mutagen from
// chemistry, crosses plants and saves the seed. And what anybody with a blade does about kudzu.
import type { Mind } from './mind.ts';
import { duty } from './jobs.ts';
import type { Offer } from './jobs.ts';
import type { Task } from './tasks.ts';
import { beat, dist, fetch, free, go, goTo, has, hold, lying, part, pick, place, reach, stow } from './tasks.ts';
import { lately } from './freight.ts';
import { T } from './types.ts';

const trays = (m: Mind, s: (t: { s: number }) => boolean) => m.mem.all(/^HydroponicsTray$/).filter((t) => s(t) && !m.missed.has(t.id)).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y));
const growing = (q: { s: number }) => !!(q.s & T.growing) && !(q.s & (T.withered | T.ripe));

/** The beaker chemistry left, on our tables or, if they could not get in, in the bar. */
const sent = (m: Mind) => lying(m, /^(Large)?Beaker$/, (q) => q.v > 0 && (/^hydro/.test(m.placeOf(q.x, q.y)) || (/^bar/.test(m.placeOf(q.x, q.y)) && !!lately(m, 'asked', '', 'mutagen', 1200))))[0];
export function garden(m: Mind, add: Offer) {
  const sick = trays(m, (q) => !!(q.s & T.poorly) && !(q.s & T.withered)), young = trays(m, growing), skill = m.trait('competence'), brew = sent(m);
  if (sick.length) add({ id: 'tend', name: 'Look after a sick tray', score: 56 + sick.length, why: `the lamps are on over ${sick.length}`, cites: [duty(m)], run: (m) => part(m, 'Look after the tray', tend(m)), cool: 25 });
  if (young.length && has(m, /^ChemistryBottle(RobustHarvest|EZNutrient)|^RobustHarvest/) && skill > 25) add({ id: 'boost', name: 'Feed a plant', score: 47, why: 'better food, better fruit', cites: [duty(m)], run: (m) => part(m, 'Feed a plant', boost(m)), cool: 200 });
  if (young.length && brew) add({ id: 'breed', name: 'Try the mutagen', score: 54, why: 'chemistry sent some up', cites: [duty(m)], run: (m) => part(m, 'Try the mutagen', dose(m)), cool: 90 });
  else if (young.length > 2 && skill > 35 && !lately(m, 'asked', '', 'mutagen', 900) && m.now > 240 && m.can('say')) add({ id: 'askmut', name: 'Ask chemistry for mutagen', score: 45, why: 'ordinary tomatoes are ordinary', cites: [duty(m)], run: function* (m) { yield* beat(m); m.mem.note('asked', { what: 'mutagen', src: 'felt' }); m.tell(['garden.ask'], {}, { ch: m.radio('Common') }); return true; }, cool: 600 });
  if (young.length > 1 && skill > 45) add({ id: 'cross', name: 'Cross two plants', score: 41, why: 'the best of both', cites: [duty(m)], run: (m) => part(m, 'Cross two plants', swabs(m)), cool: 320 });
  if (lying(m, /^Food/, (q) => /^hydro/.test(m.placeOf(q.x, q.y))).length || has(m, /^Food(Tomato|Carrot|Apple|Orange|Corn|Berries|Banana)/)) add({ id: 'seeds', name: 'Save some seed', score: 50, why: 'it came up well', cites: [duty(m)], run: (m) => part(m, 'Save some seed', save(m)), cool: 260 });
}
function* tend(m: Mind): Task {
  if (!(yield* goTo(m, 'hydro'))) return false; m.look(); const t = trays(m, (q) => !!(q.s & T.poorly) && !(q.s & T.withered))[0]; if (!t) return true;
  for (const [re, name] of [[/^HydroponicsToolMiniHoe/, 'a hoe'], [/^PestSpray/, 'pest spray'], [/^ChemistryBottleEZNutrient/, 'plant food']] as [RegExp, string][]) { const it = yield* fetch(m, re, name); if (!it || !(yield* go(m, t.x, t.y, 1.3)) || !(yield* hold(m, it.id))) continue; yield* beat(m); m.body.act({ t: 'tap', id: t.id }); yield 12; yield* stow(m); m.look(); if (!(m.mem.things.get(t.id)?.s! & T.poorly)) break; }
  m.look(); if (m.mem.things.get(t.id)?.s! & T.poorly) { m.cool.delete('water'); m.missed.set(t.id, m.now); } m.done.push({ act: 'tend', t: m.now }); return true;
}
function* onPlant(m: Mind, id: number, times: number): Task { const t = trays(m, growing).filter((q) => !(q.s & T.poorly))[0]; if (!t || !(yield* go(m, t.x, t.y, 1.3)) || !(yield* hold(m, id))) return false; for (let i = 0; i < times; i++) { yield* beat(m); if (!m.body.act({ t: 'tap', id: t.id })) break; yield 6; } return true; }
function* boost(m: Mind): Task { const b = yield* fetch(m, /^ChemistryBottle(RobustHarvest|EZNutrient)/, 'plant food'); if (!b) return false; const ok = yield* onPlant(m, b.id, 1); yield* stow(m); if (ok) m.done.push({ act: 'boost', t: m.now }); return ok; }
function* dose(m: Mind): Task { const b = sent(m); if (!b) return false; const it = yield* pick(m, b); if (!it) return false; const ok = yield* onPlant(m, it.id, 1); yield* place(m, ['hydro']); if (ok) { m.done.push({ act: 'mutate', t: m.now }); if (m.can('garden')) { m.rest('garden', 400); m.tell(['garden.try'], {}); } } return ok; }
function* swabs(m: Mind): Task {
  if (!(yield* hold(m, /^DiseaseSwab/))) { const b = yield* fetch(m, /^BoxMouthSwab/, 'swabs'); if (!b) return false; m.body.act({ t: 'use' }); yield 8; yield* stow(m); } const s = yield* hold(m, /^DiseaseSwab/); if (!s) return false;
  const two = trays(m, growing).slice(0, 2); if (two.length < 2) return false; for (const t of two) { if (!(yield* go(m, t.x, t.y, 1.3)) || !(yield* hold(m, s.id))) return false; yield* beat(m); m.body.act({ t: 'tap', id: t.id }); yield 50; } m.body.act({ t: 'drop' }); m.done.push({ act: 'cross', t: m.now }); return true;
}
function* save(m: Mind): Task { let it = yield* hold(m, /^Food(Tomato|Carrot|Apple|Orange|Corn|Berries|Banana)/); if (!it) { const f = lying(m, /^Food(?!.*(Trash|Seed))/, (q) => /^hydro/.test(m.placeOf(q.x, q.y)))[0]; if (!f) return false; it = yield* pick(m, f); } if (!it) return false; const x = yield* reach(m, /^SeedExtractor/); if (!x || !(yield* hold(m, it.id))) return false; const ok = m.body.act({ t: 'tap', id: x }); yield 8; if (ok) m.done.push({ act: 'seeds', t: m.now }); return ok; }

const BLADE = /Hatchet|Scythe|KitchenKnife|ButchCleaver|FireAxe|CombatKnife|^Machete/;
/** Kudzu is everybody's trouble, but gardeners, cleaners and engineers go for it. */
export function weeds(m: Mind, add: Offer) {
  const v = m.mem.all(/Kudzu$/); if (!v.length) return; const near = v.sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y))[0], area = m.placeOf(near.x, near.y); if (!lately(m, 'told', '', 'kudzu', 240)) { m.mem.note('told', { what: 'kudzu', src: 'saw' }); m.tell(['kudzu'], { where: m.where(area) }, { ch: m.radio('Common') }); }
  if (/Botanist|Janitor|Engineer|Technical|ServiceWorker|Salvage/.test(m.body.job)) add({ id: 'kudzu', name: 'Cut back the kudzu', score: 63 - Math.min(20, dist(m, near.x, near.y) / 4) + (m.body.job === 'Botanist' ? 8 : 0), why: 'it does not stop by itself', cites: [duty(m)], run: (m) => part(m, 'Cut back the kudzu', cut(m)), cool: 12 });
}
function* cut(m: Mind): Task {
  const b = (yield* hold(m, BLADE)) ?? (yield* fetch(m, BLADE, 'something sharp')) ?? (yield* fetch(m, /^(Crowbar|Wrench|FireExtinguisher)/, 'something heavy')); let n = 0;
  for (let i = 0; i < 40; i++) { m.look(); const v = m.mem.all(/Kudzu$/).filter((q) => !m.missed.has(q.id)).sort((p, q) => dist(m, p.x, p.y) - dist(m, q.x, q.y))[0]; if (!v) break; if (!(yield* go(m, v.x, v.y, 1.3))) { m.missed.set(v.id, m.now); continue; } if (b) yield* hold(m, b.id); else yield* free(m); for (let k = 0; k < 6; k++) { if (!m.body.act({ t: 'hit', id: v.id, x: v.x, y: v.y })) yield 6; yield 14; m.look(); if (!m.mem.things.has(v.id)) { n++; break; } } if (m.mem.things.has(v.id)) m.missed.set(v.id, m.now); }
  if (b) yield* stow(m); if (n) m.done.push({ act: 'kudzu', t: m.now }); return n > 0;
}
