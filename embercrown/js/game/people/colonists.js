// Colonist generation and arrival (doc 4.1, 4.9, 8.5). Owner F. Provisional API.
//
// generateColonist(s, opts) rolls a full Colonist (schema C2) from F's data files on the RNG
// streams 'names' (name and look) and 'main' (everything else); it does not add it to the colony.
// spawnColonist(s, col, tx, ty) adds it at a tile and queues its first think.
// Rolls: ancestry (or opts.anc), name (first + family from names.js), age 18-70, look (0..n-1 per
// part, n from the ancestry's look table; Humans in 1a: 4 hair styles x 6 palettes), attributes
// 1-5 summing 8-10, a childhood and an adult backstory (skill offsets, disabled work, a granted
// trait), skill levels 0-3 plus the backstory offsets, 2-4 passions (+ the ancestry's extra
// passions, one in four burning), 1-3 traits (weighted, exclusive pairs respected; a backstory's
// trait is added on top, at most 3 in all), a suggested role from the best passion skill, and the
// computed priorities. opts.req { skill, min } raises that skill to at least min (a start's slot).
// Every roll uses the colony's RNG streams in a fixed order, so the band is a function of the seed.
// W4.2 (EMBERCROWN-WORLD.md 4.1-4.3): the ages roll within the people's lifespan ([adult, old + 10]: Human
// 18-70 as before); a backstory with `anc` is rolled only by that people; a founding band (startingBand) never
// rolls a semi-playable people (playable 'semi': Lamplost, Kilnfolk, Greyborn join later, G11); a colonist whose
// people have extra needs (sky, damp, heat) starts them at 80, as the other needs. Every one of these reads the
// ancestry through needs.js ancOf, so a legacy roll (PEOPLES2 off, the four old peoples) is the same roll.

import { newColonist, SKILL_IDS, PASSION } from '../core/schema.js';
import { nextId } from '../core/state.js';
import { ctrW, idx, inB, W, H } from '../core/grid.js';
import { nextU32 } from '../core/rand.js';
import { requestThink } from '../work/jobs.js';
import { all, def, stage2 } from './defs.js';
import { applyRoles, suggestRole, WORK, schedulePreset, disabledWork } from './roles.js';
import { STAGE1_TRAITS } from '../../data/traits.js';
import { FIX } from '../core/schema.js';
import { ancOf, ensureXNeeds } from './needs.js';
import { holdCentre } from '../colony/centre.js';

export const AGE = Object.freeze([18, 70]);
export const ATTR_SUM = Object.freeze([8, 10]);
/** Look parts in roll order, and the fallback variant counts when an ancestry has no look table. */
export const LOOK_PARTS = Object.freeze(['skin', 'hair', 'hairC', 'beard', 'cloth']);
export const LOOK_RANGES = Object.freeze({ skin: 6, hair: 4, hairC: 6, beard: 5, cloth: 6 });
export const MAX_TRAITS = 3;
/** Variant counts per look part for an ancestry (data first, then the fallback). */
export function lookRanges(anc) {
  const a = def('ancestry', anc), L = (a && a.look) || {};
  const out = {};
  for (const k of LOOK_PARTS) out[k] = Math.max(1, L[k] | 0 || LOOK_RANGES[k]);
  return out;
}

const int = (s, k, a, b) => a + (nextU32(s, k) % (b - a + 1));
const pick = (s, k, arr) => arr[nextU32(s, k) % arr.length];
function weighted(s, k, list, w = (x) => x.weight | 0) {
  let total = 0;
  for (const x of list) total += Math.max(0, w(x));
  if (total <= 0) return null;
  let r = nextU32(s, k) % total;
  for (const x of list) { r -= Math.max(0, w(x)); if (r < 0) return x; }
  return list[list.length - 1];
}

/** Roll the three attributes to a sum within ATTR_SUM (bounded retries, then [3, 3, 3]). */
export function rollAttributes(s) {
  for (let tries = 0; tries < 64; tries++) {
    const a = [int(s, 'main', 1, 5), int(s, 'main', 1, 5), int(s, 'main', 1, 5)];
    const sum = a[0] + a[1] + a[2];
    if (sum >= ATTR_SUM[0] && sum <= ATTR_SUM[1]) return a;
  }
  return [3, 3, 3];
}

/** Pick 1-3 traits, weighted, never two of an exclusive pair. */
export function rollTraits(s, n = int(s, 'main', 1, 3)) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const pool = all('trait').filter((t) => (stage2() || STAGE1_TRAITS.includes(t.id)) && !out.includes(t.id) && !out.some((o) => { const d = def('trait', o); return d && d.excl === t.id; }) && !(t.excl && out.includes(t.excl)));
    const t = weighted(s, 'main', pool);
    if (!t) break;
    out.push(t.id);
  }
  return out;
}

/** Indexes of the passion skills, best first: level, then passion, then SKILL_IDS order. */
export function passionOrder(sk) {
  const out = [];
  for (let i = 0; i < sk.length; i++) if (sk[i][2] > PASSION.NONE) out.push(i);
  return out.sort((a, b) => sk[b][0] - sk[a][0] || sk[b][2] - sk[a][2] || a - b);
}

/** Add trait `id` unless it is already there, an exclusive partner is, or the list is full. */
export function grantTrait(traits, id) {
  const d = def('trait', id);
  if (!d || traits.includes(id) || traits.length >= MAX_TRAITS) return false;
  if ((d.excl && traits.includes(d.excl)) || traits.some((o) => { const od = def('trait', o); return od && od.excl === id; })) return false;
  traits.push(id);
  return true;
}

/**
 * The peoples the anonymous ancestry roll draws from (a colonist generated without opts.anc): every people in play but
 * the PEOPLES3 rows (gate 'PEOPLES3': Quillet, Ostrel, Rillkin, Lithen, Corvane), which come only by name (the band
 * sheet, their civs' figures, visitors and joiners). So the roll, and the legacy hash of a hold that names none of
 * them, is what it was before those rows existed.
 */
export function rollPeoples() { return all('ancestry').filter((a) => a.gate !== 'PEOPLES3'); }
/** Whether a people is one of the by-name-only PEOPLES3 rows. */
export function namedOnly(anc) { const a = def('ancestry', anc); return !!a && a.gate === 'PEOPLES3'; }

/** Does someone in the hold, a colonist or a guest, go by this name? */
export const nameBorne = (s, name) => s.col.some((c) => !c.hp.dead && c.name === name) || !!(s.colony && s.colony.visitors && s.colony.visitors.some((v) => v.name === name));
/** `first family`, moved on along the first names when someone in the hold (or in `not`) already goes by it. */
export function freeName(s, first, family, firsts, not = []) {
  const k = firsts.indexOf(first);
  for (let j = 0; j < firsts.length; j++) { const n = `${firsts[(k + j) % firsts.length]} ${family}`; if (!nameBorne(s, n) && !not.includes(n)) return n; }
  return `${first} ${family}`;
}
/**
 * A new colonist (not yet in the colony).
 * @param {object} s
 * @param {{ anc?: string, req?: { skill: string, min: number }, name?: string, id?: number, found?: boolean, not?: string[] }} [opts] found: a founding band (no semi-playable people); not: names taken by others who come along
 */
export function generateColonist(s, opts = {}) {
  const ancs = opts.found ? rollPeoples().filter((a) => ancOf({ anc: a.id }, 'playable') !== 'semi') : rollPeoples();
  const anc = opts.anc || (ancs.length ? pick(s, 'main', ancs).id : 'human');
  const nt = def('names', anc) || def('names', 'human');
  const name = opts.name || (nt ? freeName(s, pick(s, 'names', nt.first), pick(s, 'names', nt.family), nt.first, opts.not) : 'Wanderer');
  const look = {}, lr = lookRanges(anc);
  for (const k of LOOK_PARTS) look[k] = nextU32(s, 'names') % lr[k];
  const bsOk = (b) => !b.anc || b.anc === anc;
  const bsChild = all('backstory').filter((b) => b.slot === 'child' && bsOk(b)), bsAdult = all('backstory').filter((b) => b.slot === 'adult' && bsOk(b));
  const bs = [bsChild.length ? pick(s, 'main', bsChild).id : null, bsAdult.length ? pick(s, 'main', bsAdult).id : null];

  const sk = SKILL_IDS.map(() => [int(s, 'main', 0, 3), 0, PASSION.NONE, 0]);
  for (const b of bs) { const d = def('backstory', b); if (d && d.skills) for (const k of SKILL_IDS) if (d.skills[k]) sk[SKILL_IDS.indexOf(k)][0] += d.skills[k]; }
  if (opts.req) { const i = SKILL_IDS.indexOf(opts.req.skill); if (i >= 0 && sk[i][0] < opts.req.min) sk[i][0] = opts.req.min; }
  for (const x of sk) x[0] = Math.max(0, Math.min(20, x[0]));

  // Passions on the best skills first (a seeded shuffle breaks ties).
  const ad = def('ancestry', anc);
  const nPass = int(s, 'main', 2, 4) + ((ad && ad.passions) | 0);
  const order = SKILL_IDS.map((_, i) => [i, sk[i][0] * 1000 + (nextU32(s, 'main') % 1000)]).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  for (let k = 0; k < nPass && k < order.length; k++) sk[order[k][0]][2] = nextU32(s, 'main') % 4 === 0 ? PASSION.BURNING : PASSION.KEEN;

  const life = ancOf({ anc }, 'lifespan');
  const age = int(s, 'main', life[0], life[1] + (AGE[1] - 60)), at = rollAttributes(s), traits = rollTraits(s);
  for (const b of bs) { const d = def('backstory', b); if (d && d.trait) grantTrait(traits, d.trait); }
  const col = newColonist(opts.id !== undefined ? opts.id : nextId(s, 'col'), { name, anc, age, look, bs, at, sk, traits });
  ensureXNeeds(col, 80 * FIX);
  col.role = [suggestRole(col, all('role'), passionOrder(sk).map((i) => SKILL_IDS[i])), null];
  applyRoles(s, col);
  if (stage2() && traits.includes('night_owl')) col.sched = schedulePreset('night');   // Night Owls keep the night watch (5.2)
  return col;
}

/** Add a colonist to the colony at tile (tx, ty) and queue its first think. */
export function spawnColonist(s, col, tx, ty, tz = null) {
  col.x = ctrW(tx); col.y = ctrW(ty);
  if (tz !== null) col.z = tz | 0;
  else if (s.d > 1) col.z = holdCentre(s)[2];   // Z1: the hold centre's level
  // v0.8.5: never into a blocked tile (a tower, a wall or a bench built on the arrival spot by the hold centre): such a
  // newcomer could never walk out, and starved beside full stores. The nearest open tile within 8 on the level instead.
  const wc = s.rt && s.rt.walkCost, z = col.z | 0;
  if (wc && wc.length && inB(tx, ty, z) && wc[idx(tx, ty, z)] === 0) {
    let to = null;
    for (let r = 1; r <= 8 && !to; r++) {
      for (let dy = -r; dy <= r && !to; dy++) for (let dx = -r; dx <= r && !to; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = tx + dx, y = ty + dy;
        if (x >= 0 && y >= 0 && x < W && y < H && wc[idx(x, y, z)] !== 0) to = [x, y];
      }
    }
    if (to) { col.x = ctrW(to[0]); col.y = ctrW(to[1]); }
  }
  s.col.push(col);
  s.col.sort((a, b) => a.id - b.id);
  requestThink(s, col.id);
  return col;
}

/** The starting band of a start (js/data/starts.js), generated but not spawned. */
export function startingBand(s, startId) {
  const st = def('start', startId) || all('start').find((x) => x.default);
  if (!st) return [];
  const band = st.band.map((slot) => generateColonist(s, { anc: slot.any ? undefined : slot.anc, req: slot.req, found: true }));
  // A band where every backstory disables Haul never stores anything: reroll the last founder (keeping its id).
  // A band that already has a hauler is unchanged, so legacy hashes hold.
  for (let k = 0; k < 8 && band.length && band.every((c) => disabledWork(c).includes(WORK.haul)); k++) {
    const n = band.length - 1, slot = st.band[n];
    band[n] = generateColonist(s, { anc: slot.any ? undefined : slot.anc, req: slot.req, found: true, id: band[n].id });
  }
  coverBandRoles(s, band);
  return band;
}

/**
 * A starting band always has someone who digs, someone who builds and (1b play-test: the stamped
 * bedroom's bed and the mason's blocks otherwise waited forever behind everyone's priority-4 Craft)
 * someone who crafts: when no colonist has the Miner (Builder, Crafter) role, the colonist with the
 * best Mining (Construction, Woodcraft) who has no secondary role and may do that work takes it as
 * secondary.
 * No RNG: a function of the generated band, so the band is still a function of the seed.
 */
export function coverBandRoles(s, band) {
  for (const [role, skill, work] of [['miner', 'mining', 'mine'], ['builder', 'construction', 'build'], ['crafter', 'woodcraft', 'craft']]) {
    if (!def('role', role) || band.some((c) => c.role.includes(role))) continue;
    const si = SKILL_IDS.indexOf(skill);
    let best = null;
    for (const c of band) {
      if (c.role[1] || c.role[0] === role || !(c.prio && c.prio[WORK[work]])) continue;
      if (!best || c.sk[si][0] > best.sk[si][0]) best = c;
    }
    if (best) { best.role = [best.role[0], role]; applyRoles(s, best); }
  }
}
