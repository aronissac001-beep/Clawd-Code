// Growing things. A tray holds water, food, whatever was poured into its soil, weeds, pests and poison; the plant in it
// carries its own numbers, and mutagen, pollen and fertiliser change them. Seeds and fruit keep the numbers they grew from.
// The effects are SS14's (PlantGrowthSystem, PlantTraySystem, PlantMutationSystem); every amount comes from its data.
import { KITCHEN, PROTOS } from './content.ts';
import type { Mutation } from './content.ts';
import { TICK_RATE } from './move.ts';
import type { Ent, World } from './world.ts';
import { GASES, G, mix } from './gas.ts';
import { begin } from './life.ts';
import { scatter } from './systems.ts';
import { changed, isCup } from './chem.ts';
import { handOver, put, volume } from './food.ts';
import type { Rng } from './rng.ts';

/** min, max, how potency counts, and whether the species has it by nature. */
type Chem = [number, number, number, 0 | 1];
const STATS = ['water', 'food', 'tox', 'thin', 'thick', 'cold', 'hot', 'pest', 'weed', 'end', 'yield', 'life', 'mature', 'produce', 'potency'] as const;
type Stat = (typeof STATS)[number];
export type Genes = Record<Stat, number> & { again: number; traits: string[]; chems: Record<string, Chem>; eats: Record<string, number>; breathes: Record<string, number>; slip?: 1 };
export interface Strain { id: string; g: Genes; hp?: number }
export interface Crop { id: string; age: number; last: number; hp: number; ready: boolean; dead: boolean; wait: number; g: Genes; mod: number; dose: Record<string, number>; hot?: boolean; press?: boolean; choke?: boolean; cut?: boolean }
export interface Bed { weeds: number; pests: number; tox: number; at: number }

const P = (id: string) => KITCHEN.plants[id];
export function genesOf(id: string): Genes { const d = P(id); return { ...(Object.fromEntries(STATS.map((k) => [k, d[k]])) as Record<Stat, number>), again: d.again, traits: [...d.traits], chems: Object.fromEntries(Object.entries(d.chems).map(([k, v]) => [k, [...v, 1] as Chem])), eats: { ...d.eats }, breathes: { ...d.breathes } }; }
const copy = (g: Genes): Genes => structuredClone(g);
const bed = (t: Ent): Bed => (t.bed ??= { weeds: 0, pests: 0, tox: 0, at: 0 });
const clamp = (v: number, hi: number) => Math.max(0, Math.min(hi, v));
const no = (w: World, a: Ent, t: string) => { w.tell(a.id, t, 'warn'); return false; };
const SOIL = 200, CYCLE = 15, SOAK = 3, DOSE = 25;

// ---- hands on a tray --------------------------------------------------------------------
export function sow(w: World, t: Ent, s: Strain) {
  t.level ??= 100; t.charge ??= 100; bed(t); t.crop = { id: s.id, age: 1, last: 0, hp: s.hp ?? s.g.end, ready: false, dead: false, wait: 0, g: copy(s.g), mod: 1, dose: {} }; w.crops.add(t.id); w.touch(t);
}
export function tray(w: World, a: Ent, t: Ent, held?: Ent): boolean {
  t.level ??= 100; t.charge ??= 100; const b = bed(t), c = t.crop, name = c ? P(c.id).name : '', has = (n: string) => !!held?.def.comps?.includes(n); w.crops.add(t.id);
  if (held?.def.seed) {
    if (c) return no(w, a, `There is already ${name} growing here.`); if (!P(held.def.seed)) return false;
    sow(w, t, held.gene ?? { id: held.def.seed, g: genesOf(held.def.seed) }); w.remove(held); a.body!.invVer++; w.sound('rustle', t.x, t.y, 0.5, 6); w.log(a.id, `planted ${P(t.crop!.id).name}`); return true;
  }
  if (has('PlantAnalyzer')) { if (!c) return no(w, a, 'There is no plant to look at.'); a.body!.ui = t.id; w.sound('beep', t.x, t.y, 0.4, 4); return true; }
  if (has('BotanyHoe')) { if (b.weeds <= 0) return no(w, a, 'There are no weeds to pull.'); b.weeds = clamp(b.weeds - 5, 10); w.sound('rustle', t.x, t.y, 0.6, 6); w.touch(t); w.tell(a.id, 'You hoe out the weeds.'); return true; }
  if (held?.p === 'DiseaseSwab') return swab(w, a, t, held);
  if (has('BotanySampleTaker')) return sample(w, a, t);
  if (held && (isCup(held) || has('Spray')) && held.soln) {
    if (!volume(held.soln)) return no(w, a, `The ${held.def.name} is empty.`); const n = Math.min(volume(held.soln), 10, has('Spray') ? 5 : 99); let did = 0;
    // Water goes straight in, so that a can of it is worth carrying; everything else soaks in a unit at a time.
    if (held.soln.Water) { const q = Math.min(held.soln.Water, 100 - t.level); if (q >= 1) { put(held.soln, 'Water', -q); t.level += q; b.tox = clamp(b.tox - q * 4, 100); did += q; } }
    const room = SOIL - volume(t.soln), rest = volume(held.soln) - (held.soln.Water ?? 0); if (rest > 0.01 && room > 0.5) { t.soln ??= {}; const f = Math.min(1, n / rest, room / rest); for (const k of Object.keys(held.soln)) if (k !== 'Water') { const q = held.soln[k] * f; put(t.soln, k, q); put(held.soln, k, -q); did += q; } }
    if (!did) return no(w, a, 'It has plenty of water.'); w.sound(has('Spray') ? 'spray' : 'slosh', t.x, t.y, 0.5, 6); w.touch(t); changed(w, held); return true;
  }
  if (!c) { w.tell(a.id, `Nothing is planted here. Use a packet of seeds on it.`); return true; }
  if (c.dead) { t.crop = undefined; w.touch(t); w.tell(a.id, 'You clear away the dead plant.'); return true; }
  if (!c.ready) { w.tell(a.id, trayText(t)); return true; }
  if (c.g.traits.includes('ligneous') && !held?.def.tool?.includes('Sawing') && !/Hatchet|Scythe|FireAxe|Saw/.test(held?.p ?? '')) return no(w, a, 'It has gone woody. You need a hatchet or a saw to harvest it.');
  gather(w, t, a.x, a.y); w.log(a.id, `harvested ${name}`); return true;
}
/** Everything a ripe plant gives, each piece carrying the plant's own numbers. */
function gather(w: World, t: Ent, x: number, y: number) {
  const c = t.crop!, d = P(c.id), of = d.or ?? [d.gives];
  for (let i = 0; i < Math.max(1, Math.round(c.g.yield)); i++) { const p = of.length > 1 ? w.rng.pick(of) : of[0]; if (PROTOS[p]) grown(w.create(p, ...scatter(w, x, y, 0.4)), c); }
  c.ready = false; c.last = c.age; if (c.g.traits.includes('scream')) w.sound('scream', t.x, t.y, 1, 14); if (!c.g.again) t.crop = undefined;
  w.sound('rustle', t.x, t.y, 0.7, 7); w.touch(t);
}
function grown(e: Ent, c: Crop) {
  e.gene = { id: c.id, g: copy(c.g) }; const s: Record<string, number> = {};
  for (const [k, [lo, hi, per]] of Object.entries(c.g.chems)) put(s, k, Math.min(hi, Math.max(lo, lo + (per > 0 && c.g.potency > 0 ? c.g.potency / per : 0)))); if (Object.keys(s).length) e.soln = s;
}
/** Seeds out of fruit. */
export function extract(w: World, a: Ent, t: Ent, held?: Ent): boolean {
  if (t.powered === false) return no(w, a, 'It has no power.'); const of = held && (held.gene ?? natural(held.p)); if (!held || !of) return no(w, a, held ? 'There are no seeds in that.' : 'Put fruit or a vegetable in it to get the seeds out.');
  if (of.g.traits.includes('seedless')) return no(w, a, `The ${held.def.name} has no seeds.`); const { x, y } = a; w.remove(held); a.body!.invVer++;
  for (let i = 1 + w.rng.int(3); i > 0; i--) packet(w, of, x, y); w.sound('grinder', t.x, t.y, 0.4, 7); w.log(a.id, `took the seeds out of a ${held.def.name}`); return true;
}
const FROM = new Map<string, string>(); for (const [id, d] of Object.entries(KITCHEN.plants)) for (const q of d.or ?? [d.gives]) if (!FROM.has(q)) FROM.set(q, id);
const natural = (p: string): Strain | undefined => { const id = FROM.get(p); return id ? { id, g: genesOf(id) } : undefined; };
function packet(w: World, s: Strain, x: number, y: number): Ent | null { const p = P(s.id).packet; if (!PROTOS[p]) return null; const e = w.create(p, ...scatter(w, x, y, 0.3)); e.gene = { id: s.id, g: copy(s.g), ...(s.hp && { hp: s.hp }) }; return e; }
function sample(w: World, a: Ent, t: Ent): boolean {
  const c = t.crop; if (!c || c.dead) return no(w, a, 'There is no living plant to cut.'); if (c.cut) return no(w, a, 'This one has been cut too often.'); if (c.age < c.g.mature && stage(c) <= 1) return no(w, a, 'It is too young to cut.');
  c.hp -= 30 + w.rng.int(21); const e = packet(w, { id: c.id, g: c.g, ...(!c.ready && { hp: Math.max(1, c.hp) }) }, a.x, a.y); if (e) handOver(w, a, e); if (w.rng.chance(0.3)) c.cut = true; if (c.hp <= 0) c.dead = true; w.sound('snip', t.x, t.y, 0.5, 6); w.touch(t); w.log(a.id, `took a cutting of ${P(c.id).name}`); return true;
}
const flip = <T>(w: World, a: T, b: T) => (w.rng.chance(0.5) ? a : b);
/** First plant: takes pollen. Second plant: the two are crossed, trait by trait, on the toss of a coin. */
function swab(w: World, a: Ent, t: Ent, it: Ent): boolean {
  if (!t.crop || t.crop.dead) return no(w, a, 'There is no living plant to swab.');
  return begin(w, a, 'Swabbing', 2, () => {
    const c = t.crop, from = it.gene; if (!c || c.dead || it.holder !== a.id) return;
    if (!from) { it.gene = { id: c.id, g: copy(c.g) }; a.body!.invVer++; w.tell(a.id, `You take pollen from the ${P(c.id).name}. Use the swab on another plant to cross them.`); return; }
    const old: Strain = { id: c.id, g: copy(c.g) }; cross(w, c.g, from.g); it.gene = old; w.touch(t); w.tell(a.id, `You dust the ${P(c.id).name} with pollen.`); w.log(a.id, `crossed ${P(c.id).name} with ${P(from.id).name}`);
  }, t.id);
}
export function cross(w: World, g: Genes, o: Genes) {
  for (const k of STATS) g[k] = flip(w, g[k], o[k]); g.again = flip(w, g.again, o.again); if (flip(w, g.slip, o.slip)) g.slip = 1; else delete g.slip;
  const both = <T>(m: Record<string, T>, n: Record<string, T>, last: boolean, tag: (v: T) => T) => { for (const k in n) if (k in m) m[k] = flip(w, m[k], n[k]); else if (w.rng.chance(0.5)) m[k] = tag(n[k]); for (const k of Object.keys(m)) if (!(k in n) && w.rng.chance(0.5) && (!last || Object.keys(m).length > 1)) delete m[k]; };
  both(g.chems, o.chems, true, (v): Chem => [v[0], v[1], v[2], 0]); both(g.eats, o.eats, false, (v) => v); both(g.breathes, o.breathes, false, (v) => v);
  for (const q of new Set([...g.traits, ...o.traits])) if (g.traits.includes(q) !== o.traits.includes(q) && w.rng.chance(0.5)) g.traits = g.traits.includes(q) ? g.traits.filter((v) => v !== q) : [...g.traits, q];
}

// ---- changing ----------------------------------------------------------------------------
const age = (c: Crop, n: number) => { if (n > 0) { if (c.age < c.g.mature) c.age += n; } else if (c.age < c.g.mature) c.wait++; };
/** One reagent in the soil at work, for one unit used up. */
function soak(w: World, t: Ent, k: string, n: number) {
  const b = bed(t), c = t.crop && !t.crop.dead ? t.crop : undefined;
  for (const [what, amt, odds, least] of KITCHEN.reagents[k]?.plant ?? []) {
    if (n < least || (odds < 1 && !w.rng.chance(odds))) continue;
    if (what === 'Water') { t.level = clamp(t.level! + amt, 100); if (amt > 0) b.tox = clamp(b.tox - amt * 4, 100); } else if (what === 'Nutrition') t.charge = clamp(t.charge! + amt, 100); else if (what === 'Weeds') b.weeds = clamp(b.weeds + amt, 10); else if (what === 'Pests') b.pests = clamp(b.pests + amt, 10);
    if (!c) continue; const g = c.g, r = w.rng;
    if (what === 'Toxins') b.tox = clamp(b.tox + amt, 100); else if (what === 'Health') c.hp = Math.min(g.end, c.hp + amt); else if (what === 'MutationMod') c.mod = clamp(c.mod + amt, 3); else if (what === 'Potency') g.potency = Math.max(1, g.potency + amt); else if (what === 'Growth') age(c, amt);
    else if (what === 'HighHeatTolerance') g.hot += amt; else if (what === 'LowHeatTolerance') g.cold += amt; else if (what.startsWith('mutate:')) { const q = what.slice(7); c.dose[q] = clamp((c.dose[q] ?? 0) + amt * (q === 'random' ? c.mod : 1), DOSE); }
    else if (what.startsWith('cure:')) g.traits = g.traits.filter((v) => v !== what.slice(5)); else if (what === 'RestoreSeeds') g.traits = g.traits.filter((v) => v !== 'seedless');
    else if (what === 'RobustHarvest') { if (g.potency < 50) { g.potency = Math.min(50, g.potency + 3); if (g.potency > 30 && !g.traits.includes('seedless')) g.traits.push('seedless'); } else if (g.yield > 1 && r.chance(0.1)) g.yield--; }
    else if (what === 'Diethylamine') { if (r.chance(0.1)) g.life++; if (r.chance(0.1)) g.end++; }
    else if (what === 'Cryoxadone') { const back = c.age > g.mature ? Math.max(g.mature - 1, c.age - 7 - r.int(3)) : Math.floor(g.mature / P(c.id).stages); if (c.age - back < 0) { packet(w, { id: c.id, g, hp: c.hp }, t.x, t.y); t.crop = undefined; w.touch(t); return; } c.age -= back; c.last = c.age; }
  }
}
export function mutate(w: World, t: Ent, table: string, severity: number) {
  const r = w.rng; for (const m of KITCHEN.mutations[table] ?? []) for (let odds = m.odds * Math.min(DOSE, severity); odds > 0; odds--) if (r.chance(Math.min(1, odds))) change(t.crop!, m, r); w.touch(t);
}
function change(c: Crop, m: Mutation, r: Rng) {
  const g = c.g;
  if (m.stat) { const k = m.stat as Stat, f = (g[k] - m.min!) / (m.max! - m.min!), up = f <= 0 || (f < 1 && r.chance(1 - f)); g[k] = Math.max(k === 'mature' || k === 'potency' ? 1 : 0, Math.round((g[k] + (up ? m.up! : m.down!)) * 100) / 100); return; }
  if (m.trait) { if (!g.traits.includes(m.trait)) g.traits.push(m.trait); return; }
  if (m.chems) { let at = r.next() * m.chems.reduce((n, q) => n + q[1], 0); const f = m.chems.find((q) => (at -= q[1]) <= 0) ?? m.chems[0]; if (!f[2].length) return; const k = r.pick(f[2]), lo = Math.min(1, f[0] / 5), amt = Math.max(0.01, r.next() * f[0]), had = g.chems[k], min = had ? Math.max(had[0], lo) : lo, max = had ? had[1] + amt : lo + amt; g.chems[k] = [min, max, 100 / max, 0]; return; }
  if (m.does === 'again') g.again = Math.min(2, g.again + 1); else if (m.does === 'slip') g.slip = 1;
  else if (m.does === 'eats' || m.does === 'breathes') { const k = r.pick(GASES as unknown as string[]), o = g[m.does]; o[k] = (o[k] ?? 0) + 0.01 + r.next() * 0.49; }
  else if (m.does === 'species') { const to = P(c.id).turns; if (!to.length) return; c.id = r.pick(to); const d = P(c.id).chems; for (const k in d) g.chems[k] ??= [d[k][0], d[k][1], d[k][2], 1]; for (const k of Object.keys(g.chems)) if (!d[k] && g.chems[k][3]) delete g.chems[k]; }
}

// ---- time --------------------------------------------------------------------------------
const stage = (c: Crop) => Math.max(1, Math.min(P(c.id).stages, Math.floor((c.age * P(c.id).stages) / Math.max(1, c.g.mature))));
/** Which picture of the plant to show. */
export const stageOf = (c: Crop): string => (c.dead ? 'dead' : c.ready ? 'harvest' : `stage-${stage(c)}`);
/** The lamps on a tray: what anyone walking by can see is wrong. */
export function lamps(t: Ent): string[] {
  const b = t.bed, c = t.crop; if (!b) return []; return [t.level! <= 10 && 'lowwater3', t.charge! <= 10 && 'lownutri3', c && !c.dead && c.hp <= c.g.end / 2 && 'lowhealth3', (b.weeds >= 5 || b.pests >= 5 || b.tox >= 50) && 'alert3', c?.ready && 'harvest3'].filter(Boolean) as string[];
}
export function growTick(w: World) {
  const r = w.rng, now = Math.floor(w.tick / TICK_RATE); let i = 0;
  for (const id of w.crops) {
    const t = w.get(id), n = i++; if (!t) { w.crops.delete(id); continue; } t.level ??= 100; t.charge ??= 100; const b = bed(t), was = t.crop && stageOf(t.crop), lit = lamps(t).join();
    if ((now + n) % SOAK === 0) { if (t.soln) { for (const k of Object.keys(t.soln)) { if (t.soln[k] >= 1) soak(w, t, k, t.soln[k]); put(t.soln, k, -1); } if (!volume(t.soln)) t.soln = undefined; } if (t.level > 10 && t.charge > 5 && r.chance(0.01)) b.weeds = clamp(b.weeds + 0.5, 10); }
    if ((now + n) % CYCLE === 0 && t.crop && !t.crop.dead) cycle(w, t, t.crop);
    if ((t.crop && stageOf(t.crop)) !== was || lamps(t).join() !== lit) w.touch(t);
  }
}
/** Fifteen seconds in the life of a plant. */
function cycle(w: World, t: Ent, c: Crop) {
  const r = w.rng, g = c.g, b = bed(t), k = 1 + r.int(2), at = w.at(Math.floor(t.x), Math.floor(t.y)), air = w.gas;
  if (c.wait > 0) c.wait--; else if (r.chance(0.8)) c.age++;
  if (t.level! > 0 && r.chance(0.75)) t.level = clamp(t.level! - g.water * 2, 100); if (t.charge! > 0 && r.chance(0.75)) t.charge = clamp(t.charge! - g.food * 2, 100);
  if (c.wait < 10) for (const good of [t.level! > 10, t.charge! > 5]) if (good) { if (r.chance(0.35)) c.hp += k; } else { age(c, -1); c.hp -= k; }
  const deg = air.temp[at], kpa = air.pressure(at); if ((c.hot = deg < g.cold || deg > g.hot)) c.hp -= 2; if ((c.press = kpa < g.thin || kpa > g.thick)) c.hp -= 2;
  c.choke = false; for (const q in g.eats) { const j = at * G + GASES.indexOf(q as 'Oxygen'); if (air.moles[j] < g.eats[q]) { c.choke = true; c.hp--; } else air.moles[j] -= g.eats[q]; }
  const out = Object.keys(g.breathes); if (out.length && air.open[at]) air.add(at, mix(2500, Object.fromEntries(out.map((q) => [q, Math.max(1, Math.round((g.breathes[q] * Math.round(g.potency)) / out.length))])), Math.max(200, deg)), Infinity);
  const up = Math.max(1, Math.round(b.tox / 10)); if (b.tox > g.tox) c.hp -= Math.min(up, Math.max(0, c.hp)); b.tox = clamp(b.tox - up, 100);
  if (r.chance(0.01)) b.pests = clamp(b.pests + 0.5, 10); if (b.weeds > g.weed) c.hp--; if (b.pests > g.pest) c.hp--;
  if (g.traits.includes('unviable')) { age(c, -1); c.hp -= 6; }
  if (g.traits.includes('kudzu')) { c.age++; if (t.level! > 10 && t.charge! > 5) b.weeds = clamp(b.weeds + 1, 10); if (b.weeds >= 10) { vine(w, 'WeakKudzu', Math.floor(t.x), Math.floor(t.y)); g.traits = g.traits.filter((q) => q !== 'kudzu'); c.dead = true; return; } }
  if (g.life && c.age > g.life) c.hp -= 4; c.hp = Math.min(c.hp, g.end); if (c.hp <= 0) { c.dead = true; return; }
  if (c.age < g.mature) c.last = c.age; if (c.ready && g.again === 2 && g.yield > 0) gather(w, t, t.x, t.y); if (t.crop === c && !c.ready && c.age - c.last > g.produce && g.yield > 0) { c.ready = true; c.last = c.age; }
  for (const q in c.dose) if (c.dose[q] > 0) { const n = c.dose[q]; c.dose[q] = 0; mutate(w, t, q, n); }
}

// ---- telling -----------------------------------------------------------------------------
const WORD: Record<string, string> = { seedless: 'has no seeds', ligneous: 'woody: needs a hatchet to harvest', kudzu: 'spreading: will run wild', scream: 'screams when picked', unviable: 'dying: cannot live long' };
export function trayText(t: Ent): string {
  const c = t.crop, b = t.bed, wet = t.level ?? 100, fed = t.charge ?? 100, n = c && P(c.id).name;
  return [`${!c ? 'Nothing is planted.' : c.dead ? `The ${n} is dead.` : c.ready ? `The ${n} is ready to harvest.` : `The ${n} is growing${c.hp < c.g.end / 2 ? ' badly' : ''}.`}`, `Water ${wet > 60 ? 'plenty' : wet > 20 ? 'getting low' : 'nearly gone'}, food ${fed > 40 ? 'plenty' : fed > 10 ? 'getting low' : 'nearly gone'}.`,
    b && b.weeds >= 5 && 'It is full of weeds.', b && b.pests >= 5 && 'It is crawling with pests.', b && b.tox >= 50 && 'The soil smells poisonous.', c && !c.dead && c.hot && 'The plant does not like this temperature.', c && !c.dead && c.press && 'The plant does not like this pressure.', c && !c.dead && c.g.traits.includes('kudzu') && 'It is putting out runners.'].filter(Boolean).join(' ');
}
export const seedText = (s: Strain): string => { const d = genesOf(s.id), g = s.g; const odd = [g.potency !== d.potency && `potency ${Math.round(g.potency)}`, g.yield !== d.yield && `yield ${g.yield}`, ...g.traits.filter((q) => q !== 'unviable').map((q) => WORD[q]), g.slip && 'slippery'].filter(Boolean); return odd.length ? `This strain is not the usual one: ${odd.join(', ')}.` : ''; };
/** What the plant analyzer shows. */
export function plantPanel(t: Ent) {
  const c = t.crop, b = bed(t); if (!c) return { id: t.id, kind: 'plant', n: 'Empty tray', gone: 1 }; const g = c.g, r1 = (v: number) => Math.round(v * 10) / 10;
  return { id: t.id, kind: 'plant', p: P(c.id).gives, n: P(c.id).name, hp: Math.max(0, Math.round(c.hp)), end: g.end, water: Math.round(t.level!), food: Math.round(t.charge!), weeds: r1(b.weeds), pests: r1(b.pests), tox: Math.round(b.tox), age: c.age, state: stageOf(c),
    rows: [['Potency', r1(g.potency)], ['Yield', g.yield], ['Grown at', g.mature], ['Fruit every', g.produce], ['Lives to', g.life], ['Harvest', ['once', 'again and again', 'drops by itself'][g.again]], ['Drinks', g.water], ['Eats', g.food], ['Warmth', `${Math.round(g.cold - 273)} to ${Math.round(g.hot - 273)} °C`], ['Pressure', `${Math.round(g.thin)} to ${Math.round(g.thick)} kPa`]],
    chems: Object.entries(g.chems).map(([k, v]) => [KITCHEN.reagents[k]?.name ?? k, r1(Math.min(v[1], Math.max(v[0], v[0] + (v[2] > 0 ? g.potency / v[2] : 0)))), v[3]]), traits: [...g.traits.map((q) => WORD[q]), ...(g.slip ? ['fruit is slippery'] : []), ...Object.keys(g.breathes).map((q) => `gives off ${q.toLowerCase()}`), ...Object.keys(g.eats).map((q) => `needs ${q.toLowerCase()}`)], turns: P(c.id).turns.length > 0 };
}

// ---- kudzu -------------------------------------------------------------------------------
const SPREAD: Record<string, number> = { Kudzu: 0.4, WeakKudzu: 0.3 }, MOST = 500;
export function vine(w: World, p: string, x: number, y: number): Ent | null {
  const k = w.at(x, y); if (w.vines.has(k) || w.vines.size >= MOST || !w.floorAt(x, y) || (w.wallAt(x, y) && w.wallAt(x, y) !== 3)) return null;
  const e = w.create(p, x + 0.5, y + 0.5); e.still = true; e.mode = 1 + w.rng.int(3); e.level = 1; w.vines.set(k, e.id); w.touch(e); return e;
}
/** Twice a second: young vines thicken; once a second one grown vine tries to take the free floor next to it. */
export function vineTick(w: World) {
  if (!w.vines.size) return; const r = w.rng, front: [number, Ent][] = [];
  for (const [k, id] of w.vines) { const e = w.get(id); if (!e) { w.vines.delete(k); continue; } if (w.gas.fire[k]) { w.vines.delete(k); w.remove(e); continue; } if (e.level! < 3) { if (r.chance(0.3)) { e.level!++; w.touch(e); } } else if (!e.on) front.push([k, e]); else if (r.chance(0.02)) e.on = false; }
  if (w.tick % TICK_RATE >= TICK_RATE / 2 || !front.length) return; const [k, e] = r.pick(front), x = k % w.w, y = Math.floor(k / w.w), free = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [x + dx, y + dy]).filter(([a, b]) => !w.vines.has(w.at(a, b)) && w.floorAt(a, b) && !w.wallAt(a, b) && !(w.doorAt(a, b) && w.blocked(a, b)));
  if (!free.length) { e.on = true; return; } if (r.chance(SPREAD[e.p] ?? 0.3)) { const [a, b] = r.pick(free); vine(w, e.p, a, b); for (const [q, o] of front) if (Math.abs((q % w.w) - a) + Math.abs(Math.floor(q / w.w) - b) === 1) o.on = false; }
}
/** Wading through it. */
export const tangle = (w: World, e: Ent) => (w.vines.size && w.vines.has(w.at(Math.floor(e.x), Math.floor(e.y))) ? 0.2 : 1);
